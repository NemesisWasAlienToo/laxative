# Changelog

## Unreleased

- **Groups.** End a note's first line with `@group`, or `@group/part` for a
  group inside a group, and it is in that group (`\@` is a plain @). Tags stay
  tags. In the graph, a group can be closed into one bubble showing how many
  notes it holds, with one thicker link standing for all the links in or out. Double-click a bubble to open it where it is;
  double-click inside its outline to close it again. Drag a bubble, or an open
  group by its name, to move the whole group. Right-click for Expand/Collapse
  all groups, and to expand or collapse one. Groups start closed. Groups can be by folder and file instead.
  Which groups are open is kept for each person, never in the notes.
- **Move to group...** on a note, or on several selected in the graph, picks a
  group or makes a new one, and writes it at the end of the first line. Typing
  `@` there offers the groups already used. **Remove from group** on a note in
  the graph takes it out of its group.
- Fixed: right-clicking a note in the graph no longer shows the browser's
  Cut/Copy/Paste over the note's menu.
- **Images in notes.** `![](assets/x.png)` is looked for in `.laxative/` first,
  then in the project (`docs/diagram.png`). Paste or drop an image into a note
  being edited, or run **Insert Image...**: it is saved in
  `.laxative/assets/` and linked for you. Images show in the reading panel and
  the hover card. (Pasting needs a VS Code with the paste API; dropping works
  everywhere.)
- **The graph's menu ticks options** the way VS Code's own menus do, instead of
  showing checkboxes.

- **Notes follow their code.** Each note keeps a short snippet: its line and
  the one either side, trimmed, at most 160 characters each. When a file
  changes, in the editor or on disk (a `git pull`, a patch, a terminal), the
  note is put back where that code is now. Only the changed files are checked,
  and every file is checked once at startup, with a progress bar. A note on a
  repeated line, like a `}`, moves the way the notes around it moved.
- **Code not found.** When a note's code is gone, the note says "code not
  found" instead of showing a wrong line, and nothing is drawn for it in the
  editor. It keeps its old place, so it comes back if the code does (for
  example, after switching back to a branch).
- **Fixed: the reading view showed an old version of a note** after it had been
  edited and retitled. It now shows the saved note, or your unsaved typing
  while you edit.
- **Edit replaces the reading view** instead of opening the editor beside it.
- **The graph is fast with thousands of notes.** With 6,000 notes it appears in
  under half a second (was 9 s), and dragging a note runs at about 60 frames a
  second (a frame took over 4 s). Notes now only push on the notes near them,
  dragging in a big graph moves only the notes around the one you hold, and
  links and notes are drawn in batches, skipping what is off screen.
- **The graph says "Loading notes…"** until the notes arrive, instead of "No
  notes yet".
- **Zooming a big graph is smooth.** With 6,000 notes a frame takes 4–23 ms at
  any zoom (was 100–200 ms). Links are drawn only where they are on screen, one
  pixel wide, dotted only while that is cheap; zoomed right out, the faint file
  and hashtag links and the too-small arrow heads are left out.
- **A note you place by hand stays there.** Its links no longer pull it back
  towards the notes it is linked to whenever something near it moves; only
  notes right next to it nudge it. **Lay the notes out again** lets go of it.
- **Performance tests run on their own**, with `./docker/test.sh perf`; the
  usual test run no longer includes them.
- Measured on a 600-file project with 6,000 notes (3.5 MB of notes): startup
  check 0.2–0.4 s, a 100-file pull 0.3 s, and the extension host never blocked
  for more than about 100 ms. Moves are written once things go quiet, and not
  while the note file is open in an editor.

## 0.8.0

- **Fixed: duplicating an annotated line left a gutter icon on the copy.** The
  marks in an editor are live ranges the editor moves with the text, and an
  edit at a mark's own position widened it across both lines, so one note drew
  two icons until the window was reloaded. They no longer widen, and after any
  edit the marks are drawn again from the notes themselves.

- **Notes that are not about a line of code.** The **+** on the Notes view,
  **Laxative: Add Note** or `Ctrl+Alt+N` writes a note about the workspace
  itself. Such a note is linked, tagged, searched, shown in the graph and
  exported like any other — it simply points nowhere, and nothing is drawn in
  any editor for it. The Notes list gathers them under **no location**, the
  reading panel says so instead of offering a link, and the file on disk
  carries no location fields at all rather than an empty path at line 0.
  There is no flag for any of this: a note has a location when it carries all
  three of file, line and character, and a file with only some of them is read
  as a note about no particular line.
