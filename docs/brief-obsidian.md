# bujo as an Obsidian plugin

Approved by Philipp on 2027-01-01. This brief replaces the storage and architecture plans in [brief.md](brief.md) and [notebook-redesign.md](notebook-redesign.md).

## Goal and decisions

Rebuild bujo as an Obsidian plugin. Philipp continues to write on paper and scans his pages in the evening. The plugin keeps a searchable copy of the notebook.

Philipp decided on 2027-01-01:

1. The Obsidian plugin replaces the PWA.
2. Tasks are markdown in the vault. Nextcloud Tasks is no longer the source of truth.
3. Everything goes into a `Bujo/` folder inside his main vault, Obsi. Links can point to other notes in that vault.
4. The plugin works on phones as well as desktop.
5. The plugin code goes into a new private repository, github.com/Philipp0205/bujo-obsidian.
6. Scanned page photos are kept in the vault next to each page note and embedded in that note.
7. Calendar sync to a Nextcloud calendar over CalDAV is part of v1.
8. OCR moves from Railway to Philipp's Hetzner VPS and requires token authentication.

He still reviews every scanned page before the plugin saves anything. Changes to notebook pages come from paper through a scan and review. Migration suggestions do not change entries.

## Folders and files

Obsi has no Bujo folder yet. Its top-level folders are `Arbeit/`, `Privat/` with subfolders such as `Allgemein`, `Reisen` and `Rezepte`, and `Attachments/`. The plugin has a folder setting with the default `Bujo/` at the vault top level, matching the vault's title case names with spaces. The plugin creates the folder on first use. Changing the setting does not move existing files automatically.

```text
Bujo/
  Capture.md
  Migration Plans.md
  Notebook 1/
    Notebook.md
    Index.md
    Pages/
      nb1-p0002.md
      nb1-p0119.md
      nb1-p0119.jpg
      nb1-p0119-s2c3d4.jpg
      nb1-unpaged-2027-01-01.md
    Collections/
      nb1-Goals.md
    Notes/
      nb1-note-a1b2c3.md
```

- Each physical notebook gets its own folder because page numbers restart in a new notebook. `Notebook.md` stores the notebook name, page count, dates and whether it is active.
- Each physical page gets one note, including daily, monthly, future and collection pages. Several day titles on one page become separate `##` headings. Each line belongs to the heading above it.
- `Index.md` holds the handwritten index in its original order. The plugin generates the page grid from the other files.
- A collection note holds the collection's name and type and links to each of its pages. Collections can be goals, challenges, tasks or any other type. The content stays on the page notes, so each entry has one copy.
- `Capture.md` holds typed lines until Philipp writes them on paper or a scan matches them. It replaces the sticky note and works offline.
- `Notes/` holds existing free-form notes and new scanned notes.
- Save the first approved scan as a JPEG directly beside its page note, with the same base name: `Bujo/Notebook 1/Pages/nb1-p0119.md` gets `Bujo/Notebook 1/Pages/nb1-p0119.jpg`. Save each rescan beside it as `nb1-p0119-<scan-id>.jpg`, for example `nb1-p0119-s2c3d4.jpg`, and keep earlier photos. Use the same rule for `Index.md` and free-form notes. Embed the latest photo at the start of the note body and link earlier photos below it. Copy all existing photos during migration. Obsidian Sync syncs images.
- The vault's notes are mostly German and use plain `- [ ]` and `- [x]` checkboxes. Keep scanned text in its original language and add frontmatter only to notes that Bujo creates.

Sample `Bujo/Notebook 1/Pages/nb1-p0119.md`:

