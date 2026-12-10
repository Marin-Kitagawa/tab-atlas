# Tab Atlas

A working index of every open tab, packaged as a Chrome/Brave extension side panel.

Tab Atlas reads the browser's real tab list, draws it as a tree, and turns it into
plain text you can paste anywhere. It also clears duplicates, unloads tabs you have
not looked at in a while, and audits the cookies those tabs have left behind.

![Tab Atlas](docs/tabs.png)

## What it does

### Copy every tab, the way you see it
- A live **copy preview** shows the exact text that will land on the clipboard.
- Group by **tree**, **domain**, **container**, or **window**; sort by browser order,
  recency, idleness, title, or domain.
- Formats: plain URLs, titles + URLs, Markdown, Org mode, AsciiDoc, CSV, JSON.
  Indentation is configurable (2 spaces, 4 spaces, tabs, or arrows).
- Copy one row, one group, or the whole filtered list. Every URL is exactly what the
  browser reports.

### Brave tree tabs and containers
- Tab nesting is read from the browser: Brave's tree metadata when it appears on a tab,
  and the tab that opened each tab (`openerTabId`) until then.
- Group by **container**; assign a container tag from any tab's menu, or use tab groups
  as containers in Settings.
- Brave does not expose container identity or tree parenting to extensions yet
  ([brave-browser#60927](https://github.com/brave/brave-browser/issues/60927)). Tab Atlas
  probes for those fields every time it loads, so it starts using them as soon as Brave
  ships them; until then container labels are local and tree order comes from openers.

### Duplicates
- Smart matching ignores `#anchors`, tracking parameters (`utm_*`, `fbclid`, …), a
  trailing slash and `www.`.
- Keep the newest or the oldest copy. Pinned tabs and the tab you are using are never
  closed.
- Nothing is closed until you confirm the count.

### Idle tabs
- Choose the threshold (minutes, hours, or days) and what to skip (pinned, audible,
  current tab).
- Unload manually from the Idle view, or leave auto-unload on; it checks every five
  minutes. Unloaded tabs stay in the tab strip and reload when picked.

### Cookies
- Audit cookies for **this tab**, **every open tab**, or the **whole browser**: name,
  value, expiry, Secure, HttpOnly, SameSite, partition key.
- **Edit** any cookie (name, value, domain, path, expiry, flags) or add a new one.
  HttpOnly cookies are editable because the extension uses the browser cookie store.
- **Export** the scope as JSON to a file or the clipboard. **Import** from a file or a
  pasted array, with an option to keep existing cookies or overwrite them.
- **Clear** cookies for this site, every open tab, or the whole browser, after a
  confirmation that names the scope. This removes cookies only; localStorage,
  IndexedDB and the cache are untouched.

![Cookies](docs/cookies.png)

## Install (unpacked)

1. Open `brave://extensions` (or `chrome://extensions`).
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select this folder.
4. Pin Tab Atlas, then click its action. The side panel opens.

`Open Tab Atlas in a tab` (top-right) gives the same app the full window, with the
copy preview beside the list. The options page opens the Settings view.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Alt` `Shift` `C` | Copy every open tab URL |
| `Alt` `Shift` `D` | Close duplicate tabs |
| `Alt` `Shift` `U` | Unload idle tabs |

Change them at `brave://extensions/shortcuts` or `chrome://extensions/shortcuts`.
Inside the panel, `/` or `Ctrl`/`Cmd` + `K` focuses search.

## Permissions

| Permission | Why |
| --- | --- |
| `tabs` | Read titles, URLs, pinned/audible/discarded state and recency. |
| `tabGroups` | Show group names, and optionally treat groups as containers. |
| `favicon` | Draw each site's real icon in the list. |
| `storage`, `alarms` | Save settings and run the five-minute idle sweep. |
| `cookies` + `<all_urls>` | The cookie audit, export, import, edit and clear features. |
| `clipboardWrite`, `offscreen` | Copy from the keyboard shortcut without a panel open. |
| `sidePanel` | The panel itself. |

Everything stays on this device. The extension makes no network requests and sends no
data anywhere.

## Preview without the extension

The same UI runs on sample data when it is opened outside the extension APIs:

```bash
python -m http.server 8765
# open http://127.0.0.1:8765/index.html
```

The sidebar card then says `Preview` and `Sample data`; the extension never shows that.

## Development

- `src/app.js` — views, dialogs, events.
- `src/lib/model.js` — tree building, grouping, duplicates, idle.
- `src/lib/cookies.js` — cookie scopes, export/import, save, clear.
- `src/lib/browser.js` — Brave detection and the tree/container probes.
- `src/background.js` — side panel behavior, shortcuts, idle alarm.
- `tools/make-icons.mjs` — regenerates the PNG icons (no dependencies).
- `tools/make-key.mjs` — generated the manifest key; its private key is not required
  and is ignored by git.

Fonts: IBM Plex Sans and IBM Plex Mono, bundled under the SIL Open Font License
(`assets/fonts/OFL.txt`).

## Design

Framed-sheet layout: a blue-grey chrome holds a white sheet, IBM Plex Sans for text,
IBM Plex Mono for URLs, cookie values and the copy preview. One accent (deep teal) is
kept for the tree mark, the current tab, focus and links; everything else is ink and
paper. The tree gutter is the product's signature detail.
