// Makes the browser's Back and Forward (and the phone's swipe back) move between the app's screens.
// It knows nothing about the screens themselves: after every draw the app says where it is, as
//   { key, ... }  a place you can come back to. Same key, same place; the rest is what show() needs.
//   null          still loading. Back from here returns to the screen you came from.
//   replace: true on a place means leaving it forgets it (first-time setup).
export function trackBack({ show, win = window }) {
  const { history } = win;
  const places = []; // one for each history entry, same order
  let at = 0;
  history.scrollRestoration = "manual"; // the browser would restore the scroll before the screen is drawn

  win.addEventListener("popstate", (e) => {
    const n = e.state?.n ?? 0;
    if (n === at) return; // our own rewind, already on screen
    // Nothing to show there: a load that was called off, or a screen from before a reload.
    if (!places[n]) return history.go(at - n);
    if (places[at]) places[at].y = win.scrollY;
    at = n;
    show(places[at].place);
    win.scrollTo({ top: places[at].y });
  });

  function put(place, how) {
    if (how === "pushState") { at++; places.length = at; }
    places[at] = place && { place, y: 0 };
    history[how]({ n: at }, "");
  }
  // Going to a screen that's already behind us steps back to it, so Back never runs in circles.
  function rewind(to, place) {
    const by = to - at;
    at = to;
    places[at].place = place;
    history.go(by);
  }

  // Steps back out of the group of places you are in (a run of picks, say) to what came before it.
  // False when there is nothing before it.
  track.out = () => {
    const group = (n) => places[n]?.place.group;
    let to = at;
    while (to >= 0 && (!places[to] || group(to) === group(at))) to--;
    if (to < 0) return false;
    history.go(to - at);
    return true;
  };
  // For something shown on top of the page: Back only takes that away. It gets a history entry of
  // its own, and `gone` runs when Back is pressed. Returns what to call when it is closed another way.
  track.over = (gone) => {
    history.pushState({ n: at }, "");
    win.addEventListener("popstate", gone, { once: true });
    return () => { win.removeEventListener("popstate", gone); history.back(); };
  };
  return track;

  // y: how far down the page was before this draw.
  function track(place, y = 0) {
    const now = places[at];
    if (!places.length) {
      const old = history.state?.n || 0;
      places[0] = { place, y: 0 };
      // After a reload the app starts over, so go back to its first entry too.
      return old ? history.go(-old) : history.replaceState({ n: 0 }, "");
    }
    if (now && place?.key === now.place.key) { now.place = place; return; }
    if (now) now.y = y;
    if (!place) { if (now) put(null, "pushState"); return; }
    if (at > 0 && place.key === places[0].place.key) return rewind(0, place);
    if (at > 0 && place.key === places[at - 1].place.key) return rewind(at - 1, place);
    put(place, !now || now.place.replace ? "replaceState" : "pushState");
  }
}
