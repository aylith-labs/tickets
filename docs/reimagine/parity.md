# Parity checklist: tickets web UI redesign

Approved mockup: stith session artifact `tickets-web-reimagined.html` (Sun 2026-12-06). Each row ticks
only when the built page shows it AND, for a control, it was pressed and did what its label says.
Columns: Built (✅ / changed-with-reason), Pressed (control rows), Evidence.

Owners: A = list (`ticket-list.ts`, `ticket-card.ts`), B = detail (`ticket-detail.ts`),
C = page (`apps/web`, `ticket-form.ts`, `kebab-menu.ts`, `status-chip.ts`), F = foundation.

## Header and navigation

| # | Element | Owner | Built | Pressed | Evidence |
|---|---|---|---|---|---|
| 1 | “tickets” title link became the rail's wordmark. All projects is the rail's first row. | C | ✅ wordmark tops the rail; All projects is the first row with its total | ✅ All projects → / | /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/all-1600-light.png |
| 2 | Project chips became a Projects rail with each project's open count. Below 1,100 px the project name itself is the picker (a bottom sheet on phones, with counts). | C | ✅ rail with open counts; below 1,100 px the title is the picker (ay-menu, sheet on phones, counts) | ✅ rail row and picker row navigate; Escape returns focus to the picker | /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/picker-1000-light.png, /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/picker-1000-dark.png, /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/picker-390-light.png |
| 3 | ⌂ central-store glyph is now words: “Central store” or “The repo itself” in the project's ⓘ popover. | C | ✅ “Kept in: Central store / The repo itself” | ✅ hover, focus and click open it; Escape closes | /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/about-project-1600-light.png |
| 4 | Chip hover text (kind/scope, path, branch, push, joined with dots) became a labelled popover after the project title. | C | ✅ labelled rows: Kept in, Format, Branch, Folder, Push, Repo, Project ID | ✅ | /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/about-project-1600-light.png |
| 5 | Store paths in monospace under the header moved behind “About this page” ⓘ, right after the title. | C | ✅ “About this page” ⓘ: Daemon, Central store, Repo worktrees, Updates | ✅ | /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/about-all-1600-dark.png |
| 6 | “unavailable: …”, shown only in a tooltip and the info line, is now a warning mark in the rail and a full page that names the fix. | C | changed: warning glyph in rail, picker and picker label, and the popover’s Problem row; the list itself shows the store problem (no separate full page) | ✅ missing store is disabled in the form and labelled “Store missing: …” | /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/state-missing-1600-light.png, /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/picker-390-dark.png |
| 7 | “theme: system” text pill became one icon button that cycles System, Light and Dark. | C | ✅ one icon button in the list’s end slot, pre-paint script, tooltip names the next mode | ✅ System → Light → Dark → System; data-theme + color-scheme follow; rail-foot shell toggle still restores it | /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/all-1600-dark.png |
| 8 | The page fills the viewport (no 52rem cap) with even horizontal padding. | C | ✅ full-viewport frame, rail 224 px, list fills the rest; 16 px padding on phones | n/a | /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/all-1600-light.png, /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/all-390-dark.png |

## List toolbar