- **Adding a note at the cursor is its own button**, next to the **+**, with an
  icon of its own; `Ctrl+Alt+M` is unchanged. With no editor open it now asks
  for one rather than quietly writing a note that points nowhere — that is
  what the **+** is for.
- **The graph's options are on the background's own right-click menu**, where a
  canvas is expected to keep them, along with laying the notes out again. The
  Options button and the Tidy button are gone from the toolbar. Right-*drag* is
  still the selection box: the menu opens when the press went nowhere.
- **Right-clicking a note in the graph is about that note**: open it, go to its
  code, edit it, copy a reference to it, delete it. The graph's own options are
  the background's menu, and a note with no location is not offered a way to go
  there. While a menu is up the graph behind it is not hovered by a pointer
  that is on the menu; the note the menu belongs to stays lit, with its links,
  so it is plain which note the items act on.
- **What a double-click does is now two switches**: opening the note and going
  to its code, either, both or neither. Going to the code alone is a way to
  read through a graph without a panel opening over it every time.

## 0.7.4

- In a remote window — SSH, WSL, a container — the file icon theme is installed
  on the local side, where the extension host cannot reach it. The Explorer
  still shows it because the workbench draws that itself; a webview is never
  given the theme. The Notes list leaves its rows plain rather than standing in
  with some other theme's icons, and **Show Rendering Diagnostics** says which
  theme was asked for, which ones this window can see, and what stopped it.
- **Show Rendering Diagnostics** also names the version of the extension that
  is running and whether the window is remote, which is the quickest answer to
  "did my update actually apply?"

## 0.7.2

- The buttons on the empty Notes view line up with the text above them. They
  were sized without `box-sizing`, so their padding and border were added on
  top of the width they were given and neither edge landed where it should.

## 0.7.1

- **Exporting keeps the note files.** An export now records which note file
  each note came from, and importing one offers to put them back there,
  creating any file the workspace does not have yet — before, several files
  went out as one list and came back as one file. The notes stay a flat list
  in the JSON, so nothing that reads an older export breaks. A markdown export
  names the file each note is in when there is more than one.
- The Go to Code and Edit buttons on a note now sit at the right of the row,
  beside the note-file badge. Three different things were laying claim to the
  space left over on a row, so the buttons came to rest wherever that left
  them — halfway along, on a row with nothing else on it.
- When the file icon theme cannot be reached, the Notes list falls back to
  VS Code's own Seti icons rather than plain pages, and **Show Rendering
  Diagnostics** says which theme was asked for, where it came from and what
  stopped it. This is what happens in a WSL or SSH window, where the icon theme
  is installed on the local side and the extension host cannot see it.

## 0.7.0

- **Note files are the files in `.laxative/`.** Every `*.json` in that folder is
  a note file, named after the file, and nothing lists them anywhere: a file
  added by a teammate, a `git pull` or by hand is simply there, and one deleted
  is simply gone. Settings hold one thing, `laxative.activeNoteFiles`, which
  names the files you are looking at; empty means all of them, including any
  added later.
  - **Add Note File...** asks for a name and creates the file — the name is the
    file name, so `Design Notes` is `.laxative/design-notes.json`, shown as you
    type. **Rename Note File...** renames the file. **Delete Note File...**
    deletes it, to the trash.
  - `laxative.noteFiles` and `laxative.storeFile` are gone. They are cleared
    for you, and a file either of them pointed at outside `.laxative/` is
    offered a move into the folder first, so nothing stops appearing quietly.
  - With more than one file switched on, **every note in the list says which
    file it is in**, in a small badge at the end of its row — except when the
    list is grouped by note file, where the group already says it.
  - Nothing is offered up for `.gitignore` any more: notes are usually
    committed with the code, and a file you want to yourself is a line you
    write.
- **Notes can be split across several files**, any combination of them shown at
  once. Everything switched on is shown together — the list, the graph, the
  search, the gutter markers and the hover — and each note is written back to
  the file it came from, so switching one file off never rewrites another.
  - The Notes view can group **by note file**, alongside by file and by hashtag.
  - **Move Note to Another File...** moves a note between files, keeping its id
    so `[[references]]` to it still resolve.
  - **Adding a note asks which file it belongs to** when more than one is on,
    with the file you used last listed first so Enter accepts it.
    `laxative.askWhichNoteFile` turns the question off, and
    `laxative.defaultNoteFile` pins the answer.
