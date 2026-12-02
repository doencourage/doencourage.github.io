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

async function queryAccount(config, query, variables) {
  const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST', redirect: 'manual',
    headers: {Authorization: 'Bearer ' + config.token, 'Content-Type': 'application/json'},
    body: JSON.stringify({query, variables: {
      scope: {accountTag: config.account},
      ...variables
    }})
  });
  if (!response.ok) throw Error('Web Analytics HTTP ' + response.status);
  const data = await response.json();
  if (data.errors?.length) {
    const message = String(data.errors[0]?.message ?? 'Query rejected')
      .replaceAll(config.token, '[redacted]').slice(0, 400);
    throw Error('Web Analytics query: ' + message);
  }
  return data.data?.viewer?.accounts?.[0];
}

async function visits(config, from, until) {
  if (until <= from) return 0;
  const account = await queryAccount(config, QUERY, {
    filter: {siteTag: config.site, requestHost_in: ['doencourage.com', 'www.doencourage.com'],
      datetime_geq: iso(from), datetime_lt: iso(until), bot: 0}
  });
  const rows = account?.rumPageloadEventsAdaptiveGroups;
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
    this.state = state;
    this.storage = state.storage;
    this.env = env;
    this.retryAfter = 0;
    this.sql = state.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS receipts (id TEXT PRIMARY KEY, expires INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS tally (id INTEGER PRIMARY KEY, date TEXT, today INTEGER, total INTEGER)');
  }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    let switchAt = await this.storage.get('switchAt');
    if (switchAt === undefined) {
      switchAt = Math.floor(Date.now() / 1000) * 1000;
      await this.storage.put('switchAt', switchAt);
    }
    if (path === '/entry') {
      const id = request.headers.get('X-Entry');
      const now = Date.now();
      // Retries reuse the same receipt. Both writes commit together.
      this.storage.transactionSync(() => {
        const inserted = this.sql.exec('INSERT OR IGNORE INTO receipts VALUES (?, ?) RETURNING id',
          id, now + 3600000).toArray();
        if (!inserted.length) return;
        this.sql.exec(`INSERT INTO tally VALUES (1, ?, 1, 1)
          ON CONFLICT(id) DO UPDATE SET
          today = CASE WHEN tally.date = excluded.date THEN tally.today + 1 ELSE 1 END,
          total = tally.total + 1, date = excluded.date`, inSeoul(now));
      });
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
    if (!history?.done && !this.searching && !(this.historyRetry > Date.now())) {
      this.searching = true;
      this.state.waitUntil(this.findHistory(history).catch(error => {
        console.error('History search failed', error.message);
        this.historyRetry = Date.now() + 60000;
      }).finally(() => { this.searching = false; }));
    }
    const now = Date.now();
    const date = inSeoul(now);
    const [live] = this.sql.exec('SELECT date, today, total FROM tally WHERE id = 1').toArray();
    return Response.json({
      date, since: history?.first || FIRST_DAY, updatedAt: iso(now),
      today: (base.date === date ? base.today : 0) + (live?.date === date ? live.today : 0),
      total: base.total + (live?.total ?? 0) + (history?.total ?? 0),
      history,
      archive: {through: base.updatedAt, total: base.total}
    }, {headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options':'nosniff'}});
  }

  refreshOnce(switchAt) {
    if (!this.running) this.running = this.refresh(switchAt).finally(() => { this.running = null; });
    return this.running;
  }

  config() {
    const token = this.env.CF_ANALYTICS_TOKEN;
    if (!token || !this.env.CF_WEB_ANALYTICS_REPORT) throw Error('Web Analytics connection pending');
    // Keep the account and site identifiers in deployment settings.
    const report = new URL(this.env.CF_WEB_ANALYTICS_REPORT);
    const account = report.pathname.split('/')[1];
    const site = report.searchParams.get('siteTag~in');
    if (report.hostname !== 'dash.cloudflare.com' || !/^[a-f0-9]{32}$/.test(account) || !/^[a-f0-9]{32}$/.test(site)) {
      throw Error('Invalid Web Analytics report URL');
    }
    return {token, account, site};
  }

  async findHistory(history) {
    // Search all Web Analytics installations on these hosts, even a replaced tag.
    const {token, account} = this.config();
    const config = {token, account};
    if (!history) {
      const result = await queryAccount(config, `query($scope: AccountFilter_InputObject!) {
        viewer { accounts(filter: $scope) {
          settings { rumPageloadEventsAdaptiveGroups { notOlderThan maxDuration } }
        } }
      }`, {});
      const {notOlderThan, maxDuration} = result.settings.rumPageloadEventsAdaptiveGroups;
      const earliest = notOlderThan ? Date.now() - notOlderThan * 1000 + 3600000 : 0;
      history = {
        from: iso(Math.max(midnight('2026-06-20'), earliest)),
        until: iso(midnight(FIRST_DAY)), total: 0,
        days: Math.max(1, Math.min(7, Math.floor(maxDuration / 86400)))
      };
      await this.storage.put('history', history);
    }
    // Checkpoint after each non-overlapping interval and bound API calls.
    const floor = Date.parse(history.from);
    for (let i = 0; i < 10 && !history.done; i++) {
      const end = Date.parse(history.until);
      const start = Math.min(end, Math.max(floor, end - history.days * DAY));
      const count = await visits(config, start, end);
      if (count && history.days > 1) {
        history.days = 1; // Determine the actual first day with a record.
      } else {
        if (count) history.first = inSeoul(start);
        history.total += count;
        history.until = iso(start);
        history.done = start <= floor;
      }
      await this.storage.put('history', history);
    }
  }

  async refresh(now) {
    const config = this.config();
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
    const today = await visits(config, startToday, now);
    await this.storage.put('public', {date, since: FIRST_DAY, updatedAt: iso(now), today, total: total + today});
  }
}

export function visitArchive(env) {
  const binding = env.VISIT_TOTALS;
  return binding.get(binding.idFromName('doencourage.com'));
}