```markdown
---
bujo: page
notebook: notebook-1
page: 119
kind: daily
scans:
  - s1a2b3
---

![[Bujo/Notebook 1/Pages/nb1-p0119.jpg]]

## 2027-01-01

- [ ] Call the plumber #home ^b1a001
- [x] Buy bread ✅ 2027-01-01 ^b1a002
- [>] Send the invoice (migrated 2027-01-02) → [[Bujo/Notebook 1/Pages/nb1-p0120#^b1b001|p. 120]] ^b1a003
- [<] Book train tickets ⏳ 2027-02-15 → [[Bujo/Notebook 1/Pages/nb1-p0002#^b1c001|p. 2]] ^b1a004
- – Idea for the balcony ^b1a005
- ○ 18:00 Dinner with friends ^b1a006

## 2027-01-02

- [ ] Water the plants ^b1a007
```

`kind` is `daily`, `monthly`, `future` or `collection`. A collection page also has `collection: "[[Bujo/Notebook 1/Collections/nb1-Goals]]"`. Monthly and future pages use headings such as `## 2027-01` or dated headings. If a daily page starts by continuing the previous page's day, the plugin writes that day's heading again.

Sample `Index.md` and collection note:

```markdown
---
bujo: index
notebook: notebook-1
page: 1
---

- Future log 2 → [[Bujo/Notebook 1/Pages/nb1-p0002|p. 2]]
- Goals 12 → [[Bujo/Notebook 1/Collections/nb1-Goals|Goals]]
```

```markdown
---
bujo: collection
notebook: notebook-1
name: Goals
collection_type: goals
---

- [[Bujo/Notebook 1/Pages/nb1-p0012|p. 12]]
```

The index keeps the topic and page numbers as written on paper. If a referenced page does not exist yet, keep the page number as plain text and add the link when that page is saved.

## Markdown for each bullet

| Paper | Markdown |
| --- | --- |
| `•` open task | `- [ ] Text ^b1a001` |
| `x` done | `- [x] Text ✅ 2027-01-01 ^b1a001` |
| `>` migrated | `- [>] Text (migrated 2027-01-02) → [[Bujo/Notebook 1/Pages/nb1-p0120#^b1b001]] ^b1a001` |
| `<` scheduled | `- [<] Text ⏳ 2027-02-15 → [[Bujo/Notebook 1/Pages/nb1-p0002#^b1c001]] ^b1a001` |
| `–` note | `- – Text ^b1a001` |
| `○` event | `- ○ 18:00 Text ^b1a001` |
| dropped task | `- [-] Text ^b1a001` |

Write fields in this order: checkbox or note symbol, text, `#tags`, dates, migration field, link, and finally the block ID. Use `⏫` for a handwritten priority mark `*` and `#agent` for an agent task. Nested entries are indented list items. Entries have no maximum length. If Philipp writes a task directly in Obsidian without a block ID, the plugin adds one the next time it changes that line.

- **Done.** `✅` is the date of the paper day on which the task was done.
- **Migrated.** `(migrated YYYY-MM-DD)` is the date of the destination day. The original line stays on its page as history. The destination page gets a new open task that links back with `← [[...#^b1a001|from p. 119]]`. When migrating into a collection, the destination is one of that collection's pages.
- **Scheduled.** `⏳ YYYY-MM-DD` is the date when Philipp plans to do the task. Copy this date to the destination task. For a task scheduled to a whole month only, such as one in the future log, write `(scheduled month 2027-02)` instead of `⏳`.
- **Missing destination.** If the destination has not been scanned, save the migrated or scheduled line without a link. The plugin lists that line as open until a later review links it. Once a link exists, only the destination task counts as open.
- **Links.** Write full vault paths so identical note names elsewhere in Obsi do not cause wrong links. Give each entry a block ID that is unique within `Bujo/`, using letters, digits and hyphens.

## Rendering and other plugins

Obsi has no community plugins installed. It has no Tasks, Dataview or Periodic Notes plugin, and Bujo does not require any community plugin. The core Daily notes and Templates plugins are on but unconfigured; Bujo keeps its own page files and does not change those core plugins.

