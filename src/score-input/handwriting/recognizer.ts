// @ts-nocheck -- numeric stroke geometry, ported from a prototype; `read-handwriting.ts` is its typed front.
/**
 * Reads pen strokes as notes, rests, signs and chord symbols. Everything is measured in staff spaces: y = 0 is
 * the top line of the staff, y = 4 the bottom line. Note values are counted in 64ths (16 = a quarter).
 * Small networks name single signs; beams, stems, heads and the order in the bar are found by geometry.
 */
const CLASSES = ['Garbage','Whole-Note','Half-Note','Quarter-Note','Eighth-Note','Sixteenth-Note','Thirty-Two-Note','Quarter-Rest','Eighth-Rest','Sixteenth-Rest','Whole-Half-Rest','Sharp','Flat','Natural','Dot','Barline','Other'];
const W = 40, H = 56, PX = 8, STEP = 0.05;
const NOTE_VALUE = { 1: 64, 2: 32, 3: 16, 4: 8, 5: 4, 6: 2 }; // in 64ths
const REST_VALUE = { 7: 16, 8: 8, 9: 4 };
const isNote = (c) => c >= 1 && c <= 6;

/** A pencil reports many close, slightly shaky points. Average them along the path and keep one every 0.12 spaces. */
export function calm(s, reach = 0.1, step = 0.12) {
  if (s.length < 3) return s;
  const L = [0]; for (let i = 1; i < s.length; i++) L.push(L[i - 1] + Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]));
  const mean = (i) => { const r = Math.min(reach, L[i], L[L.length - 1] - L[i]); let x = 0, y = 0, n = 0; for (let k = i; k >= 0 && L[i] - L[k] <= r; k--) { x += s[k][0]; y += s[k][1]; n++; } for (let k = i + 1; k < s.length && L[k] - L[i] <= r; k++) { x += s[k][0]; y += s[k][1]; n++; } return [x / n, y / n]; };
  const M = s.map((_, i) => mean(i)), o = [M[0]];
  for (const p of M) { const q = o[o.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= step) o.push(p); }
  const z = M[M.length - 1], q = o[o.length - 1]; if (z[0] !== q[0] || z[1] !== q[1]) o.push(z);
  return o;
}
export function resample(s) {
  const r = [];
  for (let i = 1; i < s.length; i++) {
    const dx = s[i][0] - s[i - 1][0], dy = s[i][1] - s[i - 1][1], d = Math.hypot(dx, dy);
    if (d < 1e-9) continue;
    const n = Math.max(1, Math.ceil(d / STEP));
    for (let k = 0; k < n; k++) r.push([s[i - 1][0] + dx * k / n, s[i - 1][1] + dy * k / n, dx / d, dy / d]);
  }
  return r.length ? r : [[s[0][0], s[0][1], 0, 0]];
}
const arc = (P) => { let l = 0; for (let i = 1; i < P.length; i++) l += Math.min(0.1, Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return l; };
export function box(P) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const p of P) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}
function rasterize(P) {
  const b = box(P), k = Math.min(4.6 / Math.max(b.w, 0.01), 6.6 / Math.max(b.h, 0.01), 1) * PX;
  const o = new Float32Array(3 * H * W), n = H * W;
  for (const [x, y, ux, uy] of P) {
    const px = (x - b.cx) * k + W / 2 - 0.5, py = (y - b.cy) * k + H / 2 - 0.5, fx = Math.floor(px), fy = Math.floor(py), ax = px - fx, ay = py - fy;
    for (let dx = 0; dx < 2; dx++) for (let dy = 0; dy < 2; dy++) {
      const j = Math.min(H - 1, Math.max(0, fy + dy)) * W + Math.min(W - 1, Math.max(0, fx + dx)), w = (dx ? ax : 1 - ax) * (dy ? ay : 1 - ay);
      o[j] += w; o[n + j] += w * ux * ux; o[2 * n + j] += w * ux * uy;
    }
  }
  for (let j = 0; j < n; j++) { const ink = o[j], s = Math.min(1, ink), f = s / Math.max(ink, 1e-6); o[j] = s; o[n + j] *= f; o[2 * n + j] *= f; }
  const c = (v) => Math.min(8, v) / 4;
  return { img: o, size: [c(b.w), c(b.h), c(k / PX)] };
}
function loadModel(json) {
  const un = (t) => {
    const bin = atob(t.w), rows = t.shape[0], per = bin.length / rows, w = new Float32Array(bin.length);
    for (let i = 0; i < bin.length; i++) w[i] = ((bin.charCodeAt(i) << 24) >> 24) * t.k[Math.floor(i / per)];
    return { ...t, w, per };
  };
  const conv = json.conv.map(un), fc = json.fc.map(un);
  return (P) => { // -> log probabilities
    const { img, size } = rasterize(P);
    let x = img, h = H, w = W, c = 3;
    for (const L of conv) {
      const [oc, , K] = L.shape, nh = Math.floor((h + 2 * L.pad - K) / 2) + 1, nw = Math.floor((w + 2 * L.pad - K) / 2) + 1, y = new Float32Array(oc * nh * nw);
      for (let o = 0; o < oc; o++) {
        const base = o * nh * nw;
        y.fill(L.b[o], base, base + nh * nw);
        for (let i = 0; i < c; i++) for (let ky = 0; ky < K; ky++) for (let kx = 0; kx < K; kx++) {
          const v = L.w[((o * c + i) * K + ky) * K + kx];
          for (let r = 0; r < nh; r++) {
            const sy = r * 2 + ky - L.pad; if (sy < 0 || sy >= h) continue;
            for (let q = 0; q < nw; q++) { const sx = q * 2 + kx - L.pad; if (sx >= 0 && sx < w) y[base + r * nw + q] += v * x[(i * h + sy) * w + sx]; }
          }
        }
      }
      for (let i = 0; i < y.length; i++) if (y[i] < 0) y[i] = 0;
      x = y; h = nh; w = nw; c = oc;
    }
    let v = Float32Array.from([...x, ...size]);
    fc.forEach((L, n) => {
      const y = new Float32Array(L.shape[0]);
      for (let o = 0; o < y.length; o++) { let a = L.b[o]; for (let i = 0; i < L.per; i++) a += L.w[o * L.per + i] * v[i]; y[o] = n === 0 ? Math.max(0, a) : a; }
      v = y;
    });
    const m = Math.max(...v), z = Math.log(v.reduce((a, b) => a + Math.exp(b - m), 0)) + m;
    return Array.from(v, (a) => a - z);
  };
}

