# Plugin architecture

Philipp asked for a plugin platform in the Eclipse spirit — "everything is a plugin" — and whether bujo could have something like the Obsidian Gemini Scribe plugin, with Android Auto as a use case. This is a design note only. No app behavior changes in this PR. The architecture decisions from 2026-11-26 are at the end.

## What "everything is a plugin" would mean here

The kernel stays small. It owns the shell (app-kit auth, static files, the service worker, theme and font boot, `public/js/core.js`, the same-document router in `public/js/nav/`), storage and sync (`src/db.ts`, `src/sync/`, the CalDAV client and write guards), and the scan pipeline shell (photo upload, the OCR client, mandatory review, apply). The OCR service (`ocr/bujo_ocr`) stays a kernel service: it reads a page; it does not decide what a line means for the log. Sign-in, the tab bar and its history rules, photo storage, CSP, and health checks also stay in the kernel.

Everything a person uses is a plugin that fills extension points, the way Eclipse does: a manifest names the plugin, contributions fill extension points, and the plugin's code activates lazily the first time something needs it. First-party plugins ship in this repo, run in-page, and can be switched on and off. Community plugins come later: a git repo with a manifest plus a built bundle, installed by url, then a curated list.

That is already half true in the code. The router already asks a tab for `show`, `scan`, `add`, and `warm`. Settings already slots in theme, font, and What's new as sections. The point is to make that the rule, not a habit.

Today's modules, mapped as plugins:

- **Daily log** — `public/js/log/*` (except horizon and scan parsers), `src/log/store.ts`, `src/routes/entries.ts`. Route `/`, add/select/delete, day-row renderers, paper pages.
- **Monthly and future log** — `public/js/log/horizon/`, `src/log/horizon.ts`. Month and Future views and their horizon slots.
- **Collections** — `public/js/collections/`, `src/log/collections.ts`, `src/routes/collections.ts`.
- **Backlog** — `public/js/backlog.js`, `public/backlog.html`, `/api/backlog`.
- **Notes** — `public/js/notes/`, `src/log/into-note.ts`. Route `/notes`.
- **Calendar events** — `src/caldav/vevent.ts`, `src/log/scan/calendar.ts`, event sync. Event type, VEVENT push, calendar-page parser.
- **Notebook index** — `public/js/index/`, `src/log/page-index.ts`.
- **Scan parsers** — `src/log/scan/` (`kind.ts`, `parse.ts`, `header.ts`, `months.ts`, `calendar.ts`, `future.ts`, plan/apply). One parser per `PageKind`: `daily`, `future`, `calendar`, `month-task`.
- **Account and tokens** — account and token cards in `public/js/settings.js`, `src/accounts/`, `src/routes/tokens.ts`.
- **MCP and the agent API** — `src/mcp/`, `src/routes/v1.ts`. Tools over entries, on top of the kernel's HTTP/MCP transport.

Habits are not a module today. A habit tracker on a monthly page would be a new scan parser and renderer, not a new kernel.

## A minimal plugin API

One registry, loaded at boot. A plugin is a manifest plus a `register(api)` function. `register` only declares contributions; work happens on `activate`. Permissions live in the manifest and are approved at install. Network is off by default. Each plugin gets namespaced storage. CalDAV is reachable only through the core API, never directly.

```js
// manifest (a shape, not a new file format yet)
{
  id: "bujo.daily-log",
  name: "Daily log",
  version: 1,
  activatesOn: ["route:/", "command:log.scan", "scan-kind:daily"],
  permissions: []
}

function register(api) {
  api.routes.add({ path: "/", tab: "log", title: "Rapid log", show, scan, add, warm });
  api.commands.add({ id: "log.scan", title: "Scan page", run });
  api.scanParsers.add({ kind: "daily", detect, parse });
  api.settings.add({ id: "daily-log", title: "Daily log", render });
  api.renderers.add({ type: "task", renderRow });
}
```

