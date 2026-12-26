// #1557: with Only Download Updates on, an update that starts on its own stops once it's downloaded,
// and waits for the player's Update.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8').replace(/\r\n/g, '\n');
const fn = (name) => app.match(new RegExp(`^(?:async )?function ${name}\\([^]*?^}`, 'm'))[0];
const installEvent = app.match(/^onInstall\(\(\{ payload: p \}\) => \{[^]*?^\}\);/m)[0];
const plain = (x) => JSON.parse(JSON.stringify(x));

// The update check with "example" on v1 and v2 out, up to what the core is asked for.
function launcher(settings, downloaded = '') {
  const S = {
    settings: { ui: {}, ...settings }, library: { example: { name: 'Example', tag: 'v1', downloaded } }, updates: {}, updStopped: {},
    jobs: {}, recent: [], running: new Set(), uninstalling: new Set(), afterUpd: new Set(), updStarting: new Set(), view: 'library',
  };
  const installs = [], toasts = [];
  let ended;
  const c = vm.createContext({
    S, updateCheckRevision: 0, window: {}, ENDED: {}, DLSPD: {}, console,
    document: { body: { classList: { contains: () => false } } },
    t: (s) => s, tf: (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]),
    parentId: (id) => id, subOf: () => null, gamesOf: () => [], hasGames: () => false, byId: (id) => ({ id, name: 'Example' }),
    badVersion: () => null, buildsAfterUpdate: () => false, autoUpdates: () => true,
    holdUpdates() {}, renderSide() {}, checkModUpdates() {}, render() {}, refreshState: async () => {}, modsFreeAgain() {}, pumpUpdates() {}, setTimeout() {},
    updatingLine: () => 'Updating', readyLine: () => 'Ready', fail: (e) => toasts.push(String(e)), toast: (m) => toasts.push(m),
    invoke: async (cmd, args) => (cmd === 'install' ? void installs.push(args) : { example: 'v2' }),
    onInstall: (f) => { ended = f; },
  });
  const code = ['checkUpdates', 'stillChecked', 'startInstall', 'updateGame', 'downloadUpdate', 'dlArgs', 'resumeDl'].map(fn).join('\n');
  vm.runInContext(code + '\n' + installEvent, c);
  return { c, S, installs, toasts, ended: (phase) => ended({ payload: { id: 'example', phase } }) };
}

test('an automatic update only downloads', async () => {
  const l = launcher({ updates_wait: true });
  await l.c.checkUpdates();
  assert.deepEqual(plain(l.installs), [{ id: 'example', dir: null, tag: 'v2', onlyDownload: true }]);
});

test('an automatic update installs with the switch off', async () => {
  const l = launcher({});
  await l.c.checkUpdates();
  assert.deepEqual(plain(l.installs), [{ id: 'example', dir: null, tag: 'v2', update: true }]);
});

test('an update that is downloaded waits, and is not downloaded again', async () => {
  const l = launcher({ updates_wait: true }, 'v2');
  await l.c.checkUpdates();
  assert.deepEqual(l.installs, []);
  assert.deepEqual(l.toasts, ['Ready']);
});

test('a newer update than the downloaded one is downloaded', async () => {
  const l = launcher({ updates_wait: true }, 'v1.5');
  await l.c.checkUpdates();
  assert.equal(l.installs.length, 1);
});

test('Update installs the one that waits', async () => {
  const l = launcher({ updates_wait: true }, 'v2');
  await l.c.checkUpdates();
  await l.c.updateGame('example');
  assert.deepEqual(plain(l.installs), [{ id: 'example', dir: null, tag: 'v2', update: true }]);
});

test('the player is told once the update is downloaded, and it stays on offer', async () => {
  const l = launcher({ updates_wait: true });
  await l.c.checkUpdates();
  l.ended('downloaded');
  assert.deepEqual(l.toasts, ['Example v2 is downloaded. Press Update to install it.']);
  assert.equal(l.S.updates.example, 'v2');
  assert.deepEqual(plain(l.S.jobs), {});
});

test('a cancelled download does not start again at the next check', async () => {
  const l = launcher({ updates_wait: true });
  await l.c.checkUpdates();
  l.ended('cancelled');
  await l.c.checkUpdates();
  assert.equal(l.installs.length, 1);
});
