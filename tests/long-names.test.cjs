'use strict';
// #1796: a name too long for its line, under a cover on the desktop and in Big Picture. It has the size
// of the other names, slides to its end under the pointer or the focus, waits there and comes back.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (f) => fs.readFileSync(path.join(__dirname, '../ui', f), 'utf8');
const app = read('app.js'), tv = read('tv.js');
const css = (read('app.css') + read('tv.css')).replace(/\/\*[^]*?\*\//g, '');
const line = (src, start) => src.split('\n').find((l) => l.trimStart().startsWith(start)) + '\n';
const fn = (src, name) => src.match(new RegExp(`^( *)function ${name}\\([^]*?^\\1}`, 'm'))[0] + '\n';

// A name on a 200 px line, 10 px a letter at the size its tile gives it (20 px). `least`: what the
// browser says a text that fits takes up.
function name(text, short, least = 200) {
  return {
    dataset: short ? { full: text, short } : {}, clientWidth: 200, text,
    style: { fontSize: '', props: {}, setProperty(k, v) { this.props[k] = v; } },
    classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, contains(c) { return this.set.has(c); } },
    get textContent() { return this.text; }, set textContent(v) { this.text = v; },
    get childNodes() { return [{ nodeType: 3, data: this.text }]; },
    set innerHTML(h) { this.text = h.replace(/<[^>]*>/g, ''); },
    querySelector: () => null,
    get scrollWidth() { return Math.max(least, this.text.length * 10 * (parseFloat(this.style.fontSize) || 20) / 20); },
  };
}
// The real fitting, on names under covers: the desktop's and Big Picture's.
const FITS = {
  desktop(el) {
    const c = vm.createContext({ getComputedStyle: () => ({ fontSize: '20px' }) });
    vm.runInContext(line(app, 'const esc =') + line(app, 'const tooLong =') + fn(app, 'fitOne') + fn(app, 'fitBatch'), c);
    c.fitBatch([el]);
  },
  'Big Picture'(el) {
    const c = vm.createContext({ getComputedStyle: () => ({ fontSize: '20px' }), root: null, $$: (sel) => (sel === '.tv-name' ? [el] : []) });
    vm.runInContext(line(app, 'const esc =') + line(app, 'const shortName =') + line(app, 'const tooLong =') + line(tv, 'const nameText =') + line(tv, 'const nameHtml =')
      + line(tv, 'const FIT =') + fn(tv, 'fitReset') + fn(tv, 'fitName') + fn(tv, 'fitAll'), c);
    c.fitAll();
  },
};
for (const [where, fit] of Object.entries(FITS)) {
  test(`${where}: a name a little too long slides instead of getting smaller`, () => {
    const el = name('Orchard Harbor Town HD');
    fit(el);
    assert.equal(el.style.fontSize, '');
    assert.ok(el.classList.contains('long'));
    assert.equal(el.style.props['--shift'], '-28px');
  });

  test(`${where}: the short name comes first, in the same size`, () => {
    const el = name('Harbor Town 64: Recompiled', 'Harbor Town 64');
    fit(el);
    assert.equal(el.text, 'Harbor Town 64');
    assert.equal(el.style.fontSize, '');
    assert.ok(!el.classList.contains('long'));
  });

  test(`${where}: a name that fits stays as it is when the browser rounds its width up by a pixel`, () => {
    const el = name('Harbor Town', undefined, 201);
    fit(el);
    assert.equal(el.style.fontSize, '');
    assert.ok(!el.classList.contains('long'));
  });
}

test('a date on a game\'s page keeps its size when the browser rounds its width up by a pixel', () => {
  const el = name('Dec 25, 2026', undefined, 201);
  const c = vm.createContext({ getComputedStyle: () => ({ fontSize: '20px' }), $$: (sel) => (sel === '.stats b' ? [el] : []), FIT_LATER: new Set(), FIT_IO: null });
  vm.runInContext(line(app, 'const tooLong =') + fn(app, 'fitBatch') + fn(app, 'fitTitles'), c);
  c.fitTitles({});
  assert.equal(el.style.fontSize, '');
});

// What a rule, or one step of @keyframes, sets.
function sets(src, sel) {
  const body = [...src.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].trim().split(',').includes(sel)).map((m) => m[2]).join(';');
  return Object.fromEntries(body.split(';').filter((d) => d.includes(':')).map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]));
}
const steps = (css.match(/@keyframes glide\{((?:[^{}]*\{[^{}]*\})*)\}/) || [])[1] || '';
const glide = sets(css, '.glide');
// A 260 px name on a 200 px line, as the fitting leaves it: 60 px too long and 8 to spare.
const VARS = { ...glide, '--shift': '-68px', '--glide': '2s' };
const filled = (v) => String(v).replace(/var\((--[\w-]+)\)/g, (m, k) => filled(VARS[k]));
const px = (v) => vm.runInNewContext(v.replace(/calc/g, '').replace(/100%/g, '260').replace(/([\d.]+)em/g, '($1*14.5)').replace(/px/g, ''));
// How much of the name shows at `x` on its line (0 to 1), with the name where `at` puts it.
function shown(at, x) {
  const slid = at.transform === 'none' ? 0 : px(filled(at.transform).replace('translateX', ''));
  const left = px(filled(at['mask-position']).replace(/ 0$/, ''));
  const size = px(filled(glide['--mask']).match(/\/(.*) 100% no-repeat/)[1]);
  const edge = px(glide['--edge']);
  const inMask = x - slid - left;
  return Math.max(0, Math.min(1, inMask / edge, (size - inMask) / edge));
}

test('a long name slides to its end, waits there and comes back, once', () => {
  assert.equal(sets(steps, '0%').transform, 'none');
  assert.equal(sets(steps, '100%').transform, 'none');
  for (const step of ['33%', '67%']) assert.equal(sets(steps, step).transform, 'translateX(var(--shift))', step);
  for (const sel of ['.tile:hover .glide', '.tile-b:focus-visible .glide', '.tv-stage .f .glide', '.tv-cell:has(.f) .glide', '.tv-hero .glide']) {
    assert.match(filled(sets(css, sel).animation), /^glide calc\(2s\*3\) linear \.25s both$/, sel);
  }
});

test('only the edge the name goes on past fades: the right one at its beginning, the left one at its end', () => {
  const start = sets(steps, '100%'), end = sets(steps, '33%');
  assert.deepEqual([shown(start, 0), Math.round(shown(start, 200) * 10)], [1, 0]);
  assert.deepEqual([shown(end, 0), shown(end, 191)], [0, 1]);
});

test('without animations a long name is at its end under the pointer or the focus, and the big one in Big Picture at its beginning', () => {
  for (const sel of ['.tile:hover .glide', '.tile-b:focus-visible .glide', '.tv-stage .f .glide', '.tv-cell:has(.f) .glide']) {
    const at = sets(css, sel);
    assert.deepEqual([shown(at, 0), shown(at, 191)], [0, 1], sel);
  }
  assert.equal(sets(css, '.tv-hero .glide').transform, undefined);
});
