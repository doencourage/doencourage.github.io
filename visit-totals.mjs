// Internal, single-writer archive. Only aggregate visit counts are persisted.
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
  }

  async fetch(request) {
    if (request.method === 'POST') {
      // Only the scheduled Worker has access to this internal POST.
      await this.refreshOnce();
      return new Response(null, {status: 204});
    }
    let snapshot = await this.storage.get('public');
    if (snapshot?.date !== inSeoul(Date.now()) && this.env.CF_ANALYTICS_TOKEN
        && this.env.CF_WEB_ANALYTICS_REPORT && Date.now() >= this.retryAfter) {
      this.retryAfter = Date.now() + 300000;
      try {
        await this.refreshOnce();
        snapshot = await this.storage.get('public');
      } catch (error) {
        // Private Worker logs help distinguish rejected queries from an empty report.
        console.error('Visit totals refresh failed', error.message);
      }
    }
    if (!snapshot || snapshot.date !== inSeoul(Date.now())) {
      return new Response(null, {status: 503, headers: {'Cache-Control': 'no-store', 'Retry-After': '300'}});
    }
    const ttl = Math.max(0, Math.min(300, Math.floor((midnight(snapshot.date) + DAY - Date.now()) / 1000)));
    return Response.json(snapshot, {headers: {'Cache-Control': 'public, max-age=' + ttl, 'X-Content-Type-Options':'nosniff'}});
  }

  refreshOnce() {
    if (!this.running) this.running = this.refresh().finally(() => { this.running = null; });
    return this.running;
  }

  async refresh() {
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
    const now = Date.now();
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
    if (cursor < cutoff) return;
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
