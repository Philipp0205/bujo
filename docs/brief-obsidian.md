# bujo as an Obsidian plugin

Draft for Philipp's review, 2027-01-01. Once approved, this brief replaces the storage and architecture plans in [brief.md](brief.md) and [notebook-redesign.md](notebook-redesign.md). Wait for approval before writing code.

## Goal and decisions

Rebuild bujo as an Obsidian plugin. Philipp continues to write on paper and scans his pages in the evening. The plugin keeps a searchable copy of the notebook.

Philipp decided on 2027-01-01:

1. The Obsidian plugin replaces the PWA.
2. Tasks are markdown in the vault. Nextcloud Tasks is no longer the source of truth.
3. Everything goes into a `bujo` folder inside his main vault, Obsi. Links can point to other notes in that vault.
4. The plugin works on phones as well as desktop.

He still reviews every scanned page before the plugin saves anything. Changes to notebook pages come from paper through a scan and review. Migration suggestions do not change entries.

## Folders and files

```text
bujo/
  Capture.md
  Migration plans.md
  notebook-1/
    Notebook.md
    Index.md
    pages/
      nb1-p0002.md
      nb1-p0119.md
      nb1-unpaged-2027-01-01.md
    collections/
      nb1-Goals.md
    notes/
      nb1-note-a1b2c3.md
    photos/
      nb1-p0119-s1a2b3.jpg
```

- Each physical notebook gets its own folder because page numbers restart in a new notebook. `Notebook.md` stores the notebook name, page count, dates and whether it is active.
- Each physical page gets one note, including daily, monthly, future and collection pages. Several day titles on one page become separate `##` headings. Each line belongs to the heading above it.
- `Index.md` holds the handwritten index in its original order. The plugin generates the page grid from the other files.
- A collection note holds the collection's name and type and links to each of its pages. Collections can be goals, challenges, tasks or any other type. The content stays on the page notes, so each entry has one copy.
- `Capture.md` holds typed lines until Philipp writes them on paper or a scan matches them. It replaces the sticky note and works offline.
- `notes/` holds existing free-form notes and new scanned notes.
- Photos go into `photos/` when Philipp approves the scan. Keep earlier photos after a rescan, as the current app does.

Sample `bujo/notebook-1/pages/nb1-p0119.md`:

```markdown
---
bujo: page
notebook: notebook-1
page: 119
kind: daily
photos:
  - "[[bujo/notebook-1/photos/nb1-p0119-s1a2b3.jpg]]"
scans:
  - s1a2b3
---

## 2027-01-01

- [ ] Call the plumber #home ^b1a001
- [x] Buy bread ✅ 2027-01-01 ^b1a002
- [>] Send the invoice [migrated:: 2027-01-02] → [[bujo/notebook-1/pages/nb1-p0120#^b1b001|p. 120]] ^b1a003
- [<] Book train tickets ⏳ 2027-02-15 → [[bujo/notebook-1/pages/nb1-p0002#^b1c001|p. 2]] ^b1a004
- – Idea for the balcony ^b1a005
- ○ 18:00 Dinner with friends ^b1a006

## 2027-01-02

- [ ] Water the plants ^b1a007
```

`kind` is `daily`, `monthly`, `future` or `collection`. A collection page also has `collection: "[[bujo/notebook-1/collections/nb1-Goals]]"`. Monthly and future pages use headings such as `## 2027-01` or dated headings. If a daily page starts by continuing the previous page's day, the plugin writes that day's heading again.

Sample `Index.md` and collection note:

```markdown
---
bujo: index
notebook: notebook-1
page: 1
---

- Future log 2 → [[bujo/notebook-1/pages/nb1-p0002|p. 2]]
- Goals 12 → [[bujo/notebook-1/collections/nb1-Goals|Goals]]
```

```markdown
---
bujo: collection
notebook: notebook-1
name: Goals
collection_type: goals
---

- [[bujo/notebook-1/pages/nb1-p0012|p. 12]]
```

The index keeps the topic and page numbers as written on paper. If a referenced page does not exist yet, keep the page number as plain text and add the link when that page is saved.

## Markdown for each bullet

