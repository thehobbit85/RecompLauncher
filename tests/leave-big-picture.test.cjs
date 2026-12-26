const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const tv = fs.readFileSync(path.join(__dirname, '../ui/tv.js'), 'utf8');

// Leaving Big Picture threw "Cannot read properties of null (reading 'querySelector')" every time:
// the tab bar's ResizeObserver fired after the stage was gone.
test('leaving Big Picture stops watching the tab bar', () => {
  const clears = tv.match(/TV\.on = false;\n\s*unwatchNav\(\);\n\s*root\.innerHTML = '';/g) || [];
  assert.equal(clears.length, 2, 'both ways out (desktop and Android) let go of it before the stage goes');
  assert.match(tv, /function unwatchNav\(\) \{\n\s*if \(navRO\) navRO\.disconnect\(\);\n\s*navSeen = null;/);
});

test('the tab pill does nothing when there is no stage', () => {
  assert.match(tv, /function moveTabPill\(slide\) \{\n[^\n]*\n\s*const st = stage\(\);\n\s*if \(!st\) return;/);
  assert.match(tv, /function watchNav\(\) \{\n\s*const st = stage\(\);\n\s*if \(!st\) return;/);
});

// F11 pressed again while Big Picture closes: both ways ran at once, and the window could end up with
// the desktop view hidden and Big Picture closed too.
const fn = (name) => tv.match(new RegExp(`^  (?:async )?function ${name}\\([^]*?^  }`, 'm'))[0];

// Big Picture with every wait held until step() lets the next one go.
function bigPicture() {
  const classes = (...has) => {
    const set = new Set(has);
    return { add: (...n) => n.forEach((x) => set.add(x)), remove: (...n) => n.forEach((x) => set.delete(x)), contains: (x) => set.has(x) };
  };
  const waits = [], calls = [];
  const root = { hidden: false, innerHTML: '', classList: classes(), style: {} };
  const body = { classList: classes('tv-on') };
  const TV = { on: true };
  const env = {
    TV, root, document: { body }, window: {}, S: { settings: {} }, console, performance,
    wait: () => new Promise((go) => waits.push(go)),
    invoke: async (name) => { calls.push(name); }, W: { setFullscreen: async () => {} },
    still: () => false, android: () => false, phoneBp: () => null, padHere: () => false,
    boot: () => calls.push('boot'),
    ...Object.fromEntries(['hookAndroidBack', 'readCut', 'saverClose', 'tsLeft', 'sheetGone', 'unwatchNav', 'render', 'requestAnimationFrame', 'setTimeout'].map((name) => [name, () => {}])),
  };
  const { enter, leave } = new Function(...Object.keys(env), `${fn('enter')}\n${fn('leave')}\nreturn { enter, leave };`)(...Object.values(env));
  const settle = () => new Promise((go) => setImmediate(go));
  const step = async () => { const go = waits.shift(); if (go) go(); await settle(); return !!go; };
  return { root, body, TV, calls, f11: () => (TV.on ? leave() : enter()), step };
}

for (const steps of [0, 1, 2]) {
  test(`F11 again after ${steps} steps of closing Big Picture never leaves an empty window`, { timeout: 10000 }, async () => {
    const page = bigPicture();
    page.f11();
    for (let i = 0; i < steps; i++) await page.step();
    page.f11();
    while (await page.step());
    assert.equal(page.TV.on, false);
    assert.equal(page.body.classList.contains('tv-on'), false, 'the desktop view shows');
    assert.equal(page.root.hidden, true);
    assert.deepEqual(page.calls, ['leave_tv_mode']);
  });
}

test('F11 after Big Picture has closed opens it again', { timeout: 10000 }, async () => {
  const page = bigPicture();
  page.f11();
  while (await page.step());
  page.f11();
  while (await page.step());
  assert.equal(page.TV.on, true);
  assert.equal(page.root.hidden, false);
  assert.deepEqual(page.calls, ['leave_tv_mode', 'prepare_tv_mode', 'boot']);
});
