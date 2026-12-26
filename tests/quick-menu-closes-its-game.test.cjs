// The quick menu names one game while another can be running beside it (Play Both). What's picked in
// it goes to the core with that game's id. Runs the real overlay.js with the buttons of overlay.html.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '../ui', f), 'utf8');

const element = (dataset = {}) => {
  const on = {};
  const classList = { add() {}, remove() {}, toggle() {}, contains: () => true };
  return { dataset, style: {}, classList, focus() {}, addEventListener: (name, run) => { on[name] = run; }, click: () => on.click() };
};

// The menu opened over `game`, one of its buttons pressed: what the core is asked to do.
async function pick(game, action) {
  const buttons = [...read('overlay.html').matchAll(/data-a="(\w+)"/g)].map(([, a]) => element({ a }));
  const calls = [], heard = {};
  const invoke = async (name, args) => { calls.push({ name, ...args }); return null; };
  const listen = (name, run) => { heard[name] = run; };
  const document = { getElementById: () => element(), querySelectorAll: () => buttons, addEventListener() {} };
  const context = { document, innerHeight: 1080, addEventListener() {}, requestAnimationFrame: (run) => run() };
  context.window = { __TAURI__: { core: { invoke }, event: { listen } } };
  Object.assign(context, { tf: (text) => text, curLocale: () => 'en', timeOpts: (o) => o });
  vm.runInNewContext(read('overlay.js'), context);
  await heard['overlay-open']({ payload: { id: game, name: game, session: 60, played: 0, shots: 0 } });
  buttons.find((b) => b.dataset.a === action).click();
  return calls.find((c) => c.name === 'overlay_action');
}

test('Close game is for the game the menu names', async () => {
  assert.deepEqual(await pick('hopper', 'close'), { name: 'overlay_action', action: 'close', id: 'hopper' });
});

test('Screenshots and library is for the game the menu names', async () => {
  assert.deepEqual(await pick('hopper', 'launcher'), { name: 'overlay_action', action: 'launcher', id: 'hopper' });
});
