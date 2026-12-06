# Laxative

*It helps you digest the code.*

Attach markdown notes to places in your code **without editing the code**. Notes
live in one git-friendly JSON file, cross-reference each other, group by
hashtag, and can be browsed as a list or as a graph.



## Requirements

VS Code 1.85 or newer, and [Docker](https://docs.docker.com/get-docker/) to
build. Nothing else: no Node, no toolchain, nothing installed globally.

## Install

Not on the Marketplace yet, so build the package and install it from the file:

```bash
git clone https://github.com/OWNER/laxative.git
cd laxative
./docker/test.sh package                      # writes dist/laxative.vsix
code --install-extension dist/laxative.vsix
```

Then run **Developer: Reload Window**. `dist/` is not committed, so the package
step is what creates the `.vsix` — a fresh clone has no `dist/laxative.vsix`
until you run it. The first build downloads a VS Code image and takes a few
minutes; later ones are cached.

Prefer the UI? Extensions view → `...` → **Install from VSIX…** → pick
`dist/laxative.vsix`.

## Upgrading

```bash
git pull
./docker/test.sh package                            # rebuild dist/laxative.vsix
code --install-extension dist/laxative.vsix --force
```

Then **Developer: Reload Window** (`Ctrl+Shift+P`). VS Code loads an extension
once per window, so until you reload you are still running the old code.

`--force` is what makes this work: the version in `package.json` does not change
between local builds, and without it VS Code sees a version it already has and
does nothing. There is no need to uninstall first, and no need to close your
editor.

**Your notes are not touched by an upgrade.** They live in your workspace, in
`.laxative/notes.json` (or wherever `laxative.storeFile` points), which is a
file in your project like any other — it is not stored inside the extension.
Uninstalling the extension does not delete it either; the notes simply stop
being displayed until you install again. The same goes for your settings and
your keybindings, which live in your VS Code profile.

The one thing that does not survive is the graph's remembered layout, which is
held by the panel itself: after a reload the graph lays itself out again, which
now takes about a fifth of a second.

To check what is installed: `code --list-extensions --show-versions | grep laxative`.

If the install prints a `DEP0169 DeprecationWarning` about `url.parse()`,
ignore it: that is VS Code's own CLI talking to itself under a newer Node, not
this extension — the line above it, `was successfully installed`, is the one
that matters. Nothing in the packaged extension uses `url.parse`, or any Node
built-in at all.

**Uninstalling:** `code --uninstall-extension local.laxative`, or from the
Extensions view. Your `.laxative/notes.json` stays where it is.

## What it does

| | |
|---|---|
| **Annotate a line** | Put the cursor on a line, press `Ctrl+Alt+M` (`Cmd+Alt+M` on macOS) or run **Laxative: Add Note at Cursor**. A real markdown editor opens beside your code. Your source file is never touched. |
| **Write it** | Notes are ordinary editable documents, so you get the full VS Code editor: multi-line, markdown highlighting, your own keybindings, `Ctrl+S` to save. The editor is never closed or reopened while you type in it. |
| **Live preview** | Open the reading panel beside the editor and it renders as you type, before you save — it follows whichever note editor is active. |
| **See it** | One speech-bubble icon in the gutter, the title dimmed at the end of the line, and a CodeLens above it. Each is switchable in settings. |
| **Read / modify / remove** | Hover the line for the rendered note plus **Open · Edit · Delete** links, or click the CodeLens to open the reading panel, which carries Edit, Go to code, Copy reference and Delete actions. |
| **Markdown** | Notes are markdown, rendered in the reading panel and in the hover. |
| **Title from the first line** | Like Obsidian: whatever you write on the first line names the note, everywhere it appears. |
| **Reference other notes** | Type `[[` in the editor and VS Code's own IntelliSense offers every other note, fuzzy-searchable by title, file or id. Each note shows its outgoing references and its backlinks. |
| **Export / import** | JSON that round-trips, including which note file each note came from — an import offers to put them back in those files and creates any that are missing. Markdown for reading and sharing. |
| **Notes with no location** | A note need not be about a line of code. The **+** on the Notes view, **Laxative: Add Note** or `Ctrl+Alt+N` writes one about the workspace itself — a decision, a question, a plan. It is linked, tagged, searched, graphed and exported like any other; it simply points nowhere. There is no flag for it: a note has a location when it carries all three of file, line and character, and anything less is a note about no particular line. |
| **Group by hashtag** | Write `#perf`, `#bug`, `#perf/hot-path` anywhere in a note; typing `#` suggests tags already in use. The Notes view can group by hashtag instead of by file, and filter to one tag. |
| **Central list** | The **Laxative** activity-bar view lists every note in the workspace, grouped by file, hashtag or note file, with notes that point at no line of code gathered under **no location**. What a click does is up to you — see `laxative.listClickAction`. |
| **Graph** | A **Note Graph** tab in the bottom panel, next to Terminal, the way GitLens puts its commit graph. Obsidian-style force-directed map: arrows are references, faint lines join notes sharing a file or a tag, and node size grows with how connected a note is. Drag to rearrange, double-click to open, filter to hide everything else. **Right-click a note** to open it, go to its code, edit it, copy a reference or delete it; **right-click the background** for the options and for laying the notes out again. Move a note by hand and the layout holds every note where you left it rather than pulling it back to the middle, so clusters can be parked apart. |
| **Several note files** | Every `*.json` in `.laxative/` is a note file, named after the file — one per area, per person, per milestone. The folder is the list, so there is nothing to configure. Switch any combination on at once with **Select Note Files**; the list, the graph, the search and the editor show all of them together, and each note is written back to the file it came from. |
| **Search** | The box at the top of the **Notes** list (`Ctrl+Alt+Shift+M` puts the cursor in it): the list narrows as you type, still grouped however you group it, and says how many of how many matched. Every term has to match; `-term` excludes, so `cache -test -#wip` works, and the chevron opens a separate exclude box. Down or Enter moves into the results, Escape empties the box. Titles, bodies, file paths and hashtags are all searched. |
| **Git** | Everything is stored in `.laxative/`, sorted deterministically so diffs stay small and merges stay sane. Commit it to share notes with your team, or `.gitignore` a file to keep that one to yourself. |
| **Import / export** | Export to JSON (round-trips) or Markdown (for reading); import with a merge-or-replace choice. |

## Keyboard shortcuts

| | |
|---|---|
| `Ctrl+Alt+M` / `Cmd+Alt+M` | Add a note at the cursor |
| `Ctrl+Alt+N` / `Cmd+Alt+N` | Add a note about no particular line |
| `Ctrl+Alt+Shift+M` / `Cmd+Alt+Shift+M` | Search notes |
| `Ctrl+Alt+J` / `Cmd+Alt+J` | Open the note on the current line |
| `Ctrl+Alt+G` / `Cmd+Alt+G` | Show the note graph |

Rebind any of them in **File → Preferences → Keyboard Shortcuts** (`Ctrl+K Ctrl+S`)
by searching for `Laxative`. Every command is bindable, not just these four.

## The editor tab's name

A note's editor is a document like any other, so its tab name is fixed while it
is open — VS Code would have to close and reopen the tab to rename it, which is
disruptive mid-sentence. So:

- a new, empty note is named after the code it annotates (`cache.ts-15.md`);
- once it has content, reopening it names the tab after its first line.

The list, the graph, the hover and the reading panel always show the live title.

## How a note is anchored

A note stores the file, the **line** and the **character** the cursor was on
when you made it, plus a short **snippet**: that line and the one either side,
trimmed, at most 160 characters each. Revealing a note puts the cursor back on
that exact line and column.

When a file changes — in the editor, or on disk through a `git pull`, a patch
or a terminal — the note is moved to wherever its snippet is now. Only changed
files are checked, and every file once at startup. When the code is gone, the
note says **code not found** instead of showing a wrong line, and keeps its old
place in case the code comes back.

## Hashtags vs. markdown

`#` is busy in markdown, so a `#` only starts a tag when it is followed
immediately by a letter and is not preceded by a word character, `#`, `/`, `&`,
`(` or `\`, and is outside fenced or inline code. In practice this means all of
the following are **not** tags:

```
# Heading          ### Heading        (headings need a space, so they are safe)
#123               closes #123        (issue references)
[jump](#section)   https://x/y#frag   (anchors and url fragments)
&#160;             \#literal          (entities and escapes)
`#define`          ``` … #x … ```     (inline and fenced code)
#a1b2c3                               (6- and 8-digit hex colours)
```

Everything else — `#perf`, `#tech-debt`, `#perf/hot-path` — is a tag. Tags are
lower-cased, and they are always derived from the note body, so the stored file
can never drift out of sync with what you wrote.

## Groups

End a note's first line with `@name` and the note is in group `name`;
`@api/auth` is part `auth` of group `api`. A note is in one group or none, and
tags stay free for filtering. `\@` is a plain @ (it shows as `@`), and a name
holds only letters, digits, `-`, `_` and `/`, so `mail a@b.com` is not a group.

```
Token refresh races the logout @api/auth
```

In the graph a group can be closed into one bubble and opened again where it
is. **Move to group...** writes the `@name` for you, and **Remove from group**
takes it off. Which groups are open is
kept for each person, never in the notes.

## Images

`![](assets/flow.png)` is looked for in `.laxative/` first, then in the project
(`![](docs/diagram.png)`); a leading `/` means the project root only. Paste or
drop an image into a note being edited, or run **Insert Image...**, and it is
saved in `.laxative/assets/` with the link written for you.

## Where notes are stored

Notes live in `.laxative/`, and **that folder is the list**: every `*.json` in
it is a note file, named after the file.

```
.laxative/
  notes.json         -> "notes"
  architecture.json  -> "architecture"
  review.json        -> "review"
```

Nothing lists them anywhere, so a file added by a teammate, by a `git pull` or
by hand is simply there, and one deleted is simply gone. **Laxative: Add Note
File...** asks for a name and creates the file; **Rename Note File...** renames
the file, since the file name is the name; **Delete Note File...** deletes it,
to the trash. **Laxative: Select Note Files** ticks the ones you want to see:

```jsonc
// .vscode/settings.json — the only thing settings hold
"laxative.activeNoteFiles": ["notes", "review"]
```

Leave it empty and every file in the folder is shown, including ones added
later. Commit `.laxative/` to share notes with your team; a file you would
rather keep to yourself is a line in `.gitignore`.

Everything switched on is shown together: the list (which can group **by note
file**, and otherwise badges each note with the file it is in), the graph, the
search, the gutter markers and the hover. Each note is
written back to the file it came from, so switching one off never rewrites
another, and **Move Note to Another File...** shifts a note between them while
keeping its id, so `[[references]]` to it still resolve.

With more than one file switched on, **adding a note asks which file it belongs
to** — that choice is the point of having several. The likely answer is listed
first (the file you used last, or `laxative.defaultNoteFile` if you pin one), so
Enter accepts it. Turn `laxative.askWhichNoteFile` off to skip the question and
send every new note to the default. At least one file always stays on.

A workspace with no `.laxative/` yet behaves exactly as a single-file one: the
first note creates `.laxative/notes.json`. Notes are written atomically (write
beside, then rename), so a crash or a concurrent reader never sees a
half-written file.

## Storage format

`.laxative/notes.json`, relative to the first workspace folder (configurable
via `laxative.storeFile`):

```json
{
  "version": 1,
  "notes": [
    {
      "id": "k3f9a2mx",
      "title": "Race with the cache warmer",
      "body": "Race with the cache warmer\n\nSee [[p1x8dd02|the retry note]]. #bug #perf",
      "file": "src/cache.ts",
      "line": 14,
      "character": 4,
      "tags": ["bug", "perf"],
      "createdAt": "2026-09-04T10:00:00.000Z",
      "updatedAt": "2026-09-04T10:00:00.000Z"
    }
  ]
}
```

Notes are sorted by file, then line, then character, then id, so two people annotating different
files produce diffs that merge instead of conflicting. The file is watched, so a
`git checkout` or `git pull` refreshes the view immediately.

## Commands

All are under the **Laxative:** prefix in the command palette.

`Add Note at Cursor` · `Show Notes at Cursor` · `Search Notes` ·
`Group Notes by Hashtag` / `by File` / `by Note File` · `Filter Notes by Hashtag...` ·
`Clear Hashtag Filter` · `Show Note Graph` · `Configure Storage...` ·
`Select Note Files...` · `Add Note File...` · `Rename Note File...` ·
`Delete Note File...` ·
`Move Note to Another File...` · `Move to Group...` · `Insert Image...` ·
`Export Notes...` · `Import Notes...` · `Open Notes Store File` ·
`Show Rendering Diagnostics` · `Refresh Notes`

## Settings

| Setting | Default | |
|---|---|---|
| `laxative.activeNoteFiles` | `[]` | Which note files in `.laxative/` are shown, by name. Empty means all of them, including any added later. |
| `laxative.askWhichNoteFile` | `true` | With several note files on, ask which one a new note belongs to. |
| `laxative.defaultNoteFile` | `""` | The file offered first for a new note, by name. Empty means the one used last. |
| `laxative.listClickAction` | `["reveal", "preview"]` | What clicking a note in the Notes view does: any combination of `reveal` (jump to the code), `preview` (open the rendered note) and `edit` (open its markdown). An empty list makes clicking do nothing. |
| `laxative.showGutterIcon` | `true` | Speech-bubble icon in the gutter. |
| `laxative.showInlineTitle` | `true` | Dimmed title at the end of the annotated line. |
| `laxative.showCodeLens` | `true` | Clickable CodeLens above the annotated line. |
| `laxative.confirmDelete` | `true` | Ask before deleting a note. |

## Building and testing

Everything runs in Docker — no Node, no VS Code, and no extension is installed
on your machine.

```bash
./docker/test.sh            # typecheck + unit tests + integration tests + package
./docker/test.sh unit       # fast loop: typecheck and unit tests
./docker/test.sh integration# headless VS Code (xvfb) driving the real extension
./docker/test.sh package    # writes dist/laxative.vsix
```

The image carries its own `node_modules`, so no `node_modules/` directory is
ever created in this repo; the source is bind-mounted read-only and copied into
a scratch dir inside the container. Downloaded VS Code builds are cached in the
`laxative-vscode-cache` docker volume.

### Trying it by hand

```bash
./docker/try-it.sh          # real VS Code -> http://localhost:8443/vnc.html
./docker/try-it.sh --web    # code-server  -> http://localhost:8443
./docker/try-it.sh --big    # plus 600 files and 6,000 notes, to try a big project
./docker/try-it.sh --groups # plus 45 notes in groups within groups, and images (see GROUPS.md in it)
```

The default runs the **real desktop VS Code build** — the same one the tests use
— on a virtual display, reachable in your browser over noVNC, with the extension
installed and a sample git project to annotate. The sample comes with six notes
already attached, chosen so every visual is on screen at once — three files, a
well-connected hub note, an untagged one, a nested tag, a code fence to render
and one deliberately dangling reference — and its README is a short checklist of
what to look at. Nothing stops you adding your own on top. Nothing is written outside a
temp directory and your local VS Code is untouched. `Ctrl+C` stops and deletes
the sandbox.

**Why not code-server by default:** it serves webviews through a service worker,
which browsers only allow on `http://localhost` or over HTTPS. Opened by LAN
address or through a proxy, every webview goes blank — including VS Code's own
markdown preview for a plain `.md` file. If you see that, it is the environment,
not this extension. **Laxative: Show Rendering Diagnostics** reports what each
webview actually put on screen.

## Known limits

- VS Code has no API for clicking a gutter icon, so the gutter bubble is a
  marker — use the hover or the CodeLens to open a note.
- An editor tab keeps the name it was opened with; see above.
- Notes anchor to lines in the **first** workspace folder of a multi-root
  workspace.
- Markdown export is for reading; import accepts the JSON format only.
- A note opened and closed without typing anything is discarded, so an
  accidental `Ctrl+Alt+M` leaves nothing behind.

## License

MIT — see [LICENSE](LICENSE).
