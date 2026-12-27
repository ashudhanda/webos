// weather.js - Weather: live conditions + 7-day forecast via the free
// Open-Meteo API (no API key needed). City search uses Open-Meteo's
// geocoding API. Remembers the last city in localStorage.

const WeatherApp = (function() {
  const LS_KEY = 'moonos-weather-city';

  // WMO weather codes -> description + emoji
  const CODES = {
    0: ['Clear sky', '☀️'], 1: ['Mainly clear', '🌤️'], 2: ['Partly cloudy', '⛅'],
    3: ['Overcast', '☁️'], 45: ['Foggy', '🌫️'], 48: ['Icy fog', '🌫️'],
    51: ['Light drizzle', '🌦️'], 53: ['Drizzle', '🌦️'], 55: ['Heavy drizzle', '🌧️'],
    56: ['Freezing drizzle', '🌧️'], 57: ['Freezing drizzle', '🌧️'],
    61: ['Light rain', '🌧️'], 63: ['Rain', '🌧️'], 65: ['Heavy rain', '⛈️'],
    66: ['Freezing rain', '🌧️'], 67: ['Freezing rain', '🌧️'],
    71: ['Light snow', '🌨️'], 73: ['Snow', '❄️'], 75: ['Heavy snow', '❄️'],
    77: ['Snow grains', '❄️'], 80: ['Light showers', '🌦️'],
    81: ['Showers', '🌧️'], 82: ['Violent showers', '⛈️'],
    85: ['Light snow showers', '🌨️'], 86: ['Snow showers', '❄️'],
    95: ['Thunderstorm', '⛈️'], 96: ['Storm + hail', '⛈️'], 99: ['Storm + hail', '⛈️']
  };

  function codeInfo(code) {
    return CODES[code] || ['Unknown', '🌡️'];
  }

  // num: round a possibly-missing API number for display — a partial
  // response (field absent) shows '—' instead of NaN/undefined.
  function num(x) {
    return Number.isFinite(x) ? Math.round(x) : '—';
  }

  function open() {
    WM.createWindow({
      id: 'weather',
      title: 'Weather',
      width: 480,
      height: 560,
      minWidth: 400,
      minHeight: 480,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"></path></svg>',
      render: (bodyEl) => {
        initWeather(bodyEl);
      }
    });
  }

  function initWeather(container) {
    container.innerHTML = `
      <div class="weather-app">
        <div class="weather-search-row">
          <input class="weather-search" type="text" placeholder="Search city..." aria-label="Search city" />
          <button class="weather-go">Go</button>
        </div>
        <div class="weather-results"></div>
        <div class="weather-body">
          <div class="weather-empty">Search a city to see live weather.</div>
        </div>
      </div>
    `;

    const searchEl = container.querySelector('.weather-search');
    const goBtn = container.querySelector('.weather-go');
    const resultsEl = container.querySelector('.weather-results');
    const bodyEl = container.querySelector('.weather-body');

    // reqSeq: every search/load bumps this; a response whose number is no
    // longer the latest is stale (a slower earlier request finishing
    // after a newer one) and must not overwrite the newer result.
    let reqSeq = 0;

    // fetchWithTimeout: fetch that gives up after ms instead of hanging
    // forever — without it a stalled network left "Loading..." on screen
    // with no way out except closing the window.
    async function fetchWithTimeout(url, ms) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), ms);
      try {
        return await fetch(url, { signal: ctrl.signal });
      } finally {
        clearTimeout(timer);
      }
    }

    // weekday from a bare "YYYY-MM-DD" date: parsing it at midnight
    // shifts the day back in timezones behind UTC (e.g. US), so parse
    // at noon local time to keep the weekday correct everywhere.
    function fmtDay(iso) {
      // An unparseable date does not throw: it stringifies as
      // "Invalid Date" in the forecast row. Show a dash instead —
      // and never echo the raw value, which lands in innerHTML below.
      const d = new Date(iso + 'T12:00:00');
      if (isNaN(d.getTime())) return '—';
      return d.toLocaleDateString('en-US', { weekday: 'short' });
    }

    async function loadWeather(place) {
      const myReq = ++reqSeq;
      bodyEl.innerHTML = '<div class="weather-empty">Loading...</div>';
      const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + place.latitude +
        '&longitude=' + place.longitude +
        '&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m' +
        '&daily=weather_code,temperature_2m_max,temperature_2m_min' +
        '&timezone=auto&forecast_days=7';
      try {
        const res = await fetchWithTimeout(url, 15000);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const d = await res.json();
        if (myReq !== reqSeq) return;
        renderWeather(place, d);
        try {
          localStorage.setItem(LS_KEY, JSON.stringify(place));
        } catch (e) {}
      } catch (e) {
        if (myReq !== reqSeq) return;
        bodyEl.innerHTML = '<div class="weather-empty">Could not load weather. Check your internet.</div>';
      }
    }

    function renderWeather(place, d) {
      const cur = d.current || {};
      const [desc, emoji] = codeInfo(cur.weather_code);
      const daily = d.daily || {};
      const days = (daily.time || []).map((t, i) => {
        const [dd, ee] = codeInfo((daily.weather_code || [])[i]);
        return {
          day: i === 0 ? 'Today' : fmtDay(t),
          emoji: ee, desc: dd,
          max: num((daily.temperature_2m_max || [])[i]),
          min: num((daily.temperature_2m_min || [])[i])
        };
      });

      bodyEl.innerHTML = `
        <div class="weather-now">
          <div class="weather-city">${escapeHtml(place.name)}${place.country ? ', ' + escapeHtml(place.country) : ''}</div>
          <div class="weather-emoji" aria-hidden="true">${emoji}</div>
          <div class="weather-temp">${num(cur.temperature_2m)}°C</div>
          <div class="weather-desc">${desc}</div>
          <div class="weather-meta">
            <span>💧 ${num(cur.relative_humidity_2m)}%</span>
            <span>💨 ${num(cur.wind_speed_10m)} km/h</span>
          </div>
        </div>
        <div class="weather-week">
          ${days.map(x => `
            <div class="weather-day">
              <div class="wd-day">${x.day}</div>
              <div class="wd-emoji" aria-hidden="true">${x.emoji}</div>
              <div class="wd-temp">${x.max}° / ${x.min}°</div>
            </div>`).join('')}
        </div>
      `;
    }

    function escapeHtml(s) {
      return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    async function search(q) {
      q = q.trim();
      if (!q) return;
      const myReq = ++reqSeq;
      resultsEl.innerHTML = '<div class="weather-results-loading">Searching...</div>';
      try {
        const res = await fetchWithTimeout('https://geocoding-api.open-meteo.com/v1/search?name=' +
          encodeURIComponent(q) + '&count=5&language=en&format=json', 15000);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const d = await res.json();
        if (myReq !== reqSeq) return;
        // Keep only usable places: an entry missing its name rendered
        // as "undefined", and one missing coordinates built a forecast
        // URL with latitude=undefined. The API is well-behaved today,
        // but the render below trusts these fields completely.
        const list = (Array.isArray(d.results) ? d.results : []).filter((p) =>
          p && typeof p.name === 'string' && p.name &&
          Number.isFinite(p.latitude) && p.latitude >= -90 && p.latitude <= 90 &&
          Number.isFinite(p.longitude) && p.longitude >= -180 && p.longitude <= 180);
        if (list.length === 0) {
          resultsEl.innerHTML = '<div class="weather-results-loading">No cities found.</div>';
          return;
        }
        resultsEl.innerHTML = '';
        list.forEach(p => {
          const b = document.createElement('button');
          b.className = 'weather-result-item';
          b.textContent = p.name + (p.country ? ', ' + p.country : '');
          b.addEventListener('click', () => {
            resultsEl.innerHTML = '';
            searchEl.value = p.name;
            loadWeather(p);
          });
          resultsEl.appendChild(b);
        });
      } catch (e) {
        if (myReq !== reqSeq) return;
        resultsEl.innerHTML = '<div class="weather-results-loading">Search failed. Check your internet.</div>';
      }
    }

    goBtn.addEventListener('click', () => search(searchEl.value));
    searchEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') search(searchEl.value);
    });

    // restore last city
    try {
      const saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
      // Both coordinates are needed to build the forecast URL, and they
      // must be real in-range numbers: a corrupt/hand-edited value with
      // a string latitude was interpolated straight into the query
      // string, and a non-string name rendered as "123"/"undefined".
      const validPlace = saved && typeof saved.name === 'string' && saved.name &&
        Number.isFinite(saved.latitude) && saved.latitude >= -90 && saved.latitude <= 90 &&
        Number.isFinite(saved.longitude) && saved.longitude >= -180 && saved.longitude <= 180;
      if (validPlace) {
        searchEl.value = saved.name || '';
        loadWeather(saved);
      }
    } catch (e) {}
  }

  return { open };
})();

window.WeatherApp = WeatherApp;
