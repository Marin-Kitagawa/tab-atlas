// Turns grouped rows into the exact text that lands on the clipboard.

const UNITS = {
  '2': '  ',
  '4': '    ',
  tab: '\t',
  arrow: '↳ ',
};

const LIST_FORMATS = new Set(['markdown', 'org', 'asciidoc']);

const cleanText = (value) => String(value || '').replace(/\s+/g, ' ').trim();

const titleFor = (title, format) => {
  const clean = cleanText(title);
  if (format === 'markdown' || format === 'org') return clean.replace(/([[\]])/g, '\\$1');
  if (format === 'asciidoc') return clean.replace(/([[\]])/g, '\\$1');
  return clean;
};

const linkFor = (tab, format) => {
  const title = titleFor(tab.title || tab.url, format);
  const url = String(tab.url || '');
  if (format === 'org') return `[[${url}][${title}]]`;
  if (format === 'asciidoc') return `${url}[${title}]`;
  const href = /[)\s]/.test(url) ? `<${url}>` : url;
  return `[${title}](${href})`;
};

const lineFor = (tab, format) => {
  switch (format) {
    case 'titles':
      return `${tab.title || tab.url} · ${tab.url}`;
    case 'markdown':
    case 'org':
    case 'asciidoc':
      return linkFor(tab, format);
    default:
      return tab.url;
  }
};

const headingFor = (label, format) => {
  if (format === 'markdown') return `## ${label}`;
  if (format === 'org') return `* ${label}`;
  if (format === 'asciidoc') return `== ${label}`;
  return label;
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

  const listy = LIST_FORMATS.has(format);
  const unit = listy ? '  ' : UNITS[indent] || '  ';
  const blocks = [];

  for (const g of list) {
    const lines = [];
    const named = headings && g.label;
    if (named) {
      lines.push(headingFor(g.label, format));
      lines.push('');
    }

    for (const { tab, depth } of g.rows) {
      if (format === 'markdown' || format === 'org') {
        lines.push(`${unit.repeat(depth)}- ${lineFor(tab, format)}`);
      } else if (format === 'asciidoc') {
        lines.push(`${'*'.repeat(depth + 1)} ${lineFor(tab, format)}`);
      } else {
        lines.push(unit.repeat(depth) + lineFor(tab, format));
      }
      count += 1;
    }
    blocks.push(lines.join('\n'));
  }

  text = blocks.join('\n\n');
  return { text, count, chars: text.length };
}