| Paper | Markdown |
| --- | --- |
| `•` open task | `- [ ] Text ^b1a001` |
| `x` done | `- [x] Text ✅ 2027-01-01 ^b1a001` |
| `>` migrated | `- [>] Text [migrated:: 2027-01-02] → [[bujo/notebook-1/pages/nb1-p0120#^b1b001]] ^b1a001` |
| `<` scheduled | `- [<] Text ⏳ 2027-02-15 → [[bujo/notebook-1/pages/nb1-p0002#^b1c001]] ^b1a001` |
| `–` note | `- – Text ^b1a001` |
| `○` event | `- ○ 18:00 Text ^b1a001` |
| dropped task | `- [-] Text ^b1a001` |

Write fields in this order: checkbox or note symbol, text, `#tags`, dates, migration field, link, and finally the block ID. Use `⏫` for a handwritten priority mark `*` and `#agent` for an agent task. Nested entries are indented list items. Entries have no maximum length. If Philipp writes a task directly in Obsidian without a block ID, the plugin adds one the next time it changes that line.

- **Done.** `✅` is the date of the paper day on which the task was done.
- **Migrated.** `[migrated:: YYYY-MM-DD]` is the date of the destination day. The original line stays on its page as history. The destination page gets a new open task that links back with `← [[...#^b1a001|from p. 119]]`. When migrating into a collection, the destination is one of that collection's pages.
- **Scheduled.** `⏳ YYYY-MM-DD` is the date when Philipp plans to do the task. Copy this date to the destination task. For a task scheduled to a whole month only, such as one in the future log, write `[scheduled-month:: 2027-02]` instead of `⏳`.
- **Missing destination.** If the destination has not been scanned, save the migrated or scheduled line without a link. The plugin lists that line as open until a later review links it. Once a link exists, only the destination task counts as open.
- **Links.** Write full vault paths so identical note names elsewhere in Obsi do not cause wrong links. Give each entry a block ID that is unique within `bujo/`, using letters, digits and hyphens.

## Tasks plugin compatibility

The Tasks plugin is optional. The plugin writes and reads these lines itself. Open and done tasks use the standard `[ ]` and `[x]`, and dates use the Tasks emoji format.

Tasks does not know `>` or `<` as built-in core statuses. An unknown status counts as `TODO`, so Tasks would list both the old line and the destination task as open. If Philipp uses Tasks, he can add these custom statuses himself:

| Symbol | Name | Type |
| --- | --- | --- |
| `>` | Migrated | `CANCELLED` |
| `<` | Scheduled | `CANCELLED` |
| `-` | Dropped | `CANCELLED` |

Tasks then omits these lines from open-task queries, including lines that still lack a destination. Bujo's own open list still shows lines without a destination. Some themes label `<` as "Migrated"; bujo draws its own symbols in its views. The plugin leaves Tasks settings unchanged.

Obsidian's own metadata cache treats every task character other than a space as completed. The bujo plugin therefore parses `>`, `<` and the other symbols itself.

## Views in v1

One registered `ItemView` contains the notebook views, with navigation inside it. Open it in the main area with `workspace.getLeaf(false)` so it fills the phone screen. Commands open each view, and a ribbon icon opens the notebook.

- **Today.** Shows the page containing today's date, with a shortcut to `Capture.md` and a capture command.
- **Notebook.** Shows one page at a time. Swiping or the previous and next buttons move through all pages in paper order. Each day heading is visible on pages with several days. A button shows the saved photo.
- **Index.** Shows the handwritten index by default. A second tab shows the page grid and a generated list of future log, monthly logs, daily logs and custom collections. Includes search within `bujo/`.
- **Logs.** The index opens monthly and future log pages, which use the same notebook view.
- **Collections.** Lists and opens collections. When a scanned title matches a collection, the review preselects it; otherwise Philipp can create a collection from the review.
- **Migrate.** Lists open tasks by age and suggests destinations. Plans are stored in `Migration plans.md` as links to entries so they sync between devices. Recording a plan does not change the entry.
- **Scan and review.** Takes or picks photos and shows the proposed changes.

Every note remains readable and editable as normal Obsidian markdown. In bujo's own views, pages stay read-only except for capture.

## Reading and writing the vault

- Find files with `app.vault.getMarkdownFiles()`, limited to the `bujo` folder. Read for display with `cachedRead()`.
- Use `app.metadataCache.getFileCache()` to read frontmatter, headings, list items, links and blocks. Refresh views on `metadataCache` `changed` events and on vault `delete` and `rename` events. The cache updates after a write, so read the file directly when saving.
- Only manage notes whose frontmatter has a `bujo` field, plus `Capture.md`. Do not write outside `bujo/`.
- Use `vault.create()`, `vault.createFolder()` and `vault.createBinary()` for new files. Change existing notes with `vault.process()`, which reads and writes the current content in one operation. Update frontmatter and body in the same `vault.process()` call when applying a scan.
- Preserve any text the plugin does not recognize. If a file changed between review and apply, stop and show the review again.
- Obsidian cannot write several files as one transaction. Keep the approved changes on the device until all writes finish. Write destination pages before source pages and record the scan ID in each page, so a retry can finish the apply without duplicating lines.

