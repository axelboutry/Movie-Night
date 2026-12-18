// Letterboxd, read-only: a member's public RSS feed (their latest ~50 diary entries,
// each with its TMDB id and rating), and title matching for the CSV export.
import { tmdb, brief } from "./tmdb.js";

const FEED = process.env.LETTERBOXD_BASE_URL || "https://letterboxd.com";

const cache = new Map();
async function cached(key, ms, fn) {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = await fn();
  cache.set(key, { value, until: Date.now() + ms });
  if (cache.size > 3000) cache.delete(cache.keys().next().value);
  return value;
}

const decode = (s) => String(s || "")
  .replace(/^<!\[CDATA\[|\]\]>$/g, "")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1].trim()) : "";
};

export function parseFeed(xml) {
  const films = [];
  for (const [, item] of String(xml).matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const id = parseInt(tag(item, "tmdb:movieId"), 10);
    if (!id) continue; // lists and other posts have no film
    const rating = parseFloat(tag(item, "letterboxd:memberRating"));
    const poster = (tag(item, "description").match(/<img src="([^"]+)"/) || [])[1] || null;
    films.push({
      id,
      title: tag(item, "letterboxd:filmTitle") || tag(item, "title"),
      year: parseInt(tag(item, "letterboxd:filmYear"), 10) || null,
      rating: Number.isFinite(rating) ? rating : null,
      watched: tag(item, "letterboxd:watchedDate") || null,
      poster,
    });
  }
  return films;
}

export async function feed(user) {
  user = String(user || "").trim().replace(/^@/, "");
  if (!/^[A-Za-z0-9_-]{2,30}$/.test(user)) throw new RangeError("That doesn't look like a Letterboxd username.");
  return cached("lb:" + user.toLowerCase(), 15 * 60e3, async () => {
    const r = await fetch(`${FEED}/${encodeURIComponent(user)}/rss/`, {
      headers: { accept: "application/rss+xml, application/xml", "user-agent": "MovieNight/1.0 (personal movie picker)" },
    });
    if (r.status === 404) throw new RangeError(`There's no Letterboxd member called ${user}.`);
    if (!r.ok) throw new Error(`Letterboxd answered ${r.status}`);
    return { user, films: parseFeed(await r.text()) };
  });
}

// Matches {title, year} rows from the Letterboxd export to TMDB movies.
export async function match(rows) {
  if (!Array.isArray(rows)) throw new RangeError("Send a list of films.");
  rows = rows.slice(0, 50).map((r) => ({ title: String(r.title || "").slice(0, 200).trim(), year: parseInt(r.year, 10) || null }));
  const out = new Array(rows.length);
  let next = 0;
  const worker = async () => {
    while (next < rows.length) {
      const i = next++;
      const { title, year } = rows[i];
      if (!title) { out[i] = { title, year, movie: null }; continue; }
      const movie = await cached(`m:${title.toLowerCase()}|${year}`, 24 * 3600e3, async () => {
        let { results = [] } = await tmdb("/search/movie", { query: title, primary_release_year: year || undefined, include_adult: false, language: "en-US" });
        if (!results.length && year) ({ results = [] } = await tmdb("/search/movie", { query: title, include_adult: false, language: "en-US" }));
        return results[0] ? brief(results[0]) : null;
      }).catch(() => null);
      out[i] = { title, year, movie };
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return { films: out };
}
