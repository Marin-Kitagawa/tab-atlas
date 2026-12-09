// Tab Atlas service worker: side panel, keyboard commands, and the idle sweep.
import { DEFAULT_SETTINGS } from './lib/store.js';
import { buildGroups, findDuplicates, idleCandidates } from './lib/model.js';
import { formatTabs } from './lib/format.js';

const BADGE_MS = 2400;

async function settings() {
  const { settings: saved } = await chrome.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...(saved || {}) };
}

function badge(text, color = '#1b6c80') {
  chrome.action.setBadgeBackgroundColor({ color }).catch(() => {});
  chrome.action.setBadgeText({ text }).catch(() => {});
  setTimeout(() => chrome.action.setBadgeText({ text: '' }).catch(() => {}), BADGE_MS);
}

async function copyToClipboard(text) {
  try {
    await ensureOffscreen();
    const res = await chrome.runtime.sendMessage({ type: 'tab-atlas:copy', text });
    return !!(res && res.ok);
  } catch {
    return false;
  }
}

async function ensureOffscreen() {
  if (!chrome.offscreen) return false;
  const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (contexts.length) return true;
  await chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['CLIPBOARD'],
    justification: 'Copy tab URLs to the clipboard from a keyboard shortcut.',
  });
  return true;
}

async function allTabs() {
  return chrome.tabs.query({});
}

async function copyAll() {
  const [tabs, s] = await Promise.all([allTabs(), settings()]);
  const groups = buildGroups(tabs, {
    mode: 'tree',
    sort: 'browser',
    singleWindow: new Set(tabs.map((t) => t.windowId)).size === 1,
    treeSource: s.treeSource,
  });
  const { text } = formatTabs(groups, { format: s.format, indent: s.indent, headings: s.headings });
  const ok = text ? await copyToClipboard(text) : false;
  badge(ok ? 'OK' : '!', ok ? '#1b6c80' : '#b3262c');
  chrome.action.setTitle({ title: ok ? `Tab Atlas · copied ${tabs.length} URLs` : 'Tab Atlas · could not copy' });
}

async function closeDuplicates() {
  const [tabs, s] = await Promise.all([allTabs(), settings()]);
  const groups = findDuplicates(tabs, { smart: s.smartDedupe, keepRule: s.keepRule });
  const ids = groups.flatMap((g) => g.remove.map((t) => t.id));
  if (!ids.length) {
    badge('0');
    return;
  }
  for (const id of ids) {
    try {
      await chrome.tabs.remove(id);
    } catch {
      /* already gone */
    }
  }
  badge(String(ids.length));
  chrome.action.setTitle({ title: `Tab Atlas · closed ${ids.length} duplicate tabs` });
}

async function unloadIdle(silent = false) {
  const [tabs, s] = await Promise.all([allTabs(), settings()]);
  const candidates = idleCandidates(tabs, s, Date.now(), null);
  let done = 0;
  for (const tab of candidates) {
    try {
      await chrome.tabs.discard(tab.id);
      done += 1;
    } catch {
      /* pinned or protected */
    }
  }
  if (!silent) {
    badge(done ? String(done) : '0');
    chrome.action.setTitle({ title: `Tab Atlas · unloaded ${done} idle tabs` });
  }
  return done;
}

chrome.runtime.onInstalled.addListener(async () => {
  const { settings: saved } = await chrome.storage.local.get('settings');
  if (!saved) await chrome.storage.local.set({ settings: DEFAULT_SETTINGS });
  chrome.sidePanel?.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  chrome.alarms.create('tab-atlas-sweep', { periodInMinutes: 5 });
});

chrome.runtime.onStartup.addListener(() => {
  chrome.sidePanel?.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  chrome.alarms.create('tab-atlas-sweep', { periodInMinutes: 5 });
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== 'tab-atlas-sweep') return;
  const s = await settings();
  if (!s.autoUnload) return;
  await unloadIdle(true);
});

chrome.commands.onCommand.addListener((command) => {
  if (command === 'copy-all-urls') copyAll();
  else if (command === 'close-duplicates') closeDuplicates();
  else if (command === 'unload-idle') unloadIdle(false);
});

// Fallback for browsers where the side panel cannot open from the action.
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('index.html') });
});

// Drop container tags for tabs that were closed.
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const { containerTags } = await chrome.storage.local.get('containerTags');
  if (containerTags && containerTags[tabId] !== undefined) {
    delete containerTags[tabId];
    await chrome.storage.local.set({ containerTags });
  }
});

// Remember access times for browsers that do not report lastAccessed.
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const { lastAccess } = await chrome.storage.local.get('lastAccess');
  const map = lastAccess || {};
  map[tabId] = Date.now();
  const ids = Object.keys(map);
  if (ids.length > 900) {
    const tabs = await allTabs();
    const live = new Set(tabs.map((t) => String(t.id)));
    for (const id of ids) if (!live.has(id)) delete map[id];
  }
  await chrome.storage.local.set({ lastAccess: map });
});
