// An installed game's cover in the Library shows how many of its achievements the player has (#1049),
// on the desktop and in Big Picture. The whole achievements script with a pretend core, and the real
// covers of app.js and tv.js.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (f) => fs.readFileSync(path.join(__dirname, '../ui', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js'), tv = read('tv.js');
const line = (name) => app.match(new RegExp(`^const ${name} = .*$`, 'm'))[0];
const fn = (name) => app.match(new RegExp(`^function ${name}\\([^]*?^}`, 'm'))[0];
const none = () => '', no = () => false;

// `tester`: whether the account has achievements.
async function start({ tester = true, updates = {} } = {}) {
  const core = {
    ach_status: { tester },
    ach_profile: { tester, profile: { games: [{ id: 'racer', unlocked: 23 }] } },
    ach_games: { games: [{ id: 'racer', achievements: 46 }, { id: 'quest', achievements: 30 }] },
  };
  const racer = { id: 'racer', name: 'Racer' }, quest = { id: 'quest', name: 'Quest' }, plain = { id: 'plain', name: 'Plain' };
  const later = [], drawn = [];
  const c = vm.createContext({
    S: { view: 'library', library: { racer: { id: 'racer' }, plain: { id: 'plain' }, quest: { id: 'quest' } }, owned: {}, jobs: {}, updates, running: new Set(), uninstalling: new Set(), settings: { ui: {} } },
    TV: { view: 'library' }, T: { event: { listen: none } }, document: { addEventListener: none, querySelector: () => null }, addEventListener: none,
    setTimeout: (f) => later.push(f), setInterval: none, invoke: async (cmd) => core[cmd] || {}, render: () => drawn.push(1), devicePixelRatio: 1,
    t: (s) => s, N_: (s) => s, tn: (n, one) => one, tf: (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]), fmtNum: String,
    parentId: (id) => id, forOS: () => true, isSaved: no, replacedBy: () => null, favs: () => [], byId: () => null,
    libList: () => [racer, quest, plain].map((a) => ({ g: c.S.library[a.id], a, n: 1 })), apps: { racer, quest, plain },
    packWall: () => [], packFour: none, gridOf: none, logoOf: none, pic: none, thumbOf: String, media: String, cssUrl: String, gridArt: none, wideArt: none, svg: none, android: no,
    verGroup: () => null, easyTag: no, savedSoon: no, coverLabel: none, coverLabelPush: none, newConId: () => 'c', consoleLine: none, tileBasedOn: none, devOf: () => null, osMarks: none, shownName: (a) => a.name, shortName: String, PLAY: '', FAV_STAR: '', LAYERS: '',
  });
  c.window = c;
  vm.runInContext([...['esc', 'fmtN', 'libTile', 'libWide', 'libRows', 'tileThumb', 'showVer', 'favMark'].map(line), ...['status', 'poster', 'tile', 'libraryGrid'].map(fn)].join('\n'), c);
  vm.runInContext(`globalThis.tvPoster = (() => {${tv.match(/^ {2}function poster\([^]*?^ {2}}/m)[0]} return poster; })();`, c);
  vm.runInContext(read('achievements.js'), c);
  for (const f of later) f();
  await new Promise((ok) => setImmediate(ok));
  return { c, drawn, library: () => c.libraryGrid(), bigPicture: (id) => c.tvPoster(c.apps[id], 'L:' + id) };
}
// What the marks on a page say.
const marks = (html) => [...html.matchAll(/<span class="[^"]*\bach"[^>]*>(?:<svg[^]*?<\/svg>)?([^<]*)</g)].map((m) => m[1]);

test('each game in the Library with achievements shows how many the player has', async () => {
  const { library } = await start();
  assert.deepEqual(marks(library()), ['23/46', '0/30']);
});

test('so does Big Picture\'s Library', async () => {
  const { bigPicture } = await start();
  assert.deepEqual(['racer', 'quest', 'plain'].map((id) => marks(bigPicture(id))), [['23/46'], ['0/30'], []]);
});

test('the Library is drawn again when the numbers come in', async () => {
  const { drawn } = await start();
  assert.ok(drawn.length);
});

test('nothing for an account without achievements', async () => {
  const { library, bigPicture } = await start({ tester: false });
  assert.deepEqual([...marks(library()), ...marks(bigPicture('racer'))], []);
});

test('an update keeps its corner', async () => {
  const { library, bigPicture } = await start({ updates: { racer: 'v2' } });
  assert.deepEqual(marks(library()), ['0/30']);
  assert.match(bigPicture('racer'), />Update</);
  assert.deepEqual(marks(bigPicture('racer')), []);
});

test('outside the Library page the cover has no such mark', async () => {
  const { c, bigPicture } = await start();
  c.S.view = c.TV.view = 'home';
  assert.deepEqual([...marks(vm.runInContext('tile(apps.racer, { mine: true, quick: true })', c)), ...marks(bigPicture('racer'))], []);
});
