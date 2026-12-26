// Settings → Folder Layout and "Where should it go?" with it, on the desktop and in Big Picture. The
// real functions run here; the core's answer for a game's folder (new_game_place) is made up.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (f) => fs.readFileSync(path.join(__dirname, '../ui', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js'), tv = read('tv.js');
const fn = (name) => app.match(new RegExp(`^(?:async )?function ${name}\\([^]*?^}`, 'm'))[0];
const LAYOUT = app.match(/^const LAYOUT_PARTS = [^]*?^function folderLayoutGroup\([^]*?^}/m)[0];
const HOME_OF = app.match(/^const homeOf = .*$/m)[0];
const TV_LOCATION = tv.match(/^ {2}window\.tvLocation = [^]*?^ {2}};/m)[0];
const TV_LAYOUT = tv.match(/^ {2}async function tvLayoutSheet\([^]*?^ {2}}/m)[0];

const HOME = '/games', OTHER = '/drive/games';
const plain = (x) => JSON.parse(JSON.stringify(x));
const settle = () => new Promise((ok) => setTimeout(ok, 5));

function world({ settings = {}, library = {}, os = 'linux', bp = false } = {}) {
  const installs = [], shown = [];
  const S = {
    os, library, view: 'settings', jobs: {}, updates: {}, running: new Set(), roms: [], owned: {},
    settings: { ui: {}, library_dir: HOME, library_dirs: [OTHER], sort_new_games: false, folder_layout: ['console', 'game'], ...settings },
    libs: [{ path: HOME, default: true }, { path: OTHER }],
    cat: { apps: [{ id: 'plain' }, { id: 'skyport', origin: 'n64', game: 'Sky Racer', about: { series: 'Sky' } }] },
  };
  const c = vm.createContext({
    S, TV: { on: bp }, window: {}, setTimeout: () => 0, CSS: { escape: (x) => x },
    t: (x) => x, N_: (x) => x, tf: (x, v) => x.replace(/\{(\w+)\}/g, (_, k) => v[k]), esc: String, fmtB: String,
    document: { body: { classList: { contains: () => bp } } },
    byId: (id) => ({ id, name: id }), subOf: () => '', parentId: (id) => id, gamesOf: () => [], hasGames: () => false, askSwitch: async () => true, badVersion: () => null,
    loadLibs: async () => {}, libChoices: (libs) => libs.map((l) => l.path).join(' '), draw() {}, toast() {}, fail: (e) => { throw e; },
    renders: 0, render: () => { c.renders += 1; },
    saveSettings: async (x) => Object.assign(S.settings, plain(x)), saveUi: async (x) => Object.assign(S.settings.ui, x),
    // What the window's parts say: the picked library, its switches and the line for the folder.
    $: (sel, m) => (sel === 'input[name=lib]:checked' ? { value: m.folder } : sel === '[data-sort]' ? m.sort : sel === '[data-place]' ? m.line : { checked: false }),
    modal: (html, press) => {
      const m = { html, folder: HOME, sort: { checked: /data-sort checked/.test(html) }, line: {}, on: {}, press: (x) => press({ dataset: x }, () => {}), addEventListener: (what, f) => { m.on[what] = f; } };
      shown.push(m);
      return m;
    },
    sheet: (title, items, cls, head) => shown.push({ title, items, head }),
    invoke: async (cmd, args) => {
      if (cmd === 'install') installs.push(plain(args));
      if (cmd === 'new_game_place') return [args.lib, ...(args.on ? args.layout : []), args.id].join('/');
    },
  });
  vm.runInContext([LAYOUT, HOME_OF, ...['ownFolder', 'startInstall', 'dlArgs', 'locationModal', 'moveModal'].map(fn), TV_LOCATION, TV_LAYOUT].join('\n'), c);
  return { c, S, installs, shown, last: () => shown[shown.length - 1] };
}

const group = (title, body) => `${title}|${body}`;
const row = (title, sub, control) => `[${title}]${control}`;
const sw = (key, on) => `<${key}:${on}>`;
const settingsGroup = (w) => w.c.folderLayoutGroup(group, row, sw);

test('the settings show only the switch until new games are sorted', () => {
  const html = settingsGroup(world());
  assert.match(html, /<sort_new_games:false>/);
  assert.doesNotMatch(html, /layout-part|data-act="layout"/);
});

test('the settings show the layout, its folders in the order they apply, and an example', async () => {
  const w = world({ settings: { sort_new_games: true, folder_layout: ['series', 'game'] } });
  settingsGroup(w);
  await settle();
  assert.equal(w.c.renders, 1);
  const html = settingsGroup(w);
  assert.match(html, /<option value="series,game" selected>Series \/ Game<\/option>/);
  const folders = [...html.matchAll(/data-act="layout-part"[^>]*aria-pressed="(\w+)">([^<]*)</g)].map((m) => [m[2], m[1]]);
  assert.deepEqual(folders, [['1. Series', 'true'], ['2. Game', 'true'], ['Console', 'false']]);
  assert.match(html, /\/games\/series\/game\/skyport/);
  // Drawn again with the same example: it doesn't draw itself for ever.
  await settle();
  assert.equal(w.c.renders, 1);
});

