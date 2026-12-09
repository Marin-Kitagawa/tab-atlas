// Realistic sample world for the preview harness (no extension APIs).
// Never shown inside the extension: the real pages come from chrome.tabs.

const H = 3600000;
const M = 60000;

function build() {
  const now = Date.now();
  const tabs = [];
  const add = (windowId, index, title, url, extra = {}) => {
    tabs.push({
      id: 1000 + tabs.length,
      windowId,
      index,
      title,
      url,
      favIconUrl: '',
      pinned: false,
      audible: false,
      discarded: false,
      active: false,
      groupId: -1,
      openerTabId: null,
      lastAccessed: now - 3 * M,
      ...extra,
    });
    return tabs[tabs.length - 1].id;
  };

  // Window 1 - the working window
  const pr = add(101, 0, 'Real Tree Tabs · brave/brave-browser#44345', 'https://github.com/brave/brave-browser/pull/44345', {
    active: true,
    pinned: true,
    lastAccessed: now - 40 * 1000,
  });
  add(101, 1, '[Containers] Expose container identity to extensions', 'https://github.com/brave/brave-browser/issues/60927', {
    openerTabId: pr,
    lastAccessed: now - 6 * M,
    groupId: 1,
  });
  add(101, 2, 'Add tree tab id to the Tab struct by simonhong', 'https://github.com/brave/brave-core/pull/31902', {
    openerTabId: pr,
    lastAccessed: now - 2 * H,
    groupId: 1,
  });
  const docs = add(101, 3, 'chrome.tabs · Chrome for Developers', 'https://developer.chrome.com/docs/extensions/reference/api/tabs', {
    lastAccessed: now - 4 * H,
  });
  add(101, 4, 'chrome.sidePanel · Chrome for Developers', 'https://developer.chrome.com/docs/extensions/reference/api/sidePanel', {
    openerTabId: docs,
    lastAccessed: now - 11 * M,
  });
  add(101, 5, 'chrome.tabGroups · Chrome for Developers', 'https://developer.chrome.com/docs/extensions/reference/api/tabGroups', {
    openerTabId: docs,
    lastAccessed: now - 20 * M,
  });
  add(101, 6, 'Containers: separate the parts of your browsing', 'https://brave.com/blog/containers/', {
    openerTabId: docs,
    lastAccessed: now - 55 * M,
    groupId: 2,
  });
  add(101, 7, 'How do I use Containers in Brave?', 'https://support.brave.app/hc/en-us/articles/39077103885325', {
    lastAccessed: now - 7 * H,
    groupId: 2,
  });
  add(101, 8, 'Three ways to structure a browser extension', 'https://www.youtube.com/watch?v=8pQ7cW1mT4k', {
    lastAccessed: now - 2 * H,
    audible: true,
  });
  add(101, 9, 'Ask HN: how many tabs is too many?', 'https://news.ycombinator.com/item?id=42311907', {
    lastAccessed: now - 29 * H,
  });
  add(101, 10, 'Array.prototype.at() · MDN', 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/at', {
    lastAccessed: now - 3 * 24 * H,
    discarded: true,
  });
  add(101, 11, 'Real Tree Tabs · brave/brave-browser#44345', 'https://github.com/brave/brave-browser/pull/44345?utm_source=newsletter&utm_medium=email#discussion', {
    lastAccessed: now - 26 * M,
    groupId: 1,
  });
  add(101, 12, 'Three ways to structure a browser extension', 'https://www.youtube.com/watch?v=8pQ7cW1mT4k&t=42s', {
    lastAccessed: now - 5 * H,
  });
  add(101, 13, 'Tab Atlas · side panel explorations', 'https://www.figma.com/file/9wKz2mQh8aB1x/tab-atlas', {
    lastAccessed: now - 18 * M,
  });
  add(101, 14, 'Inbox (3) · Gmail', 'https://mail.google.com/mail/u/0/#inbox', {
    pinned: true,
    lastAccessed: now - 6 * H,
  });

  // Window 2 - planning
  add(102, 0, 'Week 50 · Calendar', 'https://calendar.google.com/calendar/u/0/r/week', { lastAccessed: now - 3 * H });
  add(102, 1, 'Kreuzberg to Tempelhofer Feld · Maps', 'https://www.google.com/maps/dir/Kreuzberg/Tempelhofer+Feld', {
    lastAccessed: now - 3 * 24 * H,
    discarded: true,
  });
  add(102, 2, 'Berlin · 7 day forecast', 'https://www.dwd.de/EN/weather/forecast', { lastAccessed: now - 2 * 24 * H });
  add(102, 3, 'Q1 objectives · outline', 'https://www.notion.so/kestrel/q1-objectives-1f0c9d', { lastAccessed: now - 9 * H });

  // Window 3 - release work
  add(103, 0, 'Kestrel · production overview', 'https://vercel.com/kestrel/overview', { lastAccessed: now - 48 * M, groupId: 3 });
  add(103, 1, 'Deployments · kestrel', 'https://vercel.com/kestrel/deployments', { openerTabId: 1019, lastAccessed: now - 50 * M, groupId: 3 });
  add(103, 2, 'TAB-142 · Copy payload differs across windows', 'https://linear.app/kestrel/issue/TAB-142', { lastAccessed: now - 8 * H, groupId: 3 });
  add(103, 3, 'TypeError: Cannot read properties of null · SENTRY-91', 'https://sentry.io/kestrel/issues/91', {
    lastAccessed: now - 30 * H,
  });
  add(103, 4, 'chrome.sidePanel · Chrome for Developers', 'https://developer.chrome.com/docs/extensions/reference/api/sidePanel?utm_campaign=docs', {
    lastAccessed: now - 4 * H,
  });
  add(103, 5, 'Action required · GitHub', 'https://github.com/notifications', { lastAccessed: now - 25 * M });

  const groups = new Map([
    [1, { id: 1, title: 'Tree tabs', color: 'blue' }],
    [2, { id: 2, title: 'Reading', color: 'green' }],
    [3, { id: 3, title: 'Q4 launch', color: 'purple' }],
  ]);

  const tags = {
    1000: 'Work',
    1001: 'Work',
    1002: 'Work',
    1003: 'Research',
    1004: 'Research',
    1005: 'Research',
    1006: 'Research',
    1007: 'Research',
    1009: 'Personal',
    1014: 'Personal',
    1015: 'Personal',
    1016: 'Personal',
    1019: 'Work',
    1020: 'Work',
    1021: 'Work',
    1022: 'Work',
  };

  return { tabs, groups, tags };
}

