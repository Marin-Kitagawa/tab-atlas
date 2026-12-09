// Tells Brave from Chrome, reads whatever tree/container fields the browser
// exposes on a tab, and resolves the container a tab belongs to.
//
// Brave does not currently expose container identity or tree-tab parenting to
// extensions (brave/brave-browser#60927). The probes below pick the fields up
// automatically the moment Brave ships them; until then, container tags are
// local, and tree parenting comes from tab.openerTabId.

const CONTAINER_KEYS = ['containerId', 'braveContainerId', 'cookieStoreId', 'contextualIdentity', 'containerName'];
const TREE_KEYS = ['treeParentId', 'parentTabId', 'braveTreeTabId', 'treeParent', 'parentId'];

export const GROUP_COLORS = {
  grey: '#9aa0a3',
  blue: '#3b6fb6',
  red: '#b3403c',
  yellow: '#a9821c',
  green: '#3f7d54',
  pink: '#b2557d',
  purple: '#7a5aa8',
  cyan: '#2f7f8c',
  orange: '#b5713a',
};

export async function detectBrowser(override = 'auto') {
  const ua = navigator.userAgent || '';
  const brands = navigator.userAgentData?.brands?.map((b) => b.brand) || [];
  const signals = [];
  let isBrave = false;

  if (brands.some((b) => /Brave/i.test(b))) {
    isBrave = true;
    signals.push('User-Agent client hints name Brave');
  }
  try {
    if (navigator.brave && typeof navigator.brave.isBrave === 'function') {
      const yes = await navigator.brave.isBrave();
      if (yes) {
        isBrave = true;
        signals.push('navigator.brave answers');
      }
    }
  } catch {
    /* not Brave */
  }
  if (/Brave/i.test(ua)) {
    isBrave = true;
    signals.push('User agent names Brave');
  }

  let name = 'Chromium';
  if (isBrave) name = 'Brave';
  else if (/Edg\//.test(ua)) name = 'Edge';
  else if (/OPR\//.test(ua)) name = 'Opera';
  else if (/Vivaldi\//.test(ua)) name = 'Vivaldi';
  else if (/Chrome\//.test(ua)) name = 'Chrome';

  if (override === 'brave') {
    isBrave = true;
    name = 'Brave';
    signals.push('Set to Brave in Settings');
  } else if (override === 'chrome') {
    isBrave = false;
    name = 'Chrome';
    signals.push('Set to Chrome in Settings');
  }

  const version = (ua.match(/Chrome\/([\d.]+)/) || ua.match(/Chromium\/([\d.]+)/) || [])[1] || '';
  return { name, isBrave, version, signals, userAgent: ua };
}

export function probeFeatures(tabs) {
  const tree = new Set();
  const container = new Set();
  for (const tab of tabs) {
    for (const key of TREE_KEYS) if (tab[key] !== undefined && tab[key] !== null) tree.add(key);
    for (const key of CONTAINER_KEYS) if (tab[key] !== undefined && tab[key] !== null) container.add(key);
    if (tab.container && typeof tab.container === 'object' && tab.container.name) container.add('container.name');
  }
  return { tree: [...tree], container: [...container] };
}

export function treeParentOf(tab) {
  for (const key of ['treeParentId', 'parentTabId', 'braveTreeTabId', 'treeParent', 'parentId']) {
    const value = tab[key];
    if (typeof value === 'number' && value >= 0) return value;
  }
  return typeof tab.openerTabId === 'number' ? tab.openerTabId : null;
}

export function detectedContainer(tab) {
  if (tab.containerName) return String(tab.containerName);
  if (typeof tab.container === 'string' && tab.container) return tab.container;
  if (tab.container && typeof tab.container === 'object' && tab.container.name) return String(tab.container.name);
  for (const key of ['containerId', 'braveContainerId', 'cookieStoreId', 'contextualIdentity']) {
    const value = tab[key];
    if (typeof value === 'string' && value) return value;
    if (typeof value === 'number' && value >= 0) return `Container ${value}`;
  }
  return null;
}

export function resolveContainer(tab, tags, settings, groupMap) {
  const detected = detectedContainer(tab);
  if (detected) return detected;
  const tag = tags[String(tab.id)];
  if (tag) return tag;
  if (settings.containerFromGroups && typeof tab.groupId === 'number' && tab.groupId >= 0) {
    const group = groupMap && groupMap.get(tab.groupId);
    if (group && group.title) return group.title;
    if (group) return `Group ${tab.groupId}`;
  }
  return null;
}

export function groupColor(tab, groupMap) {
  if (typeof tab.groupId !== 'number' || tab.groupId < 0 || !groupMap) return null;
  const group = groupMap.get(tab.groupId);
  return group ? GROUP_COLORS[group.color] || GROUP_COLORS.grey : null;
}
