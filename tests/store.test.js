import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createState, createStore, validateState, serialize, parseImport, migrate, exportFilename,
  StateError, STORAGE_KEY, BACKUP_KEY,
} from '../src/storage/store.js';
import { memoryStorage, mkHabit, mkCheckin, mkState } from './helpers.js';

const sample = () => mkState({ events: [mkCheckin('h1', '2026-12-01', { mood: 2, note: 'hi' })] });

test('a fresh state is valid', () => {
  assert.deepEqual(validateState(createState()), []);
});

test('serialize and parseImport round-trip', () => {
  const s = sample();
  assert.deepEqual(parseImport(serialize(s)), s);
});

test('parseImport: rejects bad JSON, newer versions and missing versions', () => {
  assert.throws(() => parseImport('{nope'), (e) => e instanceof StateError && e.code === 'bad-json');
  assert.throws(() => parseImport(JSON.stringify({ version: 99 })), (e) => e.code === 'too-new');
  assert.throws(() => parseImport(JSON.stringify({ habits: [] })), (e) => e.code === 'no-version');
  assert.throws(() => parseImport('[]'), (e) => e.code === 'not-an-object');
});

test('parseImport: rejects unsound data with a readable reason', () => {
  const bad = mkState({ habits: [mkHabit({ schedule: { type: 'weekly', n: 0 } })] });
  assert.throws(() => parseImport(serialize(bad)), (e) => e.code === 'invalid' && /weekly/.test(e.message));
  const twice = mkState({ events: [mkCheckin('h1', '2026-12-01'), mkCheckin('h1', '2026-12-01', { id: 'other' })] });
  assert.throws(() => parseImport(serialize(twice)), (e) => /two check-ins/.test(e.message));
  const orphan = mkState({ events: [mkCheckin('ghost', '2026-12-01')] });
  assert.throws(() => parseImport(serialize(orphan)), (e) => /unknown habit/.test(e.message));
});

test('parseImport: a check-in with an unknown flower is rejected, a missing one is fine', () => {
  const bad = mkState({ events: [mkCheckin('h1', '2026-12-01', { family: 'cactus' })] });
  assert.throws(() => parseImport(serialize(bad)), (e) => /unknown plant/.test(e.message));
  const ok = mkState({ events: [mkCheckin('h1', '2026-12-01', { family: 'daisy' })] });
  assert.doesNotThrow(() => parseImport(serialize(ok)));
});

test('migrate: fills in missing settings with defaults', () => {
  const out = migrate({ version: 1, settings: { sound: false }, habits: [], events: [] });
  assert.equal(out.settings.sound, false);
  assert.equal(out.settings.rolloverHour, 4);
});

test('store: new, then save and load round-trips', () => {
  const store = createStore(memoryStorage());
  assert.equal(store.load().status, 'new');
  const s = sample();
  assert.equal(store.save(s), true);
  const loaded = store.load();
  assert.equal(loaded.status, 'ok');
  assert.deepEqual(loaded.state, s);
});

test('store: corrupt data is backed up, not silently destroyed', () => {
  const storage = memoryStorage({ [STORAGE_KEY]: '{definitely not json' });
  const loaded = createStore(storage).load();
  assert.equal(loaded.status, 'corrupt');
  assert.deepEqual(loaded.state, createState());
  assert.equal(storage.getItem(BACKUP_KEY), '{definitely not json');
});

test('store: never throws when storage is unavailable or full', () => {
  const broken = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('quota'); },
    removeItem() { throw new Error('blocked'); },
  };
  const store = createStore(broken);
  assert.equal(store.load().status, 'unavailable');
  assert.equal(store.save(sample()), false);
  assert.equal(store.clear(), false);
});

test('exportFilename: pixelgarden-YYYY-MM-DD.json', () => {
  assert.equal(exportFilename(new Date(2026, 11, 5)), 'pixelgarden-2026-12-05.json');
});
