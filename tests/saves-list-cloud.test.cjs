// The lists of every game's saves (the desktop's Saves page, Big Picture's and the phone's) say
// where the newest save is by the core's word for it (overview's `state`). They went by the cloud
// switch alone, so a save that was only on this PC was "In the cloud".
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runInNewContext } = require('node:vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '../ui', f), 'utf8').replace(/\r\n/g, '\n');
const account = read('account.js'), tv = read('tv.js'), phone = read('phone.js');

const fn = (src, name, indent = '') => src.match(new RegExp(`^${indent}function ${name}\\([^]*?^${indent}\\}$`, 'm'))[0];
const words = (account.match(/^const CLOUD_WORDS = \{[^]*?^\};$/m) || [''])[0];

function lists(state, more = {}) {
  const game = { id: 'game', copies: 2, size: 10, newest: { when: 1 }, cloudOn: true, pending: false, state, ...more };
  const tf = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]);
  const saves = { games: [game] };
  const context = {
    S: { savesAll: saves, account: { signedIn: state !== 'signed-out' }, library: { game: { name: 'Game' } }, running: new Set() },
    TV: { savesAll: saves }, window: {}, T: { core: {} }, byId: () => ({ id: 'game', name: 'Game' }),
    N_: (s) => s, t: (s) => s, tf, tn: (n, one, many) => tf(n === 1 ? one : many, { n }), esc: String,
    fmtB: (n) => `${n} B`, ago: () => 'today', whenText: () => 'today', savesHead: () => '', saveCopies: () => 5, saveCopiesRow: () => '', CARD_ICON: '', CLOUD_ICON: '',
    backdrop: () => '', gameBar: () => '', region: (s) => s, pageHead: () => '', hints: () => '', ic: () => '',
  };
  const code = [words, ...['blocks', 'rootCard', 'noSavesLine', 'pageSaves'].map((n) => fn(account, n)), fn(tv, 'pageSavesAll', '  '), fn(phone, 'svBadge', '  ')].join('\n');
  const [desktop, bigPicture, onPhone] = runInNewContext(`${code}\n[pageSaves, pageSavesAll, svBadge]`, context);
  return {
    desktop: desktop().match(/<span class="tag[^"]*">([^<]*)</)[1],
    bigPicture: (bigPicture().match(/<small>Last saved today(?: · ([^<]*))?</) || [])[1] || '',
    phone: onPhone(game).match(/>([^<>]+)</)[1],
  };
}

test('a save that is in the cloud says so', () => {
  assert.deepEqual(lists('up-to-date'), { desktop: 'In the cloud', bigPicture: 'In the cloud', phone: 'In the Cloud' });
});

test('signed out, a game with cloud saves on has its saves on this PC only', () => {
  assert.deepEqual(lists('signed-out'), { desktop: 'This PC', bigPicture: '', phone: 'Only on This Phone' });
});

test('a save no copy has gone up of yet is waiting', () => {
  assert.deepEqual(lists('waiting'), { desktop: 'Waiting to upload', bigPicture: 'Waiting to upload', phone: 'Going up' });
});

test('two saves the player has to pick from are not in the cloud', () => {
  assert.deepEqual(lists('conflict'), { desktop: 'Choose a save', bigPicture: 'Choose a save', phone: 'Sync Now' });
});

test('a save that can\'t go up is not on its way', () => {
  assert.deepEqual(lists('problem', { pending: true }), { desktop: 'Can\'t upload', bigPicture: 'Can\'t upload', phone: 'Only on This Phone' });
});

test('copies of a game that never synced are on this PC', () => {
  assert.deepEqual(lists('none'), { desktop: 'This PC', bigPicture: '', phone: 'Only on This Phone' });
});
