// Big Picture's game page says what AI tools were used for, as the desktop's Overview does.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const app = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8');
const tv = fs.readFileSync(path.join(__dirname, '../ui/tv.js'), 'utf8');
const line = (name) => (app.match(new RegExp(`^const ${name} = .*`, 'm')) || [''])[0];
const pageGame = tv.match(/^ {2}function pageGame\(id\) \{[^]*?^ {2}\}/m)[0];

// The real pageGame, with stand-ins for everything on the page that isn't about AI.
function page(app1, { installed = false, ui = {} } = {}) {
  const none = () => '';
  const quiet = ['wantCounts', 'loadShots', 'loadMods', 'loadInfo', 'loadSetup', 'devPic', 'conChip', 'mainButton', 'btn', 'tvPartOf', 'basedGame',
    'replacedBy', 'titleOf', 'backdrop', 'gameBar', 'hints', 'ownAbout', 'notesLine', 'tvSysReq', 'achGameTV', 'tvRuns', 'okMark', 'projectState',
    'devOf', 'gamePlaytime', 'verGroup', 'storeVersion', 'relFile', 'isPackPage', 'greatOnDeck', 'date', 'hasSettings', 'looksHere', 'canSetUpAgain'];
  const lists = ['readyRows', 'tagsOf', 'gamesOf', 'moreLike', 'aboutFacts', 'storeFacts', 'playtimeRows'];
  const c = vm.createContext({
    ...Object.fromEntries(quiet.map((name) => [name, none])), ...Object.fromEntries(lists.map((name) => [name, () => []])),
    S: { library: installed ? { g: { tag: 'v1', local: true } } : {}, shots: { g: [] }, mods: { g: 'loading' }, info: { g: 'loading' }, setup: { g: 'loading' }, updates: {}, settings: { ui } },
    TV: {}, GENRES: {}, window: { followLink: none }, byId: () => app1, haveFile: () => ({}), parentId: (id) => id, region: (html) => html,
    t: (s) => s, N_: (s) => s, tf: (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => v[k]), curLocale: () => 'en',
  });
  vm.runInContext(['esc', 'isAI', 'AI_USE', 'aiUses', 'aiSaid'].map(line).join('\n') + pageGame, c);
  return c.pageGame('g');
}
const game = (ai) => ({ id: 'g', name: 'Harbor Recomp', ai });

test('a game that isn\'t installed says what its developer used AI for, with their note', () => {
  const html = page(game({ uses: ['code', 'art'], by: 'developer', note: 'Every line is read by a person.' }));
  assert.match(html, /Its developer says AI tools helped with its code and art\./);
  assert.match(html, /“Every line is read by a person\.”/);
});

test('an installed game says it too, and names the project on GitHub when that\'s where it shows', () => {
  const html = page(game({ uses: ['code'], by: 'store' }), { installed: true });
  assert.match(html, /Its project on GitHub shows AI tools helped with its code\./);
});

test('the controller can stop on it, so it can be reached on a small screen', () => {
  assert.match(page(game({ by: 'store' })), /data-f data-key="g-ai"/);
});

test('a game made without AI tools says nothing of it', () => {
  assert.doesNotMatch(page(game(undefined), { ui: { show_ai_tag: true } }), /AI/);
});

test('the tag beside the console shows only while Show the AI-assisted tag is on', () => {
  const tag = /<span class="tv-st ai">AI-assisted<\/span>/;
  assert.doesNotMatch(page(game({ by: 'store' })), tag);
  assert.match(page(game({ by: 'store' }), { ui: { show_ai_tag: true } }), tag);
});
