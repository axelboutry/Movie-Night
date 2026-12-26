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
  if (u.pathname.endsWith("/discover/tv")) return json({ page: 1, total_pages: 2, total_results: 30, results: [{ id: 5, name: "Show", first_air_date: "2019-01-01", vote_average: 8.1 }] });
  if (u.pathname.endsWith("/tv/5")) return json({ id: 5, name: "Show", first_air_date: "2019-01-01", vote_average: 8.1, episode_run_time: [42], number_of_seasons: 3, created_by: [{ id: 8, name: "Cree" }], aggregate_credits: { cast: [{ id: 7, name: "Lead" }] },
    genres: [{ id: 18, name: "Drama" }], content_ratings: { results: [{ iso_3166_1: "US", rating: "TV-MA" }] },
    reviews: { results: [{ author: "kim", author_details: { username: "kim", rating: 9 }, content: "A **great** show. [Watch it](http://x) now.", url: "https://www.themoviedb.org/review/1" }] },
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
    credits: { cast: Array.from({ length: 8 }, (_, i) => ({ name: `Actor ${i + 1}` })), crew: [{ name: "Wren", job: "Writer" }, { id: 9, name: "Dee", job: "Director" }] },
    release_dates: { results: [{ iso_3166_1: "US", release_dates: [{ certification: "" }, { certification: "PG-13" }] }] },
  });
  if (u.pathname.endsWith("/search/person")) return json({ results: [
    { id: 31, name: "Tom", known_for_department: "Acting", profile_path: "/t.jpg", known_for: [{ media_type: "movie" }] },
    { id: 32, name: "Tom No Photo", known_for_department: "Acting", profile_path: null, known_for: [{ media_type: "movie" }] },
    { id: 34, name: "Tom Director", known_for_department: "Directing", profile_path: "/d.jpg", known_for: [{ media_type: "movie" }] },
    { id: 33, name: "Tom Sound", known_for_department: "Sound", profile_path: "/s.jpg", known_for: [{ media_type: "movie" }] },
  ] });
  if (u.pathname.endsWith("/person/31")) return json({ id: 31, name: "Tom", movie_credits: { cast: [
    { id: 50, title: "Big hit", release_date: "2000-01-01", vote_count: 900, vote_average: 6.1, character: "Bo" },
    { id: 1, title: "A", release_date: "2020-05-01", vote_count: 100, vote_average: 7.2, character: "Al" },
    { id: 1, title: "A", release_date: "2020-05-01", vote_count: 100, vote_average: 7.2, character: "Al's twin" },
    { id: 51, title: "Awards night", release_date: "2001-01-01", vote_count: 900, character: "Self - Host" },
    { id: 55, title: "Fluke", release_date: "2002-01-01", vote_count: 25, vote_average: 9.9, character: "Di" },
    { id: 52, title: "Obscure", release_date: "2002-01-01", vote_count: 2, character: "Cy" },
  ], crew: [
    { id: 53, title: "Directed", release_date: "2003-01-01", vote_count: 300, vote_average: 8, job: "Director" },
    { id: 54, title: "Only produced", release_date: "2004-01-01", vote_count: 90, job: "Producer" },
  ] }, tv_credits: { cast: [
    { id: 5, name: "Show", first_air_date: "2019-01-01", vote_count: 400, vote_average: 8.1, episode_count: 30, character: "Lead" },
    { id: 60, name: "Guest", first_air_date: "2010-01-01", vote_count: 4000, vote_average: 9, episode_count: 1, character: "Waiter" },
    { id: 62, name: "Late", first_air_date: "2010-01-01", vote_count: 400, vote_average: 9, episode_count: 9, genre_ids: [10767], character: "" },
  ], crew: [{ id: 61, name: "Made it", first_air_date: "2012-01-01", vote_count: 80, vote_average: 8.4, job: "Creator", episode_count: 1 }] } });
  if (/\/(movie\/1|tv\/5)\/watch\/providers$/.test(u.pathname)) return json({ results: { US: { flatrate: [{ provider_name: "Netflix" }] } } });
  if (u.pathname.endsWith("/person/popular")) return json({ results: [
    { id: 31, name: "Tom", known_for_department: "Acting", profile_path: "/t.jpg" },
    { id: 33, name: "Tom Sound", known_for_department: "Sound", profile_path: "/s.jpg" },
    { id: 34, name: "Tom Director", known_for_department: "Directing", profile_path: "/d.jpg" },
  ] });
  if (u.pathname.endsWith("/search/tv")) return json({ results: [{ id: 5, name: "Show", first_air_date: "2019-01-01" }] });
  if (u.pathname.endsWith("/search/movie")) return json({ results: [{ id: 1, title: "A" }, { id: 2, title: "B" }] });
  return json({}, 404);
};
const { discoverParams, discover, details, serviceFor, likeThis, search, searchPeople, person, names, shelve } = await import("../lib/tmdb.js");
const { rank, MOODS, PICKS, suits } = await import("../engine.js");