With the default theme, Obsidian renders both `- [>]` and `- [<]` as ordinary checked checkboxes in reading view and live preview. The checkbox does not show which of the two states the task has, and the default theme applies its strikethrough only to `[x]` and `[X]`. Bujo ships its own `styles.css`, which shows a right arrow for `[>]`, a left arrow for `[<]` and a dash for `[-]`. Apply this CSS to Bujo's views and to Bujo notes in reading view and live preview, in light and dark mode, without changing checkboxes in other notes. Tapping either custom checkbox in a normal Obsidian note changes it to `- [ ]`, which erases the migrated or scheduled state.

Obsidian's metadata cache treats every task character other than a space as completed. Bujo therefore parses `>`, `<` and the other symbols itself.

## Views in v1

One registered `ItemView` contains the notebook views, with navigation inside it. Open it in the main area with `workspace.getLeaf(false)` so it fills the phone screen. Commands open each view, and a ribbon icon opens the notebook.

- **Today.** Shows the page containing today's date, with a shortcut to `Capture.md` and a capture command.
- **Notebook.** Shows one page at a time. Swiping or the previous and next buttons move through all pages in paper order. Each day heading is visible on pages with several days. A button shows the saved photo.
- **Index.** Shows the handwritten index by default. A second tab shows the page grid and a generated list of future log, monthly logs, daily logs and custom collections. Includes search within `Bujo/`.
- **Logs.** The index opens monthly and future log pages, which use the same notebook view.
- **Collections.** Lists and opens collections. When a scanned title matches a collection, the review preselects it; otherwise Philipp can create a collection from the review.
- **Migrate.** Lists open tasks by age and suggests destinations. Plans are stored in `Migration Plans.md` as links to entries so they sync between devices. Recording a plan does not change the entry.
- **Scan and review.** Takes or picks photos and shows the proposed changes.
- **Calendar review.** Shows pending calendar changes for scheduled items and events.

Bases and properties are enabled in Obsi. After v1, an optional Bases view could list Bujo pages by notebook, kind and page number using their frontmatter properties. Bases is not required for v1.

Every note remains readable and editable as normal Obsidian markdown. In bujo's own views, pages stay read-only except for capture.

## Reading and writing the vault

- Find files with `app.vault.getMarkdownFiles()`, limited to the configured Bujo folder. Read for display with `cachedRead()`.
- Use `app.metadataCache.getFileCache()` to read frontmatter, headings, list items, links and blocks. Refresh views on `metadataCache` `changed` events and on vault `delete` and `rename` events. The cache updates after a write, so read the file directly when saving.
- Only manage notes inside the configured folder whose frontmatter has a `bujo` field, plus `Capture.md`, `Migration Plans.md` and `Import.md`. Do not write outside that folder.
- Use `vault.create()`, `vault.createFolder()` and `vault.createBinary()` for new files. Change existing notes with `vault.process()`, which reads and writes the current content in one operation. Update frontmatter and body in the same `vault.process()` call when applying a scan.
- Obsi syncs only through Obsidian Sync, using the remote vault "Obsidian2026", which merges conflicts automatically. Philipp uses a Pixel 9 Pro running Obsidian on Android, a ThinkPad and a box. Sync's "All other types" option is off, so vault files sync only if they are markdown, images, audio, video or PDF. Keep all persistent plugin data in markdown, frontmatter or the plugin's `data.json`, apart from the page photos. Do not store JSON or other data files inside the Bujo folder.
- Preserve any text the plugin does not recognize. If a file changed between review and apply, stop and show the review again.
- Obsidian cannot write several files as one transaction. Keep the approved changes on the device until all writes finish. Write destination pages before source pages and record the scan ID in each page, so a retry can finish the apply without duplicating lines.

## Scan flow

```mermaid
flowchart TD
  A[Take or pick photo] --> C[requestUrl to OCR service on Hetzner VPS]
  C --> D[Approved hosted vision model]
  D --> E[Review page, dates, lines and matches]
  E -->|Apply| F[Write markdown and photo to Bujo folder]
  E -->|Discard| G[Delete draft]
```