| # | Element | Owner | Built | Pressed | Evidence |
|---|---|---|---|---|---|
| 9 | “37 tickets” became header chips (open, in progress, in review; zero counts hidden) and a fixed-width result count. | C | ✅ (list renders the chips: open, in progress, in review, zeros hidden; count min-width 86 px) | n/a | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/shots/all-1600-light.png |
| 10 | List / Board is kept, beside the count. On narrow lists it shrinks to icons; on phones Board columns snap one per screen. | A | ✅ (icons only when the list column ≤720 px; phone board snaps 82% columns) | ✅ List↔Board, rects unchanged | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/probe1.js, shots/board-390-light.png |
| 11 | “Show archived” switch with badge became the Archived option of the Show control, with its count. | A | ✅ Archived option with count | ✅ Archived → 1 ticket, ?show=archived | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/probe1.js |
| 12 | New ticket / Close moved to the header. The form opens in a dialog over the page (a bottom sheet on phones) and closes with Cancel, ✕, the backdrop or Escape. | A+C | ✅ list side: New ticket opens ay-dialog with ay-ticket-form; no inline form | ✅ opens with caret in title; ✕, backdrop and a real Escape close; Create closes + toast with Improve with AI → Undo. Cancel button is worker-page’s form, unpressed here | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/probe5.js |
| 13 | New: search over titles, descriptions and #ids. Today 37 tickets have no search at all. | A | ✅ title, description, #id; clear button | ✅ "parity" → 9, "#0003" → 1, clear refocuses | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/probe1.js |
| 14 | New: Show Open, Done, Archived or All, with counts. Open is the default. | A | ✅ segmented with counts, Open default | ✅ Open/Done/Archived/All, URL ?show= | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/probe1.js |
| 15 | New: Filter menu (project, has media) with removable pills and Clear all. | A | ✅ popover (project, has media, Changed by AI: needs backend), pills, Clear all | ✅ harbor → 2, has media → empty state, Escape returns focus, Clear all | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/probe2.js, shots/filter-1600-light.png |
| 16 | New: grouping by status (default), project or nothing, with a collapse-all button that names its action. | A | ✅ status/project/none, dynamic collapse-all (hidden with space kept when ungrouped) | ✅ each grouping; collapse → 0 rows "Expand all groups"; header click toggles | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/probe2.js |

## Ticket row

| # | Element | Owner | Built | Pressed | Evidence |
|---|---|---|---|---|---|
| 18 | #id is kept as its own column, in the body face with tabular figures. | A | ✅ body face, tabular figures | n/a | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/shots/all-1600-light.png |
| 19 | Title cut to one line (about 10 characters at 390 px) now gets two lines on narrow lists, and a hover with the full title only when cut. | A | ✅ two-line clamp when list ≤720 px; title hover only when cut | ✅ hover title only on cut rows | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/probe-E.txt, shots/list-390-light.png |
| 20 | Project pill on every row is a plain column, hidden when the page is one project or grouped by project. | A | ✅ plain column, blanked when scoped or grouped by project | n/a | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/shots/state-archived-link-1600.png |
| 21 | Uppercase TODO chip on every row became the group heading. A row shows status only when the list isn't grouped by it. | A | ✅ status column only when not grouped by status | ✅ group none/project show Status column | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/probe2.js |
| 22 | “N media” is kept, with an icon. | A | ✅ image icon + "N media" | n/a | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/probe-D.txt, shots/media-row-1600.png (attachments set in the browser; seed has none) |
| 23 | Kebab menu (Copy prompt, Open in terminals, Enrich, Undo, Archive) keeps every item, adds Move to and Copy link. Launch is also a hover button. | A | ✅ every item + Open details, Move to, Copy link; Launch hover button (last terminal) | ✅ Archive+Undo, Launch toast, Move to+Undo, Copy prompt/link (clipboard read back), Open details | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/probe4.js, copy.js |
| 24 | “Undo last enrich” with its preview flyout became an Undo rewrite banner on the ticket and Show changes in History. | A | ✅ list side: row menu "Undo AI rewrite" while latest revision is an enrich; toast Undo | ✅ Improve → toast Undo → title restored; menu Undo AI rewrite restores | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/probe-row24.txt, probe-C.txt (folder store says why there is no Undo) |

## Ticket detail