beforeEach(() => { calls.length = 0; });

test("a mood has to be the main thing about a pick", () => {
  const G = { action: 28, adventure: 12, animation: 16, comedy: 35, crime: 80, drama: 18, family: 10751, fantasy: 14, horror: 27, musical: 10402, mystery: 9648, romance: 10749, scifi: 878, thriller: 53, war: 10752 };
  const is = (mood, tags) => suits(mood, tags.split(" ").map((t) => G[t]));
  for (const [mood, tags, yes, title] of [
    ["scary", "thriller animation action comedy horror mystery", false, "Naruto: Blood Prison"],
    ["scary", "horror mystery thriller", true, "Hereditary"],
    ["scary", "animation horror", true, "animated horror"],
    ["scary", "comedy horror", false, "Zombieland"],
    ["laugh", "thriller crime comedy", false, "Pulp Fiction"],
    ["laugh", "animation family comedy", true, "Toy Story 3"],
    ["feelgood", "crime drama comedy", false, "The Wolf of Wall Street"],
    ["feelgood", "comedy family", true, "Home Alone"],
    ["action", "history drama war action", false, "Braveheart"],
    ["thrill", "action comedy thriller", false, "Bullet Train"],
    ["cry", "drama crime action", false, "Batman Begins"],
    ["cry", "drama romance", true, "Titanic"],
    ["romance", "action drama romance", false, "Top Gun"],
    ["romance", "comedy drama romance", true, "Crazy, Stupid, Love."],
  ]) assert.equal(is(mood, tags), yes, `${mood}: ${title}`);
  assert.ok(suits("any", [53]) && suits("scary", []), "nothing to go by: let it through");
});

test("every mood asks for something TMDB knows", () => {
  for (const m of MOODS) for (const id of m.want) assert.ok(PICKS.some((p) => p.id === id), `${m.name}: ${id}`);
});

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

test("turns choices into discover filters", async () => {
  const p = await discoverParams({ services: "hbo,apple,bogus", want: "comedy", skip: "superhero,war", rmax: "105", kids: "1", page: "3" });
  const providers = p.with_watch_providers.split("|").map(Number);
  assert.ok(providers.includes(1899) && providers.includes(350));
  assert.ok(!providers.includes(2), "Apple's rental store is not a subscription");
  assert.ok(!providers.includes(1825), "Amazon channels are left out");
  assert.equal(p.with_genres, "35");
  assert.deepEqual(p.without_genres.split(",").map(Number).sort((a, b) => a - b), [27, 10752]);
  assert.equal(p.without_keywords, "9715");
  assert.equal(p["with_runtime.lte"], 105);
  assert.equal(p["certification.lte"], "PG");
  assert.equal(p.page, 3);
});

test("AND, OR and NOT", async () => {
  const and = await discoverParams({ services: "netflix", want: "comedy,action", match: "all" });
  assert.equal(and.with_genres, "35,28", "Comedy AND Action");
  const or = await discoverParams({ services: "netflix", want: "comedy,action" });
  assert.equal(or.with_genres, "35|28", "Comedy OR Action");
  const not = await discoverParams({ services: "netflix", want: "thriller", skip: "romance" });
  assert.equal(not.with_genres, "53");
  assert.equal(not.without_genres, "10749", "Thriller NOT Romance");
  const same = await discoverParams({ services: "netflix", want: "comedy", skip: "comedy" });
  assert.equal(same.with_genres, "35", "a pick can't be both included and left out");
  assert.equal(same.without_genres, "");
});

test("themes narrow genres by keyword", async () => {
  const p = await discoverParams({ services: "netflix", want: "action,t:heist", skip: "t:zombies" });
  assert.equal(p.with_genres, "28");
  assert.equal(p.with_keywords, "10051");
  assert.equal(p.without_keywords, "12377");
  const all = await discoverParams({ services: "netflix", want: "t:heist,t:true", match: "all" });
  assert.equal(all.with_keywords, "10051,9672", "Heist AND true story");
  const unknown = await discoverParams({ services: "netflix", want: "t:folk" });
  assert.equal(unknown.with_keywords, "", "unknown themes are ignored");
});

