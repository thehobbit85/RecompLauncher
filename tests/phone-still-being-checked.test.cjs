// The phone's Updates sheet says which releases the store hasn't let out yet, as the desktop's
// Updates tab and Big Picture's list do: the core says it with each version (`checking`).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const phone = fs.readFileSync(path.join(__dirname, '../ui/phone.js'), 'utf8').replace(/\r\n/g, '\n');
const fn = (name) => (phone.match(new RegExp(`^  function ${name}\\([^]*?^  }`, 'm')) || [''])[0];
const line = (name) => phone.match(new RegExp(`^  const ${name} = .*$`, 'm'))[0].replace(/^ {2}const /, 'globalThis.');

const id = 'mkw-recomp', repo = 'project/repo';

// The sheet of a game with three releases, `tag` installed. `versions` is the core's answer.
function sheetWith({ tag, versions }) {
  const drawn = [], asked = [];
  const P = { sheet: false, sheetN: 0 };
  const list = ['v3', 'v2', 'v1'].map((tag_name) => ({ tag_name }));
  const c = vm.createContext({
    P, S: { library: tag ? { [id]: { tag } } : {}, os: 'android' }, fresh: 0,
    appOf: () => ({ id, repo, name: 'Mario Kart World', tag: 'v2' }),
    relsFor: () => ({ list }), relPickOn: () => false, relChipsNeeded: () => false, shownRels: (x) => x,
    scanPill: () => '', haveFile: (g) => g, nextFile: () => ({}), apkIn: () => true,
    esc: String, t: String, md: String, date: () => '', ic: () => '',
    invoke: async (cmd, args) => { asked.push([cmd, args.id]); return versions(); },
    sheet: (html) => { P.sheet = true; P.sheetN++; drawn.push(html); },
  });
  c.relsKey = () => String(c.fresh);
  vm.runInContext([line('sameTag'), fn('olderRel'), fn('stillChecking'), fn('relsSheet'), line('relsShowing')].join('\n'), c);
  return { c, P, drawn, asked };
}
// What the last drawn sheet says beside each release.
const tagsOf = (html) => [...html.matchAll(/<span class="ph-vtags">(.*?)<\/span><small/g)].map((m) => [...m[1].matchAll(/<span class="ph-tag[^"]*">([^<]*)/g)].map((x) => x[1]).join(', '));
const answered = () => new Promise((ok) => setImmediate(ok));
const versions = () => ['v3', 'v2', 'v1'].map((tag) => ({ tag, checking: tag === 'v3' }));

test('a release the store hasn\'t let out says it\'s still being checked', async () => {
  const { c, drawn } = sheetWith({ tag: 'v1', versions });
  c.relsSheet(id);
  await answered();
  assert.deepEqual(tagsOf(drawn.at(-1)), ['Still being checked', 'Latest Version', 'Installed']);
});

test('a game that isn\'t installed says it too', async () => {
  const { c, drawn } = sheetWith({ versions });
  c.relsSheet(id);
  await answered();
  assert.deepEqual(tagsOf(drawn.at(-1)), ['Still being checked', 'Latest Version', '']);
});

test('the installed release only says that it\'s installed', async () => {
  const { c, drawn } = sheetWith({ tag: 'v3', versions });
  c.relsSheet(id);
  await answered();
  assert.equal(tagsOf(drawn.at(-1))[0], 'Installed');
});

test('an answer that comes after another sheet opened leaves that sheet as it is', async () => {
  const { c, P, drawn } = sheetWith({ tag: 'v1', versions });
  c.relsSheet(id);
  P.sheetN++;
  await answered();
  assert.equal(drawn.length, 1);
});

test('the core is asked once for a list, and again for a newer one', async () => {
  const { c, asked } = sheetWith({ tag: 'v1', versions });
  c.relsSheet(id);
  await answered();
  c.relsSheet(id);
  assert.deepEqual(asked, [['versions', id]]);
  c.fresh = 1;
  c.relsSheet(id);
  assert.equal(asked.length, 2);
});

test('no answer says nothing', async () => {
  const { c, drawn } = sheetWith({ tag: 'v1', versions: () => { throw new Error('offline'); } });
  c.relsSheet(id);
  await answered();
  assert.equal(drawn.length, 1);
});
