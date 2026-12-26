// Web UI. Picking logic lives in engine.js; movie data comes from our own /api functions,
// which talk to TMDB with the secret key so the browser never sees it.
import { SERVICES, MOODS, LANGUAGES, DECADES, LENGTHS, runtime, rank } from "./engine.js";
import { closest, DIRECTORS, distance, plain } from "./spelling.js";
import { trackBack } from "./back.js";

{
  const KEY = "movienight.v2";
  const app = document.getElementById("app");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Kept on this device. saved: a small card (title, year, poster) for every title on your lists.
  const DEFAULT_PREFS = { services: [], anywhere: false, seen: [], watch: [], passed: [], saved: {}, letterboxd: null, ratings: {}, swiped: false };
  const NO_ADJUST = { len: [], era: [], kids: [], lang: [] };
  let prefs = { ...DEFAULT_PREFS };
  // source: where the picks come from. "mood", "like" (similar titles), "wall" (one New releases
  // shelf) or "look" (one title you opened yourself).
  const view = {
    screen: "home", kind: "movie", source: "mood", mood: "any", why: "", liked: null, adj: NO_ADJUST,
    query: null, pages: [], totalPages: 0, more: false, ranked: [], idx: 0,
    chosen: null, person: null, tab: "movie", wall: null, wallX: {},
    q: "", found: null, loading: "", error: null,
    lb: null, open: {}, seenQ: "", seenFound: null, popular: null,
  };
  const movies = new Map(); // id -> details from /api, or the short form until they are needed
  const people = new Map(); // id + services -> an actor or director and their titles
  let job = null; // the load in progress; starting another one calls it off
  let toastTimer = null;

  // ---------- storage ----------
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch {}
  }
  function load() {
    let p = {};
    try { p = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch {}
    // Older visits also saved quiz answers; only what is still used comes along.
    const out = Object.fromEntries(Object.entries(DEFAULT_PREFS).map(([k, v]) => [k, p[k] ?? v]));
    for (const k of ["services", "seen", "watch", "passed"]) if (!Array.isArray(out[k])) out[k] = [];
    for (const k of ["saved", "ratings"]) if (typeof out[k] !== "object") out[k] = {};
    // The old site kept "rent or buy" from the last search; here it stays on, so it starts off.
    if ("moods" in p) out.anywhere = false;
    out.swiped = Array.isArray(out.swiped) ? out.swiped.length > 0 : !!out.swiped;
    return out;
  }
  const isShow = (id) => id < 0; // shows have negative ids
  const card = (m) => ({ id: m.id, kind: m.kind || (isShow(m.id) ? "tv" : "movie"), title: m.title, year: m.year, poster: m.poster, minutes: m.minutes || null, seasons: m.seasons || null });
  function remember(m) { if (m) prefs.saved[m.id] = { ...prefs.saved[m.id], ...card(m) }; }
  function forget(id) { if (!prefs.seen.includes(id) && !prefs.watch.includes(id)) delete prefs.saved[id]; }
  const lookup = (id) => movies.get(id) || prefs.saved[id];
  // Short forms never replace full details.
  const note = (list) => { for (const m of list) if (!movies.get(m.id)?.providers) movies.set(m.id, m); };

  // ---------- data ----------
  async function api(name, params = {}, body) {
    const r = await fetch(`/api/${name}?` + new URLSearchParams(params), body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined);
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(data.error || "Something went wrong"), { setup: !!data.setup });
    return data;
  }
  async function getMovie(id) {
    if (movies.get(id)?.providers) return movies.get(id);
    const m = await api("movie", { id });
    movies.set(m.id, m);
    return m;
  }

  // ---------- adjusting a pick ----------
  // Each is a short list of plain choices, always the same ones. `ask` goes to the server,
  // `fits` checks a title we already have. `many`: more than one can be on.
  const between = (from, to) => (m) => m.year >= from && m.year <= to;
  const ADJUST = {
    len: {
      name: "Length", title: (k) => (k === "tv" ? "How many seasons?" : "How long?"), any: "Any length", many: "lengths",
      of: (k) => (k === "tv" ? [
        { id: "1", name: "1 season", ask: { seasons: "1" }, fits: (m) => m.seasons === 1 },
        { id: "2", name: "2 to 4 seasons", ask: { seasons: "2-4" }, fits: (m) => m.seasons >= 2 && m.seasons <= 4 },
        { id: "5", name: "5 or more", ask: { seasons: "5+" }, fits: (m) => m.seasons >= 5 },
      ] : LENGTHS.map((l) => ({ id: l.id, name: l.name, ask: { lengths: l.id }, fits: (m) => m.minutes >= l.from && m.minutes <= l.to }))),
    },
    era: {
      name: "Decade", title: () => "Which decades?", any: "Any decade", many: "decades",
      of: () => [
        ...DECADES.filter((d) => d.from >= 1980).reverse().map((d) => ({ id: d.id, name: d.name, ask: { decades: d.id }, fits: between(d.from, d.to) })),
        { id: "old", name: "70s and older", ask: { decades: DECADES.filter((d) => d.from < 1980).map((d) => d.id).join(",") }, fits: between(0, 1979) },
      ],
    },
    kids: { name: "For kids", of: () => [{ id: "yes", name: "For kids", ask: { kids: "1" }, fits: (m) => m.kidSafe }] },
    lang: {
      name: "Language", title: () => "Which languages?", any: "Any language", many: "languages",
      of: () => LANGUAGES.map((l) => ({ id: l.id, name: l.name, ask: { langs: l.id }, fits: (m) => m.lang === l.id })),
    },
  };
  const chosen = (key) => ADJUST[key].of(view.kind).filter((o) => view.adj[key].includes(o.id));
  const inUse = () => Object.keys(ADJUST).filter((key) => view.adj[key].length);
  const fits = (m) => inUse().every((key) => chosen(key).some((o) => o.fits(m)));
  function asked() {
    const out = {};
    for (const key of inUse()) for (const o of chosen(key)) for (const [k, v] of Object.entries(o.ask)) out[k] = out[k] ? `${out[k]},${v}` : v;
    return out;
  }
  // The button's label: the choice itself while that is short, else how many.
  function chipLabel(key) {
    const on = chosen(key).map((o) => o.name), a = ADJUST[key];
    if (!on.length) return a.name;
    if (!a.many) return `${on[0]} ✕`;
    return on.length === 1 || on.join(", ").length < 13 ? on.join(", ") : `${on.length} ${a.many}`;
  }

  // ---------- the queue of picks ----------
  function startQueue(query, ids = []) {
    Object.assign(view, { query, pages: [], totalPages: ids.length ? 1 : 0, ranked: ids, idx: 0, more: false });
  }
  const hasMore = () => view.source === "mood" && view.pages.length < view.totalPages;
  // Loads the next page of matches and adds them to the queue. The first page is picked at random
  // so a mood doesn't open on the same titles every time; after that it carries on from there
  // (wrapping round to page 1). The server takes several decades or languages in turns, page by
  // page, so a page of each is loaded together and mixed.
  async function loadMore() {
    if (view.more) return;
    const { query } = view, total = view.totalPages || 1;
    const last = view.pages.at(-1) ?? Math.floor(Math.random() * Math.min(total, 15));
    const turns = Math.min(4, ["era", "lang", "len"].reduce((n, key) => n * Math.max(1, view.adj[key].length), 1), total - view.pages.length || 1);
    const next = Array.from({ length: turns }, (_, i) => ((last + i) % total) + 1);
    view.more = true;
    try {
      const loaded = await Promise.all(next.map((page) => api("movies", { ...query, page })));
      if (view.query !== query) return;
      view.totalPages = loaded[0].totalPages;
      view.pages = [...view.pages, ...next];
      // TMDB's search is sometimes a few minutes off a movie's real length.
      const lists = loaded.map((data) => { note(data.movies); return rank(data.movies.filter(fits), prefs).map((m) => m.id); });
      const mixed = lists.flatMap((l, i) => l.map((id, n) => ({ id, at: n * lists.length + i }))).sort((a, b) => a.at - b.at).map((x) => x.id);
      view.ranked = [...new Set([...view.ranked, ...mixed])];
    } finally {
      if (view.query === query) view.more = false;
    }
  }
  // Keeps a few picks ready so the next one is instant.
  async function topUp() {
    const { query } = view;
    const waiting = () => view.screen === "pick" && view.query === query;
    let tries = 0;
    while (waiting() && view.ranked.length - view.idx < 4 && hasMore() && !view.more && tries++ < 10) {
      const empty = view.idx >= view.ranked.length;
      try { await loadMore(); } catch { break; }
      if (empty && waiting()) render();
    }
    // Asked for something rare: stop looking rather than spin for ever.
    if (tries >= 10 && view.query === query && view.idx >= view.ranked.length) view.totalPages = view.pages.length;
    if (waiting() && view.idx >= view.ranked.length && !hasMore()) render();
    for (const id of view.ranked.slice(view.idx + 1, view.idx + 3)) {
      getMovie(id).then((m) => { if (m.poster) new Image().src = m.poster; }).catch(() => {});
    }
  }
  // Fills the queue for a mood and the adjustments. False when nothing matches.
  async function fromMood() {
    const query = { services: prefs.services.join(","), kind: view.kind, mood: view.mood, anywhere: prefs.anywhere ? "1" : "0", ...asked() };
    startQueue(query);
    const first = await api("movies", { ...query, lite: "1" });
    if (view.query !== query) return true;
    view.totalPages = first.totalPages;
    for (let i = 0; i < 10 && !view.ranked.length && hasMore(); i++) await loadMore();
    return view.ranked.length > 0;
  }
  // Titles like one you opened: on your services first, else anywhere you can watch them.
  async function fromLiked() {
    const query = { id: view.liked.id, services: prefs.services.join(","), ...asked() };
    const similar = async (q) => rank((await api("like", q)).movies, prefs, () => 0);
    let found = await similar(query);
    const elsewhere = !found.length;
    if (elsewhere) found = await similar({ ...query, anywhere: "1" });
    note(found);
    view.liked = { ...view.liked, elsewhere };
    startQueue(query, found.map((m) => m.id));
    return found.length > 0;
  }
  // One New releases shelf, already on screen; only the adjustments need each movie's details.
  async function fromShelf() {
    const all = await Promise.all(view.shelf.map((id) => getMovie(id).catch(() => null)));
    startQueue({ shelf: view.why }, all.filter((m) => m && fits(m) && !prefs.seen.includes(m.id)).map((m) => m.id));
    return view.ranked.length > 0;
  }
  const refill = () => ({ mood: fromMood, like: fromLiked, wall: fromShelf })[view.source]();
  const QUEUE = ["source", "mood", "why", "liked", "adj", "query", "pages", "totalPages", "ranked", "idx", "shelf"];
  const snapshot = (keys) => Object.fromEntries(keys.map((k) => [k, view[k]]));

  function startMood(mood) {
    const before = snapshot(QUEUE);
    Object.assign(view, { source: "mood", mood, liked: null, adj: NO_ADJUST, why: MOODS.find((m) => m.id === mood)?.why || "A complete surprise" });
    busy(`Finding your ${noun()}…`, async () => {
      if (await fromMood()) { view.screen = "pick"; topUp(); return; }
      Object.assign(view, before);
      toast("Nothing left for that mood on your services.");
    });
  }
  function adjust(key, ids) {
    const before = snapshot(QUEUE), now = lookup(view.ranked[view.idx]);
    view.adj = { ...view.adj, [key]: ids };
    busy(ids.length ? "Checking the shelves…" : `Finding your ${noun()}…`, async () => {
      if (!await refill()) {
        Object.assign(view, before);
        return toast(`No ${noun()}s like that on your services.`);
      }
      // The one you were looking at stays if it fits.
      if (now?.providers && fits(now)) view.ranked = [now.id, ...view.ranked.filter((id) => id !== now.id)];
      topUp();
    });
  }
  function likeFlow(id) {
    const before = snapshot(QUEUE);
    busy(`Finding ${noun()}s like ${nameOf(id)}…`, async () => {
      Object.assign(view, { source: "like", liked: { id, title: nameOf(id) }, adj: NO_ADJUST, mood: "any" });
      view.why = `Because you like ${view.liked.title}`;
      if (await fromLiked()) return topUp();
      Object.assign(view, before);
      toast(`We couldn't find anything like ${nameOf(id)} that you haven't seen.`);
    });
  }
  // Opens one title: from the search, a person's page or your list.
  function openTitle(id) {
    busy("Pulling it off the shelf…", async () => {
      const m = await getMovie(id);
      Object.assign(view, { source: "look", kind: m.kind, liked: null, adj: NO_ADJUST, why: "", screen: "pick" });
      startQueue({ look: id }, [id]);
    });
  }
  function openTape(id) {
    const shelf = view.wall.shelves.find((s) => s.movies.some((m) => m.id === id));
    busy("Pulling it off the shelf…", async () => {
      await getMovie(id);
      const ids = [id, ...shelf.movies.map((m) => m.id).filter((x) => x !== id && !prefs.seen.includes(x))];
      Object.assign(view, { source: "wall", kind: "movie", liked: null, adj: NO_ADJUST, why: `New on the ${shelf.name} shelf`, shelf: ids, screen: "pick" });
      startQueue({ shelf: shelf.name }, ids);
      topUp();
    });
  }
  function openPerson(id) {
    busy("Getting their movies and shows…", async () => {
      const services = prefs.services.join(","), key = `${id}|${services}`;
      if (!people.has(key)) people.set(key, await api("person", { id, services }));
      const p = people.get(key);
      note([...p.movies, ...p.shows]);
      const list = view.kind === "tv" ? p.shows : p.movies;
      Object.assign(view, { person: key, tab: list.length ? view.kind : view.kind === "tv" ? "movie" : "tv", screen: "person" });
    });
  }

  // ---------- small pieces ----------
  const PALETTE = [["#ff8a3d", "#b8255f"], ["#1f8a9c", "#101b3a"], ["#7d5cff", "#1e1a4d"], ["#e2462b", "#3b0e0e"], ["#3fc1ff", "#5a3fd1"], ["#6b4a3a", "#1e1414"]];
  const picture = (src, lazy = true) => (src ? `<img src="${esc(src)}" alt="" draggable="false" decoding="async"${lazy ? ' loading="lazy"' : ""} onerror="this.remove()">` : "");
  function poster(m, inside = "", lazy = true) {
    const [c1, c2] = PALETTE[Math.abs(m.id || 0) % PALETTE.length];
    return `<div class="poster" style="--c1:${c1};--c2:${c2}"><b>${esc(m.title)}</b>${picture(m.poster, lazy)}${inside}</div>`;
  }
  const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const CROSS = "M6 6 18 18M18 6 6 18", TICK = "M5 13l5 5L19 7", MARK = "M6 4h12v16l-6-5-6 5Z";
  const seasons = (n) => (n ? `${n} season${n === 1 ? "" : "s"}` : "");
  const noun = (kind = view.kind) => (kind === "tv" ? "show" : "movie");
  const nameOf = (id) => lookup(id)?.title || "that one";
  const facts = (m) => [m.year, m.kind === "tv" ? seasons(m.seasons) : runtime(m.minutes), m.cert, m.rating && `★ ${m.rating}`].filter(Boolean).map(esc).join(" · ");
  const grid = (list, attr = "data-open", under = () => "") => `<div class="grid">${list.map((m) => `<button type="button" ${attr}="${m.id}" aria-label="${esc(m.title)}${m.year ? ` (${m.year})` : ""}">${poster(m, m.badge ? `<em>★ ${esc(m.badge)}</em>` : "")}${esc(m.title)}${under(m)}</button>`).join("")}</div>`;
  const tabs = (attr, on) => `<div class="tabs">${[["movie", "Movies"], ["tv", "TV shows"]].map(([k, name]) => `<button type="button" ${attr}="${k}" aria-pressed="${on === k}">${name}</button>`).join("")}</div>`;
  const face = (p) => `<span class="face">${esc(p.name[0])}${picture(p.photo)}</span>`;
  const names = (list, ids) => (list || []).map((name, i) => (ids?.[i] ? `<button type="button" class="link" data-person="${ids[i]}">${esc(name)}</button>` : esc(name))).join(", ");
  const loadingScreen = (msg) => `<p class="wait" role="status"><span class="spinner"></span>${esc(msg)}</p>`;
  const onMine = (m) => (m.services || []).some((s) => prefs.services.includes(s));
  // Where the Watch button goes: a service of yours, else the first place that has it.
  function bestPlace(m) {
    const all = [...(m.providers || []), ...(m.store || [])].filter((p) => p.url);
    return all.find((p) => p.service && prefs.services.includes(p.service)) || all[0] || null;
  }
  function watchButton(m) {
    const p = bestPlace(m);
    if (!p) return `<button type="button" class="btn go" data-pick="${m.id}">We'll watch this one</button>`;
    return `<a class="btn go" href="${esc(p.url)}" target="_blank" rel="noopener" data-pick="${m.id}">▶ ${(m.providers || []).includes(p) ? "Watch" : "Rent or buy"} on ${esc(serviceName(p))}</a>`;
  }
  const serviceName = (p) => SERVICES.find((s) => s.id === p.service)?.name || p.name;
  function places(m) {
    const mine = (p) => p.service && prefs.services.includes(p.service);
    const list = [...(m.providers || []).slice().sort((a, b) => !!mine(b) - !!mine(a)).slice(0, 6), ...(onMine(m) ? [] : m.store || [])];
    if (!list.length) return `<p>We couldn't find it streaming, to rent or to buy in the US right now.</p>`;
    return `<div class="places">${list.map((p) => {
      const inner = `${p.logo ? `<img src="${esc(p.logo)}" alt="" loading="lazy">` : ""}${esc(p.name)}`;
      return p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener"${mine(p) ? ' class="mine"' : ""}>${inner}</a>` : `<span>${inner}</span>`;
    }).join("")}</div>`;
  }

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
    return e.setup
      ? `<div class="end"><h1>Almost ready</h1>
        <p>The app isn't connected to the movie database yet. In Vercel, open this project, go to Settings, then Environment Variables, and add <b>TMDB_API_KEY</b> with your TMDB key. Then redeploy.</p>
        <p class="small">${esc(e.message)}</p><button type="button" class="btn go" data-do="retry">Try again</button></div>`
      : `<div class="end"><h1>Couldn't load that</h1><p>The movie database didn't answer. Check your connection and try again.</p><button type="button" class="btn go" data-do="retry">Try again</button></div>`;
  }
  const serviceChips = () => `<div class="chips svc">${SERVICES.map((s) => `<button class="chip" data-svc="${s.id}" type="button" aria-pressed="${prefs.services.includes(s.id)}">${esc(s.name)}</button>`).join("")}</div>`;

  const screens = {
    setup: () => `<div class="door"><h1>What do you stream on?</h1>
      <p>Tap every service you have. Picks only come from these, and you can change them in My list.</p>
      ${serviceChips()}
      <button type="button" class="btn go" data-do="ready"${prefs.services.length ? "" : " disabled"}>That's all of them</button></div>`,

    home: () => `<div class="door"><h1>What are we watching tonight?</h1>
      <button class="tape" style="--lab:var(--sign)" data-kind="movie" type="button"><span>Find a movie</span><i></i></button>
      <button class="tape" style="--lab:#fff" data-kind="tv" type="button"><span>Find a TV show</span><i></i></button>
      <button class="search" data-do="search" type="button">${icon("M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13ZM15.5 15.5 21 21")}Search</button></div>`,

    mood: () => `<h1>What are you in the mood for?</h1>
      <div class="moods">${MOODS.map((m) => `<button class="mood" data-mood="${m.id}" type="button">${esc(m.name)}</button>`).join("")}
        ${view.kind === "movie" ? `<button class="mood new wide" data-do="wall" type="button">New releases</button>` : ""}
        <button class="mood wide go" data-mood="any" type="button">Surprise me</button></div>`,

    wall: () => {
      const key = prefs.services.join(",");
      if (view.wall?.key !== key) loadWall(key);
      const shelves = (view.wall.shelves || []).map((s) => ({ ...s, movies: s.movies.filter((m) => !prefs.seen.includes(m.id)) })).filter((s) => s.movies.length);
      return `<div class="neon"><h1>New Releases</h1></div>
        ${!view.wall.shelves ? loadingScreen("Stocking the shelves…") : shelves.length ? shelves.map((s) => `<section class="shelf"><h2>${esc(s.name)}</h2><div class="rail">
          <button class="arrow l" data-slide="-1" type="button" aria-label="Back along ${esc(s.name)}">${icon("M15 5l-7 7 7 7")}</button>
          <div class="boxes" data-shelf="${esc(s.name)}">${s.movies.map((m) => `<button class="box" data-tape="${m.id}" type="button" aria-label="${esc(m.title)}">${poster(m)}</button>`).join("")}</div>
          <button class="arrow r" data-slide="1" type="button" aria-label="More ${esc(s.name)}">${icon("M9 5l7 7-7 7")}</button></div></section>`).join("") : `<p class="end">Nothing new on your services right now.</p>`}`;
    },

    pick: () => {
      const id = view.ranked[view.idx], m = movies.get(id);
      if (id === undefined) {
        if (hasMore()) return loadingScreen(`Finding more ${noun()}s…`);
        return `<div class="end"><h1>You cleared the shelf</h1><p>That's everything we have${view.liked ? ` like ${esc(view.liked.title)}` : " for this"} on your services.</p><button class="btn go" data-do="again" type="button">Pick a mood</button></div>`;
      }
      if (!m?.providers) {
        getMovie(id).then(() => { if (view.screen === "pick" && view.ranked[view.idx] === id) render(); })
          .catch((e) => { if (view.screen === "pick" && view.ranked[view.idx] === id) { view.error = e; render(); } });
        return loadingScreen("Pulling it off the shelf…");
      }
      const look = view.source === "look", tv = m.kind === "tv", saved = prefs.watch.includes(id);
      const lang = view.adj.lang.length && LANGUAGES.find((l) => l.id === m.lang)?.name;
      const why = `${view.why}${lang ? `, in ${lang}` : ""}${view.liked?.elsewhere ? ", but not on your services" : ""}`;
      const chip = (key) => {
        return `<button class="chip" data-chip="${key}" type="button" aria-pressed="${view.adj[key].length > 0}">${esc(chipLabel(key))}</button>`;
      };
      const critics = [["Rotten Tomatoes", m.critics?.rt, "%"], ["Metacritic", m.critics?.mc, "/100"]].filter(([, n]) => n != null).map(([name, n, unit]) => `<b>${name}</b> ${n}${unit}`).join(" · ");
      return `<div class="pick">
        <div class="stage${prefs.swiped || look ? "" : " nudge"}">
          <button class="flank" data-do="next" type="button"><i>${icon(CROSS)}</i>Not this one</button>
          ${poster(m, `<span class="stamp no" aria-hidden="true">Not this one</span><span class="stamp yes" aria-hidden="true">Saved</span>`, false)}
          <button class="flank keep" data-do="save" type="button"><i>${icon(saved ? TICK : MARK)}</i>${saved ? "Saved" : "Save for later"}</button>
        </div>
        <h1>${esc(m.title)}</h1>
        <p class="facts">${facts(m)}</p>
        <p class="why">${esc(why)}</p>
        <div class="bar">
          <button class="side" data-do="next" type="button">${icon(CROSS)}Next</button>
          ${m.trailer ? `<button class="btn trailer" data-do="trailer" type="button">Trailer</button>` : ""}
          ${watchButton(m)}
          <button class="side" data-do="save" type="button">${icon(saved ? TICK : MARK)}${saved ? "Saved" : "Save"}</button>
        </div>
        <div class="chips">${look ? `<button class="chip" data-like="${id}" type="button">Show me ${noun()}s like this</button>` : (view.source === "wall" ? ["len", "kids"] : ["len", "era", "kids", "lang"]).map(chip).join("")}</div>
        <details><summary>More about this</summary><div>
          ${m.overview ? `<p>${esc(m.overview)}</p>` : ""}
          ${m.cast?.length ? `<p><b>Starring</b> ${names(m.cast, m.castIds)}</p>` : ""}
          ${m.directors?.length ? `<p><b>${tv ? "Created" : "Directed"} by</b> ${names(m.directors, m.directorIds)}</p>` : ""}
          ${critics ? `<p>${critics}</p>` : ""}
          ${places(m)}
          <div class="two"><button class="btn" data-seen="${id}" type="button">Seen it</button>${look ? "" : `<button class="btn" data-like="${id}" type="button">More like this</button>`}</div>
          ${(m.reviews || []).map((r) => `<blockquote>${esc(r.text)}<footer>${esc(r.author)}${r.rating != null ? ` · ★ ${esc(r.rating)}/10` : ""}${r.url ? ` · <a href="${esc(r.url)}" target="_blank" rel="noopener">full review</a>` : ""}</footer></blockquote>`).join("")}
          ${m.letterboxd ? `<a class="more" href="${esc(m.letterboxd)}" target="_blank" rel="noopener">Read reviews on Letterboxd</a>` : ""}
        </div></details>
        <dialog class="sheet" aria-labelledby="ask"></dialog></div>`;
    },

    chosen: () => {
      const m = movies.get(view.chosen);
      return `<div class="end">${poster(m)}<h1>Enjoy ${esc(m.title)}</h1>${places(m)}
        <p>It's marked as seen now, so it won't come up again.</p>
        <button class="btn go" data-do="home" type="button">Back to the front desk</button>
        <button class="link" data-do="unseen" type="button">Didn't watch it after all</button></div>`;
    },

    search: () => `<h1>Search</h1>${tabs("data-tab", view.kind)}
      <input type="search" id="q" value="${esc(view.q)}" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" aria-label="Search ${noun()}s, actors and directors" placeholder="${view.kind === "tv" ? "Show" : "Movie"}, actor or director">
      <div id="found" aria-live="polite">${foundHtml()}</div>`,

    person: () => {
      const p = people.get(view.person), list = view.tab === "tv" ? p.shows : p.movies;
      const where = (m) => { const s = SERVICES.find((x) => x.id === m.on?.[0]); return `<small${s ? ' class="yes"' : ""}>${s ? esc(s.name) : "Not on your services"}</small>`; };
      return `<div class="who">${face(p)}<h1>${esc(p.name)}</h1></div>${tabs("data-ptab", view.tab)}
        ${list.length ? `<p class="small">Highest rated first</p>${grid(list.map((m) => ({ ...m, badge: m.rating })), "data-open", where)}` : `<p class="none">We couldn't find any ${noun(view.tab)}s for ${esc(p.name)}.</p>`}`;
    },

    list: () => {
      const mine = prefs.watch.slice().reverse().map((id) => prefs.saved[id]).filter(Boolean);
      const part = (tv, name) => { const l = mine.filter((m) => isShow(m.id) === tv); return l.length ? `<h2 class="sec">${name}</h2>${grid(l)}` : ""; };
      const fold = (id, name, inside) => `<details class="fold" data-fold="${id}"${view.open[id] ? " open" : ""}><summary>${name}</summary><div>${view.open[id] ? inside() : ""}</div></details>`;
      return `<h1>My list</h1>${part(false, "Movies") + part(true, "TV shows") || `<p class="none">Your shelf is empty. Swipe a pick to the right and we'll hold it for you.</p>`}
        <h2 class="sec">What you stream on</h2>${serviceChips()}
        <label class="toggle"><input type="checkbox" id="anywhere"${prefs.anywhere ? " checked" : ""}> Also pick ones I'd have to rent or buy</label>
        ${fold("seen", `Already seen (${prefs.seen.length.toLocaleString()})`, seenPanel)}
        ${fold("lb", "Letterboxd", letterboxdPanel)}`;
    },
  };

  async function loadWall(key) {
    const wall = view.wall = { key, shelves: null };
    try { wall.shelves = (await api("shelves", { services: key })).shelves; } catch (e) { wall.shelves = []; if (view.wall === wall) { view.wall = null; if (view.screen === "wall") view.error = e; } }
    if (view.screen === "wall" && !view.loading) render();
  }

  // ---------- search ----------
  // The well-known titles and people we can guess at when a word is mistyped.
  // Loaded once, when the search is first opened.
  const known = { movie: [], tv: [], people: [] };
  const asking = {};
  function getKnown(kind) {
    return asking[kind] ||= Promise.all([1, 2, 3].slice(0, kind === "tv" ? 2 : 3).map((part) => api("names", { kind, part }).catch(() => null))).then((parts) => {
      if (parts.includes(null)) delete asking[kind]; // try again next time
      const seen = new Set();
      known[kind] = parts.filter(Boolean).flatMap((p) => p.names.map(([id, name, what, pic]) => (kind === "people" ? { id, name, role: what, photo: p.pictures + pic } : { id, name, title: name, year: what, poster: p.pictures + pic, kind })))
        .filter((x) => !seen.has(x.id) && seen.add(x.id));
      if (kind !== "people") return;
      // These have no id: it is looked up when one of them is our guess.
      const have = new Set(known.people.map((p) => plain(p.name)));
      known.people.push(...DIRECTORS.filter((name) => !have.has(plain(name))).map((name) => ({ name })));
    });
  }
  let searchTimer = null;
  function search() {
    clearTimeout(searchTimer);
    const q = view.q.trim(), { kind } = view;
    if (!plain(q)) { view.found = null; return showFound(); }
    searchTimer = setTimeout(async () => {
      const mine = () => view.q.trim() === q && view.kind === kind;
      try {
        // The typo lists only help; the search works without them.
        const [data, who] = await Promise.all([api("search", { q, kind }), api("people", { q }).catch(() => ({ people: [] })), Promise.race([Promise.all([getKnown(kind), getKnown("people")]), new Promise((r) => setTimeout(r, 6000))])]);
        const found = sortOut(q, kind, data.movies, who.people);
        if (found.guess) {
          const folk = await Promise.all(found.guess.people.map((p) => (p.id ? p : api("people", { q: p.name }).then((r) => r.people[0] && { ...r.people[0], role: "director" }, () => null))));
          found.guess.people = folk.filter(Boolean);
          found.people = found.people.filter((p) => !folk.some((x) => x?.id === p.id));
        }
        if (mine()) view.found = { q, kind, ...found };
      } catch {
        if (mine()) view.found = { q, kind, failed: true };
      }
      if (mine()) showFound();
    }, 250);
    showFound();
  }
  // What to show for a search: what TMDB found, or our best guess first when it looks like a typo.
  function sortOut(q, kind, titles, folk) {
    const typed = plain(q);
    const listed = (all, x) => all.some((k) => (k.id ? k.id === x.id : plain(k.name) === plain(x.name)));
    const real = (list, all, name) => list.some((x) => distance(typed, plain(x[name])) === 0 && (!all.length || listed(all, x)));
    const sure = real(titles, known[kind], "title") || real(folk, known.people, "name");
    let guess = null;
    if (!sure) {
      const near = [...closest(q, known[kind]).map((x) => ({ x, off: x.off })), ...closest(q, known.people).map((x) => ({ x, off: x.off, person: true }))];
      const best = Math.min(...near.map((n) => n.off));
      const close = near.filter((n) => n.off <= best + 0.6);
      if (close.length) {
        const some = (person) => close.filter((n) => !!n.person === person).map((n) => n.x);
        const top = close.reduce((a, b) => (b.off < a.off ? b : a));
        guess = { name: top.x.name, titles: some(false).slice(0, 6), people: some(true).slice(0, 3), person: !!top.person };
        note(guess.titles);
      }
    }
    note(titles);
    // Someone's full name goes above titles, and so does a well-known last name ("nolan") unless a
    // title is called exactly that.
    const words = typed.split(" ");
    const famous = (p) => listed(known.people, p) && plain(p.name).endsWith(` ${typed}`) && !titles.some((m) => plain(m.title) === typed);
    const named = folk.some((p) => words.every((w) => plain(p.name).split(" ").includes(w)) && (words.length > 1 || !titles.length || famous(p)));
    const not = (list, gone) => list.filter((x) => !gone.some((g) => g.id === x.id));
    return { guess, titles: not(titles, guess?.titles || []), people: not(folk, guess?.people || []), named };
  }
  function foundHtml() {
    const { found: f, kind } = view, q = view.q.trim();
    if (!plain(q)) return `<p class="small none">Don't worry about spelling.</p>`;
    if (!f || f.kind !== kind) return loadingScreen("Looking…");
    if (f.failed) return `<p class="none">Search didn't work. Try again.</p>`;
    const folk = (list) => (list.length ? `<div class="folk">${list.map((p) => `<button type="button" data-person="${p.id}">${face(p)}<span>${esc(p.name)}<small>${p.role === "director" ? "Director" : "Actor"}</small></span></button>`).join("")}</div>` : "");
    const titles = (list) => (list.length ? grid(list, "data-open", (m) => (m.year ? `<small>${m.year}</small>` : "")) : "");
    const both = (x, first) => (first ? folk(x.people) + titles(x.titles) : titles(x.titles) + folk(x.people));
    const rest = both(f, f.named);
    if (f.guess) return `<p class="mean">Did you mean <b>${esc(f.guess.name)}</b>?</p>${both(f.guess, f.guess.person)}${rest ? `<h2 class="sec">Other matches</h2>${rest}` : ""}`;
    return rest || `<p class="none">Nothing found for “${esc(q)}”.</p>`;
  }
  function showFound() {
    const el = document.getElementById("found");
    if (el) el.innerHTML = foundHtml();
    track(place(), window.scrollY);
  }

  // ---------- already seen ----------
  function seenPanel() {
    const key = prefs.services.join(",");
    if (view.popular?.key !== key) loadPopular(key);
    const seen = prefs.seen.slice().reverse().slice(0, 100).map((id) => prefs.saved[id]).filter(Boolean);
    const mark = (list) => grid(list, "data-mark").replace(/data-mark="(-?\d+)"/g, (all, id) => `${all} aria-pressed="${prefs.seen.includes(+id)}"`);
    return `<p>These never come up as picks. Tap a poster to mark it, or to take it off.</p>
      <form class="line" id="seen-search" role="search"><input type="search" name="q" placeholder="Find a movie you've seen" aria-label="Find a movie you've seen" value="${esc(view.seenQ)}" autocomplete="off"><button type="submit" class="btn">Find</button></form>
      ${view.seenFound ? (view.seenFound.length ? mark(view.seenFound) : `<p>Nothing found for “${esc(view.seenQ)}”.</p>`) : ""}
      ${seen.length ? `<h2 class="sec">You've seen</h2>${mark(seen)}` : ""}
      <h2 class="sec">Popular on your services</h2>${view.popular.movies ? mark(view.popular.movies) : loadingScreen("Loading posters…")}`;
  }
  async function loadPopular(key) {
    const popular = view.popular = { key, movies: null };
    try { popular.movies = (await api("movies", { services: key, lite: "1" })).movies; } catch { popular.movies = []; }
    note(popular.movies);
    if (view.screen === "list" && view.popular === popular) render();
  }

  // ---------- Letterboxd ----------
  // Films from Letterboxd go on the seen-it list (and off the watchlist); ratings are kept
  // for picks that learn your taste later.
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
    if (view.screen === "list") render();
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
      if (view.screen === "list") render();
    }
    view.lb = null;
    prefs.letterboxd = { ...(prefs.letterboxd || {}), imported: Date.now() };
    save();
    render();
    toast(`Imported ${found} of ${all.length} films. ${added} new on your seen-it list.`);
  }
  function letterboxdPanel() {
    const lb = prefs.letterboxd;
    const status = view.lb?.busy ? loadingScreen(view.lb.busy) : view.lb?.error ? `<p>${esc(view.lb.error)}</p>` : "";
    return `${lb?.user ? `<p>Connected as <b>${esc(lb.user)}</b>. Films you log there are marked as seen here.</p>
        <div class="two"><button type="button" class="btn" data-do="lb-sync">Check for new films</button><button type="button" class="btn" data-do="lb-off">Disconnect</button></div>`
      : `<p>Films you've logged there stop coming up as picks here.</p>
        <form class="line" id="lb-form"><input name="user" placeholder="Letterboxd username" aria-label="Letterboxd username" autocomplete="off" autocapitalize="none" spellcheck="false"><button type="submit" class="btn">Connect</button></form>`}
      ${status}
      <p class="small">That only covers your latest 50 or so films. For all of them, go to Settings, then Data, then Export your data on letterboxd.com. Unzip the file and choose <b>watched.csv</b> and <b>ratings.csv</b> here.</p>
      <label class="btn file">Choose files<input type="file" id="lb-file" accept=".csv,text/csv" multiple></label>`;
  }

  // ---------- render + navigation ----------
  // Where you are, for the browser's Back button (see back.js). `group` is what the Back button in
  // the header steps out of: all the picks from one mood count as one place there.
  const PLACE = ["screen", "kind", "chosen", "person", "tab", "q", "found", ...QUEUE];
  function place() {
    const s = view.screen, id = view.ranked[view.idx];
    if (view.loading || (s === "pick" && (id === undefined ? hasMore() : !movies.get(id)?.providers))) return null;
    const from = `${view.source}/${view.source === "mood" ? view.mood : view.source === "like" ? view.liked.id : view.source === "wall" ? view.why : view.query?.look}`;
    const group = s === "pick" ? `pick:${view.kind}:${from}` : s === "person" ? `person:${view.person}` : s === "mood" ? `mood:${view.kind}` : s;
    return { key: s === "pick" ? `${group}:${id ?? "end"}` : group, group, replace: s === "setup", ...snapshot(PLACE) };
  }
  const track = trackBack({
    show(to) {
      job = null;
      const { query, ranked, pages, totalPages } = view;
      for (const k of PLACE) view[k] = to[k];
      Object.assign(view, { loading: "", error: null });
      if (to.query && to.query === query) {
        // Same picks: keep what has loaded since, minus anything marked as seen.
        const rest = [...new Set([...to.ranked, ...ranked])].filter((id, i) => i <= to.idx || !prefs.seen.includes(id));
        Object.assign(view, { ranked: rest, pages, totalPages });
      } else view.more = false;
      if (!prefs.services.length) view.screen = "setup";
      render();
      if (view.screen === "pick") topUp();
    },
  });
  let shown = null;
  function render() {
    const y = window.scrollY, now = view.loading ? "loading" : view.error ? "error" : view.screen;
    app.innerHTML = view.loading ? loadingScreen(view.loading) : view.error ? errorScreen(view.error) : screens[view.screen]();
    app.className = now === "wall" ? "wall" : "";
    if (shown !== now) { void app.offsetWidth; app.classList.add("enter"); } // restarts the fade
    shown = now;
    const inside = !["home", "setup"].includes(view.screen) || !!view.error;
    document.body.classList.toggle("inside", inside);
    document.body.classList.toggle("has-bar", !!app.querySelector(".bar"));
    document.getElementById("back").hidden = !inside;
    document.getElementById("mylist").hidden = view.screen === "setup";
    document.getElementById("n").textContent = prefs.watch.length || "";
    for (const b of app.querySelectorAll(".boxes")) b.scrollLeft = view.wallX[b.dataset.shelf] || 0;
    watchPoster();
    if (!view.error) track(place(), y);
  }
  // Next and Save sit beside the poster. Once you scroll past it, the bottom bar takes them over.
  let eye = null;
  function watchPoster() {
    eye?.disconnect();
    const stage = app.querySelector(".stage"), bar = app.querySelector(".bar");
    if (!stage) return;
    eye = new IntersectionObserver(([e]) => bar.classList.toggle("full", !e.isIntersecting), { rootMargin: `-${Math.round(Math.min(150, innerHeight * 0.25))}px 0px 0px` });
    eye.observe(stage);
  }
  const top = () => window.scrollTo({ top: 0 });
  function go(screen) {
    job = null;
    if (!prefs.services.length) screen = "setup";
    Object.assign(view, { screen, error: null, loading: "" });
    render();
    top();
  }
  async function busy(msg, work) {
    const mine = job = {};
    const before = snapshot(PLACE);
    Object.assign(view, { loading: msg, error: null });
    render();
    top();
    try {
      await work();
    } catch (e) {
      if (job === mine) { Object.assign(view, before); view.error = e; }
    }
    if (job !== mine) return;
    job = null;
    view.loading = "";
    render();
  }

  // ---------- what the buttons do ----------
  // Sends the poster off to one side, then carries on. Extra taps while it moves are ignored.
  let flying = false;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  function fly(way, then) {
    const p = app.querySelector(".stage .poster");
    if (flying) return;
    if (!p || still.matches) return then();
    flying = true;
    const id = view.ranked[view.idx];
    p.classList.add("off");
    p.style.setProperty(way < 0 ? "--no" : "--yes", 1);
    void p.offsetWidth;
    p.style.transform = `translateX(${way * (innerWidth / 2 + p.offsetWidth)}px) rotate(${way * 14}deg)`;
    setTimeout(() => { flying = false; if (p.isConnected && view.ranked[view.idx] === id) then(); }, 240);
  }
  function moveOn() { view.idx++; render(); top(); topUp(); }
  function next() {
    if (view.source === "look") return goBack(); // nothing after it
    fly(-1, () => {
      // Ones you said no to go to the back of the line next time (last 300 kept).
      const id = view.ranked[view.idx];
      if (id !== undefined) prefs.passed = [...prefs.passed.filter((x) => x !== id), id].slice(-300);
      save();
      moveOn();
    });
  }
  // Puts things back the way they were, if you are still looking at the same picks.
  function undoTo(before, idx) {
    const { query } = view;
    return () => {
      Object.assign(prefs, before);
      if (view.query === query) view.idx = idx;
      save();
      render();
    };
  }
  function saveIt() {
    const id = view.ranked[view.idx], { idx } = view;
    if (prefs.watch.includes(id)) {
      prefs.watch = prefs.watch.filter((x) => x !== id);
      forget(id);
      save();
      return render();
    }
    const undo = undoTo({ watch: prefs.watch }, idx);
    const keep = () => { remember(lookup(id)); prefs.watch = [...prefs.watch, id]; save(); toast(`Saved ${nameOf(id)}`, undo); };
    if (view.source === "look") { keep(); return render(); }
    fly(1, () => { keep(); moveOn(); });
  }
  function seenIt(id) {
    const undo = undoTo({ seen: prefs.seen, watch: prefs.watch }, view.idx);
    const mark = () => {
      remember(lookup(id));
      prefs.seen = [...prefs.seen.filter((x) => x !== id), id];
      prefs.watch = prefs.watch.filter((x) => x !== id);
      save();
      toast(`${nameOf(id)} won't come up again`, undo);
    };
    if (view.source === "look") { mark(); return render(); }
    fly(-1, () => { mark(); moveOn(); });
  }
  // The link opens the service in its own tab; here it is marked as seen.
  function pick(id) {
    remember(lookup(id));
    prefs.seen = [...prefs.seen.filter((x) => x !== id), id];
    prefs.watch = prefs.watch.filter((x) => x !== id);
    save();
    view.chosen = id;
    go("chosen");
  }
  function goBack() { if (!track.out()) go("home"); }

  // The trailer plays on top of the page. Closing it takes the player away, which stops the sound.
  function playTrailer(m) {
    const id = /[?&]v=([\w-]+)/.exec(m.trailer || "")?.[1];
    if (!id) return;
    const box = document.createElement("dialog");
    box.className = "cinema";
    box.setAttribute("aria-label", `${m.title} trailer`);
    box.innerHTML = `<div class="screen"><iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0" title="${esc(m.title)} trailer" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
      <div class="two"><a class="btn" href="${esc(m.trailer)}" target="_blank" rel="noopener">Open in YouTube</a><button class="btn go" type="button" autofocus>Close</button></div>`;
    box.addEventListener("click", (e) => { if (e.target === box || e.target.closest("button, a")) box.close(); });
    let undo = track.over(() => { undo = null; box.close(); });
    box.addEventListener("close", () => { box.remove(); undo?.(); });
    document.body.append(box);
    box.showModal();
  }

  const actions = {
    home: () => go("home"), again: () => go("mood"), wall: () => go("wall"), ready: () => go("home"),
    search: () => { Object.assign(view, { q: "", found: null }); go("search"); openSearch(); },
    retry: () => { view.wall = null; go(view.screen); if (view.screen === "pick") topUp(); },
    next, save: saveIt,
    trailer: () => playTrailer(movies.get(view.ranked[view.idx])),
    unseen: () => { prefs.seen = prefs.seen.filter((x) => x !== view.chosen); forget(view.chosen); save(); go("home"); },
    "lb-sync": () => syncLetterboxd(prefs.letterboxd.user),
    "lb-off": () => { prefs.letterboxd = null; save(); render(); toast("Disconnected. What you've seen stays as it is."); },
  };
  function openSearch() {
    getKnown(view.kind);
    getKnown("people");
    document.getElementById("q")?.focus();
  }
  const toggleIn = (arr, id) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
  const inPlace = () => { const y = window.scrollY; render(); window.scrollTo({ top: y }); };

  app.addEventListener("click", (e) => {
    if (e.target.matches("dialog")) return e.target.close(); // a tap outside the box
    const b = e.target.closest("button, a[data-pick]");
    if (!b || b.type === "submit") return;
    const d = b.dataset;
    if (d.do) return actions[d.do]();
    if (d.kind) { view.kind = d.kind; return go("mood"); }
    if (d.mood) return startMood(d.mood);
    if (d.chip) {
      const a = ADJUST[d.chip];
      if (view.adj[d.chip].length && !a.many) return adjust(d.chip, []);
      if (!a.title) return adjust(d.chip, [a.of()[0].id]);
      const box = app.querySelector("dialog.sheet");
      box.innerHTML = `<h2 id="ask">${a.title(view.kind)}</h2><div class="options">${a.of(view.kind).map((o) => `<button class="mood" data-adjust="${d.chip}" data-value="${o.id}" type="button"${a.many ? ` aria-pressed="${view.adj[d.chip].includes(o.id)}"` : ""}>${esc(o.name)}</button>`).join("")}</div>
        <div class="two"><button class="btn" data-adjust="${d.chip}" data-value="" type="button">${a.any}</button>${a.many ? `<button class="btn go" data-adjust="${d.chip}" data-value="done" type="button">Show me</button>` : ""}</div>`;
      return box.showModal();
    }
    if (d.adjust) {
      const box = b.closest("dialog"), was = view.adj[d.adjust];
      if (ADJUST[d.adjust].many && d.value && d.value !== "done") return b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true");
      const ids = d.value === "done" ? [...box.querySelectorAll(".options [aria-pressed=true]")].map((x) => x.dataset.value) : d.value ? [d.value] : [];
      if (ids.join() === was.join()) return box.close(); // nothing changed
      return adjust(d.adjust, ids);
    }
    if (d.tape) return openTape(+d.tape);
    if (d.open) return openTitle(+d.open);
    if (d.person) return openPerson(+d.person);
    if (d.like) return likeFlow(+d.like);
    if (d.pick) return pick(+d.pick);
    if (d.seen) return seenIt(+d.seen);
    if (d.tab) { view.kind = d.tab; view.found = null; render(); search(); return openSearch(); }
    if (d.ptab) { view.tab = d.ptab; return render(); }
    if (d.slide) { const s = b.parentElement.querySelector(".boxes"); return s.scrollBy({ left: d.slide * s.clientWidth * 0.8, behavior: still.matches ? "auto" : "smooth" }); }
    if (d.svc) {
      const services = toggleIn(prefs.services, d.svc);
      if (!services.length && view.screen !== "setup") return toast("Keep at least one service on.");
      prefs.services = services;
      save();
      return inPlace();
    }
    if (d.mark) {
      const id = +d.mark;
      remember(lookup(id));
      prefs.seen = toggleIn(prefs.seen, id);
      forget(id);
      save();
      for (const x of app.querySelectorAll(`[data-mark="${id}"]`)) x.setAttribute("aria-pressed", prefs.seen.includes(id));
      app.querySelector('[data-fold="seen"] summary').textContent = `Already seen (${prefs.seen.length.toLocaleString()})`;
    }
  });
  app.addEventListener("input", (e) => { if (e.target.id === "q") { view.q = e.target.value; search(); } });
  app.addEventListener("keydown", (e) => { if (e.target.id === "q" && e.key === "Enter") e.target.blur(); }); // puts the phone's keyboard away
  app.addEventListener("change", (e) => {
    if (e.target.id === "anywhere") { prefs.anywhere = e.target.checked; save(); }
    if (e.target.id === "lb-file" && e.target.files.length) importLetterboxd([...e.target.files]);
  });
  app.addEventListener("toggle", (e) => {
    const id = e.target.dataset.fold;
    if (!id || view.open[id] === e.target.open) return;
    view.open[id] = e.target.open;
    inPlace();
  }, true);
  app.addEventListener("scroll", (e) => { if (e.target.dataset?.shelf) view.wallX[e.target.dataset.shelf] = e.target.scrollLeft; }, true);
  app.addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    if (e.target.id === "lb-form") { const user = form.get("user").trim(); return user && syncLetterboxd(user); }
    if (e.target.id !== "seen-search") return;
    const q = view.seenQ = form.get("q").trim();
    if (!q) { view.seenFound = null; return inPlace(); }
    try {
      const { movies: found } = await api("search", { q });
      if (view.seenQ !== q) return;
      note(found);
      view.seenFound = found;
    } catch { return toast("Search didn't work. Try again."); }
    if (view.screen === "list") inPlace();
  });

  // ---------- swiping the poster: left for another, right to save ----------
  const FAR = 60;
  let drag = null;
  const stamp = (p, dx) => { p.style.setProperty("--no", Math.min(1, Math.max(0, -dx / FAR))); p.style.setProperty("--yes", Math.min(1, Math.max(0, dx / FAR))); };
  function letGo() {
    if (!drag) return;
    drag.p.classList.add("home");
    drag.p.style.transform = "";
    stamp(drag.p, 0);
    drag = null;
  }
  app.addEventListener("pointerdown", (e) => {
    if (drag) return letGo(); // a second finger calls it off
    const p = e.target.closest(".stage .poster");
    if (p && e.button === 0 && !flying && view.source !== "look") drag = { p, x: e.clientX, id: e.pointerId, dx: 0 };
  });
  addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.dx = e.clientX - drag.x;
    drag.p.style.animation = "none";
    drag.p.classList.remove("home");
    drag.p.style.transform = `translateX(${drag.dx}px) rotate(${drag.dx / 18}deg)`;
    stamp(drag.p, drag.dx);
  });
  addEventListener("pointerup", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { dx, p } = drag;
    if (Math.abs(dx) < FAR || !p.isConnected) return letGo();
    drag = null;
    prefs.swiped = true;
    save();
    if (dx < 0) return next();
    // Already saved: a swipe right just moves on.
    if (prefs.watch.includes(view.ranked[view.idx])) fly(1, moveOn); else saveIt();
  });
  addEventListener("pointercancel", (e) => { if (drag && e.pointerId === drag.id) letGo(); });

  document.getElementById("home").onclick = () => go("home");
  document.getElementById("back").onclick = goBack;
  document.getElementById("mylist").onclick = () => go("list");

  // ---------- boot ----------
  prefs = load();
  if (!prefs.services.length) view.screen = "setup";
  render();
  if (prefs.letterboxd?.user && Date.now() - (prefs.letterboxd.synced || 0) > 6 * 3600e3) syncLetterboxd(prefs.letterboxd.user, true);
}
