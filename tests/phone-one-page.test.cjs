// Settings, Appearance: Pages Side by Side. Off, an open foldable or a tablet shows one page at a
// time, as a phone does.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const phone = fs.readFileSync(path.join(__dirname, '..', 'ui/phone.js'), 'utf8');
const fn = (name) => phone.match(new RegExp(`^ {2}(?:async )?function ${name}\\([^]*?^ {2}}$`, 'm'))[0];
const pref = phone.match(/^ {2}const pref = \{[^]*?^ {2}\};$/m)[0];

// A screen this wide and high, with these settings.
function screen(innerWidth, innerHeight, ui = {}, folds = 0) {
  const c = vm.createContext({
    innerWidth, innerHeight, window: {}, ui: () => ui, TABS: {}, TABS_FIRST: [], SORTS: [],
    sizeKey: () => 'm', weakPhone: () => false, bp: null, edges: { foldTop: 0, foldBottom: 0, folds }, P: { panes: 1, stack: [] },
  });
  vm.runInContext(`${pref}\n${fn('paneCount')}\n${fn('layout')}`, c);
  return c;
}
const pages = (c) => { vm.runInContext('layout()', c); return c.P.panes; };

test('a tablet shows two pages side by side until the player turns that off', () => {
  assert.equal(pages(screen(800, 1200)), 2);
  assert.equal(pages(screen(800, 1200, { phone_panes: false })), 1);
});

test('off, a TriFold opened all the way shows one page too', () => {
  assert.equal(pages(screen(1200, 900, {}, 2)), 3);
  assert.equal(pages(screen(1200, 900, { phone_panes: false }, 2)), 1);
});

test('the switch shows only on a screen with room for more than one page', () => {
  const row = (width) => {
    const c = screen(width, 1200);
    Object.assign(c, {
      S: { library: {} }, LANGS: [], SET_GROUPS: [{ k: 'look', title: '', line: '' }], SIZE_LABELS: [], SIZE_KEYS: [], THEMES: [],
      t: (s) => s, tc: (s) => s, tf: (s) => s, esc: (s) => s, seg: () => '', sw: (k) => `[${k}]`, subHead: () => '', appOf: () => null,
    });
    return vm.runInContext(`${fn('setGroupHTML')}\nsetGroupHTML('look')`, c).includes('[panes]');
  };
  assert.equal(row(800), true);
  assert.equal(row(412), false);
});

test('turned off, the game beside the list closes instead of covering Settings', async () => {
  const ui = {}, c = screen(800, 1200, ui);
  pages(c);
  c.P.stack = ['a'];
  Object.assign(c, {
    buzz: () => {}, save: async (k, v) => { ui[k] = v; }, fit: () => vm.runInContext('layout()', c),
    closeGame: (slide, force) => { if (force) c.P.stack = []; },
    button: { dataset: { sw: 'panes' }, getAttribute: () => 'true', setAttribute: () => {} },
  });
  await vm.runInContext(`${fn('flip')}\nflip(button)`, c);
  assert.equal(c.P.panes, 1);
  assert.deepEqual([...c.P.stack], []);
});
