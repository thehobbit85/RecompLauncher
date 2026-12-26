// The desktop Library as a list: a third view after covers and wide tiles, on the same button.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8');
const fn = (name) => app.match(new RegExp(`^function ${name}\\([^]*?^}`, 'm'))[0];
const line = (name) => (app.match(new RegExp(`^const ${name} = .*$`, 'm')) || [''])[0];
const press = app.match(/^ {4}case 'libview': \{[^]*?^ {4}\}$/m)[0];

// A class list and the few things the button's code does to an element.
const element = () => { const on = new Set(); return { on, dataset: {}, classList: { toggle: (k, v) => (v ? on.add(k) : on.delete(k)) }, animate() {} }; };

// The real button, tiles and Library grid, with one installed game.
function library() {
  const a = { id: 'example', name: 'Example', cover: '' }, g = { id: 'example', tag: 'v1.2', last_played: 5 };
  const grid = element(), button = element(), control = element();
  button.parentElement = control;
  const c = vm.createContext({
    S: { library: { example: g }, owned: {}, jobs: {}, updates: {}, running: new Set(), uninstalling: new Set(), settings: { ui: {} } }, devicePixelRatio: 1,
    t: (s) => s, tf: (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => v[k]), tn: (n, one) => one,
    parentId: (id) => id, forOS: () => true, isSaved: () => false, savedSoon: () => false, needsSetup: () => false, setupDone: () => true, replacedBy: () => '', ago: () => 'yesterday',
    libList: () => [{ g, a, n: 1 }], favMark: () => '', verText: String,
    packWall: () => [], packFour: () => '', gridOf: () => '', logoOf: () => '', pic: () => '', thumbOf: String, media: String, cssUrl: String,
    verGroup: () => null, easyTag: () => false, coverLabel: () => '', coverLabelPush: () => '',
    newConId: () => 'c', consoleLine: () => '', tileBasedOn: () => '', devOf: () => null, osMarks: () => '', shownName: () => a.name, shortName: String, PLAY: '', DOWN: '', PLUS: '',
    saveUi: () => {}, evenGrids: () => {}, fitTitles: () => {}, render: () => {}, $: (q) => (q === '#llist' ? grid : button),
  });
  vm.runInContext(['esc', 'libTile', 'libWide', 'libRows', 'libViewBtn', 'VIEW_COVERS', 'VIEW_WIDE', 'VIEW_LIST', 'tileThumb', 'showVer'].map(line).join('\n'), c);
  vm.runInContext(['status', 'poster', 'tile', 'libraryGrid'].map(fn).join('\n'), c);
  return { c, grid, button, control, html: () => vm.runInContext('libraryGrid()', c), press: () => vm.runInContext(`(() => { switch ('libview') { ${press} } })()`, c) };
}
const view = (l) => l.c.S.settings.ui.lib_view;

test('the view button goes from covers to wide tiles to the list and back', () => {
  const l = library(), seen = [];
  for (let i = 0; i < 3; i++) { l.press(); seen.push(view(l)); }
  assert.deepEqual(seen, ['wide', 'list', '']);
});

test('the list has a row for each game, with its version, when it was played and Play', () => {
  const l = library();
  assert.doesNotMatch(l.html(), /v1\.2/);
  l.press(); l.press();
  assert.match(l.html(), /class="grid compact rows"/);
  assert.match(l.html(), />Example<[^]*v1\.2[^]*Played yesterday[^]*data-act="play"/);
});

test('the button says what the next press shows', () => {
  const l = library(), says = [];
  for (let i = 0; i < 3; i++) { l.press(); says.push(l.button.title); }
  assert.deepEqual(says, ['Show a list', 'Show covers', 'Show wide tiles']);
});

test('the size slider goes while the list shows: its rows have one size', () => {
  const l = library();
  l.press(); l.press();
  assert.equal(l.control.on.has('rows'), true);
  l.press();
  assert.equal(l.control.on.has('rows'), false);
});

// How a row looks, by the style sheet's own rules.
const css = fs.readFileSync(path.join(__dirname, '../ui/app.css'), 'utf8');
const rule = (sel) => (css.split('\n').find((l) => l.startsWith(sel + '{')) || '').slice(sel.length);

test('a row\'s name begins beside its picture, in Arabic too', () => {
  assert.match(rule('#llist .rows .t'), /text-align:start/);
});

test('Update and Playing are small on a row\'s small picture', () => {
  assert.match(rule('#llist .rows .badge:not(.fav)'), /height:17px/);
});