- **Scrolling the Notes list no longer pins a CPU core.** The list was a
  VS Code TreeView, and for every tree row it draws the workbench builds that
  row's right-click menu from the `view/item/context` entries of *every*
  installed extension, on the window's main thread, on every scroll event. With
  GitLens installed that is over a thousand entries per row; profiled, it was
  the whole cost of scrolling a list of 64 notes. The list is now drawn by the
  extension itself, so scrolling is the browser's own and runs no code at all,
  and a menu is only built when you right-click. It looks and works as before —
  groups fold, the group you are in stays pinned at the top, rows have Go to
  Code and Edit buttons, arrow keys and Enter work, and right-click gives the
  same menu. Files keep the icon your **file icon theme** gives them: a webview
  is not handed the theme, so the extension reads the theme's own definition
  (font glyphs like Seti's, or images like Material Icon Theme's) and follows
  `workbench.iconTheme` when you change it.
- **The search box is part of the Notes list**, the way the built-in search
  has its box above its results: type, and the list under it narrows, keeping
  whatever grouping it has, with a line saying how many of how many matched.
  `Ctrl+Alt+Shift+M` or the magnifier puts the cursor in it, Down or Enter moves
  into the results, Escape empties it, and **Clear Note Search** appears on the
  toolbar while a search is active. Every term has to match; `-term` excludes,
  so `cache -test -#wip` works in one box, and the chevron opens a separate
  exclude box. Titles, bodies, file paths and hashtags are all searched.
- `Ctrl+Alt+G` (`Cmd+Alt+G`) opens the note graph, alongside the shortcuts for
  adding, searching and opening a note. It is bound to the panel's own open
  command as well, so the **Note Graph** tab shows it in its tooltip.
- The notes taken on this repository with the extension itself are no longer
  packaged into the `.vsix`.
- **Fixed the whole window stuttering once the graph had been opened.** The
  graph's render loop ran at full frame rate for as long as the view existed —
  redrawing every note and link, recomputing styles and rebuilding its link
  lists sixty times a second — and the view is kept alive while hidden, so this
  carried on with Terminal in front. It is what made scrolling the Notes list
  lag. Rendering is now on demand: a frame is drawn when something changes, the
  loop runs only while the layout is moving or something is being dragged, and a
  graph at rest costs nothing. Theme colours are read when the theme changes
  rather than per frame, and the link lists are built once per change.
- Moving the cursor no longer sends a context update to the workbench on every
  keystroke, only when the answer changes; and looking notes up by id or by file
  is an index lookup rather than a scan of every note.
- Changing the note files no longer loads and redraws everything twice.
- **The Notes list scrolls smoothly again.** Groups are asked for their contents
  as they scroll into view, and four things were being paid for on every one of
  those calls:
  - every row carried a tooltip holding the whole note body, and every row is
    sent across to the workbench as it appears. Tooltips are now built only for
    the row actually being hovered (`resolveTreeItem`);
  - the notes were filtered and grouped again for each group; that now happens
    once per change;
  - a search split its terms again for every note it tested. Compiling the query
    once made the same filtering work about four times faster, and each note's
    searchable text is now built once instead of per keystroke;
  - each file row carried a URI built from a workspace-relative path, so the
    workbench looked up a file that does not exist — and asked every decoration
    provider about it — once per row. It now carries the real file.
- Fixed a note filed under two hashtags being drawn twice with the same row id,
  which a tree cannot render reliably.
- **An exclude box** in both the search view and the graph's filter. Every
  search term has to match; any exclude term hides the note. Both look at the
  title, the body, the file path and the hashtags.

## 0.6.7

- Select several notes in the graph and move them as one. Ctrl/Cmd+click picks
  a note out or puts it back; a right-drag draws a selection box (Shift+drag
  does too, for trackpads), adding to the selection if Ctrl/Cmd/Shift is held.
  Dragging any selected note moves the whole selection, keeping the notes'
  positions relative to each other. Ctrl/Cmd+A selects every visible note;
  Escape or a click on empty canvas clears the selection. Selected notes get a
  halo in the editor's selection colour, distinct from the focus ring.
- A plain drag of a note that is not selected still moves just that note, and
  lets any selection go, so dragging behaves exactly as before unless you have
  selected something.
