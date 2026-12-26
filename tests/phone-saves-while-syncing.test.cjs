// The phone's Saves page while a save syncs: its list was thrown away and every game's copies were
// read again at each step, so it went back to "Loading…" two or three times for one save.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const phone = fs.readFileSync(path.join(__dirname, '../ui/phone.js'), 'utf8');
const from = phone.indexOf('  // A copy made or sent after a game: the Saves tab reads');
const listeners = phone.slice(from, phone.indexOf('  // A copy went up or came down: what\'s in the cloud'));

// Which of these events make the page read its list again.
function readsAgain(events) {
  const heard = [], S = {};
  const c = vm.createContext({ S, soon() {}, T: { event: { listen: (name, f) => heard.push([name, f]) } } });
  vm.runInContext(listeners, c);
  return events.map(([name, payload]) => {
    S.savesAll = { games: [] };
    for (const [on, f] of heard) if (on === name) f({ payload });
    return S.savesAll === null;
  });
}

test('the list stays while a save is looked at and goes up, and is read again once that is over', () => {
  const steps = ['check', 'up', 'idle'].map((phase) => ['save-sync', { id: 'game', phase }]);
  assert.deepEqual(readsAgain(steps), [false, false, true]);
});

test('a new copy made after a game is read at once', () => {
  assert.deepEqual(readsAgain([['saves', { id: 'game' }]]), [true]);
});