test("horror with kids gives spooky family movies, not every PG movie", async () => {
  const p = await discoverParams({ services: "netflix", want: "horror", kids: "1" });
  assert.equal(p.with_genres, "10751|16|14");
  assert.deepEqual(p.with_keywords.split("|").map(Number).sort((a, b) => a - b), [3335, 162846]);
  assert.ok(!p.without_genres.split(",").includes("27"), "family horror-comedies are allowed");
  assert.equal(p["certification.lte"], "PG");
  const action = await discoverParams({ services: "netflix", want: "action", kids: "1" });
  assert.ok(action.without_genres.split(",").includes("27"), "otherwise kids rule out horror");
});

test("TV shows use TV genres and leave runtime alone", async () => {
  const p = await discoverParams({ services: "netflix", type: "tv", want: "action,scifi", match: "all", skip: "war", rmax: "100", decades: "1990" });
  assert.equal(p.with_genres, "10759,10765");
  assert.equal(p.without_genres, "10768");
  assert.equal(p["with_runtime.lte"], undefined);
  assert.equal(p["first_air_date.gte"], "1990-01-01");
  assert.equal(p["primary_release_date.gte"], undefined);
  assert.equal(p["vote_average.gte"], 7);
  const kids = await discoverParams({ services: "netflix", type: "tv", kids: "1" });
  assert.equal(kids.certification, "TV-Y|TV-Y7|TV-G|TV-PG");
  assert.equal(kids["certification.lte"], undefined);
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
  const anywhere = await likeThis({ id: "7", services: "netflix", anywhere: "1" });
  assert.deepEqual(anywhere.movies.map((m) => m.id), [1, 2]);
  assert.equal(anywhere.movies[1].store[0].name, "Apple TV");
  const noHorror = await likeThis({ id: "7", services: "netflix", anywhere: "1", skip: "horror" });
  assert.deepEqual(noHorror.movies.map((m) => m.id), [1]);
  const eighties = await likeThis({ id: "7", services: "netflix", anywhere: "1", decades: "1980" });
  assert.deepEqual(eighties.movies.map((m) => m.id), [2]);
});

test("new genres can be left out", async () => {
  const c = await discoverParams({ services: "netflix", want: "action", skip: "comedy,documentary,western" });
  assert.deepEqual(c.without_genres.split(",").map(Number).sort((a, b) => a - b), [35, 37, 99]);
});

test("needs at least one service", async () => {
  await assert.rejects(discoverParams({ services: "" }), RangeError);
});

test("long movies are allowed with no upper limit", async () => {
  const p = await discoverParams({ services: "netflix" });
  assert.equal(p["with_runtime.lte"], undefined);
  assert.equal(p["with_runtime.gte"], 60);
  assert.equal(p.with_genres, "");
  assert.equal(p.with_keywords, "");
  const odd = await discoverParams({ services: "netflix", rmin: "150", rmax: "90" });
  assert.equal(odd["with_runtime.lte"], 150, "longest can't be shorter than shortest");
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
  const fr = await likeThis({ id: "7", services: "netflix", anywhere: "1", langs: "fr" });
  assert.deepEqual(fr.movies.map((m) => m.id), [2]);
});

test("badly rated movies are left out", async () => {
  const p = await discoverParams({ services: "netflix", want: "t:heist" });
  assert.equal(p["vote_average.gte"], 6.5);
  const kids = await discoverParams({ services: "netflix", kids: "1" });
  assert.equal(kids["vote_average.gte"], 6);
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
  const p = await discoverParams({ services: "netflix", want: "comedy" });
  assert.equal(p.sort_by, "vote_count.desc");
  const cutoff = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  assert.equal(p["primary_release_date.lte"], cutoff);
  const eighties = await discoverParams({ services: "netflix", decades: "1980" });
  assert.equal(eighties["primary_release_date.lte"], "1989-12-31");
});

test("movies you passed on go to the back", () => {
  const order = rank([{ id: 1, rating: 7 }, { id: 2, rating: 7 }, { id: 3, rating: 7 }], { passed: [1] }, () => 0);
  assert.deepEqual(order.map((m) => m.id), [2, 3, 1]);
});

