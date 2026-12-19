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
  if (u.hostname === "www.wikidata.org") {
    const action = u.searchParams.get("action");
    if (action === "wbsearchentities") {
      const pid = { "Netflix ID": "P1874", "Apple TV movie ID": "P9586" }[u.searchParams.get("search")];
      return json({ search: pid ? [{ id: "P9", label: "something else" }, { id: pid, label: u.searchParams.get("search") }] : [] });
    }
    const value = (v) => [{ rank: "normal", mainsnak: { datavalue: { value: v } } }];
    return json({ entities: {
      P1874: { claims: { P1630: value("https://www.netflix.com/title/$1") } },
      P9586: { claims: { P1630: value("https://tv.apple.com/movie/$1") } },
      Q42: { claims: { P1874: value("80234304") } },
      // Red One-style flop: decent TMDB score, 31% on Rotten Tomatoes (an older 40% too).
      Q99: { claims: { P444: [
        { rank: "normal", mainsnak: { datavalue: { value: "40%" } }, qualifiers: { P447: [{ datavalue: { value: { id: "Q105584" } } }] } },
        { rank: "normal", mainsnak: { datavalue: { value: "31%" } }, qualifiers: { P447: [{ datavalue: { value: { id: "Q105584" } } }] } },
        { rank: "normal", mainsnak: { datavalue: { value: "38/100" } }, qualifiers: { P447: [{ datavalue: { value: { id: "Q150248" } } }] } },
      ] } },
    } });
  }
  if (/\/movie\/7\/(recommendations|similar)$/.test(u.pathname)) return json({ results: u.searchParams.get("page") === "2" ? [] : [{ id: 1, vote_count: 500 }, { id: 2, vote_count: 500 }, { id: 3, vote_count: 500 }, { id: 4, vote_count: 500 }] });
  if (u.pathname.endsWith("/movie/2")) return json({ id: 2, title: "B", vote_average: 7, original_language: "fr", release_date: "1985-01-01", runtime: 95, genres: [{ id: 27, name: "Horror" }],
    "watch/providers": { results: { US: { rent: [{ provider_name: "Apple TV", logo_path: "/a.png" }] } } } });
  // A flop: on Netflix and short, but rated 4.8.
  if (u.pathname.endsWith("/movie/3")) return json({ id: 3, title: "Flop", vote_average: 4.8, release_date: "2015-01-01", runtime: 90, genres: [{ id: 80, name: "Crime" }],
    "watch/providers": { results: { US: { flatrate: [{ provider_name: "Netflix", logo_path: "/n.png" }] } } } });
  if (u.pathname.endsWith("/movie/4")) return json({ id: 4, title: "Hyped", vote_average: 6.9, release_date: "2024-11-01", runtime: 120, genres: [{ id: 35, name: "Comedy" }],
    external_ids: { wikidata_id: "Q99" }, "watch/providers": { results: { US: { flatrate: [{ provider_name: "Netflix", logo_path: "/n.png" }] } } } });
  if (u.pathname.endsWith("/discover/movie")) {
    const gte = u.searchParams.get("primary_release_date.gte") || "";
    if (gte) return json({ page: 1, total_pages: gte.startsWith("1980") ? 2 : 1, total_results: gte.startsWith("1980") ? 30 : 10, results: [{ id: Number(gte.slice(0, 4)), title: gte }] });
  }
  if (u.pathname.endsWith("/discover/movie")) return json({ page: 1, total_pages: 900, total_results: 18000, results: [{ id: 1, title: "A", release_date: "2020-01-01", poster_path: "/a.jpg" }] });
  if (u.pathname.endsWith("/movie/1")) return json({
    id: 1, title: "A", vote_average: 7.2, release_date: "2020-05-01", external_ids: { wikidata_id: "Q42" }, runtime: 101, poster_path: "/a.jpg", genres: [{ id: 35, name: "Comedy" }],
    "watch/providers": { results: { US: { link: "https://www.themoviedb.org/movie/1/watch", flatrate: [
      { provider_name: "Netflix", logo_path: "/n.png" }, { provider_name: "HBO Max Amazon Channel", logo_path: "/c.png" }],
      rent: [{ provider_name: "Google Play Movies", logo_path: "/g.png" }, { provider_name: "Some Shop", logo_path: "/s.png" }] } } },
    videos: { results: [{ site: "YouTube", type: "Teaser", key: "t" }, { site: "YouTube", type: "Trailer", official: true, key: "abc" }] },
    release_dates: { results: [{ iso_3166_1: "US", release_dates: [{ certification: "" }, { certification: "PG-13" }] }] },
  });
  return json({}, 404);
};
const { discoverParams, discover, details, serviceFor, likeThis } = await import("../lib/tmdb.js");
const { rank, clashes, moodSpec } = await import("../engine.js");

test("clashes finds skips that contradict a mood", () => {
  assert.deepEqual(clashes(moodSpec("laugh"), ["comedy", "war"]), ["comedy"]);
  assert.deepEqual(clashes(moodSpec("cry"), ["drama"]), ["drama"]);
  assert.deepEqual(clashes(moodSpec("feelgood"), ["comedy"]), [], "feel-good has other genres");
  assert.deepEqual(clashes(moodSpec("scary"), ["horror"]), ["horror"]);
  assert.deepEqual(clashes(moodSpec("any"), ["comedy", "drama"]), []);
});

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

