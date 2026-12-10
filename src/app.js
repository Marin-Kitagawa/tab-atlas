// Tab Atlas - UI controller.
import { icon, mark } from './lib/icons.js';
import { detectBrowser, probeFeatures, resolveContainer } from './lib/browser.js';
import {
  buildGroups,
  buildTree,
  filterTree,
  findDuplicates,
  idleCandidates,
  accessOf,
  summarize,
  formatAge,
  formatNumber,
  formatMinutes,
  plural,
  hostnameOf,
  shortPathOf,
  matchesQuery,
} from './lib/model.js';
import { formatTabs } from './lib/format.js';
import {
  DEFAULT_SETTINGS,
  getSettings,
  setSettings,
  getTags,
  setTag,
  clearTags,
  getLastAccess,
  isExtension,
  onStoredChange,
} from './lib/store.js';
import * as cookies from './lib/cookies.js';
import * as demo from './lib/demo.js';

const els = {
  view: document.getElementById('view'),
  railNav: document.getElementById('railNav'),
  mobileNav: document.getElementById('mobileNav'),
  search: document.getElementById('search'),
  browserCard: document.getElementById('browserCard'),
  brandScope: document.getElementById('brandScope'),
  dialog: document.getElementById('dialog'),
  menu: document.getElementById('menu'),
  live: document.getElementById('live'),
  refresh: document.getElementById('refresh'),
  openTab: document.getElementById('openTab'),
};

const NAV = [
  { id: 'tabs', label: 'Tabs', icon: 'tabs' },
  { id: 'cookies', label: 'Cookies', icon: 'cookie' },
  { id: 'duplicates', label: 'Duplicates', icon: 'copy', badge: 'duplicates' },
  { id: 'idle', label: 'Idle tabs', icon: 'moon', badge: 'idle' },
  { id: 'settings', label: 'Settings', icon: 'sliders' },
];

const state = {
  view: 'tabs',
  tabs: [],
  windows: [],
  tabGroups: new Map(),
  tags: {},
  lastAccess: {},
  settings: { ...DEFAULT_SETTINGS },
  browser: { name: 'Chromium', isBrave: false, version: '', signals: [] },
  features: { tree: [], container: [] },
  activeTab: null,
  demo: !isExtension(),
  query: '',
  mode: 'tree',
  sort: 'browser',
  windowScope: 'all',
  collapsed: new Set(),
  previewOnly: false,
  lastGroups: [],
  idleExcluded: new Set(),
  cookieScope: 'tab',
  cookieList: [],
  cookieLoading: false,
  cookieOpen: new Set(),
  cookieExpanded: new Set(),
  cookieError: null,
  status: null,
  error: null,
  booted: false,
  saveVisibleUntil: 0,
};

const dialogState = { onConfirm: null, cookieKey: null, importText: '' };
let renderTimer = 0;
let flashTimer = 0;

// ---------- small helpers ----------
const esc = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];const isNarrow = () => window.matchMedia('(max-width: 1120px)').matches;
const isTyping = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
const windowOrder = () => new Map(state.windows.map((w, i) => [w, i + 1]));

const scopeLabel = () =>
  state.cookieScope === 'tab'
    ? `This tab${state.activeTab && /^https?:/.test(state.activeTab.url || '') ? ' · ' + cookies.siteOf(state.activeTab.url) : ''}`
    : state.cookieScope === 'open'
      ? 'Open tabs'
      : 'All browser';

const scopePhrase = () => {
  if (state.cookieScope === 'tab') {
    const host = state.activeTab && /^https?:/.test(state.activeTab.url || '') ? cookies.siteOf(state.activeTab.url) : '';
    return host ? `this tab, ${host}` : 'this tab';
  }
  return state.cookieScope === 'open' ? 'the open tabs' : 'the whole browser';
};

const formatLabels = {
  urls: 'URLs',
  titles: 'Titles + URLs',
  markdown: 'Markdown',
  org: 'Org mode',
  asciidoc: 'AsciiDoc',
  csv: 'CSV',
  json: 'JSON',
};

function flash(text, kind = 'ok') {
  state.status = { text, kind, at: Date.now() };
  render();
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    if (state.status && Date.now() - state.status.at >= 5800) {
      state.status = null;
      render();
    }
  }, 6200);
}

async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

// ---------- data ----------
async function loadTabs() {
  if (!isExtension()) {
    state.tabs = demo.demoTabs().map((t) => ({ ...t }));
    state.tabGroups = demo.demoGroups();
    state.tags = { ...demo.demoTags() };
    state.activeTab = state.tabs.find((t) => t.active) || null;
    state.windows = [...new Set(state.tabs.map((t) => t.windowId))];
    return;
  }
  const [tabs, groups, wins] = await Promise.all([
    chrome.tabs.query({}),
    chrome.tabGroups?.query ? chrome.tabGroups.query({}).catch(() => []) : Promise.resolve([]),
    chrome.windows?.getAll ? chrome.windows.getAll({}).catch(() => []) : Promise.resolve([]),
  ]);
  state.tabs = tabs;
  state.tabGroups = new Map(groups.map((g) => [g.id, g]));
  const ordered = wins.map((w) => w.id);
  for (const t of tabs) if (!ordered.includes(t.windowId)) ordered.push(t.windowId);
  state.windows = ordered;
  const anyActive = tabs.find((t) => t.active && t.windowId === ordered[0]);
  state.activeTab = anyActive || tabs.find((t) => t.active) || tabs[0] || null;
  try {
    state.tags = await getTags();
  } catch {
    state.tags = {};
  }
}

function prepareTabs() {
  const now = Date.now();
  return state.tabs.map((tab) => {
    const access = accessOf(tab, state.lastAccess, now);
    const group = tab.groupId >= 0 ? state.tabGroups.get(tab.groupId) : null;
    return {
      ...tab,
      _container: resolveContainer(tab, state.tags, state.settings, state.tabGroups),
      _group: group ? group.title || '' : '',
      _access: access,
      _idle: now - access,
    };
  });
}

function scopedTabs(tabs) {
  return state.windowScope === 'all' ? tabs : tabs.filter((t) => String(t.windowId) === state.windowScope);
}

function filterTabsForView(tabs) {
  if (!state.query.trim()) return tabs;
  if (state.mode === 'tree' && state.view === 'tabs' && state.settings.treeSource !== 'off') {
    const out = [];
    const byWindow = new Map();
    for (const tab of tabs) {
      if (!byWindow.has(tab.windowId)) byWindow.set(tab.windowId, []);
      byWindow.get(tab.windowId).push(tab);
    }
    for (const list of byWindow.values()) {
      const { rows, parentOf } = buildTree([...list].sort((a, b) => a.index - b.index), { source: state.settings.treeSource });
      for (const { tab } of filterTree(rows, parentOf, state.query)) out.push(tab);
    }
    return out;
  }
  return tabs.filter((t) => matchesQuery(t, state.query));
}

function tabsViewData() {
  const all = prepareTabs();
  const scoped = scopedTabs(all);
  const filtered = filterTabsForView(scoped);
  const groups = buildGroups(filtered, {
    mode: state.mode,
    sort: state.sort,
    windowOrder: windowOrder(),
    singleWindow: new Set(scoped.map((t) => t.windowId)).size === 1,
    treeSource: state.settings.treeSource,
  });
  const formatted = formatTabs(groups, {
    format: state.settings.format,
    indent: state.settings.indent,
    headings: state.settings.headings,
  });
  return { all, scoped, filtered, groups, formatted };
}

function duplicateGroups() {
  const scoped = scopedTabs(prepareTabs());
  const filtered = state.query.trim() ? scoped.filter((t) => matchesQuery(t, state.query)) : scoped;
  return findDuplicates(filtered, { smart: state.settings.smartDedupe, keepRule: state.settings.keepRule }).filter(
    (g) => g.remove.length > 0,
  );
}

function idleList() {
  const scoped = scopedTabs(prepareTabs());
  const candidates = idleCandidates(scoped, state.settings, Date.now(), state.lastAccess);
  return state.query.trim() ? candidates.filter((t) => matchesQuery(t, state.query)) : candidates;
}

// ---------- actions ----------
async function activateTab(id) {
  if (!isExtension()) {
    demo.demoActivate(id);
    await loadTabs();
    render();
    return;
  }
  try {
    const tab = await chrome.tabs.get(id);
    await chrome.tabs.update(id, { active: true });
    if (tab && tab.windowId != null && chrome.windows?.update) await chrome.windows.update(tab.windowId, { focused: true });
  } catch (err) {
    flash('That tab is gone.', 'bad');
  }
}

async function reload() {
  try {
    state.error = null;
    await loadTabs();
    if (state.view === 'cookies') await loadCookies();
    render();
  } catch (err) {
    state.error = err?.message || String(err);
    render();
  }
}

async function closeTabs(ids) {
  if (!ids.length) return;
  closeDialog();
  if (!isExtension()) {
    demo.demoClose(ids);
    await reload();
    flash(`Closed ${plural(ids.length, 'tab')}.`);
    return;
  }
  let closed = 0;
  for (const id of ids) {
    try {
      await chrome.tabs.remove(id);
      closed += 1;
    } catch {
      /* already closed */
    }
  }
  await reload();
  flash(`Closed ${plural(closed, 'tab')}.`);
}

async function unloadTabs(ids) {
  if (!ids.length) return;
  closeDialog();
  if (!isExtension()) {
    demo.demoDiscard(ids);
    await reload();
    flash(`Unloaded ${plural(ids.length, 'tab')}.`);
    return;
  }
  let done = 0;
  for (const id of ids) {
    try {
      await chrome.tabs.discard(id);
      done += 1;
    } catch {
      /* protected */
    }
  }
  await reload();
  flash(done ? `Unloaded ${plural(done, 'tab')}. They reload when you pick them.` : 'Those tabs could not be unloaded.', done ? 'ok' : 'bad');
}

function copyTabText(tab) {
  if (!tab) return;
  const text = `${tab.title || tab.url || 'Tab'}\n${tab.url || ''}`;
  copyText(text, 'Copied the title and URL.');
}

function copyPayload(groups, { label = 'Copied', headings = state.settings.headings } = {}) {  const { text, count, chars } = formatTabs(groups, {
    format: state.settings.format,
    indent: state.settings.indent,
    headings,
  });
  if (!count) {
    flash('Nothing to copy in this view.', 'bad');
    return;
  }
  writeClipboard(text).then((ok) => {
    flash(ok ? `${label} ${plural(count, 'tab')} · ${formatNumber(chars)} characters` : 'Could not write to the clipboard.', ok ? 'ok' : 'bad');
  });
}