test("TV shows come with negative ids, seasons and reviews", async () => {
  const m = await details(-5);
  assert.equal(m.id, -5);
  assert.equal(m.kind, "tv");
  assert.equal(m.title, "Show");
  assert.equal(m.year, 2019);
  assert.equal(m.minutes, 42);
  assert.equal(m.seasons, 3);
  assert.deepEqual([m.directors, m.cast], [["Cree"], ["Lead"]]);
  assert.equal(m.cert, "TV-MA");
  assert.equal(m.letterboxd, null, "Letterboxd is films only");
  assert.deepEqual(m.reviews, [{ author: "kim", rating: 9, text: "A great show. Watch it now.", url: "https://www.themoviedb.org/review/1" }]);
  const film = await details(1);
  assert.equal(film.letterboxd, "https://letterboxd.com/tmdb/1/");
});

test("movies and shows together take turns", async () => {
  const both = await discover({ services: "netflix", kind: "both" }, { full: false });
  assert.equal(both.totalResults, 18030);
  const kinds = new Set([both.movies[0].kind]);
  const p2 = await discover({ services: "netflix", kind: "both", page: "2" }, { full: false });
  kinds.add(p2.movies[0].kind);
  assert.deepEqual([...kinds].sort(), ["movie", "tv"]);
  assert.equal(p2.movies[0].id, -5);
  const kids = await discover({ services: "netflix", kind: "tv", kids: "1" });
  assert.equal(kids.movies.length, 0, "a TV-MA show never reaches kids");
});

// Runs fn with TMDB finding these titles, each with its own US ratings.
async function withTitles(titles, fn) {
  const real = globalThis.fetch;
  const json = (body) => ({ ok: true, status: 200, json: async () => body });
  globalThis.fetch = async (url) => {
    const { pathname } = new URL(url);
    if (/\/discover\/|\/(recommendations|similar)$/.test(pathname)) return json({ page: 1, total_pages: 1, total_results: titles.length, results: titles.map((t) => ({ id: t.id, vote_count: 500 })) });
    const t = titles.find((x) => pathname.endsWith(`/${x.id}`));
    if (!t) return real(url);
    return json({ id: t.id, vote_average: 8, genres: [],
      "watch/providers": { results: { US: { flatrate: [{ provider_name: "Netflix" }] } } },
      release_dates: { results: [{ iso_3166_1: "US", release_dates: t.us.map((certification) => ({ certification })) }] },
      content_ratings: { results: t.us.map((rating) => ({ iso_3166_1: "US", rating })) } });
  };
  try { return await fn(); } finally { globalThis.fetch = real; }
}
const ids = (r) => r.movies.map((m) => Math.abs(m.id));

test("with kids, only movies rated G or PG get through", async () => {
  const titles = [
    { id: 901, us: ["PG"] }, { id: 902, us: ["", "G"] }, { id: 903, us: ["PG", "NR"] },
    { id: 904, us: ["R", "NR"] }, // American Psycho: R in theaters, plus an unrated cut
    { id: 905, us: ["PG", "R"] }, { id: 906, us: ["PG-13"] }, { id: 907, us: ["NR"] }, /* Nosferatu (1922) */ { id: 908, us: [] },
  ];
  await withTitles(titles, async () => {
    const safe = [901, 902, 903];
    assert.deepEqual(ids(await discover({ services: "netflix", want: "thriller", kids: "1", page: "41" })), safe);
    assert.deepEqual(ids(await discover({ services: "netflix", want: "horror", kids: "1", page: "45" })), safe, "spooky picks too");
    assert.deepEqual(ids(await discover({ services: "netflix", wall: "new", kids: "1", page: "42" }, { full: false })), safe, "the New releases posters too");
    assert.deepEqual(ids(await likeThis({ id: "990", services: "netflix", kids: "1" })), safe);
    assert.equal(ids(await discover({ services: "netflix", want: "thriller", page: "43" })).length, 8, "nothing is dropped without kids");
  });
});

test("with kids, only shows rated up to TV-PG get through", async () => {
  const titles = [{ id: 911, us: ["TV-PG"] }, { id: 912, us: ["TV-Y7"] }, { id: 913, us: ["TV-14"] }, { id: 914, us: ["TV-MA"] }, { id: 915, us: [] }, { id: 916, us: ["TV-PG", "TV-MA"] }];
  await withTitles(titles, async () => {
    assert.deepEqual(ids(await discover({ services: "netflix", kind: "tv", kids: "1", page: "44" })), [911, 912]);
    assert.deepEqual(ids(await likeThis({ id: "-991", services: "netflix", kids: "1" })), [911, 912], "an unrated show could be anything");
  });
});

