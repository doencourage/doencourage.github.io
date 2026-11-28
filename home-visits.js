(() => {
  const counter = document.querySelector('[data-visit-totals]');
  if (!counter) return;
  const day = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Seoul'});
  const format = new Intl.NumberFormat('ko-KR');
  const clock = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit'});
  const pending = '오늘 방문 — · 누적 방문 —';
  let snapshot;
  let timer;
  let loading = false;

  function display() {
    const now = new Date();
    if (!snapshot || snapshot.date !== day.format(now)) {
      counter.textContent = pending;
      counter.title = '방문 통계 집계 대기 중';
      return;
    }
    const updated = new Date(snapshot.updatedAt);
    const time = clock.format(updated);
    const label = '오늘 방문 ' + format.format(snapshot.today) + '회 · 누적 방문 ' + format.format(snapshot.total) + '회';
    counter.textContent = now - updated > 2 * 3600000 ? label + ' (' + time + ' 기준)' : label;
    counter.title = '한국시간 ' + time + ' 기준 · ' + snapshot.since + '부터 집계';
  }

  async function update() {
    display();
    if (loading) return;
    loading = true;
    clearTimeout(timer);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch('/visit-totals.json', {credentials:'omit', referrerPolicy:'no-referrer', signal:controller.signal});
      if (response.ok) {
        const value = await response.json();
        if (Number.isSafeInteger(value.today) && value.today >= 0 && Number.isSafeInteger(value.total)
            && value.total >= value.today && Number.isFinite(Date.parse(value.updatedAt))
            && value.date === day.format(new Date(value.updatedAt))) snapshot = value;
      }
    } catch { /* Keep the last verified snapshot for this Seoul date. */ }
    clearTimeout(timeout);
    loading = false;
    display();
    // Wake open pages at midnight as well as at the next hourly update.
    const now = Date.now();
    const midnight = Date.parse(day.format(now) + 'T00:00:00+09:00') + 86400000;
    const nextHour = (Math.floor(now / 3600000) + 1) * 3600000;
    const retry = snapshot?.date === day.format(now) ? 3600000 : 300000;
    timer = setTimeout(update, Math.min(midnight - now + 100, nextHour - now + 60000, retry));
  }

  document.addEventListener('visibilitychange', () => { if (!document.hidden) update(); });
  update();
})();
