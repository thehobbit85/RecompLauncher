const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (name) => fs.readFileSync(path.join(__dirname, '../ui', name), 'utf8');
const app = read('app.js');
const tv = read('tv.js');
const fn = (src, name, indent = '') => (src.match(new RegExp(`^${indent}(?:async )?function ${name}\\([^]*?^${indent}}`, 'm')) || [''])[0];
const LATER = /Screenshots come to Linux in a later build\./;

// Pages as this system draws them, with no screenshot taken yet.
function pages(os) {
  const lk = { ok: true, look: '', lines: 0, amount: 50, shot: null };
  const c = vm.createContext({
    S: { os, pictures: '/shots', allShots: [], shots: { g: [] }, shotsGame: '', looks: { g: lk }, uninstalling: new Set(), library: { g: { name: 'Game' } } },
    TV: {}, MI: {}, LOOK_NONE: { id: '', name: 'Original', blurb: '' }, LOADED: new Set(),
    Looks: { failed: () => false, defs: () => ({ looks: [] }) },
    t: (s) => s, tf: (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]), tn: String, esc: String, uniq: (a) => a, fmtNum: String,
    fileSrc: String, when: String, shotList: () => [], shotsWhere: (s) => s, shotsOf: () => [], steadyText: (texts) => texts[0], originName: () => '',
    loadBuilds() {}, staysInLibrary: () => true, manageUpdateRows: () => [], manageStartRows: () => [], manageFileRows: () => [],
    backdrop: () => '', gameBar: () => '', region: (s) => s, pageHead: (s, sub) => `${s}|${sub}`, hints: () => '', byId: () => null,
  });
  c.window = c;
  vm.runInContext(['noShotsHere', 'buttonGuide', 'pageShots', 'manageTab', 'looksTab'].map((n) => fn(app, n)).join('\n'), c);
  const out = {
    page: c.pageShots(), game: c.manageTab({ id: 'g' }), shaders: c.looksTab({ id: 'g' }),
    buttons: c.buttonGuide((n) => n).map((row) => row.join(' ')).join('\n'),
  };
  vm.runInContext(fn(tv, 'pageShots', '  '), c);
  out.bigPicture = c.pageShots(null);
  return out;
}

test('on Linux the Screenshots page says they come later, not which keys to press', () => {
  const { page, bigPicture } = pages('linux');
  assert.match(page, LATER);
  assert.doesNotMatch(page, /press F12/);
  assert.match(bigPicture, LATER);
  assert.doesNotMatch(bigPicture, /F12/);
});

test("on Linux a game's own page, its shaders and the buttons don't ask for F12 either", () => {
  const { game, shaders, buttons } = pages('linux');
  for (const html of [game, shaders, buttons.replace('Ctrl+F12', '')]) {
    assert.match(html, LATER);
    assert.doesNotMatch(html, /F12/);
  }
});

test('Windows still reads which keys take a screenshot', () => {
  const { page, game, shaders, buttons, bigPicture } = pages('windows');
  assert.match(page, /press F12 or View \+ RB/);
  assert.match(game, /press F12, or View \+ RB/);
  assert.match(shaders, /while you play \(F12\)/);
  assert.match(buttons, /F12 on a keyboard/);
  assert.match(bigPicture, /F12 on a keyboard/);
});

test('a Mac still says screenshots are not available there yet', () => {
  const { page, game, bigPicture } = pages('macos');
  for (const html of [page, game, bigPicture]) assert.match(html, /not available on Mac yet/);
});