- Right-clicking the graph no longer shows the webview's empty copy/paste menu.
- New option, **Links pull notes together**. Links act as springs, which is
  what gives the automatic layout its shape, but it also meant linked notes
  could not be kept far apart by hand. Untick it and they stay wherever you
  put them; the links are still drawn. Tidy, and the layout of a graph opened
  for the first time, still use the links, since that is what they are for.

## 0.6.6

- The graph's settings moved from a row of checkboxes into an **Options ▾**
  dropdown, which closes on Escape or a click elsewhere like VS Code's own menus.
- New option, **Go to code when opening a note**: a double-click in the graph
  goes to the note's code as well as opening it, the code first so the reading
  panel lands beside it. Off by default; Alt+double-click still goes to the
  code alone.
- The note you have open is ringed in the graph, in the theme's focus colour.
  It follows whichever note's editor is active, or else the note on show in
  the reading panel, and goes away when neither is open.

## 0.6.5

- Holding a node keeps the graph moving again, so grabbing one is once more how
  you wake a settled layout up. 0.6.4 tied the simulation to pointer movement
  instead, which meant a selected but motionless node froze everything.
- Fixed the graph scattering itself apart as you worked with it. Repulsion falls
  off as 1/d^2 but never reaches zero, so with the centre pull switched off by
  hand-arranging there was nothing to balance it and the notes drifted further
  apart on every re-settle. Repulsion now has a range, past which two notes
  ignore each other, and an arranged graph holds each note gently at the spot
  you left it in rather than at the centre of the canvas.

## 0.6.4

- Holding a node still no longer keeps the rest of the graph drifting. The
  layout was kept warm for as long as the mouse button was down; it is now kept
  warm by the movement itself, so a held-but-still node lets everything settle
  within about 120ms, while dragging one still pulls its neighbours along.
- Settling is faster again across the board (about 6 frames rather than 12).
- Moving a note by hand switches off the pull towards the centre of the canvas,
  which used to drag every cluster back to the middle and made it impossible to
  hold two groups apart. A **Tidy** button in the graph toolbar hands the layout
  back to the simulation when you want it arranged automatically again.
- New notes are now seeded next to the notes already on screen rather than at
  the centre of the canvas, which could be nowhere near them.
- Bigger, notched arrowheads, so which way a reference points is readable at a
  glance.
- The hover card can be turned off with a **hover details** checkbox next to the
  other two, for when it sits on top of what you are trying to see. Hovering
  still highlights a note's neighbours.

## 0.6.3

- The graph layout now cools on a fixed schedule instead of running until the
  nodes happen to slow down, so it always comes to rest in about a fifth of a
  second. Dropping a node used to leave it creeping towards the middle for
  several seconds: the centre pull never stops, so the old "has everything
  slowed down?" test for being finished stayed false while the layout crawled.
- A dragged node now stays roughly where it is dropped, and the whole opening
  layout is computed before the first frame, so nothing is ever drawn mid-slide.
- The try-it sandbox now opens with six notes already attached to its sample
  project, so the gutter markers, the reading panel, both groupings and the
  graph can all be checked at a glance instead of being typed in first. Unit
  tests check that seed against the extension's own parser, including that each
  note still sits on the line of code it talks about.

- The README now covers upgrading an installed copy, and spells out that notes
  live in the workspace and so survive an upgrade or an uninstall.

## 0.6.2

- Fixed the reading panel jumping to a new editor column each time a note was
  opened. It was revealed "beside" whatever had focus, which moved it and
  resized every other group; it now stays in the column it is already in.
- Fixed each edited note splitting the editor area again. Note editors now
  share one group, so only the first one splits.
- Revealing a note no longer drags the file into the first column when it is
  already open in another group.

## 0.6.1

- The graph no longer replays its whole layout animation every time the panel is
  reopened. Node positions, pan, zoom, filter text and the grouping checkboxes
  are kept in the view's persisted state, so reopening it from the status bar
  looks the same as switching back to its tab.
- Laying out a graph for the first time now happens before the first frame is
  drawn, instead of over several seconds of visible drift, and the simulation
  freezes once motion dies down rather than jittering forever.

## 0.6.0

- Renamed the extension to **Laxative**. Command ids, settings and the notes
  file all move from `codenotes.*` / `.codenotes/` to `laxative.*` /
  `.laxative/`; point `laxative.storeFile` at the old path to keep existing
  notes where they are.