async function saveSetting(key, value) {
  state.settings = await setSettings({ [key]: value });
  if (key === 'browserOverride') state.browser = await detectBrowser(value);
  state.saveVisibleUntil = Date.now() + 2600;
  render();
  setTimeout(() => {
    if (state.view === 'settings' && state.saveVisibleUntil <= Date.now()) render();
  }, 2800);
}

async function toggleSetting(key) {
  await saveSetting(key, !state.settings[key]);
}

async function setTagFor(tabId, name) {
  if (!isExtension()) demo.demoSetTag(tabId, name);
  state.tags = await setTag(tabId, name);
  await reload();
  closeDialog();
  flash(name ? `Moved to ${name}.` : 'Container tag cleared.');
}

// ---------- clipboard for cookies ----------
async function copyText(text, message) {
  const ok = await writeClipboard(text);
  flash(ok ? message : 'Could not write to the clipboard.', ok ? 'ok' : 'bad');
}

// ---------- cookies ----------
async function loadCookies() {
  state.cookieLoading = true;
  state.cookieError = null;
  render();
  try {
    const ctx = { activeUrl: state.activeTab?.url || '', tabs: state.tabs };
    let list;
    if (isExtension()) {
      list = await cookies.listCookies(state.cookieScope, ctx);
    } else {
      list = await demo.demoListCookies(state.cookieScope, ctx);
    }
    state.cookieList = list;
    if (!state.cookieOpen.size) {
      const groups = cookies.groupCookies(list);
      for (const g of groups.slice(0, 2)) state.cookieOpen.add(g.site);
      const activeHost =
        state.activeTab && /^https?:/.test(state.activeTab.url || '') ? cookies.siteOf(state.activeTab.url) : '';
      if (activeHost) {
        const hit = groups.find((g) => g.site === activeHost || g.site.endsWith('.' + activeHost) || activeHost.endsWith('.' + g.site));
        if (hit) state.cookieOpen.add(hit.site);
      }
    }
  } catch (err) {
    state.cookieList = [];
    state.cookieError = err?.message || 'Could not read cookies for this scope.';
  }
  state.cookieLoading = false;
  render();
}

async function clearCookieScope(scope) {
  const ctx = { activeUrl: state.activeTab?.url || '', tabs: state.tabs };
  const list = isExtension() ? await cookies.listCookies(scope, ctx) : await demo.demoListCookies(scope, ctx);
  const result = isExtension() ? await cookies.clearCookies(list) : await demo.demoClearCookies(list);
  await loadCookies();
  closeDialog();
  flash(`Cleared ${plural(result.removed, 'cookie')}${result.failed ? `, ${result.failed} failed` : ''}.`, result.failed ? 'bad' : 'ok');
}

function dialogError(text) {
  const el = els.dialog.querySelector('#dialogError');
  if (el) el.textContent = text;
  else flash(text, 'bad');
}

async function saveCookieForm(original) {
  const form = els.dialog.querySelector('#cookieForm');
  if (!form) return;
  const read = (name) => form.querySelector(`[name="${name}"]`);
  const session = read('session').checked;
  const expiration = read('expires').value;
  const fields = {
    name: read('name').value.trim(),
    value: read('value').value,
    domain: read('domain').value.trim(),
    path: read('path').value.trim() || '/',
    secure: read('secure').checked,
    httpOnly: read('httpOnly').checked,
    sameSite: read('sameSite').value,
    session,
    expirationDate: session ? 0 : expiration ? Math.round(new Date(expiration).getTime() / 1000) : 0,
  };
  if (!fields.name || !fields.domain) {
    dialogError('A cookie needs a name and a domain.');
    return;
  }
  if (!session && !expiration) {
    dialogError('Choose an expiry date, or mark the cookie as a session cookie.');
    return;
  }
  try {
    if (isExtension()) await cookies.saveCookie(original, fields);
    else await demo.demoSaveCookie(original, fields);
    closeDialog();
    await loadCookies();
    flash(original ? 'Cookie updated.' : 'Cookie added.');
  } catch (err) {
    dialogError(err?.message || 'Could not save that cookie.');
  }
}

async function deleteCookieByKey(key) {
  const cookie = state.cookieList.find((c) => cookies.cookieKey(c) === key);
  if (!cookie) return;
  if (isExtension()) await cookies.removeCookie(cookie);
  else await demo.demoRemoveCookie(cookie);
  closeDialog();
  await loadCookies();
  flash(`Deleted ${cookie.name}.`);
}

async function runImport() {
  const text = dialogState.importText || els.dialog.querySelector('#importText')?.value || '';
  const parsed = cookies.parseImport(text);
  if (!parsed.cookies.length) {
    flash(parsed.errors[0] || 'Nothing to import.', 'bad');
    return;
  }
  const skipExisting = els.dialog.querySelector('#skipExisting')?.checked ?? true;
  let existing = new Set();
  if (isExtension()) {
    try {
      const all = await chrome.cookies.getAll({});
      existing = new Set(all.map(cookies.cookieKey));
    } catch {
      existing = new Set();
    }
  } else {
    const all = await demo.demoListCookies('all');
    existing = new Set(all.map(cookies.cookieKey));
  }
  try {
    const result = isExtension()
      ? await cookies.importCookies(parsed.cookies, { skipExisting, existing })
      : await demo.demoImportCookies(parsed.cookies, { skipExisting });
    closeDialog();
    await loadCookies();
    const bits = [];
    if (result.added) bits.push(`${result.added} added`);
    if (result.updated) bits.push(`${result.updated} updated`);
    if (result.skipped) bits.push(`${result.skipped} skipped`);
    if (result.failed) bits.push(`${result.failed} failed`);
    flash(`Imported ${plural(parsed.cookies.length, 'cookie')} · ${bits.join(' · ')}`, result.failed ? 'bad' : 'ok');
  } catch (err) {
    flash(err?.message || 'Import failed.', 'bad');
  }
}

// ---------- render: shell ----------
function renderNav() {
  const summary = summarize(state.tabs, state.settings, Date.now(), state.lastAccess);
  const counts = { duplicates: summary.duplicates, idle: summary.idle };

  els.railNav.innerHTML = NAV.map((item) => {
    const n = item.badge ? counts[item.badge] : 0;
    return `<button class="nav-item" data-action="go" data-view="${item.id}" ${state.view === item.id ? 'aria-current="page"' : ''}>
      ${icon(item.icon, 15)}
      <span>${item.label}</span>
      ${n ? `<span class="nav-count">${formatNumber(n)}</span>` : ''}
    </button>`;
  }).join('');

  els.mobileNav.innerHTML = NAV.map((item) => {
    const n = item.badge ? counts[item.badge] : 0;
    return `<button class="mnav-item" data-action="go" data-view="${item.id}" ${state.view === item.id ? 'aria-current="page"' : ''}>
      ${item.label}${n ? `<span class="mnav-count">${formatNumber(n)}</span>` : ''}
    </button>`;
  }).join('');
}

function renderChrome() {
  const summary = summarize(state.tabs, state.settings, Date.now(), state.lastAccess);
  const scope = state.demo ? `Preview · ${formatNumber(summary.total)} tabs` : `${state.browser.name} · ${plural(summary.total, 'tab')}`;
  els.brandScope.textContent = scope;
  els.search.placeholder =
    state.view === 'cookies' ? 'Search cookies' : state.view === 'settings' ? 'Settings' : 'Search tabs';
  els.search.disabled = state.view === 'settings';
  const searchWrap = els.search.closest('.search');
  if (searchWrap) searchWrap.style.display = state.view === 'settings' ? 'none' : '';

  if (state.demo) {
    els.browserCard.innerHTML = `<div class="bc-name"><span class="dot"></span>Preview</div>
      <div class="bc-line"><span>Sample data</span><b>${formatNumber(summary.total)} tabs</b></div>
      <div class="bc-line"><span>Browser APIs</span><b>off</b></div>`;
  } else {
    const tree = state.features.tree.length ? 'browser' : state.settings.treeSource === 'off' ? 'off' : 'opener';
    const tags = Object.keys(state.tags).length;
    const container = state.features.container.length ? 'exposed' : tags ? `${tags} tagged` : 'manual tags';
    els.browserCard.innerHTML = `<div class="bc-name"><span class="dot"></span>${esc(state.browser.name)}</div>
      <div class="bc-line"><span>Tree tabs</span><b>${esc(tree)}</b></div>
      <div class="bc-line"><span>Containers</span><b>${esc(container)}</b></div>`;
  }
}

function render() {
  renderTimer = 0;
  clearTimeout(renderTimer);
  const scroller = els.view;
  const keepScroll = scroller.scrollTop;

  renderNav();
  renderChrome();

  let html = '';
  if (state.error) {
    html = `<div class="title-row"><div class="title-block"><h1>Tab Atlas</h1>
      <p class="subline">Something went wrong while reading this browser.</p></div></div>
      <div class="empty" style="margin-top:18px"><strong>${esc(state.error)}</strong>
      <button class="btn btn-secondary" data-action="retry">${icon('refresh', 14)} Try again</button></div>`;
  } else if (!state.booted) {
    html = headerHtml({ title: 'Tabs', sub: 'Reading every open tab…' }) + skeletonHtml();
  } else if (state.view === 'tabs') {
    html = renderTabs();
  } else if (state.view === 'duplicates') {
    html = renderDuplicates();
  } else if (state.view === 'idle') {
    html = renderIdle();
  } else if (state.view === 'cookies') {
    html = renderCookies();
  } else {
    html = renderSettings();
  }

  els.view.innerHTML = html;
  scroller.scrollTop = keepScroll;
  $$('img.favimg', els.view).forEach((img) => {
    img.addEventListener('error', () => img.remove(), { once: true });
  });
}

function scheduleRender() {
  if (renderTimer) return;
  renderTimer = window.setTimeout(render, 120);
}

// ---------- render: shared bits ----------
function flashHtml() {
  if (!state.status) return '';
  if (Date.now() - state.status.at > 5800) {
    state.status = null;
    return '';
  }
  return `<p class="flash ${state.status.kind === 'bad' ? 'bad' : ''}" role="status">${icon(
    state.status.kind === 'bad' ? 'info' : 'check',
    13,
  )} ${esc(state.status.text)}</p>`;
}

function headerHtml({ title, sub, actions = '', flash: withFlash = false }) {
  return `<div class="title-row">
    <div class="title-block"><h1>${esc(title)}</h1><p class="subline">${sub}</p></div>
    <div class="title-actions">${actions}</div>
  </div>${withFlash ? flashHtml() : ''}`;
}