| # | Element | Owner | Built | Pressed | Evidence |
|---|---|---|---|---|---|
| 26 | Modal or docked pane, switched by a dock button: always a side pane from 1,100 px, a drawer or full sheet below. The dock button is dropped. | B | ✅ dock button dropped; `docked` fills the host box, without it the element is its own right drawer (full width < 700 px) | n/a | /tmp/claude-1000/s/502860189778/scratchpad/worker-detail/shots/docked-box-1600-light.png (fixed 600 px box and flex child: body scrolls 935/349, tabs stay), /tmp/claude-1000/s/502860189778/scratchpad/worker-detail/shots/detail-1600-light.png |
| 27 | Splitter is kept: drag, arrow keys, double-click resets, width persisted. | B | changed: splitter lives in ticket-list.ts (A), untouched here | n/a | — |
| 28 | “stith / #0037” in monospace became a breadcrumb in the body face. | B | ✅ | n/a | /tmp/claude-1000/s/502860189778/scratchpad/worker-detail/shots/detail-1600-light.png |
| 29 | “Open ticket link” button became a Copy link icon. The page URL already carries the selected ticket. | B | ✅ copies `/<projectId>?ticket=<id>`; also in ⋮; hidden on phones (⋮ keeps it) | ✅ write captured with a stubbed clipboard; real clipboard not verified (headless denies it) | copy.js run |
| 30 | Status select with raw ids (in_progress) became a status menu with readable names and Undo. | B | ✅ ay-menu, readable names, tick, dot on trigger, aria-label="Status"; Undo in the toast | ✅ To do→In progress→In review, Undo restored previous (API read) | /tmp/claude-1000/s/502860189778/scratchpad/worker-detail/shots/status-toast-1600.png, /tmp/claude-1000/s/502860189778/scratchpad/worker-detail/shots/status-sheet-390-dark.png |
| 31 | Close became ✕ and Escape. On phones it is a Back arrow. | B | ✅ ✕ + Escape; Back arrow under 700 px; Escape cancels an edit first and yields to an open menu or dialog | ✅ | /tmp/claude-1000/s/502860189778/scratchpad/worker-detail/shots/detail-390-light-touch.png |
| 32 | Title and the Edit button: Edit is a pencil in the action row and edits title and description in place. | B | ✅ pencil edits title + description in place, Save changes / Cancel | ✅ saved via PATCH, focus lands in title | — |
| 33 | Description as raw markdown in  now renders as markdown. Edit shows the source. | B | ✅ markdown.ts tree renderer, raw HTML stays text, only http/https/mailto links | ✅ `<script>` and `javascript:` rendered inert | markdown.test.ts |
| 37 | Archive in the footer, no undo moved to the ⋯ menu with an Undo toast. An archived ticket shows Unarchive. | B | ✅ ⋮ Archive with Undo toast; archived ticket shows banner + Unarchive and an Archived tag; Delete shown disabled “needs backend” | ✅ archive → toast Undo; archive → banner Unarchive (API read) | — |
| 38 | Open source incident link / unsupported note is now a Source incident row in Details. | B | ✅ Source incident row in Details (linked / unsupported) | rendered with injected provenance; link href checked, not followed | states.js run |
| 39 | New: hand-off row: Launch in the remembered terminal (split button), Copy prompt, Improve with AI. Today the detail has none of them. | B | ✅ Launch split (remembered terminal, `ay-tickets:last-terminal`), Copy prompt, Improve with AI (spinner, label and width kept); phone: one sticky row, icon buttons | ✅ launch moved To do→In progress; Terminal B remembered; AI rewrite applied | /tmp/claude-1000/s/502860189778/scratchpad/worker-detail/shots/ai-banner-1600.png, /tmp/claude-1000/s/502860189778/scratchpad/worker-detail/shots/detail-390-light-touch.png |

## Media and history

| # | Element | Owner | Built | Pressed | Evidence |
|---|---|---|---|---|---|
| 34 | Before / After / Media galleries became the Media tab, Before and After side by side. | B | ✅ Media tab, Before/After side by side (stacked on phones), Media for other | n/a; rendered with 4 injected attachments | /tmp/claude-1000/s/502860189778/scratchpad/worker-detail/shots/media-1600-light.png |
| 36 | History, shown only past one revision, with shas and locale dates: always a tab; readable messages, weekday dates, Show changes, Restore. Folder stores say they keep no history. | B | ✅ (sha dropped: no tooltip component) | ✅ Restore + toast Undo; Show changes diff | /tmp/claude-1000/s/502860189778/scratchpad/worker-detail/shots/history-diff-1600.png |
| 40 | New: Prompt tab shows the composed prompt with Copy | B | ✅ | ✅ copy captured | /tmp/claude-1000/s/502860189778/scratchpad/worker-detail/shots/tabs-combined.png |
| 35 | Evidence section, upload buttons and “not configured” note sit in the Media tab, buttons disabled with the reason. | B | ✅ Add before/after with reason line; disabled when uploads are unavailable | ✅ disabled with reason (dev daemon); with uploads available, Add before opened the file input and a real upload showed the server error inline | /tmp/claude-1000/s/502860189778/scratchpad/worker-detail/shots/tabs-combined.png |