/** Longest stretch of a stroke that runs (up or down) nearly vertically. */
export function verticalRun(P, min = 1.15) {
  // direction over about 0.6 spaces, so that a shaky or slightly bent stem stays one piece
  const V = P.map((_, i) => { const p = P[Math.max(0, i - 6)], q = P[Math.min(P.length - 1, i + 6)], d = Math.hypot(q[0] - p[0], q[1] - p[1]); return d > 0.12 ? (q[1] - p[1]) / d : 0; });
  let best = null, i = 0;
  while (i < P.length) {
    if (Math.abs(V[i]) < 0.76) { i++; continue; }
    let j = i, miss = 0, end = i; const sign = Math.sign(V[i]);
    while (j < P.length && miss < 5) { if (V[j] * sign > 0.76) { end = j; miss = 0; } else miss++; j++; }
    const len = Math.abs(P[end][1] - P[i][1]);
    if (len >= min && (!best || len > best.len)) best = { i, end, len, y0: Math.min(P[i][1], P[end][1]), y1: Math.max(P[i][1], P[end][1]), a: P[i], b: P[end] };
    i = end + 1;
  }
  if (best) { const { a, b } = best; best.xAt = (y) => a[0] + (b[0] - a[0]) * Math.min(1.1, Math.max(-0.1, (y - a[1]) / ((b[1] - a[1]) || 1))); best.x = (a[0] + b[0]) / 2; }
  return best;
}
/** Where is the notehead of a note group? Returns its centre and the stem direction. */
function findHead(strokes, cls, beamEnd) {
  const P = strokes.flatMap((s) => s.P), led = strokes.find((s) => s.onLedger);
  if (led) { const t = strokes.find((s) => s.v); return { x: led.b.cx, y: Math.round(led.b.cy), stemUp: t ? t.v.y0 + t.v.y1 < 2 * led.b.cy : undefined, stem: t?.v }; }
  if (cls === 1) { const b = box(P); return { x: b.cx, y: b.cy }; }
  let stem = null;
  for (const s of strokes) { const v = verticalRun(s.P, 1.1); if (v && (!stem || v.len > stem.len)) { stem = v; stem.line = s.P.slice(v.i, v.end + 1).filter((_, k) => k % 2 === 0); } }
  if (!stem) { const b = box(P); return { x: b.cx, y: b.cy, weak: true }; }
  // everything that is not the stem, cut where the pen left or joined it
  // measured against the drawn stem, which may lean or bend, not against a straight line
  const onStem = (p) => stem.line.some((q) => Math.abs(q[0] - p[0]) < 0.14 && Math.abs(q[1] - p[1]) < 0.14);
  const pieces = [];
  for (const { P: Q } of strokes) {
    let cur = [];
    const flush = () => { if (arc(cur) > 0.25) pieces.push(cur); cur = []; };
    for (const p of Q) { if (!onStem(p)) cur.push(p); else if (cur.length && Math.abs(p[3]) > 0.8) flush(); }
    flush();
  }
  let best = null;
  for (const Q of pieces) for (const top of [true, false]) {
    if (beamEnd && top !== (beamEnd === 'bottom')) continue;
    const b = box(Q), e = top ? stem.y0 : stem.y1, len = arc(Q), diag = Math.hypot(b.w, b.h);
    const left = Q.filter((p) => p[0] < stem.xAt(p[1])).length / Q.length;
    const score = Math.min(len / Math.max(diag, 0.4), 3) + Math.min(len, 4) * 0.15 - 1.5 * Math.max(0, b.h - 1.5) - 1.6 * Math.max(0, Math.abs(b.cy - e) - 0.5) - Math.max(0, b.w - 2.4) + (top ? (1 - left) * 0.4 : left * 1.6);
    if (!best || score > best.score) best = { score, b, top, Q };
  }
  if (!best) { const top = beamEnd === 'bottom'; return { x: stem.x, y: top ? stem.y0 : stem.y1, stemUp: !top, stem, weak: true }; }
  let all = best.Q;
  for (const Q of pieces) if (Q !== best.Q) { const b = box(Q); if (Math.hypot(b.cx - best.b.cx, b.cy - best.b.cy) < 0.55 && b.h < 1.5) all = all.concat(Q); }
  const b = box(all);
  return { x: b.cx, y: b.cy, stemUp: !best.top, stem };
}

/** A stroke that draws stem and beam in one go is cut at its corners. */
const meets = (v, b) => v.xAt(Math.abs(b.s.b.cy - v.y0) < Math.abs(b.s.b.cy - v.y1) ? v.y0 : v.y1);
function cutCorners(P) {
  const kind = (p) => Math.abs(p[3]) > 0.8 ? 'v' : Math.abs(p[2]) > 0.8 ? 'h' : 'x', runs = [];
  for (let i = 0; i < P.length; i++) { const k = kind(P[i]), l = runs[runs.length - 1]; if (l && (l.k === k)) l.e = i; else runs.push({ k, s: i, e: i }); }
  const big = runs.filter((r) => r.k !== 'x' && Math.hypot(P[r.e][0] - P[r.s][0], P[r.e][1] - P[r.s][1]) > (r.k === 'v' ? 1.5 : 1.1));
  for (let i = 1; i < big.length - 1; i++) if (big[i].k === 'h' && big[i - 1].k === 'v' && big[i + 1].k === 'v') return [P.slice(0, big[i].s), P.slice(big[i].s, big[i].e + 1), P.slice(big[i].e + 1)];
  return [P];
}

