// Cookie audit: scopes, export, import, edit, clear.
// Everything runs through chrome.cookies; the preview harness uses a fake store.

export const hasCookieApi = () =>
  typeof chrome !== 'undefined' && !!chrome.cookies;

export const SAME_SITE = ['unspecified', 'no_restriction', 'lax', 'strict'];

export const cookieKey = (c) =>
  [c.storeId || '', c.partitionKey ? JSON.stringify(c.partitionKey) : '', c.domain, c.path, c.name].join('|');

export const cookieUrl = (c) => {
  const host = String(c.domain || '').replace(/^\./, '');
  const path = c.path && c.path.startsWith('/') ? c.path : '/';
  return `${c.secure ? 'https' : 'http'}://${host}${path}`;
};

export const siteOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

export const isWebUrl = (url) => /^https?:\/\//i.test(url || '');
export const isWebCookie = (c) => /^https?:\/\//i.test(cookieUrl(c));

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const i = cursor++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

export async function listCookies(scope, { activeUrl = '', tabs = [] } = {}) {
  if (!hasCookieApi()) return [];
  const seen = new Map();

  const add = (list) => {
    for (const c of list) if (!seen.has(cookieKey(c))) seen.set(cookieKey(c), c);
  };

  if (scope === 'all') {
    add(await chrome.cookies.getAll({}));
  } else if (scope === 'tab') {
    if (isWebUrl(activeUrl)) add(await chrome.cookies.getAll({ url: activeUrl }));
  } else {
    const origins = new Set();
    for (const t of tabs) {
      if (!isWebUrl(t.url)) continue;
      try {
        origins.add(new URL(t.url).origin + '/');
      } catch {
        /* skip */
      }
    }
    const urls = [...origins].slice(0, 80);
    await mapLimit(urls, 8, async (url) => {
      try {
        add(await chrome.cookies.getAll({ url }));
      } catch {
        /* permission */
      }
    });
  }
  return [...seen.values()];
}

export async function countCookies(scope, ctx) {
  try {
    return (await listCookies(scope, ctx)).length;
  } catch {
    return 0;
  }
}

export function groupCookies(cookies) {
  const map = new Map();
  for (const c of cookies) {
    const site = String(c.domain || '').replace(/^\./, '') || 'unknown';
    if (!map.has(site)) map.set(site, []);
    map.get(site).push(c);
  }
  return [...map.entries()]
    .map(([site, list]) => {
      list.sort((a, b) => a.name.localeCompare(b.name));
      return { site, cookies: list, count: list.length };
    })
    .sort((a, b) => b.count - a.count || a.site.localeCompare(b.site));
}

export function summarizeCookies(cookies) {
  const sites = new Set();
  let session = 0;
  let secure = 0;
  let httpOnly = 0;
  for (const c of cookies) {
    sites.add(String(c.domain || '').replace(/^\./, ''));
    if (c.session) session += 1;
    if (c.secure) secure += 1;
    if (c.httpOnly) httpOnly += 1;
  }
  return { total: cookies.length, sites: sites.size, session, secure, httpOnly };
}

export function formatExpiry(cookie, now = Date.now()) {
  if (cookie.session || !cookie.expirationDate) return { text: 'session', session: true };
  const when = cookie.expirationDate * 1000;
  const diff = when - now;
  if (diff <= 0) return { text: 'expired', session: false };
  const day = 86400000;
  if (diff < day) {
    const mins = Math.max(1, Math.round(diff / 60000));
    return { text: mins < 60 ? `${mins} min` : `${Math.round(mins / 60)} h`, session: false };
  }
  if (diff < day * 30) return { text: `${Math.round(diff / day)} d`, session: false };
  if (diff < day * 365) return { text: `${Math.round(diff / (day * 30))} mo`, session: false };
  return { text: `${(diff / (day * 365)).toFixed(1)} y`, session: false };
}

// ---- mutations --------------------------------------------------------

export async function removeCookie(cookie) {
  if (!hasCookieApi()) return false;
  const details = { url: cookieUrl(cookie), name: cookie.name };
  if (cookie.storeId) details.storeId = cookie.storeId;
  if (cookie.partitionKey) details.partitionKey = cookie.partitionKey;
  try {
    const out = await chrome.cookies.remove(details);
    return !!out;
  } catch {
    return false;
  }
}

export async function clearCookies(cookies) {
  const results = await mapLimit(cookies, 10, (c) => removeCookie(c));
  const removed = results.filter(Boolean).length;
  return { removed, failed: results.length - removed };
}