const state = build();

// mutable preview state -------------------------------------------------
export function demoTabs() {
  return state.tabs;
}
export function demoGroups() {
  return state.groups;
}
export function demoTags() {
  return state.tags;
}

export function demoActivate(id) {
  for (const tab of state.tabs) tab.active = tab.id === id;
  const target = state.tabs.find((t) => t.id === id);
  if (target) target.lastAccessed = Date.now();
}

export function demoClose(ids) {
  const set = new Set(ids);
  let index = 0;
  for (const tab of state.tabs) if (!set.has(tab.id)) tab.index = index++;
  state.tabs = state.tabs.filter((t) => !set.has(t.id));
}

export function demoDiscard(ids) {
  const set = new Set(ids);
  for (const tab of state.tabs) if (set.has(tab.id)) tab.discarded = true;
}

export function demoSetTag(id, name) {
  if (name) state.tags[String(id)] = name;
  else delete state.tags[String(id)];
}

// ---- sample cookies ---------------------------------------------------

const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.4f1c9b7e2d8a6f0c3e5d7b1a9c2e4f60';

const cookieDef = (name, domain, path, days, flags = {}) => ({
  name,
  value: `${TOKEN.slice(0, 18 + (name.length % 14))}${name.length % 7}`,
  domain,
  path,
  secure: flags.secure !== false,
  httpOnly: !!flags.httpOnly,
  sameSite: flags.sameSite || 'lax',
  hostOnly: !domain.startsWith('.'),
  session: flags.session || !days,
  expirationDate: days ? Math.round(Date.now() / 1000) + days * 86400 : undefined,
  storeId: '0',
  partitionKey: flags.partitioned ? { topLevelSite: 'https://brave.com' } : undefined,
});