// what may stand above a bar as a chord symbol; every sign is one character here: T = triangle, H = half-diminished
const TEXT = ['', ...'ABCDEFGmMajb#sudigo+-/', 'T', 'H', ...'0123456789()'];
export const CHORD = /^([A-G])([b#]?)(maj|Maj|ma|mi|min|dim|aug|sus|add|m|M|-|T|H|o|\+)?(6|7|9|11|13|69)?(?:\(?([b#](?:5|9|11|13)|5)\)?)?(sus[24]?|add[29]|dim|aug)?(?:\/([A-G][b#]?))?$/;
const isChord = (t) => CHORD.test(t) && t.includes('(') === t.includes(')'); // a bracket comes in pairs
export function chordName(t) { return t.replace('T', '\u25B3').replace('H', '\u00F8').replace(/o/, (c, i) => (i <= 2 && !/dom/.test(t) ? '\u00B0' : c)).replace(/(^[A-G]|\/[A-G])b/g, '$1\u266D').replace(/#/g, '\u266F').replace(/b(?=\d)/g, '\u266D'); }
/** depth of the notch in the right-hand outline, as a share of the width: a B has one, a D has none */
function notch(strokes) {
  const P = strokes.flatMap((s) => resample(s.whole)), b = box(P), n = 14, R = Array(n).fill(-Infinity);
  for (const p of P) { const i = Math.min(n - 1, Math.floor((p[1] - b.y0) / (b.h || 1) * n)); R[i] = Math.max(R[i], p[0]); }
  let d = 0; for (let i = 3; i < n - 3; i++) if (R[i] > -Infinity) d = Math.max(d, Math.min(Math.max(...R.slice(0, i)), Math.max(...R.slice(i + 1))) - R[i]);
  return d / (b.w || 1);
}
export function createRecognizer(json, textJson) {
  const net = loadModel(json), textNet = textJson && loadModel(textJson), cache = new Map(), prepared = new WeakMap();
  let uid = 0;
  const prep = (raw) => {
    if (!prepared.has(raw)) prepared.set(raw, cutCorners(resample(raw.length > 2 ? calm(raw) : raw)).filter((P) => P.length).map((P) => ({ id: ++uid, P, b: box(P), v: verticalRun(P), raw })));
    return prepared.get(raw);
  };
  const near = new Map();
  const solid = (t) => !t.v && t.b.w > 0.45 && t.b.w < 1.5 && t.b.h > 0.3 && t.b.h < 1.4 && arc(t.P) > 1.7 * Math.hypot(t.b.w, t.b.h);
  const dist = (a, b) => {
    const d = gapOf(a, b); if (d < 0.6 || d > 1.45) return d;
    const h = a.v ? b : a, t = a.v ? a : b; if (!t.v || !solid(h)) return d;
    // right of the top end or left of the bottom end, where a head belongs
    const top = h.b.cx > t.v.x && Math.abs(h.b.cy - t.v.y0) < 1.3, low = h.b.cx < t.v.x && Math.abs(h.b.cy - t.v.y1) < 1.3;
    return top || low ? 0.55 : d;
  };
  const gapOf = (a, b) => {
    if (a.onLedger !== b.onLedger && (a.onLedger ? b : a).v) { const h = a.onLedger ? a : b, t = a.onLedger ? b : a; if (Math.abs(h.b.cx - t.v.a[0]) < 1.2 && Math.min(Math.abs(h.b.cy - t.v.y0), Math.abs(h.b.cy - t.v.y1)) < 2) return 0.3; }
    if (Math.max(a.b.x0 - b.b.x1, b.b.x0 - a.b.x1, a.b.y0 - b.b.y1, b.b.y0 - a.b.y1) > 1.45) return 9;
    const key = a.id < b.id ? a.id + ':' + b.id : b.id + ':' + a.id;
    if (!near.has(key)) { let m = 9; for (let i = 0; i < a.P.length; i += 3) for (let j = 0; j < b.P.length; j += 3) { const d = Math.hypot(a.P[i][0] - b.P[j][0], a.P[i][1] - b.P[j][1]); if (d < m) m = d; } near.set(key, m); }
    return near.get(key);
  };
  const classify = (g) => {
    const key = g.map((s) => s.id).sort((a, b) => a - b).join();
    if (!cache.has(key)) cache.set(key, net(g.flatMap((s) => s.P)));
    return cache.get(key);
  };
  const bestSymbol = (lp) => { let m = 1; for (let c = 2; c <= 14; c++) if (lp[c] > lp[m]) m = c; return m; };
  const LINK = 0.75, GROUP = 0.7, MAX = 6;

  function findBeams(S) {
    const stems = S.filter((s) => s.v), beams = [];
    for (const s of S) {
      const { P, b } = s, a = P[0], z = P[P.length - 1], len = Math.hypot(z[0] - a[0], z[1] - a[1]);
      if (b.w < 1.1 || len < 0.85 * arc(P) || Math.abs(z[1] - a[1]) > 0.65 * Math.abs(z[0] - a[0])) continue;
      const yAt = (x) => a[1] + (z[1] - a[1]) * (x - a[0]) / ((z[0] - a[0]) || 1);
      const hit = stems.filter((t) => t !== s && t.v.x > b.x0 - 0.5 && t.v.x < b.x1 + 0.5 && yAt(t.v.x) > t.v.y0 - 1.3 && yAt(t.v.x) < t.v.y1 + 1.3);
      if (hit.length < 2) continue;
      const xs = hit.map((t) => t.v.x); if (Math.max(...xs) - Math.min(...xs) < 0.9) continue;
      const cross = S.filter((t) => t === s || hit.includes(t) || (t.b.x0 > b.x0 - 0.6 && t.b.x1 < b.x1 + 0.6 && dist(t, s) < 1));
      if (cross.length <= 5) { const p = classify(cross); if (Math.max(p[11], p[13]) > -0.7) continue; } // a sharp or natural
      const up = hit.filter((t) => Math.abs(yAt(t.v.x) - t.v.y0) < Math.abs(yAt(t.v.x) - t.v.y1)).length * 2 >= hit.length;
      beams.push({ s, x0: b.x0, x1: b.x1, up });
    }
    // a steep beam from the foot of one stem to the top of the next
    for (const s of S) {
      const a = s.P[0], z = s.P[s.P.length - 1], [l, q] = a[0] < z[0] ? [a, z] : [z, a], len = Math.hypot(q[0] - l[0], q[1] - l[1]);
      if (beams.some((b) => b.s === s) || s.b.w < 1.1 || len < 1.8 || len < 0.88 * arc(calm(s.P, 0.25, 0.25))) continue;
      const at = (p, end) => stems.find((t) => t !== s && Math.hypot(t.v.xAt(t.v[end]) - p[0], t.v[end] - p[1]) < 0.9);
      const [e, f] = l[1] > q[1] ? ['y1', 'y0'] : ['y0', 'y1'], A = at(l, e), B = at(q, f);
      if (A && B && A !== B && Math.abs(A.v.x - B.v.x) > 1) beams.push({ s, x0: s.b.x0, x1: s.b.x1, up: e === 'y0', kneed: true });
    }
    return beams;
  }
  /** Best way to split a connected cluster of strokes into symbols (exact cover). */
  function split(C, rate = classify, last = 14, max = MAX, link = GROUP, maxW = 3.8, maxH = 7, maxApart = 9, mayJoin = () => true) {
    C.sort((a, b) => a.b.x0 - b.b.x0);
    const n = C.length, adj = C.map((a) => C.map((b) => a !== b && dist(a, b) < link)), memo = new Map();
    const subsets = (i, free) => {
      const out = [], seen = new Set();
      const grow = (set) => {
        const key = set.slice().sort((a, b) => a - b).join(); if (seen.has(key)) return; seen.add(key); out.push(set);
        if (set.length >= max) return;
        for (let j = i + 1; j < n; j++) if (free[j] && !set.includes(j) && set.some((k) => adj[k][j])) {
          const b = box([...set, j].flatMap((k) => [[C[k].b.x0, C[k].b.y0], [C[k].b.x1, C[k].b.y1]]));
          if (b.w < maxW && b.h < maxH && set.some((k) => mayJoin(C[k], C[j])) && set.every((k) => Math.abs(C[k].b.cy - C[j].b.cy) < maxApart)) grow([...set, j]);
        }
      };
      grow([i]); return out;
    };
    const solve = (free) => {
      const i = free.indexOf(true); if (i < 0) return { cost: 0, groups: [] };
      const key = free.map(Number).join(''); if (memo.has(key)) return memo.get(key);
      let best = null;
      for (const set of subsets(i, free)) {
        const g = set.map((k) => C[k]), lp = rate(g); let m = -99;
        const held = rate === classify && g.some((t) => t.beamed); // what hangs on a beam is a note
        for (let c = 1; c <= last; c++) { const v = held && c > 6 && c < 11 ? -99 : held && c > 10 ? lp[c] - 0.7 : lp[c]; if (v > m) m = v; }
        const H = rate === classify ? g.filter(solid) : [], twoHeads = H.length > 1 && Math.max(...H.map((t) => t.b.cx)) - Math.min(...H.map((t) => t.b.cx)) > 0.75;
        const own = -m + 0.6 + (twoHeads ? 4 : 0); if (best && own >= best.cost) continue;
        const rest = solve(free.map((f, k) => f && !set.includes(k)));
        if (!best || own + rest.cost < best.cost) best = { cost: own + rest.cost, groups: [{ strokes: g, lp }, ...rest.groups] };
      }
      memo.set(key, best); return best;
    };
    return solve(C.map(() => true)).groups;
  }

  /** strokes of one bar -> events. capacity in 64ths; complete = the writer has moved on. */
  function readBar(rawStrokes, { capacity = 64, complete = false, printed = [] } = {}) {
    const chords = textNet ? readChords(rawStrokes, printed) : [], asText = new Set(chords.flatMap((c) => c.raws));
    let S = rawStrokes.filter((q) => !asText.has(q)).flatMap(prep);
    // short level strokes on a ledger position outside the staff are ledger lines
    const ledger = S.filter((s) => s.b.w > 0.7 && s.b.w < 3 && s.b.h < 0.45 && (s.b.cy < -0.6 || s.b.cy > 4.6) && Math.abs(s.b.cy - Math.round(s.b.cy)) < 0.4 && arc(s.P) < s.b.w * 1.3);
    // a line drawn right through a head outside the staff is its ledger line, also when it sits between two positions
    for (const s of S) if (!ledger.includes(s) && s.b.w > 0.7 && s.b.w < 3 && s.b.h < 0.45 && (s.b.cy < -0.6 || s.b.cy > 4.6) && arc(s.P) < s.b.w * 1.3 && S.some((t) => t !== s && t.b.h > 0.5 && t.b.h < 2 && t.b.w > 0.5 && t.b.w < 2 && arc(t.P) > 1.8 * Math.hypot(t.b.w, t.b.h) && s.b.cy > t.b.y0 && s.b.cy < t.b.y1 && s.b.x0 < t.b.x0 + 0.2 && s.b.x1 > t.b.x1 - 0.2 && s.b.w < t.b.w + 1.6)) ledger.push(s);
    let beams = findBeams(S);
    const beamSet = new Set(beams.map((b) => b.s));
    S = S.filter((s) => !beamSet.has(s) && !ledger.includes(s));
    // tie or slur: one open, evenly bent stroke, clearly wider than a head
    const arcs = S.filter(({ P, b, v }) => {
      const a = P[0], z = P[P.length - 1], w = Math.abs(z[0] - a[0]), len = Math.hypot(w, z[1] - a[1]); if (b.w < 1.9 || w < 0.8 * b.w || b.h > 0.75 * b.w || Math.abs(z[1] - a[1]) > 0.45 * w) return false;
      const off = P.map((p) => ((z[0] - a[0]) * (p[1] - a[1]) - (z[1] - a[1]) * (p[0] - a[0])) / len * Math.sign(z[0] - a[0])), hi = Math.max(...off), lo = -Math.min(...off);
      return Math.max(hi, lo) > Math.min(0.3, 0.065 * len) && Math.min(hi, lo) < 0.25 * Math.max(hi, lo) && arc(P) < 2 * len;
    });
    S = S.filter((s) => !arcs.includes(s));
    // a head drawn as a long stroke through its ledger line: only the part at the line is the head
    S = S.map((s) => {
      const { P, b } = s, a = P[0], z = P[P.length - 1], len = Math.hypot(z[0] - a[0], z[1] - a[1]); if (len < 1.2 || len > 2.8 || len < 0.75 * arc(P)) return s;
      const l = ledger.find((q) => q.b.cy > b.y0 && q.b.cy < b.y1 && q.b.x0 < b.cx + 0.3 && q.b.x1 > b.cx - 0.3); if (!l || !S.some((t) => t !== s && t.v && Math.min(...[a, z].map((e) => Math.hypot(e[0] - t.v.a[0], e[1] - t.v.a[1]))) < 0.6)) return s;
      const k = 0.4 * (b.h / len), Q = P.filter((p) => Math.abs(p[1] - l.b.cy) <= k); return Q.length < 4 ? s : { ...s, id: ++uid, P: Q, b: box(Q), v: null, onLedger: true };
    });
    // rhythm slash with a stem of its own, perhaps beamed: a long rising stroke and an upright at one of its ends
    const stemmed = new Map(), upright = (t) => t.v && t.b.h > 1.2 && t.b.w < 0.5 * t.b.h && arc(t.P) < 1.25 * Math.hypot(t.b.w, t.b.h);
    for (const s of S) {
      const a = s.P[0], z = s.P[s.P.length - 1], len = Math.hypot(z[0] - a[0], z[1] - a[1]); if (len < 2.1 || len > 5.5 || len < 0.84 * arc(s.P) || (z[0] - a[0]) * (z[1] - a[1]) > 0 || s.b.w < 0.55 * s.b.h || s.b.h < 0.3 * s.b.w || s.b.cy < 0 || s.b.cy > 4) continue;
      const near = S.filter((t) => t !== s && dist(s, t) < 0.9), v = near.filter((t) => upright(t) && ![...stemmed.values()].includes(t) && [a, z].some((e) => Math.min(Math.hypot(e[0] - t.v.a[0], e[1] - t.v.a[1]), Math.hypot(e[0] - t.v.b[0], e[1] - t.v.b[1])) < 1)).sort((p, q) => dist(s, p) - dist(s, q))[0];
      if (v && s.b.w > 1.6 && near.filter((t) => upright(t) && dist(s, t) < 0.5).length < 2 && near.every((t) => upright(t) || dist(s, t) > 0.4) && !S.some((t) => t !== s && t !== v && dist(t, v) < 0.45)) stemmed.set(s, v);
    }
    const taken = new Set([...stemmed.keys(), ...stemmed.values()]); S = S.filter((s) => !taken.has(s));
    // rhythm slash: one long straight stroke rising to the right that touches nothing else
    const slashes = S.filter(({ P, b }) => { const a = P[0], z = P[P.length - 1], len = Math.hypot(z[0] - a[0], z[1] - a[1]); return len > 1.7 && len < 5.5 && len > (len > 2.5 ? 0.84 : 0.9) * arc(P) && (z[0] - a[0]) * (z[1] - a[1]) < 0 && b.h > 0.3 * b.w && b.w > 0.3 * b.h && b.cy > -0.5 && b.cy < 4.5 ; })
      .filter((s) => S.every((t) => t === s || dist(s, t) > 0.4) && beams.every((b) => dist(b.s, s) > 0.4));
    S = S.filter((s) => !slashes.includes(s));
    // above rhythm slashes stands text, never a note
    if (slashes.length > 1 && !S.some((s) => s.b.y1 >= -0.75)) S = [];
    // in tight groups stems are short: accept them where they end at a beam
    for (const t of S) if (!t.v && !solid(t) && t.b.h > 0.8 && t.b.h > 1.2 * t.b.w && beams.some((b) => dist(b.s, t) < 0.5)) t.v = verticalRun(t.P, 0.6);
    // what ends at a beam hangs on it (an accidental beside a head does not)
    for (const t of S) t.beamed = !!t.v && (t.v.len > 1.3 || arc(t.P) < 1.25 * Math.hypot(t.b.w, t.b.h)) && beams.some((b) => { const x = meets(t.v, b), a = b.s.P[0], z = b.s.P[b.s.P.length - 1], y = a[1] + (z[1] - a[1]) * Math.min(1, Math.max(0, (x - a[0]) / ((z[0] - a[0]) || 1))); return x > b.x0 - 0.5 && x < b.x1 + 0.5 && Math.min(Math.abs(y - t.v.y0), Math.abs(y - t.v.y1)) < 0.75; });
    const left = new Set(S), groups = [];
    // hasty beamed groups: heads stand well away from their stems. As many heads as bare stems: pair them in order
    for (const m of beams) {
      const a = m.s.P[0], z = m.s.P[m.s.P.length - 1], at = (x) => a[1] + (z[1] - a[1]) * Math.min(1, Math.max(0, (x - a[0]) / ((z[0] - a[0]) || 1)));
      if (m.kneed) continue;
      const stems = [...left].filter((t) => t.v && arc(t.P) < 1.25 * Math.hypot(t.b.w, t.b.h) && meets(t.v, m) > m.x0 - 0.5 && meets(t.v, m) < m.x1 + 0.5 && Math.abs(at(meets(t.v, m)) - (m.up ? t.v.y0 : t.v.y1)) < 1.5).sort((p, q) => p.v.x - q.v.x);
      if (stems.length < 2) continue;
      const foot = (t) => { const y = m.up ? t.v.y1 : t.v.y0; return [t.v.xAt(y), y]; }, feet = stems.map(foot);
      const blob = (t) => !t.v && t.b.w > 0.4 && t.b.w < 1.5 && t.b.h > 0.15 && t.b.h < 1.4 && arc(t.P) > 1.1 * Math.hypot(t.b.w, t.b.h);
      const heads = [...left].filter((t) => blob(t) && t.b.cx > feet[0][0] - 2.6 && t.b.cx < feet[feet.length - 1][0] + 2.6 && Math.min(...feet.map((f) => Math.abs(f[1] - t.b.cy))) < 2).sort((p, q) => p.b.cx - q.b.cx);
      if (heads.length !== stems.length) continue;
      // a head that has a stem of its own elsewhere, or a stem that already carries something, belongs to an ordinary note
      const others = [...left].filter((t) => !stems.includes(t) && !heads.includes(t));
      if (heads.some((h) => others.some((t) => t.v && dist(t, h) < 0.45)) || stems.some((t) => others.some((o) => dist(o, t) < 0.3))) continue;
      const gap = heads.map((h, i) => Math.min(...h.P.map((p) => Math.hypot(p[0] - feet[i][0], p[1] - feet[i][1])))), nearest = heads.map((h) => Math.min(...stems.map((t) => dist(h, t))));
      if (Math.max(...gap) > 2.2 || Math.max(...nearest) < 0.65) continue;
      heads.forEach((h, i) => { const lp = new Array(17).fill(-9); lp[3] = 0; stems[i].beamed = true; left.delete(h); left.delete(stems[i]); const more = [...left].filter((t) => !t.v && dist(t, h) < 0.2 && t.b.h < 1.4 && t.b.w < 1.5); more.forEach((t) => left.delete(t)); groups.push({ strokes: [stems[i], h, ...more], lp }); });
    }
    while (left.size) {
      const C = [left.values().next().value]; left.delete(C[0]);
      for (let i = 0; i < C.length; i++) for (const t of [...left]) if (dist(C[i], t) < LINK) { C.push(t); left.delete(t); }
      groups.push(...split(C));
    }
    // an augmentation dot that was swallowed by its note: small, loose, right of the head, level with it
    for (const g of groups.slice()) {
      const c = bestSymbol(g.lp); if (!isNote(c) || g.strokes.length < 2) continue;
      for (const d of g.strokes) {
        if (d.b.w > 0.8 || d.b.h > 0.8) continue;
        const rest = g.strokes.filter((t) => t !== d), lp = classify(rest), rc = bestSymbol(lp);
        if (!isNote(rc) || lp[rc] < -1.6) continue;
        const h = findHead(rest, rc), beamed = beams.some((b) => rest.some((t) => t.v && t.v.x > b.x0 - 0.5 && t.v.x < b.x1 + 0.5));
        if (h.weak || d.b.cx - h.x < 0.6 || Math.abs(d.b.cy - h.y) > 0.85 || (beamed && d.b.cx - h.x < 0.8) || Math.min(...rest.map((t) => dist(t, d))) < 0.15) continue;
        g.strokes = rest; g.lp = lp; const dl = new Array(17).fill(-9); dl[14] = 0; groups.push({ strokes: [d], lp: dl }); break;
      }
    }
    // further heads on the same stem: round, compact strokes in line with the head
    for (const g of groups) {
      if (g.strokes.length < 3 || !g.strokes.some((t) => t.v)) continue;
      const round = g.strokes.filter((t) => !t.v && t.b.w > 0.5 && t.b.w < 2.2 && t.b.h > 0.3 && t.b.h < 1.6 && arc(t.P) > 1.8 * Math.hypot(t.b.w, t.b.h));
      if (round.length < 2) continue;
      const stem = g.strokes.filter((t) => t.v).sort((p, q) => q.v.len - p.v.len)[0].v, at = (t) => Math.min(Math.abs(t.b.cy - stem.y0), Math.abs(t.b.cy - stem.y1));
      const main = round.slice().sort((p, q) => at(p) - at(q))[0], extra = round.filter((t) => Math.abs(t.b.cx - main.b.cx) < 0.7 && Math.abs(t.b.cy - main.b.cy) > 0.7);
      if (!extra.length) continue;
      const rest = g.strokes.filter((t) => !extra.includes(t)), lp = classify(rest), rc = bestSymbol(lp);
      if (!isNote(rc) || lp[rc] < -1.6) continue;
      g.lp = lp; g.strokes = rest; g.chord = extra;
    }
    let items = groups.map((g) => {
      const b = box(g.strokes.flatMap((s) => s.P)), alts = [];
      for (let c = 1; c <= 14; c++) if (!g.strokes.some((t) => t.beamed) || c < 7 || c > 10) alts.push([c, g.lp[c]]);
      alts.sort((p, q) => q[1] - p[1]);
      const extra = g.chord?.map((t) => ({ x: t.b.cx, y: t.b.cy }));
      return { ...g, b, alts, extra, c: alts[0][0], p: Math.exp(alts[0][1]) };
    });
    // chord notes: a loose head beside the stem of another note
    for (const it of items.slice()) {
      if (!(it.c === 1 || it.c === 14 || it.p < 0.5) || it.b.h > 1.6 || it.b.w > 2.2 || it.b.w < 0.5) continue;
      const host = items.find((o) => o !== it && o.c >= 2 && o.c <= 6 && o.strokes.some((s) => s.v && Math.abs(it.b.cx - s.v.xAt(it.b.cy)) < 1.3 && it.b.cy > s.v.y0 - 0.8 && it.b.cy < s.v.y1 + 0.8));
      if (host) { const h = findHead(host.strokes, host.c); if (Math.abs(it.b.cx - h.x) > 0.6 && (Math.abs(it.b.cy - h.y) < 0.8 || !it.strokes.some((s) => host.strokes.some((t) => dist(s, t) < 0.3)))) continue; }
      if (host) { (host.extra ??= []).push({ x: it.b.cx, y: it.b.cy }); host.strokes = [...host.strokes, ...it.strokes]; items = items.filter((o) => o !== it); }
    }
    // whole notes on top of each other are one chord
    for (const it of items.filter((o) => o.c === 1).sort((p, q) => p.b.cy - q.b.cy)) {
      const near = items.find((o) => o !== it && o.c === 1 && o.b.cy < it.b.cy && [o.b, ...(o.extraBoxes ?? [])].some((q) => it.b.cy - q.cy > 0.6 && it.b.cy - q.cy < 4.5 && Math.min(q.x1, it.b.x1) - Math.max(q.x0, it.b.x0) > 0.4 * Math.min(q.w, it.b.w)));
      if (!near) continue;
      (near.extra ??= []).push({ x: it.b.cx, y: it.b.cy }); (near.extraBoxes ??= []).push(it.b); near.chord = [...(near.chord ?? []), ...it.strokes]; items = items.filter((o) => o !== it);
    }
    const events = [...stemmed].map(([s, t]) => {
      const mine = beams.filter((b) => meets(t.v, b) > b.x0 - 0.6 && meets(t.v, b) < b.x1 + 0.6 && Math.min(Math.abs(b.s.b.cy - t.v.y0), Math.abs(b.s.b.cy - t.v.y1)) < 2.6); mine.forEach((b) => (b.used = true)); const up = t.b.cy < s.b.cy;
      return { type: 'slash', strokes: [s, t], b: s.b, x: s.b.cx, conf: 1, dots: 0, options: [[16 >> mine.length, 0]], base: 16 >> mine.length, beams: mine, stem: up ? 'up' : 'down', stemUp: up, heads: [{ x: s.b.cx, y: 2 }] };
    }).concat(slashes.map((s) => ({ type: 'slash', strokes: [s], b: s.b, x: s.b.cx, conf: 1, dots: 0, options: [[16, 0]], base: 16, beams: [], heads: [{ x: s.b.cx, y: 2 }] }))), marks = [];
    for (const it of items) {
      if (it.c >= 11 && it.c <= 14) { marks.push(it); continue; }
      const e = { strokes: [...it.strokes, ...(it.chord ?? [])], b: it.b, conf: it.p, dots: 0, options: [] };
      if (isNote(it.c)) {
        let stem = null; for (const s of it.strokes) if (s.v && (!stem || s.v.len > stem.len)) stem = s.v;
        const mine = stem ? beams.filter((b) => (meets(stem, b) > b.x0 - 0.5 && meets(stem, b) < b.x1 + 0.5) && (b.kneed || Math.min(Math.abs(b.s.b.cy - stem.y0), Math.abs(b.s.b.cy - stem.y1)) < 2.6)) : [];
        const beamTop = mine.length && (mine[0].kneed ? (Math.abs(stem.x - mine[0].x0) < Math.abs(stem.x - mine[0].x1)) === mine[0].up : mine[0].up);
        const head = findHead(it.strokes, it.c, mine.length ? (beamTop ? 'top' : 'bottom') : null);
        e.type = 'note'; e.head = head; e.heads = [head, ...(it.extra ?? [])]; e.x = head.x; e.stemUp = head.stemUp;
        e.beams = mine; if (mine.length) mine.forEach((b) => (b.used = true));
        if (mine.length) e.options = [[16 >> mine.length, 0]];
        else e.options = it.alts.filter(([c]) => isNote(c)).map(([c, l]) => [NOTE_VALUE[c], it.alts[0][1] - l]);
      } else {
        e.type = 'rest'; e.x = it.b.cx;
        if (it.c === 10) { const d = it.b.cy - 1.5; e.options = d < 0 ? [[64, 0], [32, 1 - d * 3]] : [[32, 0], [64, 1 + d * 3]]; }
        else e.options = it.alts.filter(([c]) => c >= 7 && c <= 9).map(([c, l]) => [REST_VALUE[c], it.alts[0][1] - l]);
      }
      e.base = e.options[0][0]; events.push(e);
    }
    events.sort((a, b) => a.x - b.x);
    for (const m of marks) {
      if (m.c === 14) {
        const host = events.filter((e) => e.x < m.b.cx - 0.3 && m.b.cx - e.x < 3.5).pop();
        if (host) { host.dots = Math.min(1, host.dots + 1); host.strokes = [...host.strokes, ...m.strokes]; } else marks.stray = true;
        continue;
      }
      // the belly of a flat sits low in its box
      const y = m.c === 12 ? m.b.y1 - 0.5 : m.b.cy;
      const host = events.filter((e) => e.type === 'note' && e.x > m.b.cx).sort((a, b) => a.x - b.x)[0];
      if (!host) continue;
      const h = host.heads.reduce((a, b) => Math.abs(a.y - y) < Math.abs(b.y - y) ? a : b);
      h.accidental = { 11: 'sharp', 12: 'flat', 13: 'natural' }[m.c]; host.strokes = [...host.strokes, ...m.strokes];
    }
    for (const e of events) if (e.heads) for (const h of e.heads) { const l = e.type === 'note' && ledger.find((q) => Math.abs(q.b.cy - h.y) < 0.4 && q.b.x0 < h.x + 0.2 && q.b.x1 > h.x - 0.7); 
      // the number of ledger lines counts more than their exact height
      if (l) { const out = l.b.cy > 2, n = ledger.filter((q) => (out ? q.b.cy > 4.5 && q.b.cy <= l.b.cy + 0.01 : q.b.cy < -0.5 && q.b.cy >= l.b.cy - 0.01) && q.b.x0 < h.x + 0.4 && q.b.x1 > h.x - 0.7).length, y = out ? 4 + n : -n; h.pos = 2 * (Math.abs(l.b.cy - y) < 0.75 ? y : Math.round(l.b.cy)); } else h.pos = Math.round(h.y * 2); }
    // // half spaces below the top line
    // a bar that does not add up: take the cheapest other reading that does
    const len = (v, e) => (e.dots ? v * 1.5 : v), total = () => events.reduce((a, e) => a + len(e.base, e), 0);
    const ties = [];
    for (const s of arcs) {
      const x0 = s.b.x0, x1 = s.b.x1, N = events.filter((e) => e.type === 'note'), near = (x) => N.slice().sort((p, q) => Math.abs(p.x - x) - Math.abs(q.x - x))[0], a = near(x0), b = near(x1);
      if (!a || !b || a === b || Math.abs(a.x - x0) > 2.2 || Math.abs(b.x - x1) > 2.2) continue;
      const i = events.indexOf(a), same = events[i + 1] === b && a.heads.some((h) => b.heads.some((g) => g.pos === h.pos));
      ties.push({ from: a, to: b, tie: same, s, below: (s.P[0][1] + s.P[s.P.length - 1][1]) / 2 < s.b.cy });
    }
    let fixed = false; const sum0 = total();
    if (events.length && sum0 !== capacity) {
      let T = new Map([[0, { cost: 0, pick: [] }]]);
      for (const e of events) { const N = new Map(); for (const [t, s] of T) for (const [v, c] of e.options) { const k = t + len(v, e), cost = s.cost + c; if (k <= capacity && c < 6 && (!N.has(k) || N.get(k).cost > cost)) N.set(k, { cost, pick: [...s.pick, v] }); } T = N; }
      const hit = T.get(capacity);
      if (hit && hit.cost < (sum0 > capacity || complete ? 5 : 1.5)) { events.forEach((e, i) => { if (e.base !== hit.pick[i]) { e.base = hit.pick[i]; e.corrected = true; } }); fixed = true; }
    }
    return { events, total: total(), capacity, fixed, ledger, beams, ties, chords };
  }
  const rater = (net) => { const known = new Map(); return (g) => {
    const key = g.map((s) => s.id).sort((a, b) => a - b).join(); if (known.has(key)) return known.get(key);
    const raw = g.map((s) => s.whole), b = box(raw.flat()), k = 4.4 / Math.max(b.w, b.h, 0.05), lp = net(raw.flatMap((q) => resample(q.map((p) => [p[0] * k, p[1] * k])))); known.set(key, lp); return lp;
  }; };
  const rateText = rater(textNet);
  const looseStroke = new WeakMap();
  const loose = (raw) => { if (!looseStroke.has(raw)) { const whole = calm(raw, 0.08, 0.06), P = resample(whole); looseStroke.set(raw, { id: ++uid, P, whole, b: box(P), v: null, raw }); } return looseStroke.get(raw); };
  // strokes of one letter lie over each other; only an upright may stand at the side
  const sameLetter = (a, b) => { const over = Math.min(a.b.x1, b.b.x1) - Math.max(a.b.x0, b.b.x0), thin = (t) => t.b.w < 0.4 * t.b.h && t.b.h > 1; return over > 0.3 * Math.min(a.b.w, b.b.w) || ((thin(a) || thin(b)) && over > -0.35); };
  /** chord symbols: writing that stays clear above the staff and spells a chord */
  /** `printed` holds the chord symbols that already stand there: `(#11)` right behind one of them adds to it */
  function readChords(rawStrokes, printed = []) {
    const all = rawStrokes.map(loose), S = all.filter((s) => s.b.y1 < -0.75).sort((a, b) => a.b.x0 - b.b.x0), words = [], out = [];
    for (const s of S) { // signs of one symbol stand close together
      const near = words.filter((w) => w.some((t) => s.b.x0 - t.b.x1 < 1.5 && t.b.x0 - s.b.x1 < 1.5 && s.b.y0 - t.b.y1 < 1 && t.b.y0 - s.b.y1 < 1));
      if (near.length) { near[0].push(s, ...near.slice(1).flat()); for (const w of near.slice(1)) words.splice(words.indexOf(w), 1); } else words.push([s]);
    }
    // signs of the symbol that hang a little lower still belong to it, and hold together what stands on both sides of them
    const beside = (s, t, gap) => s.b.x0 - t.b.x1 < gap && t.b.x0 - s.b.x1 < gap;
    const low = all.filter((s) => s.b.y1 >= -0.75 && s.b.y1 < -0.2 && s.b.h < 2.2).sort((a, b) => b.b.h - a.b.h), hung = new Set();
    for (const s of low) {
      const w = words.find((q) => q.some((t) => beside(s, t, 0.6) && (Math.min(s.b.y1, t.b.y1) - Math.max(s.b.y0, t.b.y0) > 0.3 || (hung.has(t) && s.b.h < 0.5 && s.b.w < 2 && beside(s, t, 0) && s.b.y0 < t.b.y1 + 0.3))));
      if (!w) continue;
      w.push(s); hung.add(s);
      for (const q of words.filter((o) => o !== w && o.some((t) => beside(s, t, 1.5) && Math.min(s.b.y1, t.b.y1) - Math.max(s.b.y0, t.b.y0) > 0.3))) { w.push(...q); words.splice(words.indexOf(q), 1); }
    }
    for (const w of words.sort((p, q) => Math.min(...p.map((s) => s.b.x0)) - Math.min(...q.map((s) => s.b.x0)))) {
      const b = box(w.flatMap((s) => s.P)); if (b.h < 0.9 || w.length > 14) continue;
      const groups = split(w.slice(), rateText, TEXT.length - 1, 4, 0.45, 4, 6, 9, sameLetter).map((g) => ({ ...g, b: box(g.strokes.flatMap((s) => s.P)) })).sort((p, q) => p.b.x0 - q.b.x0);
      if (groups.length > 8) continue;
      let R = [{ t: '', cost: 0 }];
      for (const g of groups) {
        const alt = new Map(); TEXT.forEach((c, i) => { if (c) alt.set(c, Math.min(alt.get(c) ?? 99, -g.lp[i])); });
        if (alt.get('D') < alt.get('B') && alt.get('B') < 4 && notch(g.strokes) > 0.07) { const d = alt.get('D'); alt.set('D', alt.get('B')); alt.set('B', d); }
        alt.set('7', Math.min(alt.get('7'), alt.get('2') + 0.8, alt.get('1') + 2.5)); // a seven with a bar through it, drawn in one go, looks like a two
        const top = [...alt].sort((p, q) => p[1] - q[1]).slice(0, 6); R = R.flatMap((q) => [...top, ...(q.t.endsWith('#') && g.strokes.length === 1 ? [['11', alt.get('m') + 0.8]] : [])].map(([c, l]) => ({ t: q.t + c, cost: q.cost + l }))).sort((p, q) => p.cost - q.cost).slice(0, 400);
      }
      const left = [...printed.map((c) => ({ c, end: c.x + 0.95 * c.name.length })), ...out.map((c) => ({ c, end: c.x1 }))].filter((q) => b.x0 > q.c.x + 0.6 * (q.end - q.c.x) && b.x0 - q.end < 3).sort((p, q) => q.c.x - p.c.x)[0]?.c;
      const alone = R.filter((q) => isChord(q.t)), more = left ? R.filter((q) => !/^[A-G]/.test(q.t) && isChord(left.text + q.t)).map((q) => ({ ...q, to: left })) : [];
      const hit = [...alone, ...more].sort((p, q) => p.cost - q.cost)[0];
      if (!hit || hit.cost / groups.length > 2.2) continue;
      // a lone letter must be a clear one: it could be a high note
      if (groups.length === 1 && hit.cost > 0.5) continue;
      const conf = Math.exp(-hit.cost / groups.length), raws = w.map((s) => s.raw);
      if (hit.to) { const c = hit.to, text = c.text + hit.t, i = out.indexOf(c), n = { text, name: chordName(text), x: c.x, x1: b.x1, conf: i < 0 ? conf : Math.min(conf, c.conf), raws: i < 0 ? raws : [...c.raws, ...raws], adds: i < 0 ? c : c.adds }; if (i < 0) out.push(n); else out[i] = n; continue; }
      out.push({ text: hit.t, name: chordName(hit.t), x: b.x0, x1: b.x1, conf, raws });
    }
    return out.sort((p, q) => p.x - q.x);
  }
  return { readBar, classify: (raws) => net(raws.flatMap((r) => resample(calm(r)))), findHead: (raws, c) => findHead(raws.map((r) => { const P = resample(r); return { P }; }), c) };
}