1. The scan view has two buttons. "Take photo" opens an HTML file input with `type="file"`, `accept="image/*"` and `capture="environment"`. "Choose photo" uses the same input without `capture`. Each opens directly from a tap. The Obsidian API typings have no camera API, so test both buttons on Philipp's phone first.
2. Resize the photo to JPEG with a canvas. The OCR service accepts JPEG, PNG and WebP up to 15 MB.
3. Send the JPEG with Obsidian's `requestUrl()`, which has no CORS restrictions. Send `POST /ocr` with the image as an `ArrayBuffer`, the image content type and a bearer token. Set `throw: false` so the plugin can read error responses.
4. OCR moves from Railway to Philipp's Hetzner VPS. The service sends the photo through its gateway to the hosted vision model Philipp approved and discards the image after answering. Using another provider needs Philipp's yes. If OCR fails, show an error and keep the photo for retry.
5. Match the returned lines to existing entries using the current matching rules.
6. The review shows the notebook, page number, page type, each day heading with the full date and year, and every proposed change. Philipp can edit text, symbols and dates, reject a match, skip lines or discard the scan. Warn about unusual dates or page numbers.
7. Only "Apply" writes to the vault. Afterwards, open the saved page.

Keep the multi-page migration scan, where one review pairs each `>` line with a line on another photographed page.

The bujo server currently calls the OCR service, and the OCR service code has no authentication check. The Hetzner deployment must reject requests without a valid bearer token. Store the token and the vision model key in the server's environment or a file outside git. Whether the phone reaches the service through the tailnet or a public HTTPS endpoint is still open; use encrypted transport in either case. Prepare a Dockerfile or compose file and hand deployment to the Hetzner ops agent. Keep the Railway OCR service running until the Hetzner service works from the phone.

Store pending photos and review results only in the device's IndexedDB as temporary drafts; every persistent record follows the storage rules above. Scanning takes about 20 seconds, and the phone may suspend Obsidian during that time. If the phone is offline or the request is interrupted, keep the photo and offer a retry when Obsidian reopens. Pending drafts do not sync.

## Mobile and settings

- Set `isDesktopOnly: false` in `manifest.json`, as in the official sample plugin.
- Do not use Node.js or Electron APIs, including through dependencies. Reuse only browser-safe modules for parsing, dates and matching. Leave SQLite and server code out of the plugin, and fail the check if the bundle imports Node or Electron.
- Use `Platform.isMobile` for phone-specific behavior. Build a single-column layout with large tap targets and Obsidian's light and dark theme colors. Don't rely on hover or the status bar, which is unavailable on mobile. Avoid regular expression lookbehind for older iOS versions.
- Don't change which note Obsidian opens at startup. A "bujo: capture" command opens `Capture.md` and focuses the input.

Use a `PluginSettingTab` with `loadData()` and `saveData()`, which store settings in the plugin's `data.json`. Settings include the folder, defaulting to `Bujo/`, active notebook, OCR URL, and the Nextcloud URL, username and calendar. Store the OCR token and Nextcloud app password in `app.secretStorage` through `SecretComponent`, and save only their names in `data.json`. Require Obsidian 1.13 or later for the current declarative settings API; secret storage itself requires 1.11.4.

### Installing on the phone

Setup step: on each device that uses Obsi, including the Pixel 9 Pro, the ThinkPad and the box, open **Settings → Sync → Vault configuration sync** and turn on the two separate community plugin options, **Active community plugin list** and **Installed community plugins**. Alternatively, install Bujo through BRAT directly on the phone.

- **Manual copy and sync.** Copy `main.js`, `manifest.json` and `styles.css` into `.obsidian/plugins/bujo/` on desktop, accounting for a custom config folder. With the Sync options above enabled, Obsidian Sync copies the plugin to the other devices.
- **BRAT.** Publish a GitHub release for each version in `Philipp0205/bujo-obsidian` with the same three files. Philipp installs BRAT on his phone and adds that repository with "Add a beta plugin for testing". Because the repository is private, BRAT needs a read-only GitHub token for it.

