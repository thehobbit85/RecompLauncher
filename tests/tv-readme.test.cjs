// Big Picture shows a recomp's README, as the desktop's game page and the phone do.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const tv = fs.readFileSync(path.join(__dirname, '../ui/tv.js'), 'utf8');
const fn = (name) => tv.match(new RegExp(`^  (?:async )?function ${name}\\([^]*?^  }`, 'm'))[0];
const none = () => null;

// Big Picture with three recomps: one of the list, one the player built, and one without a project.
function world(readme = async () => '# Sky') {
  const apps = { sky: { id: 'sky', name: 'SkyRecomp', repo: 'dev/sky' }, mine: { id: 'mine', name: 'Mine', repo: 'dev/mine' }, bare: { id: 'bare', name: 'Bare', repo: '' } };
  const text = { innerHTML: '' };
  const c = vm.createContext({
    S: { library: { mine: { id: 'mine', name: 'Mine', local: true, path: '/g/mine' } }, setup: {}, mods: {}, running: new Set(), jobs: {}, uninstalling: new Set(), os: 'windows' }, TV: { view: 'home' }, GAMEVIEWS: [], shown: [], asked: [],
    window: { isHidden: () => false, hasOwnPlaytime: () => false }, libAppOf: (id) => apps[id], byId: none, pins: () => [], mainItem: none, canSetUpAgain: none, startWithList: () => [], changeEditionOk: none, homePinned: none, verGroup: none,
    hasSettings: none, looksHere: none, twoBuilds: none, timeLine: () => '', android: () => false, canCollect: () => false,
    t: (s) => s, tf: (s) => s, esc: String, media: String, thumbOf: String, md: (s) => `<h1>${s.slice(2)}</h1>`, $: () => text, closeSheet() {}, setTimeout: (f) => f(),
    modal: (html, onClick, label) => { c.shown.push(label); return {}; }, invoke: (cmd, args) => { c.asked.push([cmd, args.repo]); return readme(); },
  });
  vm.runInContext(`${fn('gameSheetParts')}\n${fn('readmeTV')}`, c);
  c.entry = (id) => c.gameSheetParts(id).items.find((x) => x.label === 'Read the README');
  c.text = text;
  return c;
}
const settled = () => new Promise((r) => setImmediate(r));

test('a game\'s options have its README, and it opens there', async () => {
  const c = world();
  c.entry('sky').run();
  await settled();
  assert.deepEqual(c.shown, ['README']);
  assert.deepEqual(c.asked, [['repo_readme', 'dev/sky']]);
  assert.equal(c.text.innerHTML, '<h1>Sky</h1>');
});

test('a project without one, or no connection, says so', async () => {
  for (const readme of [async () => '', async () => { throw new Error('offline'); }]) {
    const c = world(readme);
    c.entry('sky').run();
    await settled();
    assert.equal(c.text.innerHTML, 'This project has no README to show.');
  }
});

test('a build of the player\'s own and a game without a project have no such entry', () => {
  const c = world();
  assert.equal(c.entry('mine'), undefined);
  assert.equal(c.entry('bare'), undefined);
});