export async function saveCookie(original, fields) {
  if (!hasCookieApi()) throw new Error('Cookie API unavailable in preview.');
  const domain = String(fields.domain || '').trim();
  const name = String(fields.name || '').trim();
  if (!domain) throw new Error('A domain is required.');
  if (!name) throw new Error('A name is required.');

  if (original && (original.name !== name || original.domain !== domain || original.path !== fields.path)) {
    await removeCookie(original);
  }

  const host = domain.replace(/^\./, '');
  const domainCookie = domain.startsWith('.') || (!!original && original.hostOnly === false);
  const details = {
    url: `${fields.secure ? 'https' : 'http'}://${host}${fields.path || '/'}`,
    name,
    value: String(fields.value ?? ''),
    path: fields.path || '/',
    secure: !!fields.secure,
    httpOnly: !!fields.httpOnly,
    sameSite: SAME_SITE.includes(fields.sameSite) ? fields.sameSite : 'unspecified',
  };
  if (domainCookie) details.domain = domain.startsWith('.') ? domain : '.' + domain;
  if (original && original.storeId) details.storeId = original.storeId;
  if (original && original.partitionKey) details.partitionKey = original.partitionKey;
  if (!fields.session && fields.expirationDate) details.expirationDate = Number(fields.expirationDate);

  return chrome.cookies.set(details);
}

// ---- export / import --------------------------------------------------

export function toExportObject(cookies) {
  return {
    source: 'Tab Atlas',
    exportedAt: new Date().toISOString(),
    count: cookies.length,
    cookies: cookies.map((c) => ({
      name: c.name,
      value: c.value,
      domain: c.domain,
      path: c.path,
      secure: !!c.secure,
      httpOnly: !!c.httpOnly,
      sameSite: c.sameSite || 'unspecified',
      session: !!c.session,
      ...(c.expirationDate ? { expirationDate: c.expirationDate } : {}),
      ...(c.hostOnly ? { hostOnly: true } : {}),
      ...(c.storeId ? { storeId: c.storeId } : {}),
      ...(c.partitionKey ? { partitionKey: c.partitionKey } : {}),
    })),
  };
}

export const exportJson = (cookies) => JSON.stringify(toExportObject(cookies), null, 2);

export function parseImport(text) {
  const errors = [];
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return { cookies: [], errors: ['That is not valid JSON: ' + err.message] };
  }
  const list = Array.isArray(data) ? data : Array.isArray(data?.cookies) ? data.cookies : null;
  if (!list) return { cookies: [], errors: ['Expected an array of cookies, or an object with a "cookies" array.'] };

  const cookies = [];
  list.forEach((raw, i) => {
    if (!raw || typeof raw !== 'object') {
      if (errors.length < 6) errors.push(`Item ${i + 1} is not an object.`);
      return;
    }
    if (!raw.name || !raw.domain) {
      if (errors.length < 6) errors.push(`Item ${i + 1} needs a name and a domain.`);
      return;
    }
    const sameSite = SAME_SITE.includes(raw.sameSite) ? raw.sameSite : 'unspecified';
    const expirationDate = Number(raw.expirationDate) || 0;
    cookies.push({
      name: String(raw.name),
      value: String(raw.value ?? ''),
      domain: String(raw.domain),
      path: String(raw.path || '/'),
      secure: !!raw.secure,
      httpOnly: !!raw.httpOnly,
      sameSite,
      session: raw.session === undefined ? !expirationDate : !!raw.session,
      expirationDate: raw.session ? 0 : expirationDate,
      hostOnly: raw.hostOnly === undefined ? !String(raw.domain).startsWith('.') : !!raw.hostOnly,
      partitionKey: raw.partitionKey || null,
    });
  });
  return { cookies, errors };
}

export async function importCookies(cookies, { skipExisting = false, existing = null } = {}) {
  if (!hasCookieApi()) throw new Error('Cookie API unavailable in preview.');
  const have = existing || new Set();
  let added = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;
  const errors = [];

  for (const c of cookies) {
    const key = cookieKey({ ...c, storeId: '', partitionKey: c.partitionKey });
    const known = have.has(key) || have.has(cookieKey({ ...c, storeId: '0' }));
    if (skipExisting && known) {
      skipped += 1;
      continue;
    }
    const details = {
      url: `${c.secure ? 'https' : 'http'}://${c.domain.replace(/^\./, '')}${c.path || '/'}`,
      name: c.name,
      value: c.value,
      path: c.path || '/',
      secure: !!c.secure,
      httpOnly: !!c.httpOnly,
      sameSite: c.sameSite,
    };
    if (!c.hostOnly || c.domain.startsWith('.')) details.domain = c.domain.startsWith('.') ? c.domain : '.' + c.domain;
    if (!c.session && c.expirationDate) details.expirationDate = c.expirationDate;
    if (c.partitionKey) details.partitionKey = c.partitionKey;
    try {
      await chrome.cookies.set(details);
      if (known) updated += 1;
      else added += 1;
    } catch (err) {
      failed += 1;
      if (errors.length < 5) errors.push(`${c.domain} · ${c.name}: ${err.message}`);
    }
  }
  return { added, updated, skipped, failed, errors };
}
