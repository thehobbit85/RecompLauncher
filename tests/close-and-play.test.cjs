// Close it and play: the window names one running game, and that's the one Play asks the core to
// close. From app.js as it is.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { read } = require('./steps-context.cjs');
const app = read('app.js').replace(/\r\n/g, '\n');
const fn = (name) => app.match(new RegExp(`^async function ${name}\\([^]*?^}`, 'm'))[0];

function page(running) {
  const plays = [], windows = [];
  const library = { next: { name: 'Next Game' }, first: { name: 'First Game' }, second: { name: 'Second Game' } };
  const ctx = vm.createContext({
    S: { library, uninstalling: new Set(), running: new Set(running), os: 'windows' },
    STARTING: new Set(), t: (x) => x, tf: (x, v) => x.replace(/\{(\w+)\}/g, (_, k) => v[k]), esc: (x) => x,
    parentId: (id) => id, subOf: () => null, updateBuildDue: () => false, askNewOpts: async () => false,
    fail: (e) => { throw e; }, blocked: () => true,
    modal: (html, answer) => windows.push({ html, press: (x) => answer({ dataset: { x } }, () => {}) }),
    document: { body: { classList: { contains: () => false } } },
    invoke: async (cmd, args) => { if (cmd === 'play') plays.push(args); },
  });
  ctx.window = ctx;
  vm.runInContext(`${fn('playGame')}\n${fn('playGame2')}`, ctx);
  return { ctx, plays, windows };
}

test('Close it and play closes the game its window names, not every running one', async () => {
  const w = page(['first', 'second']);
  await w.ctx.playGame('next');
  assert.match(w.windows[0].html, /Close First Game\?/);
  w.windows[0].press('yes');
  assert.deepEqual(w.plays.map((p) => [p.id, p.replace]), [['next', 'first']]);
});

test('Play Both closes nothing', async () => {
  const w = page(['first', 'second']);
  await w.ctx.playGame('next');
  w.windows[0].press('both');
  assert.deepEqual(w.plays.map((p) => [p.id, p.replace || null]), [['next', null]]);
});

test('with no other game running Play asks nothing and closes nothing', async () => {
  const w = page([]);
  await w.ctx.playGame('next');
  assert.equal(w.windows.length, 0);
  assert.deepEqual(w.plays.map((p) => [p.id, p.replace || null]), [['next', null]]);
});