## New ticket

| # | Element | Owner | Built | Pressed | Evidence |
|---|---|---|---|---|---|
| 41 | Title field and placeholder are kept; the caret lands in it. | C | ✅ placeholder kept, no form title (the dialog has it) | ✅ caret in title on 1st, 2nd and 3rd open (form-first-use-proof “Title receives opening focus”) | /tmp/claude-1000/s/502860189778/scratchpad/worker-page/form-proof/receipt.json |
| 42 | Project select is prefilled with the current project; a missing store is disabled and says why. | C | ✅ HTML menu picker with counts, current project or last used preselected; missing store disabled with a warning naming it; hidden when scoped | ✅ keyboard pick (Tab, Enter, arrows) in the proof; duplicate names show the ID | /tmp/claude-1000/s/502860189778/scratchpad/worker-page/form-proof/receipt.json, /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/new-projmenu-1600-light.png |
| 43 | Create ticket / “Creating…”: the button keeps its label and gains a spinner. The toast offers Improve with AI. | C | ✅ label kept, spinner, aria-busy; toast “#N created. Improve with AI” | ✅ held POST shows spinner, blocks 3 extra submits; real create → toast | /tmp/claude-1000/s/502860189778/scratchpad/worker-page/form-proof/injected-save-pending-390.png, /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/created-toast-1600-light.png |
| 44 | Markdown description is kept. | C | ✅ textarea, “Markdown works.” placeholder; Ctrl/Cmd+Enter submits | ✅ multiline description saved and read back via API | /tmp/claude-1000/s/502860189778/scratchpad/worker-page/form-proof/receipt.json |
| 45 | “Could not create ticket. Your draft is kept.” is kept, reworded to say what to do. | C | ✅ “Couldn’t create the ticket. The daemon answered “X”. Your draft is kept; pick another project or try again.” | ✅ injected 503 keeps the draft, focus returns to title, retry saves once | /tmp/claude-1000/s/502860189778/scratchpad/worker-page/form-proof/injected-save-failed-390.png |
| 46 | Retry projects / No available projects are kept inside the composer. | C | ✅ “Couldn’t load projects … Your draft is kept.” + Retry projects; “No available projects … tickets adopt” + Retry | ✅ retry keeps draft and focuses the picker; empty state disables Create | /tmp/claude-1000/s/502860189778/scratchpad/worker-page/form-proof/injected-projects-empty.png |
| 47 | Every form control is the toolbar's height (`--_ctl`: 32 px, 44 px on touch). | C | ✅ title, picker, Cancel, Create at --_ctl | ✅ measured 32 px at 1600, 44 px with touch at 390 | /tmp/claude-1000/s/502860189778/scratchpad/worker-page/form.js, /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/new-390-light.png |

## Board

| # | Element | Owner | Built | Pressed | Evidence |
|---|---|---|---|---|---|
| 48 | Auto-fit columns: four fixed columns side by side, each scrolling on its own; snap-scroll on phones. | A | ✅ fixed status columns, never wrap, each scrolls; phone snap | ✅ drop moves + Undo | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/shots/board-1600-dark.png |

## Empty, error and notices