function skeletonHtml() {
  return `<div class="skeleton" style="margin-top:18px">
    ${Array.from({ length: 7 }, () => `<div class="sk-row"><span class="sk-bar w2"></span><span class="sk-bar w1"></span></div>`).join('')}
  </div>`;
}

function faviconHtml(tab) {
  const host = hostnameOf(tab.url);
  const initial = (host || '·').charAt(0).toUpperCase() || '·';
  let src = '';
  if (isExtension() && tab.url) {
    try {
      src = chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(tab.url)}&size=32`);
    } catch {
      src = '';
    }
  } else if (tab.favIconUrl) {
    src = tab.favIconUrl;
  }
  return `<span class="fav" aria-hidden="true"><span>${esc(initial)}</span>${
    src ? `<img class="favimg" src="${esc(src)}" alt="">` : ''
  }</span>`;
}

function rowFlags(tab) {
  const bits = [];
  if (tab.pinned) bits.push(`<span class="row-flag" title="Pinned">${icon('pin', 12)}</span>`);
  if (tab.audible) bits.push(`<span class="row-flag" title="Playing audio">${icon('volume', 12)}</span>`);
  if (tab.discarded) bits.push('<span class="mini-chip">Unloaded</span>');
  return bits.length ? `<span class="row-flags">${bits.join('')}</span>` : '';
}

function tabRowHtml({ tab, depth }, { selectable = false, keepChip = null } = {}) {
  const gutter = Array.from({ length: depth }, (_, i) => `<span class="g${i === depth - 1 ? ' last' : ''}"></span>`).join('');
  const title = tab.title || tab.url || 'Untitled tab';
  const sub = tab.url ? shortPathOf(tab.url) : 'no URL yet';
  const current = tab.active ? ' is-current' : '';
  return `<div class="row${current}${selectable ? ' has-check' : ''}" data-row="${tab.id}" data-ui>
    ${selectable ? `<input class="checkbox" type="checkbox" data-action="toggle-idle" data-id="${tab.id}" ${
      state.idleExcluded.has(tab.id) ? '' : 'checked'
    } aria-label="Select ${esc(title)}">` : ''}
    <button class="row-main" data-action="activate" data-id="${tab.id}" title="${esc(title)} · ${esc(tab.url || '')}">
      <span class="gutter">${gutter}</span>
      ${faviconHtml(tab)}
      <span class="row-text">
        <span class="row-title">${esc(title)}</span>
        <span class="row-sub">${esc(sub)}</span>
      </span>
      ${rowFlags(tab)}
    </button>
    ${keepChip || ''}
    <span class="row-time${tab._idle > 6 * 3600000 ? ' old' : ''}" title="Last viewed">${formatAge(tab._idle)}</span>
    <span class="row-actions">
      <button class="row-act quick" data-action="copy-row" data-id="${tab.id}" title="Copy this tab" aria-label="Copy ${esc(title)}">${icon('copy', 13)}</button>
      ${
        tab.discarded
          ? ''
          : `<button class="row-act quick" data-action="unload-one" data-id="${tab.id}" title="Unload tab" aria-label="Unload ${esc(title)}">${icon(
              'moon',
              13,
            )}</button>`
      }
      <button class="row-act" data-action="row-menu" data-id="${tab.id}" title="More actions" aria-label="More actions for ${esc(title)}">${icon('kebab', 13)}</button>
    </span>
  </div>`;
}

function groupHeadHtml(group, { copy = true } = {}) {
  const open = !state.collapsed.has(group.key);
  const label = group.label || 'All tabs';
  return `<div class="group-head" data-open="${open}">
    <button class="group-toggle" data-action="toggle-group" data-key="${esc(group.key)}" aria-expanded="${open}">
      <span class="chev">${icon('chevron', 12)}</span>
      <span class="group-title" title="${esc(label)}">${esc(label)}</span>
      ${group.meta ? `<span class="group-meta">${esc(group.meta)}</span>` : ''}
    </button>
    ${copy ? `<button class="mini-action" data-action="copy-group" data-key="${esc(group.key)}">Copy</button>` : ''}
  </div>`;
}

function groupsHtml(groups, options = {}) {
  if (!groups.length) return '';
  return groups
    .map((group) => {
      const open = !state.collapsed.has(group.key);
      const rows = group.rows.map((row) => tabRowHtml(row, options)).join('');
      const head = group.label ? groupHeadHtml(group, { copy: options.copyGroup !== false }) : '';
      return `<div class="group" data-open="${open}" data-key="${esc(group.key)}">
        ${head}
        <div class="group-body">${rows}</div>
      </div>`;
    })
    .join('');
}

function emptyHtml(title, body, action = '') {
  return `<div class="empty"><strong>${esc(title)}</strong><span>${body}</span>${action}</div>`;
}

// ---------- render: tabs ----------
function renderTabs() {
  const { all, groups, formatted } = tabsViewData();
  const summary = summarize(all, state.settings, Date.now(), state.lastAccess);
  state.lastGroups = groups;

  const shown = formatted.count;
  const sub = `${plural(summary.total, 'tab')} in ${plural(summary.windows, 'window')} · ${plural(
    summary.duplicates,
    'duplicate',
  )} · ${summary.idle} idle over ${formatMinutes(state.settings.idleMinutes)}`;

  const countLabel = shown ? `${formatNumber(shown)} ${shown === 1 ? 'URL' : 'URLs'}` : 'URLs';
  const previewToggle = isNarrow()
    ? `<button class="btn btn-secondary btn-sm" data-action="toggle-preview" aria-pressed="${state.previewOnly}">${icon(
        'eye',
        13,
      )} ${state.previewOnly ? 'Tab list' : 'Text preview'}</button>`
    : '';
  const actions = `${previewToggle}<button class="btn btn-primary" data-action="copy-all" ${shown ? '' : 'disabled'}>${icon(
    'copy',
    14,
  )} Copy ${countLabel}</button>`;

  const modes = [
    ['tree', 'Tree'],
    ['domain', 'Domain'],
    ['container', 'Container'],
    ['window', 'Window'],
  ];

  const windowOptions =
    state.windows.length > 1
      ? `<select class="select" id="scopeWindow" aria-label="Window">${[
          `<option value="all"${state.windowScope === 'all' ? ' selected' : ''}>All windows</option>`,
          ...state.windows.map((w, i) => `<option value="${w}"${String(state.windowScope) === String(w) ? ' selected' : ''}>Window ${i + 1}</option>`),
        ].join('')}</select>`
      : '';

  const toolbar = `<div class="toolbar">
    <div class="seg" role="group" aria-label="Group tabs by">
      ${modes
        .map(
          ([id, label]) =>
            `<button data-action="set-mode" data-mode="${id}" aria-pressed="${state.mode === id}">${label}</button>`,
        )
        .join('')}
    </div>
    <select class="select" id="format" aria-label="Copy format">${Object.entries(formatLabels)
      .map(([id, label]) => `<option value="${id}"${state.settings.format === id ? ' selected' : ''}>${label}</option>`)
      .join('')}</select>
    <select class="select" id="sort" aria-label="Sort" ${state.mode === 'tree' ? 'disabled title="Tree order follows the tab strip"' : ''}>${[
      ['browser', 'Browser order'],
      ['recent', 'Recently used'],
      ['idle', 'Most idle'],
      ['title', 'Title A–Z'],
      ['domain', 'Domain A–Z'],
    ]
      .map(([id, label]) => `<option value="${id}"${state.sort === id ? ' selected' : ''}>${label}</option>`)
      .join('')}</select>
    ${windowOptions}
    <span class="spacer"></span>
  </div>`;

  const previewLines = formatted.text ? formatted.text.split('\n') : [];
  const previewText = previewLines.slice(0, 14);
  if (previewLines.length > 14) previewText.push('…');
  const previewHtml = previewText.map((line) => `<div class="pv-line">${esc(line) || '&nbsp;'}</div>`).join('');
  const lines = previewLines.length;

  const preview = `<section class="panel">
    <div class="panel-head"><h2>Copy preview</h2><span class="meta">${plural(formatted.count, 'URL')} · ${formatNumber(
      formatted.chars,
    )} characters</span></div>
    ${
      formatted.count
        ? `<div class="preview" data-ui aria-label="Text that will be copied">${previewHtml}</div>`
        : `<div class="panel-body"><p class="field-help">Nothing in this view to copy. Clear the search, or switch window scope.</p></div>`
    }
    <div class="preview-foot"><span>${esc(formatLabels[state.settings.format])}</span><span class="spacer"></span><span>${formatNumber(
      lines,
    )} lines</span></div>
  </section>`;

  const cleanup = `<section class="panel">
    <div class="panel-head"><h2>Clean up</h2></div>
    <div class="cleanup">
      <div class="cleanup-row"><span class="cl-label">Duplicates</span><span class="cl-num">${formatNumber(
        summary.duplicates,
      )}</span>${summary.duplicates ? `<button class="cl-act" data-action="go" data-view="duplicates">Review</button>` : ''}</div>
      <div class="cleanup-row"><span class="cl-label">Idle over ${esc(formatMinutes(state.settings.idleMinutes))}</span><span class="cl-num">${formatNumber(
        summary.idle,
      )}</span>${summary.idle ? `<button class="cl-act" data-action="go" data-view="idle">Unload</button>` : ''}</div>
      <div class="cleanup-row"><span class="cl-label">Already unloaded</span><span class="cl-num">${formatNumber(summary.discarded)}</span></div>
    </div>
  </section>`;

  const rail = `<div class="railcol">${preview}${cleanup}<p class="hint-line"><kbd>Alt Shift C</kbd> copies every open URL from anywhere.</p></div>`;

  let list = groupsHtml(groups);
  if (!shown) {
    list = emptyHtml(
      state.query ? `No tabs match “${state.query}”` : 'No tabs open',
      state.query ? 'Try a shorter word, or search the URL instead.' : 'Open a page and it will appear here.',
      state.query ? `<button class="btn btn-secondary" data-action="clear-search">Clear search</button>` : '',
    );
  }

  return `${headerHtml({ title: 'Tabs', sub, actions, flash: true })}
    ${toolbar}
    <div class="content${state.previewOnly ? ' preview-on' : ''}">
      <div class="listcol">${list}</div>
      ${rail}
    </div>`;
}

// ---------- render: duplicates ----------
function renderDuplicates() {
  const groups = duplicateGroups();
  const closable = groups.reduce((n, g) => n + g.remove.length, 0);
  const protectedCount = groups.reduce((n, g) => n + g.tabs.filter((t) => t.pinned).length, 0);

  const sub = closable
    ? `${plural(closable, 'extra copy', 'extra copies')} across ${plural(groups.length, 'URL')}. Nothing closes until you confirm.`
    : 'Every URL is opened once. Smart matching ignores anchors and tracking parameters.';

  const actions = `<button class="btn btn-primary" data-action="close-duplicates" ${
    closable ? '' : 'disabled'
  }>${icon('trash', 14)} Close ${formatNumber(closable)} duplicate${closable === 1 ? '' : 's'}</button>`;

  const toolbar = `<div class="toolbar">
    <div class="seg" role="group" aria-label="Which copy to keep">
      <button data-action="keep-rule" data-value="recent" aria-pressed="${state.settings.keepRule !== 'oldest'}">Keep newest</button>
      <button data-action="keep-rule" data-value="oldest" aria-pressed="${state.settings.keepRule === 'oldest'}">Keep oldest</button>
    </div>
    <button class="chip-toggle" data-action="toggle-smart" aria-pressed="${state.settings.smartDedupe}">${
      state.settings.smartDedupe ? 'Ignore anchors and tracking' : 'Exact URL match'
    }</button>
    <span class="spacer"></span>
  </div>`;

  if (!groups.length) {
    return `${headerHtml({ title: 'Duplicates', sub, actions, flash: true })}${toolbar}
      ${emptyHtml(
        'No duplicate tabs',
        state.settings.smartDedupe
          ? 'Matching ignores the #anchor and parameters such as utm_source. Pinned tabs are never closed.'
          : 'Matching is exact: the URLs must be identical.',
        `<button class="btn btn-secondary" data-action="go" data-view="settings">Change matching</button>`,
      )}`;
  }

  const body = groups
    .map((group) => {
      const open = !state.collapsed.has('dup:' + group.key);
      const rows = group.tabs
        .map((tab) => {
          const isKeep = tab.id === group.keep.id;
          const chip = isKeep
            ? '<span class="mini-chip good">Keep</span>'
            : tab.pinned
              ? '<span class="mini-chip">Pinned</span>'
              : tab.active
                ? '<span class="mini-chip">In use</span>'
                : '<span class="mini-chip warn">Close</span>';
          return `<div class="row${tab.active ? ' is-current' : ''}" data-ui>
            <button class="row-main" data-action="activate" data-id="${tab.id}" title="${esc(tab.title)} · ${esc(tab.url)}">
              <span class="gutter"></span>
              ${faviconHtml(tab)}
              <span class="row-text">
                <span class="row-title">${esc(tab.title || tab.url)}</span>
                <span class="row-sub">${esc(shortPathOf(tab.url))}</span>
              </span>
              ${chip}
            </button>
            <span class="row-time" title="Last viewed">${formatAge(tab._idle)}</span>
            <span class="row-actions"><button class="row-act" data-action="row-menu" data-id="${tab.id}" title="More actions" aria-label="More actions">${icon(
              'kebab',
              13,
            )}</button></span>
          </div>`;
        })
        .join('');
      return `<div class="group" data-open="${open}">
        <div class="group-head" data-open="${open}">
          <button class="group-toggle" data-action="toggle-group" data-key="${esc('dup:' + group.key)}" aria-expanded="${open}">
            <span class="chev">${icon('chevron', 12)}</span>
            <span class="group-title">${esc(group.label)}</span>
            <span class="group-meta">${group.tabs.length} copies · ${group.remove.length} to close</span>
          </button>
        </div>
        <div class="group-body">${rows}</div>
      </div>`;
    })
    .join('');

  return `${headerHtml({ title: 'Duplicates', sub, actions, flash: true })}${toolbar}
    <div class="content" style="grid-template-columns:minmax(0,1fr)">
      <div class="listcol">${body}
        <p class="hint-line" style="margin-top:12px">${
          protectedCount
            ? `${plural(protectedCount, 'pinned tab')} and the tab you are using are kept even when they are duplicates.`
            : 'Pinned tabs and the tab you are using are never closed.'
        }</p>
      </div>
    </div>`;
}

// ---------- render: idle ----------
function renderIdle() {
  const candidates = idleList();
  const threshold = formatMinutes(state.settings.idleMinutes);
  const selected = candidates.filter((t) => !state.idleExcluded.has(t.id));
  const sub = candidates.length
    ? `${plural(candidates.length, 'tab')} out of view for over ${threshold}. Unloading keeps every tab in the strip.`
    : `Nothing has been out of view for over ${threshold}.`;

  const actions = `<button class="btn btn-primary" data-action="unload-selected" ${
    selected.length ? '' : 'disabled'
  }>${icon('moon', 14)} Unload ${formatNumber(selected.length)} tab${selected.length === 1 ? '' : 's'}</button>`;

  const toolbar = `<div class="toolbar">
    <span class="toolbar-note with-icon">${icon('clock', 13)} Idle over ${esc(threshold)}</span>
    <button class="btn btn-ghost btn-sm" data-action="go" data-view="settings">Change threshold</button>
    <span class="spacer"></span>
    <label class="check-row"><input class="checkbox" type="checkbox" data-action="select-all-idle" ${
      selected.length === candidates.length && candidates.length ? 'checked' : ''
    }> All ${formatNumber(candidates.length)}</label>
  </div>`;

  const auto = state.settings.autoUnload
    ? `Auto-unload is on. It checks every 5 minutes, ${state.settings.skipPinned ? 'skipping pinned tabs' : 'including pinned tabs'}.`
    : 'Auto-unload is off. You can unload manually, or turn it on in Settings.';

  if (!candidates.length) {
    return `${headerHtml({ title: 'Idle tabs', sub, actions, flash: true })}${toolbar}
      ${emptyHtml(
        `Nothing idle past ${threshold}`,
        `${auto} Tabs you have used recently stay loaded.`,
        `<button class="btn btn-secondary" data-action="go" data-view="settings">Open unload settings</button>`,
      )}`;
  }

  const rows = candidates
    .map((tab) => tabRowHtml({ tab, depth: 0 }, { selectable: true }))
    .join('');

  return `${headerHtml({ title: 'Idle tabs', sub, actions, flash: true })}${toolbar}
    <p class="hint-line" style="margin:12px 2px 10px">${esc(auto)}</p>
    <div class="group"><div class="group-body">${rows}</div></div>`;
}

// ---------- render: cookies ----------
function renderCookies() {
  const summary = cookies.summarizeCookies(state.cookieList);
  const activeHost = state.activeTab && /^https?:/.test(state.activeTab.url || '') ? cookies.siteOf(state.activeTab.url) : '';
  const where =
    state.cookieScope === 'tab'
      ? activeHost
        ? `on ${activeHost}`
        : 'in this tab'
      : `across ${plural(summary.sites, 'site')}`;
  const sub = state.cookieLoading
    ? 'Reading cookies from the browser…'
    : `${plural(summary.total, 'cookie')} ${where} · ${plural(summary.session, 'session cookie')}`;

  const actions = `<button class="btn btn-secondary" data-action="cookie-import">${icon('upload', 14)} Import</button>
    <button class="btn btn-secondary" data-action="cookie-export" ${state.cookieList.length ? '' : 'disabled'}>${icon(
      'download',
      14,
    )} Export</button>
    <button class="btn btn-danger" data-action="cookie-clear" ${state.cookieList.length ? '' : 'disabled'}>${icon(
      'erase',
      14,
    )} Clear…</button>`;

  const scopes = [
    ['tab', 'This tab'],
    ['open', 'Open tabs'],
    ['all', 'All browser'],
  ];

  const toolbar = `<div class="toolbar">
    <div class="seg" role="group" aria-label="Cookie scope">
      ${scopes.map(([id, label]) => `<button data-action="cookie-scope" data-scope="${id}" aria-pressed="${state.cookieScope === id}">${label}</button>`).join('')}
    </div>
    <span class="toolbar-note">${esc(scopeLabel())}</span>
    <span class="spacer"></span>
    <button class="btn btn-ghost btn-sm" data-action="cookie-add">${icon('plus', 13)} Add cookie</button>
    ${
      state.cookieScope === 'all'
        ? `<button class="btn btn-ghost btn-sm" data-action="cookie-expand-all">Expand all</button>
           <button class="btn btn-ghost btn-sm" data-action="cookie-collapse-all">Collapse all</button>`
        : ''
    }
  </div>`;

  const head = headerHtml({ title: 'Cookies', sub, actions, flash: true });

  if (state.cookieError) {
    return `${head}${toolbar}${emptyHtml(
      'Cookies could not be read',
      esc(state.cookieError),
      `<button class="btn btn-secondary" data-action="cookie-retry">Try again</button>`,
    )}`;
  }

  if (state.cookieLoading) {
    return `${head}${toolbar}${skeletonHtml()}`;
  }

  const activeIsWeb = state.activeTab && /^https?:/.test(state.activeTab.url || '');
  if (state.cookieScope === 'tab' && !activeIsWeb) {
    return `${head}${toolbar}${emptyHtml(
      'This tab has no cookies',
      'Browser and extension pages do not use cookies. Switch scope to see cookies for open tabs.',
      `<button class="btn btn-secondary" data-action="cookie-scope" data-scope="open">Show open tabs</button>`,
    )}`;
  }

  let groups = cookies.groupCookies(state.cookieList);
  if (state.query.trim()) {
    const q = state.query.trim().toLowerCase();
    groups = groups
      .map((g) => ({
        ...g,
        cookies: g.cookies.filter(
          (c) => c.name.toLowerCase().includes(q) || c.domain.toLowerCase().includes(q) || String(c.value).toLowerCase().includes(q),
        ),
        count: 0,
      }))
      .map((g) => ({ ...g, count: g.cookies.length }))
      .filter((g) => g.count);
  }

  if (!groups.length) {
    return `${head}${toolbar}${emptyHtml(
      state.query ? `No cookies match “${state.query}”` : 'No cookies in this scope',
      state.query
        ? 'Try the cookie name or the domain.'
        : state.cookieScope === 'tab'
          ? 'This site has not set any cookies in this browser.'
          : 'Nothing is stored for the tabs that are open.',
    )}`;
  }

  const CAP = 60;
  const body = groups
    .map((group) => {
      const open = state.cookieOpen.has(group.site) || !!state.query.trim();
      const expanded = state.cookieExpanded.has(group.site);
      const visible = expanded ? group.cookies : group.cookies.slice(0, CAP);
      const rows = visible
        .map((cookie) => {
          const expiry = cookies.formatExpiry(cookie);
          const flags = [
            cookie.secure ? 'Secure' : '',
            cookie.httpOnly ? 'HttpOnly' : '',
            cookie.sameSite === 'strict' ? 'Strict' : cookie.sameSite === 'lax' ? 'Lax' : cookie.sameSite === 'no_restriction' ? 'None' : '',
            cookie.partitionKey ? 'Partitioned' : '',
          ]
            .filter(Boolean)
            .join(' · ');
          const key = cookies.cookieKey(cookie);
          return `<div class="cookie-row" data-ui>
            <button class="cookie-main" data-action="cookie-edit" data-key="${esc(key)}" title="Edit ${esc(cookie.name)}">
              <span class="cookie-name">${esc(cookie.name)}</span>
              <span class="cookie-value">${cookie.value ? esc(cookie.value) : '<span class="muted">(empty)</span>'}${
                flags ? ` <span class="cookie-flags">· ${esc(flags)}</span>` : ''
              }</span>
            </button>
            <div class="cookie-end">
              <span class="cookie-exp${expiry.session ? ' session' : ''}">${expiry.text}</span>
              <span class="cookie-actions">
                <button class="row-act" data-action="cookie-edit" data-key="${esc(key)}" title="Edit" aria-label="Edit ${esc(cookie.name)}">${icon(
                  'pencil',
                  13,
                )}</button>
                <button class="row-act danger" data-action="cookie-delete" data-key="${esc(key)}" title="Delete" aria-label="Delete ${esc(
                  cookie.name,
                )}">${icon('trash', 13)}</button>
              </span>
            </div>
          </div>`;
        })
        .join('');
      const more =
        group.cookies.length > visible.length
          ? `<div class="cookie-row"><button class="btn btn-ghost btn-sm" data-action="cookie-show-all" data-site="${esc(group.site)}">Show the other ${formatNumber(
              group.cookies.length - visible.length,
            )} cookies</button></div>`
          : '';
      return `<div class="cookie-group group" data-open="${open}">
        <div class="group-head" data-open="${open}">
          <button class="group-toggle" data-action="cookie-toggle" data-site="${esc(group.site)}" aria-expanded="${open}">
            <span class="chev">${icon('chevron', 12)}</span>
            <span class="group-title">${esc(group.site)}</span>
            <span class="group-meta">${plural(group.count ?? group.cookies.length, 'cookie')}</span>
          </button>
        </div>
        <div class="group-body">${rows}${more}</div>
      </div>`;
    })
    .join('');

  const partitioned = state.cookieList.filter((c) => c.partitionKey).length;
  const flagPanel = `<section class="panel">
    <div class="panel-head"><h2>Flags in this scope</h2></div>
    <div class="cleanup">
      <div class="cleanup-row"><span class="cl-label">Secure</span><span class="cl-num">${formatNumber(summary.secure)}</span></div>
      <div class="cleanup-row"><span class="cl-label">HttpOnly</span><span class="cl-num">${formatNumber(summary.httpOnly)}</span></div>
      <div class="cleanup-row"><span class="cl-label">Session</span><span class="cl-num">${formatNumber(summary.session)}</span></div>
      <div class="cleanup-row"><span class="cl-label">Partitioned</span><span class="cl-num">${formatNumber(partitioned)}</span></div>
    </div>
  </section>`;

  const strip = `<div class="cookie-summary narrow-only">
    <span><b>${formatNumber(summary.secure)}</b> Secure</span>
    <span><b>${formatNumber(summary.httpOnly)}</b> HttpOnly</span>
    <span><b>${formatNumber(partitioned)}</b> Partitioned</span>
    <span><b>${plural(summary.sites, 'site')}</b></span>
  </div>`;

  return `${head}${toolbar}${strip}
    <div class="content cookie-content">
      <div class="listcol">${body}</div>
      <div class="railcol">${flagPanel}</div>
    </div>
    <p class="hint-line" style="margin-top:12px">Choose a cookie to change its value, domain, path or flags. Exports include HttpOnly cookies and partition keys.</p>`;
}

// ---------- render: settings ----------
function renderSettings() {
  const s = state.settings;
  const thresholdValue = s.idleMinutes % 1440 === 0 ? s.idleMinutes / 1440 : s.idleMinutes % 60 === 0 ? s.idleMinutes / 60 : s.idleMinutes;
  const thresholdUnit = s.idleMinutes % 1440 === 0 ? 1440 : s.idleMinutes % 60 === 0 ? 60 : 1;
  const prepared = scopedTabs(prepareTabs());
  const idle = idleCandidates(prepared, s, Date.now(), state.lastAccess);
  const sampleGroups = buildGroups(prepared.slice(0, 8), {
    mode: 'tree',
    sort: 'browser',
    windowOrder: windowOrder(),
    singleWindow: true,
    treeSource: s.treeSource,
  });
  const sampleFull = formatTabs(sampleGroups, { format: s.format, indent: s.indent, headings: s.headings }).text;
  const sample = sampleFull ? sampleFull.split('\n').slice(0, 4).join('\n') + (sampleFull.split('\n').length > 4 ? '\n…' : '') : '';
  const keeps = formatNumber(s.idleMinutes);
  const indentLabels = { '2': '2 spaces', '4': '4 spaces', tab: 'tabs', arrow: 'arrows' };
  const unloadSummary = `${formatMinutes(s.idleMinutes)} · automatic ${s.autoUnload ? 'on' : 'off'}`;
  const copySummary = `${formatLabels[s.format]} · ${indentLabels[s.indent] || '2 spaces'} · headings ${s.headings ? 'on' : 'off'}`;
  const tagCounts = new Map();
  for (const name of Object.values(state.tags)) tagCounts.set(name, (tagCounts.get(name) || 0) + 1);
  const tagChips = [...tagCounts.entries()].map(([name, n]) => `<span class="tag"><b>${esc(name)}</b> ${n}</span>`).join('');
  const browserName = state.demo ? 'Preview (sample data)' : `${state.browser.name} ${state.browser.version}`.trim();
  const treeLine = state.features.tree.length
    ? `Read from ${state.features.tree.join(', ')}`
    : s.treeSource === 'off'
      ? 'Off, tabs are flat'
      : 'From each tab’s opener';
  const containerLine = state.features.container.length
    ? `Exposed as ${state.features.container.join(', ')}`
    : 'Not exposed by the browser; tags and groups are local';
  const groupsLine = `${plural(state.tabGroups.size, 'tab group')}`;

  const switchRow = (key, title, desc) => `<div class="switch-row">
      <div class="sw-text"><div class="sw-title">${title}</div><div class="sw-desc">${desc}</div></div>
      <button class="switch" role="switch" aria-checked="${!!s[key]}" aria-label="${esc(title)}" data-action="toggle-setting" data-key="${key}"></button>
    </div>`;

  return `${headerHtml({
    title: 'Settings',
    sub: 'Changes save as you go.',
    actions: state.saveVisibleUntil > Date.now() ? `<span class="toolbar-note">${icon('check', 13)} Saved</span>` : '',
    flash: true,
  })}
  <div class="settings">
    <section class="srow">
      <div class="slabel"><h2>Unloading</h2><p>A tab left out of view for the threshold is unloaded. It stays in the tab strip and reloads when you pick it.</p><p class="field-help" style="margin-top:10px">${esc(unloadSummary)}</p></div>
      <div class="spanel">
        <div class="field">
          <span class="field-label">Idle threshold</span>
          <div class="inline-controls">
            <input class="input num" id="idleAmount" type="number" min="1" max="10080" value="${thresholdValue}" aria-label="Idle threshold">
            <select class="select" id="idleUnit" aria-label="Threshold unit">
              <option value="1"${thresholdUnit === 1 ? ' selected' : ''}>minutes</option>
              <option value="60"${thresholdUnit === 60 ? ' selected' : ''}>hours</option>
              <option value="1440"${thresholdUnit === 1440 ? ' selected' : ''}>days</option>
            </select>
          </div>
          <span class="field-help">Now ${formatNumber(idle.length)} would qualify.</span>
        </div>
        ${switchRow('autoUnload', 'Unload automatically', 'Checks every 5 minutes while the browser is open.')}
        ${switchRow('skipPinned', 'Skip pinned tabs', 'Pinned tabs are never unloaded.')}
        ${switchRow('skipAudible', 'Skip tabs playing audio', 'Anything making sound stays loaded.')}
        ${switchRow('skipActive', 'Skip the current tab', 'The tab you are looking at stays loaded.')}
      </div>
    </section>

    <section class="srow">
      <div class="slabel"><h2>Copying</h2><p>The format applies to the Copy button, the preview and the Alt Shift C shortcut.</p><p class="field-help" style="margin-top:10px">${esc(copySummary)}</p></div>
      <div class="spanel">
        <div class="field"><span class="field-label">Format</span>
          <select class="select" data-setting="format">${Object.entries(formatLabels)
            .map(([id, label]) => `<option value="${id}"${s.format === id ? ' selected' : ''}>${label}</option>`)
            .join('')}</select>
        </div>
        <div class="field"><span class="field-label">Indent</span>
          <select class="select" data-setting="indent">${[
            ['2', '2 spaces'],
            ['4', '4 spaces'],
            ['tab', 'Tab'],
            ['arrow', 'Arrows'],
          ]
            .map(([id, label]) => `<option value="${id}"${s.indent === id ? ' selected' : ''}>${label}</option>`)
            .join('')}</select>
          <span class="field-help">Applied to URLs, titles and nested lists.</span>
        </div>
        ${switchRow('headings', 'Group headings', 'Write the domain or window name above each group.')}
        <div class="settings-preview" aria-label="Copy preview">${esc(sample || 'Open a few tabs to see a preview.')}</div>
      </div>
    </section>

    <section class="srow">
      <div class="slabel"><h2>Brave and containers</h2><p>Brave does not expose container names or tree-tab parents to extensions yet. Tree nesting falls back to the tab that opened each tab.</p></div>
      <div class="spanel">
        <div class="status-list">
          <div class="sl"><span>Browser</span><b>${esc(browserName)}</b></div>
          <div class="sl"><span>Tree tabs</span><b>${esc(treeLine)}</b></div>
          <div class="sl"><span>Containers</span><b>${esc(containerLine)}</b></div>
          <div class="sl"><span>Tab groups</span><b>${esc(groupsLine)}</b></div>
        </div>
        <div class="field"><span class="field-label">Tree order</span>
          <select class="select" data-setting="treeSource">
            <option value="auto"${s.treeSource === 'auto' ? ' selected' : ''}>Automatic</option>
            <option value="opener"${s.treeSource === 'opener' ? ' selected' : ''}>Opener only</option>
            <option value="off"${s.treeSource === 'off' ? ' selected' : ''}>Flat list</option>
          </select>
          <span class="field-help">Off makes every tab a root.</span>
        </div>
        <div class="field"><span class="field-label">Browser identity</span>
          <select class="select" data-setting="browserOverride">
            <option value="auto"${s.browserOverride === 'auto' ? ' selected' : ''}>Detect automatically</option>
            <option value="brave"${s.browserOverride === 'brave' ? ' selected' : ''}>Brave</option>
            <option value="chrome"${s.browserOverride === 'chrome' ? ' selected' : ''}>Chrome</option>
          </select>
        </div>
        ${switchRow('containerFromGroups', 'Use tab groups as containers', 'A tab in a group is treated as belonging to that container.')}
        <div class="field"><span class="field-label">Container tags</span>
          <div class="tag-list">${tagChips || '<span class="field-help">None yet. Use a tab’s menu to assign one.</span>'}</div>
          ${tagChips ? `<button class="btn btn-ghost btn-sm" data-action="clear-tags">Clear tags</button>` : ''}
        </div>
      </div>
    </section>

    <section class="srow">
      <div class="slabel"><h2>Keyboard</h2><p>Shortcuts work while any window is focused. The browser may assign a different key if one is taken.</p></div>
      <div class="spanel">
        <div class="shortcut-row"><span class="sr-name">Copy every open tab</span><kbd>Alt Shift C</kbd></div>
        <div class="shortcut-row"><span class="sr-name">Close duplicate tabs</span><kbd>Alt Shift D</kbd></div>
        <div class="shortcut-row"><span class="sr-name">Unload idle tabs</span><kbd>Alt Shift U</kbd></div>
        <div class="field">
          <span class="field-help">Change them at <span class="mono">${
            state.browser.name === 'Brave' ? 'brave://extensions/shortcuts' : 'chrome://extensions/shortcuts'
          }</span></span>
          <button class="btn btn-ghost btn-sm" data-action="copy-shortcuts-url">Copy link</button>
        </div>
      </div>
    </section>

    <section class="srow">
      <div class="slabel"><h2>Reset</h2><p>Settings live in this browser profile. Container tags are stored per open tab.</p></div>
      <div class="spanel">
        <div class="inline-controls">
          <button class="btn btn-secondary" data-action="reset-settings">Reset settings</button>
          <button class="btn btn-secondary" data-action="clear-tags">Clear container tags</button>
        </div>
        <p class="field-help">Threshold ${keeps} minutes. Cookies are not changed by a reset.</p>
      </div>
    </section>
  </div>`;
}

// ---------- dialogs ----------
function showDialog(html, mount) {
  els.dialog.innerHTML = html;
  if (!els.dialog.open) els.dialog.showModal();
  if (mount) mount(els.dialog);
}

function closeDialog() {
  if (els.dialog.open) els.dialog.close();
  dialogState.onConfirm = null;
}

function dialogHead(title, sub) {
  return `<div class="dialog-head"><div style="flex:1"><h2 id="dialogTitle">${esc(title)}</h2>${
    sub ? `<p class="dsub">${sub}</p>` : ''
  }</div><button class="icon-btn" data-action="close-dialog" aria-label="Close">${icon('x', 16)}</button></div>`;
}

function confirmDialog({ title, body, confirmLabel, danger = false, onConfirm }) {
  dialogState.onConfirm = onConfirm;
  showDialog(`${dialogHead(title)}
    <div class="dialog-body">${body}</div>
    <div class="dialog-foot"><button class="btn btn-secondary" data-action="close-dialog">Cancel</button>
      <button class="btn ${danger ? 'btn-danger-solid' : 'btn-primary'}" data-action="confirm-yes">${esc(confirmLabel)}</button></div>`,
    () => document.querySelector('[data-action="close-dialog"]')?.focus());
}

function openExportDialog() {
  const list = state.cookieList;
  const json = cookies.exportJson(list);
  const summary = cookies.summarizeCookies(list);
  const name = `tab-atlas-cookies-${new Date().toISOString().slice(0, 10)}.json`;
  showDialog(`${dialogHead('Export cookies', `${plural(summary.total, 'cookie')} from ${esc(scopePhrase())}.`)}
    <div class="dialog-body">
      <div class="import-stats"><span><b>${plural(summary.sites, 'site')}</b></span><span><b>${formatNumber(
        summary.session,
      )}</b> session</span><span><b>${formatNumber(summary.httpOnly)}</b> HttpOnly</span></div>
      <pre class="preview" data-ui style="max-height:220px">${esc(json.length > 6000 ? json.slice(0, 6000) + '\n…' : json)}</pre>
      <p class="field-help">The file includes values, flags and expiry dates. Import it in another profile to restore them.</p>
    </div>
    <div class="dialog-foot"><span class="left">${esc(name)}</span>
      <button class="btn btn-secondary" data-action="export-copy">${icon('copy', 13)} Copy JSON</button>
      <button class="btn btn-primary" data-action="export-download">${icon('download', 14)} Download</button></div>`,
    () => document.querySelector('[data-action="export-download"]')?.focus());
}

function downloadJson(text) {
  const name = `tab-atlas-cookies-${new Date().toISOString().slice(0, 10)}.json`;
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  closeDialog();
  flash(`Exported ${plural(state.cookieList.length, 'cookie')} to ${name}.`);
}

function openImportDialog() {
  dialogState.importText = '';
  showDialog(`${dialogHead('Import cookies', 'Paste an export, or choose a JSON file. Existing cookies are skipped unless you allow overwriting.')}
    <div class="dialog-body">
      <div class="field">
        <label class="btn btn-secondary" style="cursor:pointer">${icon('file', 14)} Choose a file
          <input id="importFile" type="file" accept="application/json,.json" class="sr-only">
        </label>
        <span class="field-help">A Tab Atlas export, or an array of cookies.</span>
      </div>
      <textarea class="input" id="importText" placeholder='[{ "name": "session", "value": "…", "domain": "kestrel.dev", "path": "/", "secure": true }]' aria-label="Cookie JSON"></textarea>
      <div class="import-preview" id="importPreview"><p class="field-help">Nothing pasted yet.</p></div>
      <label class="check-row"><input class="checkbox" id="skipExisting" type="checkbox" checked> Keep cookies that already exist</label>
    </div>
    <div class="dialog-foot"><button class="btn btn-secondary" data-action="close-dialog">Cancel</button>
      <button class="btn btn-primary" data-action="import-run" id="importRun" disabled>Import</button></div>`,
    (dialog) => {
      const area = dialog.querySelector('#importText');
      const preview = dialog.querySelector('#importPreview');
      const run = dialog.querySelector('#importRun');
      const file = dialog.querySelector('#importFile');
      const update = () => {
        dialogState.importText = area.value;
        const parsed = cookies.parseImport(area.value);
        const sites = new Set(parsed.cookies.map((c) => c.domain.replace(/^\./, '')));
        preview.innerHTML = parsed.cookies.length
          ? `<div class="import-stats"><span><b>${formatNumber(parsed.cookies.length)}</b> cookies</span><span><b>${formatNumber(
              sites.size,
            )}</b> sites</span><span><b>${formatNumber(parsed.cookies.filter((c) => c.session).length)}</b> session</span></div>
             ${parsed.errors.length ? `<div class="import-errors">${esc(parsed.errors.join(' '))}</div>` : ''}`
          : `<p class="field-help">${esc(parsed.errors[0] || 'Nothing pasted yet.')}</p>`;
        run.disabled = !parsed.cookies.length;
        run.textContent = parsed.cookies.length ? `Import ${formatNumber(parsed.cookies.length)} cookies` : 'Import';
      };
      area.addEventListener('input', update);
      file.addEventListener('change', () => {
        const chosen = file.files && file.files[0];
        if (!chosen) return;
        const reader = new FileReader();
        reader.onload = () => {
          area.value = String(reader.result || '');
          update();
        };
        reader.readAsText(chosen);
      });
      area.focus();
    });
}

function openClearDialog() {
  const ctx = { activeUrl: state.activeTab?.url || '', tabs: state.tabs };
  const scopes = [
    { id: 'tab', title: 'This site', sub: state.activeTab ? cookies.siteOf(state.activeTab.url) || 'No site in this tab' : 'No active tab' },
    { id: 'open', title: 'Every open tab', sub: `${plural(new Set(state.tabs.map((t) => cookies.siteOf(t.url)).filter(Boolean)).size, 'site')} across your open tabs` },
    { id: 'all', title: 'All cookies in this browser', sub: 'Every cookie this profile can read' },
  ];
  const selected = state.cookieScope;
  showDialog(`${dialogHead('Clear cookies', 'This removes cookies only. localStorage, IndexedDB and the cache are untouched.')}
    <div class="dialog-body">
      <div class="radio-list" role="radiogroup" aria-label="Cookie scope">
        ${scopes
          .map(
            (scope) => `<label class="radio-row"><input type="radio" name="clearScope" value="${scope.id}" ${
              scope.id === selected ? 'checked' : ''
            }><span><span class="rr-main">${scope.title}</span><span class="rr-sub">${esc(scope.sub)} · <span class="num" id="count-${
              scope.id
            }">counting…</span></span></span></label>`,
          )
          .join('')}
      </div>
      <p class="notice">Clearing signs you out of those sites. There is no undo.</p>
    </div>
    <div class="dialog-foot"><button class="btn btn-secondary" data-action="close-dialog">Cancel</button>
      <button class="btn btn-danger-solid" data-action="clear-run">Clear cookies</button></div>`,
    async () => {
      els.dialog.querySelector('input[name="clearScope"]')?.focus();
      for (const scope of scopes) {
        try {
          const list = isExtension()
            ? await cookies.listCookies(scope.id, ctx)
            : await demo.demoListCookies(scope.id, ctx);
          const el = document.getElementById(`count-${scope.id}`);
          if (el) el.textContent = plural(list.length, 'cookie');
        } catch {
          const el = document.getElementById(`count-${scope.id}`);
          if (el) el.textContent = 'unavailable';
        }
      }
    });
}

function openCookieEditor(cookie) {
  const key = cookie ? cookies.cookieKey(cookie) : '';
  dialogState.cookieKey = key;
  const expiry = cookie && cookie.expirationDate ? new Date(cookie.expirationDate * 1000) : null;
  const local = expiry
    ? `${expiry.getFullYear()}-${String(expiry.getMonth() + 1).padStart(2, '0')}-${String(expiry.getDate()).padStart(2, '0')}T${String(
        expiry.getHours(),
      ).padStart(2, '0')}:${String(expiry.getMinutes()).padStart(2, '0')}`
    : '';
  showDialog(`${dialogHead(cookie ? 'Edit cookie' : 'Add cookie', cookie ? esc(cookie.domain) : 'A cookie belongs to a domain and a path.')}
    <div class="dialog-body">
      <p class="import-errors" id="dialogError" role="alert"></p>
      <form id="cookieForm" class="form-grid" autocomplete="off">
        <div class="form-field"><label for="cName">Name</label><input class="input" id="cName" name="name" value="${esc(
          cookie?.name || '',
        )}" required></div>
        <div class="form-field"><label for="cDomain">Domain</label><input class="input mono" id="cDomain" name="domain" value="${esc(
          cookie?.domain || (state.activeTab ? cookies.siteOf(state.activeTab.url) : ''),
        )}" placeholder="github.com" required></div>
        <div class="form-field full"><label for="cValue">Value</label><input class="input mono" id="cValue" name="value" value="${esc(
          cookie?.value || '',
        )}"></div>
        <div class="form-field"><label for="cPath">Path</label><input class="input mono" id="cPath" name="path" value="${esc(
          cookie?.path || '/',
        )}"></div>
        <div class="form-field"><label for="cSameSite">SameSite</label><select class="select" id="cSameSite" name="sameSite">${cookies.SAME_SITE.map(
          (value) =>
            `<option value="${value}"${(cookie?.sameSite || 'unspecified') === value ? ' selected' : ''}>${
              value === 'no_restriction' ? 'None' : value.charAt(0).toUpperCase() + value.slice(1)
            }</option>`,
        ).join('')}</select></div>
        <div class="form-field"><label for="cExpires">Expires</label><input class="input" id="cExpires" name="expires" type="datetime-local" value="${local}"></div>
        <div class="form-field" style="align-content:end"><label class="check-row"><input class="checkbox" type="checkbox" id="cSession" name="session" ${
          cookie ? (cookie.session ? 'checked' : '') : 'checked'
        }> Session cookie</label></div>
        <div class="form-field full"><div class="inline-controls">
          <label class="check-row"><input class="checkbox" type="checkbox" id="cSecure" name="secure" ${cookie?.secure ? 'checked' : ''}> Secure</label>
          <label class="check-row"><input class="checkbox" type="checkbox" id="cHttpOnly" name="httpOnly" ${
            cookie?.httpOnly ? 'checked' : ''
          }> HttpOnly</label>
          ${cookie?.partitionKey ? `<span class="mini-chip">Partitioned · ${esc(cookie.partitionKey.topLevelSite || '')}</span>` : ''}
        </div></div>
      </form>
      ${cookie ? '<p class="field-help">Changing the name, domain or path moves the cookie. The old one is removed first.</p>' : ''}
    </div>
    <div class="dialog-foot">${cookie ? `<button class="btn btn-danger" data-action="cookie-delete-confirm" style="margin-right:auto">Delete</button>` : ''}
      <button class="btn btn-secondary" data-action="close-dialog">Cancel</button>
      <button class="btn btn-primary" data-action="save-cookie">${cookie ? 'Save changes' : 'Add cookie'}</button></div>`,
    () => {
      const form = document.getElementById('cookieForm');
      if (form) form.addEventListener('submit', (e) => e.preventDefault());
      const name = document.getElementById('cName');
      if (name) {
        name.focus();
        name.setSelectionRange(name.value.length, name.value.length);
      }
      const session = document.getElementById('cSession');
      const expires = document.getElementById('cExpires');
      const sync = () => {
        expires.disabled = session.checked;
      };
      session.addEventListener('change', sync);
      sync();
    });
}

function openAssignDialog(tabId) {
  const tab = state.tabs.find((t) => t.id === tabId);
  const names = [...new Set(Object.values(state.tags))].sort((a, b) => a.localeCompare(b));
  showDialog(`${dialogHead('Assign a container', tab ? esc(tab.title || tab.url) : 'This tab')}
    <div class="dialog-body">
      <div class="form-field"><label for="containerName">Container name</label>
        <input class="input" id="containerName" list="containerNames" value="${esc(state.tags[String(tabId)] || '')}" placeholder="Work, Research, Shopping…">
        <datalist id="containerNames">${names.map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist>
      </div>
      <p class="field-help">Brave keeps containers private from extensions today. A tag here groups tabs in Tab Atlas without touching the browser’s own storage partitions.</p>
    </div>
    <div class="dialog-foot"><button class="btn btn-secondary" data-action="close-dialog">Cancel</button>
      <button class="btn btn-primary" data-action="assign-container" data-id="${tabId}">Save tag</button></div>`,
    () => document.getElementById('containerName')?.focus());
}

// ---------- menus ----------
function openRowMenu(anchor, tabId) {
  const tab = prepareTabs().find((t) => t.id === tabId);
  if (!tab) return;
  const items = [
    { action: 'activate', label: 'Switch to this tab', icon: 'arrow' },
    { action: 'copy-row', label: 'Copy URL and title', icon: 'copy' },
    { action: 'assign', label: 'Assign container…', icon: 'box' },
    { sep: true },
  ];
  if (!tab.discarded) items.push({ action: 'unload-one', label: 'Unload this tab', icon: 'moon' });
  items.push({ action: 'close-tab', label: 'Close this tab', icon: 'trash', danger: true });

  els.menu.innerHTML = items
    .map((item) =>
      item.sep
        ? '<div class="menu-sep"></div>'
        : `<button class="menu-item ${item.danger ? 'danger' : ''}" role="menuitem" data-menu-action="${item.action}" data-id="${tabId}">${icon(
            item.icon,
            14,
          )} ${item.label}</button>`,
    )
    .join('');
  els.menu.hidden = false;
  const rect = anchor.getBoundingClientRect();
  const width = els.menu.offsetWidth || 200;
  const height = els.menu.offsetHeight || 220;
  let left = Math.min(rect.right - width, window.innerWidth - width - 8);
  left = Math.max(8, left);
  let top = rect.bottom + 4;
  if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 4);
  els.menu.style.left = left + 'px';
  els.menu.style.top = top + 'px';
  const first = els.menu.querySelector('button');
  if (first) first.focus({ preventScroll: true });
}

function closeMenu() {
  els.menu.hidden = true;
  els.menu.innerHTML = '';
}

// ---------- events ----------
function bindEvents() {
  els.railNav.addEventListener('click', onActionClick);
  els.mobileNav.addEventListener('click', onActionClick);
  els.view.addEventListener('click', onActionClick);

  els.view.addEventListener('change', async (e) => {
    const checkboxAction = e.target.closest('[data-action]')?.dataset.action;
    if (checkboxAction === 'select-all-idle') {
      const all = idleList();
      if (e.target.checked) state.idleExcluded.clear();
      else for (const t of all) state.idleExcluded.add(t.id);
      render();
      return;
    }
    if (checkboxAction === 'toggle-idle') {
      const id = Number(e.target.closest('[data-action]').dataset.id);
      if (e.target.checked) state.idleExcluded.delete(id);
      else state.idleExcluded.add(id);
      render();
      return;
    }
    const field = e.target.closest('[data-setting]');
    if (field) {
      const key = field.dataset.setting;
      await saveSetting(key, field.value);
      return;
    }
    if (e.target.id === 'idleAmount' || e.target.id === 'idleUnit') {
      const amount = Math.max(1, Math.min(10080, Number(document.getElementById('idleAmount').value) || 60));
      const unit = Number(document.getElementById('idleUnit').value) || 1;
      await saveSetting('idleMinutes', Math.max(1, Math.min(10080, Math.round(amount * unit))));
      return;
    }
    if (e.target.id === 'format') await saveSetting('format', e.target.value);
    if (e.target.id === 'sort') {
      state.sort = e.target.value;
      render();
    }
    if (e.target.id === 'scopeWindow') {
      state.windowScope = e.target.value;
      render();
    }
  });

  els.search.addEventListener('input', () => {
    state.query = els.search.value;
    scheduleRender();
  });

  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
    if ((e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) && !typing && state.view !== 'settings') {
      e.preventDefault();
      els.search.focus();
      els.search.select();
    }
    if (e.key === 'Escape') {
      if (!els.menu.hidden) {
        closeMenu();
        return;
      }
      if (document.activeElement === els.search) {
        els.search.value = '';
        state.query = '';
        render();
      }
    }
  });

  document.addEventListener('click', (e) => {
    if (!els.menu.hidden && !els.menu.contains(e.target) && !e.target.closest('[data-action="row-menu"]')) closeMenu();
  });
  window.addEventListener('scroll', closeMenu, true);
  window.addEventListener('resize', () => scheduleRender());

  els.menu.addEventListener('click', (e) => {
    const item = e.target.closest('[data-menu-action]');
    if (!item) return;
    const id = Number(item.dataset.id);
    const action = item.dataset.menuAction;
    closeMenu();
    if (action === 'close-tab') {
      const tab = prepareTabs().find((t) => t.id === id);
      confirmDialog({
        title: 'Close this tab?',
        body: `<p class="field-help">${esc(tab?.title || 'This tab')}</p><p class="field-help" style="margin-top:8px">${esc(
          tab?.url || '',
        )}</p>`,
        confirmLabel: 'Close tab',
        danger: true,
        onConfirm: () => closeTabs([id]),
      });
    } else if (action === 'assign') openAssignDialog(id);
    else if (action === 'activate') activateTab(id);
    else if (action === 'copy-row') {
      const tab = prepareTabs().find((t) => t.id === id);
      copyTabText(tab);
    } else if (action === 'unload-one') unloadTabs([id]);
  });

  els.dialog.addEventListener('click', onDialogClick);
  els.dialog.addEventListener('close', () => {
    dialogState.cookieKey = null;
    dialogState.onConfirm = null;
  });

  els.refresh.addEventListener('click', async () => {
    els.refresh.querySelector('svg')?.classList.add('spin');
    await reload();
    setTimeout(() => els.refresh.querySelector('svg')?.classList.remove('spin'), 400);
  });
  els.openTab.addEventListener('click', () => {
    if (isExtension()) chrome.tabs.create({ url: chrome.runtime.getURL('index.html') });
    else window.open(location.href, '_blank');
  });

  const applyView = (view) => {
    if (view === state.view) return;
    state.view = view;
    state.query = '';
    els.search.value = '';
    if (view === 'cookies') loadCookies();
    else render();
  };

  window.addEventListener('hashchange', () => applyView(viewFromHash()));
  window.addEventListener('popstate', () => applyView(viewFromHash()));
}

function viewFromHash() {
  const id = (location.hash || '').replace(/^#\/?/, '');
  return NAV.some((n) => n.id === id) ? id : 'tabs';
}

function go(view) {
  if (state.view === view) return;
  state.query = '';
  els.search.value = '';
  const target = `#/${view}`;
  if (location.hash === target) {
    state.view = view;
    if (view === 'cookies') loadCookies();
    else render();
  } else {
    location.hash = target;
  }
}