The plugin's `data.json` syncs with the installed plugin files under **Installed community plugins**, independently of the **All other types** option. Obsidian describes that option as syncing installed community plugins and their settings. If either device has this option off, `data.json` does not sync between them, so every record Philipp needs must live in markdown or frontmatter. Use `onExternalSettingsChange()` to reload settings changed by Sync, and restart Obsidian after the first sync. The OCR token and Nextcloud app password remain in each device's local secret storage.

No community plugins are installed in Obsi yet. Philipp must allow community plugins on each device and enable Bujo. Test the plugin on his Pixel 9 Pro before retiring the PWA.

## Migrating existing data

The current data is in SQLite and photo files on the Railway volume `bujo-data`.

1. Add a signed-in export to the current app that downloads a ZIP with the journal data as JSON and all stored photos. Include notebooks, pages, entries, tags, migration history, collections, index lines, notes and capture items. Exclude accounts, sessions, login links and secrets.
2. Before the final export, upload capture lines queued on the phone and include that phone's local migration plans. Make the PWA read-only before taking the final export.
3. Keep a separate full backup of the database and photos outside git. Railway volume backups require Railway Pro, so create this backup explicitly.
4. Philipp picks the ZIP in the plugin. First try the import in a test vault. In Obsi, the plugin previews counts and lists data it cannot convert, then waits for approval.
5. If `Bujo/` already contains files, stop and show the conflicts. Save a mapping from original IDs to files and block IDs in `Bujo/Import.md`, so an interrupted import can resume without duplicating entries.
6. Preserve notebook and page numbers, multiple days per page, ordering, tags, history and links. Put entries without a page number into unpaged notes. Retain the original export in the private backup for any fields that markdown does not represent.
7. Philipp checks the counts and several pages on desktop and on the phone after sync.

### Retiring the PWA

Retire the PWA only after Philipp has used the plugin on his phone and given his yes. Publish a final PWA version that points him to Obsidian, removes service worker caches and unregisters the service worker. Then stop the Railway app service. Stop the Railway OCR service once the Hetzner OCR service has replaced it, with Philipp's yes. Delete the `bujo-data` volume only after a separate yes and a verified backup.

## Nextcloud task sync and calendar

Drop the planned two-way sync with Nextcloud Tasks, including the unresolved list names and conventions. Leave existing Nextcloud lists and the `bujo-test` task list untouched.

Calendar sync is in v1. The plugin sends scheduled `<` items and `○` events to a Nextcloud calendar as iCalendar events over CalDAV, using `requestUrl()`. Markdown remains the source of truth, and calendar sync only writes from Bujo to Nextcloud. Which calendar to use is still open.

- After a scan is saved, or through a separate command, show a calendar review with the target calendar, each title and date, and whether the entry will be created or updated. Philipp can skip entries. Nothing is written to the calendar until he confirms.
- Use a stable UID derived from the entry so rescans and copied destination lines update the same event instead of creating duplicates. Save the UID and calendar in the page's frontmatter after a successful write.
- Create all-day events when there is no time. Use Europe/Berlin for timed events and a duration of one hour. Add no attendees. For an item scheduled only to a month, ask Philipp to choose a date or skip it during calendar review.
- Create with `If-None-Match: *` and update with `If-Match` and the current ETag. If the calendar entry changed elsewhere, show the conflict. Do not delete calendar entries automatically when an item is done or removed; leave any deletion for Philipp to confirm.
- Write only to the test calendar `bujo-test` until Philipp okays live writes to the chosen calendar. If the calendar write fails, keep the saved markdown and offer the calendar change for another review.

### Credentials

Obsidian 1.11.4 and later provide `SecretStorage` as `app.secretStorage`, with `SecretComponent` for settings. Obsidian calls this its Keychain. Store a dedicated, revocable Nextcloud app password there, along with the OCR token. `data.json` stores only the names of these secrets. Neither credential goes into markdown, frontmatter, git or logs.

The installed Obsidian 1.15.1 stores these secrets locally on the device, outside the vault, and does not sync them with the plugin settings. On desktop it encrypts them with the operating system's secret store when one is available, and warns when it falls back to unencrypted storage. On mobile it uses the app's secure storage adapter. Test this on the Pixel 9 Pro before release. Philipp enters each credential on every device. If a credential is missing, disable the affected request rather than falling back to `data.json`.