| # | Element | Owner | Built | Pressed | Evidence |
|---|---|---|---|---|---|
| 50 | “Cannot reach the tickets daemon. Reload to retry.” and “· last loaded” became a banner over the kept list with Retry now. | A | ✅ banner over kept list with Retry now; first-load empty state with Retry | ✅ fetch failure → banner, rows kept, Retry clears | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/shots/states-combined.png |
| 51 | “Project not found”, “Ambiguous project name”, “Invalid project URL” became empty states with a way out (show all, pick one). | A+C | changed: list renders "No project matches" and "N projects are named" for a `project` value; Invalid project URL stays in apps/web; C: Invalid project URL and a bad ?ticket= render inside the shell with “Show all projects” / “Open <project>” | ✅ Show all projects navigates to / (url-state); two-projects state rendered with injected meta | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/shots/states-combined.png, probe-F.txt, shots/state-ambiguous-1600.png, /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/state-malformed-1600-light.png, /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/state-unscoped-ticket-1600-light.png |
| 52 | Linked ticket not available / “Open this ticket through its stable project URL” show in the detail slot with Show archived. | A | ✅ in the detail slot: missing id, unscoped id picker, hidden-by-filter banner with Show it | ✅ Back to atlas, "#0001 in harbor", Show it → Archived | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/shots/state-link-unscoped-two-1600.png |
| 53 | “No tickets yet” and “Nothing active, flip Show archived” became empty states that name the filters and remove them. | A | ✅ no tickets yet + filters-hide-everything with remove buttons | ✅ Remove filters / Show all statuses | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/probe2.js |

## Corrections made during review (spec, verbatim intent)

| # | Element | Owner | Built | Pressed | Evidence |
|---|---|---|---|---|---|
| R1 | New-ticket form in a dialog on desktop, a bottom sheet on phones; never inline | C | ✅ ay-ticket-form inside ay-dialog (bottom sheet under 700 px); Cancel added | ✅ Escape, Cancel (draft kept), backdrop all close; focus returns to New ticket | /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/new-1600-light.png, /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/new-390-light.png |
| R2 | Every toolbar control the same height, phones included (search, Show, Filter, view switch, New) | A | ✅ one --_ctl height | ✅ 32 px fine, 44 px coarse at 390 (search, Show, Filter, view, New) | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/coarse.js |
| R3 | Show, project and status choices are HTML menus with count badges, not native selects | A+B+C | ✅ A: Show menu (ay-menu sheet, count badges), group/sort ay-menu; B: status and terminal are ay-menus; C: form project choice is an ay-menu with counts and a warning glyph | ✅ A: sheet with 48 px rows and badges; B ✅; C: keyboard pick in the form proof, 48 px sheet rows at 390 | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/shots/menu-390-light.png, /tmp/claude-1000/s/502860189778/scratchpad/worker-detail/shots/status-sheet-390-dark.png, /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/new-projmenu-1600-light.png |
| R4 | Below 1,100 px the project name is the picker; on phones it opens a bottom sheet with 48 px rows, counts and a warning glyph | C | ✅ picker below 1,100 px; sheet with 48 px rows, counts, warning glyph on phones | ✅ picked harbor → /dev-folder-01 at 1000 px; 44 px touch targets at 390 | /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/picker-390-light.png, /tmp/claude-1000/s/502860189778/scratchpad/worker-page/shots/picker-390-dark.png |
| R5 | Group/sort row stays on one line at 390 px (labels drop, values stay; aria-label keeps the full words) | A | ✅ labels drop, values stay, aria-label full | ✅ 390 px: lhead 390/390, no wrap, all sort values | /tmp/claude-1000/s/502860189778/scratchpad/worker-list/probe-R5.txt |

## Layout shift (bounding-rect x and width before → after; every delta must be 0 on unrelated controls)

| Control | Measured elements | Δx / Δwidth | Pass |
|---|---|---|---|
| List ↔ Board | search, Show, Filter, view switch, count, New | 0 / 0 both ways | ✅ |
| Show menu: Open → Done → Archived → All | search, Show, Filter, view, count, New: segmented at 1600 and the narrow ay-menu at 1200 with the pane open (min-width 9rem) | 0 / 0 (/tmp/claude-1000/s/502860189778/scratchpad/worker-list/probe-B.txt) | ✅ |
| Search typing (result count fixed-width) | toolbar set while 41 → 9 → 1 tickets | 0 / 0 | ✅ |
| Group by / Sort menus | group, sort, needs-backend tag, collapse-all | 0 / 0 after reserving 13.25rem (wide) / 10.125rem (narrow) for sort | ✅ |
| Collapse all / expand all | group, sort, tag, collapse-all | 0 / 0 | ✅ |
| Row hover (actions appear) | every row cell x/width | 0 / 0 (opacity only) | ✅ |
| Detail tabs: Details → Prompt → Media → History | 4 tabs + crumb, status, edit, ⋮, ✕, Launch, Copy prompt, Improve | 0 / 0 (bold label width reserved) | ✅ |
| Status menu change | crumb, edit, status, ⋮, ✕, hand-off buttons (status label reserves the longest name) | 0 / 0 | ✅ |
| Terminal choice (Launch label) | same set | 0 / 0 (longest terminal label reserved) | ✅ |
| Improve with AI loading | Improve button 149.2 px and neighbours | 0 / 0 (spinner 16 px = icon) | ✅ |
| Theme cycle | lead, h1, info, theme, chips, New, search, list, rail, #app | 0 / 0 across all three modes | ✅ |
| Rail project switch | rail rows, New, theme, search (full page load All → harbor) | 0 / 0; ⓘ and the header chips follow the title’s width (content-driven, accepted) | ✅ |

