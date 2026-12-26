// The phone's Updates sheet (Android): the production relsSheet out of phone.js, with the window's
// helpers given by the test. sheet() records what it draws and counts the sheets opened, as
// phone.js' own does with P.sheetN.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const phone = fs.readFileSync(path.join(__dirname, '..', 'ui/phone.js'), 'utf8');
const fn = (name) => { const i = phone.indexOf(`  function ${name}(`); assert.ok(i > 0, name); return phone.slice(i, phone.indexOf('\n  }\n', i) + 4); };
const constLine = (name) => phone.match(new RegExp(`^  const ${name} = .*$`, 'm'))[0].replace(/^ {2}const /, 'globalThis.');

const id = 'mkw-recomp';
const repo = 'adriadam10/mkw-recomp';
const older = [{ tag_name: 'v0.1.11', body: 'First race.' }];

// The sheet with the releases the window has (`rels`), and how many times it was drawn.
function updatesSheet(rels) {
  const drawn = [];
  const P = { sheet: false, sheetN: 0 };
  const c = vm.createContext({
    P, S: { library: {}, os: 'android', rels: { [repo]: rels } },
    appOf: () => ({ id, repo, name: 'Mario Kart World' }),
    relsFor: () => rels, relPickOn: () => false, relChipsNeeded: () => false, stillChecking: () => [],
    shownRels: (list) => list, scanPill: () => '', haveFile: (g) => g, nextFile: () => ({}), sameTag: (x, y) => x === y, apkIn: () => true,
    esc: String, t: (x) => x, md: (x) => x, date: (x) => x || '', ic: () => '',
    sheet: (html) => { P.sheet = true; P.sheetN++; drawn.push(html); },
  });
  vm.runInContext([fn('olderRel'), fn('relsSheet'), constLine('relsShowing'), fn('redrawRelsWhenRead')].join('\n'), c);
  return { c, P, drawn };
}

test('a read that ends after another sheet opened leaves that sheet as it is', async () => {
  let done;
  const wait = new Promise((ok) => { done = ok; });
  const { c, P, drawn } = updatesSheet({ loading: true, list: older, wait });
  c.relsSheet(id);
  P.sheetN++;
  done();
  await wait;
  assert.equal(drawn.length, 1);
});

test('a read that ends while the sheet is still open draws it again', async () => {
  let done;
  const rels = { loading: true, list: older };
  rels.wait = new Promise((ok) => { done = ok; });
  const { c, drawn } = updatesSheet(rels);
  c.relsSheet(id);
  rels.loading = false;
  done();
  await rels.wait;
  assert.equal(drawn.length, 2);
});

test('a list that couldn\'t be read keeps its releases and says so above them', () => {
  const { c, drawn } = updatesSheet({ list: older, error: 'Can\'t reach GitHub right now.' });
  c.relsSheet(id);
  assert.match(drawn[0], /Can't reach GitHub right now\.<\/p><div class="ph-rels">.*First race\./s);
});

// The production 'releases-fresh' listener of phone.js, on the sheet above, run at once (its timer).
function freshListener(c) {
  const src = phone.match(/^ {2}T\.event\.listen\('releases-fresh'[^]*?^ {2}\}, 0\)\);$/m)[0];
  let listener;
  c.T = { event: { listen: (_, f) => { listener = f; } } };
  c.setTimeout = (f) => f();
  vm.runInContext(src, c);
  return listener;
}

test('a newer list already read when the listener looks draws the open sheet again', () => {
  const rels = { list: older };
  const { c, drawn } = updatesSheet(rels);
  c.relsSheet(id);
  freshListener(c)({ payload: { repo } });
  assert.equal(drawn.length, 2);
});

test('a newer list still being read draws the open sheet again once it is in', async () => {
  const rels = { list: older };
  const { c, drawn } = updatesSheet(rels);
  c.relsSheet(id);
  let done;
  Object.assign(rels, { loading: true, wait: new Promise((ok) => { done = ok; }) });
  freshListener(c)({ payload: { repo } });
  rels.loading = false;
  done();
  await rels.wait;
  assert.equal(drawn.length, 2);
});

// The word on each release's button, in the order of the list: `installed`, and the store's version.
function words(installed, tag) {
  const list = ['v3', 'v2', 'v1', 'v0'].map((tag_name) => ({ tag_name }));
  const { c, drawn } = updatesSheet({ list });
  c.S.library = { [id]: { id, tag: installed } };
  c.appOf = () => ({ id, repo, name: 'Mario Kart World', tag });
  c.relsSheet(id);
  return [...drawn[0].matchAll(/data-tag="(\w+)">([^<]*)</g)].map((m) => `${m[1]}: ${m[2]}`);
}

test('only a release older than the installed one is one to go back to', () => {
  assert.deepEqual(words('v1', 'v2'), ['v3: Install This Version', 'v2: Install This Version', 'v0: Go Back to This Version']);
});

test('the store\'s version is one to go back to as well, from a newer one', () => {
  assert.deepEqual(words('v3', 'v2'), ['v2: Go Back to This Version', 'v1: Go Back to This Version', 'v0: Go Back to This Version']);
});

test('no release is called older when the installed one isn\'t in the list', () => {
  assert.deepEqual(words('v1-own', 'v3'), ['v3', 'v2', 'v1', 'v0'].map((v) => `${v}: Install This Version`));
});
