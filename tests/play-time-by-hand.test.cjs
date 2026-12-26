// Set Play Time (#1344): the player's own number for a game the launcher counted wrong. It's only
// shown: what the launcher counted stays as it is, and only that goes to the account.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const games = read('ui/games.js'), app = read('ui/app.js');
const fn = (src, name) => src.match(new RegExp(`^(?:async )?function ${name}\\([^]*?^}`, 'm'))[0];
const HOUR = 3600;

// Two recomps of one original game, and the core's answers. `typed`: what's typed in Big Picture.
function world(typed) {
  const first = { id: 'hopper', title: 'hop' }, second = { id: 'skipper', title: 'hop' };
  const c = {
    first, second, toasts: [], asked: [], window: {}, document: { body: { classList: { contains: () => true } } },
    S: { library: { hopper: { id: 'hopper', name: 'Hopper', played_secs: 2 * HOUR, last_played: 100 }, skipper: { id: 'skipper', name: 'Skipper', played_secs: HOUR, last_played: 50 } }, gameSets: {}, running: new Set(), settings: { ui: {} } },
    t: (s) => s, tf: (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => v[k]), toast: (s) => c.toasts.push(s), render() {},
    index: () => ({ titles: new Map([['hop', { every: [first, second] }]]) }),
    saveUi: async (patch) => { Object.assign(c.S.settings.ui, patch); },
  };
  vm.createContext(c);
  vm.runInContext(`${games}\n${fn(app, 'hasOwnPlaytime')}\n${fn(app, 'typedTime')}\n${fn(app, 'setPlaytime')}`, c);
  c.window.tvType = async (opt) => { c.asked.push(opt.start); return typed; };
  return c;
}
const shown = (c, id) => c.recompPlaytime(id).played_secs;

test('the time the player types is what a game shows', async () => {
  const c = world('12:30');
  await c.setPlaytime('hopper');
  assert.deepEqual(c.asked, ['2:00']);
  assert.equal(shown(c, 'hopper'), 12.5 * HOUR);
  assert.equal(c.S.library.hopper.played_secs, 2 * HOUR, 'the counted time stays');
});

test('what is played after that adds to it', async () => {
  const c = world('12');
  await c.setPlaytime('hopper');
  c.S.library.hopper.played_secs += HOUR;
  assert.equal(shown(c, 'hopper'), 13 * HOUR);
});

test('a time that is too long can be made shorter, and set again', async () => {
  const c = world('0:30');
  await c.setPlaytime('hopper');
  assert.equal(shown(c, 'hopper'), HOUR / 2);
  await c.setPlaytime('hopper');
  assert.equal(shown(c, 'hopper'), HOUR / 2);
});

test('signed in, the number is for the total over all PCs', async () => {
  const c = world('10');
  c.S.cloudPlay = { games: { hopper: { secs: 5 * HOUR, last: 100 } }, titles: { hop: { secs: 6 * HOUR, last: 100 } } };
  await c.setPlaytime('hopper');
  assert.equal(shown(c, 'hopper'), 10 * HOUR);
  assert.equal(c.gamePlaytime(c.first).played_secs, 11 * HOUR, 'the original game, with its other recomp');
});

test('a game of a recomp with several moves its recomp\'s time too', async () => {
  const c = world('3');
  c.S.library.bundle = { id: 'bundle', name: 'Bundle', played_secs: 2 * HOUR, last_played: 9 };
  c.S.library['bundle--one'] = { id: 'bundle--one', name: 'One', played_secs: HOUR, last_played: 9 };
  await c.setPlaytime('bundle--one');
  assert.equal(shown(c, 'bundle--one'), 3 * HOUR);
  assert.equal(shown(c, 'bundle'), 4 * HOUR);
});

test('anything that is not a time is said and changes nothing', async () => {
  const c = world('ten');
  await c.setPlaytime('hopper');
  assert.deepEqual(c.toasts, ['Type it as hours and minutes, like 12:30.']);
  assert.equal(shown(c, 'hopper'), 2 * HOUR);
});

test('hours and minutes, or hours alone', () => {
  const { typedTime } = world();
  assert.equal(typedTime(' 1:05 '), 3900);
  assert.equal(typedTime('40'), 40 * HOUR);
  for (const bad of ['', '1:75', '-3', '1.5']) assert.equal(typedTime(bad), null, bad);
});

test('a reset takes the number away, and a switch to another version takes it along', async () => {
  const c = world('12');
  await c.setPlaytime('hopper');
  await c.moveHandTime('hopper', 'skipper');
  assert.equal(shown(c, 'hopper'), 2 * HOUR);
  assert.equal(shown(c, 'skipper'), 11 * HOUR);
  await c.moveHandTime('skipper');
  assert.equal(shown(c, 'skipper'), HOUR);
});

test('Reset Play Time takes it away', () => {
  assert.match(fn(app, 'resetPlaytime'), /invoke\('playtime_reset'[^]*?await moveHandTime\(id\);/);
});
