// Local state: settings, container tags, last-accessed fallback.
// Uses chrome.storage.local inside the extension, localStorage in the preview harness.

export const DEFAULT_SETTINGS = {
  idleMinutes: 60,
  autoUnload: false,
  skipPinned: true,
  skipAudible: true,
  skipActive: true,
  format: 'urls',
  indent: '2',
  headings: true,
  treeSource: 'auto',
  containerFromGroups: false,
  smartDedupe: true,
  keepRule: 'recent',
  browserOverride: 'auto',
  cookieScope: 'tab',
};

export const isExtension = () =>
  typeof chrome !== 'undefined' && !!(chrome.runtime && chrome.runtime.id && chrome.tabs);

const readLocal = (key, fallback) => {
  try {
    const raw = localStorage.getItem('tabatlas:' + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};
const writeLocal = (key, value) => {
  try {
    localStorage.setItem('tabatlas:' + key, JSON.stringify(value));
  } catch {
    /* quota */
  }
};

async function read(key, fallback) {
  if (!isExtension()) return readLocal(key, fallback);
  try {
    const out = await chrome.storage.local.get(key);
    return out[key] === undefined ? fallback : out[key];
  } catch {
    return fallback;
  }
}

async function write(key, value) {
  if (!isExtension()) {
    writeLocal(key, value);
    return;
  }
  await chrome.storage.local.set({ [key]: value });
}

export async function getSettings() {
  const saved = await read('settings', {});
  return { ...DEFAULT_SETTINGS, ...saved };
}

export async function setSettings(patch) {
  const next = { ...(await getSettings()), ...patch };
  await write('settings', next);
  return next;
}

export async function getTags() {
  return (await read('containerTags', {})) || {};
}

export async function setTag(tabId, name) {
  const tags = await getTags();
  const clean = String(name || '').trim();
  if (clean) tags[tabId] = clean;
  else delete tags[tabId];
  await write('containerTags', tags);
  return tags;
}

export async function clearTags() {
  await write('containerTags', {});
  return {};
}

export async function pruneTags(validIds) {
  const tags = await getTags();
  const keep = new Set(validIds.map(String));
  let changed = false;
  for (const id of Object.keys(tags)) {
    if (!keep.has(id)) {
      delete tags[id];
      changed = true;
    }
  }
  if (changed) await write('containerTags', tags);
  return tags;
}

export async function getLastAccess() {
  return (await read('lastAccess', {})) || {};
}

export async function noteAccess(tabId, when = Date.now()) {
  const map = await getLastAccess();
  map[tabId] = when;
  await write('lastAccess', map);
}

export async function sweepLastAccess(validIds) {
  const map = await getLastAccess();
  const keep = new Set(validIds.map(String));
  let changed = false;
  for (const id of Object.keys(map)) {
    if (!keep.has(id)) {
      delete map[id];
      changed = true;
    }
  }
  if (changed) await write('lastAccess', map);
  return map;
}

export function onStoredChange(cb) {
  if (isExtension() && chrome.storage && chrome.storage.onChanged) {
    const handler = (changes, area) => {
      if (area !== 'local') return;
      const keys = Object.keys(changes);
      if (keys.length) cb(keys);
    };
    chrome.storage.onChanged.addListener(handler);
    return () => chrome.storage.onChanged.removeListener(handler);
  }
  const handler = (e) => {
    if (e.key && e.key.startsWith('tabatlas:')) cb([e.key.slice(9)]);
  };
  window.addEventListener('storage', handler);
  return () => window.removeEventListener('storage', handler);
}
