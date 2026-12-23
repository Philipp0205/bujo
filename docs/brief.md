# bujo product brief

## What it is

A companion app for a paper bullet-journal rapid log. The notebook stays the daily writing surface. The app holds a digital copy of that log: you scan a page, review what was recognized, and keep the entries on the phone, grouped by day.

It is not a backlog-first task manager, and it does not replace the notebook.

## Paper first

Paper is where actions happen. The app learns every change (done, moved, retyped, reworded, new) only through scan and review. You always review the parsed result before anything is applied.

There are no in-app entry actions on the log: no tap to mark done, no type picker, no swipe migrate, no inline editing or deleting, no drag reorder, no migration sheet. A small phone Inbox holds things added during the day. Copy them to paper later. They leave the Inbox when a scan matches them, or by hand with Written down. The review shows how often a carried task was moved before, and after an apply that moved tasks a summary offers to rescan those pages.

Migrate mode of the scan camera (Pages | Migrate): photograph yesterday's page (its `>` marks), today's page and every page items were moved to, each photo with a role chip (Yesterday, Today, Other page). One review shows each `>` line paired, through the forgiving matcher, with its new line on any of those pages (daily, monthly, future log or a collection), and one Apply moves the tasks (same entry, `>` trace left, migrations count up) with the destination pages applied first and yesterday's page last, so the photo order never matters. A `>` the app cannot pair stays open until the person picks a line or leaves it open.

### Photo-first review redesign

The approved redesign makes capture prominent and puts the original page alongside the review. Each proposed line must expose its evidence, including the original reading when available; the current reader does not supply reliable line coordinates, so the UI must not invent crops or location markers. A person can add a missed task, correct a reading, deliberately resolve an ambiguous match or skip it. Before the existing apply action, a preview describes the proposed changes; capture, analysis, review and preview write no journal entries. A carried task remains the same entry, not a duplicate. Existing note, collection, multi-page and migration flows remain available. No new external image processing or live sync is part of this work.

## Purpose

During the day the app is opened to:

- jot something into the Inbox
- look up or search past pages
- see what's still open

Those were the answers on 4 December 2026. The fifth job is the evening scan of the paper page.

## Requirements

From the pages he marked up:

- **R1.** The main view is the daily / rapid log.
- **R2.** Every bujo type is first-class: `•` task, `–` note, `○` event, `x` done, `>` migrated, `<` scheduled. Each entry shows a type symbol, a title, and a tag plus sync status.
- **R3.** An OCR scanner for rapid-log pages: photograph a page, read the bullets, and review them before they are applied.
- **R4.** Tasks sync to Nextcloud via CalDAV (other providers later). Events and notes stay local.
- **R5.** Free-form note scanning: photograph a note, OCR it to editable markdown, and sync it to Obsidian.

## Design

A paper notebook: dotted grid, entries snapped to the 24px grid, warm beige light mode (`#f4efe4`), dark default. Serif text (Newsreader) for titles, dates and entries; inked SVG symbols for the six bullets; IBM Plex Sans for meta and chrome. Sync is a muted ink mark (sage Nextcloud, ochre pending, brick conflict, indigo Obsidian, ink gray not synced), not a traffic-light pill.

Mock screens (dark default, plus the light log):

![Rapid log, dark](screenshots/mock/01-rapid-log-dark.png)

![Rapid log, light](screenshots/mock/02-rapid-log-light.png)

![Scan camera, rapid log](screenshots/mock/03-scan-camera-dark.png)

![Scan camera, free note](screenshots/mock/04-scan-camera-note-dark.png)

![Review scan](screenshots/mock/05-scan-review-dark.png)

![Free-note review](screenshots/mock/06-free-note-review-dark.png)

![Entry detail](screenshots/mock/07-entry-detail-dark.png)

## Data model

Entries live in the app's own database. An entry has a date, a type, a title, a tag, and a sync state. This replaces the previous "Nextcloud is the source of truth" model, where the app was a view over VTODO lists.

Sync is a side effect, not the store:

