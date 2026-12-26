// Hide from Library: a recomp that carries several games brings them all to the Library, and the
// player can keep the ones they don't want there out of it. The game stays installed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'ui', f), 'utf8');
const games = read('games.js'), app = read('app.js'), tv = read('tv.js'), phone = read('phone.js');
const fn = (src, name) => src.match(new RegExp(`^ *(?:async )?function ${name}\\([^]*?^ *}$`, 'm'))[0];
const GAMES = [{ id: 'one', name: 'One' }, { id: 'two', name: 'Two' }, { id: 'three', name: 'Three' }];

// A Library with a pack of three games and a recomp of one.
function library() {
  const c = vm.createContext({
    S: { os: 'windows', library: { pack: { id: 'pack', name: 'Pack' }, solo: { id: 'solo', name: 'Solo' }, }, gameSets: { pack: { games: GAMES } }, settings: { ui: {} } },
    window: {}, t: (s) => s, esc: String, toast: () => {}, render: () => {}, canCollect: () => false,
  });
  c.saveUi = async (patch) => { Object.assign(c.S.settings.ui, patch); };
  vm.runInContext(`${games}\nexpandLib()`, c);
  return c;
}
const ids = (c, list) => vm.runInContext(`${list}.map((g) => g.id)`, c).join();

test('a hidden game leaves the Library and Jump Back In, and its pack\'s others stay', async () => {
  const c = library();
  assert.equal(ids(c, 'libRecs()'), 'solo,pack--one,pack--two,pack--three');
  await vm.runInContext("toggleInLibrary('pack--one')", c);
  assert.equal(ids(c, 'libRecs()'), 'solo,pack--two,pack--three');
  assert.equal(ids(c, 'jumpRecs()'), 'solo,pack--two');
  assert.ok(c.S.library['pack--one'], 'still installed');
});

test('shown again, it is back', async () => {
  const c = library();
  await vm.runInContext("toggleInLibrary('pack--one')", c);
  await vm.runInContext("toggleInLibrary('pack--one')", c);
  assert.equal(ids(c, 'libRecs()'), 'solo,pack--one,pack--two,pack--three');
});

test('a phone\'s Library and Continue Playing leave it out too', async () => {
  const c = library();
  Object.assign(c, { S: Object.assign(c.S, { jobs: {} }), libApp: (g) => g, appOf: () => null });
  vm.runInContext(`${phone.match(/^ {2}const libGames = .*$/m)?.[0] || ''}\n${fn(phone, 'mineList')}`, c);
  await vm.runInContext("toggleInLibrary('pack--two')", c);
  assert.doesNotMatch(ids(c, 'mineList()'), /pack--two/);
  assert.match(ids(c, 'mineList()'), /pack--three/);
});

// The menu row of a game on the desktop, by what the row does when pressed.
const row = (c, id) => {
  Object.assign(c, {
    byId: (x) => ({ id: x, name: x }), status: () => 'installed', pins: () => [], favs: () => [], projectItem: () => [], startWithItem: () => [],
    newPrepOpts: () => [], isHidden: () => false, canSetUpAgain: () => false, changeEditionOk: () => false, devReportItem: () => [], hasOwnPlaytime: () => false,
  });
  Object.assign(c.S, { setup: {}, updates: {} });
  vm.runInContext(fn(app, 'gameMenu'), c);
  return vm.runInContext(`gameMenu('${id}')`, c).find((x) => x.act === 'lib-hide');
};

