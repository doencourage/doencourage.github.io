// Keep the Cloudflare archive up to the switch and the first-party count after it.
const DAY = 86400000;
const FIRST_DAY = '2026-11-16'; // First day of tracking, including days with no visits.
const QUERY = `query($scope: AccountFilter_InputObject!, $filter: AccountRumPageloadEventsAdaptiveGroupsFilter_InputObject!) {
  viewer { accounts(filter: $scope) {
    rumPageloadEventsAdaptiveGroups(limit: 1, filter: $filter) { sum { visits } }
  } }
}`;

const midnight = date => Date.parse(date + 'T00:00:00+09:00');
const inSeoul = ms => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
const iso = ms => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

async function visits(config, from, until) {
  if (until <= from) return 0;
  const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST', redirect: 'manual',
    headers: {Authorization: 'Bearer ' + config.token, 'Content-Type': 'application/json'},
    body: JSON.stringify({query: QUERY, variables: {
      scope: {accountTag: config.account},
      filter: {siteTag: config.site, requestHost_in: ['doencourage.com', 'www.doencourage.com'],
        datetime_geq: iso(from), datetime_lt: iso(until), bot: 0}
    }})
  });
  if (!response.ok) throw Error('Web Analytics HTTP ' + response.status);
  const data = await response.json();
  const rows = data.data?.viewer?.accounts?.[0]?.rumPageloadEventsAdaptiveGroups;
  if (data.errors?.length) {
    const message = String(data.errors[0]?.message ?? 'Query rejected')
      .replaceAll(config.token, '[redacted]').slice(0, 400);
    throw Error('Web Analytics query: ' + message);
  }
  if (!Array.isArray(rows) || rows.length > 1) {
    throw Error('Invalid Web Analytics response');
  }
  if (!rows.length) return 0; // Successful report with no matching visits.
  const n = rows[0]?.sum?.visits;
  if (!Number.isSafeInteger(n) || n < 0) throw Error('Invalid visit count');
  return n;
}