- **Tasks** (`•`, `x`, `>`, `<`) bind to VTODO in **Aufgaben** (personal) or **Arbeit** (work). Until live sync is okayed, writes go only to the test list `bujo-test`. Never to Aufgaben or Arbeit, and never to a real list without a yes.
- **Events** (`○`) are a local entry type. They have a time and tags, and they are not synced to Nextcloud.
- **Notes** (`–`) stay local in the app DB. There is no Nextcloud mapping yet.
- **Free notes** (R5) go to Obsidian, vault **Obsi**, owned by the obsi bot. The mechanism is still open: a Nextcloud WebDAV folder the vault already syncs, the Obsidian Local REST API, or git.

CalDAV write rules that still apply once a bind exists: fresh UID per new item, `PUT` with `If-None-Match: *` on create, preserve unknown properties on edit, read back after every write, no item or collection deletes without a yes. Tests never touch the real lists.

### Task mapping (when live)

- `•` open task → `STATUS:NEEDS-ACTION`.
- `x` done → `STATUS:COMPLETED`, plus `COMPLETED` and `PERCENT-COMPLETE:100`.
- `<` scheduled → an open task with a `DUE` date, written `DUE;VALUE=DATE:YYYYMMDD`. Do not write `DTSTART`.
- `>` migrated → keep or create the VTODO in the backlog; do not treat it as done. Prefer matching an existing item over a duplicate.
- Tags go in `CATEGORIES`, created freely, no preset list.

Matching a scanned line to an existing VTODO still prefers a stored UID, then a fuzzy title match (German text, OCR noise). Weak or ambiguous matches stay unmatched until the review decides.

## What carries over

- **Auth.** Full app-kit auth, the single account, recovery code, email via Resend, and sessions. The signed-in session is the only access.
- **Scan pipeline / OCR service.** The self-hosted `ocr/` container (`OCR_URL`), in-memory photo upload for OCR, mandatory review before any apply. The OCR service reads each page with a vision LLM only (no local fallback; a failed read is an error and the photo is kept for a retry). Real page photos stay out of git. After an apply the app keeps the shrunk photo of the page as a file in a `page-photos` folder next to the database (on the `/data` volume), linked to the paper page.
- **CalDAV client.** The client and write/read-back discipline that the one-way entry sync uses, pointed at `bujo-test` until live lists are okayed.
- **No agent API or MCP.** The agent API and MCP are out (removed 2026-12-13: nobody used them, 0 requests in a week). The only access is the signed-in session. Scan apply is a signed-in-session action. No deletes without a yes.

The stack stays an app-kit v0.9.0 PWA, `node:sqlite`, deploy on Hetzner via the hetzner ops agent, Tailscale as the network layer.

## What changes

- The main surface is the rapid log. There is no task list in the app: your Nextcloud lists live in Nextcloud.
- The app database is the source of truth for entries. Nextcloud and Obsidian are sync targets.
- Events (`○`) are a local entry type: they are written, shown and scanned, but never synced to Nextcloud.
- Free-form notes and an Obsidian target are in scope.
- The UI follows the paper design above, with dark as the default and a warm paper light mode, rather than only app-kit system tokens.

## v1

**In**

- Rapid log as the main view, paper design, dark default and light paper, all six entry types, tag and sync status.
- Rapid-log scan with a mandatory per-line review, then apply into the app DB.
- Free-note scan, editable markdown, save to Obsidian once a mechanism is chosen.
- Local entry database.
- CalDAV sync for tasks to `bujo-test`. Live Aufgaben / Arbeit only after a yes. Events (`○`) stay local and are not synced.
- Existing auth, OCR service and CalDAV client, extended for the new model.

**Out**

- Replacing or transcribing the whole notebook, or printing back onto paper.
- Live writes to Aufgaben, Arbeit, or any real calendar until those are okayed.
- A second task database alongside the entry DB, or treating Nextcloud as the source of truth again.
- Note sync to Nextcloud (still no idea).
- Multi-user or public access, a CLI, or third-party OCR as the first choice.
- Deleting items or collections without a yes.

## v2

Narrow the app to three bottom tabs and a scan button in the middle: Inbox, Open, Scan, Journal. Inbox opens first, so you can type right away. The plugin system is out, removed on 2026-12-13: there is one user and there are no community plugins, so every feature is always on. The app shows no Nextcloud task lists and no priority or someday: those stay in Nextcloud.

