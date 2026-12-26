// The Back button logic from back.js, against a small stand-in for the browser's history.
import { test } from "node:test";
import assert from "node:assert/strict";
import { trackBack } from "../back.js";

function browser(entries = [null], at = 0) {
  let onPop;
  const shown = [];
  const win = { scrollY: 0, scrollTo: ({ top }) => { win.scrollY = top; }, addEventListener: (_, fn) => { onPop = fn; } };
  win.history = {
    get state() { return entries[at]; },
    pushState(s) { entries.splice(++at, Infinity, s); },
    replaceState(s) { entries[at] = s; },
    go(by) { if (entries[at + by] === undefined) { win.left = true; return; } at += by; onPop({ state: entries[at] }); },
  };
  const track = trackBack({ win, show: (p) => { shown.push(p.key); track(p); } });
  return { win, shown, back: () => win.history.go(-1), forward: () => win.history.go(1), visit: (key, y, more) => track(key && { key, ...more }, y), depth: () => at };
}

test("Back and Forward walk the screens, then Back leaves the site", () => {
  const b = browser();
  b.visit("front"); b.visit("q1"); b.visit("q1"); b.visit("q2", 300);
  b.back(); assert.equal(b.win.scrollY, 300); b.back(); b.forward();
  assert.deepEqual(b.shown, ["q1", "front", "q1"]);
  b.back(); assert.ok(!b.win.left);
  b.back(); assert.ok(b.win.left);
});

test("the app's own way back, and home, step back instead of adding screens", () => {
  const b = browser();
  b.visit("front"); b.visit("q1"); b.visit("q2"); b.visit("q1");
  assert.equal(b.depth(), 1);
  b.visit("q2"); b.visit("movie"); b.visit("front");
  assert.equal(b.depth(), 0);
  assert.deepEqual(b.shown, []);
});

test("Back during a load returns to where it started, and a finished load takes its place", () => {
  const b = browser();
  b.visit("front"); b.visit("q1"); b.visit(null); b.visit(null);
  b.back(); b.forward(); // nothing to go forward to
  assert.deepEqual(b.shown, ["q1"]);
  assert.equal(b.depth(), 1);
  b.visit(null); b.visit("movie"); b.back();
  assert.deepEqual(b.shown, ["q1", "q1"]);
});

test("setup is left behind, and a reload starts from the first screen", () => {
  const b = browser();
  b.visit("setup", 0, { replace: true }); b.visit("front");
  assert.equal(b.depth(), 0);
  const c = browser([{ n: 0 }, { n: 1 }, { n: 2 }], 2);
  c.visit("front");
  assert.equal(c.depth(), 0);
  c.forward(); assert.equal(c.depth(), 0);
});