test("new skips work and never cancel the mood", async () => {
  const c = await discoverParams({ services: "netflix", mood: "action", skip: "comedy,documentary,western" });
  assert.deepEqual(c.without_genres.split(",").map(Number).sort((a, b) => a - b), [27, 35, 37, 99]);
  const laugh = await discoverParams({ services: "netflix", mood: "laugh", skip: "comedy,war" });
  assert.equal(laugh.with_genres, "35", "Laugh out loud keeps comedy");
  const epic = await discoverParams({ services: "netflix", mood: "epic", skip: "fantasy" });
  assert.equal(epic.with_genres, "12", "one of two genres can go");
  const epic2 = await discoverParams({ services: "netflix", mood: "epic", skip: "fantasy,adventure" });
  assert.equal(epic2.with_genres, "12|14", "but not both");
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

test("service logos open the movie itself", async () => {
  const m = await details(1);
  assert.equal(m.providers[0].url, "https://www.netflix.com/title/80234304");
  assert.equal(m.providers[0].exact, true);
  assert.equal(m.store[0].url, "https://play.google.com/store/search?q=A&c=movies");
  assert.equal(m.store[1].url, "https://www.themoviedb.org/movie/1/watch", "unknown stores fall back to the where-to-watch page");
  const b = await details(2);
  assert.equal(b.store[0].url, "https://tv.apple.com/search?term=B", "no Wikidata item: search on the store");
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

test("languages filter by original language and take turns", async () => {
  const fr = await discoverParams({ services: "netflix", langs: "fr" });
  assert.equal(fr.with_original_language, "fr");
  assert.equal(fr["vote_count.gte"], 150, "foreign films need fewer votes");
  const en = await discoverParams({ services: "netflix", langs: "en" });
  assert.equal(en["vote_count.gte"], 500);
  const any = await discoverParams({ services: "netflix" });
  assert.equal(any.with_original_language, undefined);
  const junk = await discoverParams({ services: "netflix", langs: "xx", lang: "zz" });
  assert.equal(junk.with_original_language, undefined, "unknown codes are ignored");
  calls.length = 0;
  await discover({ services: "netflix", langs: "fr,ko" }, { full: false });
  const asked = calls.filter((u) => u.pathname.endsWith("/discover/movie")).map((u) => u.searchParams.get("with_original_language"));
  assert.deepEqual(asked.sort(), ["fr", "ko"]);
});

test("because you liked keeps the chosen languages", async () => {
  const fr = await likeThis({ id: "7", services: "netflix", time: "any", anywhere: "1", langs: "fr" });
  assert.deepEqual(fr.movies.map((m) => m.id), [2]);
});

test("badly rated movies are left out", async () => {
  const p = await discoverParams({ services: "netflix", mood: "heist" });
  assert.equal(p["vote_average.gte"], 6.5);
  const kids = await discoverParams({ services: "netflix", kids: "1" });
  assert.equal(kids["vote_average.gte"], 6);
  const classic = await discoverParams({ services: "netflix", mood: "classic" });
  assert.equal(classic["vote_average.gte"], 7.5, "a mood's own higher bar wins");
  const liked = await likeThis({ id: "7", services: "netflix", time: "any" });
  assert.ok(!liked.movies.some((m) => m.id === 3), "the 4.8 flop is dropped");
});

test("better-rated movies rise in the queue", () => {
  const order = rank([{ id: 1, rating: 6.6 }, { id: 2, rating: 8.4 }], {}, () => 0);
  assert.deepEqual(order.map((m) => m.id), [2, 1]);
});

test("movies critics panned are left out, and new releases wait 3 months", async () => {
  const hyped = await details(4);
  assert.deepEqual(hyped.critics, { rt: 31, mc: 38 });
  const liked = await likeThis({ id: "7", services: "netflix", time: "any" });
  assert.ok(!liked.movies.some((m) => m.id === 4), "31% on Rotten Tomatoes is dropped");
  const fine = await details(1);
  assert.deepEqual(fine.critics, { rt: null, mc: null }, "no score is fine");
  const p = await discoverParams({ services: "netflix", mood: "laugh" });
  assert.equal(p.sort_by, "vote_count.desc");
  const cutoff = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  assert.equal(p["primary_release_date.lte"], cutoff);
  const eighties = await discoverParams({ services: "netflix", decades: "1980" });
  assert.equal(eighties["primary_release_date.lte"], "1989-12-31");
  const classic = await discoverParams({ services: "netflix", mood: "classic" });
  assert.equal(classic["primary_release_date.lte"], "1999-12-31");
});

test("movies you passed on go to the back", () => {
  const order = rank([{ id: 1, rating: 7 }, { id: 2, rating: 7 }, { id: 3, rating: 7 }], { passed: [1] }, () => 0);
  assert.deepEqual(order.map((m) => m.id), [2, 3, 1]);
});
