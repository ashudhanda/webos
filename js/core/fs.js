// fs.js - virtual file system with localStorage persistence.
//
// The whole tree is plain JSON under one localStorage key ('moonos-fs'):
// dirs are { type: 'dir', children: {...} } and files are
// { type: 'file', content: '...' }. Every API function takes a path plus
// an optional cwd that defaults to HOME_PATH (/home/ashu), so callers
// can pass bare relative paths like the terminal does.

const FS = (function() {
  const STORAGE_KEY = 'moonos-fs';
  const HOME_PATH = '/home/ashu';

  // default initial file system seed
  const defaultTree = {
    type: 'dir',
    children: {
      home: {
        type: 'dir',
        children: {
          ashu: {
            type: 'dir',
            children: {
              'readme.txt': {
                type: 'file',
                content: 'welcome to moonOS 1.0!\n\na lightweight desktop operating system built for the browser.\nuse the top panel to launch apps or explore the terminal.\ntype help in the terminal to see available commands.'
              },
              'Documents': {
                type: 'dir',
                children: {
                  'notes.txt': {
                    type: 'file',
                    content: 'hack club project notes:\n- make the terminal feel real\n- keep the window manager snappy\n- test all four themes before submitting'
                  },
                  'todo.txt': {
                    type: 'file',
                    content: '[x] implement window drag\n[x] add tab completion to terminal\n[ ] drink some water\n[ ] share with friends'
                  }
                }
              },
              'Pictures': {
                type: 'dir',
                children: {}
              },
              'Projects': {
                type: 'dir',
                children: {
                  'moonos.txt': {
                    type: 'file',
                    content: "you're looking at it :)"
                  }
                }
              }
            }
          }
        }
      }
    }
  };

  let root = null;

  // sanitizeNode: rebuild a saved node keeping only well-formed parts.
  // The top-level check in load() can't see deeper damage: a null child
  // crashed ls (reading .type of null), array children listed indices
  // as file names, and a numeric file content came back from read() as
  // a number. Drop unusable nodes, coerce scalar content to text.
  function sanitizeNode(node) {
    if (!node || typeof node !== 'object') return null;
    if (node.type === 'file') {
      const c = node.content;
      const text = typeof c === 'string' ? c
        : (typeof c === 'number' || typeof c === 'boolean') ? String(c) : '';
      return { type: 'file', content: text };
    }
    if (node.type === 'dir') {
      const clean = { type: 'dir', children: {} };
      const kids = node.children;
      if (kids && typeof kids === 'object' && !Array.isArray(kids)) {
        for (const name of Object.keys(kids)) {
          // '__proto__' can't be assigned into a plain object (it sets
          // the prototype instead) — same reason writes reject it
          if (name === '__proto__') continue;
          const child = sanitizeNode(kids[name]);
          if (child) clean.children[name] = child;
        }
      }
      return clean;
    }
    return null;
  }

  // load: restore the tree from localStorage. Seeds from defaultTree on
  // first run (or when saved data is corrupt/full) and persists the seed
  // immediately so refresh is stable even before any write happens.
  function load() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        // a saved value that parses but isn't a directory tree (a string,
        // a file node, a dir without children) used to load fine and then
        // crash every later write — treat it as corrupt and reseed
        const clean = sanitizeNode(parsed);
        if (clean && clean.type === 'dir') {
          root = clean;
          // the home dir anchors every default path; a tree saved
          // without it (rmdir /home, hand-edited storage) left the
          // terminal and editor pointing at a cwd that doesn't exist
          if (!root.children.home || root.children.home.type !== 'dir') {
            root.children.home = { type: 'dir', children: {} };
          }
          if (!root.children.home.children.ashu || root.children.home.children.ashu.type !== 'dir') {
            root.children.home.children.ashu = { type: 'dir', children: {} };
          }
          save();
        } else {
          root = JSON.parse(JSON.stringify(defaultTree));
          save();
        }
      } else {
        root = JSON.parse(JSON.stringify(defaultTree));
        save();
      }
    } catch (e) {
      // fallback if localstorage is full or blocked
      root = JSON.parse(JSON.stringify(defaultTree));
    }
  }

  // save: serialize the whole tree to localStorage after every mutation
  // (write/mkdir/rm/rmdir/rename). Quota errors are ignored so the OS
  // keeps working in-memory when storage is unavailable.
  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(root));
    } catch (e) {
      // silently ignore quota errors
    }
  }

  // isReservedName: '__proto__' cannot be a node name. Children live in
  // a plain object, and assigning children['__proto__'] sets the
  // object's prototype instead of creating an entry — the node would
  // be invisible to ls and dropped by JSON.stringify on save, so a
  // file or dir with that name silently vanished on refresh.
  function isReservedName(name) {
    return name === '__proto__';
  }

  // hasOwn: children is a plain object, so a bare children[name] lookup
  // also finds Object.prototype members — 'toString' and 'constructor'
  // looked like existing nodes (exists() true, read() returning ''),
  // while mkdir('constructor') claimed the name was taken. Only own
  // properties are real nodes.
  function hasOwn(obj, name) {
    return Object.prototype.hasOwnProperty.call(obj, name);
  }

  // normalize and resolve relative/absolute paths
  function resolve(pathStr, cwd = HOME_PATH) {
    if (!pathStr || pathStr.trim() === '') return cwd;

    let p = pathStr.trim();
    // expand ~ only for the home dir itself or ~/... — "~foo" used to
    // become /home/ashufoo instead of the literal name "~foo"
    if (p === '~' || p.startsWith('~/')) {
      p = HOME_PATH + p.slice(1);
    } else if (!p.startsWith('/')) {
      p = cwd + '/' + p;
    }

    const segments = p.split('/').filter(Boolean);
    const resolved = [];

    for (const seg of segments) {
      if (seg === '.') continue;
      if (seg === '..') {
        if (resolved.length > 0) resolved.pop();
      } else {
        resolved.push(seg);
      }
    }

    return '/' + resolved.join('/');
  }

  // traverse the tree down to a target node.
  // returns { node, parent, name, path } or null if the path doesn't exist.
  // write/mkdir/rm/rmdir/rename all resolve first, then mutate through
  // the returned parent + name — that's why getNode hands both back.
  function getNode(pathStr, cwd = HOME_PATH) {
    const absPath = resolve(pathStr, cwd);
    if (absPath === '/') return { node: root, parent: null, name: '', path: '/' };

    const parts = absPath.split('/').filter(Boolean);
    let curr = root;
    let parent = null;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!curr || curr.type !== 'dir' || !curr.children) return null;
      if (!hasOwn(curr.children, part)) return null;
      parent = curr;
      curr = curr.children[part];
      if (!curr) return null;
    }

    return { node: curr, parent: parent, name: parts[parts.length - 1], path: absPath };
  }

  // exists: true when the path resolves to any node in the tree.
  function exists(pathStr, cwd = HOME_PATH) {
    return getNode(pathStr, cwd) !== null;
  }

  // isDir: true only when the path resolves and that node is a directory.
  function isDir(pathStr, cwd = HOME_PATH) {
    const item = getNode(pathStr, cwd);
    return item ? item.node.type === 'dir' : false;
  }

  // ls: list a directory's children as { name, type }, sorted with
  // folders first then alphabetical. On a file path it returns just
  // that file, in the same { name, type } shape — callers read e.name
  // and e.type, so a bare string here made `ls readme.txt` print
  // "undefined" in the terminal.
  function ls(pathStr = '.', cwd = HOME_PATH) {
    const item = getNode(pathStr, cwd);
    if (!item) throw new Error('no such file or directory');
    if (item.node.type !== 'dir') return [{ name: item.name, type: 'file' }];

    const entries = [];
    for (const name in item.node.children) {
      const child = item.node.children[name];
      entries.push({
        name: name,
        type: child.type
      });
    }
    return entries.sort((a, b) => {
      // folders first, then alphabetical
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }

  // read: return a file's text content. Throws when the path is missing
  // or points at a directory — callers (cat, editor) map the error to UI.
  function read(pathStr, cwd = HOME_PATH) {
    const item = getNode(pathStr, cwd);
    if (!item) throw new Error('no such file or directory');
    if (item.node.type === 'dir') throw new Error('is a directory');
    return item.node.content || '';
  }

  // write: create or overwrite a file at pathStr. Only the final segment
  // is new — the parent dir must already exist (echo > /new/dir fails
  // unless you mkdir first). Throws when the parent path is missing.
  function write(pathStr, content = '', cwd = HOME_PATH) {
    const absPath = resolve(pathStr, cwd);
    const parts = absPath.split('/').filter(Boolean);
    if (parts.length === 0) throw new Error('cannot write to root');

    const fileName = parts.pop();
    const dirPath = '/' + parts.join('/');
    const parentItem = getNode(dirPath, '/');

    if (!parentItem || parentItem.node.type !== 'dir') {
      throw new Error('parent directory does not exist');
    }

    // A name padded with spaces (' notes.txt') is stored verbatim but
    // resolve() trims the whole path string, so the natural spelling
    // could never reach it again — reject padded names like rename does.
    if (isReservedName(fileName) || fileName !== fileName.trim()) throw new Error('invalid name');

    // refuse to clobber a directory: echo hi > Documents used to silently
    // replace the whole directory (and everything inside it) with a file
    if (hasOwn(parentItem.node.children, fileName) && parentItem.node.children[fileName].type === 'dir') {
      throw new Error('is a directory');
    }

    parentItem.node.children[fileName] = {
      type: 'file',
      content: content
    };

    save();
    return true;
  }

  // mkdir: create one directory level. No -p flag — the parent must
  // already exist and the name must be free, matching the terminal's
  // plain mkdir command.
  function mkdir(pathStr, cwd = HOME_PATH) {
    const absPath = resolve(pathStr, cwd);
    const parts = absPath.split('/').filter(Boolean);
    if (parts.length === 0) throw new Error('cannot create root');

    const dirName = parts.pop();
    const parentPath = '/' + parts.join('/');
    const parentItem = getNode(parentPath, '/');

    if (!parentItem || parentItem.node.type !== 'dir') {
      throw new Error('parent directory does not exist');
    }

    if (isReservedName(dirName) || dirName !== dirName.trim()) throw new Error('invalid name');

    if (hasOwn(parentItem.node.children, dirName)) {
      throw new Error('file or directory already exists');
    }

    parentItem.node.children[dirName] = {
      type: 'dir',
      children: {}
    };

    save();
    return true;
  }

  // rm: delete a file. Refuses directories with the same error bash
  // gives without -r, and protects / and the home dir from removal.
  function rm(pathStr, cwd = HOME_PATH) {
    const item = getNode(pathStr, cwd);
    if (!item) throw new Error('no such file or directory');
    if (item.path === '/' || item.path === HOME_PATH) {
      throw new Error('cannot remove system directory');
    }

    if (item.node.type === 'dir') {
      // standard bash rm behavior for dirs
      throw new Error(item.name + ': is a directory');
    }

    delete item.parent.children[item.name];
    save();
    return true;
  }

  // rmdir: remove a directory (empty or not — there is no recursive
  // rm -r here). Refuses files and guards / and the home dir.
  function rmdir(pathStr, cwd = HOME_PATH) {
    const item = getNode(pathStr, cwd);
    if (!item) throw new Error('no such file or directory');
    if (item.node.type !== 'dir') throw new Error('not a directory');
    if (item.path === '/' || item.path === HOME_PATH) throw new Error('cannot delete system path');

    delete item.parent.children[item.name];
    save();
    return true;
  }

  // rename: rename a file or directory inside its current parent.
  // newName is just the new name, not a path (no '/' allowed), and the
  // destination must not already exist.
  function rename(oldPathStr, newName, cwd = HOME_PATH) {
    const item = getNode(oldPathStr, cwd);
    if (!item) throw new Error('no such file or directory');
    // root has no parent (item.parent is null) and the home dir anchors
    // the editor/terminal defaults — renaming either crashed or broke
    // the OS, so both are refused like rm/rmdir already refuse them
    if (!item.parent || item.path === HOME_PATH) throw new Error('cannot rename system path');
    // '.' and '..' are path segments, not names: resolve() strips them,
    // so a node renamed to either could never be reached by path again
    // (it showed in ls but read/write resolved elsewhere). A
    // whitespace-only name is just as unreachable after path trimming.
    if (!newName || newName.includes('/') || newName === '.' || newName === '..' || newName.trim() === '' || newName !== newName.trim() || isReservedName(newName)) {
      throw new Error('invalid name');
    }
    // renaming to the current name is a no-op, not a collision with itself
    if (newName === item.name) return true;
    if (hasOwn(item.parent.children, newName)) throw new Error('destination already exists');

    item.parent.children[newName] = item.node;
    delete item.parent.children[item.name];
    save();
    return true;
  }

  load();

  return {
    HOME_PATH,
    resolve,
    exists,
    isDir,
    ls,
    read,
    write,
    mkdir,
    rm,
    rmdir,
    rename
  };
})();
