import { test } from "node:test";
import assert from "node:assert/strict";
import { closest, DIRECTORS, slips, distance, plain } from "../spelling.js";

const list = ["Forrest Gump", "Interstellar", "Ratatouille", "Breaking Bad", "Wednesday", "Stranger Things", "The Mandalorian", "Spider-Man", "Bad Boys", "Up",
  "Bryan Cranston", "Quentin Tarantino", "Christopher Nolan", "Tom Hanks", "Leonardo DiCaprio", "Scarlett Johansson", "Penélope Cruz"].map((name) => ({ name }));
const first = (typed) => closest(typed, list)[0]?.name;

test("typos find what was meant", () => {
  for (const [typed, meant] of [["forest gump", "Forrest Gump"], ["interstelar", "Interstellar"], ["ratatoullie", "Ratatouille"], ["braking bad", "Breaking Bad"],
    ["wensday", "Wednesday"], ["stranger thigns", "Stranger Things"], ["mandolorian", "The Mandalorian"], ["spiderman", "Spider-Man"], ["brian cranstn", "Bryan Cranston"],
    ["quinten tarantino", "Quentin Tarantino"], ["christopher nolen", "Christopher Nolan"], ["tom hnaks", "Tom Hanks"], ["leonardo dicapro", "Leonardo DiCaprio"],
    ["scarlet johanson", "Scarlett Johansson"], ["penelope cruz", "Penélope Cruz"]]) assert.equal(first(typed), meant, typed);
});

test("a proper spelling is no typo, and nonsense finds nothing", () => {
  assert.equal(closest("breaking", list)[0].off < 0.5, true);
  assert.equal(distance(plain("Tom Hanks"), plain("Tom Hanks")), 0);
  assert.deepEqual(closest("zzzzqq", list), []);
  assert.deepEqual(closest("up", list), [], "too short to guess");
  assert.equal(slips("hnaks", "hanks"), 1, "swapped letters are one slip");
});

test("directors are found however they are typed", () => {
  const list = DIRECTORS.map((name) => ({ name }));
  for (const [typed, name] of [["david linch", "David Lynch"], ["greta gerwing", "Greta Gerwig"], ["bong joon hoo", "Bong Joon Ho"], ["stanly kubrik", "Stanley Kubrick"]]) assert.equal(closest(typed, list)[0]?.name, name);
});