## Responsiveness (thresholds: idle ≤1 long task, none >100 ms; taps ≤200 ms and not slower than baseline; scroll p95 ≤1.5× refresh, no frame >50 ms)

Baseline is today's build (origin/main 87708c6) on the dev daemon, Sun 2026-12-06.

| Device | Window | Baseline | Rebuild | Pass |
|---|---|---|---|---|
| Desktop Chromium 1600 px | Idle 30 s | 0 long tasks | 0 long tasks (34 s) | ✅ |
| Desktop Chromium 1600 px | Taps (List, Board, Show archived, New ticket) | 24–40 ms (main re-measured under today's load, same daemon seed: 16–64 ms) | 16–40 ms over 14 taps (one 56 ms outlier that did not repeat); lazy per-row menus took 41 custom elements out of every view switch | ✅ |
| Desktop Chromium 1600 px | Scroll list 6 s | p50 16.7, p95 16.8, max 16.8 ms | three runs: p95 16.8, max 50.0 / 16.8 / 16.8 ms | ✅ |
| Pixel, Chrome | Idle 30 s | 0 long tasks | 0 long tasks | ✅ |
| Pixel, Chrome | Taps via adb (List, Board, Show, New ticket) | 96–144 ms | 72–120 ms (8 taps; each target confirmed by URL or dialog state) | ✅ |
| Pixel, Chrome | Scroll list via adb swipe 6 s | p50 16.7, p95 16.8, max 33.4 ms | p50 16.7, p95 16.8, max 25.1 ms | ✅ |

## Integration review (coordinator, after merging the three builders)

| Finding (code review or builder gap) | Fixed | Pressed |
|---|---|---|
| Rail counts stale up to 30 s after a board drag or AI rewrite | list dispatches ay-changed | ✅ drag 39 → 38 in the rail within ~1 s |
| Selected row re-scrolled and groups reopened on every live refresh | reveal only when the selected ticket changes | code |
| Double launch from a double click | launching guard on row, menu and detail | ✅ 3 clicks → 1 recorded launch |
| Escape in a menu closed the New ticket dialog too | menu preventDefaults Escape | ✅ real Escape: menu closed, dialog open |
| linux-settings never got `split` (dock by host width) | embedders without `wide-at` dock by viewport | code |
| Narrow drawer not modal | role=dialog, aria-modal, named "Ticket <id>", focus in, page inert | ✅ at 1000 px |
| Failed Undo looked like success | toast catches and says "Undo failed" | ✅ PATCH blocked → "Undo failed: Failed to fetch." |
| Escape on Save while editing closed the ticket | list skips Escape while the detail edits | ✅ first Escape cancels the edit, second closes |
| History load race | request sequence | code |
| attachment.url javascript: (pre-existing) | safeMediaUrl: http(s) or daemon path | code |
| Empty dialog footer band | foot hidden without footer content | ✅ 0 px |
| Phone count truncated | sort reserve dropped on phones; 4-digit count fits; 0 px shift across sorts | ✅ 390 px touch |
| Shell status and Retry unreachable below 1,100 px | moved to a bar under the page | ✅ 390 px with a failing remote; back in the rail at 1600 |
