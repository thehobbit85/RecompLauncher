// The launcher started before the network was up: the account was asked about once, stayed marked
// offline, and its saved list, play time and Home blocks weren't asked for again until a restart.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const account = fs.readFileSync(path.join(__dirname, '../ui/account.js'), 'utf8');
const loadAccount = account.match(/^async function loadAccount\([^]*?^}/m)[0];
const onFreshList = (account.match(/^T\.event\.listen\('catalog-fresh'.*$/m) || [''])[0];

// The account as the core answers it, once per question, and what the window does with it.
async function newListComesIn(remembered, answer) {
  const asked = [], heard = {};
  let synced = 0;
  const S = { account: remembered, myReports: null, saves: {} };
  const c = vm.createContext({
    S, T: { event: { listen: (name, f) => { heard[name] = f; } } },
    invoke: async (name, args) => { asked.push([name, args.fresh]); return answer; },
    libSync: () => { synced++; },
    forgetSaveStatus() {}, renderAccountBits() {}, loadMyCard() {}, loadMyReports() {}, askCloudAll() {},
  });
  vm.runInContext(`${loadAccount}\n${onFreshList}`, c);
  if (heard['catalog-fresh']) heard['catalog-fresh']({});
  await new Promise((go) => setImmediate(go));
  return { S, asked, synced };
}
const user = { uid: 'player', username: 'Player' };

test('an account marked offline is asked about again once a new list came in', async () => {
  const { S, asked, synced } = await newListComesIn({ signedIn: true, user, offline: true }, { signedIn: true, user });
  assert.deepEqual(asked, [['account_state', true]]);
  assert.equal(!!S.account.offline, false);
  assert.equal(synced, 1, 'its saved list follows');
});

test('an account that answered, or none, is not asked about with every new list', async () => {
  const online = await newListComesIn({ signedIn: true, user }, { signedIn: true, user });
  const signedOut = await newListComesIn({ signedIn: false }, { signedIn: false });
  assert.deepEqual([online.asked, signedOut.asked], [[], []]);
});
