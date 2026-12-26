// Troubleshoot's Try a Clean Start: one start without the player's Look and launch options, from
// app.js as it is.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { read } = require('./steps-context.cjs');
const app = read('app.js').replace(/\r\n/g, '\n');
const fn = (name) => app.match(new RegExp(`^async function ${name}\\([^]*?^}`, 'm'))[0];
const fixes = app.match(/^const TS_FIX = \{[^]*?^\};/m)[0];

// `goesOn`: what the look at the cloud save before Play answers, one for each press.
function page({ goesOn = [], running = [] } = {}) {
  const asked = [], asks = [];
  const ctx = vm.createContext({
    S: { library: { g: { name: 'Example Game' }, other: { name: 'Other Game' } }, uninstalling: new Set(), running: new Set(running), os: 'windows' },
    STARTING: new Set(), N_: (x) => x, t: (x) => x, tf: (x) => x, esc: (x) => x,
    parentId: (id) => id, subOf: () => null, updateBuildDue: () => false, askNewOpts: async () => false,
    fail: () => {}, blocked: () => true, modal: (html, answer) => asks.push(answer),
    document: { body: { classList: { contains: () => false } } },
    invoke: async (cmd, args) => { asked.push([cmd, args]); },
    beforePlay: async () => goesOn.shift() !== false,
  });
  ctx.window = ctx;
  vm.runInContext(`${fn('playGame')}\n${fn('playGame2')}\n${fixes}\nvar cleanStart = TS_FIX.clean[1];`, ctx);
  // How each start that reached the core was asked for: clean or not.
  const starts = () => asked.filter(([cmd]) => cmd === 'play').map(([, args]) => args.clean);
  return { ctx, asked, starts, answer: (x) => asks.shift()({ dataset: { x } }, () => {}) };
}

test('a clean start is asked for with the start itself', async () => {
  const w = page();
  await w.ctx.cleanStart('g');
  assert.deepEqual(w.starts(), [true]);
});

test('the next Play after a clean start is a usual one', async () => {
  const w = page();
  await w.ctx.cleanStart('g');
  await w.ctx.playGame('g');
  assert.deepEqual(w.starts(), [true, false]);
});

test('a clean start called off before the game starts leaves nothing for the next Play', async () => {
  const w = page({ goesOn: [false, true] });
  await w.ctx.cleanStart('g');
  assert.deepEqual(w.asked, []);
  await w.ctx.playGame('g');
  assert.deepEqual(w.starts(), [false]);
});

test('a clean start stays one when another game has to be closed first', async () => {
  const w = page({ running: ['other'] });
  await w.ctx.cleanStart('g');
  w.answer('yes');
  assert.deepEqual(w.starts(), [true]);
});