async function onActionClick(e) {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  const id = btn.dataset.id ? Number(btn.dataset.id) : null;
  const key = btn.dataset.key;

  switch (action) {
    case 'go':
      go(btn.dataset.view);
      break;
    case 'retry':
      state.booted = false;
      render();
      await boot();
      break;
    case 'activate':
      activateTab(id);
      break;
    case 'copy-all': {
      const { groups } = tabsViewData();
      copyPayload(groups);
      break;
    }
    case 'copy-group': {
      const group = state.lastGroups.find((g) => g.key === key);
      if (group) copyPayload([{ ...group, label: null }], { headings: false });
      break;
    }
    case 'copy-row': {
      const tab = prepareTabs().find((t) => t.id === id);
      copyTabText(tab);
      break;
    }
    case 'toggle-group': {
      if (state.collapsed.has(key)) state.collapsed.delete(key);
      else state.collapsed.add(key);
      render();
      break;
    }
    case 'set-mode':
      state.mode = btn.dataset.mode;
      render();
      break;
    case 'toggle-preview':
      state.previewOnly = !state.previewOnly;
      render();
      break;
    case 'clear-search':
      state.query = '';
      els.search.value = '';
      render();
      break;
    case 'row-menu':
      openRowMenu(btn, id);
      break;
    case 'unload-one':
      unloadTabs([id]);
      break;
    case 'unload-selected': {
      const ids = idleList()
        .filter((t) => !state.idleExcluded.has(t.id))
        .map((t) => t.id);
      if (ids.length) {
        confirmDialog({
          title: `Unload ${plural(ids.length, 'tab')}?`,
          body: '<p class="field-help">They stay in the tab strip and reload when you pick them. Anything playing audio or pinned is skipped by your settings.</p>',
          confirmLabel: `Unload ${formatNumber(ids.length)}`,
          onConfirm: () => unloadTabs(ids),
        });
      }
      break;
    }
    case 'keep-rule':
      await saveSetting('keepRule', btn.dataset.value);
      break;
    case 'toggle-smart':
      await saveSetting('smartDedupe', !state.settings.smartDedupe);
      break;
    case 'close-duplicates': {
      const groups = duplicateGroups();
      const ids = groups.flatMap((g) => g.remove.map((t) => t.id));
      if (!ids.length) return;
      confirmDialog({
        title: `Close ${plural(ids.length, 'duplicate')}?`,
        body: `<p class="field-help">Keeping the ${
          state.settings.keepRule === 'oldest' ? 'oldest' : 'most recent'
        } copy of each URL. Pinned tabs and the tab you are using are never closed.</p>`,
        confirmLabel: `Close ${formatNumber(ids.length)} tabs`,
        danger: true,
        onConfirm: () => closeTabs(ids),
      });
      break;
    }
    case 'toggle-setting':
      await toggleSetting(btn.dataset.key);
      break;
    case 'reset-settings':
      confirmDialog({
        title: 'Reset settings?',
        body: '<p class="field-help">Threshold, copy format and unload rules return to their defaults. Container tags stay.</p>',
        confirmLabel: 'Reset settings',
        danger: true,
        onConfirm: async () => {
          state.settings = await setSettings({ ...DEFAULT_SETTINGS });
          closeDialog();
          render();
          flash('Settings reset.');
        },
      });
      break;
    case 'clear-tags':
      confirmDialog({
        title: 'Clear container tags?',
        body: '<p class="field-help">Tabs keep their place in the browser; only the local container labels are removed.</p>',
        confirmLabel: 'Clear tags',
        danger: true,
        onConfirm: async () => {
          await clearTags();
          state.tags = {};
          closeDialog();
          await reload();
          flash('Container tags cleared.');
        },
      });
      break;
    case 'copy-shortcuts-url': {
      const url = (state.browser.name === 'Brave' ? 'brave' : 'chrome') + '://extensions/shortcuts';
      copyText(url, `Copied ${url}.`);
      break;
    }
    case 'cookie-scope':
      if (state.cookieScope !== btn.dataset.scope) {
        state.cookieScope = btn.dataset.scope;
        state.cookieOpen.clear();
        state.cookieExpanded.clear();
        await loadCookies();
      }
      break;
    case 'cookie-toggle': {
      const site = btn.dataset.site;
      if (state.cookieOpen.has(site)) state.cookieOpen.delete(site);
      else state.cookieOpen.add(site);
      render();
      break;
    }
    case 'cookie-show-all':
      state.cookieExpanded.add(btn.dataset.site);
      render();
      break;
    case 'cookie-expand-all': {
      for (const g of cookies.groupCookies(state.cookieList)) state.cookieOpen.add(g.site);
      render();
      break;
    }
    case 'cookie-collapse-all':
      state.cookieOpen.clear();
      render();
      break;
    case 'cookie-edit': {
      const cookie = state.cookieList.find((c) => cookies.cookieKey(c) === key);
      if (cookie) openCookieEditor(cookie);
      break;
    }
    case 'cookie-add':
      openCookieEditor(null);
      break;
    case 'cookie-retry':
      loadCookies();
      break;
    case 'cookie-delete': {
      const cookie = state.cookieList.find((c) => cookies.cookieKey(c) === key);
      if (!cookie) break;
      confirmDialog({
        title: `Delete ${cookie.name}?`,
        body: `<p class="field-help mono">${esc(cookie.domain)}${esc(cookie.path)}</p><p class="field-help" style="margin-top:8px">The site will set it again if it still needs it.</p>`,
        confirmLabel: 'Delete cookie',
        danger: true,
        onConfirm: () => deleteCookieByKey(key),
      });
      break;
    }
    case 'cookie-export':
      openExportDialog();
      break;
    case 'cookie-import':
      openImportDialog();
      break;
    case 'cookie-clear':
      openClearDialog();
      break;
  }
}

