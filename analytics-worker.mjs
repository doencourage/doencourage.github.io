import {visitArchive} from './visit-totals.mjs';
export {VisitTotals} from './visit-totals.mjs';

// Regional decision only. Do not return or log IP addresses or location data.
const RESTRICTED = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR',
  'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK',
  'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB', 'CH'
]);

// The random read key stays in the private reporting script's properties.
const REPORT_VERIFIER = 'e26506fd628e4300d3f53cd739d287a054feeb9141b51165652ec2125daeaed4';
const BOOK_LINKS = new Set(['detail','excerpt','kyobo','yes24','aladin','naver']);

async function canReadReport(request) {
  const key = request.headers.get('Authorization')?.match(/^Bearer ([0-9a-f-]{72})$/i)?.[1];
  if (!key) return false;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('') === REPORT_VERIFIER;
}

export default {
  async scheduled(_event, env) {
    const response = await visitArchive(env).fetch('https://internal/refresh', {method: 'POST'});
    if (!response.ok) throw Error('Visit totals refresh failed');
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    const book = url.pathname === '/book-clicks';
    if (book && request.method === 'GET') {
      if (!await canReadReport(request)) return new Response(null, {status:403,headers:{'Cache-Control':'no-store'}});
      const from = url.searchParams.get('from');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return new Response(null, {status:400});
      return visitArchive(env).fetch('https://internal/books?from=' + from);
    }
    if (book || url.pathname === '/visit-totals.json') {
      if (request.method === 'POST') {
        const id = request.headers.get('X-Entry');
        if (!['doencourage.com', 'www.doencourage.com'].includes(url.hostname)
            || request.headers.get('Origin') !== url.origin
            || ![null, 'same-origin'].includes(request.headers.get('Sec-Fetch-Site'))
            || !/^[0-9a-f]{32}$/.test(id)) return new Response(null, {status:403});
        const agent = request.headers.get('User-Agent') || '';
        if (!request.cf?.botManagement?.verifiedBot && agent &&
            !/bot\b|spider|crawler|headless|lighthouse|facebookexternalhit|preview|googleother/i.test(agent)) {
          if (book) {
            const kind = request.headers.get('X-Book-Link');
            if (!BOOK_LINKS.has(kind)) return new Response(null, {status:400});
            if (request.headers.get('Sec-GPC') === '1' || request.headers.get('DNT') === '1') {
              return new Response(null, {status:204});
            }
            return visitArchive(env).fetch('https://internal/book', {
              method:'POST', headers:{'X-Entry':id,'X-Book-Link':kind}
            });
          }
          return visitArchive(env).fetch('https://internal/entry', {method:'POST', headers:{'X-Entry':id}});
        }
        if (book) return new Response(null, {status:204});
      } else if (book || !['GET','HEAD'].includes(request.method)) {
        return new Response(null, {status:405, headers:{Allow:book ? 'GET, POST' : 'GET, HEAD, POST'}});
      }
      const report = await visitArchive(env).fetch('https://internal/report');
      return request.method === 'HEAD' ? new Response(null, report) : report;
    }
    if (url.pathname !== '/analytics-policy') return env.ASSETS.fetch(request);
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Cloudflare-CDN-Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    };
    if (!['GET', 'HEAD'].includes(request.method)) {
      return new Response(null, {status: 405, headers: {...headers, Allow: 'GET, HEAD'}});
    }
    // Use Cloudflare's trusted metadata, never a caller-supplied country header.
    const country = request.cf && request.cf.country;
    const allowed = ['doencourage.com', 'www.doencourage.com'].includes(url.hostname)
      && typeof country === 'string' && /^[A-Z]{2}$/.test(country)
      && !['XX', 'T1', 'EU', 'A1', 'A2', 'O1'].includes(country)
      && !RESTRICTED.has(country) && request.cf.isEUCountry !== '1'
      && request.headers.get('Sec-GPC') !== '1' && request.headers.get('DNT') !== '1';
    return new Response(request.method === 'HEAD' ? null : JSON.stringify({google_allowed: allowed}), {headers});
  }
};
