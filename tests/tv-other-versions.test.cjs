'use strict';
// #1838: Big Picture's list of a game's versions says which ones are pre-releases, and always has the
// newest stable release and the installed one, as the desktop's Versions list does.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (f) => fs.readFileSync(path.join(__dirname, '../ui', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js'), tv = read('tv.js');
const fn = (src, name) => src.match(new RegExp(`^( *)(?:async )?function ${name}\\([^]*?^\\1}`, 'm'))[0] + '\n';

// The title and the lines of the list for game g with `tag` installed.
async function sheetOf(versions, tag) {
  let title, lines;
  const c = vm.createContext({
    S: { library: { g: { tag } } }, t: (s) => s, date: () => 'today', toast: () => {},
    scanTag: () => '', haveFile: () => ({}), nextFile: () => ({}), startInstall: () => {},
    invoke: async () => versions, sheet: (name, items) => { title = name; lines = items.map((x) => x.sub); },
  });
  vm.runInContext(app.match(/^const relKey = .*$/m)[0] + '\n' + fn(app, 'shownRels') + fn(tv, 'versionsSheet'), c);
  await c.versionsSheet('g');
  return { title, lines };
}
const version = (tag, more) => ({ tag, name: tag, date: '', pre: false, newest: false, ...more });
const nightlies = Array.from({ length: 20 }, (_, i) => version(`nightly-${20 - i}`, { pre: true }));

test('a pre-release says that it is one', async () => {
  const { lines } = await sheetOf([version('beta-3', { pre: true }), version('beta-2', { newest: true })], 'beta-2');
  assert.deepEqual(lines, ['beta-3 · Pre-release · today', 'beta-2 · the newest · installed · today']);
});

test('the newest stable release is in the list below any number of pre-releases', async () => {
  const { lines } = await sheetOf([...nightlies, version('v2', { newest: true }), version('v1')], 'nightly-20');
  assert.equal(lines.length, 9);
  assert.equal(lines.at(-1), 'v2 · the newest · today');
});

test('the installed release is in the list however old it is', async () => {
  const { lines } = await sheetOf([...nightlies, version('v2', { newest: true }), version('v1')], 'v1');
  assert.deepEqual(lines.slice(-2), ['v2 · the newest · today', 'v1 · installed · today']);
});

test('the menu calls the list what it is called itself', async () => {
  const { title } = await sheetOf([version('v1')], 'v1');
  const item = tv.split('\n').find((l) => l.includes('run: () => versionsSheet(id)'));
  const label = vm.runInNewContext(`(${item.trim().replace(/,$/, '')}).label`, { t: (s) => s });
  assert.equal(label, title);
});
