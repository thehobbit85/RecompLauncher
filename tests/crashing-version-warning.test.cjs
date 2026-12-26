// The site found a version crashing for a lot of players: the game's page says so by Play on every
// screen (the desktop, Big Picture, the phone and the phone's own Big Picture), with the version to
// go back to. The real pages of app.js, tv.js and phone.js, with stand-ins for the rest on them.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (f) => fs.readFileSync(path.join(__dirname, '../ui', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js'), tv = read('tv.js'), phone = read('phone.js');
const top = (name) => (app.match(new RegExp(`^(?:const ${name} = .*$|function ${name}\\([^]*?^})`, 'm')) || [''])[0];
// A piece of tv.js or phone.js, or nothing when it isn't there.
const inner = (src, name) => (src.match(new RegExp(`^  (?:async )?function ${name}\\([^]*?^  }`, 'm')) || [''])[0];

const none = () => '';
const names = (list, value) => Object.fromEntries(list.map((name) => [name, value]));
// Everything else on a page draws nothing: a name the page asks for that isn't there answers ''.
function draw(c, call) {
  for (;;) {
    try { return call(); } catch (e) {
      const gap = /^(\w+) is not defined$/.exec(e.message);
      if (!gap) throw e;
      c[gap[1]] = none;
    }
  }
}
function context({ tag = 'v2', prev = 'v1', update, os = 'windows' }) {
  return vm.createContext({
    S: {
      os, library: { port: { id: 'port', tag, prev_tag: prev } }, updates: update ? { port: update } : {}, held: {}, rels: {}, account: null,
      shots: { port: [] }, mods: { port: 'loading' }, info: { port: 'loading' }, setup: { port: 'loading' }, settings: { ui: {} },
    },
    t: (s) => s, N_: (s) => s, tn: (n, one) => one, esc: String, GENRES: {}, parentId: (id) => id,
    tf: (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]),
  });
}
const shared = ['verKey', 'badVersion', 'badNews', 'badNote'].map(top).join('\n');

function desktop(a, c) {
  vm.runInContext(shared, c);
  return c.badNote(a);
}
function bigPicture(a, c) {
  Object.assign(c, names(['readyRows', 'tagsOf', 'gamesOf', 'moreLike', 'aboutFacts', 'storeFacts', 'playtimeRows'], () => []),
    { TV: {}, window: { followLink: none }, byId: () => a, haveFile: () => ({}), region: (html) => html, android: () => c.S.os === 'android' });
  vm.runInContext(shared + inner(tv, 'pageGame'), c);
  return draw(c, () => c.pageGame('port'));
}
const phonePage = (name) => (a, c) => {
  Object.assign(c, names(['tagsOf', 'moreLike'], () => []));
  vm.runInContext([shared, ...['badBox', 'bpInfo', 'gameHTML', 'bpGameHTML'].map((x) => inner(phone, x))].join('\n'), c);
  return draw(c, () => c[name](a));
};
const SCREENS = [['the desktop', desktop], ['Big Picture', bigPicture], ['the phone', phonePage('gameHTML')], ['the phone\'s Big Picture', phonePage('bpGameHTML')]];
const crashing = (more) => ({ id: 'port', name: 'Port', bad_versions: [{ version: '2', ...more }] });

for (const [where, page] of SCREENS) {
  test(`${where} says the installed version is crashing, and offers the one to go back to`, () => {
    const html = page(crashing({ use: 'v1.5' }), context({}));
    assert.match(html, /This Version Is Crashing a Lot<\/b>[^]*?>v2 is crashing for a lot of players\. v1\.5 works for most\.</);
    assert.match(html, /<button[^>]*="goback"[^>]*data-tag="v1\.5"[^>]*>[^<]*Go Back to v1\.5</);
  });

  test(`${where} says the update on offer is crashing`, () => {
    const html = page(crashing({ note: 'Wait for v3.' }), context({ tag: 'v1', prev: '', update: 'v2' }));
    assert.match(html, /The Update Is Crashing a Lot<\/b>[^]*?>Wait for v3\.</);
    assert.doesNotMatch(html, /goback/);
  });

  test(`${where} says nothing about a version that works`, () => {
    assert.doesNotMatch(page(crashing(), context({ tag: 'v3' })), /Crashing a Lot|goback/);
  });
}

test('a game of a recomp with several games is told about the recomp\'s update', () => {
  const c = context({ tag: 'v1', update: 'v2' });
  Object.assign(c.S.library, { 'port--one': { id: 'port--one', tag: 'v1' } });
  c.parentId = () => 'port';
  assert.match(desktop({ ...crashing(), id: 'port--one' }, c), /The Update Is Crashing a Lot/);
});

test('going back on Android asks about the uninstall first', () => {
  const c = context({ os: 'android' }), sheets = [], installs = [];
  Object.assign(c, { buzz: none, ic: none, refresh: none, sheet: (html) => sheets.push(html), startInstall: async (...args) => installs.push(args) });
  vm.runInContext(inner(phone, 'olderSheet') + inner(phone, 'act'), c);
  c.act({ dataset: { act: 'goback', id: 'port', tag: 'v1' } });
  assert.equal(installs.length, 0);
  assert.match(sheets[0] || '', /Go back to v1\?[^]*data-act="down-go"[^>]*data-tag="v1"/);
});

test('Big Picture on Android says it without a button: an older version needs the uninstall first', () => {
  const html = bigPicture(crashing(), context({ os: 'android' }));
  assert.match(html, /This Version Is Crashing a Lot/);
  assert.doesNotMatch(html, /goback/);
});
