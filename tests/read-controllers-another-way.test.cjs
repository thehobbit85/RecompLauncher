const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (name) => fs.readFileSync(path.join(__dirname, '../ui', name), 'utf8');
const fn = (src, indent) => src.match(new RegExp(`^${indent}function pageSettings\\([^]*?^${indent}}`, 'm'))[0];

// Settings as the desktop draws Controllers, or Big Picture its whole page.
function settings(file, os, pad_window) {
  const c = vm.createContext({
    S: { os, settings: { pad_window }, libs: [], library: {}, owned: {}, pads: [], setTab: 'pads', view: 'settings' },
    t: (s) => s, N_: (s) => s, tc: (s) => s, esc: String, tf: (s) => s,
    SET_SECTIONS: [['pads', 'Controllers']], SET_ICONS: {}, okMark: () => '', buttonGuide: () => [], ownedGames: () => [],
    backdrop: () => '', bar: () => '', region: (s) => s, pageHead: (s) => s, homePinned: () => false, langName: () => 'English',
    svg: () => '', hints: () => '', HEART: '', clockRow: () => '', hideNameItem: () => '', sponsAccountOff: () => false,
    monitorPicked: () => null, monitorName: () => '', touchHere: () => false,
  });
  c.window = c;
  vm.runInContext(fn(read(file), file === 'tv.js' ? '  ' : ''), c);
  return c.pageSettings();
}

test('Controllers has the switch on Windows, off until the player turns it on', () => {
  assert.match(settings('app.js', 'windows'), /aria-checked="false" aria-label="Read Controllers Another Way" data-act="toggle" data-k="pad_window"/);
  assert.match(settings('app.js', 'windows', true), /aria-checked="true" aria-label="Read Controllers Another Way"/);
});

test('Big Picture has it too', () => {
  assert.match(settings('tv.js', 'windows'), /data-toggle="pad_window" data-sw="0"><span class="k">Read Controllers Another Way/);
  assert.match(settings('tv.js', 'windows', true), /data-toggle="pad_window" data-sw="1"/);
});

test('it is not there on Linux, Mac or Android, where the window reads what SDL doesn\'t or has no reading of its own', () => {
  for (const os of ['linux', 'macos']) assert.doesNotMatch(settings('app.js', os), /pad_window/, os);
  for (const os of ['linux', 'macos', 'android']) assert.doesNotMatch(settings('tv.js', os), /pad_window/, os);
});
