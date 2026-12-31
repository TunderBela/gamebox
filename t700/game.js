'use strict';
/* T-700 – postai Sokoban, generált pályákkal
   # fal   T teherautó (csak csomag mehet bele)   M postaláda (játékos rálép, leadja a leveleket)
   $ csomag   L levél   @ játékos   szóköz: padló */
(function (root) {

  /* ---------- logika ---------- */

  function parseLevel(def) {
    const rows = def.rows, h = rows.length, w = Math.max.apply(null, rows.map(r => r.length));
    const cells = [], boxes = [], letters = [];
    let px = 0, py = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ch = rows[y][x] || ' ';
      let c = ' ';
      if (ch === '#' || ch === 'T' || ch === 'M') c = ch;
      else if (ch === '$') boxes.push({ x, y, in: false });
      else if (ch === 'L') letters.push({ x, y, got: false });
      else if (ch === '@') { px = x; py = y; }
      cells.push(c);
    }
    const floor = new Uint8Array(w * h);
    const st = [[px, py]]; floor[py * w + px] = 1;
    while (st.length) {
      const [x, y] = st.pop();
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
        const i = ny * w + nx, c = cells[i];
        if (c === '#' || c === 'T' || floor[i]) return;
        floor[i] = 1; st.push([nx, ny]);
      });
    }
    const wall = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (cells[y * w + x] !== '#') continue;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && floor[ny * w + nx]) wall[y * w + x] = 1;
      }
    }
    return {
      name: def.name, w, h, cells, floor, wall, ref: def.ref || 0,
      start: { px, py, fx: 0, fy: 1, boxes, letters, carried: 0, delivered: 0, moves: 0, pushes: 0 }
    };
  }

  function clone(s) {
    return {
      px: s.px, py: s.py, fx: s.fx, fy: s.fy,
      boxes: s.boxes.map(b => ({ x: b.x, y: b.y, in: b.in })),
      letters: s.letters.map(l => ({ x: l.x, y: l.y, got: l.got })),
      carried: s.carried, delivered: s.delivered, moves: s.moves, pushes: s.pushes
    };
  }

  function cellAt(lv, x, y) {
    if (x < 0 || y < 0 || x >= lv.w || y >= lv.h) return '#';
    return lv.cells[y * lv.w + x];
  }

  // Egy lépés; null, ha nem lehetséges.
  function applyMove(lv, s, dx, dy) {
    const nx = s.px + dx, ny = s.py + dy;
    const c = cellAt(lv, nx, ny);
    if (c === '#' || c === 'T') return null;
    const bi = s.boxes.findIndex(b => !b.in && b.x === nx && b.y === ny);
    if (bi >= 0) {
      const bx = nx + dx, by = ny + dy, bc = cellAt(lv, bx, by);
      if (bc === '#' || bc === 'M') return null;
      if (s.boxes.some(b => !b.in && b.x === bx && b.y === by)) return null;
      if (s.letters.some(l => !l.got && l.x === bx && l.y === by)) return null;
      const n = clone(s);
      n.boxes[bi].x = bx; n.boxes[bi].y = by;
      if (bc === 'T') n.boxes[bi].in = true;
      n.pushes++;
      return finish(n, nx, ny, dx, dy, c);
    }
    return finish(clone(s), nx, ny, dx, dy, c);
  }

  function finish(n, nx, ny, dx, dy, c) {
    n.px = nx; n.py = ny; n.fx = dx; n.fy = dy; n.moves++;
    const l = n.letters.find(l => !l.got && l.x === nx && l.y === ny);
    if (l) { l.got = true; n.carried++; }
    if (c === 'M' && n.carried > 0) { n.delivered += n.carried; n.carried = 0; }
    return n;
  }

  function isWon(s) {
    return s.carried === 0 && s.boxes.every(b => b.in) && s.letters.every(l => l.got);
  }

  function stateKey(s) {
    const b = s.boxes.filter(b => !b.in).map(b => b.y * 64 + b.x).sort((a, c) => a - c).join(',');
    const l = s.letters.map(l => l.got ? 1 : 0).join('');
    return s.px + ',' + s.py + '|' + b + '|' + l + '|' + (s.carried > 0 ? 1 : 0);
  }

  /* ---------- pályagenerátor ----------
     A pályát visszafelé építjük: a megoldott állapotból (minden csomag a teherautóban)
     „kihúzzuk” a csomagokat (a tolás fordítottja). A fordított lépések sorozata megfordítva
     egy érvényes tolássorozat, tehát a pálya biztosan megoldható. A leveleket utána tesszük
     le (előbb összeszedi mindet, leadja, aztán jön a csomagtolás), és a kész megoldást
     le is játsszuk a valódi szabályokkal; ha bármi nem stimmel, a kísérlet eldobódik. */

  const DIFFS = {
    konnyu:  { label: 'Könnyű',  w: 8,  h: 7, boxes: 1, letters: [1, 2], walls: [0, 2], pulls: [6, 9],   truck: 2, minDist: 3, minRef: 22,  desc: '1 csomag, kis raktár' },
    kozepes: { label: 'Közepes', w: 10, h: 8, boxes: 2, letters: [2, 3], walls: [3, 5], pulls: [12, 18], truck: 2, minDist: 3, minRef: 50,  desc: '2 csomag, oszlopok és levelek az úton' },
    nehez:   { label: 'Nehéz',   w: 12, h: 9, boxes: 3, letters: [3, 5], walls: [5, 8], pulls: [26, 36], truck: 1, minDist: 3, minRef: 110, desc: '3 csomag, szűk járatok, egyetlen rakodónyílás' }
  };

  const FALLBACK = { name: 'Tartalék', ref: 15, rows: [
    '#####TT#####', '#          #', '#  @   L   #', '#      $   #', '#   M      #', '############' ] };

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  function attempt(D, rnd) {
    const W = D.w, H = D.h, N = W * H;
    const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
    const pick = arr => arr[Math.floor(rnd() * arr.length)];
    const id = (x, y) => y * W + x;
    const inb = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
    const g = new Array(N).fill(' ');
    for (let x = 0; x < W; x++) { g[id(x, 0)] = '#'; g[id(x, H - 1)] = '#'; }
    for (let y = 0; y < H; y++) { g[id(0, y)] = '#'; g[id(W - 1, y)] = '#'; }

    // akadályok (1-2 cellás oszlopok)
    const nw = ri(D.walls[0], D.walls[1]);
    for (let k = 0; k < nw; k++) {
      const x = ri(2, W - 3), y = ri(2, H - 3);
      g[id(x, y)] = '#';
      if (rnd() < 0.6) {
        const [dx, dy] = pick(D4), nx = x + dx, ny = y + dy;
        if (nx >= 2 && nx <= W - 3 && ny >= 2 && ny <= H - 3) g[id(nx, ny)] = '#';
      }
    }

    // teherautó a pálya szélén
    const side = ri(0, 3), horiz = side < 2, span = horiz ? W : H;
    const start = ri(2, span - 2 - D.truck), tc = [];
    for (let k = 0; k < D.truck; k++) {
      const p = start + k;
      const x = horiz ? p : (side === 2 ? 0 : W - 1);
      const y = horiz ? (side === 0 ? 0 : H - 1) : p;
      g[id(x, y)] = 'T'; tc.push([x, y]);
    }
    const nearT = (x, y) => tc.some(([tx, ty]) => Math.abs(tx - x) <= 1 && Math.abs(ty - y) <= 1);

    // postaláda: a szélen vagy a pálya belsejében
    let mailbox = null;
    if (rnd() < 0.5) {
      const cand = [];
      for (let x = 2; x <= W - 3; x++) cand.push([x, 0, x, 1], [x, H - 1, x, H - 2]);
      for (let y = 2; y <= H - 3; y++) cand.push([0, y, 1, y], [W - 1, y, W - 2, y]);
      const ok = cand.filter(([x, y, ix, iy]) => g[id(x, y)] === '#' && !nearT(x, y) && g[id(ix, iy)] === ' ');
      if (ok.length) mailbox = pick(ok);
    }
    if (!mailbox) {
      const cand = [];
      for (let y = 1; y <= H - 2; y++) for (let x = 1; x <= W - 2; x++)
        if (g[id(x, y)] === ' ' && !nearT(x, y)) cand.push([x, y]);
      if (!cand.length) return null;
      mailbox = pick(cand);
    }
    const M = id(mailbox[0], mailbox[1]);
    g[M] = 'M';

    // összefüggő járható terület?
    const walk = i => g[i] === ' ' || g[i] === 'M';
    const walkable = [];
    for (let i = 0; i < N; i++) if (walk(i)) walkable.push(i);
    if (walkable.length < 14) return null;
    {
      const seenF = new Uint8Array(N), q = [walkable[0]]; seenF[walkable[0]] = 1; let cnt = 1;
      while (q.length) {
        const c = q.pop(), cx = c % W, cy = (c / W) | 0;
        for (const [dx, dy] of D4) {
          const nx = cx + dx, ny = cy + dy;
          if (!inb(nx, ny)) continue;
          const n = id(nx, ny);
          if (!seenF[n] && walk(n)) { seenF[n] = 1; cnt++; q.push(n); }
        }
      }
      if (cnt !== walkable.length) return null;
    }

    // --- fordított generálás ---
    const boxes = [];
    let loaded = D.boxes;
    const occ = i => boxes.indexOf(i) >= 0;
    const reachFrom = s0 => {
      const R = new Uint8Array(N);
      if (!walk(s0) || occ(s0)) return R;
      R[s0] = 1; const q = [s0];
      while (q.length) {
        const c = q.pop(), cx = c % W, cy = (c / W) | 0;
        for (const [dx, dy] of D4) {
          const nx = cx + dx, ny = cy + dy;
          if (!inb(nx, ny)) continue;
          const n = id(nx, ny);
          if (!R[n] && walk(n) && !occ(n)) { R[n] = 1; q.push(n); }
        }
      }
      return R;
    };
    const floors = walkable.filter(i => g[i] === ' ');
    let player = pick(floors);
    const plan = [];
    const target = ri(D.pulls[0], D.pulls[1]);
    let pulls = 0, lastBox = -1;
    const seen = new Set(['|' + loaded]);
    const keyOf = o => {
      const arr = boxes.slice();
      if (o.kind === 'u') arr.push(o.a); else arr[o.bi] = o.a;
      return arr.sort((x, y) => x - y).join(',') + '|' + (loaded - (o.kind === 'u' ? 1 : 0));
    };

    for (let iter = 0; iter < 500 && (pulls < target || loaded > 0); iter++) {
      const R = reachFrom(player), opts = [];
      if (loaded > 0) {
        for (const [tx, ty] of tc) for (const [dx, dy] of D4) {
          const ax = tx - dx, ay = ty - dy, bx = ax - dx, by = ay - dy;
          if (!inb(ax, ay) || !inb(bx, by)) continue;
          const a = id(ax, ay), b = id(bx, by);
          if (g[a] === ' ' && R[a] && walk(b) && !occ(b)) opts.push({ kind: 'u', bi: -1, a, b, d: [dx, dy] });
        }
      }
      boxes.forEach((q, bi) => {
        const qx = q % W, qy = (q / W) | 0;
        for (const [dx, dy] of D4) {
          const ax = qx - dx, ay = qy - dy, bx = ax - dx, by = ay - dy;
          if (!inb(ax, ay) || !inb(bx, by)) continue;
          const a = id(ax, ay), b = id(bx, by);
          if (g[a] === ' ' && R[a] && walk(b) && !occ(b)) opts.push({ kind: 'p', bi, a, b, d: [dx, dy] });
        }
      });
      const cand = opts.filter(o => !seen.has(keyOf(o)));
      if (!cand.length) break;
      const us = cand.filter(o => o.kind === 'u'), ps = cand.filter(o => o.kind === 'p');
      let o;
      if (us.length && (!ps.length || pulls >= target || rnd() < 0.3)) o = pick(us);
      else {
        const other = ps.filter(p => p.bi !== lastBox);
        o = pick(other.length && rnd() < 0.7 ? other : ps);
      }
      seen.add(keyOf(o));
      if (o.kind === 'u') { boxes.push(o.a); loaded--; lastBox = boxes.length - 1; }
      else { boxes[o.bi] = o.a; pulls++; lastBox = o.bi; }
      player = o.b;
      plan.push({ a: o.a, d: o.d });
    }
    if (loaded > 0 || boxes.length !== D.boxes) return null;
    for (const q of boxes) {
      const qx = q % W, qy = (q / W) | 0;
      if (Math.min(...tc.map(([tx, ty]) => Math.abs(tx - qx) + Math.abs(ty - qy))) < D.minDist) return null;
    }

    // játékos kezdőhelye: bárhol, ahová a fordított végállapotból el lehet jutni
    const R0 = reachFrom(player);
    const startCands = floors.filter(i => R0[i]);
    if (!startCands.length) return null;
    const P0 = pick(startCands);

    // levelek: részben a csomagok útvonalán (előbb össze kell szedni őket)
    const nl = ri(D.letters[0], D.letters[1]);
    const pathSet = new Set();
    plan.forEach(({ a, d }) => {
      pathSet.add(a);
      const n = id(a % W + d[0], ((a / W) | 0) + d[1]);
      pathSet.add(n);
    });
    let letters = null;
    for (let tries = 0; tries < 12 && !letters; tries++) {
      const used = new Set([...boxes, P0, M]);
      const pc = [...pathSet].filter(i => g[i] === ' ' && !used.has(i));
      const chosen = [];
      const kPath = Math.min(pc.length, Math.round(nl * 0.6));
      while (chosen.length < kPath) { const c = pick(pc); if (chosen.indexOf(c) < 0) chosen.push(c); }
      const rest = floors.filter(i => !used.has(i) && chosen.indexOf(i) < 0);
      while (chosen.length < nl && rest.length) { const k = Math.floor(rnd() * rest.length); chosen.push(rest.splice(k, 1)[0]); }
      if (chosen.length < nl) continue;
      const R2 = reachFrom(P0);
      if (R2[M] && chosen.every(c => R2[c])) letters = chosen;
    }
    if (!letters) return null;

    const rows = [];
    for (let y = 0; y < H; y++) {
      let r = '';
      for (let x = 0; x < W; x++) {
        const i = id(x, y);
        r += boxes.indexOf(i) >= 0 ? '$' : letters.indexOf(i) >= 0 ? 'L' : i === P0 ? '@' : g[i];
      }
      rows.push(r);
    }

    // --- a kész megoldás lejátszása a valódi szabályokkal ---
    const lv = parseLevel({ name: '', rows });
    let s = lv.start;
    const moves = [];
    const step = (dx, dy) => { const n = applyMove(lv, s, dx, dy); if (!n) return false; s = n; moves.push([dx, dy]); return true; };
    const bfs = (tx, ty) => {
      const w = lv.w, from = s.py * w + s.px, to = ty * w + tx;
      if (from === to) return [];
      const prev = new Int16Array(w * lv.h).fill(-2); prev[from] = -1;
      const q = [from];
      const act = s.boxes.filter(b => !b.in).map(b => b.y * w + b.x);
      for (let h = 0; h < q.length; h++) {
        const c = q[h], cx = c % w, cy = (c / w) | 0;
        for (const [dx, dy] of D4) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= lv.h) continue;
          const n = ny * w + nx, ch = lv.cells[n];
          if (prev[n] !== -2 || ch === '#' || ch === 'T' || act.indexOf(n) >= 0) continue;
          prev[n] = c; q.push(n);
        }
      }
      if (prev[to] === -2) return null;
      const path = [];
      for (let c = to; prev[c] !== -1; c = prev[c]) { const p = prev[c]; path.push([(c % w) - (p % w), ((c / w) | 0) - ((p / w) | 0)]); }
      return path.reverse();
    };
    const walkTo = (tx, ty) => {
      const p = bfs(tx, ty);
      if (!p) return false;
      for (const [dx, dy] of p) if (!step(dx, dy)) return false;
      return true;
    };
    for (;;) {
      const rem = s.letters.filter(l => !l.got);
      if (!rem.length) break;
      let best = null;
      for (const l of rem) { const p = bfs(l.x, l.y); if (p && (!best || p.length < best.n)) best = { n: p.length, l }; }
      if (!best || !walkTo(best.l.x, best.l.y)) return null;
    }
    if (!walkTo(mailbox[0], mailbox[1]) || s.carried !== 0) return null;
    for (let k = plan.length - 1; k >= 0; k--) {
      const { a, d } = plan[k], ax = a % W, ay = (a / W) | 0, before = s.pushes;
      if (!walkTo(ax - d[0], ay - d[1]) || !step(d[0], d[1]) || s.pushes !== before + 1) return null;
    }
    if (!isWon(s)) return null;
    if (moves.length < D.minRef) return null;
    return { rows, ref: moves.length, sol: moves };
  }

  function generate(diffKey, seed) {
    const D = DIFFS[diffKey] || DIFFS.konnyu;
    for (let t = 0; t < 600; t++) {
      const rnd = mulberry32((seed * 7919 + t * 104729) >>> 0);
      const r = attempt(D, rnd);
      if (r) return { name: D.label + ' #' + seed, rows: r.rows, ref: r.ref, sol: r.sol, tries: t + 1 };
    }
    return FALLBACK;
  }

  const Logic = { DIFFS, generate, parseLevel, applyMove, isWon, stateKey, clone };
  if (typeof module !== 'undefined' && module.exports) module.exports = Logic;
  if (typeof document === 'undefined') return;

  /* ---------- UI ---------- */

  const $ = id => document.getElementById(id);
  const canvas = $('cv'), ctx = canvas.getContext('2d');
  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

  let diff = 'konnyu', seed = 1, lv, state, history, won, ts = 48, vis, particles = [], bump = 0, bumpDir = [0, 0], trucks = [];
  let progress = { solved: { konnyu: 0, kozepes: 0, nehez: 0 }, best: {}, last: 'konnyu' };
  try {
    const p = JSON.parse(localStorage.getItem('t700-progress2'));
    if (p && p.solved) progress = Object.assign(progress, p);
  } catch (e) {}
  function save() { try { localStorage.setItem('t700-progress2', JSON.stringify(progress)); } catch (e) {} }
  const levelKey = () => diff + '-' + seed;
  const randomSeed = () => 1 + Math.floor(Math.random() * 9999);

  function loadLevel(d, s) {
    if (!DIFFS[d]) d = 'konnyu';
    diff = d; seed = s; progress.last = d; save();
    lv = parseLevel(generate(d, s));
    state = clone(lv.start); history = []; won = false; particles = [];
    vis = {
      px: state.px, py: state.py, fx: state.fx, fy: state.fy,
      b: state.boxes.map(b => ({ x: b.x, y: b.y, a: 1 })),
      l: state.letters.map(l => ({ x: l.x, y: l.y, a: 1 }))
    };
    trucks = findTrucks();
    $('win').classList.add('hidden'); $('menu').classList.add('hidden');
    try { if (location.hash !== '#' + levelKey()) location.hash = levelKey(); } catch (e) {}
    resize(); hud();
  }
  function newLevel(d) { loadLevel(d || diff, randomSeed()); }

  function findTrucks() {
    const seen = new Set(), out = [];
    for (let y = 0; y < lv.h; y++) for (let x = 0; x < lv.w; x++) {
      if (cellAt(lv, x, y) !== 'T' || seen.has(x + ',' + y)) continue;
      const comp = [], q = [[x, y]]; seen.add(x + ',' + y);
      while (q.length) {
        const [cx, cy] = q.pop(); comp.push([cx, cy]);
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
          const k = (cx + dx) + ',' + (cy + dy);
          if (cellAt(lv, cx + dx, cy + dy) === 'T' && !seen.has(k)) { seen.add(k); q.push([cx + dx, cy + dy]); }
        });
      }
      const xs = comp.map(c => c[0]), ys = comp.map(c => c[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      let hx = 0, hy = 1;
      outer: for (const [cx, cy] of comp) for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx >= 0 && ny >= 0 && nx < lv.w && ny < lv.h && lv.floor[ny * lv.w + nx]) { hx = dx; hy = dy; break outer; }
      }
      out.push({ x0, y0, x1, y1, hx, hy, cells: comp });
    }
    return out;
  }

  function hud() {
    const nB = state.boxes.length, nL = state.letters.length;
    $('lvl').textContent = DIFFS[diff].label + ' · #' + seed;
    $('moves').textContent = state.moves;
    $('pushes').textContent = state.pushes;
    $('carry').textContent = state.carried;
    $('letters').textContent = state.delivered + '/' + nL;
    $('boxes').textContent = state.boxes.filter(b => b.in).length + '/' + nB;
    $('ref').textContent = lv.ref || '–';
    $('best').textContent = progress.best[levelKey()] || '–';
    $('undo').disabled = history.length === 0;
  }

  function spark(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, v = 1 + Math.random() * 3;
      particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, life: 1, color });
    }
  }

  function doMove(dx, dy) {
    if (won) return;
    vis.fx = dx; vis.fy = dy;
    const ns = applyMove(lv, state, dx, dy);
    if (!ns) { bump = 1; bumpDir = [dx, dy]; return; }
    ns.letters.forEach((l, i) => { if (l.got && !state.letters[i].got) spark(l.x + .5, l.y + .5, '#f2a900', 10); });
    ns.boxes.forEach((b, i) => { if (b.in && !state.boxes[i].in) spark(b.x + .5, b.y + .5, '#3b9be0', 24); });
    if (ns.delivered > state.delivered) {
      for (let y = 0; y < lv.h; y++) for (let x = 0; x < lv.w; x++) if (cellAt(lv, x, y) === 'M') spark(x + .5, y + .4, '#e8501f', 22);
    }
    history.push(state); state = ns; hud();
    if (isWon(state)) {
      won = true;
      const k = levelKey();
      if (!progress.best[k] || state.moves < progress.best[k]) progress.best[k] = state.moves;
      progress.solved[diff] = (progress.solved[diff] || 0) + 1;
      save();
      setTimeout(showWin, 650);
    }
  }

  function undo() { if (won || !history.length) return; state = history.pop(); hud(); }
  function restart() { loadLevel(diff, seed); }

  function showWin() {
    $('wintext').textContent = 'Lépések: ' + state.moves + ' · Tolások: ' + state.pushes +
      (lv.ref ? ' · Referencia: ' + lv.ref : '') + ' · Rekord: ' + progress.best[levelKey()];
    $('win').classList.remove('hidden');
  }

  function showMenu() {
    const g = $('levelgrid'); g.innerHTML = '';
    Object.keys(DIFFS).forEach(k => {
      const D = DIFFS[k], b = document.createElement('button');
      b.className = 'lv' + (k === diff ? ' cur' : '');
      b.innerHTML = '<b>' + D.label + '</b><span>' + D.desc + '</span><small>Megoldva: ' + (progress.solved[k] || 0) + '</small>';
      b.onclick = () => newLevel(k);
      g.appendChild(b);
    });
    $('code').textContent = '#' + levelKey();
    $('menu').classList.remove('hidden');
  }

  /* ---------- rajzolás (napsütötte raktár) ---------- */

  function resize() {
    const st = $('stage'), dpr = window.devicePixelRatio || 1;
    ts = Math.max(20, Math.min(72, Math.floor(Math.min(st.clientWidth / lv.w, st.clientHeight / lv.h))));
    canvas.style.width = lv.w * ts + 'px'; canvas.style.height = lv.h * ts + 'px';
    canvas.width = lv.w * ts * dpr; canvas.height = lv.h * ts * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function rr(x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
  }

  const PLANK = ['#f0e0b4', '#ead8a8', '#f3e5be'];
  function drawFloor(x, y) {
    const X = x * ts, Y = y * ts;
    ctx.fillStyle = PLANK[(x * 5 + y * 3) % 3];
    ctx.fillRect(X, Y, ts, ts);
    ctx.strokeStyle = 'rgba(150,115,60,.28)'; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(X, Y + ts - .5); ctx.lineTo(X + ts, Y + ts - .5);
    ctx.moveTo(X, Y + ts / 2); ctx.lineTo(X + ts, Y + ts / 2);
    const vx = X + ((y % 2) ? ts * .3 : ts * .7);
    ctx.moveTo(vx, Y); ctx.lineTo(vx, Y + ts / 2);
    ctx.moveTo(X + ts - vx + X, Y + ts / 2); ctx.lineTo(X + ts - vx + X, Y + ts);
    ctx.stroke();
  }

  function drawWall(x, y) {
    const X = x * ts, Y = y * ts;
    ctx.fillStyle = '#cf9468'; ctx.fillRect(X, Y, ts, ts);
    ctx.fillStyle = '#e0ad84'; ctx.fillRect(X, Y, ts, ts * .1);
    ctx.fillStyle = 'rgba(120,60,20,.18)'; ctx.fillRect(X, Y + ts * .9, ts, ts * .1);
    ctx.strokeStyle = '#a8704a'; ctx.lineWidth = 1.5;
    const t3 = ts / 3, off = (x + y) % 2 ? ts * .5 : ts * .25;
    ctx.beginPath();
    ctx.moveTo(X, Y + t3); ctx.lineTo(X + ts, Y + t3);
    ctx.moveTo(X, Y + 2 * t3); ctx.lineTo(X + ts, Y + 2 * t3);
    ctx.moveTo(X + off, Y); ctx.lineTo(X + off, Y + t3);
    ctx.moveTo(X + ts - off, Y + t3); ctx.lineTo(X + ts - off, Y + 2 * t3);
    ctx.moveTo(X + off, Y + 2 * t3); ctx.lineTo(X + off, Y + ts);
    ctx.stroke();
    ctx.strokeStyle = '#8f5a38'; ctx.strokeRect(X + .5, Y + .5, ts - 1, ts - 1);
  }

  function drawTruck(t, time) {
    const cx = (t.x0 + t.x1 + 1) / 2 * ts, cy = (t.y0 + t.y1 + 1) / 2 * ts;
    const th = Math.atan2(-t.hx, t.hy);
    const L = (t.hx === 0 ? (t.x1 - t.x0 + 1) : (t.y1 - t.y0 + 1)) * ts;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(th);
    const cab = L >= 2 * ts ? ts * .85 : 0, p = ts * .08;
    ctx.fillStyle = '#2c2a27';
    const wy = -ts / 2 - 1;
    [-L / 2 + ts * .35, L / 2 - ts * .35].forEach(wx => { rr(wx - ts * .14, wy, ts * .28, ts * .22, 3); ctx.fill(); });
    ctx.fillStyle = '#fbfbf7'; rr(-L / 2 + p, -ts / 2 + p, L - 2 * p - cab, ts - 2 * p, 5); ctx.fill();
    ctx.strokeStyle = '#8c8676'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#d83b3b'; ctx.fillRect(-L / 2 + p + 3, -ts * .18, L - 2 * p - cab - 6, ts * .1);
    const hw = Math.min(L - cab - ts * .5, ts * 1.4);
    const hx0 = -L / 2 + (L - cab) / 2 - hw / 2;
    ctx.fillStyle = '#3a332b'; rr(hx0, ts * .12, hw, ts * .3, 3); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.rect(hx0, ts * .12, hw, ts * .3); ctx.clip();
    ctx.fillStyle = '#ffc400';
    const off = (time / 40) % (ts * .4);
    for (let k = -2; k < hw / (ts * .2) + 3; k++) {
      ctx.beginPath(); const sx = hx0 + k * ts * .4 + off;
      ctx.moveTo(sx, ts * .42); ctx.lineTo(sx + ts * .12, ts * .42); ctx.lineTo(sx + ts * .22, ts * .34); ctx.lineTo(sx + ts * .1, ts * .34); ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = '#e0a800'; ctx.lineWidth = 2; rr(hx0, ts * .12, hw, ts * .3, 3); ctx.stroke();
    if (cab) {
      ctx.fillStyle = '#f2b705'; rr(L / 2 - p - cab, -ts / 2 + p + 2, cab, ts - 2 * p - 4, 6); ctx.fill();
      ctx.strokeStyle = '#a97f00'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#8fd0ff'; rr(L / 2 - p - cab * .5, -ts * .34, cab * .42, ts * .68 * .55, 3); ctx.fill();
    }
    ctx.restore();
  }

  function drawMailbox(x, y, active, time) {
    const X = x * ts, Y = y * ts;
    drawFloor(x, y);
    if (active) {
      const g = ctx.createRadialGradient(X + ts / 2, Y + ts / 2, 2, X + ts / 2, Y + ts / 2, ts * .9);
      g.addColorStop(0, 'rgba(255,140,40,' + (.45 + .2 * Math.sin(time / 180)) + ')'); g.addColorStop(1, 'rgba(255,140,40,0)');
      ctx.fillStyle = g; ctx.fillRect(X - ts / 2, Y - ts / 2, ts * 2, ts * 2);
    }
    ctx.fillStyle = 'rgba(80,50,10,.2)'; ctx.fillRect(X + ts * .22, Y + ts * .88, ts * .6, ts * .06);
    ctx.fillStyle = '#d9402a'; rr(X + ts * .18, Y + ts * .1, ts * .64, ts * .8, ts * .22); ctx.fill();
    ctx.strokeStyle = '#8c2414'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#2a1a14'; rr(X + ts * .28, Y + ts * .3, ts * .44, ts * .08, 2); ctx.fill();
    ctx.fillStyle = '#ffd84a'; ctx.fillRect(X + ts * .3, Y + ts * .5, ts * .4, ts * .06);
    ctx.fillStyle = '#8c2414'; ctx.fillRect(X + ts * .26, Y + ts * .84, ts * .48, ts * .08);
  }

  function drawBox(x, y, a) {
    ctx.globalAlpha = a;
    const X = x * ts + ts * .09, Y = y * ts + ts * .09, S = ts * .82;
    ctx.fillStyle = 'rgba(80,50,10,.22)'; rr(X + 3, Y + 4, S, S, 4); ctx.fill();
    ctx.fillStyle = '#c4904f'; rr(X, Y, S, S, 4); ctx.fill();
    ctx.strokeStyle = '#7a5226'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#e3bd82'; ctx.fillRect(X + S * .42, Y + 2, S * .16, S - 4);
    ctx.fillStyle = '#fffaf0'; ctx.fillRect(X + S * .1, Y + S * .62, S * .26, S * .22);
    ctx.fillStyle = '#7a5226'; ctx.fillRect(X + S * .13, Y + S * .68, S * .2, 2); ctx.fillRect(X + S * .13, Y + S * .76, S * .14, 2);
    ctx.globalAlpha = 1;
  }

  function drawLetter(x, y, a, time, i) {
    ctx.globalAlpha = a;
    const bob = Math.sin(time / 300 + i) * ts * .03;
    const X = x * ts + ts * .16, Y = y * ts + ts * .26 + bob, W = ts * .68, H = ts * .48;
    ctx.fillStyle = 'rgba(80,50,10,.25)'; ctx.fillRect(X + 2, Y + H + 1, W - 2, 3);
    ctx.fillStyle = '#fffdf7'; rr(X, Y, W, H, 3); ctx.fill();
    ctx.strokeStyle = '#6b5f45'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.save(); rr(X, Y, W, H, 3); ctx.clip();
    ctx.fillStyle = '#3b7dd8'; ctx.fillRect(X, Y + H - ts * .06, W, ts * .06);
    ctx.fillStyle = '#d83b3b'; ctx.fillRect(X, Y, ts * .06, H);
    ctx.restore();
    ctx.beginPath(); ctx.moveTo(X + 1, Y + 1); ctx.lineTo(X + W / 2, Y + H * .6); ctx.lineTo(X + W - 1, Y + 1); ctx.stroke();
    ctx.fillStyle = '#d83b3b'; ctx.fillRect(X + W - ts * .16, Y + H - ts * .18, ts * .1, ts * .1);
    ctx.globalAlpha = 1;
  }

  function drawRobot(px, py, fx, fy, carried, time) {
    const X = px * ts, Y = py * ts, c = ts;
    ctx.save(); ctx.translate(X, Y);
    ctx.fillStyle = 'rgba(80,50,10,.22)'; ctx.beginPath(); ctx.ellipse(c * .5, c * .88, c * .36, c * .09, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#1f2329';
    const horiz = fx !== 0;
    if (horiz) { rr(c * .14, c * .1, c * .72, c * .16, 3); ctx.fill(); rr(c * .14, c * .74, c * .72, c * .16, 3); ctx.fill(); }
    else { rr(c * .1, c * .14, c * .16, c * .72, 3); ctx.fill(); rr(c * .74, c * .14, c * .16, c * .72, 3); ctx.fill(); }
    ctx.fillStyle = '#8f9bab'; rr(c * .2, c * .2, c * .6, c * .6, c * .12); ctx.fill();
    ctx.strokeStyle = '#47505e'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#bcc6d3'; rr(c * .26, c * .24, c * .48, c * .1, 3); ctx.fill();
    const ex = fx * c * .07, ey = fy * c * .07;
    ctx.fillStyle = '#0c0e12'; rr(c * .27 + ex, c * .38 + ey, c * .46, c * .26, c * .08); ctx.fill();
    const glow = .75 + .25 * Math.sin(time / 160);
    ctx.shadowColor = '#ff2a2a'; ctx.shadowBlur = c * .3 * glow;
    ctx.fillStyle = 'rgb(255,' + Math.floor(40 + 30 * glow) + ',40)';
    ctx.beginPath(); ctx.arc(c * .5 + ex * 1.6 - (horiz ? 0 : c * .08), c * .51 + ey * 1.6, c * .06, 0, 6.283); ctx.fill();
    ctx.beginPath(); ctx.arc(c * .5 + ex * 1.6 + (horiz ? 0 : c * .08), c * .51 + ey * 1.6, c * .06, 0, 6.283); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#47505e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(c * .5, c * .2); ctx.lineTo(c * .5, c * .08); ctx.stroke();
    ctx.fillStyle = '#ff2a2a'; ctx.beginPath(); ctx.arc(c * .5, c * .07, c * .035, 0, 6.283); ctx.fill();
    if (carried > 0) {
      ctx.fillStyle = '#ffd84a'; ctx.strokeStyle = '#a97f00'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(c * .82, c * .2, c * .17, 0, 6.283); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#2a2000'; ctx.font = 'bold ' + Math.floor(c * .24) + 'px system-ui,sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('✉' + carried, c * .82, c * .21);
    }
    ctx.restore();
  }

  // napsugarak az ablakokból
  function drawSun(time) {
    const W = lv.w * ts, H = lv.h * ts, drift = Math.sin(time / 4000) * ts * .6;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 3; k++) {
      const x0 = W * (.1 + k * .32) + drift, bw = ts * (1.2 + k * .3), sk = H * .6;
      const g = ctx.createLinearGradient(x0, 0, x0 + sk, H);
      g.addColorStop(0, 'rgba(255,236,160,.22)'); g.addColorStop(1, 'rgba(255,236,160,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(x0, 0); ctx.lineTo(x0 + bw, 0); ctx.lineTo(x0 + bw + sk, H); ctx.lineTo(x0 + sk, H); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  let last = performance.now();
  function frame(time) {
    const dt = Math.min(.05, (time - last) / 1000); last = time;
    const k = 1 - Math.exp(-dt * 22);
    vis.px += (state.px - vis.px) * k; vis.py += (state.py - vis.py) * k;
    state.boxes.forEach((b, i) => {
      const v = vis.b[i]; v.x += (b.x - v.x) * k; v.y += (b.y - v.y) * k;
      v.a += ((b.in ? 0 : 1) - v.a) * k;
    });
    state.letters.forEach((l, i) => { const v = vis.l[i]; v.a += ((l.got ? 0 : 1) - v.a) * k; });
    bump = Math.max(0, bump - dt * 8);
    particles.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 6 * dt; p.life -= dt * 1.8; });
    particles = particles.filter(p => p.life > 0);

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < lv.h; y++) for (let x = 0; x < lv.w; x++) {
      const i = y * lv.w + x, c = lv.cells[i];
      if (c === '#') { if (lv.wall[i]) drawWall(x, y); }
      else if (c === 'M') drawMailbox(x, y, state.carried > 0, time);
      else if (c === ' ' && lv.floor[i]) drawFloor(x, y);
    }
    trucks.forEach(t => {
      t.cells.forEach(([x, y]) => { ctx.fillStyle = '#c9c1ad'; ctx.fillRect(x * ts, y * ts, ts, ts); });
      drawTruck(t, time);
    });
    state.letters.forEach((l, i) => { const v = vis.l[i]; if (v.a > .02) drawLetter(v.x, v.y - (1 - v.a) * .4, v.a, time, i); });
    state.boxes.forEach((b, i) => { const v = vis.b[i]; if (v.a > .02) drawBox(v.x, v.y, v.a); });
    const bx = bump * bumpDir[0] * .08, by = bump * bumpDir[1] * .08;
    drawRobot(vis.px + bx, vis.py + by, vis.fx, vis.fy, state.carried, time);
    drawSun(time);
    particles.forEach(p => {
      ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color;
      ctx.fillRect(p.x * ts - 2, p.y * ts - 2, 4, 4);
    });
    ctx.globalAlpha = 1;
    requestAnimationFrame(frame);
  }

  /* ---------- bemenet ---------- */

  const KEYS = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right'
  };
  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!$('menu').classList.contains('hidden')) { if (e.key === 'Escape') $('menu').classList.add('hidden'); return; }
    if (KEYS[e.key]) { e.preventDefault(); const d = DIRS[KEYS[e.key]]; doMove(d[0], d[1]); }
    else if (e.key === 'z' || e.key === 'Z' || e.key === 'Backspace' || e.key === 'u') { e.preventDefault(); undo(); }
    else if (e.key === 'r' || e.key === 'R') restart();
    else if (e.key === 'n' || e.key === 'N' || (e.key === 'Enter' && won)) newLevel();
    else if (e.key === 'Escape') showMenu();
  });
  document.querySelectorAll('[data-dir]').forEach(b => {
    b.addEventListener('pointerdown', e => { e.preventDefault(); const d = DIRS[b.dataset.dir]; doMove(d[0], d[1]); });
  });
  let t0 = null;
  canvas.addEventListener('touchstart', e => { t0 = e.touches[0]; }, { passive: true });
  canvas.addEventListener('touchend', e => {
    if (!t0) return; const t1 = e.changedTouches[0];
    const dx = t1.clientX - t0.clientX, dy = t1.clientY - t0.clientY; t0 = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) doMove(dx > 0 ? 1 : -1, 0); else doMove(0, dy > 0 ? 1 : -1);
  });
  canvas.addEventListener('touchmove', e => e.preventDefault(), { passive: false });

  $('undo').onclick = undo; $('restart').onclick = restart; $('menubtn').onclick = showMenu;
  $('newbtn').onclick = () => newLevel(); $('next').onclick = () => newLevel(); $('again').onclick = restart;
  $('winmenu').onclick = showMenu; $('closemenu').onclick = () => $('menu').classList.add('hidden');
  window.addEventListener('resize', resize);

  function fromHash() {
    const m = /^#?(konnyu|kozepes|nehez)-(\d{1,5})$/.exec(location.hash || '');
    return m ? [m[1], parseInt(m[2], 10)] : null;
  }
  window.addEventListener('hashchange', () => {
    const h = fromHash();
    if (h && (h[0] !== diff || h[1] !== seed)) loadLevel(h[0], h[1]);
  });

  const h0 = fromHash();
  if (h0) loadLevel(h0[0], h0[1]); else loadLevel(progress.last || 'konnyu', randomSeed());
  requestAnimationFrame(frame);
})(this);
