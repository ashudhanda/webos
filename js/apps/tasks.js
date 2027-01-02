// tasks.js - a todo list. add with enter, check off, filter by
// all/active/done. persists to localStorage.

const TasksApp = (function() {
  const STORAGE_KEY = 'moonos-tasks';

  function open() {
    WM.createWindow({
      id: 'tasks',
      title: 'Tasks',
      width: 420,
      height: 520,
      minWidth: 340,
      minHeight: 400,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="9 11 12 14 22 4"></polyline><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>',
      render: (bodyEl) => {
        initTasks(bodyEl);
      }
    });
  }

  function initTasks(container) {
    let tasks = [];
    try {
      tasks = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    } catch (e) {
      tasks = [];
    }
    // A valid JSON value is not necessarily a task list: a stray string or
    // object in storage used to crash render() (tasks.filter is not a
    // function), and entries without string text rendered as "undefined".
    // Keep only well-formed entries so one bad write can't brick the app.
    if (!Array.isArray(tasks)) tasks = [];
    // Blank-text entries render as empty rows with working buttons —
    // the add form trims and rejects them, so only hand-edited or
    // corrupt storage can hold one. And done must be a real boolean:
    // a stored string "false" is truthy, so the task showed as
    // completed (and "clear completed" deleted it) when it wasn't.
    tasks = tasks.filter(t => t && typeof t.text === 'string' && t.text.trim() !== '');
    tasks.forEach((t) => { t.done = t.done === true; });
    // Entries saved before ids existed have id === undefined, and the
    // delete handler filters by id — deleting one such task removed every
    // id-less task at once. Give each one a unique id on load. The same
    // applies to duplicated ids (a same-millisecond collision in an old
    // build): reassign any id already seen so delete stays single-task.
    const seenIds = new Set();
    tasks.forEach((t) => {
      if (!t.id || seenIds.has(t.id)) t.id = 't-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
      seenIds.add(t.id);
    });
    let filter = 'all';

    container.innerHTML = `
      <div class="tasks-app">
        <form class="tasks-add">
          <input type="text" class="tasks-input" placeholder="what needs doing?" maxlength="120" autocomplete="off" aria-label="New task">
          <button type="submit" class="tasks-add-btn">add</button>
        </form>
        <div class="tasks-filters">
          <button class="tasks-filter active" data-filter="all">all</button>
          <button class="tasks-filter" data-filter="active">active</button>
          <button class="tasks-filter" data-filter="done">done</button>
          <span class="tasks-count"></span>
        </div>
        <div class="tasks-list"></div>
        <button class="tasks-clear">clear completed</button>
      </div>
    `;

    const listEl = container.querySelector('.tasks-list');
    const input = container.querySelector('.tasks-input');
    const countEl = container.querySelector('.tasks-count');
    const form = container.querySelector('.tasks-add');

    // empty-state copy per filter — a small lookup reads cleaner than a
    // nested ternary and keeps the copy in one place.
    const emptyCopy = {
      done: 'nothing done yet',
      active: 'all clear 🎉',
      all: 'no tasks — add one above'
    };

    function save() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
      } catch (e) {}
    }

    // escapeHtml: task text is user input and rows are built with innerHTML,
    // so a task like "<img onerror=...>" would run code. Escape first.
    function escapeHtml(s) {
      return String(s).replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      }[c]));
    }

    function visible() {
      if (filter === 'active') return tasks.filter(t => !t.done);
      if (filter === 'done') return tasks.filter(t => t.done);
      return tasks;
    }

    function render() {
      const items = visible();
      const activeCount = tasks.filter(t => !t.done).length;
      countEl.textContent = activeCount === 1 ? '1 left' : activeCount + ' left';

      container.querySelectorAll('.tasks-filter').forEach((b) => {
        const isActive = b.getAttribute('data-filter') === filter;
        b.classList.toggle('active', isActive);
        // aria-pressed mirrors the active class so screen readers also
        // know which filter is selected (the class alone is invisible)
        b.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      });

      const clearBtn = container.querySelector('.tasks-clear');
      clearBtn.style.display = tasks.some(t => t.done) ? '' : 'none';

      if (!items.length) {
        listEl.innerHTML = `<div class="tasks-empty">${emptyCopy[filter] || emptyCopy.all}</div>`;
        return;
      }

      listEl.innerHTML = '';
      items.forEach((t) => {
        const row = document.createElement('div');
        row.className = 'task-row' + (t.done ? ' done' : '');
        row.innerHTML = `
          <button class="task-check" title="toggle done" aria-label="Toggle done for ${escapeHtml(t.text)}">${t.done ? '✓' : ''}</button>
          <span class="task-text">${escapeHtml(t.text)}</span>
          <button class="task-del" title="delete" aria-label="Delete ${escapeHtml(t.text)}">×</button>
        `;
        row.querySelector('.task-check').addEventListener('click', () => {
          t.done = !t.done;
          save();
          render();
        });
        row.querySelector('.task-del').addEventListener('click', () => {
          tasks = tasks.filter(x => x.id !== t.id);
          save();
          render();
        });
        listEl.appendChild(row);
      });
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      // Date.now() alone collides when two tasks are added within the same
      // millisecond (delete filters by id, so it would remove both).
      tasks.unshift({ id: 't-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8), text, done: false });
      save();
      input.value = '';
      render();
      input.focus();
    });

    container.querySelectorAll('.tasks-filter').forEach((b) => {
      b.addEventListener('click', () => {
        filter = b.getAttribute('data-filter');
        render();
      });
    });

    container.querySelector('.tasks-clear').addEventListener('click', () => {
      tasks = tasks.filter(t => !t.done);
      save();
      render();
    });

    render();
    setTimeout(() => input.focus(), 50);
  }

  return {
    open
  };
})();
