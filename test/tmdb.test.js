// Run with `npm test`. Uses a fake TMDB, so no key or network is needed.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

process.env.TMDB_API_KEY = "test-key";
const calls = [];
globalThis.fetch = async (url) => {
  const u = new URL(url);
  calls.push(u);
  const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
  if (u.pathname.endsWith("/watch/providers/movie")) return json({ results: [
    { provider_id: 8, provider_name: "Netflix" },
    { provider_id: 1899, provider_name: "HBO Max" },
    { provider_id: 2, provider_name: "Apple TV" },
    { provider_id: 350, provider_name: "Apple TV+" },
    { provider_id: 1825, provider_name: "HBO Max Amazon Channel" },
  ] });
  if (u.pathname.endsWith("/search/keyword")) return json({ results: [{ id: 9715, name: "superhero" }] });
  if (u.pathname.endsWith("/discover/movie")) return json({ page: 1, total_pages: 900, total_results: 18000, results: [{ id: 1, title: "A", release_date: "2020-01-01", poster_path: "/a.jpg" }] });
  if (u.pathname.endsWith("/movie/1")) return json({
    id: 1, title: "A", release_date: "2020-05-01", runtime: 101, poster_path: "/a.jpg", genres: [{ id: 35, name: "Comedy" }],
    "watch/providers": { results: { US: { link: "https://www.themoviedb.org/movie/1/watch", flatrate: [
      { provider_name: "Netflix", logo_path: "/n.png" }, { provider_name: "HBO Max Amazon Channel", logo_path: "/c.png" }] } } },
    videos: { results: [{ site: "YouTube", type: "Teaser", key: "t" }, { site: "YouTube", type: "Trailer", official: true, key: "abc" }] },
    release_dates: { results: [{ iso_3166_1: "US", release_dates: [{ certification: "" }, { certification: "PG-13" }] }] },
  });
  return json({}, 404);
};
const { discoverParams, discover, details, serviceFor } = await import("../lib/tmdb.js");
const { rank } = await import("../engine.js");

beforeEach(() => { calls.length = 0; });

test("matches TMDB provider names to our services", () => {
  assert.equal(serviceFor("Netflix basic with Ads"), "netflix");
  assert.equal(serviceFor("Max"), "hbo");
  assert.equal(serviceFor("HBO Max"), "hbo");
  assert.equal(serviceFor("HBO Max Amazon Channel"), null);
  assert.equal(serviceFor("Amazon Prime Video with Ads"), "prime");
  assert.equal(serviceFor("Apple TV+"), "apple");
  assert.equal(serviceFor("Apple TV Channel"), null);
  assert.equal(serviceFor("Paramount Plus Essential"), "paramount");
  assert.equal(serviceFor("Tubi"), null);
});

test("turns quiz answers into discover filters", async () => {
  const p = await discoverParams({ services: "hbo,apple,bogus", mood: "laugh", time: "short", skip: "superhero,war", kids: "1", page: "3" });
  const providers = p.with_watch_providers.split("|").map(Number);
  assert.ok(providers.includes(1899) && providers.includes(350));
  assert.ok(!providers.includes(2), "Apple's rental store is not a subscription");
  assert.ok(!providers.includes(1825), "Amazon channels are left out");
  assert.equal(p.with_genres, "35");
  assert.deepEqual(p.without_genres.split(",").map(Number).sort(), [10752, 27]);
  assert.equal(p.without_keywords, "9715");
  assert.equal(p["with_runtime.lte"], 105);
  assert.equal(p["certification.lte"], "PG");
  assert.equal(p.page, 3);
});

test("needs at least one service", async () => {
  await assert.rejects(discoverParams({ services: "" }), RangeError);
});

test("long movies are allowed when time is any", async () => {
  const p = await discoverParams({ services: "netflix", mood: "any", time: "any" });
  assert.equal(p["with_runtime.lte"], undefined);
  assert.equal(p.with_genres, "");
});

test("details map runtime, services, trailer and rating", async () => {
  const m = await details(1);
  assert.equal(m.minutes, 101);
  assert.equal(m.year, 2020);
  assert.deepEqual(m.services, ["netflix"]);
  assert.equal(m.providers.length, 1);
  assert.equal(m.trailer, "https://www.youtube.com/watch?v=abc");
  assert.equal(m.cert, "PG-13");
  assert.match(m.poster, /w500\/a\.jpg$/);
});

test("discover caps pages at TMDB's limit and sends the key server-side", async () => {
  const r = await discover({ services: "netflix", mood: "cozy" }, { full: false });
  assert.equal(r.totalPages, 500);
  assert.equal(r.movies[0].title, "A");
  assert.ok(calls.every((u) => u.searchParams.get("api_key") === "test-key"));
});

test("rank drops seen movies and boosts the watchlist", () => {
  const list = Array.from({ length: 30 }, (_, i) => ({ id: i + 1 }));
  const out = rank(list, { seen: [1, 2], watch: [30] }, () => 0.5);
  assert.ok(!out.some((m) => m.id === 1 || m.id === 2));
  assert.equal(out.length, 28);
  assert.ok(out.findIndex((m) => m.id === 30) < 27);
});
