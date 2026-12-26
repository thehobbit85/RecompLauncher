// The notifications the core shows itself, in the launcher's language: the window sends their
// texts (tray_words) once its language is loaded.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(ROOT, 'ui/app.js'), 'utf8').replace(/\r\n/g, '\n');

// What the window sends, with `t` for its translations.
function sent(t) {
  let words = null;
  const invoke = async (cmd, args) => { if (cmd === 'tray_words') words = args.words; };
  const lists = app.slice(app.indexOf('const TRAY_WORDS = '), app.indexOf("T.event.listen('tray',"));
  vm.runInNewContext(`${lists}\ntrayWords();`, { invoke, t, N_: (s) => s });
  return words;
}

test('the notifications go to the core in the launcher\'s language', () => {
  const de = JSON.parse(fs.readFileSync(path.join(ROOT, 'ui/i18n/de.json'), 'utf8'));
  const words = sent((s) => de[s] || s);
  assert.equal(words['Screenshot saved'], 'Screenshot gespeichert');
  assert.equal(words['{name} is out'], '{name} ist da');
});

// The core looks a text up by its English, so one spelled another way here would stay English.
test('every text the core looks up is one the window sends', () => {
  const words = sent((s) => s);
  const src = path.join(ROOT, 'src-tauri/src');
  const core = fs.readdirSync(src).filter((f) => f.endsWith('.rs')).map((f) => fs.readFileSync(path.join(src, f), 'utf8'));
  const users = core.filter((text) => /\bwords::/.test(text));
  const asked = users.flatMap((text) => [...text.matchAll(/(?<![\w.])(?:word|filled)\("((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]));
  assert.ok(asked.length > 20);
  assert.deepEqual(asked.filter((s) => !(s in words)), []);
});
