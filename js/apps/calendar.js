// calendar.js - month calendar with events. click a day to see/add
// events; everything persists to localStorage. today is highlighted.

const CalendarApp = (function() {
  const STORAGE_KEY = 'moonos-calendar';
  const MONTHS = [
    'january', 'february', 'march', 'april', 'may', 'june',
    'july', 'august', 'september', 'october', 'november', 'december'
  ];
  const DOW = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'];

  function open() {
    WM.createWindow({
      id: 'calendar',
      title: 'Calendar',
      width: 560,
      height: 560,
      minWidth: 420,
      minHeight: 480,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>',
      render: (bodyEl) => {
        initCalendar(bodyEl);
      }
    });
  }

  /**
   * Build the event-bucket key for a date: "YYYY-MM-DD" (e.g. "2026-09-29").
   * m is the Date getMonth() 0-based index, so +1 converts it to 1-12.
   * Keep this format stable: it doubles as the localStorage grouping key
   * and the data-key attribute on every calendar day cell.
   */
  function dateKey(y, m, d) {
    return y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }

  function initCalendar(container) {
    let events = {};
    try {
      events = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    } catch (e) {
      events = {};
    }
    // A hand-edited or corrupt value can parse fine without being the
    // date->events map this code expects (a number, a string, an array):
    // assigning events[date] on a primitive throws in strict mode and
    // breaks the whole app, so reset anything that isn't a plain object.
    if (!events || typeof events !== 'object' || Array.isArray(events)) {
      events = {};
    }
    // Entries inside can be just as malformed as the top level: a
    // non-array bucket crashed renderEvents' .sort, a null entry
    // crashed on .time, and two events sharing an id were deleted
    // together. Keep only well-formed events under real date keys,
    // with unique ids.
    {
      const seenIds = new Set();
      let fixSeq = 0;
      for (const k of Object.keys(events)) {
        // The shape alone is not a date: "2026-02-31" and "2026-13-01"
        // match the pattern but no calendar cell ever carries that key,
        // so their events sat in storage unreachable forever.
        const parts = k.split('-').map(Number);
        const realDate = /^\d{4}-\d{2}-\d{2}$/.test(k) &&
          parts[1] >= 1 && parts[1] <= 12 &&
          parts[2] >= 1 && parts[2] <= new Date(parts[0], parts[1], 0).getDate();
        if (!realDate || !Array.isArray(events[k])) {
          delete events[k];
          continue;
        }
        events[k] = events[k].filter((ev) => ev && typeof ev === 'object' &&
          typeof ev.title === 'string' && ev.title.trim());
        events[k].forEach((ev) => {
          if (typeof ev.time !== 'string') ev.time = '';
          if (!ev.id || seenIds.has(ev.id)) ev.id = 'ev-fix-' + (fixSeq++);
          seenIds.add(ev.id);
        });
        if (!events[k].length) delete events[k];
      }
    }
    // Monotonic suffix so two events added in the same millisecond still
    // get distinct ids — Date.now() alone collided, and the delete filter
    // (e.id !== ev.id) then removed both events at once.
    let evSeq = 0;

    const now = new Date();
    let viewY = now.getFullYear();
    let viewM = now.getMonth();
    let selected = dateKey(now.getFullYear(), now.getMonth(), now.getDate());

    container.innerHTML = `
      <div class="cal-app">
        <div class="cal-app-header">
          <button class="cal-app-btn cal-app-prev" title="previous month">‹</button>
          <div class="cal-app-title">month year</div>
          <button class="cal-app-btn cal-app-today" title="go to today">today</button>
          <button class="cal-app-btn cal-app-next" title="next month">›</button>
        </div>
        <div class="cal-app-dow">${DOW.map(d => `<span>${d}</span>`).join('')}</div>
        <div class="cal-app-grid"></div>
        <div class="cal-app-events">
          <div class="cal-app-events-title">events — <span class="cal-app-sel"></span></div>
          <div class="cal-app-events-list"></div>
          <form class="cal-app-add">
            <input type="text" class="cal-app-input" placeholder="new event…" maxlength="80" autocomplete="off">
            <input type="time" class="cal-app-time">
            <button type="submit" class="cal-app-btn">add</button>
          </form>
        </div>
      </div>
    `;

    const titleEl = container.querySelector('.cal-app-title');
    const gridEl = container.querySelector('.cal-app-grid');
    const listEl = container.querySelector('.cal-app-events-list');
    const selEl = container.querySelector('.cal-app-sel');
    const form = container.querySelector('.cal-app-add');
    const input = container.querySelector('.cal-app-input');
    const timeInput = container.querySelector('.cal-app-time');

    function save() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(events));
      } catch (e) {}
    }

    function pretty(key) {
      const [y, m, d] = key.split('-').map(Number);
      return d + ' ' + MONTHS[m - 1] + ' ' + y;
    }

    function render() {
      titleEl.textContent = MONTHS[viewM] + ' ' + viewY;
      gridEl.innerHTML = '';

      // fixed 6x7 grid (42 cells): leading/trailing cells are filled with
      // the neighbouring month's days, styled as .other-month
      // monday-first offset: getDay() is sunday-first, so +6 %7 remaps
      // sunday->6, monday->0, ..., saturday->5
      const first = new Date(viewY, viewM, 1);
      let offset = (first.getDay() + 6) % 7;
      const daysInMonth = new Date(viewY, viewM + 1, 0).getDate();
      const daysInPrev = new Date(viewY, viewM, 0).getDate();
      // Fresh date, not the open-time `now`: a calendar left open
      // across midnight kept highlighting yesterday as today.
      const fresh = new Date();
      const todayKey = dateKey(fresh.getFullYear(), fresh.getMonth(), fresh.getDate());

      const frag = document.createDocumentFragment();
      for (let i = 0; i < 42; i++) {
        const dayNum = i - offset + 1;
        const b = document.createElement('button');
        b.className = 'cal-app-day';
        let key;
        if (dayNum < 1) {
          const d = daysInPrev + dayNum;
          const pm = viewM === 0 ? 11 : viewM - 1;
          const py = viewM === 0 ? viewY - 1 : viewY;
          key = dateKey(py, pm, d);
          b.classList.add('other-month');
          b.innerHTML = `<span>${d}</span>`;
        } else if (dayNum > daysInMonth) {
          const d = dayNum - daysInMonth;
          const nm = viewM === 11 ? 0 : viewM + 1;
          const ny = viewM === 11 ? viewY + 1 : viewY;
          key = dateKey(ny, nm, d);
          b.classList.add('other-month');
          b.innerHTML = `<span>${d}</span>`;
        } else {
          key = dateKey(viewY, viewM, dayNum);
          b.innerHTML = `<span>${dayNum}</span>`;
          if (key === todayKey) b.classList.add('today');
        }
        if (key === selected) b.classList.add('selected');
        // A bare day number ("14") tells a screen reader nothing about
        // which month it belongs to or whether it holds events — the
        // dot is purely visual. Label the full date and event count,
        // and mark today/selected the same way the classes do.
        const evCount = (events[key] || []).length;
        b.setAttribute('aria-label', pretty(key) + (evCount ? ', ' + evCount + (evCount === 1 ? ' event' : ' events') : ''));
        if (key === todayKey) b.setAttribute('aria-current', 'date');
        b.setAttribute('aria-pressed', key === selected ? 'true' : 'false');
        if (evCount) {
          const dot = document.createElement('i');
          dot.className = 'cal-app-dot';
          b.appendChild(dot);
        }
        b.setAttribute('data-key', key);
        b.addEventListener('click', () => {
          selected = key;
          render();
        });
        frag.appendChild(b);
      }
      gridEl.appendChild(frag);
      renderEvents();
    }

    function renderEvents() {
      selEl.textContent = pretty(selected);
      // events without a time sort last ('99'); equal times return 0 so
      // the sort stays stable instead of shuffling same-time events.
      const list = (events[selected] || []).slice().sort((a, b) => {
        const ta = a.time || '99';
        const tb = b.time || '99';
        return ta < tb ? -1 : ta > tb ? 1 : 0;
      });
      if (!list.length) {
        listEl.innerHTML = '<div class="cal-app-empty">no events — add one below</div>';
        return;
      }
      listEl.innerHTML = '';
      list.forEach((ev) => {
        const row = document.createElement('div');
        row.className = 'cal-app-event';
        row.innerHTML = `
          ${ev.time ? `<span class="cal-app-event-time">${escapeHtml(ev.time)}</span>` : ''}
          <span class="cal-app-event-title">${escapeHtml(ev.title)}</span>
          <button class="cal-app-del" title="delete">×</button>
        `;
        row.querySelector('.cal-app-del').addEventListener('click', () => {
          events[selected] = events[selected].filter(e => e.id !== ev.id);
          if (!events[selected].length) delete events[selected];
          save();
          render();
        });
        listEl.appendChild(row);
      });
    }

    // event titles are user-typed and rendered via innerHTML, so this
    // escaping is what keeps typed input from injecting markup (XSS-safe
    // by construction: run every title/time through it before display)
    function escapeHtml(s) {
      return String(s).replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      }[c]));
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = input.value.trim();
      if (!title) return;
      const ev = { id: 'ev-' + Date.now() + '-' + (evSeq++), title, time: timeInput.value || '' };
      if (!events[selected]) events[selected] = [];
      events[selected].push(ev);
      save();
      input.value = '';
      timeInput.value = '';
      render();
      input.focus();
    });

    container.querySelector('.cal-app-prev').addEventListener('click', () => {
      viewM--;
      if (viewM < 0) { viewM = 11; viewY--; }
      render();
    });
    container.querySelector('.cal-app-next').addEventListener('click', () => {
      viewM++;
      if (viewM > 11) { viewM = 0; viewY++; }
      render();
    });
    container.querySelector('.cal-app-today').addEventListener('click', () => {
      const fresh = new Date();
      viewY = fresh.getFullYear();
      viewM = fresh.getMonth();
      selected = dateKey(fresh.getFullYear(), fresh.getMonth(), fresh.getDate());
      render();
    });

    render();
  }

  return {
    open
  };
})();