First contribution types, in this order: views/routes, commands, entry renderers, and scan block parsers. Settings sections can use the same registry. Server-side plugins come last. Lifecycle: manifest loaded → `register` → `activate` on the first matching trigger → optional `deactivate` when its route is left (nice later, not required at first). The first implementation PR is the plugin registry, in the client. The server can grow the same registry later for parsers and MCP tools.

> Paper-first update: the in-app entry actions (select mode, bulk delete, drag reorder, move and migrate, type picker rows, tag and date suggestions) were removed, so the `selectActions`, `entryActions`, `entryGestures` and `suggestions` contribution types and the plugins `bujo.bulk-delete`, `bujo.reorder`, `bujo.tag-suggest` and `bujo.date-suggest` no longer exist. Stored on/off settings that name them are ignored. The rows below that mention them are history.

## Migration, in small PRs

Do not rewrite the app. Each step ships on its own and leaves behavior unchanged.

1. Add the registry and the manifest shape. The daily log is the first declared plugin; it still does what it does today.
2. Settings sections become contributions (theme, font, What's new, and tokens already almost are).
3. Scan `PageKind` parsers register themselves instead of a hard-coded switch in `kind.ts` / `parse.ts`.
4. Entry row renderers and commands (scan, add, move, delete) go through the registry.
5. Notes, collections, horizon, backlog, and the notebook index declare themselves the same way.
6. Only then add a first *new* plugin (an assistant, or habits), and only after that community install-by-url.

The smallest useful version stops at step 3 or 4. That is enough to add a new scan kind or a settings card without touching the kernel. A full Eclipse/OSGi clone — services, `plugin.xml`, a marketplace — is too much for a single-user PWA. Community sandboxing is in scope only while it stays simple; see Decisions. The risk of this work is over-engineering: extra indirection, slower changes, tests that check the registry instead of the log. If a step does not make the next feature cheaper, stop.

## Gemini Scribe, and Android Auto

[Gemini Scribe](https://github.com/allenhutchison/obsidian-gemini) ([README](https://github.com/allenhutchison/obsidian-gemini/blob/master/README.md)) is an Obsidian community plugin. It chats with an AI using the vault as context: an agent that can search, read, and edit notes (with a diff review and an optional plan before writes), summarization, selection rewrite, inline completions, custom prompts, and optional local models through Ollama. Cloud providers include Gemini, OpenAI, Anthropic, and OpenRouter. Sessions are saved as markdown in the vault.

A bujo equivalent would be a first-party **assistant plugin**, not a port of Scribe. It would talk over the backlog, daily log, and notes through the existing MCP and `/api/v1` tools (search, read, propose creates and edits). Voice capture is the useful bit in a car: "add buy milk to today", "what's open on my backlog". Writes should stay behind a review, the way a scan does. The assistant may use the cloud for text entries, but never for page photos. It must not get raw scans.

Android Auto will not run the PWA. [Official Android for Cars](https://developer.android.com/training/cars) only accepts certain native app categories (media, messaging, navigation, POI, IoT, weather, and a few parked types). A [Trusted Web Activity](https://developer.android.com/develop/ui/views/layout/webapps/trusted-web-activities) can put bujo on the Play Store for the phone; it does not project the web app onto the dash. The Browser category is Android Automotive OS only, parked, and still limited to a testing track. Gemini is replacing Assistant as the voice in Android Auto, but that does not give a web app a car UI.

Voice capture into today is enough. A Scribe-like plugin with voice input, and Gemini/Assistant routines or a share-to-bujo path that posts a line of text, covers capture while driving without a dash UI. Do not build a native car app for this.

## Decisions (2026-11-26)

Goals: keep the core modular, let every feature be switched on and off, and support community plugins later.

1. **Where plugins run.** First-party plugins run in-page with full access. Community plugins run in a sandbox (a sandboxed iframe or worker) and talk to the core API over postMessage. That holds only if the sandbox stays simple. If it gets too complex — if the host API or the postMessage bridge would delay the registry, or a first contribution type cannot work without punching large holes in the sandbox — fall back to Obsidian's model: community plugins also run in-page, trusted at install, with a clear warning.

2. **Contribution types.** Build views, commands, renderers and scan parsers first. Server-side plugins come last.

3. **Permissions.** A plugin declares permissions in its manifest. They are approved at install. Network is off by default.

4. **Distribution.** A community plugin is a git repo with a manifest plus a built bundle, installed by url. A curated community list comes later.

5. **Data.** Each plugin gets namespaced storage. CalDAV is reachable only through the core API, never directly.

The assistant may use the cloud for text entries, but never for page photos. For Android Auto, voice capture into today is enough. The first implementation PR is the plugin registry.

Still open: should habits become their own plugin (tracker plus a monthly-page parser), or stay a kind of monthly log line?

## Status

The plugin registry landed (step 1 of the migration). It lives in `public/js/plugins/`: manifest check, namespaced storage, the registry with saved on/off state, and Settings > Plugins. Bulk delete in select mode is the first first-party plugin. Community loading is not built; `registry.js` marks the seam.

## Everything as a plugin (2026-11-29)

Philipp asked to finish the move: every feature becomes a core or built-in plugin on top of the registry from #102. This section is the plan. Each conversion is a pure refactor for the user, apart from the new rows in Settings > Plugins.

Two kinds of first-party plugin:

- **Core**: always on. Listed in Settings > Plugins with "Always on" instead of a switch. The app would not make sense without it, or turning it off would only hide a setting while the stored choice keeps working.
- **Built-in**: ships in the repo, on by default, can be switched off. Off means its contributions are gone: no settings section, no action, no view, no cue.

Both are a manifest plus contributions in `public/js/plugins/first-party/<name>.js`. A core plugin sets `core: true` in its manifest; the registry then ignores a saved "off" and refuses `setEnabled(id, false)`.

### Feature inventory

| Feature | Code today | Becomes | Contribution points |
| --- | --- | --- | --- |
| Shell: sign-in, router, tabs, page loading, service worker | `auth.js`, `core.js`, `nav/`, `sw.js` | kernel | - |
| Storage, sync, outbox, CalDAV, write guards | `src/db.ts`, `src/sync/`, `src/caldav/`, `log/outbox/` | kernel | - |
| Core API (entries, notebooks, pages, photos) | `log/api.js`, `src/routes/` | kernel | - |
| Scan pipeline: camera, upload, OCR client, review, apply | `log/scan/` (except per-kind logic), `src/scan/`, `ocr/` | kernel | - |
| Paper primitives: ink, glyphs, sheets, toasts | `log/ink/`, `log/glyph.js`, `log/sheet.js`, `log/toast.js` | kernel | - |
| Account email, sign out, Settings > Plugins card | `settings.js`, `plugins/section.js` | kernel | - |
| Theme boot and font boot (before first paint) | `theme/boot.js`, `font/boot.js` | kernel | - |
| Theme choice | `theme/section.js` | core `bujo.theme` | settings |
| Font choice | `font/section.js` | core `bujo.font` | settings |
| Sound and haptics | `log/feel/` (section, feedback) | built-in `bujo.feel` | settings, cues |
| What's new | `whats-new/` | core `bujo.whats-new` | settings |
| Agent tokens | token card in `settings.js`, `src/routes/tokens.ts` | built-in `bujo.agent-tokens` | settings |
| Daily log (days, pages, inline add and edit, done) | `log/main.js`, `log/view.js`, `log/days.js`, `log/pages/`, `log/inline/`, `log/done/` | core `bujo.daily-log` | views |
| Entry types and bullets | `log/type/`, `log/glyph.js`, parser | core `bujo.bullets` (client and parser done) | symbols (client and server), syncKinds (server) |
| Select mode, copy | `log/select/`, `log/clip.js` | core `bujo.select` | selectActions (the point is in the kernel's select bar, `bujo.select` itself is not built) |
| Bulk delete | `plugins/first-party/bulk-delete.js` | built-in (done in #102) | selectActions |
| Drag to reorder | `plugins/first-party/reorder.js`, `log/gesture/` | built-in `bujo.reorder` (done in step 10) | entryGestures |
| Move, migrate, schedule, move to tomorrow | `log/move/`, `log/migrate/` | built-in `bujo.migrate` | entryActions, selectActions |
| Future reminders | `log/remind/` | built-in `bujo.remind` | logNudges |
| Missed-days banner | `log/gap/` | built-in `bujo.gap` | logNudges |
| Date and tag suggestions while typing | `log/suggest/`, `log/tags.js` | built-in `bujo.tag-suggest`, `bujo.date-suggest` | suggestions |
| Notes and the note editor | `notes/`, `log/note/` | built-in `bujo.notes` | views, notebookActions, entryActions (File into note done), scanKinds (client done) |
| Notebooks and paper | `notebooks/`, `log/paper/`, `log/notebook/` | core `bujo.notebooks` | views |
| Collections | `collections/`, `src/log/collections.ts` | core `bujo.collections` | notebookActions (the collection choices of the scan picker are contributed by `bujo.notes`) |
| Monthly and future log | `log/horizon/`, `src/log/horizon.ts` | core `bujo.horizon` | views, scanKinds (client done: Monthly and Future) |
| Backlog | `backlog.js`, `backlog.html` | built-in `bujo.backlog` | views (slot page) |
| Notebook index | `index/`, `src/log/page-index.ts` | built-in `bujo.index` | views (slot notebook) |
| Calendar events | `src/caldav/vevent.ts`, `src/log/scan/calendar.ts` | core `bujo.calendar` (done: client entry, server syncKinds) | syncKinds (server) |
| Scan page kinds (daily, future, calendar, month-task) | `log/scan/kind.js`, `src/log/scan/kind.ts`, `parse.ts` | one per owning plugin | scanKinds (client picker), scanParsers (server registry, done: `bujo.daily-log`, `bujo.horizon`) |
| MCP and `/api/v1` | `src/mcp/`, `src/routes/v1.ts` | built-in, server side (last) | server tools |

### Contribution points

Same shape as #102: each is a list under `manifest.contributes`, each item has an `id`, and the core asks `registry.contributions(kind)` for the items of enabled plugins. Code inside an item runs only when the core calls it, which is the lazy activation. No new mechanism per point; each one adds a key to `KINDS` and, where needed, a check of its required fields.

- `views`, `commands`, `renderers`, `scanParsers`: from #102. A `views` item has a `slot`. Slot `'notebook'`: `{ id, slot, order, entry(count, onOpen), open(root, handlers), close(), isOpen() }`, a view opened in place of the notebook screen from an entry row on a notebook (the page list); the Notes host asks `notes/views.js`, which asks the enabled views, and with none there is no row. Slot `'page'`: `{ id, slot, path, title }`, a standalone page; links to it are drawn only while a page view with that path is enabled, and the page itself shows a short switched-off note with a link to Settings when it is off. Slot `'log'`: `{ id, slot, view, order, label, body(ctx) }`, a view of the log's switcher row (Future, Month) before the kernel's Daily; the log asks `views.log()` for the row and for the body of the view on screen. Lookups: `plugins/views.js`.
- `settings`: `{ id, order, section() }`. `section()` returns the section node. Settings sorts kernel sections and contributed ones by `order` (email 0, theme 10, font 20, sound 30, plugins 40, tokens 50, what's new 60, sign out 100).
- `cues`: `{ id, cue(kind) }`. The app's feedback points (check, lock, turn) ask the enabled cue items. Off means quiet.
- `notebookActions`: `{ id, order, label, testid, run(ctx) }`. Start buttons on the open notebook, `ctx` is `{ detail, refresh(), openCollection(collection) }` (`openCollection` is the host's way to open a collection page). The enabled items are sorted by `order` (`notebooks/actions.js`); there is no kernel action left. `bujo.notes` contributes New note (order 10), `bujo.collections` New collection (order 20).
- `selectActions`: `{ id, order, label, testid, run(ctx) }`. Buttons in the select bar after Copy, sorted by `order` (`log/select/actions.js`), off while nothing is ticked. `ctx` is `{ entries, host, done(failed) }`. `bujo.bulk-delete` contributes Delete (order 10).
- `entryActions`: `{ id, order, label, testid, hint?(entry), when?(entry), run(ctx) }`. Rows of the type picker under the important switch, sorted by `order` (`log/entry/actions.js`, drawn by `log/entry/rows.js`). `ctx` is `{ entry, close(), save(body) }`. `bujo.collections` contributes the collection row (order 10), `bujo.notes` File into note (order 20).
- `entryGestures`: `{ id, kind: 'drag', drag: { init(ctx), start(row, event) -> boolean, move(event), end(event), cancel(), defer(fn) -> boolean } }`. Only kind `'drag'` exists (hold-and-drag reorder); the check wants those six functions. `ctx` is `{ root, onDrop(slot, ids) }`. The log asks `log/gesture/gestures.js` (`drag()`: the drag of the first enabled item, or null), read at call time, so a switch applies without a reload. With none, a held row is not grabbed and the long press still starts select mode. `bujo.reorder` contributes it and forwards to `log/gesture/drag.js`.
- `logNudges`: `{ id, order, onOpen?(ctx), onApplied?(result, ctx) }`. Nudges at two moments, not banners drawn into the log: `onOpen` when the log opens (future-log reminder), `onApplied` after a scan is applied (missing-page banner). At least one hook is required; `ctx` has `today()` and `openView(name)`. A throwing hook is skipped.
- `suggestions`: `{ id, kind, options(token, ctx) }`. Providers for the suggestion strip. `kind` is `'tag'` or `'date'` and is matched against the word at the caret; `options` returns a list of options. `ctx` is `{ line, pool(), today }`, where `pool()` gives the tag pool items. The core joins the options of the enabled providers of that kind in registration order; a throwing provider is skipped.
- `symbols`: `{ id, kind, order, sprite, writable, scan, text?, draw(pen) }`. The bullets. `kind` is the bullet kind (`task`, `agent`, `note`, `event`, `done`, `migrated`, `scheduled`, `dropped`), `sprite` the sprite symbol id, `writable` whether it is offered where a person writes a type, `scan` whether the scan review offers it, `text` the clipboard bullet (none for `agent`), `draw(pen)` the pen strokes, with `pen` being `{ dot(), stroke(from, to, width), circle() }` from `log/ink/bullet-model.js`. Lookups: `log/symbols.js` (`all`, `byKind`, `writable`, `scanKinds`), read when asked. Client side only; the server table is the `symbols` of the server registry.
- `scanKinds`: `{ id, type: 'log' | 'collection', sub, order, label }`. One choice of step 2 of the scan page type picker (`log/scan/picker/model.js`). `subs(type)` in `log/scan/kinds.js` gives the enabled ones by `order` (registration order breaks a tie), `types()` the types that have at least one, log first. The kernel always puts Daily first in the log (the daily log becomes a core plugin in step 12). `bujo.horizon` contributes Monthly (20) and Future (30), `bujo.notes` list, tracker, project and misc (10 to 40). With `bujo.notes` off the picker offers only Log, and a page the scan guessed as a note starts as a Log page (`flow.js`). Labels are getters on the scan copy. The server side registers with `scanParsers` in the server registry (below).

### Server registry

The server has its own small typed registry in `src/plugins/` (`registry.ts`, the static list in `first-party/index.ts`, the lazy instance in `server.ts`). A server plugin is `{ id, name, core: true, contributes: { scanParsers?, symbols?, syncKinds? } }`. Every server plugin is core for now: the server has no per-user switch yet, so none can be turned off. The list is static, so there is no boot order and tests see the same registry. Ids and shapes are checked once when the list is built; a duplicate id, parser kind, symbol or sync type throws. The three contribution kinds:

- `scanParsers`: `{ kind: PageKind, parse(lines, fallbackDate, period) -> ParsedPage }`. `parsePage` in `src/log/scan/parse.ts` looks the parser of a kind up, daily when none. `bujo.daily-log` contributes daily, `bujo.horizon` (same id as the client plugin) future, calendar and month-task. The registered kinds equal `PAGE_KINDS`.
- `symbols`: `{ symbol: OcrSymbol, type: EntryType }`. The scan bullet table (nine pairs, `none` is a note), from `bujo.bullets`.
- `syncKinds`: `{ type: EntryType, kind: 'todo' | 'event' }`. `syncKind(type)` in `src/sync/mapping.ts` reads it. `bujo.bullets` contributes the five todo types (it owns which types are tasks), `bujo.calendar` the event. A note has none and stays local.

### Order of conversion PRs

Least conflicting first. Anything that overlaps an in-flight branch (#128 collections, the `^` bullet, `<` `>` migrate) waits until that branch is merged.

1. **core-plugins-1** (this PR): `settings` and `cues` points, the `core` flag. Converts theme and font (core) and sound and haptics (built-in).
2. What's new (core) and agent tokens (built-in) as settings contributions. Done: `bujo.whats-new` and `bujo.agent-tokens`, token UI in `public/js/tokens/`.
3. `logNudges`: missed-page banner (`bujo.gap`, also gates the scan review's "pages left unscanned" hint) and the monthly future-log nudge (`bujo.remind`). Done. The monthly-log nudge at the end of the migration step (the one sheet that asks Daily, Monthly, Future, Collection or Drop per open task, including the ones not on paper yet) is not part of it (it lives in the migrate area) and stays on `log/remind/store.js`. Both nudges offer "Remind me later" (next month or a picked date, tomorrow to 90 days ahead): one stored day per reminder on this device, shown once when due and then cleared (`log/remind/snooze.js` holds the date maths).
4. `suggestions`: date and tag suggestions. Done: `bujo.tag-suggest` and `bujo.date-suggest`.
5. `views`: backlog and notebook index as view plugins. Done: `bujo.backlog` (page view) and `bujo.index` (notebook view).
6. `views`: notes, then the monthly and future log. Notes done: `bujo.notes` contributes New note (`notebookActions`) and owns the notes grid of a notebook. Notes reached from elsewhere are unchanged: File into note moves with `entryActions` in step 9, the note scan kind with step 11. Monthly and future log done as the core plugin `bujo.horizon` (always on, 'log' views), because migrate (>) sends entries to the monthly log, schedule (<) to the future log, and scans of those pages land there, so switching it off would strand entries.
7. Collections done as the core plugin `bujo.collections` (always on; contributes New collection as a `notebookActions` item), because entries filed into a collection (by migrate, by filing from a scan, by collection page scans) live only on that collection's page, so switching it off would strand them.
8. Bullets done as the core plugin `bujo.bullets` (always on, client side; contributes the eight `symbols`, since every entry has a bullet). The server table moved to the server registry in step 11.
9. `selectActions` and `entryActions` (after `<` `>`): migrate, move to tomorrow, bulk delete off its named command. Done: the select bar (bulk delete) and the type picker rows (collection, File into note). Move to tomorrow and migrate follow once #130 is on the stack.
10. `entryGestures`: drag to reorder. Done: `bujo.reorder`.
11. `scanKinds` in the client, then a server registry for `scanParsers` and calendar events. Done: client `scanKinds` (the scan type picker) and the server registry (`src/plugins/`).
12. Daily log, notebooks and select declared as core plugins; MCP and `/api/v1` as a server plugin last.

Stop rule from above still holds: if a step does not make the next feature cheaper, skip it.