export class VisitTotals {
  constructor(state, env) {
    this.storage = state.storage;
    this.env = env;
    this.retryAfter = 0;
    this.sql = state.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS receipts (id TEXT PRIMARY KEY, expires INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS tally (id INTEGER PRIMARY KEY, date TEXT, today INTEGER, total INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS book_clicks (date TEXT, kind TEXT, clicks INTEGER NOT NULL, PRIMARY KEY(date, kind))');
  }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === '/books') {
      const from = new URL(request.url).searchParams.get('from');
      const rows = this.sql.exec('SELECT date,kind,clicks FROM book_clicks WHERE date >= ? ORDER BY date,kind',from).toArray();
      return Response.json({since:'2026-12-02', through:iso(Date.now()), rows},
        {headers:{'Cache-Control':'private, no-store'}});
    }
    let switchAt = await this.storage.get('switchAt');
    if (switchAt === undefined) {
      switchAt = Math.floor(Date.now() / 1000) * 1000;
      await this.storage.put('switchAt', switchAt);
    }
    if (path === '/entry' || path === '/book') {
      const id = (path === '/book' ? 'b:' : '') + request.headers.get('X-Entry');
      const now = Date.now();
      // Retries reuse the same receipt. Both writes commit together.
      this.storage.transactionSync(() => {
        const inserted = this.sql.exec('INSERT OR IGNORE INTO receipts VALUES (?, ?) RETURNING id',
          id, now + 3600000).toArray();
        if (!inserted.length) return;
        if (path === '/book') {
          this.sql.exec(`INSERT INTO book_clicks VALUES (?, ?, 1)
            ON CONFLICT(date,kind) DO UPDATE SET clicks = book_clicks.clicks + 1`,
            inSeoul(now), request.headers.get('X-Book-Link'));
          return;
        }
        this.sql.exec(`INSERT INTO tally VALUES (1, ?, 1, 1)
          ON CONFLICT(id) DO UPDATE SET
          today = CASE WHEN tally.date = excluded.date THEN tally.today + 1 ELSE 1 END,
          total = tally.total + 1, date = excluded.date`, inSeoul(now));
      });
      if (path === '/book') return new Response(null, {status:204});
    }
    if (path === '/refresh') {
      this.sql.exec('DELETE FROM receipts WHERE expires <= ?', Date.now());
      // Late Cloudflare events may still arrive for the pre-switch interval.
      if (!await this.storage.get('settled')) {
        await this.refreshOnce(switchAt);
        if (Date.now() >= switchAt + 3 * DAY) await this.storage.put('settled', true);
      }
      return new Response(null, {status: 204});
    }
    let base = await this.storage.get('public');
    if (base?.updatedAt !== iso(switchAt) && Date.now() >= this.retryAfter) {
      try {
        await this.refreshOnce(switchAt);
        base = await this.storage.get('public');
      } catch (error) {
        this.retryAfter = Date.now() + 300000;
        console.error('Visit archive refresh failed', error.message);
      }
    }
    if (!base) {
      return new Response(null, {status: 503, headers: {'Cache-Control': 'no-store'}});
    }
    const history = await this.storage.get('history');
    const archived = await this.storage.get('archive');
    const now = Date.now();
    const date = inSeoul(now);
    const [live] = this.sql.exec('SELECT date, today, total FROM tally WHERE id = 1').toArray();
    return Response.json({
      date, since: history?.first || FIRST_DAY, updatedAt: iso(now),
      today: (base.date === date ? base.today : 0) + (live?.date === date ? live.today : 0),
      total: base.total + (live?.total ?? 0) + (history?.total ?? 0),
      history: history?.done ? {from: inSeoul(Date.parse(history.from)), before: FIRST_DAY,
        recovered: history.total} : undefined,
      archive: {through: base.updatedAt, total: base.total,
        before: archived && inSeoul(archived.next), subtotal: archived?.total}
    }, {headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options':'nosniff'}});
  }

  refreshOnce(switchAt) {
    if (!this.running) this.running = this.refresh(switchAt).finally(() => { this.running = null; });
    return this.running;
  }

  async refresh(now) {
    const token = this.env.CF_ANALYTICS_TOKEN;
    if (!token || !this.env.CF_WEB_ANALYTICS_REPORT) throw Error('Web Analytics connection pending');
    // Keep the account and site identifiers in deployment settings.
    const report = new URL(this.env.CF_WEB_ANALYTICS_REPORT);
    const account = report.pathname.split('/')[1];
    const site = report.searchParams.get('siteTag~in');
    if (report.hostname !== 'dash.cloudflare.com' || !/^[a-f0-9]{32}$/.test(account) || !/^[a-f0-9]{32}$/.test(site)) {
      throw Error('Invalid Web Analytics report URL');
    }
    const config = {token, account, site};
    const date = inSeoul(now);
    const startToday = midnight(date);
    const saved = await this.storage.get('archive');
    // Finalize dates only after two more complete days of late-arriving data.
    const cutoff = Math.max(midnight(FIRST_DAY), startToday - 2 * DAY);
    let cursor = saved?.next ?? midnight(FIRST_DAY);
    let total = saved?.total ?? 0;
    // Bound subrequests even after a long gap. Checkpoints survive retries.
    const stop = Math.min(cutoff, cursor + 16 * DAY);
    while (cursor < stop) {
      const count = await visits(config, cursor, cursor + DAY);
      total += count;
      cursor += DAY;
      await this.storage.put('archive', {next: cursor, total});
    }
    if (cursor < cutoff) throw Error('Visit archive catch-up pending');
    while (cursor < startToday) {
      total += await visits(config, cursor, cursor + DAY);
      cursor += DAY;
    }
    let today = await visits(config, startToday, now);
    // Only accept increases for the same closed interval. A later empty
    // report must not erase a previously verified count.
    const prior = await this.storage.get('public');
    if (prior?.updatedAt === iso(now)) {
      total = Math.max(total, prior.total - prior.today);
      today = Math.max(today, prior.today);
    }
    await this.storage.put('public', {date, since: FIRST_DAY, updatedAt: iso(now), today, total: total + today});
  }
}

export function visitArchive(env) {
  const binding = env.VISIT_TOTALS;
  return binding.get(binding.idFromName('doencourage.com'));
}