## Scan flow

```mermaid
flowchart TD
  A[Take or pick photo] --> C[requestUrl to OCR service on Railway]
  C --> D[Approved hosted vision model]
  D --> E[Review page, dates, lines and matches]
  E -->|Apply| F[Write markdown and photo to bujo folder]
  E -->|Discard| G[Delete draft]
```

1. The scan view has two buttons. "Take photo" opens an HTML file input with `type="file"`, `accept="image/*"` and `capture="environment"`. "Choose photo" uses the same input without `capture`. Each opens directly from a tap. The Obsidian API typings have no camera API, so test both buttons on Philipp's phone first.
2. Resize the photo to JPEG with a canvas. The OCR service accepts JPEG, PNG and WebP up to 15 MB.
3. Send the JPEG with Obsidian's `requestUrl()`, which has no CORS restrictions. Send `POST /ocr` with the image as an `ArrayBuffer`, the image content type and a bearer token. Set `throw: false` so the plugin can read error responses.
4. OCR runs in the existing `ocr/` service on Railway. The service sends the photo through its gateway to the hosted vision model Philipp approved and discards the image after answering. Using another provider needs Philipp's yes. If OCR fails, show an error and keep the photo for retry.
5. Match the returned lines to existing entries using the current matching rules.
6. The review shows the notebook, page number, page type, each day heading with the full date and year, and every proposed change. Philipp can edit text, symbols and dates, reject a match, skip lines or discard the scan. Warn about unusual dates or page numbers.
7. Only "Apply" writes to the vault. Afterwards, open the saved page.

Keep the multi-page migration scan, where one review pairs each `>` line with a line on another photographed page.

The bujo server currently calls the OCR service, and the OCR service code has no authentication check. Before the phone can call it, add bearer-token authentication and an HTTPS address. Deploying that change needs Philipp's approval. The vision model key remains on Railway.

Store pending photos and review results in the device's IndexedDB. Scanning takes about 20 seconds, and the phone may suspend Obsidian during that time. If the phone is offline or the request is interrupted, keep the photo and offer a retry when Obsidian reopens. Pending drafts do not sync.

## Mobile and settings

- Set `isDesktopOnly: false` in `manifest.json`, as in the official sample plugin.
- Do not use Node.js or Electron APIs, including through dependencies. Reuse only browser-safe modules for parsing, dates and matching. Leave SQLite and server code out of the plugin, and fail the check if the bundle imports Node or Electron.
- Use `Platform.isMobile` for phone-specific behavior. Build a single-column layout with large tap targets and Obsidian's light and dark theme colors. Don't rely on hover or the status bar, which is unavailable on mobile. Avoid regular expression lookbehind for older iOS versions.
- Don't change which note Obsidian opens at startup. A "bujo: capture" command opens `Capture.md` and focuses the input.

Use a `PluginSettingTab` with `loadData()` and `saveData()`, which store settings in the plugin's `data.json`. Settings include the folder, active notebook, OCR URL and whether to keep photos. Store the OCR token in `app.secretStorage` through `SecretComponent`, and save only its name in `data.json`. Philipp enters the token on each device because secret storage is local. Require Obsidian 1.13 or later for the current declarative settings API; secret storage itself requires 1.11.4.

### Installing on the phone

- **BRAT.** Recommended. Publish a GitHub release for each version with `main.js`, `manifest.json` and `styles.css`. Philipp installs BRAT on his phone and adds this repository with "Add a beta plugin for testing". BRAT downloads release assets, so the plugin can live in a subfolder. A private repository needs a read-only GitHub token in BRAT; the current `bujo` repository is public.
- **Manual copy and sync.** Copy the same three files into `.obsidian/plugins/bujo/` on desktop, accounting for a custom config folder. In Obsidian Sync, enable the community plugin sync options on each device. Third-party sync tools may skip hidden folders such as `.obsidian`.

Philipp must enable community plugins on the phone. Test the plugin on his phone before retiring the PWA.

## Migrating existing data

The current data is in SQLite and photo files on the Railway volume `bujo-data`.

