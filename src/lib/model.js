// Pure tab model: tree, groups, duplicates, idle.
import { treeParentOf } from './browser.js';

export const INTERNAL_URL = /^(chrome|chrome-extension|brave|edge|about|devtools|view-source|chrome-untrusted):/i;

export const hostnameOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

export const shortPathOf = (url) => {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return url;
    const path = decodeURI(u.pathname + u.search).replace(/\/$/, '');
    return u.hostname.replace(/^www\./, '') + (path || '/');
  } catch {
    return url;
  }
};

export const accessOf = (tab, lastAccess, now = Date.now()) => {
  if (typeof tab.lastAccessed === 'number' && tab.lastAccessed > 0) return tab.lastAccessed;
  const stored = lastAccess && lastAccess[String(tab.id)];
  if (stored) return stored;
  return now;
};

export function formatAge(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 45) return 'now';
  if (s < 3600) return `${Math.round(s / 60)} m`;
  if (s < 86400) return `${Math.round(s / 3600)} h`;
  return `${Math.round(s / 86400)} d`;
}

export function formatNumber(n) {
  return new Intl.NumberFormat('en-US').format(n);
}

export const formatMinutes = (minutes) => {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) {
    const h = minutes / 60;
    return `${Number.isInteger(h) ? h : h.toFixed(1)} h`;
  }
  return `${Math.round(minutes / 1440)} d`;
};

// ---- tree -------------------------------------------------------------

export function buildTree(tabs, { source = 'auto' } = {}) {
  const byId = new Map(tabs.map((t) => [t.id, t]));
  const order = new Map(tabs.map((t, i) => [t.id, i]));
  const parentOf = new Map();

  for (const tab of tabs) {
    let parent = source === 'opener' ? (typeof tab.openerTabId === 'number' ? tab.openerTabId : null) : treeParentOf(tab);
    if (parent == null || !byId.has(parent) || parent === tab.id) continue;
    if ((order.get(parent) ?? -1) > order.get(tab.id)) continue; // parent must precede
    // cycle guard
    let guard = 0;
    let q = parent;
    let cyclic = false;
    while (q != null && guard++ < 16) {
      if (q === tab.id) {
        cyclic = true;
        break;
      }
      q = parentOf.has(q) ? parentOf.get(q) : null;
    }
    if (!cyclic) parentOf.set(tab.id, parent);
  }

  const depthOf = (id) => {
    let d = 0;
    let q = parentOf.get(id);
    while (q != null && d < 8) {
      d += 1;
      q = parentOf.has(q) ? parentOf.get(q) : null;
    }
    return d;
  };

  return {
    rows: tabs.map((tab) => ({ tab, depth: depthOf(tab.id) })),
    parentOf,
  };
}

// keep a match and its ancestor chain when searching inside the tree
export function filterTree(rows, parentOf, query) {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  const keep = new Set();
  for (const { tab } of rows) {
    if (matchesQuery(tab, q)) {
      keep.add(tab.id);
      let p = parentOf.get(tab.id);
      let guard = 0;
      while (p != null && guard++ < 16) {
        keep.add(p);
        p = parentOf.has(p) ? parentOf.get(p) : null;
      }
    }
  }
  return rows.filter(({ tab }) => keep.has(tab.id));
}

export function matchesQuery(tab, rawQuery) {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const hay = `${tab.title || ''} ${tab.url || ''} ${tab._container || ''} ${tab._group || ''}`.toLowerCase();
  return q.split(/\s+/).every((word) => hay.includes(word));
}

// ---- groups -----------------------------------------------------------

