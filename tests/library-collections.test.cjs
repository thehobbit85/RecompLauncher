// #560, #895, #910: the player's own collections: a game's menu puts it in one, and each is a
// filter in the Library, on the desktop, in Big Picture and on a phone.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (name) => fs.readFileSync(path.join(__dirname, '../ui', name), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js'), tv = read('tv.js'), phone = read('phone.js');
const appFn = (name) => (app.match(new RegExp(`^(?:async )?function ${name}\\([^]*?^}`, 'm')) || [''])[0];
const appLine = (name) => (app.match(new RegExp(`^const ${name} = .*$`, 'm')) || [''])[0];
const inFn = (src, name) => (src.match(new RegExp(`^  function ${name}\\([^]*?^  }`, 'm')) || [''])[0];
const inLine = (src, name) => (src.match(new RegExp(`^  const ${name} = .*$`, 'm')) || [''])[0];

// A launcher with these games installed and saved, and these collections ({ name: ids }).
function launcher({ installed = [], saved = [], packs = [], colls = {}, filter = 'all' } = {}) {
  const game = (id) => ({ id, name: id });
  const S = {
    lq: '', lib: { filter, sort: 'az', origin: '' }, library: Object.fromEntries(installed.map((id) => [id, game(id)])), updates: {}, running: new Set(), jobs: {},
    settings: { ui: { collections: Object.entries(colls).map(([name, ids]) => ({ name, ids })) } },
  };
  const c = vm.createContext({
    S, N_: String, t: String, esc: String, fmtNum: String, tf: (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => v[k]), tn: (n, one, many) => (n === 1 ? one : many).replace('{n}', n),
    byId: game, libApp: (g) => game(g.id), libRecs: () => Object.values(S.library), parentId: String, libConsoles: () => [], favs: () => [],
    savedItems: () => saved.filter((id) => !S.library[id]).map((id) => ({ g: game(id), a: game(id), saved: true })), saved: () => Object.fromEntries(saved.map((id) => [id, 1])), isSaved: (id) => saved.includes(id),
    hasGames: (id) => packs.includes(id), isPackPage: (a) => packs.includes(a.id), index: () => ({ titles: new Map() }),
    needsCopySetup: () => false, readyGames: () => [], devOn: () => false, libWide: () => false, libTile: () => 168, SEARCH: '', BRANCH_S: '', STAR: '',
    // Saving draws the page again, as in the app.
    render: () => {}, saveUi: async (patch) => { Object.assign(S.settings.ui, patch); c.libFilterOk(); },
  });
  c.libraryGrid = () => c.libList().map((x) => `<i data-game="${x.a.id}"></i>`).join('');
  const lines = ['collections', 'collectionsOf', 'canCollect', 'uniq', 'libUpdates'].map(appLine);
  const fns = ['collect', 'libCollections', 'gameCount', 'libFilterOk', 'libList', 'pageLibrary', 'collectionsModal', 'editCollection'].map(appFn);
  vm.runInContext([...lines, ...fns].join('\n'), c);
  return c;
}
const kept = (c) => Object.fromEntries(c.S.settings.ui.collections.map((x) => [x.name, [...x.ids]]));
// The desktop Library: its collections' filters with their numbers, and the games it shows.
function library(c) {
  const html = c.pageLibrary();
  const chips = [...html.matchAll(/data-f="c:[^>]*><span data-raw>([^<]*)<\/span> <b>(\d+)<\/b>/g)].map((m) => `${m[1]} ${m[2]}`);
  return { chips, games: [...html.matchAll(/data-game="([^"]+)"/g)].map((m) => m[1]) };
}
// A window's button, pressed with these names ticked and this one typed.
async function press(c, open, button, { ticked = [], typed = '' }) {
  let click;
  c.modal = (html, onClick) => { click = onClick; return {}; };
  c.$ = () => ({ value: typed, focus() {}, select() {}, addEventListener() {} });
  c.$$ = () => ticked.map((value) => ({ value }));
  open();
  await click({ dataset: { x: button } }, () => {});
}

test('each collection with a game in the Library is a filter, with how many it has', () => {
  const c = launcher({ installed: ['a', 'b'], saved: ['s'], colls: { Zelda: ['a', 's'], Racing: ['b'], Gone: ['x'] } });
  assert.deepEqual(library(c).chips, ['Racing 1', 'Zelda 2']);
});

test('the filter lists its games, installed or not', () => {
  const c = launcher({ installed: ['a', 'b'], saved: ['s'], colls: { Zelda: ['a', 's'] }, filter: 'c:Zelda' });
  assert.deepEqual(library(c).games, ['a', 's']);
});

test('with its games all gone, the Library shows everything again', () => {
  const c = launcher({ installed: ['a', 'b'], colls: { Zelda: ['x'] }, filter: 'c:Zelda' });
  assert.deepEqual(library(c).games, ['a', 'b']);
});

test('the window puts a game in the ticked ones and a new one, and takes it out of the rest', async () => {
  const c = launcher({ installed: ['a', 'b'], colls: { Old: ['a', 'b'], Zelda: ['b'] } });
  await press(c, () => c.collectionsModal('a'), 'yes', { ticked: ['Zelda'], typed: ' New ' });
  assert.deepEqual(kept(c), { Old: ['b'], Zelda: ['b', 'a'], New: ['a'] });
});

test('a collection goes with its last game, and a game that is uninstalled keeps its place', async () => {
  const c = launcher({ installed: ['a'], colls: { Alone: ['a'], Zelda: ['a', 'x'] } });
  await c.collect('a', []);
  assert.deepEqual(kept(c), { Zelda: ['x'] });
});

test('a new name keeps the games, and the filter that was picked', async () => {
  const c = launcher({ installed: ['a', 'b'], colls: { Zelda: ['a'] }, filter: 'c:Zelda' });
  await press(c, () => c.editCollection('Zelda'), 'yes', { typed: 'Hyrule' });
  assert.deepEqual([library(c).chips, library(c).games], [['Hyrule 1'], ['a']]);
});

test('when the new name can\'t be saved, the filter still goes with its collection', async () => {
  const c = launcher({ installed: ['a', 'b'], colls: { Zelda: ['a'] }, filter: 'c:Zelda' }), said = [];
  Object.assign(c, { settingsSaving: Promise.resolve(), invoke: async () => { throw new Error('disk full'); }, fail: (e) => said.push(e.message), applyEasySkip() {}, setClock() {}, renewSupport() {}, render: () => c.libFilterOk() });
  vm.runInContext(`${appFn('saveSettings')}\nsaveUi = ${appLine('saveUi').replace('const saveUi = ', '')}`, c);
  await press(c, () => c.editCollection('Zelda'), 'yes', { typed: 'Hyrule' });
  assert.deepEqual([library(c).chips, library(c).games, said], [['Hyrule 1'], ['a'], ['disk full']]);
});

test('the name of another collection puts the two together', async () => {
  const c = launcher({ installed: ['a', 'b'], colls: { Zelda: ['a', 'b'], Hyrule: ['b'] } });
  await press(c, () => c.editCollection('Zelda'), 'yes', { typed: 'Hyrule' });
  assert.deepEqual(kept(c), { Hyrule: ['b', 'a'] });
});

test('deleting a collection leaves the others', async () => {
  const c = launcher({ installed: ['a'], colls: { Zelda: ['a'], Racing: ['a'] } });
  await press(c, () => c.editCollection('Zelda'), 'del', { typed: 'Zelda' });
  assert.deepEqual(kept(c), { Racing: ['a'] });
});

test('games of the Library can go in one, a recomp of several games by its games', () => {
  const c = launcher({ installed: ['pack', 'pack--one'], saved: ['s'], packs: ['pack'] });
  assert.deepEqual(['pack', 'pack--one', 's', 'other'].map((id) => vm.runInContext('canCollect', c)(id)), [false, true, true, false]);
});

// Big Picture's Library over the same launcher. A sheet that opens is kept in TV.sheet.
function bigPicture(about) {
  const c = launcher(about);
  Object.assign(c, {
    TV: {}, window: {}, backdrop: () => '', bar: () => '', region: String, draw: () => {}, setScroll: () => {},
    libView: (list) => list.map((a) => a.id).join(' '), hints: (list) => `|${list.map(([k, l]) => `${k}: ${l}`).join(', ')}`,
    sheet: (title, items) => { c.TV.sheet = items; },
  });
  const code = [inLine(tv, 'installed'), inLine(tv, 'inColl'), ...['pickColl', 'gameColls', 'pageLibrary'].map((name) => inFn(tv, name))];
  vm.runInContext(code.join('\n'), c);
  c.pick = (label) => c.TV.sheet.find((x) => x.label === label).run();
  return c;
}
const rows = (c) => [...c.TV.sheet].map((x) => (x.icon === 'check' ? `${x.label} ✓` : x.label));

test('Big Picture: Y picks the collection the Library shows', () => {
  const c = bigPicture({ installed: ['a', 'b'], saved: ['s'], colls: { Zelda: ['b', 's'] } });
  assert.match(c.pageLibrary(), /a b s\s+\|.*Y: Collections/);
  c.pickColl();
  assert.deepEqual(rows(c), ['All Games ✓', 'Zelda']);
  c.pick('Zelda');
  assert.match(c.pageLibrary(), /^\s*b s\s+\|.*Y: Collection: Zelda/);
});

test('Big Picture: with no collection there is nothing for Y to pick', () => {
  assert.doesNotMatch(bigPicture({ installed: ['a'] }).pageLibrary(), /Y:/);
});

test('Big Picture: a game goes in and out of a collection from its Options', async () => {
  const c = bigPicture({ installed: ['a', 'b'], colls: { Zelda: ['b'] } });
  c.gameColls('a');
  await c.pick('Zelda');
  assert.deepEqual(rows(c), ['Zelda ✓', 'New Collection']);
  await c.pick('Zelda');
  assert.deepEqual(kept(c), { Zelda: ['b'] });
});

test('Big Picture: a new collection takes the name typed, with capitals', async () => {
  const c = bigPicture({ installed: ['a'] });
  c.window.tvType = async () => 'my zelda games';
  c.gameColls('a');
  await c.pick('New Collection');
  assert.deepEqual(kept(c), { 'My Zelda Games': ['a'] });
});

test('a phone: the collection picked shows only its games', () => {
  const c = launcher({ installed: ['a', 'b'], saved: ['s', 't'], colls: { Zelda: ['b', 's'] } });
  Object.assign(c, {
    P: { coll: 'Zelda' }, mineList: () => ['a', 'b'].map(c.byId), savedHere: () => ['s', 't'].map(c.byId), pref: { libview: () => 'list' },
    ic: () => '', lrow: (a) => `<i data-game="${a.id}"></i>`, libLine: () => '', isBusy: () => false,
  });
  vm.runInContext(inFn(phone, 'paneGames'), c);
  const html = c.paneGames();
  assert.deepEqual([...html.matchAll(/data-game="([^"]+)"/g)].map((m) => m[1]), ['b', 's']);
  assert.match(html, /<b>Zelda <span>1<\/span><\/b>/);
});
