(() => {
  'use strict';
  const hosts = ['doencourage.com', 'www.doencourage.com'];
  if (!hosts.includes(location.hostname) || window.__doencourageVisits) return;
  window.__doencourageVisits = true;
  const stores = new Map([
    ['product.kyobobook.co.kr', 'kyobo'], ['ebook-product.kyobobook.co.kr', 'kyobo'], ['search.kyobobook.co.kr', 'kyobo'], ['kyobobook.co.kr', 'kyobo'],
    ['yes24.com', 'yes24'], ['aladin.co.kr', 'aladin'], ['smartstore.naver.com', 'naver']
  ]);
  const excerpts = new Set(['/article', '/article-score', '/article-interest', '/article-verbs', '/books/becoming-a-dad/prologue',
    '/books/becoming-a-dad/first-injection', '/books/becoming-a-dad/not-your-fault', '/books/becoming-a-dad/two-is-complete', '/books/becoming-a-dad/memories']);

  function newReceipt() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)),
      byte => byte.toString(16).padStart(2, '0')).join('');
  }

  function linkKind(link) {
    const url = new URL(link.href, location.href);
    if (url.protocol !== 'https:') return;
    if (!hosts.includes(url.hostname)) return stores.get(url.hostname.replace(/^www\./, ''));
    const clean = path => path.replace(/(?:\.html)?\/?$/, '');
    const target = clean(url.pathname);
    if (target === clean(location.pathname)) return;
    if (target === '/book' || target === '/books/becoming-a-dad') return 'detail';
    if (excerpts.has(target)) return 'excerpt';
  }

  function bookClick(event) {
    if (!event.isTrusted || event.defaultPrevented || navigator.webdriver
        || event.button !== (event.type === 'auxclick' ? 1 : 0)
        || navigator.globalPrivacyControl || navigator.doNotTrack === '1' || window.doNotTrack === '1') return;
    const link = event.target.closest?.('a[href]');
    if (!link || link.hasAttribute('download')) return;
    const kind = linkKind(link);
    if (!kind) return;
    const options = {
      method:'POST', keepalive:true, credentials:'omit', referrerPolicy:'origin',
      headers:{'X-Entry':newReceipt(), 'X-Book-Link':kind}
    };
    const startedAt = Date.now();
    const send = () => fetch('/book-clicks', options);
    send().then(response => {
      if (response.status >= 500) throw Error('Book click unavailable');
    }).catch(() => {
      if (Date.now() - startedAt < 60000) send().catch(() => {});
    });
    document.dispatchEvent(new CustomEvent('book-link-selected', {detail:kind}));
  }

  document.addEventListener('click', bookClick);
  document.addEventListener('auxclick', bookClick);
  const counter = document.querySelector('[data-visit-totals]');
  const info = document.getElementById('visit-info');
  const rules = info?.textContent;
  const day = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul'});
  const clock = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', hour:'numeric', minute:'2-digit'});
  const format = new Intl.NumberFormat('ko-KR');
  const navigation = performance.getEntriesByType('navigation')[0];
  const arrived = navigation ? navigation.type === 'navigate' : !performance.navigation?.type;
  const internal = document.referrer && hosts.includes(new URL(document.referrer).hostname);
  let entry = arrived && !internal && !navigator.webdriver;
  let receipt;
  let firstAttempt;
  let snapshot;
  let timer;
  let busy = false;
  let failures = 0;

  if (info && counter) counter.addEventListener('click', () => {
    info.hidden = !info.hidden;
    counter.setAttribute('aria-expanded', String(!info.hidden));
  });

  function display() {
    if (!counter) return;
    if (!snapshot || snapshot.date !== day.format(Date.now())) {
      counter.hidden = true;
      return;
    }
    counter.hidden = false;
    const {today, total, since, updatedAt} = snapshot;
    const started = since.replaceAll('-', '.');
    const time = clock.format(new Date(updatedAt));
    const stale = Date.now() - Date.parse(updatedAt) > 120000;
    counter.textContent = '오늘 ' + format.format(today) + '회, 누적 방문 ' +
      format.format(total) + '회 (' + started + '부터)' + (stale ? ', ' + time + ' 기준' : '');
    counter.title = '방문 집계 안내 (한국시간 ' + time + ' 기준)';
    if (info) info.textContent = '2026.06.20에 문을 열었습니다. ' + started +
      '부터 확인된 방문 기록을 합산합니다. ' + rules;
  }

  async function update() {
    if (busy || document.hidden || document.prerendering) return;
    clearTimeout(timer);
    // One random receipt per entry, kept only in this page's memory.
    if (entry && !receipt) {
      receipt = newReceipt();
      firstAttempt = Date.now();
    }
    if (entry && Date.now() - firstAttempt >= 300000) entry = false;
    if (!counter && !entry) return;
    busy = true;
    display();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch('/visit-totals.json', {
        method: entry ? 'POST' : 'GET',
        headers: entry ? {'X-Entry':receipt} : {},
        keepalive:entry, credentials:'omit', referrerPolicy:'origin', cache:'no-store',
        signal:controller.signal
      });
      if (!response.ok) throw Error('Visit report unavailable');
      const value = await response.json();
      if (!Number.isSafeInteger(value.today) || value.today < 0 || !Number.isSafeInteger(value.total)
          || value.total < value.today || !/^\d{4}-\d{2}-\d{2}$/.test(value.since)
          || value.date !== day.format(new Date(value.updatedAt))) throw Error('Invalid visit report');
      snapshot = value;
      entry = false;
      failures = 0;
    } catch {
      failures++;
    } finally {
      clearTimeout(timeout);
      busy = false;
      display();
    }
    if (!counter && !entry) return;
    const now = Date.now();
    const midnight = Date.parse(day.format(now) + 'T00:00:00+09:00') + 86400000;
    const delay = failures ? Math.min(60000, 1000 * 2 ** failures) : 60000;
    timer = setTimeout(update, Math.min(midnight - now + 100, delay));
  }

  document.addEventListener('visibilitychange', update);
  document.addEventListener('prerenderingchange', update);
  window.addEventListener('online', update);
  window.addEventListener('pageshow', event => { if (event.persisted) update(); });
  update();
})();
