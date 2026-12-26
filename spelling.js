// Finds what someone meant when they mistype a title or a name. Pure functions, no DOM, no network.
export const plain = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’.]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// How many slips apart two words are: a wrong, missing, extra or swapped letter counts as one.
export function slips(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

// 0 when the name has what was typed, more for each slip, Infinity when it isn't close.
// Both sides must already be plain(). Longer words get more slack.
export function distance(typed, name) {
  if (` ${name}`.includes(` ${typed}`)) return 0;
  const joined = typed.replaceAll(" ", "");
  if (joined.length > 3 && name.replaceAll(" ", "").startsWith(joined)) return 0; // "spiderman", "wall e"
  const words = name.split(" ");
  let total = 0;
  for (const w of typed.split(" ")) {
    const slack = w.length < 4 ? 0 : w.length < 6 ? 1 : w.length < 9 ? 2 : 3;
    let near = Infinity;
    for (const x of words) {
      if (x.startsWith(w)) { near = 0; break; }
      if (Math.abs(x.length - w.length) <= slack) near = Math.min(near, slips(w, x));
      // Still typing: compare with the start of a longer word.
      if (w.length > 4 && x.length > w.length) near = Math.min(near, slips(w, x.slice(0, w.length)) + 0.5);
    }
    if (near > slack) return Infinity;
    total += near || 0.1;
  }
  return total;
}

// The closest of `list` ({ name, ... }, best known first) to what was typed, nearest first.
// Every entry gets `off`, how far off it was. A tie goes to the name with the least left over
// ("forest gump" is Forrest Gump, not a documentary about it), then to the better known.
export function closest(typed, list, max = 6) {
  const q = plain(typed);
  if (q.length < 3) return [];
  return list
    .map((x, i) => ({ x, i, name: plain(x.name) }))
    .map((c) => ({ ...c, off: distance(q, c.name) }))
    .filter((c) => c.off < Infinity)
    .map((c) => ({ ...c, extra: Math.min(3, Math.abs(c.name.split(" ").filter((w) => w !== "the").length - q.split(" ").filter((w) => w !== "the").length)) }))
    .sort((a, b) => a.off + a.extra * 0.4 - (b.off + b.extra * 0.4) || a.i - b.i)
    .slice(0, max)
    .map(({ x, off }) => ({ ...x, off }));
}
