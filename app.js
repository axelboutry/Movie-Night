// Web UI. Picking logic lives in engine.js; movie data comes from our own /api functions,
// which talk to TMDB with the secret key so the browser never sees it.
import { SERVICES, GENRES, THEMES, DECADES, LANGUAGES, FOREIGN, RUNTIME, presetsFor, wantFor, neededBy, fromOld, describeMoods, runtimeLabel, runtime, rank, reason } from "./engine.js";
import { trackBack } from "./back.js";

{
  const KEY = "movienight.v2";
  const app = document.getElementById("app");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // saved: a small card (title, year, poster) for every movie on your lists, so lists show without a lookup.
  const DEFAULT_PREFS = { services: [], seen: [], watch: [], skip: [], decades: [], langs: [], passed: [], saved: {}, mode: "solo", kind: "movie", kids: false, anywhere: false, moods: [], themes: [], match: "any", rmin: RUNTIME.min, rmax: RUNTIME.max, letterboxd: null, ratings: {}, swiped: [] };
  // The answers for one search. Every new search from the front page starts without them;
  // your services, lists and ratings stay.
  const BLANK = { mode: "solo", kids: false, anywhere: false, moods: [], themes: [], match: "any", skip: [], decades: [], langs: [], rmin: RUNTIME.min, rmax: RUNTIME.max };
  let prefs = { ...DEFAULT_PREFS };
  let view = {
    screen: "quiz", tab: "watch", ranked: [], idx: 0, chosen: null,
    query: null, pages: [], totalPages: 0, more: false, loading: "", error: null,
    searchQ: "", searchResults: null, popular: null,
    liked: null, lookup: null, lookKind: "movie", person: null, role: "actor", trail: [], lookQ: "", lookResults: null, lookPeople: [], wall: null, step: 0, extra: null,
  };
  const movies = new Map(); // id -> full details from /api/movies or /api/movie
  const people = new Map(); // id + services -> an actor or director and their movies, from /api/person
  const counts = new Map(); // quiz query -> number of matches
  let toastTimer = null;
  let job = null; // what the loading screen is waiting for; pressing Back calls it off

  // ---------- storage ----------
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch {}
  }
  function load() {
    let p;
    try { p = { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { p = { ...DEFAULT_PREFS }; }
    // Saved answers from before moods and skips became one step, and before the runtime range.
    if (p.mood || p.want) {
      Object.assign(p, fromOld(p));
      delete p.mood; delete p.sub; delete p.want;
    }
    if (p.kind !== "tv") p.kind = "movie"; // movies and shows are never mixed
    if (!Array.isArray(p.moods)) p.moods = [];
    if (!Array.isArray(p.themes)) p.themes = [];
    if (p.time) {
      p.rmax = { short: 105, mid: 135 }[p.time] || RUNTIME.max;
      delete p.time;
    }
    if (!Array.isArray(p.skip)) p.skip = [];
    if (!Array.isArray(p.decades)) p.decades = [];
    if (!Array.isArray(p.passed)) p.passed = [];
    if (!Array.isArray(p.langs)) p.langs = [];
    if (!Array.isArray(p.swiped)) p.swiped = [];
    if (!p.ratings || typeof p.ratings !== "object") p.ratings = {};
    return p;
  }
  const card = (m) => ({ id: m.id, kind: m.kind || (m.id < 0 ? "tv" : "movie"), title: m.title, year: m.year, poster: m.poster, minutes: m.minutes || null, seasons: m.seasons || null });
  function remember(m) { if (m) prefs.saved[m.id] = { ...prefs.saved[m.id], ...card(m) }; }
  function forget(id) { if (!prefs.seen.includes(id) && !prefs.watch.includes(id)) delete prefs.saved[id]; }
  const lookup = (id) => movies.get(id) || prefs.saved[id] || view.searchResults?.find((m) => m.id === id) || view.popular?.movies.find((m) => m.id === id);

  // ---------- data ----------
  async function api(name, params = {}, body) {
    const signal = job?.signal;
    const r = await fetch(`/api/${name}?` + new URLSearchParams(params), { signal, ...(body && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });
    const data = await r.json().catch(() => ({}));
    if (signal?.aborted) throw new Error("Called off");
    if (!r.ok) throw Object.assign(new Error(data.error || "Something went wrong"), { setup: !!data.setup });
    return data;
  }
  const quizQuery = (p = prefs) => ({
    services: p.services.join(","), kind: p.kind, want: wantFor(p).join(","), match: p.match, skip: p.skip.join(","), rmin: p.rmin, rmax: p.rmax, kids: p.kids ? "1" : "0",
    anywhere: p.anywhere ? "1" : "0", decades: p.decades.join(","), langs: p.langs.join(","),
  });
  const qkey = (q) => new URLSearchParams(q).toString();

  async function getMovie(id) {
    if (movies.get(id)?.providers) return movies.get(id);
    const m = await api("movie", { id });
    movies.set(m.id, m);
    return m;
  }

  // Loads the next page of matches for the current query and adds them to the queue.
  // The first page is picked at random so a search doesn't open on the same movies every time;
  // after that it carries on from there (wrapping round to page 1).
  async function loadMore(randomPage = false) {
    if (view.more) return;
    const { query } = view;
    let page;
    if (randomPage) page = 1 + Math.floor(Math.random() * Math.min(view.totalPages || 1, 15));
    else {
      const total = view.totalPages || 1;
      const start = view.pages[0] || 1;
      page = start;
      for (let i = 0; i < total && view.pages.includes(page); i++) page = (page % total) + 1;
    }
    if (view.totalPages && page > view.totalPages) return;
    view.more = true;
    try {
      const data = await api("movies", { ...query, page });
      if (view.query !== query) return;
      view.totalPages = data.totalPages;
      view.pages = [...view.pages, page];
      for (const m of data.movies) movies.set(m.id, m);
      const fresh = data.movies.filter((m) => !view.ranked.includes(m.id));
      const ordered = rank(fresh, prefs);
      view.ranked = [...view.ranked, ...ordered.map((m) => m.id)];
    } finally {
      view.more = false;
    }
  }
  const hasMore = () => view.pages.length < view.totalPages;

  // Keeps a few picks queued ahead so Next is instant.
  async function topUp() {
    const ahead = prefs.mode === "group" ? 6 : 3;
    const { query } = view;
    let tries = 0;
    // Three pages at most, unless there's still nothing to show: with kids watching, whole pages can be left out.
    while (view.query === query && !view.more && view.ranked.length - view.idx < ahead && hasMore() && (tries++ < 3 || view.idx >= view.ranked.length)) {
      const wasEmpty = view.idx >= view.ranked.length;
      try { await loadMore(); } catch { break; }
      if (wasEmpty && view.screen === "results") render();
    }
    if (view.screen === "results" && view.idx >= view.ranked.length) render();
  }

  // Updates the match count on the quiz button without redrawing the quiz.
  async function refreshCount() {
    if (!prefs.services.length) return;
    const q = quizQuery();
    const k = qkey(q);
    if (!counts.has(k)) {
      try {
        const data = await api("movies", { ...q, lite: "1" });
        counts.set(k, data.totalResults);
      } catch (e) {
        if (e.setup) { view.error = e; if (view.screen === "quiz") render(); }
        return;
      }
    }
    if (view.screen === "quiz" && k === qkey(quizQuery())) {
      setFindButton(document.getElementById("find"), counts.get(k));
      setCount(counts.get(k));
    }
  }
  function setCount(n) {
    const el = document.getElementById("count");
    if (el) el.textContent = n === undefined ? "" : n ? `${n.toLocaleString()} ${prefs.kind === "tv" ? "show" : "movie"}${n === 1 ? "" : "s"} on the shelves so far.` : "Nothing on the shelves with these answers. Go back and loosen something.";
  }
  function setFindButton(b, n) {
    if (!b) return;
    if (n === undefined) { b.textContent = "Find my movie"; b.disabled = false; return; }
    b.disabled = !n;
    b.textContent = n ? `Find my movie (${n.toLocaleString()} match${n === 1 ? "" : "es"})` : "No matches, loosen a filter";
  }

  // ---------- small pieces ----------
  const PALETTE = [["#ff8a3d", "#b8255f"], ["#1f8a9c", "#101b3a"], ["#7d5cff", "#1e1a4d"], ["#e2462b", "#3b0e0e"], ["#3fc1ff", "#5a3fd1"], ["#6b4a3a", "#1e1414"]];
  function poster(m, extra = "") {
    const [c1, c2] = PALETTE[Math.abs(m.id || 0) % PALETTE.length];
    const img = m.poster ? `<img src="${esc(m.poster)}" alt="" loading="lazy" decoding="async" onerror="this.parentElement.classList.remove('has-img');this.remove()">` : "";
    return `<div class="poster${img ? " has-img" : ""}" style="--c1:${c1};--c2:${c2}">${img}${extra}<b>${esc(m.title)}</b><small>${length(m)}</small></div>`;
  }
  // Year and length: "2019 · 1h 52", or "2019 · TV · 3 seasons" for a show.
  const seasons = (m) => (m.seasons ? `${m.seasons} season${m.seasons === 1 ? "" : "s"}` : "");
  const length = (m) => (m.kind === "tv" ? [m.year, "TV", seasons(m)] : [m.year, runtime(m.minutes)]).filter(Boolean).join(" · ");
  // A VHS tape spine for the shelf of other picks.
  function spine(m, jump) {
    const [c1, c2] = PALETTE[Math.abs(m.id || 0) % PALETTE.length];
    return `<button type="button" class="spine" data-jump="${jump}" aria-label="Show ${esc(m.title)}" style="--c1:${c1};--c2:${c2}">${m.poster ? `<img src="${esc(m.poster)}" alt="" loading="lazy" onerror="this.remove()">` : ""}<b>${esc(m.title)}</b><small>${esc(m.year || "")}</small></button>`;
  }
  const tags = (m) => (m.genres || []).slice(0, 3).map((g) => `<span class="tag">${esc(g)}</span>`).join("");
  const facts = (m) => [m.year, m.kind === "tv" ? "TV show" : "", m.kind === "tv" ? seasons(m) : runtime(m.minutes), m.cert, m.rating ? `★ ${m.rating}` : ""].filter(Boolean).map((t) => `<span class="tag">${esc(t)}</span>`).join("");
  const q = (s) => encodeURIComponent(s);
  const links = (m) => `<div class="links">
      <a href="${esc(m.trailer || `https://www.youtube.com/results?search_query=${q(m.title + " " + (m.year || "") + " trailer")}`)}" target="_blank" rel="noopener">Watch the trailer</a>
      <a href="${esc(m.watchLink || `https://www.justwatch.com/us/search?q=${q(m.title)}`)}" target="_blank" rel="noopener">See where it streams</a>
    </div>`;
  // A few short reviews, so you know what you're in for.
  function reviews(m) {
    const list = m.reviews || [];
    const more = m.letterboxd ? `<a href="${esc(m.letterboxd)}" target="_blank" rel="noopener">Read reviews on Letterboxd ↗</a>` : "";
    if (!list.length) return more ? `<div class="reviews">${more}</div>` : "";
    return `<section class="reviews"><h2>What people say</h2>${list.map((r) => `<blockquote>
        <p>${esc(r.text)}</p>
        <footer>${esc(r.author)}${r.rating !== null ? ` · ★ ${esc(r.rating)}/10` : ""}${r.url ? ` · <a href="${esc(r.url)}" target="_blank" rel="noopener">full review</a>` : ""}</footer>
      </blockquote>`).join("")}${more}</section>`;
  }
  const noun = (m) => (m.id < 0 ? "show" : "movie"); // shows have negative ids
  const onMine = (m) => (m.services || []).some((s) => prefs.services.includes(s));
  const notMine = (m) => (onMine(m) ? "" : `<span class="tag off">Not on your services</span>`);
  // The one big button on a pick: opens the movie on the best service for you.
  function bestPlace(m) {
    const all = [...(m.providers || []), ...(m.store || [])].filter((p) => p.url);
    return all.find((p) => p.service && prefs.services.includes(p.service)) || (prefs.anywhere ? all[0] : null) || null;
  }
  function watchButton(m, mode) {
    const p = bestPlace(m);
    const pickAttr = mode === "pick" ? ` data-pick="${m.id}"` : "";
    const rent = p && !p.service;
    if (!p) return `<div class="row"><button type="button" class="btn go big watch"${pickAttr}>▶ We'll watch this one</button></div>`;
    return `<div class="row"><a class="btn go big watch" href="${esc(p.url)}" target="_blank" rel="noopener"${pickAttr}>▶ ${rent ? "Rent or buy" : "Watch"} on ${esc(p.name)}</a></div>
      <p class="hint watch-note">Opens ${esc(p.name)}${mode === "pick" ? ". We'll also mark it as seen so it doesn't come up again" : ""}.</p>`;
  }
  // A service logo that opens the movie on that service.
  function providerChip(p, mine) {
    const inner = `${p.logo ? `<img src="${esc(p.logo)}" alt="" loading="lazy">` : ""}${esc(p.name)}${p.url ? `<i aria-hidden="true">↗</i>` : ""}`;
    const cls = mine ? "mine" : "";
    return p.url
      ? `<a class="${cls}" href="${esc(p.url)}" target="_blank" rel="noopener" aria-label="Open on ${esc(p.name)}">${inner}</a>`
      : `<span class="${cls}">${inner}</span>`;
  }
  function store(m) {
    if (onMine(m) || !(m.store || []).length) return "";
    return `<p class="why">Rent or buy on:</p><div class="providers">${m.store.map((p) => providerChip(p, false)).join("")}</div>`;
  }
  function providers(m) {
    const list = (m.providers || []).slice().sort((a, b) => prefs.services.includes(b.service) - prefs.services.includes(a.service));
    if (!list.length) return "";
    return `<div class="providers" aria-label="Streaming on">${list.slice(0, 6).map((p) => {
      const mine = p.service && prefs.services.includes(p.service);
      return providerChip(p, mine);
    }).join("")}</div>`;
  }
  // Big answer buttons for the questions: › for "tap to continue", a tick box for "pick several".
  const answers = (id, list, multi) => `<div class="answers${multi ? " multi" : ""}" id="${id}">${list.map(([v, label, on, cls, note]) =>
    `<button type="button" class="answer ${cls || ""}" data-id="${esc(v)}" aria-pressed="${on}"${note ? " disabled" : ""}><span>${esc(label)}${note ? `<small>${esc(note)}</small>` : ""}</span><i aria-hidden="true">${on ? "✓" : ""}</i></button>`).join("")}</div>`;
  const chip = (id, label, on, cls = "") => `<button type="button" class="chip ${cls}" data-id="${esc(id)}" aria-pressed="${on}">${esc(label)}</button>`;
  const loadingScreen = (msg) => `<p class="lead" role="status"><span class="spinner"></span>${esc(msg)}</p>`;

  function toast(msg, undo) {
    document.querySelector(".toast")?.remove();
    clearTimeout(toastTimer);
    const t = document.createElement("div");
    t.className = "toast";
    t.setAttribute("role", "status");
    t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button">Undo</button>' : ""}`;
    if (undo) t.querySelector("button").onclick = () => { undo(); t.remove(); };
    document.body.append(t);
    toastTimer = setTimeout(() => t.remove(), 4000);
  }

  // ---------- screens ----------
  function errorScreen(e) {
    if (e.setup) {
      return `<h1>Almost ready</h1>
        <p class="lead">The app isn't connected to the movie database yet. In Vercel, open this project, go to Settings, then Environment Variables, and add <b>TMDB_API_KEY</b> with your TMDB key. Then redeploy.</p>
        <p class="note">${esc(e.message)}</p>
        <div class="row"><button type="button" class="btn go big" id="retry">Try again</button></div>`;
    }
    return `<h1>Couldn't load movies</h1>
      <p class="lead">The movie database didn't answer. Check your connection and try again.</p>
      <div class="row"><button type="button" class="btn go big" id="retry">Try again</button></div>`;
  }

  function setupScreen(first) {
    return `
      <h1>${first ? "What do you stream on?" : "Your services"}</h1>
      <p class="lead">${first ? "Pick every service you have. Picks only come from these, and you can change them anytime." : "Tap to switch services on or off. Picks only come from the ones you turn on."}</p>
      <div class="svc" id="svc">${SERVICES.map((s) => `<button type="button" data-id="${s.id}" aria-pressed="${prefs.services.includes(s.id)}"><i style="background:${s.color}"></i>${esc(s.name)}</button>`).join("")}</div>
      <div class="row"><button type="button" class="btn go big" id="svc-done" ${prefs.services.length ? "" : "disabled"}>${first ? "Let's pick a movie" : "Done"}</button></div>
      <p class="note">Where each movie streams comes live from TMDB and JustWatch for the US, including ad-supported plans.</p>`;
  }

  const newQuery = () => ({ services: prefs.services.join(","), kids: prefs.kids ? "1" : "0", wall: "new" });
  async function loadWall(key) {
    view.wall = { key, movies: null };
    try {
      const data = await api("movies", { ...newQuery(), lite: "1" });
      if (view.wall?.key === key) view.wall.movies = data.movies;
    } catch {
      if (view.wall?.key === key) view.wall.movies = [];
    }
    if (view.screen === "quiz" && !view.loading) {
      const el = document.getElementById("wall");
      if (el) el.outerHTML = wallHtml();
    }
  }
  function wallHtml() {
    const list = (view.wall?.movies || []).filter((m) => !prefs.seen.includes(m.id));
    if (view.wall?.movies && !list.length) return `<div id="wall"></div>`;
    return `<section class="wall" id="wall"><h2>New releases</h2>
      <p class="lead">Well-rated movies from the last few months, streaming on your services now. Tap one to see it.</p>
      ${view.wall?.movies ? `<div class="wall-shelf">${list.slice(0, 12).map((m) => `<button type="button" data-new="${m.id}" aria-label="${esc(m.title)}">${poster(m)}<small>${esc(m.title)}</small></button>`).join("")}</div>` : loadingScreen("Stocking the shelf…")}</section>`;
  }
  function newFlow(id) {
    busy("Pulling it off the shelf…", async () => {
      startQueue(newQuery());
      await loadMore();
      view.ranked = [id, ...view.ranked.filter((x) => x !== id)];
      if (!movies.has(id)) movies.set(id, await getMovie(id));
      view.screen = "results";
      topUp();
    });
  }

  // The quiz walks one aisle per screen. Step 0 is the store entrance.
  // Movies and shows each get their own quiz; shows skip the runtime question.
  const flow = () => (prefs.kind === "tv" ? ["who", "mood", "decades", "langs"] : ["who", "mood", "decades", "langs", "runtime"]);
  const AISLES = { who: "Who's watching", mood: "Mood", decades: "Decades", langs: "World cinema", runtime: "Runtime" };
  function stepHeader(n, title, how) {
    const STEPS = flow().length;
    return `<div class="steps">
        <button type="button" class="back" id="back">← Back</button>
        <span class="progress" aria-label="Question ${n} of ${STEPS}">${Array.from({ length: STEPS }, (_, i) => `<i class="${i < n ? "on" : ""}"></i>`).join("")} ${n} of ${STEPS}</span>
      </div>
      <p class="aisle-label">${prefs.kind === "tv" ? "TV shows" : "Movies"} · Aisle ${n} · ${AISLES[flow()[n - 1]]}</p>
      <h1 class="question">${title}</h1>
      <p class="how">${how}</p>
      <p class="lead count" id="count" aria-live="polite"></p>`;
  }
  const nextRow = (label = "Next aisle →", skip) => `<div class="row">
      <button type="button" class="btn go big" id="step-next">${label}</button>
      ${skip ? `<button type="button" class="btn big" id="step-skip">${skip}</button>` : ""}
    </div>`;

  // Your best-rated Letterboxd films, as a quick start for looking up a movie.
  function favourites() {
    const top = Object.entries(prefs.ratings).filter(([, r]) => r >= 4).sort((a, b) => b[1] - a[1])
      .map(([id]) => prefs.saved[id]).filter(Boolean).slice(0, 12);
    if (!top.length) return "";
    return `<p class="how">Your favourites on Letterboxd. Tap one:</p>
      <div class="wall-shelf favs">${top.map((m) => `<button type="button" data-look="${m.id}" aria-label="${esc(m.title)}">${poster(m)}<small>${esc(m.title)}</small></button>`).join("")}</div>`;
  }
  // Movies and people that match the lookup. People go first only when you typed their name:
  // "Scream" also matches actors by nickname, and there the movie is what you're after.
  const plain = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  function lookResultsHtml() {
    const words = plain(view.lookQ).split(/\s+/).filter(Boolean);
    const named = view.lookPeople.some((p) => words.every((w) => plain(p.name).split(/[\s-]+/).includes(w)));
    const actors = view.lookPeople.length ? `<h2>${view.lookPeople.every((p) => p.role === "director") ? "Directors" : view.lookPeople.some((p) => p.role === "director") ? "Actors and directors" : "Actors"}</h2><div class="actors">${view.lookPeople.map((p) => `<button type="button" class="actor" data-person="${p.id}" data-role="${p.role}">${face(p)}<span>${esc(p.name)}<small>${p.role === "director" ? "Director" : "Actor"} · see their movies</small></span></button>`).join("")}</div>` : "";
    const movies = view.lookResults ? (view.lookResults.length ? `<h2>${view.lookKind === "tv" ? "TV shows" : "Movies"}</h2><div class="grid">${view.lookResults.map((m) => `<button type="button" data-look="${m.id}" aria-label="${esc(m.title)}${m.year ? ` (${m.year})` : ""}">${poster(m)}<small>${esc(m.title)}${m.year ? ` · ${m.year}` : ""}</small></button>`).join("")}</div>` : view.lookPeople.length ? "" : `<p class="empty">Nothing found for “${esc(view.lookQ)}”.</p>`) : view.lookKind === "tv" ? "" : favourites();
    return named ? actors + movies : movies + actors;
  }
  // The front door: one line, one big button. Extras sit behind two small links.
  function entranceScreen() {
    if (view.extra === "new") {
      const key = qkey(newQuery());
      if (!view.wall || view.wall.key !== key) loadWall(key);
      return `<div class="steps"><button type="button" class="back" id="extra-back">← Back</button></div>${wallHtml()}`;
    }
    if (view.extra === "look") return `<div class="steps"><button type="button" class="back" id="extra-back">← Back</button></div>
      ${view.lookKind === "tv" ? `<h1>Look up a TV show</h1>
      <p class="how">Type a show to see all about it.</p>` : `<h1>Look up a movie, actor or director</h1>
      <p class="how">Type a movie to see all about it, or an actor or director to see their movies.</p>`}
      <form class="search" id="look-search" role="search">
        <input type="search" name="q" placeholder="${view.lookKind === "tv" ? "TV show" : "Movie, actor or director"}" aria-label="${view.lookKind === "tv" ? "TV show" : "Movie, actor or director"}" value="${esc(view.lookQ)}" autocomplete="off">
        <button type="submit" class="btn">Search</button>
      </form>
      ${lookResultsHtml()}`;
    return `<div class="door">
      <h1>What are we watching tonight?</h1>
      <p class="lead intro">Answer a few quick questions and get something you can watch tonight.</p>
      <div class="doors">
        <button type="button" class="btn go cta" id="start" data-kind="movie">🎬 Find a movie →</button>
        <button type="button" class="btn go cta tv" id="start-tv" data-kind="tv">📺 Find a TV show →</button>
      </div>
      <button type="button" class="textlink" id="random-movie">or just pick a movie for me</button>
      <div class="extras">
        <button type="button" class="extra" id="open-look">Look up a movie, actor or director</button>
        <button type="button" class="extra" id="open-look-tv">Look up a TV show</button>
        <button type="button" class="extra" id="open-new">New releases</button>
        <button type="button" class="extra" id="open-world">World cinema</button>
      </div>
    </div>`;
  }
  // Every question waits for Continue; tapping an answer only selects it.
  function quizScreen() {
    const n = view.step || 0;
    const id = flow()[n - 1];
    const tv = prefs.kind === "tv";
    const last = n === flow().length;
    const next = (label) => (last ? `<div class="row"><button type="button" class="btn go big" id="find">Find my ${tv ? "show" : "movie"}</button></div>` : nextRow(label));
    if (id === "who") return `${stepHeader(n, "Who's watching tonight?", "Pick one, then tap Continue.")}
      ${answers("mode", [["solo", "Just me", prefs.mode === "solo"], ["group", "Me and others (we'll vote)", prefs.mode === "group"]])}
      <div class="switches">
        <label class="toggle"><input type="checkbox" id="kids" ${prefs.kids ? "checked" : ""}> Kids are watching too</label>
        <label class="toggle"><input type="checkbox" id="anywhere" ${prefs.anywhere ? "checked" : ""}> Also show ${tv ? "shows" : "movies"} I'd have to rent or buy</label>
      </div>
      ${next("Continue →")}`;
    if (id === "mood") return `${stepHeader(n, "What are you in the mood for?", "Pick as many moods as you like, or none for anything. Then tap Continue.")}
      ${pickerHtml()}
      ${next(prefs.moods.length || prefs.themes.length || prefs.skip.length ? "Continue →" : "Anything goes →")}`;
    if (id === "decades") return `${stepHeader(n, "Any decade in mind?", "Pick as many as you like, or none for any decade. Then tap Continue.")}
      ${answers("decades", DECADES.map((d) => [d.id, d.name, prefs.decades.includes(d.id)]), true)}
      ${next(prefs.decades.length ? "Continue →" : "Any decade is fine →")}`;
    if (id === "langs") {
      const allForeign = FOREIGN.every((l) => prefs.langs.includes(l)) && !prefs.langs.includes("en");
      return `${stepHeader(n, "Up for something foreign?", "Pick one or more languages, or none for any language. Then tap Continue.")}
      ${answers("langs", [["foreign", "Any foreign language", allForeign], ...LANGUAGES.map((l) => [l.id, l.name, prefs.langs.includes(l.id)])], true)}
      ${next(prefs.langs.length ? "Continue →" : "Any language is fine →")}`;
    }
    if (id === "runtime") return `${stepHeader(n, "How long a movie?", "Drag to set the shortest and longest you'd watch.")}
      ${runtimeHtml()}
      ${next()}`;
    return entranceScreen();
  }
  // Moods only add (pick any number, mixed with "any" or "all"); "Leave something out" only takes
  // things out. Only the 8 main moods show up front; the rest fold away so the screen stays calm.
  const SAME_AS_MOOD = ["t:whodunit", "t:christmas", "t:true"]; // themes a mood already covers
  function pickerHtml() {
    const needed = neededBy(prefs.moods);
    const summary = describeMoods(prefs);
    const moods = presetsFor();
    const core = moods.filter((m) => m.core), more = moods.filter((m) => !m.core);
    const moreOn = more.filter((m) => prefs.moods.includes(m.id)).length;
    const themes = THEMES.filter((t) => !SAME_AS_MOOD.includes(t.id));
    const tile = (m) => [m.id, m.name, prefs.moods.includes(m.id)];
    return `${answers("moods", core.map(tile), true)}
      <details class="fold"${moreOn ? " open" : ""}><summary>More moods <small${moreOn ? "" : ' class="ex"'}>${moreOn ? `${moreOn} picked` : "sci-fi, crime, westerns…"}</small></summary>
        ${answers("moods-more", more.map(tile), true)}
      </details>
      <details class="fold"${prefs.themes.length ? " open" : ""}><summary>Something specific? <small${prefs.themes.length ? "" : ' class="ex"'}>${prefs.themes.length ? `${prefs.themes.length} picked` : "heists, ghosts, time travel…"}</small></summary>
        <div class="chips" id="themes">${themes.map((t) => chip(t.id, t.name, prefs.themes.includes(t.id))).join("")}</div>
      </details>
      <details class="fold"${prefs.skip.length ? " open" : ""}><summary>Leave something out? <small${prefs.skip.length ? "" : ' class="ex"'}>${prefs.skip.length ? `${prefs.skip.length} left out` : "animation, documentaries…"}</small></summary>
        <div class="picks" id="skips">${GENRES.map((g) => {
          const out = prefs.skip.includes(g.id), locked = needed.has(g.id);
          return `<button type="button" class="pick ${out ? "no" : ""}" data-skip="${g.id}" ${locked ? "disabled" : ""} aria-pressed="${out}" aria-label="${out ? `Bring back ${esc(g.name)}` : `Take out ${esc(g.name)}`}"><i aria-hidden="true">${out ? "✕" : ""}</i>${esc(g.name)}</button>`;
        }).join("")}</div>
      </details>
      ${prefs.moods.length > 1 ? `<div class="match"><span>Mix them:</span><div class="chips" id="match">${chip("any", "any of these", prefs.match === "any")}${chip("all", "all at once", prefs.match === "all")}</div>
        <small>${prefs.match === "all" ? "all together, like an action horror" : "any one of them"}</small></div>` : ""}
      ${summary ? `<p class="summary" aria-live="polite">Looking for: <b>${esc(summary)}</b> <button type="button" class="textlink" id="picks-clear">Clear</button></p>` : ""}
      ${prefs.kids ? `<p class="hint">With kids watching, every pick is family-friendly${prefs.moods.includes("scary") ? ". Scare me becomes spooky but kid-safe" : ""}.</p>` : ""}`;
  }
  function runtimeHtml() {
    const opts = `min="${RUNTIME.min}" max="${RUNTIME.max}" step="${RUNTIME.step}"`;
    return `<div class="range">
      <p class="range-label" id="range-label">${esc(runtimeLabel(prefs.rmin, prefs.rmax))}</p>
      <label>Shortest <input type="range" id="rmin" ${opts} value="${prefs.rmin}"></label>
      <label>Longest <input type="range" id="rmax" ${opts} value="${prefs.rmax}"></label>
      <p class="hint">Slide Longest all the way right for no limit.</p>
    </div>`;
  }
  function step(n) {
    view.step = Math.max(0, Math.min(flow().length, n));
    render();
    window.scrollTo({ top: 0 });
  }

  function resultsScreen() {
    const list = view.ranked.map((id) => movies.get(id)).filter(Boolean);
    if (view.idx >= list.length) {
      if (view.more || hasMore()) return loadingScreen(`Finding more ${prefs.kind === "tv" ? "shows" : "movies"}…`);
      if (view.liked) return `<h1>That's everything</h1>
        <p class="lead">You've gone through every ${noun(view.liked)} we found like ${esc(view.liked.title)}.</p>
        <div class="row"><button type="button" class="btn go big" id="look-again">Look up another ${noun(view.liked)}</button><button type="button" class="btn big" data-look="${view.liked.id}">Back to ${esc(view.liked.title)}</button></div>`;
      return `<h1>That's everything</h1>
        <p class="lead">You've gone through every match for this quiz. Try another mood or let me pick from everything.</p>
        <div class="row"><button type="button" class="btn go big" id="again">Change answers</button><button type="button" class="btn red big" id="random">Just pick for me</button></div>`;
    }
    const back = view.liked ? `<div class="steps"><button type="button" class="back" data-look="${view.liked.id}">← Back to ${esc(view.liked.title)}</button></div>${view.liked.elsewhere ? `<p class="lead">Nothing like it is on your services, so these are ones you can watch elsewhere.</p>` : ""}` : "";
    if (prefs.mode === "group") {
      const three = list.slice(view.idx, view.idx + 3);
      return `${back}<h1>Three to vote on</h1>
        <p class="lead">Pass the phone around, then tap the winner.</p>
        <div class="group">${three.map((m) => `<div class="card">${poster(m)}<div><b>${esc(m.title)}</b></div><div class="meta">${notMine(m)}${facts(m)}${tags(m)}</div><button type="button" class="btn go" data-pick="${m.id}">We pick this one</button><button type="button" class="btn" data-seen="${m.id}">Seen it</button></div>`).join("")}</div>
        <div class="row"><button type="button" class="btn big" id="next3">None of these, show 3 more</button><button type="button" class="btn red big" id="random">Just pick for us</button></div>`;
    }
    const m = list[view.idx];
    const alts = list.slice(view.idx + 1, view.idx + 6);
    const saved = prefs.watch.includes(m.id);
    const why = reason(m, { ...prefs, liked: view.liked?.title });
    // Shown until you've swiped both ways once.
    const learning = !["next", "save"].every((d) => prefs.swiped.includes(d));
    return `${back}
      ${learning ? `<div class="swipe-tip"><span><b>← Swipe left</b>Show me another</span><span class="save"><b>Swipe right →</b>Save for later</span></div>` : ""}
      <div class="stage${learning ? " nudge" : ""}">
        ${poster(m, "<em>Staff pick</em>")}
        <div>
          <h1>${esc(m.title)}</h1>
          <div class="meta">${notMine(m)}${facts(m)}${tags(m)}</div>
          ${watchButton(m, "pick")}
          ${m.overview ? `<p class="overview">${esc(m.overview)}</p>` : ""}
          ${providers(m)}${store(m)}
          ${why ? `<p class="why">Picked for you: ${esc(why)}.</p>` : ""}
          ${reviews(m)}
          <div class="row" style="margin-top:10px">
            <button type="button" class="btn big" id="next">Not this one, show me another</button>
          </div>
          <div class="row" style="margin-top:10px">
            <button type="button" class="btn" data-seen="${m.id}">Seen it</button>
            <button type="button" class="btn" data-save="${m.id}">${saved ? "On your watchlist" : "Save for later"}</button>
            <button type="button" class="btn red" id="random">Surprise me</button>
          </div>
          ${links(m)}
          ${alts.length ? `<h2>Also on the shelf</h2><div class="alts">${alts.map((a, i) => spine(a, a.id)).join("")}</div>` : ""}
        </div>
      </div>`;
  }

  const face = (p) => (p.photo ? `<img class="face" src="${esc(p.photo)}" alt="" loading="lazy" onerror="this.remove()">` : "");
  // Back goes to the movie or person you came from, or to the search.
  function trailBack() {
    const from = view.trail.at(-1);
    return `<div class="steps"><button type="button" class="back" id="look-back">← Back to ${from ? esc(from.name) : "search"}</button></div>`;
  }
  // An actor's or director's movies: the ones you can watch now, then the rest.
  // Someone who does both gets a switch between the two.
  function personScreen() {
    const p = people.get(view.person);
    if (!p) return loadingScreen("Getting their movies…");
    const grid = (list) => `<div class="grid">${list.map((m) => `<button type="button" data-look="${m.id}" aria-label="${esc(m.title)}${m.year ? ` (${m.year})` : ""}">${poster(m)}<small>${esc(m.title)}${m.year ? ` · ${m.year}` : ""}</small></button>`).join("")}</div>`;
    const director = view.role === "director" ? p.directed.length > 0 : !p.movies.length && p.directed.length > 0;
    const list = director ? p.directed : p.movies;
    const mine = list.filter((m) => m.mine), rest = list.filter((m) => !m.mine);
    return `${trailBack()}
      <div class="who">${face(p)}<h1>${esc(p.name)}</h1></div>
      ${p.movies.length && p.directed.length ? `<div class="chips" id="role">${chip("director", "Movies they directed", director)}${chip("actor", "Movies they're in", !director)}</div>` : ""}
      ${mine.length ? `<h2>On your services</h2>${grid(mine)}` : ""}
      ${rest.length ? `<h2>${mine.length ? "More of their movies" : "Not on your services right now"}</h2>${grid(rest)}` : ""}
      ${list.length ? "" : `<p class="empty">We couldn't find any movies for ${esc(p.name)}.</p>`}`;
  }

  // Everything about one movie or show you looked up, and a way to find more like it.
  function lookupScreen() {
    const m = movies.get(view.lookup);
    if (!m) return loadingScreen("Getting the details…");
    const saved = prefs.watch.includes(m.id), seen = prefs.seen.includes(m.id);
    const critics = [["Rotten Tomatoes", m.critics?.rt, "%"], ["Metacritic", m.critics?.mc, "/100"]]
      .filter(([, n]) => n != null).map(([name, n, unit]) => `<span class="tag">${name} ${n}${unit}</span>`).join("");
    // People's pages list movies, so their names only open one from a movie.
    const names = (list, ids, role) => (list || []).map((name, i) => (ids?.[i] && m.kind !== "tv" ? `<button type="button" class="name" data-person="${ids[i]}" data-role="${role}">${esc(name)}</button>` : esc(name)));
    const credits = [
      [m.kind === "tv" ? "Created by" : "Directed by", names(m.directors, m.directorIds, "director")],
      ["Starring", names(m.cast, m.castIds, "actor")],
    ]
      .filter(([, who]) => who.length).map(([label, who]) => `<p class="people"><b>${label}</b> ${who.join(", ")}</p>`).join("");
    const where = providers(m) + store(m);
    return `${trailBack()}
      <div class="stage">
        ${poster(m)}
        <div>
          <h1>${esc(m.title)}</h1>
          <div class="meta">${notMine(m)}${facts(m)}${tags(m)}${critics}</div>
          ${bestPlace(m) ? watchButton(m, "pick") : ""}
          <div class="row"><button type="button" class="btn ${bestPlace(m) ? "" : "go "}big" data-like="${m.id}">Show me ${noun(m)}s like this</button></div>
          ${m.overview ? `<h2>What it's about</h2><p class="overview">${esc(m.overview)}</p>` : ""}
          ${credits}
          <h2>Where to watch</h2>
          ${where || `<p class="why">We couldn't find it streaming, to rent or to buy in the US right now.</p>`}
          ${links(m)}
          <div class="row">
            <button type="button" class="btn" data-save="${m.id}">${saved ? "On your watchlist" : "Save for later"}</button>
            <button type="button" class="btn" data-seen="${m.id}"${seen ? " disabled" : ""}>${seen ? "You've seen it" : "Seen it"}</button>
          </div>
          ${reviews(m)}
        </div>
      </div>`;
  }

  function chosenScreen() {
    const m = movies.get(view.chosen);
    if (!m) return loadingScreen("Getting the details…");
    return `
      <div class="stage">
        ${poster(m, "<em>Now playing</em>")}
        <div>
          <h1>Enjoy ${esc(m.title)}</h1>
          <div class="meta">${facts(m)}</div>
          ${watchButton(m, "chosen")}
          ${onMine(m) ? providers(m) : store(m) || providers(m) || `<p class="why">We couldn't find it streaming, to rent or to buy in the US right now. Check the link below.</p>`}
          <p class="why">It's on your seen-it list now, so it won't come up again.</p>
          ${links(m)}
          <div class="row"><button type="button" class="btn" id="unseen">Didn't watch it after all</button><button type="button" class="btn go" id="another">Pick another</button></div>
        </div>
      </div>`;
  }

  function seenGrid(list) {
    return `<div class="grid" id="bulk">${list.map((m) => `<button type="button" data-id="${m.id}" aria-pressed="${prefs.seen.includes(m.id)}" aria-label="${esc(m.title)}${m.year ? ` (${m.year})` : ""}">${poster(m)}<small>${esc(m.title)}${m.year ? ` · ${m.year}` : ""}</small></button>`).join("")}</div>`;
  }

  // ---------- Letterboxd ----------
  // Films from Letterboxd go on the seen-it list (and off the watchlist); ratings are kept
  // so your favourites can feed "Look up a movie".
  function applyFilms(films) {
    let added = 0;
    const seen = new Set(prefs.seen);
    for (const f of films) {
      if (!f || !f.id) continue;
      if (!seen.has(f.id)) { seen.add(f.id); prefs.seen.push(f.id); added++; }
      prefs.saved[f.id] = { ...card(f), ...prefs.saved[f.id], ...(prefs.saved[f.id]?.poster ? {} : { poster: f.poster || null }) };
      if (f.rating) prefs.ratings[f.id] = Math.max(prefs.ratings[f.id] || 0, f.rating);
    }
    prefs.watch = prefs.watch.filter((id) => !seen.has(id));
    return added;
  }
  async function syncLetterboxd(user, quiet) {
    if (!quiet) { view.lb = { busy: "Checking your Letterboxd…" }; render(); }
    try {
      const data = await api("letterboxd", { user });
      const added = applyFilms(data.films);
      prefs.letterboxd = { user: data.user, synced: Date.now() };
      save();
      view.lb = null;
      if (!quiet) toast(added ? `Marked ${added} movie${added === 1 ? "" : "s"} from Letterboxd as seen` : "You're up to date with Letterboxd");
    } catch (e) {
      view.lb = quiet ? null : { error: e.message.startsWith("Letterboxd answered") ? "Letterboxd didn't answer. Try again in a bit, or import your export file below." : e.message };
    }
    if (view.screen === "lists" || view.screen === "quiz") render();
  }
  // Minimal CSV reader for Letterboxd's export (quoted fields, commas and newlines in quotes).
  function parseCsv(text) {
    const rows = [];
    let row = [], field = "", quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') quoted = false;
        else field += c;
      } else if (c === '"') quoted = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field); rows.push(row); row = []; field = "";
      } else field += c;
    }
    if (field || row.length) { row.push(field); rows.push(row); }
    const [head = [], ...body] = rows;
    return body.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i]])));
  }
  async function importLetterboxd(files) {
    const byKey = new Map();
    for (const file of files) {
      const rows = parseCsv(await file.text());
      for (const r of rows) {
        if (!r.Name) continue;
        const key = `${r.Name.toLowerCase()}|${r.Year || ""}`;
        const prev = byKey.get(key) || { title: r.Name, year: r.Year, rating: null };
        const rating = parseFloat(r.Rating);
        if (Number.isFinite(rating)) prev.rating = Math.max(prev.rating || 0, rating);
        byKey.set(key, prev);
      }
    }
    const all = [...byKey.values()].slice(0, 3000);
    if (!all.length) return toast("No films in that file. Pick watched.csv or ratings.csv from the export.");
    let done = 0, found = 0, added = 0;
    view.lb = { busy: `Importing 0 of ${all.length} films…` };
    render();
    for (let i = 0; i < all.length; i += 40) {
      const batch = all.slice(i, i + 40);
      try {
        const data = await api("match", {}, { films: batch.map(({ title, year }) => ({ title, year })) });
        const films = data.films.map((f, k) => f.movie && { ...f.movie, rating: batch[k].rating }).filter(Boolean);
        found += films.length;
        added += applyFilms(films);
      } catch {}
      done += batch.length;
      view.lb = { busy: `Importing ${done} of ${all.length} films…` };
      save();
      if (view.screen === "lists") render();
    }
    view.lb = null;
    prefs.letterboxd = { ...(prefs.letterboxd || {}), imported: Date.now() };
    save();
    render();
    toast(`Imported ${found} of ${all.length} films. ${added} new on your seen-it list.`);
  }
  function letterboxdPanel() {
    const lb = prefs.letterboxd;
    const rated = Object.keys(prefs.ratings).length;
    const status = view.lb?.busy ? `<p class="lead" role="status"><span class="spinner"></span>${esc(view.lb.busy)}</p>` : view.lb?.error ? `<p class="empty">${esc(view.lb.error)}</p>` : "";
    return `<section class="lb">
      <h2>Letterboxd</h2>
      ${lb?.user ? `<p class="how">Connected as ${esc(lb.user)}. Films you log there are marked as seen here.</p>
        <div class="row"><button type="button" class="btn" id="lb-sync">Check for new films</button><button type="button" class="btn" id="lb-off">Disconnect</button></div>`
      : `<p class="how">Type your Letterboxd username. Films you've logged stop coming up as picks, and your favourites show up in Look up a movie.</p>
        <form class="search" id="lb-form"><input name="user" placeholder="Letterboxd username" aria-label="Letterboxd username" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(lb?.user || "")}"><button type="submit" class="btn go">Connect</button></form>`}
      ${status}
      <details class="lb-import"${lb?.imported ? "" : ""}>
        <summary>Bring in your whole history</summary>
        <p>Your username only shows your latest 50 or so films. For everything: on letterboxd.com go to Settings, then Data, then Export your data. Unzip the file and pick <b>watched.csv</b> and <b>ratings.csv</b> here.</p>
        <label class="btn file">Choose files<input type="file" id="lb-file" accept=".csv,text/csv" multiple></label>
      </details>
      ${rated ? `<p class="hint">${rated} of your Letterboxd ratings are saved for Look up a movie.</p>` : ""}
    </section>`;
  }

  function listsScreen() {
    const tab = view.tab;
    // Movies and shows are kept apart here too (shows have negative ids).
    const shelf = view.shelf === "tv" ? "tv" : "movie";
    const all = (tab === "watch" ? prefs.watch : prefs.seen).slice().reverse();
    const ids = all.filter((id) => (shelf === "tv" ? id < 0 : id > 0));
    const items = ids.slice(0, 100).map((id) => prefs.saved[id] || { id, title: shelf === "tv" ? "Show" : "Movie" });
    const more = ids.length - items.length;
    const shows = all.filter((id) => id < 0).length;
    const popularKey = prefs.services.join(",");
    if (!view.popular || view.popular.key !== popularKey) loadPopular(popularKey);
    return `
      <h1>Your lists</h1>
      ${letterboxdPanel()}
      <div class="chips" id="tabs">${chip("watch", `Watchlist (${prefs.watch.length})`, tab === "watch")}${chip("seen", `Seen it (${prefs.seen.length})`, tab === "seen")}</div>
      ${shows || shelf === "tv" ? `<div class="chips" id="shelf">${chip("movie", `Movies (${all.length - shows})`, shelf === "movie")}${chip("tv", `TV shows (${shows})`, shelf === "tv")}</div>` : ""}
      <h2>${tab === "watch" ? "Saved for another night. These get a boost in your picks." : "Already watched. These never come up as picks."}</h2>
      ${items.length ? `<ul class="list" id="list">${items.map((m) => `<li>${m.poster ? `<img class="thumb" src="${esc(m.poster)}" alt="" loading="lazy">` : `<span class="thumb"></span>`}<span>${esc(m.title)}<small>${length(m)}</small></span>${tab === "watch" ? `<button type="button" data-pick="${m.id}">Watch</button>` : ""}<button type="button" data-remove="${m.id}">Remove</button></li>`).join("")}</ul>${more ? `<p class="hint">And ${more.toLocaleString()} more.</p>` : ""}`
        : `<p class="empty">${tab === "watch" ? "Nothing saved yet. Tap Save for later on a pick to keep it here." : "Nothing here yet. Movies you pick or mark as seen land here."}</p>`}
      <h2>Mark movies you've already seen</h2>
      <p class="lead">Search for a title, or tap posters below, so they stop coming up.</p>
      <form class="search" id="search" role="search">
        <input type="search" name="q" placeholder="Search any movie" aria-label="Search any movie" value="${esc(view.searchQ)}" autocomplete="off">
        <button type="submit" class="btn">Search</button>
      </form>
      ${view.searchResults ? (view.searchResults.length ? seenGrid(view.searchResults) : `<p class="empty">No movies found for “${esc(view.searchQ)}”.</p>`) : ""}
      <h2>Popular on your services</h2>
      ${view.popular?.movies ? seenGrid(view.popular.movies) : loadingScreen("Loading posters…")}`;
  }

  async function loadPopular(key) {
    view.popular = { key, movies: null };
    try {
      const data = await api("movies", { services: key, lite: "1" });
      if (view.popular?.key !== key) return;
      view.popular.movies = data.movies;
    } catch {
      if (view.popular?.key === key) view.popular.movies = [];
    }
    if (view.screen === "lists") render();
  }

  // ---------- render + navigation ----------
  // Where you are, for the browser's Back button. A new screen only needs a line in `spot` if
  // it can show different things (which movie, which question), and its state in PLACE.
  const PLACE = ["screen", "step", "extra", "lookup", "person", "role", "chosen", "query", "pages", "totalPages", "ranked", "idx", "liked"];
  function place() {
    const s = view.screen;
    if (view.loading || (s === "results" && view.idx >= view.ranked.length && (view.more || hasMore()))) return null;
    const spot = s === "quiz" ? view.step || view.extra || "" :
      s === "results" ? view.ranked[view.idx] ?? "end" :
      s === "lookup" ? `${view.lookup}/${view.trail.length}` :
      s === "person" ? `${view.person}/${view.trail.length}` :
      s === "chosen" ? view.chosen : "";
    return { key: `${s}:${spot}`, replace: s === "setup", kind: prefs.kind, trail: [...view.trail], ...Object.fromEntries(PLACE.map((k) => [k, view[k]])) };
  }
  const track = trackBack({
    show(to) {
      job?.abort();
      job = null;
      const { query, ranked, pages, totalPages } = view;
      for (const k of PLACE) view[k] = to[k];
      view.trail = [...to.trail];
      view.loading = "";
      view.error = null;
      prefs.kind = to.kind;
      save();
      if (to.query === query) {
        // Same search: keep what has loaded since, minus anything marked as seen.
        const rest = [...new Set([...to.ranked, ...ranked])].filter((id, i) => i <= to.idx || !prefs.seen.includes(id));
        Object.assign(view, { ranked: rest, pages, totalPages });
      } else view.more = false;
      if (!prefs.services.length && view.screen !== "services") view.screen = "setup";
      render();
      if (view.screen === "results") topUp();
    },
  });
  function render() {
    const s = view.screen;
    const y = window.scrollY;
    app.innerHTML =
      view.loading ? loadingScreen(view.loading) :
      view.error && s !== "setup" && s !== "services" ? errorScreen(view.error) :
      s === "setup" ? setupScreen(true) :
      s === "services" ? setupScreen(false) :
      s === "results" ? resultsScreen() :
      s === "chosen" ? chosenScreen() :
      s === "lookup" ? lookupScreen() :
      s === "person" ? personScreen() :
      s === "lists" ? listsScreen() : quizScreen();
    const active = s === "lists" ? "nav-lists" : s === "services" || s === "setup" ? "nav-services" : "nav-quiz";
    for (const b of document.querySelectorAll("nav button")) b.id === active ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
    if (s === "quiz" && !view.loading && !view.error) {
      const k = qkey(quizQuery());
      setFindButton(document.getElementById("find"), counts.get(k));
      setCount(counts.get(k));
      if (!counts.has(k)) refreshCount();
    }
    if (!view.error) track(place(), y);
  }
  function go(screen) {
    if (!prefs.services.length && screen !== "services") screen = "setup";
    view.screen = screen;
    view.error = null;
    render();
    window.scrollTo({ top: 0 });
  }
  async function busy(msg, work) {
    const mine = job = new AbortController();
    view.loading = msg;
    view.error = null;
    render();
    window.scrollTo({ top: 0 });
    try {
      await work();
    } catch (e) {
      if (job === mine) view.error = e;
    } finally {
      if (job === mine) {
        job = null;
        view.loading = "";
        render();
      }
    }
  }
  function startQueue(query) {
    view.query = query;
    view.liked = null;
    view.pages = [];
    view.totalPages = 0;
    view.ranked = [];
    view.idx = 0;
    view.more = false;
  }
  function find() { shuffleFrom(quizQuery(), `Finding your ${prefs.kind === "tv" ? "show" : "movie"}…`); }
  function startFresh(kind = "movie") { Object.assign(prefs, BLANK, { kind }); save(); }
  // A surprise drops what you asked for, but not who's watching.
  function random() {
    const { mode, kids, anywhere } = prefs;
    Object.assign(prefs, BLANK, { mode, kids, anywhere });
    save();
    shuffleFrom(quizQuery(), "Picking something for you…");
  }
  function shuffleFrom(query, msg) {
    busy(msg, async () => {
      startQueue(query);
      const first = await api("movies", { ...query, lite: "1" });
      view.totalPages = first.totalPages;
      if (!first.totalResults) {
        view.screen = "quiz";
        return toast("Nothing left on your services. Loosen a filter.");
      }
      await loadMore(true);
      view.screen = "results";
      topUp();
    });
  }
  // Remembers the way back when you hop from a movie to a person to another movie.
  // Coming back from the similar movies isn't a hop, so it leaves the trail alone.
  function leaveTrail() {
    if (view.screen === "quiz") view.trail = [];
    else if (view.screen === "lookup") view.trail.push({ screen: "lookup", id: view.lookup, name: movies.get(view.lookup).title });
    else if (view.screen === "person") view.trail.push({ screen: "person", id: view.person, role: view.role, name: people.get(view.person).name });
  }
  function openPerson(id, role) {
    prefs.kind = "movie";
    save();
    busy("Getting their movies…", async () => {
      const services = prefs.services.join(",");
      const key = `${id}|${services}`;
      if (!people.has(key)) people.set(key, await api("person", { id, services }));
      leaveTrail();
      view.person = key;
      view.role = role;
      view.screen = "person";
    });
  }
  function lookUp(id) {
    prefs.kind = noun({ id }) === "show" ? "tv" : "movie"; // what follows a lookup stays the same kind
    save();
    busy("Getting the details…", async () => {
      await getMovie(id);
      leaveTrail();
      view.lookup = id;
      view.screen = "lookup";
    });
  }
  // Movies (or shows) like one you looked up: on your services first, else anywhere you can watch them.
  function likeFlow(id) {
    const name = lookup(id)?.title || "that one";
    busy(`Finding ${noun({ id })}s like ${name}…`, async () => {
      const source = await getMovie(id);
      const query = { id, services: prefs.services.join(","), kids: "0", anywhere: "0" };
      const similar = async (q) => rank((await api("like", q)).movies, prefs, () => 0);
      let found = await similar(query);
      let elsewhere = false;
      if (!found.length) {
        found = await similar({ ...query, anywhere: "1" });
        elsewhere = true;
      }
      if (!found.length) return toast(`We couldn't find anything like ${source.title} that you haven't seen.`);
      startQueue(query);
      for (const m of found) movies.set(m.id, m);
      view.liked = { id, title: source.title, elsewhere };
      view.pages = [1];
      view.totalPages = 1;
      view.ranked = found.map((m) => m.id);
      view.screen = "results";
    });
  }
  function pick(id) {
    busy("Getting the details…", async () => {
      const m = await getMovie(id);
      remember(m);
      if (!prefs.seen.includes(id)) prefs.seen = [...prefs.seen, id];
      prefs.watch = prefs.watch.filter((x) => x !== id);
      save();
      view.chosen = id;
      view.screen = "chosen";
    });
  }
  // Movies you said "not this one" to go to the back of the line next time (last 300 kept).
  function passOn(id) {
    if (!id) return;
    prefs.passed = [...prefs.passed.filter((x) => x !== id), id].slice(-300);
    save();
  }
  function nextPick() {
    passOn(view.ranked[view.idx]);
    view.idx++;
    render();
    window.scrollTo({ top: 0 });
    topUp();
  }
  // Swiping right: onto the watchlist, then on to the next one.
  function saveAndNext() {
    const id = view.ranked[view.idx];
    const before = { watch: prefs.watch, ranked: view.ranked, idx: view.idx };
    remember(lookup(id));
    if (!prefs.watch.includes(id)) prefs.watch = [...prefs.watch, id];
    save();
    view.idx++;
    render();
    window.scrollTo({ top: 0 });
    topUp();
    toast(`${nameOf(id)} is on your watchlist`, () => {
      prefs.watch = before.watch;
      forget(id);
      save();
      if (view.ranked[before.idx] === id) view.idx = before.idx;
      render();
    });
  }
  // Redraws without jumping back to the top of the page.
  function keepScroll(fn) { const y = window.scrollY; fn(); window.scrollTo({ top: y }); }
  const toggleIn = (arr, id) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
  const nameOf = (id) => lookup(id)?.title || "That movie";

  app.addEventListener("click", (e) => {
    const b = e.target.closest("button, a[data-pick]");
    if (!b || b.type === "submit") return;
    const group = b.parentElement?.id || b.closest("#bulk")?.id;
    const id = b.dataset.id;
    if (group === "svc") { prefs.services = toggleIn(prefs.services, id); save(); return render(); }
    if (b.id === "svc-done") return go("quiz");
    if (b.id === "retry") { view.error = null; counts.clear(); return go(view.screen === "results" ? "quiz" : view.screen); }
    if (group === "mode") { prefs.mode = id; save(); return render(); }
    if (group === "moods" || group === "moods-more") {
      prefs.moods = toggleIn(prefs.moods, id);
      // A mood you add is never also left out.
      const needed = neededBy(prefs.moods);
      prefs.skip = prefs.skip.filter((g) => !needed.has(g));
      if (prefs.moods.length < 2) prefs.match = "any";
      save();
      return keepScroll(render);
    }
    if (group === "themes") { prefs.themes = toggleIn(prefs.themes, id); save(); return keepScroll(render); }
    if (b.dataset.skip) { prefs.skip = toggleIn(prefs.skip, b.dataset.skip); save(); return keepScroll(render); }
    if (group === "match") { prefs.match = id; save(); return keepScroll(render); }
    if (b.id === "picks-clear") { prefs.moods = []; prefs.themes = []; prefs.skip = []; prefs.match = "any"; save(); return keepScroll(render); }
    if (b.dataset.kind) { startFresh(b.dataset.kind); return step(1); }
    if (b.id === "lb-sync") return syncLetterboxd(prefs.letterboxd.user);
    if (b.id === "lb-off") { prefs.letterboxd = null; save(); render(); return toast("Disconnected. Your seen-it list stays as it is."); }
    if (b.id === "open-look" || b.id === "open-look-tv") {
      const kind = b.id === "open-look-tv" ? "tv" : "movie";
      startFresh(kind);
      if (view.lookKind !== kind) Object.assign(view, { lookKind: kind, lookQ: "", lookResults: null, lookPeople: [] });
      view.extra = "look";
      render();
      return window.scrollTo({ top: 0 });
    }
    if (b.id === "open-new") { startFresh(); view.extra = "new"; render(); return window.scrollTo({ top: 0 }); }
    if (b.id === "extra-back") { view.extra = null; return render(); }
    if (b.id === "open-world") {
      // The whole quiz, with foreign languages already picked (you can change them in aisle 5).
      startFresh();
      prefs.langs = [...FOREIGN];
      save();
      step(1);
      return toast("World cinema: every foreign language is picked. You can change it on the language question.");
    }
    if (b.id === "back") return step(view.step - 1);
    if (b.id === "step-next" || b.id === "step-skip") return step(view.step + 1);
    if (group === "tabs") { view.tab = id; return render(); }
    if (group === "shelf") { view.shelf = id; return render(); }
    if (group === "decades") { prefs.decades = toggleIn(prefs.decades, id); save(); return render(); }
    if (group === "langs") {
      if (id === "foreign") prefs.langs = FOREIGN.every((l) => prefs.langs.includes(l)) && !prefs.langs.includes("en") ? [] : [...FOREIGN];
      else prefs.langs = toggleIn(prefs.langs, id);
      save();
      return render();
    }
    if (b.id === "look-back" && view.trail.length) {
      const to = view.trail.pop();
      view[to.screen] = to.id;
      if (to.role) view.role = to.role;
      return go(to.screen);
    }
    if (b.dataset.person) return openPerson(+b.dataset.person, b.dataset.role);
    if (group === "role") { view.role = id; return render(); }
    if (b.id === "look-back" || b.id === "look-again") { view.step = 0; view.extra = "look"; return go("quiz"); }
    if (b.dataset.look) return lookUp(+b.dataset.look);
    if (b.dataset.like) return likeFlow(+b.dataset.like);
    if (b.dataset.new) return newFlow(+b.dataset.new);
    if (group === "bulk") {
      const mid = +id;
      remember(lookup(mid));
      prefs.seen = toggleIn(prefs.seen, mid);
      forget(mid);
      save();
      for (const x of app.querySelectorAll(`#bulk button[data-id="${mid}"]`)) x.setAttribute("aria-pressed", prefs.seen.includes(mid));
      const tab = app.querySelector('#tabs [data-id="seen"]');
      if (tab) tab.textContent = `Seen it (${prefs.seen.length})`;
      return;
    }
    if (b.id === "find") return find();
    if (b.id === "random") return random();
    if (b.id === "random-movie") { startFresh(); return random(); }
    if (b.id === "another") { view.step = 0; view.extra = null; return go("quiz"); }
    if (b.id === "again") { view.step = 1; return go("quiz"); }
    if (b.id === "next") return nextPick();
    if (b.id === "next3") { view.ranked.slice(view.idx, view.idx + 3).forEach(passOn); view.idx += 3; render(); window.scrollTo({ top: 0 }); return topUp(); }
    if (b.dataset.jump) {
      // Put the tapped tape on top, found by its id so the order on screen
      // and the order in the list can never disagree.
      const want = +b.dataset.jump;
      const r = view.ranked.filter((x) => x !== want);
      r.splice(view.idx, 0, want);
      view.ranked = r;
      render();
      return window.scrollTo({ top: 0 });
    }
    if (b.dataset.pick) return pick(+b.dataset.pick);
    if (b.dataset.seen) {
      const sid = +b.dataset.seen;
      const before = { seen: prefs.seen, watch: prefs.watch, idx: view.idx, ranked: view.ranked };
      remember(lookup(sid));
      if (!prefs.seen.includes(sid)) prefs.seen = [...prefs.seen, sid];
      prefs.watch = prefs.watch.filter((x) => x !== sid);
      view.ranked = view.ranked.filter((x) => x !== sid);
      save();
      render();
      // One pick at a time: the next movie is showing now, so start at its top.
      if (view.screen === "results" && prefs.mode !== "group") window.scrollTo({ top: 0 });
      topUp();
      return toast(`${nameOf(sid)} won't come up again`, () => {
        Object.assign(prefs, { seen: before.seen, watch: before.watch });
        Object.assign(view, { ranked: before.ranked, idx: before.idx });
        save();
        render();
      });
    }
    if (b.dataset.save) {
      const wid = +b.dataset.save;
      remember(lookup(wid));
      prefs.watch = toggleIn(prefs.watch, wid);
      forget(wid);
      save();
      render();
      return toast(prefs.watch.includes(wid) ? "Saved to your watchlist" : "Removed from your watchlist");
    }
    if (b.dataset.remove) {
      const rid = +b.dataset.remove, key = view.tab === "watch" ? "watch" : "seen";
      const before = prefs[key], snap = prefs.saved[rid];
      prefs[key] = before.filter((x) => x !== rid);
      forget(rid);
      save();
      render();
      return toast(`Removed ${snap?.title || "it"}`, () => { prefs[key] = before; if (snap) prefs.saved[rid] = snap; save(); render(); });
    }
    if (b.id === "unseen") { prefs.seen = prefs.seen.filter((x) => x !== view.chosen); forget(view.chosen); save(); view.step = 0; view.extra = null; return go("quiz"); }
  });
  // Swipe the pick: left for the next one, right to save it. Touch only, one pick at a time.
  // Sideways drags that start on the tape shelf scroll the shelf, and ones from the very
  // edge of the screen are left to the phone's own back gesture.
  const EDGE = 24, FAR = 90;
  let swipe = null, swallowClick = false;
  function endSwipe() {
    document.querySelector(".stamp")?.remove();
    if (swipe) Object.assign(swipe.stage.style, { transform: "", opacity: "" });
    swipe = null;
  }
  app.addEventListener("pointerdown", (e) => {
    swallowClick = false;
    if (swipe) { if (!swipe.done) endSwipe(); return; } // a second finger calls it off
    const stage = e.target.closest(".stage");
    if (!stage || e.pointerType !== "touch" || view.screen !== "results" || e.target.closest(".alts")) return;
    if (e.clientX < EDGE || e.clientX > window.innerWidth - EDGE) return;
    swipe = { id: e.pointerId, stage, x: e.clientX, y: e.clientY, dx: 0, on: false, done: false };
  });
  app.addEventListener("pointermove", (e) => {
    if (!swipe || swipe.done || e.pointerId !== swipe.id) return;
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    if (!swipe.on) {
      if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      swipe.on = true;
    }
    swipe.dx = dx;
    swipe.stage.style.transform = `translateX(${dx}px)`;
    swipe.stage.style.opacity = 1 - Math.min(Math.abs(dx) / 500, 0.5);
    let stamp = document.querySelector(".stamp");
    if (!stamp) { stamp = document.createElement("div"); stamp.setAttribute("aria-hidden", "true"); document.body.append(stamp); }
    stamp.className = `stamp ${dx < 0 ? "no" : "yes"}${Math.abs(dx) >= FAR ? " set" : ""}`;
    stamp.textContent = dx < 0 ? "Next" : "Save";
  });
  app.addEventListener("pointerup", (e) => {
    if (!swipe || swipe.done || e.pointerId !== swipe.id) return;
    if (!swipe.on) return endSwipe();
    swallowClick = true;
    if (Math.abs(swipe.dx) < FAR) return endSwipe();
    const { stage, dx } = swipe;
    swipe.done = true;
    const way = dx < 0 ? "next" : "save";
    if (!prefs.swiped.includes(way)) prefs.swiped = [...prefs.swiped, way]; // nextPick and saveAndNext save it
    stage.style.transition = "transform .16s ease-in, opacity .16s";
    stage.style.transform = `translateX(${dx < 0 ? -110 : 110}%)`;
    stage.style.opacity = 0;
    setTimeout(() => {
      const still = stage.isConnected && view.screen === "results";
      endSwipe();
      if (still) (dx < 0 ? nextPick : saveAndNext)();
    }, 160);
  });
  app.addEventListener("pointercancel", (e) => { if (swipe && !swipe.done && e.pointerId === swipe.id) endSwipe(); });
  // Letting go over a button at the end of a swipe isn't a tap on it.
  app.addEventListener("click", (e) => {
    if (!swallowClick) return;
    swallowClick = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  // Runtime sliders: the label follows as you drag; shortest and longest never cross.
  app.addEventListener("input", (e) => {
    if (e.target.id !== "rmin" && e.target.id !== "rmax") return;
    const v = +e.target.value;
    if (e.target.id === "rmin") { prefs.rmin = v; if (prefs.rmax < v) prefs.rmax = v; }
    else { prefs.rmax = v; if (prefs.rmin > v) prefs.rmin = v; }
    document.getElementById("rmin").value = prefs.rmin;
    document.getElementById("rmax").value = prefs.rmax;
    document.getElementById("range-label").textContent = runtimeLabel(prefs.rmin, prefs.rmax);
  });
  app.addEventListener("change", (e) => {
    if (e.target.id === "kids") { prefs.kids = e.target.checked; save(); render(); }
    if (e.target.id === "rmin" || e.target.id === "rmax") { save(); refreshCount(); }
    if (e.target.id === "lb-file" && e.target.files.length) return importLetterboxd([...e.target.files]);
    if (e.target.id === "anywhere") { prefs.anywhere = e.target.checked; save(); render(); }
  });
  app.addEventListener("submit", async (e) => {
    if (e.target.id === "lb-form") {
      e.preventDefault();
      const user = new FormData(e.target).get("user").trim();
      if (user) syncLetterboxd(user);
      return;
    }
    if (e.target.id === "look-search") {
      e.preventDefault();
      const text = new FormData(e.target).get("q").trim();
      view.lookQ = text;
      if (!text) { view.lookResults = null; view.lookPeople = []; return render(); }
      try {
        // A hiccup in the people search shouldn't hide the movies.
        const kind = view.lookKind;
        const [data, who] = await Promise.all([api("search", { q: text, kind }), kind === "tv" ? { people: [] } : api("people", { q: text }).catch(() => ({ people: [] }))]);
        if (view.lookQ !== text || view.lookKind !== kind) return;
        view.lookResults = data.movies;
        view.lookPeople = who.people;
      } catch {
        view.lookResults = [];
        view.lookPeople = [];
        toast("Search didn't work. Try again.");
      }
      if (view.screen === "quiz") render();
      return;
    }
    if (e.target.id !== "search") return;
    e.preventDefault();
    const text = new FormData(e.target).get("q").trim();
    view.searchQ = text;
    if (!text) { view.searchResults = null; return render(); }
    try {
      const data = await api("search", { q: text });
      if (view.searchQ !== text) return;
      view.searchResults = data.movies;
    } catch {
      view.searchResults = [];
      toast("Search didn't work. Try again.");
    }
    if (view.screen === "lists") render();
  });
  document.getElementById("home").onclick = () => { view.step = 0; view.extra = null; go("quiz"); };
  document.getElementById("nav-quiz").onclick = () => {
    if (view.screen === "quiz") { view.step = 0; view.extra = null; }
    go(view.screen === "results" || view.screen === "chosen" ? view.screen : "quiz");
  };
  document.getElementById("nav-lists").onclick = () => go("lists");
  document.getElementById("nav-services").onclick = () => go("services");

  // ---------- boot ----------
  prefs = load();
  if (!prefs.services.length) view.screen = "setup";
  render();
  if (prefs.letterboxd?.user && Date.now() - (prefs.letterboxd.synced || 0) > 6 * 3600e3) syncLetterboxd(prefs.letterboxd.user, true);
}
