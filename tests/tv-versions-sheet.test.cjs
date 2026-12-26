// Big Picture's list of a game's versions: each line says what the core says of that release.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '../ui', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js'), tv = read('tv.js');
const fn = (src, name) => src.match(new RegExp(`^( *)(?:async )?function ${name}\\([^]*?^\\1}`, 'm'))[0];

// The lines of the list for game g with `tag` installed.
async function linesOf(versions, tag) {
  let lines;
  const c = vm.createContext({
    S: { library: { g: { tag } } }, t: (s) => s, date: (d) => d,
    scanTag: () => '', haveFile: () => ({}), nextFile: () => ({}), startInstall: () => {},
    invoke: async () => versions, sheet: (_, items) => { lines = items.map((x) => x.sub); },
  });
  vm.runInContext([app.match(/^const relKey = .*$/m)[0], fn(app, 'shownRels'), fn(tv, 'versionsSheet')].join('\n'), c);
  await c.versionsSheet('g');
  return lines;
}

const release = (tag, more) => ({ tag, name: tag, date: 'today', pre: false, newest: false, checking: false, ...more });

test('a release the store has not let out says so', async () => {
  const lines = await linesOf([release('v3', { newest: true, checking: true }), release('v2'), release('v1')], 'v1');
  assert.deepEqual(lines, ['v3 · the newest · Still being checked · today', 'v2 · today', 'v1 · installed · today']);
});

test('the installed release only says that it is installed', async () => {
  const lines = await linesOf([release('v3', { checking: true }), release('v2')], 'v3');
  assert.equal(lines[0], 'v3 · installed · today');
});
