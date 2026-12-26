// Cancel stops an install until its download is checked. Once its saves are backed up or it's being
// unpacked it goes on to its end, so the game's page doesn't offer Cancel then.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8');
const tv = fs.readFileSync(path.join(__dirname, '../ui/tv.js'), 'utf8');
const fn = (src, name) => src.match(new RegExp(`^( *)function ${name}\\([^]*?^\\1}`, 'm'))[0];
const topConst = (name) => (app.match(new RegExp(`^const ${name} = .*$`, 'm')) || [''])[0];

// The real buttons of a game whose install is at `phase`.
function pageAt(phase) {
  const c = vm.createContext({
    S: { running: new Set(), uninstalling: new Set(), setupJobs: {}, updates: {}, library: {}, jobs: { g: { id: 'g', phase, done: 50, total: 100 } } },
    parentId: String, esc: String, t: String, tf: String, fmtB: String, unpackStep: () => 'Unpacking', isPackPage: () => false, glyph: () => '[A]', MORE: '', PAUSE: '',
  });
  const consts = ['pct', 'XS', 'canPause', 'canCancel'].map(topConst);
  vm.runInContext(consts.concat(fn(app, 'progLabel'), fn(app, 'progress'), fn(app, 'status'), fn(app, 'actions'), fn(tv, 'mainButton'), fn(tv, 'mainItem')).join('\n'), c);
  return c;
}
const cross = (c) => c.actions({ id: 'g' }).match(/<button[^>]*data-act="cancel"[^>]*>/)[0];

for (const phase of ['queued', 'download', 'verify']) {
  test(`Cancel works while an install is at "${phase}"`, () => {
    const c = pageAt(phase);
    assert.doesNotMatch(cross(c), /disabled/);
    assert.match(c.mainButton({ id: 'g' }, 'k'), /data-tvact="cancel"/);
    assert.equal(c.mainItem({ id: 'g' }).label, 'Cancel the download');
  });
}

for (const phase of ['backup', 'unpack']) {
  test(`Cancel isn't offered while an install is at "${phase}"`, () => {
    const c = pageAt(phase);
    assert.match(cross(c), / disabled>/);
    const button = c.mainButton({ id: 'g' }, 'k');
    assert.doesNotMatch(button, /cancel|\[A\]/);
    // Still the page's main button, so the controller stays on it, with how far it is.
    assert.match(button, /data-f data-key="k"/);
    assert.match(button, /data-prog="g"/);
    assert.equal(c.mainItem({ id: 'g' }), null);
  });
}
