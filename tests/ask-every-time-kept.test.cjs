// "Where should it go?": adding a folder on another drive drew the whole window again, and Ask Every
// Time, switched just before, was back to what it had been.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8').replace(/\r\n/g, '\n');
const fn = (name) => app.match(new RegExp(`^(?:async )?function ${name}\\([^]*?^}`, 'm'))[0];
const HOME = '/games', NEW = '/drive/games';

// The question's window, as the few parts of it that the real function reads and writes.
function ask() {
  const S = { libs: [{ path: HOME, default: true }], settings: { ui: {}, library_dir: HOME } }, installs = [];
  const m = { addEventListener() {} };
  const tag = (has) => (m.html.match(/<input[^>]*>/g) || []).find(has);
  const input = (has) => tag(has) && {
    get value() { return tag(has).match(/value="([^"]*)"/)[1]; },
    get checked() { return / checked/.test(tag(has)); },
set checked(on) {
      // One of the folders picked: the others aren't any more.
      if (tag(has).includes('name="lib"')) m.html = m.html.replace(/(name="lib"[^>]*) checked/g, '$1');
      m.html = m.html.replace(tag(has), tag(has).replace(/ checked|>$/g, '') + (on ? ' checked>' : '>'));
    },
  };
  const parts = {
    '.modal': { set innerHTML(html) { m.html = html; } },
    '.choices': { set outerHTML(html) { m.html = m.html.replace(/<div class="choices">[^]*?<\/div>/, () => html); } },
  };
  const find = (sel) => parts[sel]
    || (sel === '[data-ask-where]' ? input((x) => x.includes('data-ask-where'))
      : sel === 'input[name=lib]:checked' ? input((x) => x.includes('name="lib"') && x.includes(' checked'))
        : input((x) => sel === `input[${(x.match(/value="[^"]*"/) || [])[0]}]`));
  const c = vm.createContext({
    S, $: find, t: (x) => x, tf: (x) => x, tn: (n, one) => one, fmtB: String, esc: String, CSS: { escape: String }, byId: () => null,
    modal: (html, press) => { m.html = html; m.press = (x) => press({ dataset: { x } }, () => {}); return m; },
    addLibrary: async () => { S.libs.push({ path: NEW }); return NEW; }, loadLibs: async () => {}, newGamePlace: async () => '',
    saveSettings: async () => {}, saveUi: async (x) => Object.assign(S.settings.ui, x), startInstall: (id, dir) => installs.push(dir),
  });
  vm.runInContext(fn('libChoices') + '\n' + fn('locationModal') + '\nlocationModal("game");', c);
  return { S, installs, press: m.press, every: () => find('[data-ask-where]') };
}

test('Ask Every Time stays on when a folder is added after it', async () => {
  const w = ask();
  w.every().checked = true;
  await w.press('add');
  assert.equal(w.every().checked, true);
  await w.press('yes');
  assert.equal(w.S.settings.ui.ask_where, true);
});

test('the folder just added is the one picked', async () => {
  const w = ask();
  await w.press('add');
  await w.press('yes');
  assert.deepEqual(w.installs, [NEW]);
  assert.equal(w.S.settings.ui.ask_where, undefined);
});
