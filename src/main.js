import { createStore } from './storage/store.js';
import { startApp } from './ui/app.js';
import { buildDemoState } from './dev/demo.js';

const params = new URLSearchParams(location.search);
const demo = params.has('demo');

// The clock can be shifted by whole days (demo mode scrubs time with it).
const offset = { days: 0 };
const clock = { offset, now: () => new Date(Date.now() + offset.days * 86400000) };

const store = createStore();
let state;
let status;
if (demo) {
  state = buildDemoState(new Date());
  status = 'demo';
} else {
  ({ state, status } = store.load());
}

startApp({ root: document.getElementById('app'), store, state, status, clock, demo });
