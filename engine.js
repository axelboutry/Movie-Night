// Shared picking logic and quiz options. Pure functions, no DOM, no network:
// used by the browser (app.js) and by the serverless functions (lib/tmdb.js).

export const SERVICES = [
  { id: "netflix", name: "Netflix", color: "#e50914" },
  { id: "prime", name: "Prime Video", color: "#1399ff" },
  { id: "disney", name: "Disney+", color: "#1a3cff" },
  { id: "hulu", name: "Hulu", color: "#1ce783" },
  { id: "hbo", name: "HBO Max", color: "#7b2cff" },
  { id: "apple", name: "Apple TV", color: "#d9d9d9" },
  { id: "peacock", name: "Peacock", color: "#f5b400" },
  { id: "paramount", name: "Paramount+", color: "#0064ff" },
];

// TMDB genre ids: 28 Action, 12 Adventure, 16 Animation, 35 Comedy, 80 Crime, 99 Documentary,
// 18 Drama, 10751 Family, 14 Fantasy, 36 History, 27 Horror, 10402 Music, 9648 Mystery,
// 10749 Romance, 878 Science Fiction, 53 Thriller, 10752 War.
//
// Each mood is a TMDB search:
//   genres    any of these genres          all       every one of these genres
//   keywords  any of these TMDB keywords   fallback  genres to use if no keyword is found
//   avoid     genres left out              extra     other /discover filters
//   skips     "Skip tonight" chips that contradict the mood (picking one turns the other off)
//   kids      replaces the above when "Kids are watching too" is on
//   months    only offered in these months (0 = January)
export const MOODS = [
  { id: "laugh", name: "Laugh out loud", genres: [35], avoid: [27, 18, 10752] },
  { id: "feelgood", name: "Feel-good", genres: [35, 10751, 10749, 10402], avoid: [27, 53, 80, 10752], extra: { "vote_average.gte": 7 } },
  { id: "romance", name: "Romantic", genres: [10749], avoid: [27, 53], skips: ["romance"] },
  { id: "cry", name: "A good cry", all: [18], avoid: [35, 27, 28], skips: ["drama"], extra: { "vote_average.gte": 7 } },
  { id: "thrill", name: "Edge-of-seat thriller", genres: [53], avoid: [27, 10751, 16, 35] },
  { id: "mystery", name: "Whodunit", genres: [9648], keywords: ["whodunit", "murder mystery", "detective"], fallback: [9648], avoid: [27] },
  { id: "mind", name: "Mind-bending", genres: [878, 9648, 53], keywords: ["twist ending", "time travel", "time loop", "parallel world", "alternate reality", "dream", "simulated reality"], avoid: [10751, 16], skips: [] },
  { id: "true", name: "True story", keywords: ["based on true story", "biography", "based on real events"], fallback: [36], avoid: [27, 16, 99] },
  { id: "action", name: "Big action", genres: [28], avoid: [27] },
  { id: "epic", name: "Epic adventure", genres: [12, 14], avoid: [27, 35] },
  { id: "animated", name: "Animated", all: [16], skips: ["animation"] },
  { id: "holiday", name: "Christmas movie", keywords: ["christmas", "christmas eve", "santa claus"], fallback: [10751], avoid: [27], months: [10, 11] },
  { id: "classic", name: "A classic", extra: { "primary_release_date.lte": "1999-12-31", "vote_average.gte": 7.5, "vote_count.gte": 1500 }, sort: "vote_count.desc" },
  {
    id: "scary", name: "Scare me", genres: [27], skips: ["horror"],
    kids: { name: "Spooky, kid-safe", genres: [10751, 16, 14], keywords: ["halloween", "ghost", "monster", "witch", "haunted house", "vampire", "werewolf", "skeleton"], fallback: [10751, 16], avoid: [], allowHorror: true },
  },
  { id: "any", name: "Surprise me" },
];

// The mood as it applies tonight: the kids version when kids are watching.
export function moodSpec(id, kids) {
  const m = MOODS.find((x) => x.id === id) || MOODS.find((x) => x.id === "any");
  return kids && m.kids ? { ...m, ...m.kids, id: m.id } : m;
}

// Moods to offer this month (seasonal ones only in season).
export const moodsFor = (month = new Date().getMonth()) => MOODS.filter((m) => !m.months || m.months.includes(month));

// Older saved answers, mapped to today's moods.
export const OLD_MOODS = { feels: "cry", cozy: "feelgood" };

export const TIMES = [
  { id: "short", name: "Under 1h 45", max: 105 },
  { id: "mid", name: "Up to 2h 15", max: 135 },
  { id: "any", name: "Long is fine", max: 999 },
];

// Genres you can skip tonight. Superheroes aren't a TMDB genre, so they're skipped by keyword.
export const GENRES = [
  { id: "horror", name: "Horror", tmdb: 27 },
  { id: "animation", name: "Animation", tmdb: 16 },
  { id: "romance", name: "Romance", tmdb: 10749 },
  { id: "musical", name: "Musicals", tmdb: 10402 },
  { id: "superhero", name: "Superheroes", keyword: "superhero" },
  { id: "scifi", name: "Sci-fi", tmdb: 878 },
  { id: "war", name: "War", tmdb: 10752 },
  { id: "crime", name: "Crime", tmdb: 80 },
  { id: "drama", name: "Heavy drama", tmdb: 18 },
];

export const runtime = (m) => (m ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}` : "");

// Ranks a page of movies for tonight: keeps TMDB's popularity order roughly,
// adds some randomness so the same quiz doesn't always give the same answer,
// drops anything already seen and boosts the watchlist.
export function rank(movies, prefs, rand = Math.random) {
  const seen = new Set(prefs.seen || []);
  const watch = new Set(prefs.watch || []);
  return movies
    .filter((m) => !seen.has(m.id))
    .map((m, i) => ({ m, score: i - rand() * 8 - (watch.has(m.id) ? 6 : 0) }))
    .sort((a, b) => a.score - b.score)
    .map((x) => x.m);
}

export function shuffle(list, rand = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// A short line on why this movie came up.
export function reason(m, prefs) {
  const bits = [];
  const mood = moodSpec(prefs.mood, prefs.kids);
  if (mood.id !== "any") bits.push(mood.name.toLowerCase());
  if ((prefs.watch || []).includes(m.id)) bits.push("on your watchlist");
  if (prefs.kids) bits.push("rated G or PG");
  const on = SERVICES.filter((s) => (m.services || []).includes(s.id) && (prefs.services || []).includes(s.id));
  if (on.length) bits.push("on " + on.map((s) => s.name).join(" and "));
  return bits.join(", ");
}
