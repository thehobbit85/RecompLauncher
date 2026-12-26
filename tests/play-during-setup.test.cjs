// Play on a game that's being set up right now (a tile in the Library offers it): its setup window
// opens, as its page's button does. From app.js as it is.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { read } = require('./steps-context.cjs');
const app = read('app.js').replace(/\r\n/g, '\n');
const fn = (name) => app.match(new RegExp(`^async function ${name}\\([^]*?^}`, 'm'))[0];

function page(setupJobs, updateDue = false) {
  const did = [];
  const ctx = vm.createContext({
    S: { library: { g: {}, pack: {} }, uninstalling: new Set(), running: new Set(), setupJobs, os: 'windows' },
    STARTING: new Set(), t: (x) => x, tf: (x) => x,
    parentId: (id) => id.split('--')[0], subOf: (id) => (id.includes('--') ? { rid: id.split('--')[0] } : null),
    updateBuildDue: () => updateDue, askNewOpts: async () => false,
    fail: (e) => { throw e; }, blocked: () => true,
    setupModal: (id) => did.push(['setup window', id]),
    updateBuildModal: (id) => did.push(['update window', id]),
    document: { body: { classList: { contains: () => false } } },
    invoke: async (cmd, args) => { did.push([cmd, args.id]); },
  });
  ctx.window = ctx;
  vm.runInContext(`${fn('playGame')}\n${fn('playGame2')}`, ctx);
  return { ctx, did };
}

test('Play on a game being set up shows its setup and starts nothing', async () => {
  const w = page({ g: { step: 'verify' } });
  await w.ctx.playGame('g');
  assert.deepEqual(w.did, [['setup window', 'g']]);
});

test('Play on one game of a recomp whose own setup runs shows that setup', async () => {
  const w = page({ pack: { step: 'verify' } });
  await w.ctx.playGame('pack--one');
  assert.deepEqual(w.did, [['setup window', 'pack--one']]);
});

test('a build after an update keeps its own window', async () => {
  const w = page({ g: { step: 'extras' } }, true);
  await w.ctx.playGame('g');
  assert.deepEqual(w.did, [['update window', 'g']]);
});

test('Play starts a game while another one is set up', async () => {
  const w = page({ other: { step: 'verify' } });
  await w.ctx.playGame('g');
  assert.deepEqual(w.did, [['play', 'g']]);
});
