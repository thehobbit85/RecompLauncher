// Big Picture's Catalog said "Nothing here yet." when Show, Plays great or another filter under
// Sort & Filter left nothing, as if there were no recomps at all.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const tv = fs.readFileSync(path.join(__dirname, '../ui/tv.js'), 'utf8').replace(/\r\n/g, '\n');
const pageDiscover = tv.match(/^  function pageDiscover\(\) \{[^]*?^  }/m)[0];
const none = () => '', same = (x) => x, yes = () => true;

// The page with these recomps, and what's picked under Sort & Filter.
function page(recomps, picked) {
  const c = vm.createContext({
    TV: { gridShown: {}, ...picked }, S: { os: 'windows', library: {}, settings: {} }, GENRES: {}, OS_NAME: {}, DISC_S: '',
    pool: () => recomps, withGames: same, recompCount: (l) => l.length, shownName: (a) => a.name, recompName: (a) => a.name,
    showOk: (a, kind) => !kind || a.kind === kind, playsGreat: (a) => !!a.great, greatOnDeck: yes, runsFits: yes, runsNow: none, onConsole: yes, isEnded: () => false, onHandheld: () => false, tagsOf: () => [],
    byDlConsolesFirst: () => 0, oneEach: same, sideBySide: same, sMatch: (text, words) => text.toLowerCase().includes(words), turnkeyFirst: same, easyTag: none, isMulti: none, greatHandheld: none, originName: same,
    grid: (l) => l.map((a) => a.name).join(), wantCounts: none, svg: none, catIcon: none, backdrop: none, bar: none, region: same, pageHead: none, hints: none,
    t: same, tf: same, N_: same, esc: String,
  });
  c.window = c;
  vm.runInContext(pageDiscover, c);
  return vm.runInContext('pageDiscover()', c);
}
const RECOMP = { id: 'one', name: 'One', kind: 'decomp' };

for (const [what, picked] of [['Show', { dshow: 'recomp' }], ['Plays great', { dgreat: true }], ['a genre and a search', { genre: 'racing', dq: 'one' }]]) {
  test(`${what} leaving nothing says to clear the filters`, () => {
    const html = page([RECOMP], picked);
    assert.match(html, /Nothing matches\. Try another search or clear the filters\./);
    assert.doesNotMatch(html, /Nothing here yet/);
  });
}

test('without any recomps there is nothing here yet, whatever is picked', () => {
  assert.match(page([], {}), /Nothing here yet\./);
  assert.match(page([], { dshow: 'recomp' }), /Nothing here yet\./);
});

test('what matches shows', () => {
  assert.match(page([RECOMP], { dshow: 'decomp' }), />One</);
});
