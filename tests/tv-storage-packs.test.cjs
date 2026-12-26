// Big Picture's Storage: one row per install. A recomp with several games is one folder on the
// drive, so it's one row with that folder's size, not a row per game that has none.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ui = (f) => fs.readFileSync(path.join(__dirname, '../ui', f), 'utf8');
const tv = ui('tv.js'), app = ui('app.js');
const pageStorage = tv.match(/^  function pageStorage\([^]*?^  }/m)[0];
const installed = tv.match(/^  const installed = .*$/m)[0];
const libApp = app.match(/^const libApp = .*$/m)[0];

function storage() {
  const c = vm.createContext({
    window: {}, media: String, thumbOf: String, origAttr: () => '', esc: String, t: (s) => s,
    tf: (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]), fmtB: (n) => `${n / 1e9} GB`,
    byId: () => null, backdrop: () => '', gameBar: () => '', region: (h) => h, hints: () => '',
    pageHead: (title, sub) => `<h1>${title}</h1><p>${sub}</p>`,
    S: {
      os: 'windows', settings: { ui: {} }, subs: {},
      library: {
        trio: { id: 'trio', name: 'Trio', path: '/games/trio', games: {} },
        solo: { id: 'solo', name: 'Solo', path: '/games/solo' },
      },
      gameSets: { trio: { games: [{ id: 'one', name: 'One' }, { id: 'two', name: 'Two' }, { id: 'three', name: 'Three' }] } },
    },
    TV: { on: true, view: 'storage', sizes: { sizes: { trio: 6e9, solo: 2e9 }, drives: [] } },
  });
  vm.runInContext(`${ui('games.js')}\n${libApp}\n${installed}\n${pageStorage}\nexpandLib();`, c);
  return c.pageStorage();
}
const rows = (html) => [...html.matchAll(/data-id="([^"]+)".*?<b>([^<]*)<\/b>/g)].map((m) => [m[1], m[2]]);

test('a recomp with several games is one row with the room its folder takes', () => {
  assert.deepEqual(rows(storage()), [['trio', '6 GB'], ['solo', '2 GB']]);
});

test('the total counts that folder, once', () => {
  assert.match(storage(), /Your games take 8 GB/);
});