test("reviews leave out ratings far from the title's average", async () => {
  const { reviewsOf } = await import("../lib/tmdb.js");
  const r = (author, rating) => ({ author, content: "words", author_details: { rating } });
  const out = reviewsOf({ results: [r("rant", 1), r("none", null), r("fan", 9), r("close", 8.5)] }, 8.6);
  assert.deepEqual(out.map((x) => x.author), ["close", "fan", "none"]);
});

test("details name the director and the main cast", async () => {
  const m = await details(1);
  assert.deepEqual(m.directors, ["Dee"]);
  assert.deepEqual(m.directorIds, [9]);
  assert.deepEqual(m.cast, ["Actor 1", "Actor 2", "Actor 3", "Actor 4", "Actor 5", "Actor 6"]);
  assert.deepEqual((await details(2)).cast, [], "no credits is fine");
});

test("title search returns movies", async () => {
  const { movies } = await search("a");
  assert.deepEqual(movies.map((m) => m.kind), ["movie", "movie"]);
  const tv = await search("a", "tv");
  assert.deepEqual(tv.movies.map((m) => [m.id, m.kind, m.title, m.year]), [[-5, "tv", "Show", 2019]], "shows are searched on their own");
});

test("people search keeps actors and directors with a photo", async () => {
  assert.deepEqual((await searchPeople("tom")).people.map((p) => [p.name, p.role]), [["Tom", "actor"], ["Tom Director", "director"]]);
  assert.deepEqual((await searchPeople(" ")).people, []);
});

test("a person's movies and shows are apart, highest rated first", async () => {
  const p = await person({ id: "31", services: "netflix" });
  assert.deepEqual(p.movies.map((m) => [m.id, m.on]), [[53, []], [1, ["netflix"]], [50, []], [55, []]],
    "directed ones count too, few-votes flukes wait at the end, no repeats, awards shows or obscure titles");
  assert.deepEqual(p.shows.map((m) => [m.id, m.kind, m.on]), [[-61, "tv", []], [-5, "tv", ["netflix"]]], "no guest spots or talk shows");
  await assert.rejects(person({ id: "x" }), RangeError);
});

test("new releases stand on one shelf each", () => {
  const m = (id, ...genreIds) => ({ id, genreIds });
  const shelves = shelve([m(1, 18, 27), m(2, 16, 10751, 35), m(3, 18), m(4, 18, 10749), m(5, 16, 28), m(6, 99)]);
  assert.deepEqual(shelves.map((s) => [s.name, s.movies.map((x) => x.id)]),
    [["Action", [5]], ["Horror", [1]], ["Family", [2]], ["Romance", [4]], ["Drama", [3]]]);
  assert.equal(shelve(Array.from({ length: 20 }, (_, i) => m(i + 1, 27)))[0].movies.length, 12);
});

test("lengths can be mixed, and ones that don't touch are separate searches", async () => {
  const spans = async (lengths) => {
    calls.length = 0;
    await discover({ services: "netflix", lengths, decades: "2010" + lengths.length }, { full: false });
    return calls.filter((u) => u.pathname.endsWith("/discover/movie")).map((u) => [u.searchParams.get("with_runtime.gte"), u.searchParams.get("with_runtime.lte")]);
  };
  assert.deepEqual(await spans("short,mid"), [["60", "120"]]);
  assert.deepEqual(await spans("short,long"), [["60", "90"], ["121", null]]);
});

test("shows can be picked by number of seasons", async () => {
  const ids = async (seasons) => (await discover({ services: "netflix", kind: "tv", seasons })).movies.map((m) => m.id);
  assert.deepEqual([await ids("2-4"), await ids("1"), await ids("5+"), await ids(""), await ids("1,2-4"), await ids("1,5+")], [[-5], [], [], [-5], [-5], []]);
});

test("the typo list has well-known titles and people", async () => {
  assert.deepEqual((await names({ kind: "people" })).names, [[31, "Tom", "actor", "/t.jpg"], [34, "Tom Director", "director", "/d.jpg"]]);
  assert.deepEqual((await names({ kind: "movie", part: "2" })).names, [[1, "A", 2020, "/a.jpg"]]);
  assert.equal(calls.filter((u) => u.pathname.endsWith("/discover/movie")).at(-1).searchParams.get("sort_by"), "vote_count.desc");
});
