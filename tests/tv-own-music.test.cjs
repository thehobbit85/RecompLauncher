// Background Music (#894): a file of the player's own, looped in Big Picture while no game runs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const tv = read('ui/tv.js');
const music = tv.slice(tv.indexOf('  // ---------- background music ----------'), tv.indexOf('  // ---------- the screensaver ----------'));
const tick = () => new Promise((r) => setImmediate(r));

// Big Picture's Home, with `file` picked. `fails`: the core can't read it.
function page({ file = '/songs/calm.MP3', fails = false, picked = null } = {}) {
  const seen = { played: 0, freed: 0, toasts: [], blobs: [], filters: null };
  class Sound {
    constructor(src) { this.src = src; this.paused = true; seen.el = this; }
    async play() { this.paused = false; seen.played++; }
    pause() { this.paused = true; }
  }
  const c = {
    seen, front: true, TV: { on: true, booting: false }, S: { settings: { ui: { tv_music: file } }, running: new Set(), away: false },
    android: () => false, windowInFront: () => c.front, t: (s) => s, toast: (s) => seen.toasts.push(s), fail: (e) => seen.toasts.push(String(e)),
    setInterval() {}, Audio: Sound, Blob: class { constructor(parts, { type }) { seen.blobs.push(type); } }, Uint8Array,
    URL: { createObjectURL: () => 'blob:song', revokeObjectURL: () => seen.freed++ },
    invoke: async () => { if (fails) throw 'That music file isn\'t there any more.'; return new ArrayBuffer(4); },
    pickFile: async (o) => { seen.filters = o.filters; return picked; },
    saveUi: async (patch) => { Object.assign(c.S.settings.ui, patch); },
  };
  vm.createContext(c);
  vm.runInContext(`${music}; Object.assign(this, { tvMusic, musicPick });`, c);
  // One second passes: the core is asked, and what it read starts.
  c.second = async () => { c.tvMusic(); await tick(); };
  return c;
}

test('the picked file plays from the start of Big Picture, quietly and over again', async () => {
  const c = page();
  await c.second();
  assert.equal(c.seen.el.paused, false);
  assert.deepEqual([c.seen.el.src, c.seen.el.loop, c.seen.blobs[0]], ['blob:song', true, 'audio/mpeg']);
  assert.ok(c.seen.el.volume < 0.5);
  await c.second();
  assert.equal(c.seen.played, 1, 'it isn\'t started again while it plays');
});

const QUIET = {
  'a game runs': (c, on) => (on ? c.S.running.add('hopper') : c.S.running.clear()),
  'another window is in front': (c, on) => { c.front = !on; },
  'the launcher is in the tray': (c, on) => { c.S.away = on; },
};
for (const [when, set] of Object.entries(QUIET)) {
  test(`it's quiet while ${when}, and goes on after`, async () => {
    const c = page();
    await c.second();
    set(c, true);
    await c.second();
    assert.equal(c.seen.el.paused, true);
    set(c, false);
    await c.second();
    assert.equal(c.seen.el.paused, false);
    assert.equal(c.seen.blobs.length, 1, 'the same file, not read again');
  });
}

test('it waits for the start-up, and Big Picture closing lets it go', async () => {
  const c = page();
  c.TV.booting = true;
  await c.second();
  assert.equal(c.seen.played, 0);
  c.TV.booting = false;
  await c.second();
  c.TV.on = false;
  await c.second();
  assert.equal(c.seen.el.paused, true);
  assert.equal(c.seen.freed, 1);
});

test('without a file nothing is read', async () => {
  const c = page({ file: '' });
  await c.second();
  assert.equal(c.seen.el, undefined);
});

test('a file that is gone is said once', async () => {
  const c = page({ fails: true });
  await c.second();
  await c.second();
  assert.deepEqual(c.seen.toasts, ['That music file isn\'t there any more.']);
});

test('turning it on asks for a music file, and turning it off forgets it', async () => {
  const c = page({ file: '', picked: '/songs/calm.ogg' });
  await c.musicPick();
  assert.equal(c.S.settings.ui.tv_music, '/songs/calm.ogg');
  assert.ok(c.seen.filters[0].extensions.includes('mp3'));
  await c.musicPick();
  assert.equal(c.S.settings.ui.tv_music, '');
});

test('the window may play a sound from a blob: address', () => {
  const { csp } = JSON.parse(read('src-tauri/tauri.conf.json')).app.security;
  assert.match(csp, /media-src 'self' blob:;/);
});
