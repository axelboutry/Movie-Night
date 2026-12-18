// Letterboxd feed parsing and export matching, against fakes.
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.TMDB_API_KEY = "test-key";
const FEED = `<?xml version="1.0"?><rss><channel>
<item><title>Heat, 1995 - ★★★★½</title><letterboxd:watchedDate>2026-12-01</letterboxd:watchedDate>
<letterboxd:filmTitle>Heat</letterboxd:filmTitle><letterboxd:filmYear>1995</letterboxd:filmYear>
<letterboxd:memberRating>4.5</letterboxd:memberRating><tmdb:movieId>949</tmdb:movieId>
<description><![CDATA[ <p><img src="https://a.ltrbxd.com/heat.jpg"/></p> ]]></description></item>
<item><title>Amélie &amp; friends</title><letterboxd:filmTitle>Am&#233;lie</letterboxd:filmTitle><letterboxd:filmYear>2001</letterboxd:filmYear><tmdb:movieId>194</tmdb:movieId></item>
<item><title>My favourite list</title><description>a list</description></item>
</channel></rss>`;
globalThis.fetch = async (url) => {
  const u = new URL(url);
  const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => body });
  if (u.hostname === "letterboxd.com") return u.pathname === "/someone/rss/" ? json(FEED) : json("", 404);
  if (u.pathname.endsWith("/search/movie")) {
    const q = u.searchParams.get("query"), y = u.searchParams.get("primary_release_year");
    if (q === "Heat" && y === "1995") return json({ results: [{ id: 949, title: "Heat", release_date: "1995-12-15", poster_path: "/h.jpg" }] });
    if (q === "Paddington 2" && !y) return json({ results: [{ id: 346648, title: "Paddington 2", release_date: "2017-11-09" }] });
    return json({ results: [] });
  }
  return json({}, 404);
};
const { feed, parseFeed, match } = await import("../lib/letterboxd.js");

test("reads films, ratings and posters from the feed and skips lists", () => {
  const films = parseFeed(FEED);
  assert.equal(films.length, 2);
  assert.deepEqual(films[0], { id: 949, title: "Heat", year: 1995, rating: 4.5, watched: "2026-12-01", poster: "https://a.ltrbxd.com/heat.jpg" });
  assert.equal(films[1].title, "Amélie");
  assert.equal(films[1].rating, null);
});

test("checks the username and reports unknown members", async () => {
  await assert.rejects(feed("not a name!"), RangeError);
  await assert.rejects(feed("nobody"), /no Letterboxd member/);
  assert.equal((await feed("@someone")).films.length, 2);
});

test("matches export rows to TMDB, retrying without the year", async () => {
  const { films } = await match([{ title: "Heat", year: "1995" }, { title: "Paddington 2", year: "2018" }, { title: "Nope", year: "" }]);
  assert.equal(films[0].movie.id, 949);
  assert.equal(films[1].movie.id, 346648);
  assert.equal(films[2].movie, null);
});