test('a phone counts only the games its Library shows', async () => {
  const c = library();
  Object.assign(c, { S: Object.assign(c.S, { jobs: {}, paused: {} }), libApp: (g) => g, tn: (n) => `${n} games`, fmtB: String, parseSize: () => 0, sizeOf: () => 0, uniq: (l) => l, updatesList: () => [], seg: () => '', sx: () => 1, P: { libi: 0 }, paneGames: () => '', paneDownloads: () => '', paneUpdates: () => '',
    bpTabKey: () => 'library', bpGrid: () => [], bp: { n: 9 }, flowOn: () => false, bpView: () => 'grid', BP_VIEW_ICON: {}, BP_VIEW_NAME: {}, ic: () => '', savedItems: () => [] });
  vm.runInContext(`const appOf = (id) => S.library[id]; ${phone.match(/^ {2}const libGames = .*$/m)[0]}\n${fn(phone, 'viewLibrary')}\n${phone.match(/^ {2}function bpGridHTML\([^]*?^ {2}}$/m)[0]}`, c);
  await vm.runInContext("toggleInLibrary('pack--two')", c);
  const listed = vm.runInContext('libGames().length', c);
  assert.match(vm.runInContext('viewLibrary()', c), new RegExp(`>${listed} games<`));
  assert.match(vm.runInContext('bpGridHTML()', c), new RegExp(`>${listed} games<`));
});

test('Update Ready stays while the Library shows one of the pack\'s games, and goes with the last one', async () => {
  const c = library();
  const subs = Object.fromEntries(GAMES.map((g) => [`pack--${g.id}`, { rid: 'pack' }]));
  Object.assign(c.S, { subs, updates: { pack: 'v2' }, lib: { filter: 'update' } });
  vm.runInContext(`${app.match(/^const libUpdates = .*$/m)?.[0] || ''}\n${fn(app, 'libFilterOk')}`, c);
  await vm.runInContext("toggleInLibrary('pack--one')", c);
  c.libFilterOk();
  assert.equal(c.S.lib.filter, 'update');
  await vm.runInContext("toggleInLibrary('pack--two')", c);
  await vm.runInContext("toggleInLibrary('pack--three')", c);
  c.libFilterOk();
  assert.equal(c.S.lib.filter, 'all');
});

test('in Big Picture the focus goes to the game beside the hidden one', () => {
  const c = vm.createContext({ stage: () => {}, $$: () => ['L:one', 'L:two', 'L:three'].map((key) => ({ dataset: { key } })) });
  vm.runInContext(tv.match(/^ {2}function libBeside\([^]*?^ {2}}$/m)?.[0] || '', c);
  assert.equal(c.libBeside('two'), 'L:three');
  assert.equal(c.libBeside('three'), 'L:two');
});

test('only a game of a pack has the row: any other is uninstalled instead', () => {
  assert.equal(row(library(), 'pack--one').label, 'Hide from Library');
  assert.equal(row(library(), 'solo'), undefined);
});

test('a hidden game\'s row shows it again', async () => {
  const c = library();
  await vm.runInContext("toggleInLibrary('pack--one')", c);
  assert.equal(row(c, 'pack--one').label, 'Show in Library');
});

test('Settings lists it under Hidden Games, with a way back', async () => {
  const c = library();
  Object.assign(c, {
    tn: (n, a, b) => (n === 1 ? a : b), consoleHTML: () => '', hiddenSet: () => new Set(), verGroup: () => null, libApp: (g) => g,
    byId: (id) => c.S.library[id], modal: (html, press) => { c.html = html; c.press = press; },
  });
  await vm.runInContext("toggleInLibrary('pack--one')", c);
  vm.runInContext(`${fn(app, 'hiddenModal')}\nhiddenModal()`, c);
  assert.match(c.html, /One[^]*Show Again/);
  assert.doesNotMatch(c.html, /Nothing is hidden/);
  const box = {};
  await c.press({ dataset: { x: 'lib', id: 'pack--one' }, closest: () => box }, () => {});
  assert.match(box.innerHTML, /Nothing is hidden/);
  assert.equal(ids(c, 'libRecs()'), 'solo,pack--one,pack--two,pack--three');
});

test('Big Picture and both phone menus have the row', () => {
  assert.match(fn(tv, 'gameSheetParts'), /toggleInLibrary\(id\)/);
  for (const menu of ['menuSheet', 'bpMenuHTML']) assert.match(fn(phone, menu), /data-act="lib-hide"/, menu);
});
