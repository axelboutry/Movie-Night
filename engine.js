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

// TMDB genre ids: 28 Action, 12 Adventure, 16 Animation, 35 Comedy, 80 Crime, 18 Drama,
// 10751 Family, 14 Fantasy, 27 Horror, 10402 Music, 9648 Mystery, 10749 Romance,
// 878 Science Fiction, 53 Thriller, 10752 War.
// `genres` are OR'ed together; `avoid` are left out for that mood.
export const MOODS = [
  { id: "laugh", name: "Make me laugh", genres: [35], avoid: [27] },
  { id: "thrill", name: "Edge of my seat", genres: [53, 9648], avoid: [10751] },
  { id: "feels", name: "Hit me in the feels", genres: [18, 10749], avoid: [27] },
  { id: "mind", name: "Bend my brain", genres: [878, 9648], avoid: [10751] },
  { id: "cozy", name: "Something cozy", genres: [10751, 16, 10749, 35], avoid: [27, 53, 10752, 80] },
  { id: "action", name: "Big action", genres: [28, 12], avoid: [] },
  { id: "scary", name: "Scare me", genres: [27], avoid: [] },
  { id: "any", name: "Surprise me", genres: [], avoid: [] },
];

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
  const mood = MOODS.find((x) => x.id === prefs.mood);
  if (mood && mood.id !== "any") bits.push(mood.name.toLowerCase());
  if ((prefs.watch || []).includes(m.id)) bits.push("on your watchlist");
  if (prefs.kids) bits.push("fine with kids around");
  const on = SERVICES.filter((s) => (m.services || []).includes(s.id) && (prefs.services || []).includes(s.id));
  if (on.length) bits.push("on " + on.map((s) => s.name).join(" and "));
  return bits.join(", ");
}