## Repository and checks

Build the plugin in the new private repository `Philipp0205/bujo-obsidian`, with its own `package.json`, build and `manifest.json` at the root. Copy only the reusable browser-safe modules from this repo. Add the data export to the existing `bujo` repo. The existing `ocr/` folder in `bujo` remains the source of the OCR service deployed to Hetzner. Never commit vault data or secrets to either repository.

Give `bujo-obsidian` its own `scripts/check.sh`, modeled on this repo: stop at the first failure and print one ok line per successful step or the last 30 lines of the failing step.

- Run dependency installation, type checking, build, unit tests and mobile UI tests.
- Keep the existing PWA checks in `bujo` until the PWA is retired, and keep the OCR tests there, adding tests for token authentication.
- Development and tests only ever use a fixture vault or a separate copy. Never read from or write to the live vault at `/home/box/Obsidian2026`, because Obsidian Sync pushes changes to Philipp's devices. Keep any copy disconnected from Sync and outside git.
- Store a synthetic fixture vault in `test/fixtures/vault/`. Copy it to a temporary directory for each test and delete that copy afterwards. Include several days on one page, all bullet types, migrations, scheduled months, index lines, collections, notes outside `Bujo/` and files edited by hand.
- Test parsing, writing, rescans, concurrent edits, interrupted applies and migration from a synthetic export.
- Use synthetic OCR responses and synthetic page images with a fake OCR server. Never call the live OCR service from automated tests.
- Test calendar review, writes, duplicate prevention, conflicts and the test-calendar restriction against a fake or local CalDAV server. Never write to a real calendar from automated tests.
- Run Playwright at a 390x844 phone viewport, then check releases on the real phone.
- Fail the check if an automated test path is outside the temporary test directory, after resolving symbolic links.

## Scope of v1

Included:

- The folder and markdown format above.
- Today, capture, notebook, index, logs, collections and migration views.
- Single-page and multi-page scans, index and note scans, with mandatory review.
- Saved page photos embedded in each page note.
- Reviewed calendar sync for scheduled items and events, limited to the test calendar until live writes are approved.
- Import of existing data.
- Desktop and phone support, in light and dark themes.

Excluded:

- Nextcloud Tasks sync.
- Two-way calendar sync.
- Reading or rewriting other tasks elsewhere in the vault.
- A Bases view of Bujo pages.
- Publishing to the Obsidian community plugin directory.
- The old PWA's animated page turns and app-kit login screens.
- Recurring tasks and new reminder features.

## Open questions

1. Which Nextcloud calendar should scheduled items and events go to for live writes?
2. How should the phone reach the OCR service on the Hetzner VPS, through the tailnet or a public HTTPS endpoint?

## References

- [Mobile development](https://docs.obsidian.md/plugins/mobile)
- [Vault API guide](https://docs.obsidian.md/plugins/vault)
- [Metadata cache](https://docs.obsidian.md/Reference/TypeScript+API/MetadataCache)
- [Views](https://docs.obsidian.md/plugins/ui/views)
- [requestUrl](https://docs.obsidian.md/Reference/TypeScript+API/requestUrl)
- [Settings](https://docs.obsidian.md/plugins/ui/settings)
- [Storing secrets](https://docs.obsidian.md/plugins/guides/secret-storage)
- [Beta testing plugins](https://docs.obsidian.md/plugins/releasing/beta-testing)
- [Official sample plugin](https://github.com/obsidianmd/obsidian-sample-plugin)
- [Obsidian API typings](https://github.com/obsidianmd/obsidian-api/blob/master/obsidian.d.ts)
- [Obsidian Sync settings](https://obsidian.md/help/sync/settings)
- [BRAT developer guide](https://github.com/TfTHacker/obsidian42-brat)
- [Building a Bases view](https://docs.obsidian.md/plugins/guides/bases-view)
