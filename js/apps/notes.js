// notes.js - sticky notes app: draggable notes pinned to a dedicated desktop
// layer. Each note's text and position persist to localStorage and autosave
// on every keystroke; main.js calls init() once at boot to restore them.

const NotesApp = (function() {
  const STORAGE_KEY = 'moonos-notes';
  let notes = [];
  let topZ = 1;
  // Monotonic suffix so two notes created in the same millisecond still
  // get distinct ids — Date.now() alone collided, and the delete filter
  // (n.id !== note.id) then removed both notes at once.
  let uidSeq = 0;

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        // A corrupt or hand-edited value must not break boot: keep only
        // well-formed entries, drop anything else instead of crashing
        // init()'s forEach on a non-array or a note missing its fields.
        if (Array.isArray(parsed)) {
          notes = parsed.filter((n) => n && typeof n.id === 'string' &&
            typeof n.text === 'string' &&
            Number.isFinite(n.x) && Number.isFinite(n.y));
          // Two notes sharing an id (an old build's same-millisecond
          // collision, or a hand-edited value) break twice: duplicate
          // DOM ids, and the delete filter removes both notes at once.
          // Reassign duplicates a fresh id, like the calendar app does.
          const seenIds = new Set();
          notes.forEach((n) => {
            if (seenIds.has(n.id)) n.id = 'note-fix-' + (uidSeq++);
            seenIds.add(n.id);
          });
        }
      }
    } catch (err) {
      notes = [];
    }
  }

  function save() {
    // localStorage can throw (private mode, quota full) — a failed
    // autosave must not break typing or dragging.
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
    } catch (e) {}
  }

  function layer() {
    const env = document.getElementById('desktop-env');
    if (!env) return null;
    let el = document.getElementById('notes-layer');
    if (!el) {
      el = document.createElement('div');
      el.id = 'notes-layer';
      env.appendChild(el);
    }
    return el;
  }

  function renderNote(note) {
    const el = document.createElement('div');
    el.className = 'sticky-note';
    el.id = note.id;
    el.style.left = note.x + 'px';
    el.style.top = note.y + 'px';
    el.style.zIndex = ++topZ;

    el.innerHTML = `
      <div class="note-grip">
        <button class="note-del" title="Delete" aria-label="Delete note">&times;</button>
      </div>
      <textarea class="note-text" placeholder="write something..." spellcheck="false" aria-label="Note text"></textarea>
    `;

    const host = layer();
    if (!host) return;
    host.appendChild(el);

    // A note saved on a bigger screen (or with a hand-edited position)
    // can restore completely off-screen, grip included, with no way to
    // drag it back. Clamp into the same bounds the drag handler uses
    // and persist the corrected spot.
    const clampedX = Math.max(0, Math.min(note.x, window.innerWidth - el.offsetWidth));
    const clampedY = Math.max(32, Math.min(note.y, window.innerHeight - el.offsetHeight - 48));
    if (clampedX !== note.x || clampedY !== note.y) {
      note.x = clampedX;
      note.y = clampedY;
      el.style.left = note.x + 'px';
      el.style.top = note.y + 'px';
      save();
    }

    const grip = el.querySelector('.note-grip');
    const del = el.querySelector('.note-del');
    const text = el.querySelector('.note-text');

    text.value = note.text;

    text.addEventListener('input', () => {
      note.text = text.value;
      save();
    });

    del.addEventListener('click', () => {
      el.remove();
      notes = notes.filter(n => n.id !== note.id);
      save();
      if (window.Notify) Notify.show('note deleted');
    });

    el.addEventListener('pointerdown', () => {
      el.style.zIndex = ++topZ;
    });

    let dragging = false;
    let dragPointerId = null;
    let startX = 0;
    let startY = 0;
    let origX = 0;
    let origY = 0;

    grip.addEventListener('pointerdown', (e) => {
      // The delete button lives inside the grip. If the press started on it,
      // don't hijack the pointer — setPointerCapture would retarget the click
      // to the grip and the button's click handler would never fire.
      if (e.target.closest('.note-del')) return;
      // Right/middle press (or a second finger) must not start a drag:
      // the context menu opened over a note that then followed the
      // pointer, and a second touch hijacked the first one's drag.
      if (e.button !== 0 || !e.isPrimary) return;
      dragging = true;
      dragPointerId = e.pointerId;
      grip.setPointerCapture(e.pointerId);
      startX = e.clientX;
      startY = e.clientY;
      origX = parseInt(el.style.left, 10) || 0;
      origY = parseInt(el.style.top, 10) || 0;
      e.preventDefault();
    });

    grip.addEventListener('pointermove', (e) => {
      if (!dragging || e.pointerId !== dragPointerId) return;
      let nx = origX + (e.clientX - startX);
      let ny = origY + (e.clientY - startY);
      // Clamp the note inside the usable desktop: 32px of top clearance
      // keeps the grip below the menu bar, and 48px at the bottom keeps
      // it above the taskbar, so a note can never be dragged out of reach.
      nx = Math.max(0, Math.min(nx, window.innerWidth - el.offsetWidth));
      ny = Math.max(32, Math.min(ny, window.innerHeight - el.offsetHeight - 48));
      el.style.left = nx + 'px';
      el.style.top = ny + 'px';
    });

    function stopDrag(e) {
      if (!dragging || (e && e.pointerId !== dragPointerId)) return;
      dragging = false;
      dragPointerId = null;
      note.x = parseInt(el.style.left, 10) || 0;
      note.y = parseInt(el.style.top, 10) || 0;
      save();
    }

    grip.addEventListener('pointerup', stopDrag);
    grip.addEventListener('pointercancel', stopDrag);
  }

  function open() {
    const note = {
      id: 'note-' + Date.now() + '-' + (uidSeq++),
      x: 120 + (notes.length % 5) * 36,
      y: 90 + (notes.length % 5) * 36,
      text: ''
    };
    notes.push(note);
    renderNote(note);
    save();
  }

  function init() {
    load();
    notes.forEach(renderNote);
  }

  return {
    open,
    init
  };
})();