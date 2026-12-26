// Share Saves Between Versions sat on a version it can't do anything for: one whose saves are in
// several places, or a pattern of files. The core says whether it can (saves_info's `shareable`).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const account = read('ui/account.js'), tv = read('ui/tv.js');
const line = (name) => account.match(new RegExp(`^const ${name} = .*$`, 'm'))[0];
const SWITCH = /role="switch"[^>]*aria-checked/;
const CANT = /This version's saves can't be shared/;

// Both screens' settings, for a game with two versions whose saves the core answered `info` about.
const context = (info) => vm.createContext({
  N_: (x) => x, t: (x) => x, esc: (x) => String(x), window: {},
  saveShareTitle: () => 'hopper', saveShareOn: () => true,
  S: { library: {}, running: new Set() }, TV: { saves: { g: info } },
  libAppOf: () => ({ name: 'Hopper' }), tf: (x) => x, svg: () => '', backdrop: () => '', gameBar: () => '',
  pageHead: () => '', region: (x) => x, hints: () => '', saveHistory: () => [], historyShown: () => [],
  historyToggle: () => null, savesStatusItem: () => '', savesUnknownItem: () => '', savesSpotItem: () => '', leftOutText: () => '',
  overrideOn: () => false, SAVES_UNKNOWN: '',
});
const texts = ['SHARE_SAVES', 'SHARE_SAVES_HELP', 'SHARE_SAVES_CANT', 'savesUnknown'].map(line).join('\n');

function desktop(info) {
  const card = account.match(/^function savesSettingsCard\([^]*?^}/m)[0];
  return vm.runInContext(`${texts}\n${card}\nsavesSettingsCard('g', info)`, Object.assign(context(info), { info }));
}
function bigPicture(info) {
  const page = tv.match(/^  function pageGameSaves\([^]*?^  }/m)[0];
  return vm.runInContext(`${texts}\nwindow.savesUnknown = savesUnknown;\n${page}\npageGameSaves('g')`, context(info));
}
const spot = { template: '{install}/saves', path: '/saves', from: 'developer', exists: true };

for (const [name, screen] of [['the Saves tab', desktop], ['Big Picture', bigPicture]]) {
  test(`${name} has the switch for a version whose saves can be shared`, () => {
    const html = screen({ spots: [spot], local: [], shareable: true });
    assert.match(html, SWITCH);
    assert.doesNotMatch(html, CANT);
  });

  test(`${name} says so in place of the switch for one whose saves can't be`, () => {
    const html = screen({ spots: [spot, spot], local: [], shareable: false });
    assert.doesNotMatch(html, SWITCH);
    assert.match(html, CANT);
  });
}

test('Big Picture says nothing about sharing until a save folder is known', () => {
  const html = bigPicture({ spots: [], local: [], shareable: false });
  assert.doesNotMatch(html, SWITCH);
  assert.doesNotMatch(html, CANT);
});
