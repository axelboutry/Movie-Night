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
  const parts = typed.split(" ");
  let total = 0;
  for (const w of parts) {
    // A three-letter word may be off when there are others to go by ("bong joon hoo").
    const slack = w.length < 4 ? (w.length === 3 && parts.length > 2 ? 1 : 0) : w.length < 6 ? 1 : w.length < 9 ? 2 : 3;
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

// TMDB's list of well-known people is mostly actors, so these directors are added to it.
export const DIRECTORS = `Alejandro González Iñárritu, Alex Garland, Alexander Payne, Alfonso Cuarón, Alfred Hitchcock, Andrei Tarkovsky,
Ang Lee, Ari Aster, Baz Luhrmann, Billy Wilder, Bong Joon Ho, Brian De Palma, Catherine Hardwicke, Celine Song, Céline Sciamma, Chloé Zhao,
Christopher Nolan, Coralie Fargeat, Damien Chazelle, Danny Boyle, Darren Aronofsky, David Cronenberg, David Fincher, David Lean, David Lynch,
Denis Villeneuve, Edgar Wright, Emerald Fennell, Ethan Coen, Federico Fellini, Francis Ford Coppola, François Truffaut, George Lucas,
George Miller, George Romero, Greta Gerwig, Guillermo del Toro, Guy Ritchie, Harmony Korine, Hayao Miyazaki, Hirokazu Kore-eda, Ingmar Bergman,
James Cameron, James Gunn, James Wan, Jane Campion, Jean-Luc Godard, Jean-Pierre Jeunet, Jim Jarmusch, Joel Coen, John Carpenter, John Ford,
John Hughes, John Woo, Jonathan Demme, Jordan Peele, Judd Apatow, Kathryn Bigelow, Luca Guadagnino, Luc Besson, M. Night Shyamalan,
Martin McDonagh, Martin Scorsese, Michael Bay, Michael Haneke, Michael Mann, Mike Flanagan, Mike Leigh, Milos Forman, Nancy Meyers, Noah Baumbach,
Nora Ephron, Oliver Stone, Park Chan-wook, Paul Thomas Anderson, Paul Verhoeven, Pedro Almodóvar, Peter Jackson, Quentin Tarantino, Rian Johnson,
Richard Linklater, Ridley Scott, Rob Reiner, Robert Altman, Robert Eggers, Robert Rodriguez, Robert Zemeckis, Roman Polanski, Ron Howard,
Ryan Coogler, Sam Mendes, Sam Raimi, Satoshi Kon, Sean Baker, Sergio Leone, Sidney Lumet, Sofia Coppola, Spike Jonze, Spike Lee, Stanley Kubrick,
Steven Soderbergh, Steven Spielberg, Taika Waititi, Terrence Malick, Terry Gilliam, Tim Burton, Todd Haynes, Todd Phillips, Tony Scott,
Werner Herzog, Wes Anderson, Wes Craven, Wong Kar-wai, Yorgos Lanthimos, Zack Snyder`.split(/,\s+/);
