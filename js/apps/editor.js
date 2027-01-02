// editor.js - simple text editor with debounced autosaving to VFS

const EditorApp = (function() {
  function open(filePath = '/home/ashu/readme.txt') {
    const title = 'Text Editor - ' + filePath;
    let cleanupFn = null;
    WM.createWindow({
      id: 'editor',
      title: title,
      width: 580,
      height: 420,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>',
      render: (bodyEl, winObj) => {
        cleanupFn = initEditor(bodyEl, winObj, filePath);
      },
      onClose: () => {
        if (cleanupFn) cleanupFn();
      }
    });
  }

  function initEditor(container, winObj, filePath) {
    let currentPath = filePath;
    let initialContent = '';
    let saveTimeout = null;
    let savedToastShown = false; // toast once per session — the status bar already says Saved on every autosave

    try {
      if (FS.exists(currentPath)) {
        initialContent = FS.read(currentPath);
      } else {
        // create file if missing
        FS.write(currentPath, '');
        initialContent = '';
      }
    } catch (e) {
      initialContent = '';
    }

    container.innerHTML = `
      <div class="editor-app">
        <div class="editor-main">
          <div class="editor-gutter" aria-hidden="true"></div>
          <textarea class="editor-textarea" spellcheck="false" placeholder="Start typing..." aria-label="Editor text"></textarea>
        </div>
        <div class="editor-statusbar">
          <span class="editor-stat-info">Ln 1, Col 1</span>
          <span class="editor-stat-words">0 words</span>
          <span class="editor-status-state editor-status-saved" aria-live="polite">Saved</span>
        </div>
      </div>
    `;

    const textarea = container.querySelector('.editor-textarea');
    const gutter = container.querySelector('.editor-gutter');
    const statInfo = container.querySelector('.editor-stat-info');
    const statWords = container.querySelector('.editor-stat-words');
    const stateEl = container.querySelector('.editor-status-state');

    textarea.value = initialContent;

    function updateGutter() {
      const lineCount = textarea.value.split('\n').length;
      let html = '';
      for (let i = 1; i <= lineCount; i++) {
        html += '<div>' + i + '</div>';
      }
      gutter.innerHTML = html;
      gutter.scrollTop = textarea.scrollTop;
    }

    function updateWordCount() {
      const words = textarea.value.trim().split(/\s+/).filter(Boolean).length;
      statWords.textContent = words + (words === 1 ? ' word' : ' words');
    }

    function updateCursorInfo() {
      const pos = textarea.selectionStart;
      const textBefore = textarea.value.slice(0, pos);
      const lines = textBefore.split('\n');
      const lineNum = lines.length;
      const colNum = lines[lines.length - 1].length + 1;
      statInfo.textContent = `Ln ${lineNum}, Col ${colNum}`;
    }

    // saveNow: write immediately and report in the status bar. Shared
    // by the autosave timer and ctrl/cmd+S.
    function saveNow() {
      if (saveTimeout) {
        clearTimeout(saveTimeout);
        saveTimeout = null;
      }
      try {
        FS.write(currentPath, textarea.value);
        stateEl.textContent = 'Saved';
        stateEl.className = 'editor-status-state editor-status-saved';
      } catch (e) {
        stateEl.textContent = 'Save error';
        stateEl.className = 'editor-status-state editor-status-unsaved';
        return;
      }
      // Notify lives outside the try: if it is missing, a throw here
      // used to land in the catch above and report "Save error" even
      // though the file had just saved fine. Shown only once per
      // session — autosave fires on every pause in typing, and a toast
      // per save would spam the notification stack.
      if (window.Notify && !savedToastShown) {
        savedToastShown = true;
        Notify.show(`Saved ${currentPath.split('/').pop()}`, 'info');
      }
    }

    function scheduleAutosave() {
      stateEl.textContent = 'Saving...';
      stateEl.className = 'editor-status-state editor-status-unsaved';

      if (saveTimeout) clearTimeout(saveTimeout);

      // autosave 500ms after typing stops
      saveTimeout = setTimeout(saveNow, 500);
    }

    textarea.addEventListener('input', () => {
      updateCursorInfo();
      updateGutter();
      updateWordCount();
      scheduleAutosave();
    });

    textarea.addEventListener('scroll', () => {
      gutter.scrollTop = textarea.scrollTop;
    });

    textarea.addEventListener('click', updateCursorInfo);
    textarea.addEventListener('keyup', updateCursorInfo);

    // tab key inserts 2 spaces instead of unfocusing; shift+tab is
    // left alone so keyboard users can still tab back out of the
    // editor instead of being trapped in it
    textarea.addEventListener('keydown', (e) => {
      // ctrl/cmd+S is muscle memory from every real editor — without
      // this it opened the browser's save-page dialog over the OS.
      // Flush the pending autosave right away instead.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveNow();
        return;
      }
      if (e.key === 'Tab' && !e.shiftKey) {
        e.preventDefault();
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        textarea.value = textarea.value.substring(0, start) + '  ' + textarea.value.substring(end);
        textarea.selectionStart = textarea.selectionEnd = start + 2;
        updateCursorInfo();
        updateGutter();
        updateWordCount();
        scheduleAutosave();
      }
    });

    updateGutter();
    updateWordCount();

    setTimeout(() => {
      textarea.focus();
    }, 50);

    // Closing inside the 500ms autosave debounce left the write
    // pending on a detached textarea: reopening the file straight away
    // read the pre-edit content, and the next keystroke's autosave
    // then overwrote the file without the earlier edits. Flush
    // synchronously on window close instead.
    return function cleanup() {
      if (saveTimeout) {
        clearTimeout(saveTimeout);
        saveTimeout = null;
        try { FS.write(currentPath, textarea.value); } catch (e) {}
      }
    };
  }

  return {
    open
  };
})();
