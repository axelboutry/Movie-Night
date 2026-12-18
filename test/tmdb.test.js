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
  if (u.pathname.endsWith("/search/keyword")) {
    const known = { superhero: 9715, halloween: 3335, ghost: 162846, "based on true story": 9672, heist: 10051, zombie: 12377 };
    const q = u.searchParams.get("query");
    return json({ results: known[q] ? [{ id: 1, name: q + " town" }, { id: known[q], name: q }] : [] });
  }
  if (/\/movie\/7\/(recommendations|similar)$/.test(u.pathname)) return json({ results: u.searchParams.get("page") === "2" ? [] : [{ id: 1, vote_count: 500 }, { id: 2, vote_count: 500 }] });
  if (u.pathname.endsWith("/movie/2")) return json({ id: 2, title: "B", release_date: "1985-01-01", runtime: 95, genres: [{ id: 27, name: "Horror" }],
    "watch/providers": { results: { US: { rent: [{ provider_name: "Apple TV", logo_path: "/a.png" }] } } } });
  if (u.pathname.endsWith("/discover/movie")) {
    const gte = u.searchParams.get("primary_release_date.gte") || "";
    if (gte) return json({ page: 1, total_pages: gte.startsWith("1980") ? 2 : 1, total_results: gte.startsWith("1980") ? 30 : 10, results: [{ id: Number(gte.slice(0, 4)), title: gte }] });
  }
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
const { discoverParams, discover, details, serviceFor, likeThis } = await import("../lib/tmdb.js");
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
  assert.deepEqual(p.without_genres.split(",").map(Number).sort((a, b) => a - b), [18, 27, 10752]);
  assert.equal(p.without_keywords, "9715");
  assert.equal(p["with_runtime.lte"], 105);
  assert.equal(p["certification.lte"], "PG");
  assert.equal(p.page, 3);
});

test("Scare me with kids gives spooky family movies, not every PG movie", async () => {
  const p = await discoverParams({ services: "netflix", mood: "scary", kids: "1" });
  assert.equal(p.with_genres, "10751|16|14");
  assert.deepEqual(p.with_keywords.split("|").map(Number).sort((a, b) => a - b), [3335, 162846]);
  assert.ok(!p.without_genres.split(",").includes("27"), "family horror-comedies are allowed");
  assert.equal(p["certification.lte"], "PG");
});

test("Scare me without kids is horror, even if horror was skipped", async () => {
  const p = await discoverParams({ services: "netflix", mood: "scary", skip: "horror,war" });
  assert.equal(p.with_genres, "27");
  assert.equal(p.without_genres, "10752");
  assert.equal(p["certification.lte"], undefined);
});

test("kids always rules out horror for other moods", async () => {
  const p = await discoverParams({ services: "netflix", mood: "action", kids: "1" });
  assert.equal(p.with_genres, "28");
  assert.ok(p.without_genres.split(",").includes("27"));
});

test("keyword moods fall back to genres when TMDB has no such keyword", async () => {
  const t = await discoverParams({ services: "netflix", mood: "true" });
  assert.equal(t.with_keywords, "9672");
  assert.equal(t.with_genres, "");
  const m = await discoverParams({ services: "netflix", mood: "mystery" });
  assert.equal(m.with_keywords, "");
  assert.equal(m.with_genres, "9648");
});

test("A classic looks for older, well-loved movies", async () => {
  const p = await discoverParams({ services: "netflix", mood: "classic" });
  assert.equal(p["primary_release_date.lte"], "1999-12-31");
  assert.equal(p["vote_count.gte"], 1500);
  assert.equal(p.sort_by, "vote_count.desc");
});

test("an aisle section narrows the mood by keyword", async () => {
  const p = await discoverParams({ services: "netflix", mood: "action", sub: "heist", skip: "superhero" });
  assert.equal(p.with_genres, "28");
  assert.equal(p.with_keywords, "10051");
  const z = await discoverParams({ services: "netflix", mood: "scary", sub: "zombies" });
  assert.equal(z.with_keywords, "12377");
  const none = await discoverParams({ services: "netflix", mood: "scary", sub: "folk" });
  assert.equal(none.with_keywords, "", "unknown keywords fall back to the whole aisle");
});

test("rent or buy drops the service filter", async () => {
  const p = await discoverParams({ services: "netflix", anywhere: "1" });
  assert.equal(p.with_watch_providers, undefined);
  assert.match(p.with_watch_monetization_types, /rent/);
});

test("decades next to each other are one range, others take turns", async () => {
  const one = await discoverParams({ services: "netflix", decades: "1980,1990" });
  assert.equal(one["primary_release_date.gte"], "1980-01-01");
  assert.equal(one["primary_release_date.lte"], "1999-12-31");
  const r = await discover({ services: "netflix", decades: "1980,2010" }, { full: false });
  assert.equal(r.totalResults, 40);
  assert.equal(r.totalPages, 3);
  const p2 = await discover({ services: "netflix", decades: "1980,2010", page: "2" }, { full: false });
  assert.equal(p2.movies[0].title, "2010-01-01");
});

test("because you liked keeps only what fits tonight", async () => {
  const mine = await likeThis({ id: "7", services: "netflix", time: "any" });
  assert.deepEqual(mine.movies.map((m) => m.id), [1]);
  const anywhere = await likeThis({ id: "7", services: "netflix", time: "any", anywhere: "1" });
  assert.deepEqual(anywhere.movies.map((m) => m.id), [1, 2]);
  assert.equal(anywhere.movies[1].store[0].name, "Apple TV");
  const noHorror = await likeThis({ id: "7", services: "netflix", time: "any", anywhere: "1", skip: "horror" });
  assert.deepEqual(noHorror.movies.map((m) => m.id), [1]);
  const eighties = await likeThis({ id: "7", services: "netflix", time: "any", anywhere: "1", decades: "1980" });
  assert.deepEqual(eighties.movies.map((m) => m.id), [2]);
});

test("needs at least one service", async () => {
  await assert.rejects(discoverParams({ services: "" }), RangeError);
});

test("long movies are allowed when time is any", async () => {
  const p = await discoverParams({ services: "netflix", mood: "any", time: "any" });
  assert.equal(p["with_runtime.lte"], undefined);
  assert.equal(p.with_genres, "");
  assert.equal(p.with_keywords, "");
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
