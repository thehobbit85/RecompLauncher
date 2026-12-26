// Settings > General on Linux: which Proton plays Windows recomps, from the real files.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const app = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8');
const tv = fs.readFileSync(path.join(__dirname, '../ui/tv.js'), 'utf8');
const fn = (src, name, indent = '') => src.match(new RegExp(`^${indent}(?:async )?function ${name}\\([^]*?^${indent}}`, 'm'))[0];
const BOTH = ['GE-Proton10-4', 'proton-cachyos-10.0'];

// A PC with these Protons. The core answers as proton_now does: the picked one, else the first.
function pc(protons, proton_pick = '') {
  const c = vm.createContext({
    S: { os: 'linux', settings: { proton_pick }, view: 'settings', setTab: 'general', pc: { proton: '' } },
    calls: [], toasts: [], sheets: [],
    t: (s) => s, esc: String, tf: (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]),
    setSection: () => {}, fail: (e) => { throw e; },
  });
  c.window = c;
  c.toast = (text) => c.toasts.push(text);
  c.sheet = (title, items) => c.sheets.push(items);
  c.saveSettings = async (patch) => { Object.assign(c.S.settings, patch); c.calls.push(patch); };
  c.invoke = async (cmd) => {
    if (cmd === 'ge_proton_install') return protons.find((n) => n.startsWith('GE-Proton'));
    assert.equal(cmd, 'proton_now');
    const picked = c.S.settings.proton_pick;
    return { runner: protons.includes(picked) ? picked : protons[0] || null, ge: protons.some((n) => n.startsWith('GE')), protons };
  };
  const code = ['loadProton', 'protonPick', 'setProton', 'protonRow', 'geRow', 'geInstall'].map((n) => fn(app, n));
  vm.runInContext([...code, fn(tv, 'protonItem', '  '), fn(tv, 'tvProtonSheet', '  ')].join('\n'), c);
  return c;
}
const row = (name, note, control) => `[${name}] ${note} ${control}\n`;

test('Settings lists the Protons on this PC, with Automatic first and picked', async () => {
  const c = pc(BOTH);
  await c.loadProton();
  const html = c.geRow(row);
  assert.match(html, /<option value="" selected>Automatic<\/option><option value="GE-Proton10-4">GE-Proton10-4<\/option><option value="proton-cachyos-10\.0">/);
  assert.match(html, /Automatic takes the newest GE-Proton/);
});

test('with one Proton or none there is nothing to pick', async () => {
  for (const protons of [[], ['GE-Proton10-4']]) {
    const c = pc(protons);
    await c.loadProton();
    assert.doesNotMatch(c.geRow(row), /<select/);
    assert.equal(c.protonItem(), '');
  }
});

test('the one picked is saved, and Settings says at once what plays Windows recomps', async () => {
  const c = pc(BOTH);
  await c.loadProton();
  await c.setProton('proton-cachyos-10.0');
  assert.deepEqual({ ...c.calls[0] }, { proton_pick: 'proton-cachyos-10.0' });
  const html = c.geRow(row);
  assert.match(html, /Windows recomps play through proton-cachyos-10\.0/);
  assert.match(html, /<option value="proton-cachyos-10\.0" selected>/);
  assert.equal(c.S.pc.proton, 'proton-cachyos-10.0');
});

test('a picked Proton that is gone stays picked, and both screens say Automatic is used', async () => {
  const c = pc(['GE-Proton10-4'], 'proton-cachyos-10.0');
  await c.loadProton();
  for (const html of [c.geRow(row), c.protonItem()]) assert.match(html, /proton-cachyos-10\.0 isn't on this PC any more\. Until it's back, Automatic is used\./);
  assert.match(c.geRow(row), /<option value="proton-cachyos-10\.0" selected>/);
});

test('Big Picture has the same list and saves the same setting', async () => {
  const c = pc(BOTH);
  await c.loadProton();
  assert.match(c.protonItem(), /data-tvact="proton" data-val="Automatic"/);
  c.tvProtonSheet();
  const [items] = c.sheets;
  assert.deepEqual([...items].map((x) => x.label), ['✓ Automatic', ...BOTH]);
  await items[2].run();
  assert.equal(c.S.settings.proton_pick, 'proton-cachyos-10.0');
  assert.match(c.protonItem(), /data-val="proton-cachyos-10\.0"/);
});

test('getting GE-Proton while another one is picked does not say that it plays them now', async () => {
  const c = pc(BOTH, 'proton-cachyos-10.0');
  await c.geInstall();
  assert.deepEqual([...c.toasts], ['GE-Proton10-4 is installed.']);
});