const byIndex = (a, b) => (a.index ?? 0) - (b.index ?? 0);
const byRecent = (a, b) => (b._access || 0) - (a._access || 0);
const byIdle = (a, b) => (a._access || 0) - (b._access || 0);
const byTitle = (a, b) => (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base' });
const byDomain = (a, b) =>
  (hostnameOf(a.url) || a.url || '').localeCompare(hostnameOf(b.url) || b.url || '', undefined, {
    sensitivity: 'base',
  }) || byTitle(a, b);

export function sortTabs(tabs, sort) {
  const list = [...tabs];
  switch (sort) {
    case 'recent':
      return list.sort(byRecent);
    case 'idle':
      return list.sort(byIdle);
    case 'title':
      return list.sort(byTitle);
    case 'domain':
      return list.sort(byDomain);
    default:
      return list.sort(byIndex);
  }
}

const windowLabel = (windowId, windowOrder) => {
  const i = windowOrder && windowOrder.get(windowId);
  return i ? `Window ${i}` : `Window ${windowId}`;
};

export function buildGroups(tabs, { mode = 'tree', sort = 'browser', windowOrder, singleWindow = false, treeSource = 'auto' } = {}) {
  const flat = (key, label, meta, rows) => ({ key, label, meta, rows, count: rows.length });

  if (mode === 'tree') {
    if (treeSource === 'off') {
      return [flat('all', singleWindow ? null : 'All tabs', null, sortTabs(tabs, sort).map((tab) => ({ tab, depth: 0 })))];
    }
    const byWindow = new Map();
    for (const tab of tabs) {
      if (!byWindow.has(tab.windowId)) byWindow.set(tab.windowId, []);
      byWindow.get(tab.windowId).push(tab);
    }
    const groups = [];
    for (const [windowId, list] of byWindow) {
      const { rows } = buildTree(list.sort(byIndex), { source: treeSource });
      groups.push(flat(`w${windowId}`, singleWindow ? null : windowLabel(windowId, windowOrder), `${plural(list.length, 'tab')}`, rows));
    }
    groups.sort((a, b) => (windowOrder?.get(Number(a.key.slice(1))) || 0) - (windowOrder?.get(Number(b.key.slice(1))) || 0));
    return groups;
  }

  if (mode === 'domain') {
    const map = new Map();
    for (const tab of tabs) {
      const key = hostnameOf(tab.url) || (INTERNAL_URL.test(tab.url || '') ? 'browser pages' : 'no site');
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(tab);
    }
    const groups = [...map.entries()].map(([key, list]) => {
      const rows = sortTabs(list, sort).map((tab) => ({ tab, depth: 0 }));
      return flat('d:' + key, key, `${list.length} ${list.length === 1 ? 'tab' : 'tabs'}`, rows);
    });
    groups.sort((a, b) =>
      sort === 'domain' || sort === 'title' ? a.label.localeCompare(b.label) : b.count - a.count || a.label.localeCompare(b.label),
    );
    return groups;
  }

  if (mode === 'container') {
    const map = new Map();
    for (const tab of tabs) {
      const key = tab._container || 'No container';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(tab);
    }
    const groups = [...map.entries()].map(([key, list]) =>
      flat('c:' + key, key, `${list.length} ${list.length === 1 ? 'tab' : 'tabs'}`, sortTabs(list, sort).map((tab) => ({ tab, depth: 0 }))),
    );
    groups.sort((a, b) => {
      if (a.label === 'No container') return 1;
      if (b.label === 'No container') return -1;
      return b.count - a.count || a.label.localeCompare(b.label);
    });
    return groups;
  }

  // window
  const map = new Map();
  for (const tab of tabs) {
    if (!map.has(tab.windowId)) map.set(tab.windowId, []);
    map.get(tab.windowId).push(tab);
  }
  const groups = [...map.entries()].map(([windowId, list]) =>
    flat('w' + windowId, windowLabel(windowId, windowOrder), `${plural(list.length, 'tab')}`, sortTabs(list, sort).map((tab) => ({ tab, depth: 0 }))),
  );
  groups.sort((a, b) => (windowOrder?.get(Number(a.key.slice(1))) || 0) - (windowOrder?.get(Number(b.key.slice(1))) || 0));
  return groups;
}

// ---- duplicates -------------------------------------------------------

const TRACKING = /^(utm_|fbclid$|gclid$|dclid$|mc_cid$|mc_eid$|igshid$|ref$|ref_src$|ref_url$|spm$|yclid$)/i;

export function normalizeUrl(raw, smart = true) {
  if (!raw) return raw;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return raw;
  }
  if (!/^https?:$/.test(url.protocol)) return raw;
  if (!smart) return url.toString();
  url.hash = '';
  url.hostname = url.hostname.replace(/^www\./, '');
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING.test(key)) url.searchParams.delete(key);
  }
  if (url.pathname !== '/') url.pathname = url.pathname.replace(/\/+$/, '');
  if (url.pathname === '/') url.pathname = '';
  const qs = url.searchParams.toString();
  return `${url.protocol}//${url.hostname}${url.pathname}${qs ? '?' + qs : ''}`;
}