async function onDialogClick(e) {
  try {
    await handleDialogClick(e);
  } catch (err) {
    flash(err?.message || 'That action failed.', 'bad');
  }
}

async function handleDialogClick(e) {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  if (action === 'close-dialog') closeDialog();
  else if (action === 'confirm-yes') {
    const fn = dialogState.onConfirm;
    dialogState.onConfirm = null;
    if (fn) await fn();
  } else if (action === 'export-download') {
    downloadJson(cookies.exportJson(state.cookieList));
  } else if (action === 'export-copy') {
    copyText(cookies.exportJson(state.cookieList), 'Copied the JSON export.');
  } else if (action === 'import-run') {
    await runImport();
  } else if (action === 'save-cookie') {
    const original = state.cookieList.find((c) => cookies.cookieKey(c) === dialogState.cookieKey) || null;
    await saveCookieForm(original);
  } else if (action === 'cookie-delete-confirm') {
    await deleteCookieByKey(dialogState.cookieKey);
  } else if (action === 'clear-run') {
    const chosen = els.dialog.querySelector('input[name="clearScope"]:checked')?.value || 'tab';
    const ctx = { activeUrl: state.activeTab?.url || '', tabs: state.tabs };
    const list = isExtension() ? await cookies.listCookies(chosen, ctx) : await demo.demoListCookies(chosen, ctx);
    confirmDialog({
      title: `Clear ${plural(list.length, 'cookie')}?`,
      body: `<p class="field-help">${esc(
        chosen === 'tab' ? scopeLabel() : chosen === 'open' ? 'Every open tab' : 'All cookies in this browser',
      )}. This signs you out of those sites and cannot be undone.</p>`,
      confirmLabel: `Clear ${formatNumber(list.length)}`,
      danger: true,
      onConfirm: () => clearCookieScope(chosen),
    });
  } else if (action === 'assign-container') {
    const name = document.getElementById('containerName')?.value || '';
    await setTagFor(Number(btn.dataset.id), name);
  }
}

