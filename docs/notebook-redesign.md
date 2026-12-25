# bujo notebook redesign brief

design only, for review. no code changed. decisions from philipp on 2026-12-23 are recorded below. direction picked: **one notebook, page by page**.

mockups were shown to philipp on 2026-12-23 and are not in the repo.

## the jobs

1. **capture on the go.** open the app, type, done. the app opens on today's page with a sticky note on it. the note is the inbox: one line per thought, works offline like today.
2. **write down later.** the sticky note is the list you copy onto paper. each line has "written". a line turns written by hand, or when the evening scan finds it on the page. written lines are struck through and drop off the note.
3. **digitalize the notebook.** the evening scan reads the paper page, you review it, and it becomes a page in the app with the same page number as in the real notebook. the photo is kept. every page is searchable and on every device.
4. **migrate to digital.** at the end of the day, go through what is still open and send each item on: done, next day, a scheduled day in the calendar, or the task list.

## the notebook metaphor

- **one book.** the app is one notebook. it has a cover edge, page edges on both sides, dot grid, the margin line, and a page number in the bottom corner.
- **pages in notebook order.** index, future log, monthly logs, daily logs as they were written, collections. the order follows the page numbers, not the calendar.
- **page numbers match the real notebook.** each scanned page carries the number written on the paper. a day not scanned yet has no number.
- **ribbon bookmark.** today's page has a ribbon. from any other page, "today" in the bottom bar jumps back to the ribbon.
- **page turns.** swipe left or right turns a page, with the page sliding and a soft fold shadow. the existing swipe page turn in the daily log is the base.
- **index at the front.** like the paper index: the lines of the handwritten index as written (topic and page numbers) by default, with a second view, a grid of every page with the scanned ones colored, and the list of scanned pages (future and monthly logs, daily logs, collections, each with its page number and a small photo thumbnail, days with open tasks show "1 open"). search sits at the top of the index.
- **sticky note.** quick capture is a sticky note stuck on today's page, slightly tilted, in a note colour. it is the only place in the app where you type entries.
- **handwriting for the small stuff.** handwritten headings (caveat) for index sections and traces, serif (newsreader) for entries, as today.

daily loop it mirrors:

1. during the day: jot on the sticky note.
2. later: copy the sticky note onto today's paper page, tick "written".
3. evening: scan today's page.
4. review: check the read page, see where it goes, apply.
5. migrate: go through the open items and send each one on.
6. write the migrations on paper (> on today's page, the item on the next page), or let the next scan confirm them.

## screens and navigation

bottom bar, four places: **index**, **today** (the ribbon), **scan** (round button in the middle, as today), **migrate**.

| today | redesign | what happens |
| --- | --- | --- |
| inbox (start tab) | sticky note on today's page | merges into today. same add, edit, delete, written down, copy all, offline queue |
| open | migrate | the open list becomes the evening page: tap each bullet to plan x, > or <, then copy the write down list to paper. "close" stays as a small action on a row |
| scan | scan | stays. review becomes a page |
| journal: daily, month, future | pages of the notebook | reached by swiping or from the index. the switcher row (future, month, daily, notebook, search) goes |
| journal: notebook | index | the notebook overview and page grid become the index page |
| journal: search | search on the index | same search, results show the page number and open that page |

start (decided 2026-12-23): the app opens straight into capture with the keyboard up, on today's page. the sticky note's "jot something" input is focused on open, so typing starts right away. the today button always returns there.

sticky note (default, 2026-12-23): the note follows philipp to today's page until each line is written, whichever day it was jotted on. written lines drop off the note.

swipe order (decided 2026-12-23): swiping turns through every page in paper order, so dailies, monthlies and collections are interleaved by page number, the way they sit in the real notebook.

paper first stays for the pages: no tap to mark done, no editing, no reordering on a page. changes on pages come in by scan and review. the migrate step does not change entries either, see below.

### make the target page obvious

the open scan bug (a page date read with the wrong year lands far in the past, and the daily log quietly falls back to today) gets harder to miss in this design:

- the review shows a "goes to" box with weekday, day, month, **year** and **page number**, plus the page kind (daily, monthly, future).
- the apply button repeats the target: "apply 2 entries, 1 update to wed 23.12.2026, p. 20".
- a year or month far from today, or a page number that does not fit the pages around it, gets a warning line in the box.
- after apply the app turns to the page that was written, with its page number, instead of falling back to today.

## migrate to calendar and task list

what it means (the plan a tap marks, not a change to the entry):

- **x done.** the item is closed as done. with task sync on, its nextcloud task becomes completed.
- **> next day.** the item moves to tomorrow's page in the app, marked not on paper yet, until it is written there or scanned.
- **< schedule.** pick a day. the item moves to that day, or to the monthly or future log. a scheduled item can also go into the calendar as an event.
- **to tasks.** the item goes to nextcloud tasks and stays open there. useful for things that do not need to stay in the notebook.

how it looks (tap the bullets): the migrate tab is the open items drawn as a page of bullet lines, grouped by age (today, yesterday, this week, older) with the page number or day each came from. there are no cards.

- **tap a bullet** to cycle its plan: `•` open, `x` done, `>` next page, `<` later, back to `•`. a `>` points at tomorrow's daily (tap the target to switch to the monthly). a `<` points at next month in the future log (tap the target to step through the next three months, then tasks / calendar). the plan shows under the title and the bullet is drawn as the planned symbol.
- **all open to >** is one tap that marks every item still on `•` as `>` to tomorrow. the toast has undo, and so has every single tap.
- **write down** is a list under the bullets, grouped by where to write it on paper: tomorrow's daily, the monthly, the future log (by month), tasks / calendar, and the x's to cross off. only groups with a plan show.
- **local only.** plans live in localStorage on the phone, keyed by entry id. nothing is sent to the server, nextcloud tasks or a calendar. a plan for an entry that is no longer open (a scan resolved it) is dropped.
- **close** stays on each row as a small secondary action for stale items, with a confirm and undo.

how it ties to the paused sync work:

- tasks: uses the planned two-way sync with nextcloud tasks (vtodo). the mapping from the brief stays: done is completed, < is an open task with a due date, > keeps the task open. until philipp okays live writes, everything goes to the bujo-test list only.
- list conventions still need agreeing with @tasks. that message never reached @tasks, so this is still open.
- calendar: events (o) and scheduled items (<) would go to a nextcloud calendar as calendar events. the calendar event sync was removed on 2026-12-13 in the cut to core. **bringing it back reverses part of that cut, so philipp has to confirm.** the old calendar conventions from 2026-11-20 (test calendar bujo-test, all-day and timed event rules, no attendees) can be reused if he says yes.

migrate and paper first (decided 2026-12-23): migrate only suggests, paper decides. each tap acts at once, with undo, but a tap only marks a plan for that item: done, next day, a schedule date, or to tasks. the entry itself does not change. it changes only when the next scan sees the change on paper (x, > or < written there). until then the plan shows under the item and in the write down list, so it is clear what still has to be written on paper. there is no exception to paper first for plans.

tap action (decided 2026-12-23): each tap acts at once with undo. there is no summary review before the plans are saved.

calendar (decided 2026-12-23): calendar sync comes back. events (o) and scheduled items (<) go to a nextcloud calendar. which calendar is still open. live writes happen only after philipp's yes, and only to a test calendar until then.

## day titles on a daily page

a real notebook page often holds several days: "mon 21.12", some lines, then "tue 22.12" and more lines. the app reads the page the same way.

- **scan.** on a daily page every line with no bullet that is only a date ("21.12", "mon 21.12", a weekday word, ocr digit noise tolerated) is a day title, not an entry. a line belongs to the nearest title above it. lines above the first title belong to the first day. a title without a year takes the year of the first title. a date inside a bulleted line is never a title.
- **first title is the page's day.** it is the date row of the review and `pageDate` of the parse. a day the person picked on the scan screen replaces it, and the later titles keep their dates.
- **review.** each later title is a handwritten heading between the lines, in page order. tap it to change that day, and the lines under it move with it. every line is checked against its own day. the goes-to box lists every day with the page number ("mon 21.12.2026 and tue 22.12.2026, p. 20"), the far-date warning names each far day, and apply repeats the days.
- **storage.** each line is written to its own day. the notebook page number is stored for every day of the page (same number, same physical page), also for a day title with no line under it. nothing goes to nextcloud.
- **page view.** days that share a notebook page number are one page of the notebook: the earliest day leads it as the page heading, the next day titles follow as handwritten headings with their entries. a swipe from either side lands on that page once. a day that shares its number with no other day, and a day with no number, look as before. paper first stays: nothing is edited on the page.

## core collections and custom collections

a real bullet journal has four core collections: the **index**, the **future log**, the **monthly log** and the **daily log**. everything else is a **custom collection**: goals, challenges, tasks, a reading list.

- **index.** the index has two views, switched by two paper tabs "Index | Pages" (the choice is kept on the phone). the default is the **handwritten index**: the lines of the physical index as written, the topic on the left and the page numbers on the right, in the order written. a tap on a line opens that page when the app has it (a scanned page or a collection with that number), otherwise a quiet note says it is not scanned yet. search stays at the top and searches the whole notebook. with no lines yet the page says "your index is empty" and offers to scan the index page or add a line. a line can be typed, edited and deleted here (this is the index, not a log page). lines live in a local table (`index_entries`, per notebook, never synced).
- **scanning the index.** a scanned page whose first line reads "index" or "inhalt" is an index page. its review lists the read lines as topic plus page numbers (the trailing numbers are split off: "future log 2-5", "goals 12", "december 6, 7"), editable, and says it goes to the index. apply adds the lines, and a rescan updates a line with the same topic instead of adding a copy.
- **pages view.** the second view is the **page grid**: a cell for every page of the notebook (1..page count), scanned ones filled and tappable, the same grid as on the notebook screen. under it stays the generated list of scanned pages, laid out by the four core collections: the index row (page 1), **future log** (its heading is the tap target, with its page mark and photo), **monthly log** (a row per month), **daily log** (a row per day), then the **custom collections** under their own heading. a core section with no rows still shows its heading. "+ new collection" makes a custom collection and offers goals, challenges and tasks as quick picks. every scanned page stays reachable through the grid, the list, search and the swipe in paper order.
- **custom collection page.** a handwritten title with its notebook page number, and a back link "index". it turns by swipe in paper order like any other page.
- **scan.** when the title of a scanned page names an existing custom collection (any case), the review preselects it. otherwise it offers a new custom collection named after the title. a page titled like a core collection keeps its kind and never becomes a custom collection.
- **local only.** nothing goes to nextcloud, and the data does not change: the collections that exist are the custom collections.

## v1 of the redesign and later

v1:

- notebook shell: page frame, cover and page edges, page numbers, ribbon, swipe page turns
- today as the start page, sticky note capture (the inbox moves here, same features)
- index page with search, page numbers and photo thumbnails
- scan review as a page, with the "goes to" box (year and page number), apply repeats the target, lands on the written page
- migrate by tapping the bullets, local only: x, >, < with a target, all open to >, a write down list. no nextcloud writes yet
- new bottom bar, old switcher row removed

later:

- two-way task sync with nextcloud tasks, then "to tasks" and "done" write there (bujo-test first)
- calendar for events and scheduled items (confirmed 2026-12-23), test calendar first
- monthly and future log pages drawn like the paper spreads (calendar column, month task list)
- a home screen shortcut straight to the sticky note
- page turn animation polish, haptics

### pr sequence (small prs)

1. notebook shell: page frame, edges, page numbers, ribbon. no nav change yet.
2. bottom bar: index, today, scan, migrate. today is the start page, opening into capture with the keyboard up.
3. sticky note capture on today, inbox tab removed.
4. index page with search, thumbnails and open counts. old switcher row removed.
5. swipe page turns across every page in paper order: dailies, monthlies and collections interleaved by page number.
6. scan review as a page with the "goes to" box, and land on the written page after apply. fixes the silent fallback from the open bug.
7. migrate by tapping the bullets, local only, with x, >, < and a write down list. it only marks plans; the next scan decides.
8. after the sync conventions are agreed: migrate writes to nextcloud tasks, bujo-test only.
9. calendar events for o and <, to a test calendar only until philipp says yes to live writes.

## decisions (philipp, 2026-12-23)

1. **start page.** the app opens straight into capture with the keyboard up, on today's page. the sticky note input is focused.
2. **migrate and paper first.** migrate only suggests, paper decides. the migrate step never changes entries.
3. **calendar.** yes, calendar sync comes back: events and scheduled < items go to a nextcloud calendar. which calendar is still open. live writes only after his yes, and only to a test calendar until then.
4. **migrate confirm.** each tap acts at once, with undo. a tap only marks a plan (done, next day, schedule date, to tasks). the entry changes only when the next scan sees it on paper.
5. **swiping.** swipe through every page in paper order: dailies, monthlies and collections interleaved by page number.
6. **sticky note.** follows him to today's page until each line is written (default, not objected).

## open questions

1. **calendar.** which nextcloud calendar should events and scheduled items go to?
2. **symbols on the migrate buttons.** the mockup uses x done, > next day, < schedule, plus "to tasks". does that match how you use > and < on paper?

other directions were dropped in favour of one notebook, page by page.