1. Add a signed-in export to the current app that downloads a ZIP with the journal data as JSON and all stored photos. Include notebooks, pages, entries, tags, migration history, collections, index lines, notes and capture items. Exclude accounts, sessions, login links and secrets.
2. Before the final export, upload capture lines queued on the phone and include that phone's local migration plans. Make the PWA read-only before taking the final export.
3. Keep a separate full backup of the database and photos outside git. Railway volume backups require Railway Pro, so create this backup explicitly.
4. Philipp picks the ZIP in the plugin. First try the import in a test vault. In Obsi, the plugin previews counts and lists data it cannot convert, then waits for approval.
5. If `bujo/` already contains files, stop and show the conflicts. Save a mapping from original IDs to files and block IDs in `bujo/Import.md`, so an interrupted import can resume without duplicating entries.
6. Preserve notebook and page numbers, multiple days per page, ordering, tags, history and links. Put entries without a page number into unpaged notes. Retain the original export in the private backup for any fields that markdown does not represent.
7. Philipp checks the counts and several pages on desktop and on the phone after sync.

### Retiring the PWA

Retire the PWA only after Philipp has used the plugin on his phone and given his yes. Publish a final PWA version that points him to Obsidian, removes service worker caches and unregisters the service worker. Then stop the Railway app service. Delete the `bujo-data` volume only after a separate yes and a verified backup. Keep the OCR service on Railway for the plugin.

## Nextcloud task sync and calendar

- Drop the planned two-way sync with Nextcloud Tasks, including the unresolved list names and conventions. Leave existing Nextcloud lists and `bujo-test` untouched.
- Move calendar sync for events and scheduled tasks out of v1. Keep events and scheduled dates in the markdown notes. A later plugin version could add calendar sync after Philipp chooses a calendar and approves writes.

## Repository and checks

Keep the same `bujo` repo and add the plugin under `obsidian/`, with its own `package.json` and build. One PR can then change the plugin, the OCR service and the migration export together. A separate `bujo-obsidian` repo would need coordinated releases for those changes. The current repo is public, so never commit vault data.

Extend `scripts/check.sh`, keeping its current behavior: stop at the first failure and print one ok line per successful step or the last 30 lines of the failing step.

- Keep the existing PWA checks until the PWA is retired, and keep the OCR tests.
- Add plugin dependency installation, type checking, build, unit tests and mobile UI tests.
- Store a synthetic fixture vault in `obsidian/test/fixtures/vault/`. Copy it to a temporary directory for each test and delete that copy afterwards. Include several days on one page, all bullet types, migrations, scheduled months, index lines, collections, notes outside `bujo/` and files edited by hand.
- Test parsing, writing, rescans, concurrent edits, interrupted applies and migration from a synthetic export.
- Use synthetic OCR responses and synthetic page images with a fake OCR server. Never call the live OCR service from automated tests.
- Run Playwright at a 390x844 phone viewport, then check releases on the real phone.
- Never run tests against Philipp's real vault. Fail the check if a test path is outside the temporary test directory.

## Scope of v1

Included:

- The folder and markdown format above.
- Today, capture, notebook, index, logs, collections and migration views.
- Single-page and multi-page scans, index and note scans, with mandatory review.
- Saved page photos.
- Import of existing data.
- Desktop and phone support, in light and dark themes.

Excluded:

- Nextcloud Tasks sync and calendar sync.
- Reading or rewriting other tasks elsewhere in the vault.
- Publishing to the Obsidian community plugin directory.
- The old PWA's animated page turns and app-kit login screens.
- Recurring tasks and new reminder features.

## Open questions

1. How does Obsi sync between your devices, and should the plugin be installed through BRAT or copied into `.obsidian/plugins`?
2. Which phone and Obsidian versions do you use, and do you already use the Obsidian Tasks plugin?
3. Should the plugin stay in the existing `bujo` repo under `obsidian/`, or go into a new repo such as `bujo-obsidian`?
4. Should all saved page photos be copied into `bujo/` and synced with the vault?
5. If you use the Tasks plugin, should migrated and scheduled lines count as cancelled in its queries?
6. Should calendar sync stay out of v1 without a replacement?
7. Do you want to keep the OCR service on Railway after the PWA is retired?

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
- [Tasks status documentation](https://github.com/obsidian-tasks-group/obsidian-tasks/blob/main/docs/Getting%20Started/Statuses.md)
- [Tasks emoji format](https://publish.obsidian.md/tasks/Reference/Task+Formats/Tasks+Emoji+Format)