// ---------- boot ----------
async function boot() {
  try {
    state.settings = await getSettings();
    state.demo = !isExtension();
    state.browser = state.demo
      ? { name: 'Preview', isBrave: false, version: '', signals: [] }
      : await detectBrowser(state.settings.browserOverride);
    state.lastAccess = state.demo ? {} : await getLastAccess();
    await loadTabs();
    state.features = probeFeatures(state.tabs);
    state.view = viewFromHash();
    state.booted = true;
    state.error = null;
    render();
    if (state.view === 'cookies') loadCookies();
  } catch (err) {
    state.error = err?.message || String(err);
    state.booted = true;
    render();
  }
}

function registerTabListeners() {
  if (!isExtension()) return;
  const refreshEvents = [
    'onCreated',
    'onRemoved',
    'onMoved',
    'onActivated',
    'onAttached',
    'onDetached',
    'onReplaced',
  ];
  for (const name of refreshEvents) {
    chrome.tabs[name]?.addListener(() => {
      scheduleRender();
      if (isTyping()) return;
      clearTimeout(registerTabListeners.timer);
      registerTabListeners.timer = setTimeout(reload, 180);
    });
  }
  chrome.tabs.onUpdated?.addListener((tabId, info) => {
    if (!info.url && !info.title && !info.status) return;
    if (isTyping()) return;
    clearTimeout(registerTabListeners.updateTimer);
    registerTabListeners.updateTimer = setTimeout(reload, 500);
  });
  chrome.tabs.onActivated?.addListener(async ({ tabId }) => {
    try {
      const tab = await chrome.tabs.get(tabId);
      state.activeTab = tab;
      if (state.cookieScope === 'tab' && state.view === 'cookies') loadCookies();
    } catch {
      /* gone */
    }
  });
  chrome.windows?.onCreated?.addListener(() => reload());
  chrome.windows?.onRemoved?.addListener(() => reload());
  chrome.tabGroups?.onUpdated?.addListener(() => reload());
  chrome.tabGroups?.onRemoved?.addListener(() => reload());
  onStoredChange((keys) => {
    if (keys.includes('containerTags') || keys.includes('settings')) reload();
  });
}

function init() {
  $$('[data-mark]').forEach((el) => {
    el.innerHTML = mark(Number(el.dataset.mark) || 20);
  });
  $$('[data-icon-btn]').forEach((el) => {
    el.innerHTML = icon(el.dataset.iconBtn, 16);
  });
  $$('[data-icon]').forEach((el) => {
    el.innerHTML = icon(el.dataset.icon, Number(el.dataset.size) || 16);
  });
  document.getElementById('hintKey').textContent = 'Alt Shift C';
  bindEvents();
  registerTabListeners();
  boot();
}

init();
