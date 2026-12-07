import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import { JSDOM } from 'jsdom';

/**
 * The webview scripts run in a browser, not in the extension host, so they are
 * exercised here in jsdom. This is the layer where a blank panel or an empty
 * graph would otherwise go unnoticed until someone opened one by hand.
 */

const MEDIA = path.resolve(__dirname, '../../../media');

interface Harness {
  dom: JSDOM;
  window: any;
  posted: any[];
  /** What the script has persisted through the webview state API. */
  state: { current: any };
  send(message: unknown): void;
  destroy(): void;
}

function load(
  script: string,
  html: string,
  prepare?: (window: any) => void,
  initialState?: unknown
): Harness {
  const dom = new JSDOM(`<!DOCTYPE html><html><body>${html}</body></html>`, {
    runScripts: 'dangerously',
    pretendToBeVisual: true
  });
  const window = dom.window as any;
  const posted: any[] = [];
  const state = { current: initialState };
  window.acquireVsCodeApi = () => ({
    postMessage: (message: unknown) => posted.push(message),
    getState: () => state.current,
    setState: (value: unknown) => {
      state.current = value;
      return value;
    }
  });
  prepare?.(window);
  window.eval(fs.readFileSync(path.join(MEDIA, script), 'utf8'));
  return {
    dom,
    window,
    posted,
    state,
    send: (message) => window.dispatchEvent(new window.MessageEvent('message', { data: message })),
    destroy: () => dom.window.close()
  };
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Messages come from jsdom's realm, whose prototypes are not Node's. */
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

describe('panel webview', () => {
  const payload = (overrides: Record<string, unknown> = {}) => ({
    type: 'render',
    note: { id: 'n1', title: 'Cache warmer race', file: 'src/cache.ts', line: 13 },
    html: '<h1>Cache warmer race</h1>\n<p>Some <strong>bold</strong> text.</p>',
    empty: false,
    meta: { file: 'src/cache.ts', line: 14, character: 5, tags: ['bug'] },
    ...overrides
  });

  const labels = (window: any) =>
    [...window.document.querySelectorAll('button.action')].map((b: any) =>
      b.getAttribute('aria-label')
    );

  let harness: Harness;
  afterEach(() => harness?.destroy());

  it('announces itself so the extension can send the note', () => {
    harness = load('panel.js', '<div id="root"></div>');
    assert.deepStrictEqual(plain(harness.posted), [{ type: 'ready' }]);
  });

  it('renders the note markdown', () => {
    harness = load('panel.js', '<div id="root"></div>');
    harness.send(payload());
    const root = harness.window.document.getElementById('root');
    assert.match(root.innerHTML, /<strong>bold<\/strong>/, 'markdown html is rendered');
    assert.strictEqual(root.querySelector('.chip').textContent, '#bug');
    assert.strictEqual(
      root.querySelector('.location').textContent,
      'src/cache.ts:14:5',
      'the anchor shows line and character'
    );
  });

  it('shows the note title once, from the content itself', () => {
    harness = load('panel.js', '<div id="root"></div>');
    harness.send(payload());
    const root = harness.window.document.getElementById('root');
    const headings = [...root.querySelectorAll('h1')].map((h: any) => h.textContent);
    assert.deepStrictEqual(
      headings,
      ['Cache warmer race'],
      'only the markdown heading, no separate title of our own'
    );
  });

  it('does not repeat the reference lists that the tree and graph already show', () => {
    harness = load('panel.js', '<div id="root"></div>');
    harness.send(payload({ html: '<p>see <a href="laxative:other1">Other</a></p>' }));
    const text = harness.window.document.getElementById('root').textContent;
    assert.ok(!/Referenced by/i.test(text), 'no backlinks section');
    assert.ok(!/^References$/im.test(text), 'no outgoing references section');
  });

  it('gives the actions a real toolbar with icons and accessible names', () => {
    harness = load('panel.js', '<div id="root"></div>');
    harness.send(payload());
    const window = harness.window;
    assert.deepStrictEqual(labels(window), ['Edit', 'Go to code', 'Copy reference', 'Delete']);
    for (const button of window.document.querySelectorAll('button.action')) {
      assert.ok(button.querySelector('svg'), `${button.getAttribute('aria-label')} has an icon`);
      assert.strictEqual(button.getAttribute('title'), button.getAttribute('aria-label'));
    }
    assert.ok(
      window.document.querySelector('button.action.danger[aria-label="Delete"]'),
      'delete is marked as the destructive action'
    );
  });

  it('always offers Edit, including on a note with no content yet', () => {
    harness = load('panel.js', '<div id="root"></div>');
    for (const state of [payload(), payload({ empty: true, html: '' })]) {
      harness.send(state);
      assert.ok(labels(harness.window).includes('Edit'), `Edit present (empty=${state.empty})`);
      assert.ok(labels(harness.window).includes('Delete'));
    }
  });

  it('asks the extension to open the editor when Edit is clicked', () => {
    harness = load('panel.js', '<div id="root"></div>');
    harness.send(payload());
    const edit = harness.window.document.querySelector(
      'button.action[aria-label="Edit"]'
    ) as any;
    edit.dispatchEvent(new harness.window.MouseEvent('click', { bubbles: true }));
    assert.deepStrictEqual(plain(harness.posted.at(-1)), { type: 'edit' });
  });

  it('re-renders when a newer version of the note arrives', () => {
    harness = load('panel.js', '<div id="root"></div>');
    harness.send(payload());
    harness.send(payload({ html: '<p>updated while typing</p>' }));
    assert.match(harness.window.document.getElementById('root').innerHTML, /updated while typing/);
  });

  it('turns a note reference into a click that opens that note', () => {
    harness = load('panel.js', '<div id="root"></div>');
    harness.send(payload({ html: '<p>see <a href="laxative:other1">Other</a></p>' }));
    const link = harness.window.document.querySelector('a[href^="laxative:"]') as any;
    link.dispatchEvent(new harness.window.MouseEvent('click', { bubbles: true }));
    assert.deepStrictEqual(plain(harness.posted.at(-1)), { type: 'open', id: 'other1' });
  });
});

describe('notes list webview', () => {
  const HTML = `
    <div id="boxes">
      <button id="toggle" type="button" aria-expanded="false"></button>
      <div id="fields">
        <div class="field"><input id="query" type="text"><button class="clear"></button></div>
        <div class="field" id="excludeField" hidden>
          <input id="exclude" type="text"><button class="clear"></button>
        </div>
      </div>
    </div>
    <div id="summary"></div>
    <div id="list" tabindex="0"></div>
    <div id="empty" hidden></div>`;

  let harness: Harness;
  afterEach(() => harness?.destroy());

  const row = (group: string, noteId: string, title: string, description?: string) => ({
    id: `note:${group}:${noteId}`,
    noteId,
    title,
    description,
    tooltip: `${title} tooltip`
  });
  const byFile = (over: Record<string, unknown> = {}) => ({
    type: 'list',
    summary: '3 notes in this workspace.',
    total: 3,
    hasFolder: true,
    groups: [
      {
        id: 'file:src/a.ts',
        kind: 'file',
        label: 'a.ts',
        description: 'src · 2',
        rows: [row('file:src/a.ts', 'n1', 'First'), row('file:src/a.ts', 'n2', 'Second')]
      },
      {
        id: 'file:src/b.ts',
        kind: 'file',
        label: 'b.ts',
        description: 'src · 1',
        rows: [row('file:src/b.ts', 'n3', 'Third')]
      }
    ],
    ...over
  });

  const doc = () => harness.window.document;
  const type = (id: string, value: string) => {
    const box = doc().getElementById(id);
    box.value = value;
    box.dispatchEvent(new harness.window.Event('input'));
  };
  const click = (el: any) =>
    el.dispatchEvent(new harness.window.MouseEvent('click', { bubbles: true }));
  const press = (key: string, on = 'list') =>
    doc()
      .getElementById(on)
      .dispatchEvent(new harness.window.KeyboardEvent('keydown', { key, bubbles: true }));
  const sent = (kind: string) => harness.posted.filter((m: any) => m.type === kind);
  const noteRows = () => [...doc().querySelectorAll('.row.note')] as any[];
  const selected = () => doc().querySelector('.row.selected')?.dataset.row;
  const open = (payload = byFile()) => {
    harness = load('notes.js', HTML, (window) => {
      // jsdom has no layout, so nothing to scroll.
      window.HTMLElement.prototype.scrollIntoView = () => undefined;
    });
    harness.send(payload);
  };

  it('draws the groups and their notes, and says what it is showing', () => {
    open();
    assert.deepStrictEqual(plain(sent('ready')), [{ type: 'ready' }], 'it announces itself');
    assert.deepStrictEqual(
      [...doc().querySelectorAll('.row')].map((el: any) => el.querySelector('.label').textContent),
      ['a.ts', 'First', 'Second', 'b.ts', 'Third']
    );
    assert.strictEqual(doc().getElementById('summary').textContent, '3 notes in this workspace.');
    assert.strictEqual(noteRows()[0].title, 'First tooltip', 'the hover says where it points');
  });

  it('shows which note file a row is in, when it is told one', () => {
    const groups = plain(byFile().groups);
    groups[0].rows[0].store = 'review';
    open(byFile({ groups }));
    const [first, second] = noteRows();
    assert.strictEqual(first.querySelector('.store')?.textContent, 'review');
    assert.strictEqual(second.querySelector('.store'), null, 'and nothing when it is not');
    // Last on the row, so the buttons that appear on hover open up beside the
    // badge instead of pushing it along.
    assert.ok(first.lastElementChild.classList.contains('store'), 'the badge ends the row');
    assert.ok(
      first.querySelector('.actions').nextElementSibling.classList.contains('store'),
      'with the buttons immediately before it'
    );
  });

  it('gives every row one thing that stretches, so the right of it stays put', () => {
    // Anything else and the slack is shared out between them, which left the
    // buttons stranded in the middle of the row.
    const groups = plain(byFile().groups);
    groups[0].rows[0].store = 'review';
    groups[0].rows[0].description = 'src/a.ts:2';
    open(byFile({ groups }));
    for (const row of noteRows()) {
      const stretchy = [...row.children].filter((el: any) =>
        el.classList.contains('description')
      );
      assert.strictEqual(
        stretchy.length,
        1,
        `one stretching element on ${row.textContent}, described or not`
      );
      assert.ok(
        row.querySelector('.description').nextElementSibling.classList.contains('actions'),
        'and everything pinned right comes after it'
      );
    }
  });

  it('opens a note when its row is clicked', () => {
    open();
    click(noteRows()[1].querySelector('.label'));
    assert.deepStrictEqual(plain(sent('activate')), [{ type: 'activate', noteId: 'n2' }]);
    assert.strictEqual(selected(), 'note:file:src/a.ts:n2', 'and the row is selected');
  });

  it('runs a row button without also opening the note', () => {
    open();
    click(noteRows()[0].querySelector('.action[data-command="laxative.editNote"]'));
    assert.deepStrictEqual(plain(sent('command')), [
      { type: 'command', command: 'laxative.editNote', noteId: 'n1' }
    ]);
    assert.deepStrictEqual(sent('activate'), []);
  });

  it('hands right-clicks to VS Code with the note they are about', () => {
    open();
    const context = JSON.parse(noteRows()[2].dataset.vscodeContext);
    assert.strictEqual(context.webviewSection, 'note');
    assert.strictEqual(context.noteId, 'n3');
    assert.strictEqual(context.preventDefaultContextMenuItems, true, 'no Cut/Copy/Paste');
  });

  it('folds a group, and keeps it folded when the list is redrawn', () => {
    open();
    const head = doc().querySelector('.row.head');
    click(head);
    assert.ok(head.parentElement.classList.contains('folded'));
    assert.strictEqual(head.getAttribute('aria-expanded'), 'false');
    assert.deepStrictEqual(sent('activate'), [], 'a group is not a note');

    harness.send(byFile());
    assert.ok(doc().querySelector('.row.head').parentElement.classList.contains('folded'));
    assert.deepStrictEqual(plain(harness.state.current.collapsed), ['file:src/a.ts'], 'and across reloads');

    harness.send({ type: 'collapseAll' });
    assert.strictEqual(doc().querySelectorAll('.group.folded').length, 2);
  });

  it('moves with the arrow keys, skipping what is folded away', () => {
    open();
    press('ArrowDown');
    assert.strictEqual(selected(), 'file:src/a.ts');
    press('ArrowLeft');
    press('ArrowDown');
    assert.strictEqual(selected(), 'file:src/b.ts', 'the folded notes are stepped over');
    press('ArrowDown');
    press('Enter');
    assert.deepStrictEqual(plain(sent('activate')), [{ type: 'activate', noteId: 'n3' }]);
    press('ArrowLeft');
    assert.strictEqual(selected(), 'file:src/b.ts', 'left from a note goes to its group');
  });

  it('reveals a note, unfolding its group to do it', () => {
    open();
    click(doc().querySelector('.row.head'));
    harness.send({ type: 'reveal', noteId: 'n2' });
    assert.strictEqual(selected(), 'note:file:src/a.ts:n2');
    assert.ok(!doc().querySelector('.group').classList.contains('folded'));
  });

  it('keeps the selection when the list is redrawn', () => {
    open();
    click(noteRows()[2]);
    harness.send(byFile());
    assert.strictEqual(selected(), 'note:file:src/b.ts:n3');
  });

  it('asks the extension to search as you type, with the exclude box behind a toggle', () => {
    open();
    type('query', 'cache');
    assert.deepStrictEqual(plain(sent('search').at(-1)), {
      type: 'search',
      query: 'cache',
      exclude: ''
    });

    const field = doc().getElementById('excludeField');
    assert.strictEqual(field.hidden, true, 'hidden until asked for');
    click(doc().getElementById('toggle'));
    assert.strictEqual(field.hidden, false);
    type('exclude', 'test');
    assert.deepStrictEqual(plain(sent('search').at(-1)), {
      type: 'search',
      query: 'cache',
      exclude: 'test'
    });
  });

  it('shows a search the extension set, without sending it straight back', () => {
    open();
    harness.send({ type: 'search', query: 'cache', exclude: 'test' });
    assert.strictEqual(doc().getElementById('query').value, 'cache');
    assert.strictEqual(doc().getElementById('exclude').value, 'test');
    assert.strictEqual(doc().getElementById('excludeField').hidden, false, 'the exclude is shown');
    assert.deepStrictEqual(sent('search'), [], 'no echo');

    harness.send({ type: 'search', query: '', exclude: '' });
    assert.strictEqual(doc().getElementById('query').value, '', 'and clearing empties it');
  });

  it('goes from the search box into the results with the down arrow', () => {
    open();
    press('ArrowDown', 'query');
    assert.strictEqual(selected(), 'file:src/a.ts');
  });

  it('offers to add a note when there are none, instead of an empty list', () => {
    open(byFile({ groups: [], total: 0, summary: '' }));
    assert.strictEqual(doc().getElementById('list').hidden, true);
    assert.strictEqual(doc().getElementById('boxes').hidden, true, 'nothing to search');
    const buttons = [...doc().querySelectorAll('#empty .welcome')] as any[];
    assert.deepStrictEqual(
      buttons.map((b) => b.textContent),
      ['Add note at cursor', 'Add note', 'Import notes']
    );
    click(buttons[0]);
    assert.deepStrictEqual(plain(sent('command')), [{ type: 'command', command: 'laxative.addNote' }]);
    click(buttons[1]);
    assert.deepStrictEqual(plain(sent('command')).at(-1), {
      type: 'command',
      command: 'laxative.addLooseNote'
    });

    harness.send(byFile({ groups: [], total: 0, summary: '', hasFolder: false }));
    assert.match(doc().getElementById('empty').textContent, /Open a folder/);
    assert.strictEqual(doc().querySelectorAll('#empty .welcome').length, 0);
  });

  it('shows a file with its icon from the icon theme, and a plain page without one', () => {
    const groups = plain(byFile().groups);
    groups[0].icon = { kind: 'font', glyph: '\uE0A5', font: 'seti', color: '#519aba', size: '150%' };
    groups[1].icon = { kind: 'image', src: 'https://theme/ts.svg' };
    open(byFile({ groups }));
    const [font, image] = [...doc().querySelectorAll('.row.head .icon')] as any[];
    assert.strictEqual(font.textContent, '\uE0A5');
    assert.match(font.style.fontFamily, /laxative-icons-seti/);
    assert.strictEqual(font.style.fontSize, '150%');
    assert.ok(font.style.color, 'in the colour the theme gives it');
    assert.strictEqual(image.querySelector('img').getAttribute('src'), 'https://theme/ts.svg');

    harness.send(byFile());
    assert.ok(doc().querySelector('.row.head .icon svg'), 'no theme: the drawn page icon');
  });

  it('does nothing at all while the list scrolls', () => {
    open();
    const before = harness.posted.length;
    const html = doc().getElementById('list').innerHTML;
    for (let i = 0; i < 50; i++) {
      doc().getElementById('list').dispatchEvent(new harness.window.Event('scroll'));
    }
    assert.strictEqual(harness.posted.length, before, 'nothing is asked of the extension');
    assert.strictEqual(doc().getElementById('list').innerHTML, html, 'and nothing is redrawn');
  });
});

describe('graph webview', () => {
  const HTML = `
    <div id="hud">
      <input id="filter" type="text">
      <input id="exclude" type="text">
      <span id="stats"></span>
    </div>
    <canvas id="canvas"></canvas>
    <div id="tip" hidden></div>
    <div id="options" hidden>
      <div id="groupHead" hidden></div>
      <label><input id="groupByMark" type="checkbox" checked></label>
      <label><input id="groupByPath" type="checkbox"></label>
      <button id="expandAll" type="button">Expand all</button>
      <button id="collapseAll" type="button">Collapse all</button>
      <label><input id="showFiles" type="checkbox" checked></label>
      <label><input id="showTags" type="checkbox" checked></label>
      <label><input id="linkPull" type="checkbox" checked></label>
      <label><input id="showTip" type="checkbox" checked></label>
      <label><input id="openNote" type="checkbox" checked></label>
      <label><input id="openReveals" type="checkbox"></label>
      <button id="tidy" type="button">Tidy</button>
    </div>
    <div id="nodeMenu" hidden></div>`;

  /** Records what was drawn, and lets the test control the element's size. */
  function prepareCanvas(
    size: { width: number; height: number },
    options: { recordArcs?: boolean; fixedLayout?: boolean } = {}
  ) {
    return (window: any) => {
      if (options.fixedLayout) {
        // Node seeding jitters by Math.random; pinning it makes the starting
        // position known, so the test can aim at a node.
        window.Math.random = () => 0.5;
      }
      const calls: Record<string, number> = {};
      const arcs: unknown[][] = [];
      const context: Record<string, unknown> = { calls, arcs, lastFrameArcs: 0 };
      const record = (name: string) => (...args: unknown[]) => {
        calls[name] = (calls[name] ?? 0) + 1;
        // Every frame starts by clearing, so this counts what the most recent
        // frame drew -- however long ago that frame was.
        if (name === 'clearRect') {
          context.lastFrameArcs = 0;
        }
        if (name === 'arc') {
          context.lastFrameArcs = (context.lastFrameArcs as number) + 1;
          if (options.recordArcs) {
            arcs.push(args);
          }
        }
      };
      for (const name of [
        'clearRect', 'save', 'restore', 'translate', 'scale', 'beginPath', 'arc', 'fill',
        'stroke', 'moveTo', 'lineTo', 'closePath', 'setLineDash', 'fillText', 'setTransform',
        'fillRect', 'strokeRect'
      ]) {
        context[name] = record(name);
      }
      context.measureText = () => ({ width: 10 });
      window.HTMLCanvasElement.prototype.getContext = () => context;
      for (const [property, key] of [
        ['clientWidth', 'width'],
        ['clientHeight', 'height']
      ] as const) {
        Object.defineProperty(window.HTMLCanvasElement.prototype, property, {
          configurable: true,
          get: () => size[key]
        });
      }
      window.__context = context;
    };
  }

  const graph = {
    type: 'graph',
    nodes: [
      { id: 'a', title: 'First', file: 'src/a.ts', line: 1, tags: ['perf'], excerpt: 'one' },
      { id: 'b', title: 'Second', file: 'src/b.ts', line: 2, tags: ['perf'], excerpt: 'two' }
    ],
    edges: [{ from: 'a', to: 'b' }],
    broken: []
  };

  let harness: Harness;
  afterEach(() => harness?.destroy());

  it('draws the notes it is given', async () => {
    const size = { width: 800, height: 600 };
    harness = load('graph.js', HTML, prepareCanvas(size));
    harness.send(graph);
    await delay(150);
    assert.ok(harness.window.__context.calls.arc > 0, 'nodes are drawn');
    assert.strictEqual(
      harness.window.document.getElementById('stats').textContent,
      '2 notes · 1 links · right-click for options'
    );
  });

  it('sizes nodes by how connected they are', async () => {
    const size = { width: 800, height: 600 };
    harness = load('graph.js', HTML, prepareCanvas(size, { recordArcs: true }));
    harness.send({
      type: 'graph',
      nodes: ['hub', 'a', 'b', 'c', 'lonely'].map((id) => ({
        id,
        title: id,
        file: 'src/a.ts',
        line: 1,
        tags: [],
        excerpt: id
      })),
      edges: [
        { from: 'a', to: 'hub' },
        { from: 'b', to: 'hub' },
        { from: 'c', to: 'hub' }
      ],
      broken: []
    });
    await delay(150);
    const radii = harness.window.__context.arcs.slice(-5).map((a: any) => a[2]);
    const biggest = Math.max(...radii);
    const smallest = Math.min(...radii);
    assert.ok(biggest > smallest + 2, `hub is visibly bigger (${smallest} -> ${biggest})`);
    assert.ok(biggest < smallest * 3, 'but not so big that it swamps the others');
  });

  it('hides filtered-out notes instead of greying them', async () => {
    harness = load('graph.js', HTML, prepareCanvas({ width: 800, height: 600 }));
    harness.send(graph);
    await delay(150);
    const drawn = () => harness.window.__context.lastFrameArcs as number;
    assert.strictEqual(drawn(), 2, 'both notes are drawn');

    const filter = harness.window.document.getElementById('filter');
    filter.value = 'First';
    filter.dispatchEvent(new harness.window.Event('input', { bubbles: true }));
    await delay(100);
    assert.strictEqual(drawn(), 1, 'only the match is drawn: the other is gone, not dimmed');
  });

  it('stops drawing once there is nothing left to animate', async () => {
    // The render loop used to run at full frame rate for as long as the view
    // existed -- redrawing everything, recomputing styles and rebuilding the
    // link lists sixty times a second, in a view that is kept alive while
    // hidden. That is a permanent tax on the whole window, and it is what made
    // scrolling an unrelated list stutter.
    harness = load('graph.js', HTML, prepareCanvas({ width: 800, height: 600 }));
    harness.send(graph);
    await delay(400); // more than long enough to lay out and settle

    const calls = harness.window.__context.calls;
    const before = calls.clearRect ?? 0;
    await delay(500);
    const idleFrames = (calls.clearRect ?? 0) - before;
    assert.ok(idleFrames <= 1, `an idle graph draws nothing (it drew ${idleFrames} frames in 500ms)`);

    // ...and wakes up the moment there is something to show.
    const filter = harness.window.document.getElementById('filter');
    filter.value = 'First';
    filter.dispatchEvent(new harness.window.Event('input', { bubbles: true }));
    await delay(100);
    assert.ok((calls.clearRect ?? 0) - before - idleFrames >= 1, 'a change is drawn straight away');
  });

  it('hides notes matching the exclude box, whatever the filter says', async () => {
    harness = load('graph.js', HTML, prepareCanvas({ width: 800, height: 600 }));
    harness.send(graph); // "First" in src/a.ts #perf, "Second" in src/b.ts #perf
    await delay(150);

    const drawn = () => harness.window.__context.lastFrameArcs as number;
    const type = async (id: string, value: string) => {
      const box = harness.window.document.getElementById(id);
      box.value = value;
      box.dispatchEvent(new harness.window.Event('input', { bubbles: true }));
      await delay(100);
    };

    assert.strictEqual(drawn(), 2, 'both notes to begin with');

    await type('exclude', 'src/b.ts');
    assert.strictEqual(drawn(), 1, 'excluding by path hides that note');

    await type('filter', 'perf');
    assert.strictEqual(drawn(), 1, 'an exclude still wins over a matching filter');

    await type('exclude', '');
    assert.strictEqual(drawn(), 2, 'clearing it brings the note back');

    await delay(300); // persisting is debounced
    assert.strictEqual(harness.state.current.excluded, '', 'the exclude is remembered');
  });

  it('opens a note on double click only, so dragging one never opens it', async () => {
    const size = { width: 800, height: 600 };
    harness = load(
      'graph.js',
      HTML,
      prepareCanvas(size, { fixedLayout: true, recordArcs: true })
    );
    harness.send({
      type: 'graph',
      nodes: [{ id: 'solo', title: 'Solo', file: 'src/a.ts', line: 1, tags: [], excerpt: '' }],
      edges: [],
      broken: []
    });
    await delay(60);

    const canvas = harness.window.document.getElementById('canvas');
    const at = (x: number, y: number) => ({ clientX: x, clientY: y, bubbles: true });
    const mouse = (target: any, type: string, x: number, y: number) =>
      target.dispatchEvent(new harness.window.MouseEvent(type, at(x, y)));
    const opens = () => harness.posted.filter((m: any) => m.type === 'open');

    // Aim at wherever the node was last painted, rather than assuming the
    // layout leaves it in any particular place.
    const [nodeX, nodeY] = harness.window.__context.arcs.at(-1);

    // Grab it and drag it somewhere known: exactly the gesture that used to
    // open the note.
    mouse(canvas, 'mousedown', nodeX, nodeY);
    mouse(harness.window, 'mousemove', 250, 200);
    mouse(harness.window, 'mouseup', 250, 200);
    assert.strictEqual(opens().length, 0, 'dragging a node opens nothing');

    mouse(canvas, 'click', 250, 200);
    assert.strictEqual(opens().length, 0, 'nor does a plain click on it');

    mouse(canvas, 'dblclick', 250, 200);
    assert.deepStrictEqual(plain(opens()), [
      { type: 'open', id: 'solo', open: true, reveal: false }
    ]);
  });

  it('opens its options where you right-click the background, not from a toolbar', () => {
    harness = load('graph.js', HTML, prepareCanvas({ width: 800, height: 600 }));
    const doc = harness.window.document;
    const canvas = doc.getElementById('canvas');
    const menu = doc.getElementById('options');
    const press = (type: string, over: Record<string, unknown> = {}) =>
      canvas.dispatchEvent(
        new harness.window.MouseEvent(type, { bubbles: true, clientX: 300, clientY: 220, ...over })
      );
    const click = (target: any, type = 'click') =>
      target.dispatchEvent(new harness.window.MouseEvent(type, { bubbles: true }));

    assert.strictEqual(menu.hidden, true, 'closed to begin with');
    press('mousedown', { button: 2 });
    harness.window.dispatchEvent(
      new harness.window.MouseEvent('mouseup', { button: 2, clientX: 300, clientY: 220 })
    );
    assert.strictEqual(menu.hidden, false, 'a right-click that went nowhere opens it');

    const toggle = doc.getElementById('showTags');
    click(toggle, 'mousedown');
    toggle.click();
    assert.strictEqual(menu.hidden, false, 'ticking an option leaves it open');
    assert.strictEqual(toggle.checked, false, 'and the option really toggled');

    click(canvas, 'mousedown');
    assert.strictEqual(menu.hidden, true, 'a click anywhere else closes it');

    // A right-*drag* is the selection box, so it must not leave a menu behind.
    press('mousedown', { button: 2 });
    harness.window.dispatchEvent(
      new harness.window.MouseEvent('mouseup', { button: 2, clientX: 460, clientY: 380 })
    );
    assert.strictEqual(menu.hidden, true, 'dragging one out is still a selection box');

    press('mousedown', { button: 2 });
    harness.window.dispatchEvent(
      new harness.window.MouseEvent('mouseup', { button: 2, clientX: 300, clientY: 220 })
    );
    harness.window.document.dispatchEvent(
      new harness.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    assert.strictEqual(menu.hidden, true, 'and Escape closes it');
  });

  it('offers to take a note out of its group', async () => {
    harness = load(
      'graph.js',
      HTML,
      prepareCanvas({ width: 800, height: 600 }, { fixedLayout: true, recordArcs: true })
    );
    harness.send({
      type: 'graph',
      nodes: [{ id: 'solo', title: 'Solo', file: 'src/a.ts', line: 1, tags: [], excerpt: '', group: 'api' }],
      edges: [],
      broken: []
    });
    await delay(60);
    const canvas = harness.window.document.getElementById('canvas');
    const menu = harness.window.document.getElementById('nodeMenu');
    const [x, y] = harness.window.__context.arcs.at(-1);
    canvas.dispatchEvent(new harness.window.MouseEvent('mousedown', { button: 2, clientX: x, clientY: y, bubbles: true }));
    harness.window.dispatchEvent(new harness.window.MouseEvent('mouseup', { button: 2, clientX: x, clientY: y }));
    const remove = [...menu.querySelectorAll('button')].find((b: any) => b.textContent === 'Remove from group');
    assert.ok(remove, 'a note in a group can be taken out of it');
    remove.dispatchEvent(new harness.window.MouseEvent('click', { bubbles: true }));
    assert.deepStrictEqual(plain(harness.posted.at(-1)), { type: 'group', ids: ['solo'], group: '' });
  });

  it('gives a note its own menu on right-click, about that note', async () => {
    // Stands in for VS Code's own listener, which is on the window before the
    // page's script runs, and shows Cut/Copy/Paste unless already cancelled.
    const nativeMenus: string[] = [];
    const canvasReady = prepareCanvas({ width: 800, height: 600 }, { fixedLayout: true, recordArcs: true });
    harness = load('graph.js', HTML, (window: any) => {
      window.addEventListener('contextmenu', (e: any) => {
        if (!e.defaultPrevented) nativeMenus.push(e.target.id || e.target.tagName);
      });
      canvasReady(window);
    });
    harness.send({
      type: 'graph',
      nodes: [{ id: 'solo', title: 'Solo', file: 'src/a.ts', line: 1, tags: [], excerpt: '' }],
      edges: [],
      broken: []
    });
    await delay(60);
    const doc = harness.window.document;
    const canvas = doc.getElementById('canvas');
    const menu = doc.getElementById('nodeMenu');
    const options = doc.getElementById('options');
    const [x, y] = harness.window.__context.arcs.at(-1);
    const rightClick = (atX: number, atY: number) => {
      canvas.dispatchEvent(
        new harness.window.MouseEvent('mousedown', {
          button: 2,
          clientX: atX,
          clientY: atY,
          bubbles: true
        })
      );
      harness.window.dispatchEvent(
        new harness.window.MouseEvent('mouseup', { button: 2, clientX: atX, clientY: atY })
      );
    };
    const labels = () =>
      [...menu.querySelectorAll('button')].map((button: any) => button.textContent);

    rightClick(x, y);
    assert.strictEqual(menu.hidden, false, 'right-clicking a note opens its own menu');
    assert.strictEqual(options.hidden, true, 'and not the graph options');
    assert.strictEqual(menu.querySelector('.head').textContent, 'Solo', 'named after the note');
    assert.deepStrictEqual(labels(), [
      'Open note',
      'Go to code',
      'Edit note',
      'Copy reference',
      'Move to group…',
      'Delete note'
    ]);
    assert.strictEqual(menu.querySelector('.mark'), null, 'no tick column, so nothing is indented');
    // The right-click lands on the menu, the canvas or anywhere else: VS Code's
    // Cut/Copy/Paste never opens on top. The filter box keeps it.
    const doc0 = harness.window.document;
    for (const target of [menu.querySelector('button'), canvas, doc0.body, doc0.getElementById('options')]) {
      target.dispatchEvent(new harness.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    }
    assert.deepStrictEqual(nativeMenus, [], 'no Cut/Copy/Paste menu anywhere on the graph');
    doc0.getElementById('filter').dispatchEvent(new harness.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    assert.deepStrictEqual(nativeMenus, ['filter'], 'but the filter box keeps it, for pasting');

    [...menu.querySelectorAll('button')]
      .find((button: any) => button.textContent === 'Go to code')
      .dispatchEvent(new harness.window.MouseEvent('click', { bubbles: true }));
    assert.deepStrictEqual(plain(harness.posted.at(-1)), {
      type: 'note',
      command: 'laxative.revealNote',
      id: 'solo'
    });
    assert.strictEqual(menu.hidden, true, 'choosing something closes it');

    // The background still answers with the graph's own options.
    rightClick(700, 520);
    assert.strictEqual(options.hidden, false, 'empty canvas opens the graph options');
    assert.strictEqual(menu.hidden, true, 'and closes the note menu');

    // A note with nowhere to go does not offer to go there.
    harness.send({
      type: 'graph',
      nodes: [{ id: 'loose', title: 'Loose', tags: [], excerpt: '' }],
      edges: [],
      broken: []
    });
    await delay(60);
    const [lx, ly] = harness.window.__context.arcs.at(-1);
    rightClick(lx, ly);
    assert.strictEqual(menu.hidden, false, 'a note with no location still has a menu');
    assert.ok(!labels().includes('Go to code'), 'but nowhere to go');
  });

  it('does not hover the graph through an open menu', async () => {
    harness = load(
      'graph.js',
      HTML,
      prepareCanvas({ width: 800, height: 600 }, { fixedLayout: true, recordArcs: true })
    );
    harness.send({
      type: 'graph',
      nodes: [{ id: 'solo', title: 'Solo', file: 'src/a.ts', line: 1, tags: [], excerpt: 'body' }],
      edges: [],
      broken: []
    });
    await delay(60);
    const doc = harness.window.document;
    const canvas = doc.getElementById('canvas');
    const menu = doc.getElementById('nodeMenu');
    const tip = doc.getElementById('tip');
    const [x, y] = harness.window.__context.arcs.at(-1);
    const move = (atX: number, atY: number) =>
      harness.window.dispatchEvent(
        new harness.window.MouseEvent('mousemove', { clientX: atX, clientY: atY, bubbles: true })
      );

    move(x, y);
    assert.strictEqual(tip.hidden, false, 'the note is hovered when nothing is in the way');

    canvas.dispatchEvent(
      new harness.window.MouseEvent('mousedown', { button: 2, clientX: x, clientY: y, bubbles: true })
    );
    harness.window.dispatchEvent(
      new harness.window.MouseEvent('mouseup', { button: 2, clientX: x, clientY: y })
    );
    assert.strictEqual(menu.hidden, false, 'its menu is open');
    assert.strictEqual(tip.hidden, true, 'which puts the hover card away');

    // Moving across the menu is not moving across the graph behind it.
    move(x + 1, y + 1);
    assert.strictEqual(tip.hidden, true, 'and the graph is not hovered through it');
    move(700, 40);
    assert.strictEqual(tip.hidden, true, 'wherever the pointer goes while it is open');

    harness.window.document.dispatchEvent(
      new harness.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    move(x, y);
    assert.strictEqual(tip.hidden, false, 'closing it gives the graph the pointer back');
  });

  it('lays the notes out again from the menu, where Tidy now lives', async () => {
    harness = load(
      'graph.js',
      HTML,
      prepareCanvas({ width: 800, height: 600 }, { recordArcs: true })
    );
    harness.send(graph);
    await delay(80);
    const doc = harness.window.document;
    const before = harness.window.__context.arcs.length;
    doc.getElementById('tidy').dispatchEvent(new harness.window.MouseEvent('click', { bubbles: true }));
    await delay(80);
    assert.ok(
      harness.window.__context.arcs.length > before,
      'the layout is running again after Tidy'
    );
  });

  it('goes to the code as well when opening a note, if asked to', async () => {
    harness = load(
      'graph.js',
      HTML,
      prepareCanvas({ width: 800, height: 600 }, { fixedLayout: true, recordArcs: true })
    );
    harness.send({
      type: 'graph',
      nodes: [{ id: 'solo', title: 'Solo', file: 'src/a.ts', line: 1, tags: [], excerpt: '' }],
      edges: [],
      broken: []
    });
    await delay(60);
    const canvas = harness.window.document.getElementById('canvas');
    const [x, y] = harness.window.__context.arcs.at(-1);
    const doubleClick = (altKey = false) =>
      canvas.dispatchEvent(
        new harness.window.MouseEvent('dblclick', { clientX: x, clientY: y, altKey, bubbles: true })
      );
    const last = () => plain(harness.posted.at(-1));

    const tick = (id: string, on: boolean) => {
      const option = harness.window.document.getElementById(id);
      option.checked = on;
      option.dispatchEvent(new harness.window.Event('change'));
    };

    doubleClick();
    assert.deepStrictEqual(
      last(),
      { type: 'open', id: 'solo', open: true, reveal: false },
      'the note opens, the editor stays where it is'
    );

    tick('openReveals', true);
    doubleClick();
    assert.deepStrictEqual(last(), { type: 'open', id: 'solo', open: true, reveal: true }, 'both');

    // Only the code: browsing the graph without a panel opening over it.
    tick('openNote', false);
    doubleClick();
    assert.deepStrictEqual(last(), { type: 'open', id: 'solo', open: false, reveal: true });

    doubleClick(true);
    assert.deepStrictEqual(last(), { type: 'reveal', id: 'solo' }, 'Alt still goes to the code alone');

    await delay(300); // persisting is debounced
    assert.strictEqual(harness.state.current.revealOnOpen, true, 'the choices are remembered');
    assert.strictEqual(harness.state.current.openOnDouble, false);
  });

  it('still draws when the webview gets its size only after the script ran', async () => {
    // This is the "graph is empty" bug: a canvas laid out at 0x0 on load kept a
    // 0x0 drawing buffer forever, so every frame painted nothing.
    const size = { width: 0, height: 0 };
    harness = load('graph.js', HTML, prepareCanvas(size));
    harness.send(graph);
    await delay(80);

    size.width = 900;
    size.height = 700;
    await delay(200);

    const ratio = harness.window.devicePixelRatio || 1;
    assert.strictEqual(harness.window.document.getElementById('canvas').width, 900 * ratio);
    assert.ok(harness.window.__context.calls.arc > 0, 'nodes are drawn once there is room');
  });

  it('opens on a finished layout instead of animating into one', async () => {
    // The layout used to crawl into place for several seconds after every
    // reopen, which made the graph unusable while it moved. The whole anneal
    // now happens before the first paint, so the very first frame is final.
    harness = load('graph.js', HTML, prepareCanvas({ width: 800, height: 600 }, { recordArcs: true }));
    harness.send(graph);

    const arcs = () => harness.window.__context.arcs;
    const positions = (from: any[]) => from.map((a: any) => [a[0], a[1]]);
    await delay(400);
    const first = positions(arcs().slice(0, graph.nodes.length));
    const last = positions(arcs().slice(-graph.nodes.length));

    assert.strictEqual(first.length, graph.nodes.length, 'both notes are drawn');
    const moved = Math.max(
      ...first.map((p: number[], i: number) => Math.hypot(p[0] - last[i][0], p[1] - last[i][1]))
    );
    assert.ok(moved < 1, `first frame is the finished layout (it moved ${moved.toFixed(2)}px after)`);
  });

  it('comes to a stop soon after a node is dropped, near where it was dropped', async () => {
    // Dropping a node used to leave it creeping towards the middle for
    // seconds, because the centre pull never stops and the old stop condition
    // only watched for slow velocities — which a constant force keeps alive.
    harness = load(
      'graph.js',
      HTML,
      prepareCanvas({ width: 800, height: 600 }, { fixedLayout: true, recordArcs: true })
    );
    harness.send({
      type: 'graph',
      nodes: [{ id: 'solo', title: 'Solo', file: 'src/a.ts', line: 1, tags: [], excerpt: '' }],
      edges: [],
      broken: []
    });
    await delay(120);

    const canvas = harness.window.document.getElementById('canvas');
    const at = (x: number, y: number) => ({ clientX: x, clientY: y, bubbles: true });
    const mouse = (target: any, type: string, x: number, y: number) =>
      target.dispatchEvent(new harness.window.MouseEvent(type, at(x, y)));
    const painted = () => harness.window.__context.arcs.at(-1).slice(0, 2) as number[];

    const [nodeX, nodeY] = painted();
    mouse(canvas, 'mousedown', nodeX, nodeY);
    mouse(harness.window, 'mousemove', 700, 90);
    mouse(harness.window, 'mouseup', 700, 90);

    await delay(250);
    const settledAt = painted();
    await delay(400);
    const later = painted();

    const drift = Math.hypot(settledAt[0] - later[0], settledAt[1] - later[1]);
    assert.ok(drift < 1, `at rest 250ms after the drop (still moved ${drift.toFixed(2)}px)`);
    const fromDrop = Math.hypot(settledAt[0] - 700, settledAt[1] - 90);
    assert.ok(fromDrop < 60, `stays roughly where it was put (drifted ${fromDrop.toFixed(0)}px)`);
  });

  it('keeps the layout live while a node is held, so grabbing one wakes it up', async () => {
    // Holding a node is how you rouse a settled graph and let it rearrange
    // itself around where you are putting things, so the simulation runs for
    // as long as the button is down, whether or not the mouse is moving.
    harness = load(
      'graph.js',
      HTML,
      prepareCanvas({ width: 800, height: 600 }, { recordArcs: true })
    );
    harness.send(graph);
    await delay(150);

    const canvas = harness.window.document.getElementById('canvas');
    const mouse = (target: any, type: string, x: number, y: number) =>
      target.dispatchEvent(new harness.window.MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));
    const drawn = () => {
      const arcs = harness.window.__context.arcs.slice(-2);
      return { held: arcs[0].slice(0, 2) as number[], other: arcs[1].slice(0, 2) as number[] };
    };

    const before = drawn();
    // One movement, dragging the note well away from its neighbour, and then
    // the mouse is kept perfectly still with the button still down.
    mouse(canvas, 'mousedown', before.held[0], before.held[1]);
    mouse(harness.window, 'mousemove', 120, 110);
    await delay(500);

    const after = drawn();
    const followed = Math.hypot(after.other[0] - before.other[0], after.other[1] - before.other[1]);
    const gap = Math.hypot(after.other[0] - after.held[0], after.other[1] - after.held[1]);
    assert.ok(followed > 50, `the neighbour keeps moving while the node is held (${followed.toFixed(0)}px)`);
    assert.ok(gap < 220, `and settles near it rather than being left behind (${gap.toFixed(0)}px away)`);
  });

  it('can turn off the hover card that covers what you are looking at', async () => {
    harness = load(
      'graph.js',
      HTML,
      prepareCanvas({ width: 800, height: 600 }, { recordArcs: true })
    );
    harness.send(graph);
    await delay(150);

    const tip = harness.window.document.getElementById('tip');
    const toggle = harness.window.document.getElementById('showTip');
    const [x, y] = harness.window.__context.arcs.at(-1).slice(0, 2) as number[];
    const hover = (px: number, py: number) =>
      harness.window.dispatchEvent(
        new harness.window.MouseEvent('mousemove', { clientX: px, clientY: py, bubbles: true })
      );

    hover(x, y);
    assert.strictEqual(tip.hidden, false, 'the hover card shows by default');
    // arcs are painted in node order, so the last one is the second note.
    assert.ok(tip.textContent.includes('Second'), 'and describes the note under the pointer');

    toggle.checked = false;
    toggle.dispatchEvent(new harness.window.Event('change'));
    assert.strictEqual(tip.hidden, true, 'unticking it hides the card at once');

    hover(400, 300);
    hover(x, y);
    assert.strictEqual(tip.hidden, true, 'and hovering a node no longer brings it back');

    await delay(300); // persisting is debounced
    assert.strictEqual(harness.state.current.tooltips, false, 'the choice is remembered');
  });

  it('lets a cluster be parked off to one side, and tidied back', async () => {
    // Every node was pulled towards the middle of the canvas, so dragging one
    // note into a corner left its neighbours behind, halfway back to the
    // centre: you could not hold two groups apart.
    harness = load(
      'graph.js',
      HTML,
      prepareCanvas({ width: 800, height: 600 }, { recordArcs: true })
    );
    harness.send(graph);
    await delay(150);

    const canvas = harness.window.document.getElementById('canvas');
    const mouse = (target: any, type: string, x: number, y: number) =>
      target.dispatchEvent(new harness.window.MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));
    const drawn = () => {
      const arcs = harness.window.__context.arcs.slice(-2);
      return { first: arcs[0].slice(0, 2) as number[], second: arcs[1].slice(0, 2) as number[] };
    };

    // Drag the first note into the top-left corner and let go.
    const [grabX, grabY] = drawn().first;
    mouse(canvas, 'mousedown', grabX, grabY);
    // Spread over frames, the way a real drag is: the physics only runs on
    // animation frames, so moves dispatched back to back would be one step.
    for (const [x, y] of [[600, 380], [500, 300], [380, 230], [240, 150], [110, 90]]) {
      mouse(harness.window, 'mousemove', x, y);
      await delay(50);
    }
    mouse(harness.window, 'mouseup', 110, 90);
    await delay(500);

    const centre = [400, 300];
    const parked = drawn().first;
    assert.ok(
      Math.hypot(parked[0] - 110, parked[1] - 90) < 60,
      `the note stays in the corner it was put in (at ${parked.map(Math.round)})`
    );

    // Every later disturbance used to claw it back towards the middle a little
    // more, so an arrangement never survived being touched.
    const showFiles = harness.window.document.getElementById('showFiles');
    for (let i = 0; i < 6; i++) {
      showFiles.checked = !showFiles.checked;
      showFiles.dispatchEvent(new harness.window.Event('change'));
      await delay(120);
    }
    const after = drawn().first;
    const crept = Math.hypot(after[0] - parked[0], after[1] - parked[1]);
    assert.ok(
      crept < 40,
      `it stays parked through later re-settles (it crept ${crept.toFixed(0)}px back)`
    );

    // Tidy hands the layout back to the simulation.
    harness.window.document.getElementById('tidy').dispatchEvent(
      new harness.window.MouseEvent('click', { bubbles: true })
    );
    await delay(200);
    const tidied = drawn();
    const spread = [tidied.first, tidied.second].map((p) =>
      Math.hypot(p[0] - centre[0], p[1] - centre[1])
    );
    assert.ok(
      Math.max(...spread) < 250,
      `Tidy brings them back to the middle (furthest ${Math.max(...spread).toFixed(0)}px out)`
    );
  });

  it('does not scatter a little further every time it is disturbed', async () => {
    // Once hand-arranging switches the centre pull off, repulsion is the only
    // long-range force left, and 1/d^2 never quite reaches zero: without a
    // range limit the notes drifted further apart on every re-settle, so the
    // graph slowly blew itself apart as you worked with it.
    harness = load(
      'graph.js',
      HTML,
      prepareCanvas({ width: 800, height: 600 }, { recordArcs: true })
    );
    // No references, no shared file, no shared tag: nothing but repulsion.
    harness.send({
      type: 'graph',
      nodes: ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({
        id,
        title: id.toUpperCase(),
        file: `src/${id}.ts`,
        line: i,
        tags: [],
        excerpt: ''
      })),
      edges: [],
      broken: []
    });
    await delay(150);

    const spread = () => {
      const points = harness.window.__context.arcs.slice(-5).map((a: any) => [a[0], a[1]]);
      let widest = 0;
      for (let i = 0; i < points.length; i++) {
        for (let j = i + 1; j < points.length; j++) {
          widest = Math.max(widest, Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]));
        }
      }
      return widest;
    };

    // Arrange one by hand, which is what turns the centre pull off.
    const canvas = harness.window.document.getElementById('canvas');
    const grabbed = harness.window.__context.arcs.at(-1).slice(0, 2) as number[];
    const mouse = (target: any, type: string, x: number, y: number) =>
      target.dispatchEvent(new harness.window.MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));
    mouse(canvas, 'mousedown', grabbed[0], grabbed[1]);
    mouse(harness.window, 'mousemove', 420, 330);
    mouse(harness.window, 'mouseup', 420, 330);
    await delay(200);

    const before = spread();
    const showTags = harness.window.document.getElementById('showTags');
    for (let i = 0; i < 8; i++) {
      showTags.checked = !showTags.checked;
      showTags.dispatchEvent(new harness.window.Event('change'));
      await delay(110);
    }
    const after = spread();
    assert.ok(
      after < before * 1.15,
      `the layout holds its size through repeated re-settles (${before.toFixed(0)}px -> ${after.toFixed(0)}px)`
    );
  });

  it('rings the note that is open, so it stands out among the others', async () => {
    harness = load(
      'graph.js',
      HTML,
      prepareCanvas({ width: 800, height: 600 }, { recordArcs: true })
    );
    harness.send({ ...graph, focus: 'b' });
    await delay(120);

    // Each frame paints the notes in order, and a ring is one more arc straight
    // after the note it surrounds: so the last three here are a, b, ring(b).
    const lastArcs = (count: number) => (harness.window.__context.arcs as number[][]).slice(-count);
    const [, b, ring] = lastArcs(3);
    assert.deepStrictEqual([ring[0], ring[1]], [b[0], b[1]], 'a ring is centred on the focused note');
    assert.ok(ring[2] > b[2], 'and drawn wider than the note itself');

    harness.send({ type: 'focus', id: null });
    await delay(80);
    const [first, second] = lastArcs(2);
    assert.notDeepStrictEqual(
      [first[0], first[1]],
      [second[0], second[1]],
      'no ring once nothing is focused: the last two arcs are the two notes'
    );

    harness.send({ type: 'focus', id: 'a' });
    await delay(80);
    const report = plain(harness.posted.filter((m: any) => m.type === 'painted').at(-1));
    assert.strictEqual(report.focus, 'a', 'and the paint report says which note is ringed');
  });

  it('can stop links pulling notes together, so linked notes can be kept apart', async () => {
    harness = load(
      'graph.js',
      HTML,
      prepareCanvas({ width: 800, height: 600 }, { recordArcs: true })
    );
    harness.send(graph); // a references b, and they share #perf
    await delay(150);
    const doc = harness.window.document;
    const option = doc.getElementById('linkPull');
    option.checked = false;
    option.dispatchEvent(new harness.window.Event('change'));

    const canvas = doc.getElementById('canvas');
    const press = (target: any, type: string, x: number, y: number) =>
      target.dispatchEvent(new harness.window.MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));
    const pair = () => (harness.window.__context.arcs as number[][]).slice(-2).map((a) => [a[0], a[1]]);
    const gap = () => {
      const [a, b] = pair();
      return Math.hypot(a[0] - b[0], a[1] - b[1]);
    };

    // Pull the first note right away from the one it links to.
    const [a] = pair();
    press(canvas, 'mousedown', a[0], a[1]);
    for (const [x, y] of [[300, 250], [180, 160], [60, 60]]) {
      press(harness.window, 'mousemove', x, y);
      await delay(40);
    }
    press(harness.window, 'mouseup', 60, 60);
    await delay(250);
    const apart = gap();
    assert.ok(apart > 300, `the two linked notes were put far apart (${apart.toFixed(0)}px)`);

    // Disturb the layout repeatedly: with the springs on, each re-settle drew
    // the pair back together.
    const showFiles = doc.getElementById('showFiles');
    for (let i = 0; i < 6; i++) {
      showFiles.checked = !showFiles.checked;
      showFiles.dispatchEvent(new harness.window.Event('change'));
      await delay(120);
    }
    const later = gap();
    // A few pixels of give is expected: dragging the note out brushed the other
    // one with repulsion, and re-settling lets it ease back to where it was left.
    // A spring along the link would close the gap by far more than this.
    assert.ok(
      Math.abs(later - apart) < 15,
      `they stay that far apart (${apart.toFixed(0)}px -> ${later.toFixed(0)}px)`
    );
    await delay(300); // persisting is debounced
    assert.strictEqual(harness.state.current.linkTension, false, 'the choice is remembered');
  });

  describe('groups', () => {
    // a and b in @auth, c in @auth/login, d on its own; all three link to d.
    const grouped = {
      type: 'graph',
      nodes: [
        { id: 'a', title: 'A', file: 'src/a.ts', line: 1, tags: [], excerpt: '', group: 'auth' },
        { id: 'b', title: 'B', file: 'src/a.ts', line: 2, tags: [], excerpt: '', group: 'auth' },
        { id: 'c', title: 'C', file: 'src/b.ts', line: 1, tags: [], excerpt: '', group: 'auth/login' },
        { id: 'c2', title: 'C2', file: 'src/b.ts', line: 3, tags: [], excerpt: '', group: 'auth/login' },
        { id: 'd', title: 'D', file: 'src/c.ts', line: 1, tags: [], excerpt: '' }
      ],
      edges: [
        { from: 'a', to: 'd' },
        { from: 'b', to: 'd' },
        { from: 'c', to: 'd' }
      ],
      broken: []
    };
    const painted = () => harness.posted.filter((m: any) => m.type === 'painted').at(-1) as any;

    it('starts with groups closed, and opens and closes them', async () => {
      harness = load('graph.js', HTML, prepareCanvas({ width: 800, height: 600 }));
      harness.send(grouped);
      await delay(150);
      assert.strictEqual(painted().shown, 2, 'closed at first: the @auth bubble, and d');
      harness.send({ type: 'groups', action: 'expandAll' });
      await delay(100);
      assert.strictEqual(painted().shown, 5, 'every note on the canvas');
      assert.deepStrictEqual(plain(painted().open).sort(), ['auth', 'auth/login']);

      harness.send({ type: 'groups', action: 'collapseAll' });
      await delay(100);
      assert.strictEqual(painted().shown, 2, 'one bubble for @auth, and d');
      assert.deepStrictEqual(plain(painted().groups), [{ path: 'auth', total: 4 }]);
      assert.strictEqual(painted().edges, 1, "the three links to d are one link from the bubble");
      assert.match(harness.window.document.getElementById('stats').textContent, /1 closed group/);

      harness.send({ type: 'groups', action: 'expand', path: 'auth' });
      await delay(100);
      assert.strictEqual(painted().shown, 4, 'a, b, the closed @auth/login bubble, and d');
      assert.deepStrictEqual(plain(painted().groups), [{ path: 'auth/login', total: 2 }]);

      await delay(300); // persisting is debounced
      assert.strictEqual(harness.state.current.groupOpen['mark:auth'], true, 'remembered, per person');
    });

    /** Four open groups of six linked notes, plus links between groups. */
    const four = {
      type: 'graph',
      nodes: Array.from({ length: 24 }, (_, i) => ({
        id: `q${i}`,
        title: `Q${i}`,
        file: `src/f${i % 3}.ts`,
        line: i,
        tags: [],
        excerpt: '',
        group: `g${Math.floor(i / 6)}`
      })),
      edges: Array.from({ length: 24 }, (_, i) => ({ from: `q${i}`, to: `q${(i * 7 + 3) % 24}` })),
      broken: []
    };
    const settle = async () => {
      // Until it stops moving, then until the positions are saved.
      let last = '';
      await delay(400); // saving is debounced
      for (let i = 0; i < 40; i++) {
        await delay(150);
        const now = JSON.stringify(harness.state.current?.positions ?? {});
        if (now === last && now !== '{}') return harness.state.current;
        last = now;
      }
      return harness.state.current;
    };
    const circles = (positions: Record<string, number[]>) =>
      [0, 1, 2, 3].map((g) => {
        const points = four.nodes.filter((n) => n.group === `g${g}`).map((n) => positions[n.id]);
        const cx = points.reduce((s, p) => s + p[0], 0) / points.length;
        const cy = points.reduce((s, p) => s + p[1], 0) / points.length;
        const r = Math.max(...points.map((p) => Math.hypot(p[0] - cx, p[1] - cy)));
        return { cx, cy, r };
      });

    it('keeps open groups apart, however their notes are linked', async () => {
      harness = load('graph.js', HTML, prepareCanvas({ width: 800, height: 600 }));
      harness.send(four);
      harness.send({ type: 'groups', action: 'expandAll' });
      const { positions } = await settle();
      const groups = circles(positions);
      for (let a = 0; a < 4; a++) {
        for (let b = a + 1; b < 4; b++) {
          const d = Math.hypot(groups[a].cx - groups[b].cx, groups[a].cy - groups[b].cy);
          assert.ok(
            d > groups[a].r + groups[b].r,
            `g${a} and g${b} do not overlap (${d.toFixed(0)} apart, radii ${groups[a].r.toFixed(0)} + ${groups[b].r.toFixed(0)})`
          );
        }
      }
    });

    it('closes a group where it is, without pushing the others away, and opens it compact', async () => {
      harness = load('graph.js', HTML, prepareCanvas({ width: 800, height: 600 }));
      harness.send(four);
      harness.send({ type: 'groups', action: 'expandAll' });
      const { positions: before } = await settle();
      const open = circles(before);
      for (const [g, c] of open.entries()) {
        assert.ok(c.r < 100, `open g${g} is compact (radius ${c.r.toFixed(0)})`);
      }

      harness.send({ type: 'groups', action: 'collapse', path: 'g0' });
      const { positions: closed } = await settle();
      assert.strictEqual(painted().shown, 19, 'the bubble and the other 18 notes');
      const shut = circles(closed);
      assert.ok(
        Math.hypot(shut[0].cx - open[0].cx, shut[0].cy - open[0].cy) < 60,
        `the bubble is where the group was (${Math.hypot(shut[0].cx - open[0].cx, shut[0].cy - open[0].cy).toFixed(0)}, others ${[1,2,3].map((g) => Math.hypot(shut[g].cx - open[g].cx, shut[g].cy - open[g].cy).toFixed(0))})`
      );
      for (const g of [1, 2, 3]) {
        const moved = Math.hypot(shut[g].cx - open[g].cx, shut[g].cy - open[g].cy);
        assert.ok(moved < 60, `g${g} stays near where it was (moved ${moved.toFixed(0)})`);
      }

      harness.send({ type: 'groups', action: 'expand', path: 'g0' });
      const { positions: reopened } = await settle();
      const again = circles(reopened);
      assert.ok(again[0].r < 100, `reopened g0 is compact (radius ${again[0].r.toFixed(0)})`);
    });

    it('moves an open group as one piece when dragged by its name', async () => {
      harness = load('graph.js', HTML, prepareCanvas({ width: 800, height: 600 }));
      harness.send(four);
      harness.send({ type: 'groups', action: 'expandAll' });
      const { positions: before, view } = await settle();
      // The name sits on top of the outline: the group's middle, its radius up.
      const ids = four.nodes.filter((n) => n.group === 'g0').map((n) => n.id);
      const points = ids.map((id) => before[id]);
      const cx = points.reduce((s, p) => s + p[0], 0) / points.length;
      const cy = points.reduce((s, p) => s + p[1], 0) / points.length;
      const radii = 5.5 + Math.sqrt(2) * 3.6; // a note with a link or two
      const r = Math.max(...points.map((p) => Math.hypot(p[0] - cx, p[1] - cy) + radii)) + 18;
      const canvas = harness.window.document.getElementById('canvas');
      const at = (wx: number, wy: number) => ({
        clientX: wx * view.scale + view.x,
        clientY: wy * view.scale + view.y,
        bubbles: true
      });
      const mouse = (target: any, type: string, wx: number, wy: number) =>
        target.dispatchEvent(new harness.window.MouseEvent(type, at(wx, wy)));
      // Aim a little inside the top of the outline, at the label.
      const lx = cx;
      const ly = cy - r - 2;
      mouse(canvas, 'mousedown', lx, ly);
      for (let i = 1; i <= 10; i++) {
        mouse(harness.window, 'mousemove', lx + i * 30, ly);
        await delay(16);
      }
      mouse(harness.window, 'mouseup', lx + 300, ly);
      const { positions: after } = await settle();
      const moves = ids.map((id) => after[id][0] - before[id][0]);
      assert.ok(Math.min(...moves) > 200, `every note in the group went right (${moves.map((m) => m.toFixed(0))})`);
      assert.ok(Math.max(...moves) - Math.min(...moves) < 40, 'together, keeping its shape');
    });

    for (const open of [false, true]) {
      it(`keeps a group where it is when a note joins it (${open ? 'open' : 'closed'})`, async () => {
        harness = load('graph.js', HTML, prepareCanvas({ width: 800, height: 600 }));
        harness.send(four);
        if (open) harness.send({ type: 'groups', action: 'expandAll' });
        const { positions: before } = await settle();
        const was = circles(before);
        // q0 leaves g0 for g1, the way Move to group sends the notes again.
        harness.send({
          ...four,
          nodes: four.nodes.map((n) => (n.id === 'q0' ? { ...n, group: 'g1' } : n))
        });
        const { positions: after } = await settle();
        const g1 = four.nodes.filter((n) => n.group === 'g1').map((n) => n.id);
        const centre = (ps: Record<string, number[]>) => [
          g1.reduce((s, id) => s + ps[id][0], 0) / g1.length,
          g1.reduce((s, id) => s + ps[id][1], 0) / g1.length
        ];
        const [bx, by] = centre(before);
        const [ax, ay] = centre(after);
        const moved = Math.hypot(ax - bx, ay - by);
        const now = circles(after);
        const others = [0, 2, 3].map((g) => Math.hypot(now[g].cx - was[g].cx, now[g].cy - was[g].cy).toFixed(0)).join(',');
        assert.ok(moved < 80, `others moved ${others}; @g1 stays where it was (moved ${moved.toFixed(0)}, from ${bx.toFixed(0)},${by.toFixed(0)} to ${ax.toFixed(0)},${ay.toFixed(0)})`);
        const joined = Math.hypot(after.q0[0] - ax, after.q0[1] - ay);
        assert.ok(joined < was[1].r + 120, `q0 is with @g1 now (${joined.toFixed(0)} from its middle)`);
      });
    }

    it('keeps an open group inside the outline of the group it is in', async () => {
      harness = load('graph.js', HTML, prepareCanvas({ width: 800, height: 600 }));
      harness.send(grouped);
      harness.send({ type: 'groups', action: 'expandAll' });
      await settle();
      const outlines = plain(painted().outlines) as { path: string; x: number; y: number; r: number }[];
      const outer = outlines.find((o) => o.path === 'auth')!;
      const inner = outlines.find((o) => o.path === 'auth/login')!;
      const d = Math.hypot(inner.x - outer.x, inner.y - outer.y);
      assert.ok(d + inner.r <= outer.r, `@auth/login is inside @auth (${(d + inner.r).toFixed(0)} <= ${outer.r.toFixed(0)})`);
    });

    it('starts with groups closed in a big graph', async () => {
      harness = load('graph.js', HTML, prepareCanvas({ width: 800, height: 600 }));
      const many = Array.from({ length: 600 }, (_, i) => ({
        id: `n${i}`,
        title: `N${i}`,
        file: 'src/a.ts',
        line: i,
        tags: [],
        excerpt: '',
        group: `g${i % 6}`
      }));
      harness.send({ type: 'graph', nodes: many, edges: [], broken: [] });
      await delay(300);
      assert.strictEqual(painted().shown, 6, 'six bubbles, not 600 notes');
    });

    it('groups by folder and file instead, when asked', async () => {
      harness = load('graph.js', HTML, prepareCanvas({ width: 800, height: 600 }));
      harness.send(grouped);
      await delay(100);
      harness.send({ type: 'groups', action: 'mode', mode: 'path' });
      harness.send({ type: 'groups', action: 'collapseAll' });
      await delay(100);
      assert.deepStrictEqual(plain(painted().groups), [{ path: 'src', total: 5 }]);
      harness.send({ type: 'groups', action: 'expand', path: 'src' });
      await delay(100);
      assert.deepStrictEqual(
        plain(painted().groups).map((g: any) => g.path).sort(),
        ['src/a.ts', 'src/b.ts'],
        'a file with one note is just the note'
      );
    });
  });

  describe('selecting several notes', () => {
    const three = {
      type: 'graph',
      nodes: ['a', 'b', 'c'].map((id, i) => ({
        id,
        title: id.toUpperCase(),
        file: `src/${id}.ts`,
        line: i,
        tags: [],
        excerpt: ''
      })),
      edges: [],
      broken: []
    };

    const press = (target: any, type: string, x: number, y: number, extra: Record<string, unknown> = {}) =>
      target.dispatchEvent(
        new harness.window.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, ...extra })
      );
    const key = (k: string, extra: Record<string, unknown> = {}) =>
      harness.window.document.body.dispatchEvent(
        new harness.window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra })
      );
    /** Note centres from the last frame, skipping the selection halos. These
     *  notes have no links, so they are 5.5px and their halos 12.5px. */
    const notes = (): number[][] => {
      const recent = (harness.window.__context.arcs as number[][]).slice(-6);
      return recent.filter((a) => a[2] < 9).slice(-3).map((a) => [a[0], a[1]]);
    };
    const selectedCount = () =>
      plain(harness.posted.filter((m: any) => m.type === 'painted').at(-1)).selected;

    async function start() {
      harness = load(
        'graph.js',
        HTML,
        prepareCanvas({ width: 800, height: 600 }, { recordArcs: true })
      );
      harness.send(three);
      await delay(150);
      return harness.window.document.getElementById('canvas');
    }

    it('picks notes out with Ctrl+click and drags them together', async () => {
      const canvas = await start();
      const [a, b, c] = notes();
      for (const [x, y] of [a, b]) {
        press(canvas, 'mousedown', x, y, { ctrlKey: true });
        press(harness.window, 'mouseup', x, y, { ctrlKey: true });
      }
      await delay(60);
      assert.strictEqual(selectedCount(), 2, 'two notes selected');

      // Grab one of them, without a modifier, and move it.
      press(canvas, 'mousedown', a[0], a[1]);
      for (let i = 1; i <= 4; i++) {
        press(harness.window, 'mousemove', a[0] + 15 * i, a[1] + 10 * i);
        await delay(20);
      }
      press(harness.window, 'mouseup', a[0] + 60, a[1] + 40);
      await delay(60);

      const [a2, b2, c2] = notes();
      for (const [label, before, after] of [['a', a, a2], ['b', b, b2]] as const) {
        const moved = [after[0] - before[0], after[1] - before[1]];
        assert.ok(
          Math.abs(moved[0] - 60) < 4 && Math.abs(moved[1] - 40) < 4,
          `${label} moved with the group by (${moved.map((v) => v.toFixed(1))})`
        );
      }
      assert.strictEqual(selectedCount(), 2, 'dragging the group keeps it selected');
      assert.ok(Math.hypot(c2[0] - c[0], c2[1] - c[1]) < 30, 'the unselected note stayed roughly put');

      // Ctrl+click on a selected note puts it back.
      press(canvas, 'mousedown', b2[0], b2[1], { ctrlKey: true });
      press(harness.window, 'mouseup', b2[0], b2[1], { ctrlKey: true });
      await delay(60);
      assert.strictEqual(selectedCount(), 1, 'Ctrl+click again deselects');
    });

    it('draws a selection box with a right-drag, or Shift+drag', async () => {
      const canvas = await start();
      const [a] = notes();

      const menu = new harness.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      canvas.dispatchEvent(menu);
      assert.strictEqual(menu.defaultPrevented, true, 'no context menu over the graph');

      press(canvas, 'mousedown', 1, 1, { button: 2 });
      press(harness.window, 'mousemove', 799, 599, { buttons: 2 });
      press(harness.window, 'mouseup', 799, 599, { button: 2 });
      await delay(60);
      assert.strictEqual(selectedCount(), 3, 'a box round everything selects everything');

      key('Escape');
      await delay(60);
      assert.strictEqual(selectedCount(), 0, 'Escape clears it');

      // Shift+left-drag on empty canvas, boxing just one note.
      press(canvas, 'mousedown', a[0] - 20, a[1] - 20, { shiftKey: true });
      press(harness.window, 'mousemove', a[0] + 20, a[1] + 20, { shiftKey: true });
      press(harness.window, 'mouseup', a[0] + 20, a[1] + 20, { shiftKey: true });
      await delay(60);
      assert.strictEqual(selectedCount(), 1, 'Shift+drag boxes just the note inside');
    });

    it('selects all with Ctrl+A and clears on a click on empty canvas', async () => {
      const canvas = await start();
      key('a', { ctrlKey: true });
      await delay(60);
      assert.strictEqual(selectedCount(), 3, 'Ctrl+A selects every visible note');
      assert.match(
        harness.window.document.getElementById('stats').textContent,
        /3 selected/,
        'the toolbar says how many are selected'
      );

      // Find a spot with no note under it.
      const taken = notes();
      const empty = [[20, 580], [780, 20], [20, 20], [780, 580]].find(
        ([x, y]) => taken.every(([nx, ny]) => Math.hypot(nx - x, ny - y) > 40)
      ) as number[];
      press(canvas, 'mousedown', empty[0], empty[1]);
      press(harness.window, 'mouseup', empty[0], empty[1]);
      await delay(60);
      assert.strictEqual(selectedCount(), 0, 'a plain click on empty space clears the selection');
    });

    it('lets a plain drag move one note, as it always has', async () => {
      const canvas = await start();
      const [, , c] = notes();
      press(canvas, 'mousedown', c[0], c[1]);
      press(harness.window, 'mousemove', c[0] + 50, c[1]);
      press(harness.window, 'mouseup', c[0] + 50, c[1]);
      await delay(60);
      const c2 = notes()[2];
      assert.ok(Math.abs(c2[0] - c[0] - 50) < 4, 'the grabbed note moved');
      assert.strictEqual(selectedCount(), 0, 'and nothing became selected by it');
    });
  });

  it('remembers its layout so reopening the panel does not re-animate', async () => {
    const remembered = {
      v: 2,
      positions: { a: [120, 140], b: [660, 470] },
      view: { x: 0, y: 0, scale: 1 },
      query: '',
      groupByFile: true,
      groupByTag: true
    };
    harness = load(
      'graph.js',
      HTML,
      prepareCanvas({ width: 800, height: 600 }, { recordArcs: true }),
      remembered
    );
    harness.send(graph);
    await delay(200);

    const drawn = harness.window.__context.arcs.slice(-2).map((a: any) => [a[0], a[1]]);
    assert.deepStrictEqual(
      drawn.map((p: number[]) => [Math.round(p[0]), Math.round(p[1])]),
      [[120, 140], [660, 470]],
      'nodes come back exactly where they were left, with no settling animation'
    );
  });

  it('restores the filter and options it was left with', async () => {
    harness = load('graph.js', HTML, prepareCanvas({ width: 800, height: 600 }), {
      v: 2,
      positions: {},
      view: { x: 0, y: 0, scale: 1 },
      query: 'second',
      groupByFile: false,
      groupByTag: true,
      tooltips: false,
      revealOnOpen: true,
      linkTension: false
    });
    const byId = (id: string) => harness.window.document.getElementById(id);
    assert.strictEqual(byId('filter').value, 'second');
    assert.strictEqual(byId('showFiles').checked, false);
    assert.strictEqual(byId('showTags').checked, true);
    assert.strictEqual(byId('showTip').checked, false);
    assert.strictEqual(byId('openReveals').checked, true);
    assert.strictEqual(byId('linkPull').checked, false);
  });

  it('persists where the notes ended up once it has settled', async () => {
    harness = load('graph.js', HTML, prepareCanvas({ width: 800, height: 600 }));
    harness.send(graph);
    await delay(600);

    const saved = harness.state.current;
    assert.ok(saved, 'something was persisted');
    assert.strictEqual(saved.v, 2);
    assert.deepStrictEqual(Object.keys(saved.positions).sort(), ['a', 'b']);
    for (const id of ['a', 'b']) {
      assert.ok(Number.isFinite(saved.positions[id][0]), `${id} has a real x`);
    }
  });

  it('says so instead of drawing nothing when there are no notes', async () => {
    harness = load('graph.js', HTML, prepareCanvas({ width: 800, height: 600 }));
    harness.send({ type: 'graph', nodes: [], edges: [], broken: [] });
    await delay(120);
    assert.ok(harness.window.__context.calls.fillText > 0, 'an empty-state message is drawn');
    assert.strictEqual(harness.window.__context.calls.arc ?? 0, 0, 'no nodes drawn');
  });
});