let cookieStore = [
  cookieDef('_gh_sess', 'github.com', '/', 14, { httpOnly: true, sameSite: 'lax' }),
  cookieDef('logged_in', '.github.com', '/', 365, { httpOnly: true, sameSite: 'lax' }),
  cookieDef('dotcom_user', '.github.com', '/', 365, { httpOnly: true, secure: true }),
  cookieDef('_octo', '.github.com', '/', 30, { httpOnly: true }),
  cookieDef('preferred_color_mode', '.github.com', '/', 365, { secure: false, sameSite: 'no_restriction' }),
  cookieDef('tz', '.github.com', '/', 365, { secure: false }),
  cookieDef('__Host-user_session_same_site', 'github.com', '/', 14, { httpOnly: true, secure: true, sameSite: 'strict' }),
  cookieDef('_device_id', '.github.com', '/', 730, { httpOnly: true }),
  cookieDef('saved_reply_id', '.github.com', '/', 0, { session: true, secure: false }),
  cookieDef('color_mode', '.github.com', '/', 365, { secure: false }),
  cookieDef('copilot-chat', '.github.com', '/', 7, {}),
  cookieDef('_gh_refresh', '.github.com', '/', 3, { httpOnly: true, partitioned: true }),
  cookieDef('_vercel_jwt', 'vercel.com', '/', 30, { httpOnly: true }),
  cookieDef('__cf_bm', '.vercel.com', '/', 1, { httpOnly: true }),
  cookieDef('_vercel_sso_nonce', 'vercel.com', '/', 0, { session: true }),
  cookieDef('session', 'linear.app', '/', 30, { httpOnly: true }),
  cookieDef('__Host-linear', 'linear.app', '/', 30, { httpOnly: true, sameSite: 'strict' }),
  cookieDef('user', 'news.ycombinator.com', '/', 365, { httpOnly: true }),
  cookieDef('__Host-PREF', 'news.ycombinator.com', '/', 0, { session: true }),
  cookieDef('VISITOR_INFO1_LIVE', '.youtube.com', '/', 180, { httpOnly: true }),
  cookieDef('PREF', '.youtube.com', '/', 730, { secure: true }),
  cookieDef('__Secure-3PSID', '.youtube.com', '/', 365, { httpOnly: true, sameSite: 'no_restriction' }),
  cookieDef('SID', '.google.com', '/', 365, { httpOnly: true }),
  cookieDef('NID', '.google.com', '/', 180, { httpOnly: true }),
  cookieDef('SAPISID', '.google.com', '/', 730, { httpOnly: true }),
  cookieDef('figma_session', '.figma.com', '/', 30, { httpOnly: true }),
  cookieDef('__Host-figma_csrf', 'figma.com', '/', 0, { session: true, sameSite: 'strict' }),
  cookieDef('notion_user_id', '.notion.so', '/', 365, { httpOnly: true }),
  cookieDef('notion_browser_id', '.notion.so', '/', 365, {}),
  cookieDef('_ga', '.kestrel.dev', '/', 730, { secure: false }),
  cookieDef('_ga_7K2Q', '.kestrel.dev', '/', 730, { secure: false }),
  cookieDef('sentry-sc', '.sentry.io', '/', 30, { httpOnly: true }),
  cookieDef('grafana_session', 'grafana.kestrel.dev', '/', 7, { httpOnly: true, sameSite: 'lax' }),
  cookieDef('theme', 'grafana.kestrel.dev', '/', 365, { secure: false }),
  cookieDef('dwd_consent', '.dwd.de', '/', 365, { secure: false }),
  cookieDef('maps_pref', '.google.com', '/maps', 365, { secure: true }),
  cookieDef('calendar_locale', '.google.com', '/calendar', 365, { secure: false }),
  cookieDef('__Host-csrf', 'vercel.com', '/', 0, { session: true, sameSite: 'strict' }),
];

const matchSite = (domain, host) => {
  const d = domain.replace(/^\./, '');
  return d === host || host.endsWith('.' + d);
};

export async function demoListCookies(scope, { activeUrl = '', tabs = [] } = {}) {
  let host = '';
  try {
    host = new URL(activeUrl).hostname;
  } catch {
    /* no site */
  }
  if (scope === 'tab') return cookieStore.filter((c) => host && matchSite(c.domain, host));
  if (scope === 'open') {
    const hosts = new Set();
    for (const t of tabs) {
      try {
        hosts.add(new URL(t.url).hostname.replace(/^www\./, ''));
      } catch {
        /* skip */
      }
    }
    return cookieStore.filter((c) => [...hosts].some((h) => matchSite(c.domain, h)));
  }
  return [...cookieStore];
}

export async function demoRemoveCookie(cookie) {
  const before = cookieStore.length;
  cookieStore = cookieStore.filter((c) => !(c.name === cookie.name && c.domain === cookie.domain && c.path === cookie.path));
  return cookieStore.length < before;
}

export async function demoClearCookies(cookies) {
  const keys = new Set(cookies.map((c) => `${c.domain}|${c.path}|${c.name}`));
  const before = cookieStore.length;
  cookieStore = cookieStore.filter((c) => !keys.has(`${c.domain}|${c.path}|${c.name}`));
  return { removed: before - cookieStore.length, failed: 0 };
}

export async function demoSaveCookie(original, fields) {
  if (original) {
    cookieStore = cookieStore.filter((c) => !(c.name === original.name && c.domain === original.domain && c.path === original.path));
  }
  const next = {
    name: fields.name,
    value: fields.value,
    domain: fields.domain,
    path: fields.path || '/',
    secure: !!fields.secure,
    httpOnly: !!fields.httpOnly,
    sameSite: fields.sameSite,
    hostOnly: !String(fields.domain).startsWith('.'),
    session: !!fields.session,
    expirationDate: fields.session ? undefined : fields.expirationDate,
    storeId: '0',
  };
  cookieStore = [...cookieStore, next];
  return next;
}

export async function demoImportCookies(cookies, { skipExisting = false } = {}) {
  let added = 0;
  let updated = 0;
  let skipped = 0;
  for (const c of cookies) {
    const exists = cookieStore.some((x) => x.name === c.name && x.domain === c.domain && x.path === c.path);
    if (exists && skipExisting) {
      skipped += 1;
      continue;
    }
    await demoSaveCookie(exists ? cookieStore.find((x) => x.name === c.name && x.domain === c.domain && x.path === c.path) : null, c);
    if (exists) updated += 1;
    else added += 1;
  }
  return { added, updated, skipped, failed: 0, errors: [] };
}