- The reading panel's action bar scrolls horizontally on a narrow panel instead
  of wrapping or clipping actions out of reach.
- Dropped the bare `:12` beside each note in the list. Under a file group the
  file is already the parent row, so there is no description at all; grouped by
  hashtag each note shows `path:line`. The full location moved into the hover,
  spelled out.

## 0.5.0

- The reading panel's actions are a proper VS Code-style toolbar: flat icon
  buttons that light up on hover, with the destructive one held apart, instead
  of a row of coloured form buttons.
- The panel no longer prints the note's title above the note, which repeated the
  first line, and no longer lists references and backlinks: they are in the
  note's own text, the tree and the graph already.
- Graph: opening a note takes a **double click**, so dragging nodes around no
  longer opens them; filtered-out notes are hidden rather than greyed; node size
  now scales with connectedness on a curve that keeps hubs readable.
- New `laxative.listClickAction`: choose what clicking a note in the list does
  — jump to the code, open the rendered note, open its markdown, or any
  combination.
- Removed the arrow counts from the tree; they were cryptic and told nobody
  anything the graph does not show better.

## 0.4.0

- Notes now store **line and character** instead of line and a snippet of the
  annotated code. No copy of your code goes into the notes file, and revealing a
  note lands the cursor on the exact column. Notes are pinned to that position:
  they no longer follow code that moves.
- The note graph moved out of an editor tab into a **Note Graph tab in the
  bottom panel**, next to Terminal, like GitLens's commit graph.
- The CodeLens no longer carries a codicon, so a note shows exactly one icon:
  the gutter bubble.
- New **Show Rendering Diagnostics** command: each webview reports what it
  actually rendered, so a blank panel can be diagnosed instead of guessed at.
- `./docker/try-it.sh` now runs the real desktop VS Code build over noVNC.
  code-server is still available with `--web`, with a warning: its webviews need
  a service worker, which browsers refuse outside `http://localhost`/HTTPS.
- Every reload of the notes file is now race-guarded, not just watcher-driven
  ones, so a reload can never drop a note that was just created.

## 0.3.0

- Fixed a reopened note showing as blank: the reading panel now renders the
  note's real content, and registers its listener before loading the webview so
  the first render can never be missed.
- The note editor is no longer closed and reopened when you save, which looked
  like the window reloading. Tab names are settled when a note is opened
  instead: after the code while the note is empty, after the first line once it
  has been written.
- The reading panel is now a live preview: it follows the active note editor and
  re-renders as you type, before you save.
- Fixed the note graph drawing nothing when the webview was laid out after its
  script ran, which left the canvas at 0x0. Also shows an empty-state message.
- One icon per note: the gutter bubble. The end-of-line hint is now plain text.
- Default keyboard shortcuts for searching notes and for opening the note on the
  current line, alongside the existing one for adding a note.
- Webview scripts are now covered by jsdom tests, the layer where the blank
  panel and empty graph both hid.

## 0.2.0

- Notes are now edited in a real VS Code text editor (`laxative:` documents)
  instead of a one-line input box or a webview textarea: multi-line, markdown
  highlighting, normal keybindings, `Ctrl+S` to save.
- The editor tab is named after the note's first line and follows it on save.
- `[[` and `#` completions come from VS Code's own IntelliSense.
- **Configure Storage** command: shared, private (with `.gitignore` offer), or a
  custom path, moving existing notes to the new location.
- `laxative.storeFile` is `resource`-scoped; added `laxative.confirmDelete`.
- The notes file is written atomically, and a store write can no longer be
  clobbered by a file-watcher event arriving mid-write.
- A note closed without any content is discarded.

## 0.1.0

First release.

- Notes anchored to a line, stored outside the source file.
- Gutter icon, dimmed inline title, hover card with Open/Edit/Delete, CodeLens.
- Markdown bodies, rendered in a note panel with an inline editor.
- `[[note-id]]` references with `[[`-triggered autocomplete, plus backlinks.
- `#hashtag` grouping, with rules that avoid every markdown use of `#`.
- Notes view in the activity bar, grouped by file or hashtag, with tag filter.
- Force-directed note graph.
- Git-friendly `.laxative/notes.json` store, watched for external changes.
- JSON and Markdown export, JSON import with merge or replace.
- Anchors that follow their code when lines move.