- **Inbox.** The default tab. Add, edit and delete items here until they are written down. Copy all is a writing aid.
- **Open.** Everything still open across your pages and the Inbox, grouped by age (Today, Yesterday, This week, Older). A list you take to the evening review. One exception to paper first: Close on a row (after a confirm, with a 5 second Undo) closes a stale item by hand. A closed item is the entry type `dropped`, which sync writes as VTODO `STATUS:CANCELLED` (never done, nothing was completed). Undo sets the task back, and sync writes `NEEDS-ACTION` again. A closed item is not open on the next scan unless the scan matches it with a new open bullet.
- **Journal.** Read-only daily, monthly and future logs, collections and notes, in one tab with a switcher row. Full-text search over entries and notes, and an index built from scanned page numbers.
- **Scan.** A button in the middle of the tab bar. Photograph a page, review, then apply.

Settings are reached from a link in every tab header.

### Status

Done in the "Four tabs" change:

- Three tabs plus the Scan button, opening on the Inbox with the add field focused.
- Open, with its age groups and the page, date or Inbox mark on each row.
- Journal with one switcher row (Daily, Month, Future, Notebook, Search). Collections, notes and the page index live in the Notebook pane. Search is `GET /api/search`.
- Backlog tab, priority and someday removed from the app. The CalDAV client stays for the entry sync. The agent API and MCP are gone (see "What carries over").
- All the cuts below.

### Cut

- The separate daily, monthly, future and collections navigation, merged into Journal. (Done.)
- The Backlog tab and the Nextcloud task lists in the UI, with priority and someday. (Done.)
- Settings that only served editing. (Done: the Settings link and page stay, the Account tab went.)
- Leftover routes with no UI (`/move`, `?openBefore`, `/api/tags`). (Done.)
- Leftover gesture or tag-suggestion code. (Done where nothing used it any more.)
- Composing on collection and note pages. (Done: collection pages list read-only rows, and the note sheet is read-only. A saved note shows its title, rendered markdown and photo, with Copy, Scan again, Move and Delete. Notes come in and change only through a scan and its review, where Update applies to the same note.)

### Known gaps (from #160)

All three are fixed.

- Adding to the Inbox works offline. A line typed without a connection, or when the server answers with a network miss, a timeout or a 5xx, waits in a queue in `localStorage` and shows in the Inbox at once with a "not synced yet" mark. It counts in the list and in Copy all, and can only be deleted until it is sent. Each queued line has a client UUID that `POST /api/entries` takes as the entry id, so a retry never adds a duplicate, also after a reload in the middle of a send. The queue is sent in order when the connection returns (the `online` event), when the Inbox opens and when its list is read. A 4xx is not queued: the field keeps the text and the failure is said.
- "Rescan these pages" opens the scan on the notebook page number of each moved place, one page at a time, with "Rescan of page N" and "Page 2 of 3" on the camera screen and the review's page number starting on N. The next page is offered when the review of the one before is over (applied or not), and closing the camera stops. A place with no page number yet is skipped, and the camera says so.
- In review, the "scan ready" pill no longer covers the bottom line: while the pill is up, the scroll area of the sheets under it ends with room for it.

### Not in this scope

A weekly or monthly overview (what got done, what moved again and again, what's been sitting open) is an idea for later, not v2.

## Open questions

- **Obsidian.** WebDAV folder vs Local REST API vs git, and which folder in the Obsi vault (the mock used `Inbox/`).
- **Notes.** Whether `–` notes ever sync, and to where, if a later idea appears.
- **Umlaut OCR.** German umlauts and handwriting remain a weak point of the current recognizer; the review has to catch them, and the engine may need another pass with more real pages.

## Auth, stack, and deploy

Shape follows Hangry (free-now) and pins **app-kit v0.9.0**. Vendor it with `scripts/sync.sh` into `public/app-kit` and `src/app-kit`. Each tree has a `VERSION` file, is committed, and is never edited locally.

- `head.html` snippet, `ak-tokens` accent, `ak-sw.js` and `scripts/manifest.mjs`. Skip `ak-view-transitions.css`.
- Light and dark are required. Dark is the default; light is the warm paper theme, not a bright white system sheet.
- `server/auth.ts`: full app-kit auth over the local `node:sqlite` store (`users`, `sessions`, `auth_links`).
- Email is mandatory, sent with Resend (`RESEND_API_KEY`, `MAIL_FROM`).
- This is a single-user app, but it uses full app-kit auth, not Tailscale-only access. Tailscale is how the app is reached, not a substitute for login.
- Deploy on Hetzner, via the hetzner ops agent.
