// The installed recomps as a list for another PC: what each line of an opened list says there, and
// what Install starts.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const adopt = fs.readFileSync(path.join(__dirname, '..', 'ui/adopt.js'), 'utf8');

const CATALOG = { skyracer: { name: 'SkyRacer' }, hopper: { name: 'Hopper' }, mazeway: { name: 'Mazeway' } };
const HERE = { there: true, checking: false, newest: true };

// Opens a list with these lines on a PC where the core answers `versions` about each of them.
async function openList(lines, versions, library = {}) {
  const box = { innerHTML: '', classList: { add() {} } };
  const seen = { asked: [], started: [], errors: [], closed: 0 };
  const el = { isConnected: true, listeners: {}, addEventListener(k, f) { this.listeners[k] = f; } };
  const t = (s) => s, tf = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
  const invoke = async (cmd, args) => {
    if (cmd === 'library_list_open') return lines;
    seen.asked.push(args.id);
    if (versions[args.id] instanceof Error) throw versions[args.id].message;
    return versions[args.id];
  };
  const c = {
    setTimeout() {}, window: {}, S: { library, settings: { library_dir: '/games' } }, t, tf, N_: t, invoke, esc: String, pic: () => '',
    tn: (n, one, many) => tf(n === 1 ? one : many, { n }), byId: (id) => CATALOG[id], $: () => box,
    morph: (to, html) => { to.innerHTML = html; }, fail: (e) => seen.errors.push(String(e)), pickFile: async () => '/downloads/list.json',
    modal: (html, onClick) => { el.press = (x) => onClick({ dataset: { x } }, () => { seen.closed++; }); return el; },
    startInstall: (...args) => { seen.started.push(args); },
  };
  vm.runInNewContext(adopt, c);
  await c.window.migrateAct('mig-list-open');
  const rows = () => box.innerHTML.split('class="adopt-row').slice(1);
  const row = (name) => rows().find((r) => r.includes(name));
  const tick = (i, checked) => el.listeners.change({ target: { dataset: { i: String(i) }, checked, matches: () => true } });
  return { seen, row, tick, press: el.press, html: () => box.innerHTML };
}

test('nothing installs before the player presses Install, then each one in the version of the list', async () => {
  const w = await openList([{ id: 'skyracer', repo: 'made/skyracer', tag: 'v1.2' }, { id: 'hopper', repo: 'made/hopper', tag: 'v3' }], { skyracer: HERE, hopper: HERE });
  assert.deepEqual(w.seen.started, []);
  assert.match(w.html(), /Install 2 recomps/);
  w.press('yes');
  assert.deepEqual(w.seen.started, [['skyracer', '/games', 'v1.2', false, true], ['hopper', '/games', 'v3', false, true]]);
  assert.equal(w.seen.closed, 1);
});

test('one that is unticked stays out', async () => {
  const w = await openList([{ id: 'skyracer', repo: 'made/skyracer', tag: 'v1.2' }, { id: 'hopper', repo: 'made/hopper', tag: 'v3' }], { skyracer: HERE, hopper: HERE });
  w.tick(0, false);
  w.press('yes');
  assert.deepEqual(w.seen.started.map((a) => a[0]), ['hopper']);
});

test('a version that is gone is said, and the newest one goes in its place', async () => {
  const w = await openList([{ id: 'skyracer', repo: 'made/skyracer', tag: 'v0.1' }], { skyracer: { there: false, checking: false, newest: true } });
  assert.match(w.row('SkyRacer'), /v0\.1 isn't available here, so you get the newest one\./);
  w.press('yes');
  assert.deepEqual(w.seen.started, [['skyracer', '/games', undefined, false, true]]);
});

test('with the versions of the list turned off, the newest of each goes in', async () => {
  const w = await openList([{ id: 'skyracer', repo: 'made/skyracer', tag: 'v1.2' }], { skyracer: HERE });
  w.press('same');
  w.press('yes');
  assert.deepEqual(w.seen.started, [['skyracer', '/games', undefined, false, true]]);
});

test('a version the store is still checking is only installed when the player ticks it', async () => {
  const w = await openList([{ id: 'skyracer', repo: 'made/skyracer', tag: 'v2' }], { skyracer: { there: true, checking: true, newest: true } });
  assert.match(w.row('SkyRacer'), /v2 · Still being checked/);
  assert.doesNotMatch(w.row('SkyRacer'), / checked>|" checked/);
  w.tick(0, true);
  w.press('yes');
  assert.deepEqual(w.seen.started, [['skyracer', '/games', 'v2', false, true]]);
});

test('what cannot be installed from the list says why and can\'t be ticked', async () => {
  const lines = [{ id: 'skyracer', repo: 'made/skyracer', tag: 'v1' }, { id: 'gh-made-other', repo: 'made/other', tag: 'v1' }, { id: 'hopper', repo: 'made/hopper', tag: 'v3' }, { id: 'mazeway', repo: 'made/mazeway', tag: 'v4' }];
  const w = await openList(lines, { hopper: { there: false, checking: false, newest: false }, mazeway: new Error('No connection') }, { skyracer: { id: 'skyracer' } });
  assert.match(w.row('SkyRacer'), /disabled[^]*Already in your Library/);
  assert.match(w.row('made/other'), /disabled[^]*Not in the Catalog/);
  assert.match(w.row('Hopper'), /disabled[^]*No build for your system/);
  assert.match(w.row('Mazeway'), /disabled[^]*No connection/);
  // Only a recomp of the Catalog that isn't here yet is asked about.
  assert.deepEqual(w.seen.asked, ['hopper', 'mazeway']);
  w.press('yes');
  assert.deepEqual(w.seen.started, []);
});

test('the page of Bring Your Games draws, with the list under it', () => {
  const t = (s) => s;
  const c = { S: { library: {} }, t, N_: t, esc: String, setTimeout() {} };
  // As in the page, where a script's own functions are the window's too.
  c.window = c;
  vm.runInNewContext(adopt, c);
  const page = c.window.migratePage((title, body) => `<h3>${title}</h3>${body}`);
  assert.match(page, /<h3>Bring Your Games<\/h3>[^]*data-act="mig-scan"[^]*<h3>Your Recomps as a List<\/h3>[^]*data-act="mig-list-open"/);
});
