// Turns grouped rows into the exact text that lands on the clipboard.

const UNITS = {
  '2': '  ',
  '4': '    ',
  tab: '\t',
  arrow: '↳ ',
};

const lineFor = (tab, format) => {
  switch (format) {
    case 'titles':
      return `${tab.title || tab.url} · ${tab.url}`;
    case 'markdown':
      return `[${String(tab.title || tab.url).replace(/[[\]]/g, '')}](${tab.url})`;
    default:
      return tab.url;
  }
};

const escapeCsv = (value) => {
  const s = String(value ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function formatTabs(groups, { format = 'urls', indent = '2', headings = true } = {}) {
  const list = (groups || []).filter((g) => g && g.rows && g.rows.length);
  let text = '';
  let count = 0;

  if (format === 'json') {
    const payload = {
      source: 'Tab Atlas',
      exportedAt: new Date().toISOString(),
      count: list.reduce((n, g) => n + g.rows.length, 0),
      groups: list.map((g) => ({
        label: g.label || 'All tabs',
        tabs: g.rows.map(({ tab, depth }) => ({
          title: tab.title || '',
          url: tab.url,
          depth,
          container: tab._container || null,
          discarded: !!tab.discarded,
        })),
      })),
    };
    text = JSON.stringify(payload, null, 2);
    return { text, count: payload.count, chars: text.length };
  }

  if (format === 'csv') {
    const lines = ['group,depth,title,url'];
    for (const g of list) {
      for (const { tab, depth } of g.rows) {
        lines.push([escapeCsv(g.label || ''), depth, escapeCsv(tab.title || ''), escapeCsv(tab.url || '')].join(','));
        count += 1;
      }
    }
    text = lines.join('\n');
    return { text, count, chars: text.length };
  }

  const unit = format === 'markdown' ? '  ' : UNITS[indent] || '  ';
  const blocks = [];

  for (const g of list) {
    const lines = [];
    const named = headings && g.label && (format === 'markdown' || list.length > 1);
    if (named) lines.push(format === 'markdown' ? `## ${g.label}` : g.label);
    for (const { tab, depth } of g.rows) {
      const prefix = unit.repeat(depth);
      if (format === 'markdown') {
        const bulletDepth = named ? depth + 1 : depth;
        lines.push(`${unit.repeat(bulletDepth)}- ${lineFor(tab, format)}`);
      } else {
        lines.push(prefix + lineFor(tab, format));
      }
      count += 1;
    }
    blocks.push(lines.join('\n'));
  }

  text = blocks.join(format === 'markdown' ? '\n\n' : '\n\n');
  if (format === 'markdown' && headings) text = text.replace(/^## /gm, '## ');
  return { text, count, chars: text.length };
}
