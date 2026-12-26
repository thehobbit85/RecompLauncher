// "Get it on my PC" on the website: the launcher installs the game, or tells the website it can't.
// A game listed since this PC's list came in was refused, and the website never sends it again.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const more = fs.readFileSync(path.join(__dirname, '../ui/more.js'), 'utf8');
const listener = more.match(/^T\.event\.listen\('inbox'[^]*?^}\);/m)[0];

// The launcher with `known` in its list, and `listed` in the website's.
async function sent(ids, { known = [], listed = known, installed = [] }) {
  const did = { installs: [], answers: [], listAsked: 0 };
  let list = known, hear;
  const c = vm.createContext({
    S: { library: Object.fromEntries(installed.map((id) => [id, { id }])), jobs: {} },
    T: { event: { listen: (name, f) => { hear = f; } } },
    byId: (id) => (list.includes(id) ? { id, name: id } : undefined),
    status: () => 'install',
    loadCatalog: async (force) => { assert.equal(force, true); did.listAsked++; list = listed; },
    loadEasy: async () => {}, render() {}, toast() {}, t: String, tf: String,
    startInstall: (id) => { did.installs.push(id); },
    invoke: async (name, args) => { did.answers.push([name, args.id, args.result]); },
  });
  vm.runInContext(listener, c);
  await hear({ payload: { items: ids.map((game, i) => ({ id: i + 1, game })) } });
  return did;
}

test('a game listed since this PC\'s list came in installs', async () => {
  const did = await sent(['newgame'], { known: ['oldgame'], listed: ['oldgame', 'newgame'] });
  assert.deepEqual(did.installs, ['newgame']);
  assert.deepEqual(did.answers, [['inbox_done', 1, 'installing']]);
});

test('a game nobody lists is refused after one look at the new list', async () => {
  const did = await sent(['gone', 'gonetoo'], { known: ['oldgame'] });
  assert.equal(did.listAsked, 1);
  assert.deepEqual(did.installs, []);
  assert.deepEqual(did.answers, [['inbox_done', 1, 'no'], ['inbox_done', 2, 'no']]);
});

test('a game in the list, or installed, needs no new list', async () => {
  const did = await sent(['oldgame', 'mine'], { known: ['oldgame'], installed: ['mine'] });
  assert.equal(did.listAsked, 0);
  assert.deepEqual(did.answers, [['inbox_done', 1, 'installing'], ['inbox_done', 2, 'installed']]);
});