export function findDuplicates(tabs, { smart = true, keepRule = 'recent' } = {}) {
  const map = new Map();
  for (const tab of tabs) {
    if (!tab.url || INTERNAL_URL.test(tab.url)) continue;
    const key = normalizeUrl(tab.url, smart);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(tab);
  }
  const groups = [];
  for (const [key, list] of map) {
    if (list.length < 2) continue;
    const pinned = list.filter((t) => t.pinned);
    let keeper;
    if (pinned.length) keeper = [...pinned].sort(byRecent)[0];
    else if (keepRule === 'oldest') keeper = [...list].sort(byIdle)[0];
    else keeper = [...list].sort(byRecent)[0];
    const remove = list.filter((t) => t.id !== keeper.id && !t.pinned && !t.active);
    groups.push({ key, label: shortPathOf(keeper.url), tabs: [...list].sort(byRecent), keep: keeper, remove });
  }
  return groups.sort((a, b) => b.remove.length - a.remove.length || a.label.localeCompare(b.label));
}

// ---- idle -------------------------------------------------------------

export function idleCandidates(tabs, settings, now = Date.now(), lastAccess = null) {
  const threshold = Math.max(1, Number(settings.idleMinutes) || 60) * 60000;
  return tabs
    .filter((tab) => {
      if (tab.discarded) return false;
      if (!tab.url || INTERNAL_URL.test(tab.url)) return false;
      if (settings.skipActive && tab.active) return false;
      if (settings.skipPinned && tab.pinned) return false;
      if (settings.skipAudible && tab.audible) return false;
      return now - accessOf(tab, lastAccess, now) >= threshold;
    })
    .sort((a, b) => accessOf(a, lastAccess, now) - accessOf(b, lastAccess, now));
}

export function skippedIdleCount(tabs, settings) {
  let n = 0;
  for (const tab of tabs) {
    if (tab.discarded || !tab.url || INTERNAL_URL.test(tab.url)) continue;
    if ((settings.skipActive && tab.active) || (settings.skipPinned && tab.pinned) || (settings.skipAudible && tab.audible)) n += 1;
  }
  return n;
}

export function summarize(tabs, settings, now = Date.now(), lastAccess = null) {
  const windows = new Set(tabs.map((t) => t.windowId));
  const duplicates = findDuplicates(tabs, { smart: settings.smartDedupe, keepRule: settings.keepRule });
  const idle = idleCandidates(tabs, settings, now, lastAccess);
  return {
    total: tabs.length,
    windows: windows.size,
    duplicates: duplicates.reduce((n, g) => n + g.remove.length, 0),
    duplicateGroups: duplicates.length,
    idle: idle.length,
    discarded: tabs.filter((t) => t.discarded).length,
    pinned: tabs.filter((t) => t.pinned).length,
    audible: tabs.filter((t) => t.audible).length,
  };
}

export function plural(n, one, many = one + 's') {
  return `${formatNumber(n)} ${n === 1 ? one : many}`;
}