test('a layout of the player\'s own is Custom, and its last folder can\'t be taken out', () => {
  const own = settingsGroup(world({ settings: { sort_new_games: true, folder_layout: ['game', 'console'] } }));
  assert.match(own, /<option selected disabled>Custom<\/option>/);
  assert.doesNotMatch(own, / disabled>\d\./);
  const one = settingsGroup(world({ settings: { sort_new_games: true, folder_layout: ['series'] } }));
  assert.match(one, /data-k="series" aria-pressed="true" disabled>1\. Series</);
});

test('a folder pressed is added as the innermost one, or taken out', () => {
  const w = world();
  const press = vm.runInContext('pressLayoutPart', w.c);
  assert.deepEqual(plain(press('series')), ['console', 'game', 'series']);
  assert.deepEqual(plain(press('console')), ['game']);
});

test('Android, which keeps its games itself, has no Folder Layout', () => {
  assert.equal(settingsGroup(world({ os: 'android' })), '');
});

test('Where should it go? shows the folder for what\'s picked, and saves the switch', async () => {
  const w = world();
  await w.c.startInstall('skyport');
  await settle();
  const m = w.last();
  assert.equal(m.line.textContent, '/games/skyport');
  m.folder = OTHER;
  m.sort.checked = true;
  await m.on.change();
  assert.equal(m.line.textContent, '/drive/games/console/game/skyport');
  await m.press({ x: 'yes' });
  await settle();
  assert.equal(w.S.settings.sort_new_games, true);
  assert.equal(w.installs[0].dir, OTHER);
});

test('Big Picture\'s question flips the switch and shows where each library puts the game', async () => {
  const w = world({ bp: true });
  await w.c.startInstall('skyport', undefined, 'v1.0');
  const item = (label) => w.last().items.find((x) => x.label === label);
  assert.equal(item(OTHER).sub, '');
  await item('Sort New Games into Folders').run();
  assert.equal(w.S.settings.sort_new_games, true);
  assert.equal(item(OTHER).sub, 'console/game/skyport');
  // A long folder name is cut off at the end, so it goes last.
  assert.equal(item(HOME).sub, 'default · console/game/skyport');
  assert.equal(item('Sort New Games into Folders').focus, true);
  await item(OTHER).run();
  assert.deepEqual([w.installs[0].dir, w.installs[0].tag], [OTHER, 'v1.0']);
});

test('Big Picture\'s Folder Layout has the switch, the ready-made layouts and each folder', async () => {
  const w = world({ bp: true });
  await w.c.tvLayoutSheet();
  const names = () => plain(w.last().items.map((x) => x.label));
  assert.deepEqual(names(), ['Sort New Games into Folders']);
  await w.last().items[0].run();
  await w.c.tvLayoutSheet();
  const labels = names();
  assert.deepEqual(labels.slice(1), ['Console / Game', 'Series / Game', 'Console', 'Game', '1. Console', '2. Game', 'Series']);
  assert.match(w.last().head, /\/games\/console\/game\/skyport/);
  await w.last().items[labels.indexOf('Series / Game')].run();
  assert.deepEqual(w.S.settings.folder_layout, ['series', 'game']);
  await w.c.tvLayoutSheet('console');
  assert.deepEqual(names().slice(5), ['1. Series', '2. Game', 'Console']);
  assert.equal(w.last().items.findIndex((x) => x.focus), 7);
  await w.last().items[names().lastIndexOf('Console')].run();
  assert.deepEqual(w.S.settings.folder_layout, ['series', 'game', 'console']);
});

test('a sorted game is still the launcher\'s own, in its library', () => {
  const { c } = world();
  const sorted = { id: 'skyport', path: '/games/Nintendo 64/Sky Racer/skyport', layout_depth: 2 };
  assert.equal(c.ownFolder(sorted), true);
  // The player's own folder that deep in the library, not the launcher's.
  assert.equal(c.ownFolder({ ...sorted, layout_depth: 0 }), false);
  const windows = world({ settings: { library_dir: 'C:\\Games' } }).c;
  assert.equal(windows.ownFolder({ id: 'skyport', path: 'C:\\Games\\Nintendo 64\\skyport', layout_depth: 1 }), true);
});

test('Move offers a sorted game every library but its own', async () => {
  const w = world({ library: { skyport: { id: 'skyport', name: 'Skyport', path: '/games/Nintendo 64/Sky Racer/skyport', layout_depth: 2 } } });
  await w.c.moveModal('skyport');
  const offered = w.last().html.split('</p>')[1];
  assert.match(offered, /\/drive\/games/);
  assert.doesNotMatch(offered, /(^|\s)\/games/);
});
