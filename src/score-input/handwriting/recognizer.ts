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
  // weights by input channel and place in the kernel, all output channels side by side: blank paper costs nothing that way
  const turned = (L) => {
    const [oc, ic, K] = L.shape, w = new Float32Array(L.w.length);
    for (let o = 0; o < oc; o++) for (let i = 0; i < ic; i++) for (let k = 0; k < K * K; k++) w[(i * K * K + k) * oc + o] = L.w[(o * ic + i) * K * K + k];
    return { ...L, w };
  };
  const conv = json.conv.map(un).map(turned), fc = json.fc.map(un);
  return (P) => { // -> log probabilities
    const { img, size } = rasterize(P);
    let h = H, w = W, c = 3, x = new Float32Array(img.length); // place by place, channels side by side
    for (let i = 0; i < c; i++) for (let j = 0; j < h * w; j++) x[j * c + i] = img[i * h * w + j];
    for (const L of conv) {
      const [oc, , K] = L.shape, nh = Math.floor((h + 2 * L.pad - K) / 2) + 1, nw = Math.floor((w + 2 * L.pad - K) / 2) + 1, y = new Float32Array(oc * nh * nw), W2 = L.w;
      for (let j = 0; j < nh * nw; j++) for (let o = 0; o < oc; o++) y[j * oc + o] = L.b[o];
      for (let sy = 0; sy < h; sy++) for (let sx = 0; sx < w; sx++) for (let i = 0; i < c; i++) {
        const a = x[(sy * w + sx) * c + i]; if (a === 0) continue;
        for (let ky = (sy + L.pad) % 2; ky < K; ky += 2) {
          const r = (sy + L.pad - ky) / 2; if (r < 0 || r >= nh) continue;
          for (let kx = (sx + L.pad) % 2; kx < K; kx += 2) {
            const q = (sx + L.pad - kx) / 2; if (q < 0 || q >= nw) continue;
            const to = (r * nw + q) * oc, from = ((i * K + ky) * K + kx) * oc;
            for (let o = 0; o < oc; o++) y[to + o] += W2[from + o] * a;
          }
        }
      }
      for (let i = 0; i < y.length; i++) if (y[i] < 0) y[i] = 0;
      x = y; h = nh; w = nw; c = oc;
    }
    const flat = new Float32Array(x.length); for (let i = 0; i < c; i++) for (let j = 0; j < h * w; j++) flat[i * h * w + j] = x[j * c + i];
    x = flat;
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
/** a stroke as compact as a head, drawn to and fro or round */
const blob = (t, turns = 1.35) => !t.v && t.b.w > 0.25 && t.b.w < 2.6 && t.b.h > 0.15 && t.b.h < (t.b.w > 1.5 ? 2 : 1.5) && arc(t.P) > turns * Math.hypot(t.b.w, t.b.h);
/** head and stem in one stroke: level ink at that end of the stem, on the side where a head belongs */
const carries = (P, v, top) => { const y = top ? v.y0 : v.y1, x = v.xAt(y), Q = P.filter((p) => Math.abs(p[3]) < 0.85 && Math.abs(p[1] - y) < 1 && (p[0] - x) * (top ? 1 : -1) > 0.1); return Q.length > 6 && box(Q).w > 0.35; };
/** Half spaces below the top line. The number of ledger lines counts more than their exact height. */
export function posOf(h, ledger) {
  const l = ledger.find((q) => Math.abs(q.b.cy - h.y) < 0.4 && q.b.x0 < h.x + 0.2 && q.b.x1 > h.x - 0.7); if (!l) return Math.round(h.y * 2);
  const out = l.b.cy > 2, n = ledger.filter((q) => (out ? q.b.cy > 4.5 && q.b.cy <= l.b.cy + 0.01 : q.b.cy < -0.5 && q.b.cy >= l.b.cy - 0.01) && q.b.x0 < h.x + 0.4 && q.b.x1 > h.x - 0.7).length, y = out ? 4 + n : -n;
  return 2 * (Math.abs(l.b.cy - y) < 0.75 ? y : Math.round(l.b.cy));
}
/** Where is the notehead of a note group? Returns its centre and the stem direction. */
function findHead(strokes, cls, beamEnd) {
  const P = strokes.flatMap((s) => s.P), led = strokes.find((s) => s.onLedger);
  if (led) { const t = strokes.find((s) => s.v); return { x: led.b.cx, y: Math.round(led.b.cy), stemUp: t ? t.v.y0 + t.v.y1 < 2 * led.b.cy : undefined, stem: t?.v }; }
  const far = strokes.find((s) => s.head && strokes.includes(s.head)); // the stem was drawn on to this head
  if (far) return { x: far.head.b.cx, y: far.head.b.cy, stemUp: far.v.y0 + far.v.y1 < 2 * far.head.b.cy, stem: far.v };
  if (cls === 1) { const b = box(P); return { x: b.cx, y: b.cy }; }
  let stem = null;
  for (const s of strokes) { const v = verticalRun(s.P, 1.1); if (v && (!stem || v.len > stem.len)) { stem = v; stem.line = s.P.slice(v.i, v.end + 1).filter((_, k) => k % 2 === 0); } }
  if (!stem) { const b = box(P); return { x: b.cx, y: b.cy, weak: true }; }
  // one stroke of its own that can only be the head, beyond an end of the stem and on the side where a head belongs
  // a flag begins at the tip of the stem and is no head
  const turns = (s) => arc(s.P) / Math.hypot(s.b.w, s.b.h) - ([s.P[0], s.P[s.P.length - 1]].some((p) => [stem.y0, stem.y1].some((y) => Math.hypot(p[0] - stem.xAt(y), p[1] - y) < 0.3)) ? 0.6 : 0);
  const from = strokes.find((s) => s.v === stem || s.P.includes(stem.a)), own = strokes.filter((s) => blob(s) && turns(s) > 1 && [true, false].some((top) => { const y = top ? stem.y0 : stem.y1, x = stem.xAt(y); return !(beamEnd && top !== (beamEnd === 'bottom')) && !(from && carries(from.P, stem, !top)) && (s.b.cx - x) * (top ? 1 : -1) > -0.3 && (y - s.b.cy) * (top ? 1 : -1) > -0.4 && Math.hypot(s.b.cx - x, s.b.cy - y) < 2; })).sort((p, q) => turns(q) - turns(p));
  if (own.length) return { x: own[0].b.cx, y: own[0].b.cy, stemUp: own[0].b.cy > (stem.y0 + stem.y1) / 2, stem };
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

/** The share of its box that a stroke goes round: next to nothing for a dash or a zigzag. */
const enclosed = (P) => { const b = box(P); return Math.abs(P.reduce((a, p, i) => { const q = P[(i + 1) % P.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2 / (b.w * b.h || 1); };
/** How far an evenly bent stroke leaves the straight line between its ends, as a share of its length; 0 when it bends both ways. */
function sag(P) {
  const a = P[0], z = P[P.length - 1], len = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1, off = P.map((p) => ((z[0] - a[0]) * (p[1] - a[1]) - (z[1] - a[1]) * (p[0] - a[0])) / len), hi = Math.max(...off), lo = -Math.min(...off);
  return Math.min(hi, lo) < 0.25 * Math.max(hi, lo) ? Math.max(hi, lo) / len : 0;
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
const TEXT = ['', ...'ABCDEFGmMajb#sudigo+-/', 'T', 'H', ...'0123456789()', 'n', 'l', 't'];
const JOINED = ['', '', ...'maj min mi dim sus alt add aug ma aj in im di su us al lt dd ad au ug'.split(' ')]; // written without lifting the pen
/** Every way to spell what stands behind the root, with a small cost for the rare ones: the tree the letters are read along. */
export const SPELLINGS = (() => {
  const all = new Map(), add = (t, cost = 0) => { if (cost < (all.get(t) ?? 9)) all.set(t, cost); };
  const altered = ['b5', '#5', 'b9', '#9', '#11', 'b13'];
  const alter = (t, cost = 0) => { for (const a of altered) { add(t + a, cost); add(`${t}(${a})`, cost); for (const b of altered) if (parseInt(a.slice(1)) < parseInt(b.slice(1))) { add(t + a + b, cost + 1); add(`${t}(${a}${b})`, cost + 1); } } };
  for (const q of ['', 'm', '-', 'mi', 'min']) for (const d of ['', '6', '7', '9', '11', '13', '69', '6/9']) {
    const t = q + d; if (q === 'mi' && !d) add(t, 1); else add(t, d === '69' ? 0.5 : 0);
    if (d && d !== '69' && d !== '6/9') { alter(t, d === '7' ? 0 : 0.7); if (d !== '6') { if (!q) for (const u of ['', '2', '4']) { add(t + 'sus' + u, u === '4' ? 0 : 1); for (const a of altered) add(`${t}${a}sus${u}`, 1); } if (t === '7') { add('7alt'); add('7(alt)', 0.5); } } }
    if (!d) for (const n of ['add9', '(add9)', 'add2', 'add11', 'add4']) add(q + n, n === 'add9' ? 0 : 1);
  }
  for (const q of ['maj', 'Maj', 'ma', 'M', 'j', 'T']) for (const d of ['', '7', '9', '11', '13']) {
    if (!d && q !== 'T') { if (q === 'maj' || q === 'M') add(q, q === 'maj' ? 0.5 : 2); continue; }
    const cost = q === 'Maj' || q === 'ma' ? 0.5 : 0; add(q + d, cost); alter(q + d, cost + (d === '7' || q === 'T' ? 0 : 0.7));
    if (d === '7' || (q === 'T' && !d)) for (const m of q === 'maj' || q === 'T' || q === 'M' ? ['m', '-', ...(q === 'maj' ? ['mi', 'min'] : [])] : []) { add(m + q + d, cost + 0.3); add(`${m}(${q}${d})`, cost + 0.5); }
  }
  for (const t of ['H', 'H7', 'H9', 'o', 'o7', 'dim', 'dim7', 'aug', 'aug7', '+', '+7', '7+']) { add(t, t === '7+' ? 1 : 0); if (/7$/.test(t)) alter(t, 1); }
  for (const t of ['sus', 'sus2', 'sus4', 'alt', '5', '(9)']) add(t, t === '(9)' || t === 'sus' ? 1 : 0);
  for (const a of altered) { add(`(${a})`, 0.5); if (a !== '#11') add('m' + a, 1.5); }
  for (const t of ['b5', '#5', '#11']) add(t, 1.5);
  return all;
})();
const spellingTree = () => {
  const node = () => ({ next: {}, end: null }), top = node();
  for (const [t, cost] of SPELLINGS) { let n = top; for (const c of t) n = n.next[c] ??= node(); n.end = cost; }
  return top;
};
const TREE = spellingTree(), LETTER = /[A-G]/;
/** Where one can stand in a chord symbol: root, its sign, the way through the spellings, the bass. */
const START = { at: 'start' };
/** Signs with nearly one shape: the place in the symbol says which one is meant. */
const ALIKE = [['1', 'l', 0.4], ['A', 'a', 1], ['1', '/', 0.8], ['1', 'i', 1.5], ['l', '1', 0.4], ['/', '1', 0.8], ['o', '0', 0], ['9', 'g', 0.6], ['g', '9', 0.6], ['5', 's', 1], ['s', '5', 1], ['M', 'm', 1], ['m', 'M', 1], ['m', 'n', 0.7], ['n', 'm', 1.2], ['b', '6', 1.2], ['6', 'b', 1.2]] as const;
function step(s, c) {
  if (s.at === 'start') return LETTER.test(c) ? { at: 'root' } : null;
  if (s.at === 'root' && (c === 'b' || c === '#')) return { at: 'tail', n: TREE, or: TREE.next[c] };
  if (s.at === 'root' || s.at === 'tail') {
    const n = s.at === 'root' ? TREE : s.n, to = n.next[c], other = s.or?.next[c], ends = n.end !== null || (s.or?.end ?? null) !== null;
    if (c === '/' && ends && !to) return { at: 'slash' };
    if (c === '/' && to) return { at: 'tail', n: to, slash: ends };
    if (s.slash && LETTER.test(c)) return { at: 'bass' };
    return to || other ? { at: 'tail', n: to ?? other, or: to ? other : undefined } : null;
  }
  if (s.at === 'slash') return LETTER.test(c) ? { at: 'bass' } : null;
  return s.at === 'bass' && (c === 'b' || c === '#') ? { at: 'done' } : null;
}
const endCost = (s) => (s.at === 'root' || s.at === 'bass' || s.at === 'done' ? 0 : s.at !== 'tail' ? null : s.n.end ?? s.or?.end ?? null);
const walk = (t) => { let s = START; for (const c of t) { s = step(s, c); if (!s) return null; } return s; };
export const isChord = (t) => { const s = walk(t); return !!s && endCost(s) !== null; };
export function chordName(t) { return t.replace('T', '\u25B3').replace('H', '\u00F8').replace(/o/, (c, i) => (i <= 2 && !/dom/.test(t) ? '\u00B0' : c)).replace(/(^[A-G]|\/[A-G])b/g, '$1\u266D').replace(/#/g, '\u266F').replace(/b(?=\d)/g, '\u266D'); }
/** depth of the notch in the right-hand outline, as a share of the width: a B has one, a D has none */
function notch(strokes) {
  const P = strokes.flatMap((s) => resample(s.whole)), b = box(P), n = 14, R = Array(n).fill(-Infinity);
  for (const p of P) { const i = Math.min(n - 1, Math.floor((p[1] - b.y0) / (b.h || 1) * n)); R[i] = Math.max(R[i], p[0]); }
  let d = 0; for (let i = 3; i < n - 3; i++) if (R[i] > -Infinity) d = Math.max(d, Math.min(Math.max(...R.slice(0, i)), Math.max(...R.slice(i + 1))) - R[i]);
  return d / (b.w || 1);
}
export function createRecognizer(json, textJson) {
  const net = loadModel(json), textNet = textJson && loadModel(textJson), joinedNet = textJson?.joined && loadModel(textJson.joined), cache = new Map(), prepared = new WeakMap();
  let uid = 0;
  const prep = (raw) => {
    if (!prepared.has(raw)) prepared.set(raw, cutCorners(resample(raw.length > 2 ? calm(raw) : raw)).filter((P) => P.length).map((P) => ({ id: ++uid, P, b: box(P), v: verticalRun(P), raw })));
    return prepared.get(raw);
  };
  const near = new Map(), reached = new WeakMap();
  const solid = (t) => !t.v && t.b.w > 0.45 && t.b.w < 1.5 && t.b.h > 0.3 && t.b.h < 1.4 && arc(t.P) > 1.7 * Math.hypot(t.b.w, t.b.h);
  const dist = (a, b) => {
    const d = gapOf(a, b); if (d < 0.6 || d > 1.45) return d;
    const h = a.v ? b : a, t = a.v ? a : b; if (!t.v || !solid(h)) return d;
    // right of the top end or left of the bottom end, where a head belongs
    const top = h.b.cx > t.v.x && Math.abs(h.b.cy - t.v.y0) < 1.3, low = h.b.cx < t.v.x && Math.abs(h.b.cy - t.v.y1) < 1.3;
    return top || low ? 0.55 : d;
  };
  const gapOf = (a, b) => {
    // the part of a stem that was only added to reach its head touches nothing else
    if (a.head && a.head !== b) a = a.from; if (b.head && b.head !== a) b = b.from;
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
    const stems = S.filter((s) => s.v).map((s) => (s.drawn ? { ...s, v: s.drawn, self: s } : s)), beams = [];
    for (const s of S) {
      const { P, b } = s, a = P[0], z = P[P.length - 1], len = Math.hypot(z[0] - a[0], z[1] - a[1]);
      if (b.w < 1.1 || len < 0.85 * arc(P) || Math.abs(z[1] - a[1]) > 0.65 * Math.abs(z[0] - a[0])) continue;
      const yAt = (x) => a[1] + (z[1] - a[1]) * (x - a[0]) / ((z[0] - a[0]) || 1);
      const hit = stems.filter((t) => t !== s && t.v.x > b.x0 - 0.5 && t.v.x < b.x1 + 0.5 && yAt(t.v.x) > t.v.y0 - 1.3 && yAt(t.v.x) < t.v.y1 + 1.3);
      if (hit.length < 2) continue;
      const xs = hit.map((t) => t.v.x); if (Math.max(...xs) - Math.min(...xs) < 0.9) continue;
      // two uprights close together that go on beyond the stroke at both ends: it is a bar of a sharp or a natural
      if (hit.length === 2 && Math.abs(hit[0].v.x - hit[1].v.x) < 1.6 && hit.every((t) => post(t) && yAt(t.v.x) - t.v.y0 > 0.35 && t.v.y1 - yAt(t.v.x) > 0.35) && !S.some((o) => blob(o) && hit.some((t) => gapOf(o, t.self ?? t) < 0.5))) continue;
      const cross = S.filter((t) => t === s || hit.some((h) => (h.self ?? h) === t) || (t.b.x0 > b.x0 - 0.6 && t.b.x1 < b.x1 + 0.6 && dist(t, s) < 1));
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
    // a steep beam between the free ends of two stems on the same side
    for (const s of S) {
      const a = s.P[0], z = s.P[s.P.length - 1], [l, q] = a[0] < z[0] ? [a, z] : [z, a], len = Math.hypot(q[0] - l[0], q[1] - l[1]);
      if (beams.some((b) => b.s === s) || len < 1.6 || Math.abs(q[1] - l[1]) > 1.3 * (q[0] - l[0]) || Math.abs(q[1] - l[1]) < 0.6 * (q[0] - l[0]) || len < 0.88 * arc(calm(s.P, 0.25, 0.25))) continue;
      const at = (p, end) => stems.find((t) => t !== s && t.v.len > 1.3 && Math.hypot(t.v.xAt(t.v[end]) - p[0], t.v[end] - p[1]) < 0.6);
      for (const e of ['y0', 'y1']) { const A = at(l, e), B = at(q, e); if (A && B && A !== B && B.v.x - A.v.x > 1) { beams.push({ s, x0: s.b.x0, x1: s.b.x1, up: e === 'y0' }); break; } }
    }
    // a further beam drawn a little beyond the ends of the stems runs beside the first one
    for (const s of S) {
      if (beams.some((b) => b.s === s) || s.v || s.b.w < 1.6 || arc(calm(s.P, 0.25, 0.25)) > 1.15 * s.b.w * Math.hypot(1, s.b.h / s.b.w) || sag(s.P) > 0.05) continue;
      const slope = (q) => { const a = q.P[0], z = q.P[q.P.length - 1]; return (z[1] - a[1]) / ((z[0] - a[0]) || 1); };
      const b = beams.find((b) => { const d = (s.b.cy - b.s.b.cy) * (b.up ? -1 : 1); return !b.kneed && d > 0.25 && d < 2.2 && Math.min(b.x1, s.b.x1) - Math.max(b.x0, s.b.x0) > 0.7 * Math.max(b.x1 - b.x0, s.b.w) && Math.abs(slope(b.s) - slope(s)) < 0.2; });
      if (b) beams.push({ s, x0: s.b.x0, x1: s.b.x1, up: b.up });
    }
    // a short beam of one note, as in a dotted eighth and a sixteenth: it runs from its stem beside the long beam
    for (const s of S) {
      const a = s.P[0], z = s.P[s.P.length - 1], w = Math.abs(z[0] - a[0]), slope = (z[1] - a[1]) / (z[0] - a[0] || 1); if (beams.some((b) => b.s === s) || s.v || s.b.w < 0.4 || s.b.w > 2 || Math.abs(slope) > 0.7 || arc(calm(s.P, 0.2, 0.2)) > 1.2 * Math.hypot(w, z[1] - a[1])) continue;
      for (const b of beams) {
        const p = b.s.P[0], q = b.s.P[b.s.P.length - 1], m = (q[1] - p[1]) / (q[0] - p[0] || 1), d = (s.b.cy - p[1] - m * (s.b.cx - p[0])) * (b.up ? 1 : -1);
        if (b.kneed || b.stem || d < 0.2 || d > 1.7 || Math.abs(m - slope) > 0.5 || s.b.x0 < b.x0 - 0.5 || s.b.x1 > b.x1 + 0.5) continue;
        const t = stems.filter((t) => t.v.x > b.x0 - 0.5 && t.v.x < b.x1 + 0.5 && t.v.y0 < s.b.cy + 0.2 && t.v.y1 > s.b.cy - 0.2).map((t) => ({ t, d: Math.min(...[a, z].map((e) => Math.abs(e[0] - t.v.xAt(e[1])))) })).sort((f, g) => f.d - g.d)[0];
        if (t && t.d < 0.4) { beams.push({ s, x0: s.b.x0, x1: s.b.x1, up: b.up, stem: t.t.self ?? t.t }); break; }
      }
    }
    // under or over two beams a third line that is evenly bent is a slur
    return beams.filter((b) => {
      const span = beams.filter((o) => o !== b && !o.stem && Math.min(o.x1, b.x1) - Math.max(o.x0, b.x0) > 0.6 * (b.x1 - b.x0));
      return span.length < 2 || !span.every((o) => (b.up ? o.s.b.cy > b.s.b.cy : o.s.b.cy < b.s.b.cy)) || sag(b.s.P) < 0.06;
    });
  }
  /** How far a stem stands beside the ends of a beam. */
  const beside = (b, v) => {
    const away = (x) => Math.max(0, b.x0 - x, x - b.x1), off = away(meets(v, b)); if (!off) return 0;
    // a leaning stem is met where the beam ends, not at its foot
    const P = b.s.P, e = [P[0], P[P.length - 1]].sort((p, q) => Math.abs(p[0] - v.x) - Math.abs(q[0] - v.x))[0]; return e[1] > v.y0 && e[1] < v.y1 ? Math.min(off, away(v.xAt(e[1]))) : off;
  };
  /** Does this beam hold the stem? Beside its ends only where the stem comes close to its height, or where a longer beam next to it does hold the stem. */
  function holds(b, v, beams, stems) {
    const off = beside(b, v), level = b.kneed || Math.min(Math.abs(b.s.b.cy - v.y0), Math.abs(b.s.b.cy - v.y1)) < 2.6; if (!level) return false;
    const P = b.s.P, e = [P[0], P[P.length - 1]].sort((p, q) => Math.abs(p[0] - v.x) - Math.abs(q[0] - v.x))[0], close = b.kneed || off < 0.2 || (e[1] > v.y0 - 0.8 && e[1] < v.y1 + 0.8), wide = b.x1 - b.x0 > 2.5;
    if (close && off < (wide ? 0.9 : 0.5)) return true;
    // a second beam that ends a little too early: its neighbour holds the stem, and it covers all the other notes
    const long = !b.kneed && wide && beams.find((o) => o !== b && !o.stem && !o.kneed && o.up === b.up && beside(o, v) < 0.2 && Math.abs(o.s.b.cy - b.s.b.cy) < 2 && Math.min(o.x1, b.x1) - Math.max(o.x0, b.x0) > 0.6 * (o.x1 - o.x0)); if (!long) return false;
    const next = Math.min(...stems.filter((t) => t.v !== v && beside(long, t.v) < 0.2).map((t) => Math.abs(t.v.x - v.x)));
    const all = stems.every((t) => t.v === v || beside(long, t.v) >= 0.2 || beside(b, t.v) < 0.2);
    return off < (all ? 0.6 : 0.45) * next;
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
        const g = set.map((k) => C[k]); let lp = rate(g), m = -99;
        const held = rate === classify && g.some((t) => t.beamed || (t.onLedger && set.length > 1)); // what hangs on a beam is a note
        // nothing touches a rest or a whole note: what does is part of the same sign
        if (rate === classify && set.length < n && g.some((t) => C.some((o, k) => !set.includes(k) && !(ring(t) && ring(o)) && dist(t, o) < 0.35))) lp = lp.map((v, c) => (c === 1 || (c > 6 && c < 11) ? v - 2 : v));
        for (let c = 1; c <= last; c++) { const v = held && c > 6 && c < 11 ? -99 : held && c > 10 ? lp[c] - 0.7 : lp[c]; if (v > m) m = v; }
        const H = rate === classify ? g.filter(solid) : [], twoHeads = H.length > 1 && Math.max(...H.map((t) => t.b.cx)) - Math.min(...H.map((t) => t.b.cx)) > 0.75;
        const stacked = rate === classify && !g.some((t) => t.v && !ring(t)) && g.filter(ring).length > 1, own = -m + 0.6 + (twoHeads || stacked ? 4 : 0); if (best && own >= best.cost) continue;
        const rest = solve(free.map((f, k) => f && !set.includes(k)));
        if (!best || own + rest.cost < best.cost) best = { cost: own + rest.cost, groups: [{ strokes: g, lp }, ...rest.groups] };
      }
      memo.set(key, best); return best;
    };
    return solve(C.map(() => true)).groups;
  }

  /** one closed turn of the pen: an open head */
  const ring = (t) => { const a = t.P[0], z = t.P[t.P.length - 1], turn = arc(t.P) / (Math.PI / 2 * (t.b.w + t.b.h)); return t.b.w > 0.7 && t.b.w < 2.6 && t.b.h > 0.5 && t.b.h < 2 && turn > 0.8 && turn < 1.5 && Math.hypot(z[0] - a[0], z[1] - a[1]) < 0.35 * (t.b.w + t.b.h); };
  const bare = (t) => t.v && t.v.len > 1.2 && arc(t.P) < 1.3 * Math.hypot(t.b.w, t.b.h);
  const post = (t) => t.v && t.v.len > 1.2 && t.b.w < 0.4 * t.b.h + 0.15 && arc(t.P) < 2.3 * Math.hypot(t.b.w, t.b.h);
  /** A head that stands a little off its stem: draw the stem on to it, so that both are read as one note. */
  function reachHeads(S) {
    const pairs = [], dash = (h) => { const a = h.P[0], z = h.P[h.P.length - 1]; return !h.v && h.b.w > 0.4 && h.b.w < 1.4 && h.b.h > 0.15 && h.b.h < 1.4 && (z[0] - a[0]) * (z[1] - a[1]) < 0; };
    // a stem, or a stem with its flag in one go: then only the end without the flag can have the head
    const tip = (t, y) => [t.P[0], t.P[t.P.length - 1]].some((p) => Math.abs(p[1] - y) < 0.35 && Math.abs(p[0] - t.v.xAt(y)) < 0.35);
    const stems = S.filter((t) => t.v && t.v.len > 1.2 && (bare(t) ? t.b.w < 0.5 * t.b.h : t.v.len > 1.8 && t.v.len > 0.75 * t.b.h && arc(t.P) < 2.2 * t.b.h));
    for (const h of S) {
      const full = blob(h); if (!full && !dash(h) || Math.hypot(h.b.w, h.b.h) < 0.5 || S.some((t) => t !== h && t.v && dist(t, h) < 0.3)) continue;
      for (const t of stems) for (const top of [true, false]) {
        // right of the upper end or left of the lower end, and beyond it
        const y = top ? t.v.y0 : t.v.y1, x = t.v.xAt(y), side = (h.b.cx - x) * (top ? 1 : -1), off = (y - h.b.cy) * (top ? 1 : -1), gap = Math.hypot(Math.max(0, h.b.x0 - x, x - h.b.x1), Math.max(0, h.b.y0 - y, y - h.b.y1));
        if (side < -0.25 || bare(t) && carries(t.P, t.v, !top) || side > (gap < 1.1 ? 2.1 : 1.6) || off < -0.35 || gap > (full ? 1.45 : 0.9) || !full && side < 0.2 || !bare(t) && (side < 0 || !tip(t, y)) || gapOf(t, h) < 0.3) continue;
        // the stem has no other head at either end
        if (S.some((o) => o !== t && o !== h && blob(o, 1.6) && gapOf(o, t) < 0.45 && Math.min(Math.abs(o.b.cy - t.v.y0), Math.abs(o.b.cy - t.v.y1)) < 0.7)) continue;
        pairs.push({ h, t, x, y, gap: gap + (side < 0.1 ? 0.5 : 0) + (full ? 0 : 0.3) });
      }
    }
    pairs.sort((p, q) => p.gap - q.gap);
    const used = new Set(), longer = new Map();
    for (const { h, t, x, y } of pairs) {
      if (used.has(h) || used.has(t)) continue; used.add(h); used.add(t);
      const known = reached.get(t); if (known?.h === h) { longer.set(t, known.long); continue; }
      const more = resample([[x, y], [x, h.b.cy]]), up = t.v.a[1] === y; // drawn from this end?
      const P = up ? [...more.map(([a, b, c, d]) => [a, b, -c, -d]).reverse(), ...t.P] : [...t.P, ...more], long = { ...t, id: ++uid, P, b: box(P), v: verticalRun(P) };
      if (!long.v) continue; long.drawn = t.v; long.head = h; long.from = t; reached.set(t, { h, long }); longer.set(t, long);
    }
    return longer.size ? S.map((t) => longer.get(t) ?? t) : S;
  }
  /** Flags of a note whose head and stem are strokes of their own: every further stroke is one, and so is a tail of the stem stroke. */
  function countFlags(strokes) {
    const heads = strokes.filter((s) => blob(s)), held = (s) => heads.some((h) => gapOf(h, s) < 0.6 && Math.min(Math.abs(h.b.cy - s.v.y0), Math.abs(h.b.cy - s.v.y1)) < 1.2);
    // the stem is the upright with a head at one end; a long steep flag can be longer
    const t = strokes.filter((s) => s.v).sort((p, q) => bare(q) - bare(p) || held(q) - held(p) || q.v.len - p.v.len)[0]; if (!t) return null;
    const ends = heads.filter((h) => Math.min(Math.abs(h.b.cy - t.v.y0), Math.abs(h.b.cy - t.v.y1)) < 1.2 && gapOf(h, t) < 1).sort((p, q) => arc(q.P) / Math.hypot(q.b.w, q.b.h) - arc(p.P) / Math.hypot(p.b.w, p.b.h));
    const h = strokes.includes(t.head) ? t.head : ends[0], line = t.P.slice(t.v.i, t.v.end + 1), off = t.P.filter((p) => !line.some((q) => Math.abs(q[0] - p[0]) < 0.2 && Math.abs(q[1] - p[1]) < 0.2)), tail = off.length && box(off);
    // a stem drawn twice, or in two pieces, has no flag for it
    const again = (s) => s.v && s.P.filter((p) => Math.abs(p[0] - t.v.a[0] - (t.v.b[0] - t.v.a[0]) * (p[1] - t.v.a[1]) / ((t.v.b[1] - t.v.a[1]) || 1)) < 0.3).length > 0.9 * s.P.length;
    // corners cut a stroke into pieces: two pieces of one stroke are one flag
    const apart = (S) => new Set(S.filter((s) => s.raw !== t.raw || !s.raw).map((s) => s.raw ?? s)).size, more = (S) => S.some((s) => s.raw && s.raw === t.raw);
    if (!h) { // head and stem in one stroke, with other strokes at the stem: the end with the most ink has the head, what goes off at the other end is a flag
      const S = strokes.filter((s) => s !== t && !again(s)); if (!S.length || S.some((s) => gapOf(s, t) > 0.5 || Math.hypot(s.b.w, s.b.h) < 0.5)) return null;
      const [up, down] = [true, false].map((top) => { const Q = off.filter((p) => top ? p[1] < (t.v.y0 + t.v.y1) / 2 : p[1] > (t.v.y0 + t.v.y1) / 2), b = Q.length && box(Q); return b && Math.hypot(b.w, b.h) > 0.5 ? { turn: arc(Q) / Math.hypot(b.w, b.h), size: Math.hypot(b.w, b.h) } : { turn: 0, size: 0 }; });
      if (Math.max(up.turn, down.turn) < 1.5 || Math.min(up.turn, down.turn) > 1.35) return null;
      const own = Math.min(up.size, down.size) > 0.75 || more(S) ? 1 : 0;
      return { own, n: own + apart(S), round: 0, joined: true };
    }
    const low = h.b.cy > (t.v.y0 + t.v.y1) / 2, bent = tail && Math.hypot(tail.w, tail.h) > 0.75 && (low ? tail.y0 < t.v.y1 - 0.8 : tail.y1 > t.v.y0 + 0.8) ? 1 : 0;
    const rest = strokes.filter((s) => s !== h && s !== t && !(Math.abs(s.b.cx - h.b.cx) < 0.7 && Math.abs(s.b.cy - h.b.cy) < 0.5) && Math.hypot(s.b.w, s.b.h) > 0.5 && !again(s));
    const own = bent || more(rest) ? 1 : 0;
    return { own, n: own + apart(rest), round: arc(h.P) / (Math.PI / 2 * (h.b.w + h.b.h)), h };
  }
  /** A flag or a bar of a sign: it touches an upright away from a head, and does not lead from one head to another. */
  function partOfSign(s, S) {
    const ends = [s.P[0], s.P[s.P.length - 1]], posts = S.filter((t) => t !== s && t.v && gapOf(s, t) < 0.2); if (!posts.length || s.b.w > 3.4) return false;
    // ink of a head near a point: bent or level ink that is not the stroke itself
    const headAt = (e) => S.some((t) => { if (t === s || t.b.x0 > e[0] + 1.2 || t.b.x1 < e[0] - 1.2) return false; const Q = t.P.filter((p) => Math.abs(p[3]) < 0.8 && Math.hypot(p[0] - e[0], p[1] - e[1]) < 1.1), q = Q.length && box(Q); return Q.length > 16 && q.w > 0.35 && arc(Q) > 1.3 * Math.hypot(q.w, q.h); });
    if (headAt(ends[0]) && headAt(ends[1])) return false;
    return posts.some((t) => {
      const y = s.P.reduce((a, p) => { const d = Math.abs(p[0] - t.v.xAt(p[1])); return d < a.d ? { d, y: p[1] } : a; }, { d: 9, y: 0 }).y;
      return y > t.v.y0 - 0.5 && y < t.v.y1 + 0.5 && !headAt([t.v.xAt(y), y]);
    });
  }
  /** Sharps: two uprights without heads, both crossed by two level strokes. Their bars are no beams, ties or ledger lines. */
  function findSharps(S) {
    const found = [], used = new Set(), level = S.filter((s) => !s.v && s.b.w > 0.5 && s.b.w < 3.4 && s.b.h < 0.75 * s.b.w && arc(s.P) < 2.4 * s.b.w), posts = S.filter((t) => t.v && t.v.len > 1.2 && t.b.h < 6 && t.b.w < 0.6 * t.b.h + 0.15 && arc(t.P) < 2.3 * Math.hypot(t.b.w, t.b.h));
    for (const a of posts) for (const b of posts) {
      const apart = b.v.x - a.v.x; if (a === b || used.has(a) || used.has(b) || apart < 0.12 || apart > 1.7 || Math.min(a.v.y1, b.v.y1) - Math.max(a.v.y0, b.v.y0) < 0.5 * Math.min(a.v.len, b.v.len)) continue;
      const bars = level.filter((s) => !used.has(s) && gapOf(s, a) < 0.2 && gapOf(s, b) < 0.2 && s.b.x0 < a.v.xAt(s.b.cy) + 0.15 && s.b.x1 > b.v.xAt(s.b.cy) - 0.1);
      if (bars.length !== 2) continue;
      const ys = bars.map((s) => s.b.cy), hi = Math.min(...ys), lo = Math.max(...ys); if (lo - hi < 0.25) continue;
      // stems of beamed notes end at the beam; the uprights of a sharp go on at both ends
      if (hi - Math.min(a.v.y0, b.v.y0) < 0.25 || Math.max(a.v.y1, b.v.y1) - lo < 0.25) continue;
      if (S.some((o) => blob(o) && [a, b].some((t) => gapOf(o, t) < 0.3 && Math.min(Math.abs(o.b.cy - t.v.y0), Math.abs(o.b.cy - t.v.y1)) < 0.5))) continue;
      const strokes = [a, b, ...bars]; if (bars.some((s) => arc(s.P) > 1.6 * s.b.w) && classify(strokes)[11] < -1.5) continue;
      const lp = new Array(17).fill(-9); lp[11] = 0; strokes.forEach((t) => used.add(t)); found.push({ strokes, lp });
    }
    return found;
  }

  /** strokes of one bar -> events. capacity in 64ths; complete = the writer has moved on. */
  function readBar(rawStrokes, { capacity = 64, complete = false, printed = [] } = {}) {
    const chords = textNet ? readChords(rawStrokes, printed) : [], asText = new Set(chords.flatMap((c) => c.raws));
    let S = rawStrokes.filter((q) => !asText.has(q)).flatMap(prep);
    S = reachHeads(S);
    const sharps = findSharps(S), inSharp = new Set(sharps.flatMap((g) => g.strokes)); S = S.filter((s) => !inSharp.has(s));
    const isFlag = (s, S) => {
      // a ledger line lies between the staff and a head, or runs through it; a flag has its head on the staff's side
      const near = S.filter((t) => t !== s && t.v && t.v.len > 1.9).sort((p, q) => gapOf(s, p) - gapOf(s, q))[0]; if (!near || gapOf(s, near) > 0.35) return false;
      const up = s.b.cy < 2, end = [near.v.xAt(up ? near.v.y1 : near.v.y0), up ? near.v.y1 : near.v.y0];
      const ink = (keep, least) => S.some((t) => { if (t === s) return false; const Q = t.P.filter((p) => Math.abs(p[3]) < 0.9 && keep(p)), q = Q.length && box(Q); return Q.length > 9 && q.w > 0.35 && arc(Q) > least * Math.hypot(q.w, q.h); });
      return Math.abs(end[1] - s.b.cy) > 1 && ink((p) => Math.hypot(p[0] - end[0], p[1] - end[1]) < 1.4 && (p[0] - end[0]) * (up ? -1 : 1) > 0, 0.9)
        && !ink((p) => p[0] > s.b.x0 - 0.5 && p[0] < s.b.x1 + 0.5 && (up ? p[1] < s.b.cy + 0.6 : p[1] > s.b.cy - 0.6), 1.8);
    };
    // a dash that rises beside the free end of a stem is its head
    const dashHead = (s) => { const a = s.P[0], z = s.P[s.P.length - 1], w = z[0] - a[0], h = a[1] - z[1]; if (h / w < 0.3 || s.b.w > 1.4 || S.some((t) => t !== s && !t.v && gapOf(t, s) < 0.3)) return false;
      return S.some((t) => t.v && t.v.len > 1.3 && !carries(t.P, t.v, true) && !carries(t.P, t.v, false) && [true, false].some((top) => { const y = top ? t.v.y0 : t.v.y1, x = t.v.xAt(y), side = (s.b.cx - x) * (top ? 1 : -1), off = (y - s.b.cy) * (top ? 1 : -1); return side > 0.15 && side < 1.5 && off > -0.4 && off < 1; })); };
    // short level strokes on a ledger position outside the staff are ledger lines
    const ledger = S.filter((s) => s.b.w > 0.7 && s.b.w < 3 && s.b.h < 0.45 && (s.b.cy < -0.6 || s.b.cy > 4.6) && Math.abs(s.b.cy - Math.round(s.b.cy)) < 0.4 && arc(s.P) < s.b.w * 1.3 && !isFlag(s, S) && !dashHead(s));
    // a line drawn right through a head outside the staff is its ledger line, also when it sits between two positions
    for (const s of S) if (!ledger.includes(s) && s.b.w > 0.7 && s.b.w < 3 && s.b.h < 0.45 && (s.b.cy < -0.6 || s.b.cy > 4.6) && arc(s.P) < s.b.w * 1.3 && S.some((t) => t !== s && t.b.h > 0.5 && t.b.h < 2 && t.b.w > 0.5 && t.b.w < 2 && arc(t.P) > 1.8 * Math.hypot(t.b.w, t.b.h) && s.b.cy > t.b.y0 && s.b.cy < t.b.y1 && s.b.x0 < t.b.x0 + 0.2 && s.b.x1 > t.b.x1 - 0.2 && s.b.w < t.b.w + 1.6)) ledger.push(s);
    // the same with a head that was drawn as one long slanted stroke, with a stem at its end
    for (const s of S) if (!ledger.includes(s) && s.b.w > 0.7 && s.b.w < 2.2 && s.b.h < 0.45 && (s.b.cy < -0.6 || s.b.cy > 4.6) && arc(s.P) < s.b.w * 1.3) {
      const slanted = (t) => { const a = t.P[0], z = t.P[t.P.length - 1], w = Math.abs(z[0] - a[0]), h = Math.abs(z[1] - a[1]); return t !== s && (z[0] - a[0]) * (z[1] - a[1]) < 0 && w > 0.35 * h && w < 2 * h && Math.hypot(w, h) > 1.2 && Math.hypot(w, h) < 2.8 && t.b.y0 < s.b.cy && t.b.y1 > s.b.cy && t.b.cx > s.b.x0 && t.b.cx < s.b.x1 && S.some((o) => o !== t && o.v && [a, z].some((e) => Math.hypot(e[0] - o.v.a[0], e[1] - o.v.a[1]) < 0.6)); };
      if (S.some(slanted)) ledger.push(s);
    }
    let beams = findBeams(S);
    const beamSet = new Set(beams.map((b) => b.s));
    S = S.filter((s) => !beamSet.has(s) && !ledger.includes(s));
    // tie or slur: one open, evenly bent stroke, clearly wider than a head
    const arcs = S.filter(({ P, b, v }) => {
      const a = P[0], z = P[P.length - 1], w = Math.abs(z[0] - a[0]), len = Math.hypot(w, z[1] - a[1]); if (b.w < 1.9 || w < 0.8 * b.w || b.h > 0.75 * b.w || Math.abs(z[1] - a[1]) > 0.45 * w) return false;
      const off = P.map((p) => ((z[0] - a[0]) * (p[1] - a[1]) - (z[1] - a[1]) * (p[0] - a[0])) / len * Math.sign(z[0] - a[0])), hi = Math.max(...off), lo = -Math.min(...off);
      return Math.max(hi, lo) > Math.min(0.3, 0.065 * len) && Math.min(hi, lo) < 0.25 * Math.max(hi, lo) && arc(P) < 2 * len;
    }).filter((s) => !partOfSign(s, S));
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
    const left = new Set(S), groups = [...sharps];
    // hasty beamed groups: heads stand well away from their stems. As many heads as bare stems: pair them in order
    for (const m of beams) {
      const a = m.s.P[0], z = m.s.P[m.s.P.length - 1], at = (x) => a[1] + (z[1] - a[1]) * Math.min(1, Math.max(0, (x - a[0]) / ((z[0] - a[0]) || 1)));
      if (m.kneed) continue;
      const stems = [...left].filter((t) => t.v && arc(t.P) < 1.25 * Math.hypot(t.b.w, t.b.h) && meets(t.v, m) > m.x0 - 0.5 && meets(t.v, m) < m.x1 + 0.5 && Math.abs(at(meets(t.v, m)) - (m.up ? t.v.y0 : t.v.y1)) < (meets(t.v, m) > m.x0 && meets(t.v, m) < m.x1 ? 2 : 1.5)).sort((p, q) => p.v.x - q.v.x);
      if (stems.length < 2) continue;
      const foot = (t) => { const y = m.up ? t.v.y1 : t.v.y0; return [t.v.xAt(y), y]; }, feet = stems.map(foot);
      // a single quick dash that rises to the right is a head as well
      const dash = (t) => { const a = t.P[0], z = t.P[t.P.length - 1]; return t.b.w > 0.25 && (z[0] - a[0]) * (z[1] - a[1]) < 0; };
      const blob = (t) => !t.v && t.b.w < 1.5 && t.b.h < 1.4 && (dash(t) || (t.b.w > 0.4 && t.b.h > 0.15 && arc(t.P) > 1.1 * Math.hypot(t.b.w, t.b.h)));
      const heads = [...left].filter((t) => blob(t) && t.b.cx > feet[0][0] - 3 && t.b.cx < feet[feet.length - 1][0] + 3 && Math.min(...feet.map((f) => Math.abs(f[1] - t.b.cy))) < 2).sort((p, q) => p.b.cx - q.b.cx);
      // two strokes on the same spot are one head
      for (let i = 1; i < heads.length; i++) { const p = heads[i - 1], q = heads[i]; if (heads.length > stems.length && Math.hypot(p.b.cx - q.b.cx, p.b.cy - q.b.cy) < 0.5 && dist(p, q) < 0.25) heads.splice(arc(p.P) < arc(q.P) ? i - 1 : i, 1), i--; }
      if (heads.length !== stems.length) continue;
      // a head that has a stem of its own elsewhere, or a stem that already carries something, belongs to an ordinary note
      const others = [...left].filter((t) => !stems.includes(t) && !heads.includes(t));
      if (heads.some((h) => others.some((t) => t.v && dist(t, h) < 0.45)) || stems.some((t) => others.some((o) => dist(o, t) < 0.3))) continue;
      const gap = heads.map((h, i) => Math.min(...h.P.map((p) => Math.hypot(p[0] - feet[i][0], p[1] - feet[i][1]))));
      if (Math.max(...gap) > 2.7) continue;
      heads.forEach((h, i) => { const lp = new Array(17).fill(-9); lp[3] = 0; stems[i].beamed = true; left.delete(h); left.delete(stems[i]); const more = [...left].filter((t) => !t.v && dist(t, h) < 0.2 && t.b.h < 1.4 && t.b.w < 1.5); more.forEach((t) => left.delete(t)); groups.push({ strokes: [stems[i], h, ...more], lp, known: { x: h.b.cx, y: h.b.cy, stemUp: m.up, stem: stems[i].v } }); });
    }
    // a chord of dashes: heads above each other along one stem, clear of its free end
    for (const t of [...left]) {
      if (!t.v || t.v.len < 2 || !bare(t)) continue;
      const rising = (h) => { const a = h.P[0], z = h.P[h.P.length - 1]; return (z[0] - a[0]) * (z[1] - a[1]) < 0 && Math.hypot(z[0] - a[0], z[1] - a[1]) > 0.7 * arc(h.P); };
      const at = [...left].filter((h) => h !== t && !h.v && dist(h, t) < 0.6), H = at.filter((h) => h.b.w > 0.45 && h.b.w < 1.5 && h.b.h < 1.1 && rising(h) && h.b.cy > t.v.y0 - 0.7 && h.b.cy < t.v.y1 + 0.7).sort((p, q) => p.b.cy - q.b.cy);
      if (H.length < 2 || H.some((h, i) => i && (h.b.cy - H[i - 1].b.cy < 0.35 || Math.abs(h.b.cx - H[i - 1].b.cx) > 1.4)) || H.some((h) => [...left].some((o) => o !== t && !H.includes(o) && dist(o, h) < 0.25))) continue;
      const room = [H[0].b.cy - t.v.y0, t.v.y1 - H[H.length - 1].b.cy], up = room[0] > room[1]; if (Math.max(...room) < 1.5 || Math.min(...room) > 0.8) continue; // up: the free end is the upper one
      const main = up ? H[H.length - 1] : H[0], side = (main.b.cx - t.v.xAt(main.b.cy)) * (up ? -1 : 1); if (side < -0.2) continue;
      const free = up ? t.v.y0 : t.v.y1, flags = at.filter((h) => !H.includes(h)); if (flags.length > 3 || flags.some((h) => Math.min(Math.abs(h.b.y0 - free), Math.abs(h.b.y1 - free)) > 1.3)) continue;
      const lp = new Array(17).fill(-9); lp[3 + (t.beamed ? 0 : flags.length)] = 0; [t, ...H, ...flags].forEach((o) => left.delete(o));
      groups.push({ strokes: [t, main, ...flags], lp, chord: H.filter((h) => h !== main), known: { x: main.b.cx, y: main.b.cy, stemUp: up, stem: t.v } });
    }
    // a tiny mark that touches nothing is a dot, whatever stands close to it
    for (const t of [...left]) if (Math.hypot(t.b.w, t.b.h) < 0.45 && ![...left].some((o) => o !== t && dist(o, t) < 0.2) && [...left, ...groups.flatMap((g) => g.strokes)].some((o) => o !== t && o.b.cx < t.b.cx - 0.4 && t.b.cx - o.b.cx < 3)) { const lp = new Array(17).fill(-9); lp[14] = 0; left.delete(t); groups.push({ strokes: [t], lp }); }
    while (left.size) {
      const C = [left.values().next().value]; left.delete(C[0]);
      for (let i = 0; i < C.length; i++) for (const t of [...left]) if (dist(C[i], t) < LINK) { C.push(t); left.delete(t); }
      groups.push(...split(C));
    }
    // a flag that begins at the free end of a stem or hangs loose beside it; high above or below the staff it cannot be a rest
    for (const r of groups.slice()) {
      const c = bestSymbol(r.lp), b = r.strokes[0].b; const a = r.strokes[0].P[0]; if (c < 7 || c > 13 || r.strokes.length > 1) continue;
      const host = groups.find((g) => { const k = bestSymbol(g.lp); if (g === r || k < 3 || k > 5 || g.strokes.some((t) => t.beamed)) return false; const h = findHead(g.strokes, k); if (!h.stem || h.weak) return false; const y = h.stemUp ? h.stem.y0 : h.stem.y1, x = h.stem.xAt(y); if (Math.hypot(a[0] - x, a[1] - y) < (c > 10 ? 0.35 : 0.6) && b.cx > x) return true; return c < 11 && Math.abs(b.cy - 2) > 1.2 && b.x0 > x - 0.3 && b.x0 < x + 1.1 && Math.abs((h.stemUp ? b.y0 : b.y1) - y) < 1.1; });
      if (!host) continue;
      host.strokes = [...host.strokes, ...r.strokes]; host.lp = classify(host.strokes); groups.splice(groups.indexOf(r), 1);
    }
    // an augmentation dot that was swallowed by its note: small, loose, right of the head, level with it
    for (const g of groups.slice()) {
      const c = bestSymbol(g.lp); if (!isNote(c) || g.strokes.length < 2) continue;
      for (const d of g.strokes) {
        if (d.b.w > (d.b.h < 0.45 ? 1.1 : 0.8) || d.b.h > 0.8 || g.strokes.some((t) => t.head === d)) continue;
        const rest = g.strokes.filter((t) => t !== d), lp = classify(rest), rc = bestSymbol(lp);
        if (!isNote(rc) || lp[rc] < -1.6) continue;
        const h = findHead(rest, rc), beamed = beams.some((b) => rest.some((t) => t.v && t.v.x > b.x0 - 0.5 && t.v.x < b.x1 + 0.5));
        if (h.weak || d.b.cx - h.x < 0.6 || Math.abs(d.b.cy - h.y) > 0.85 || (beamed && d.b.cx - h.x < 0.8) || Math.min(...rest.map((t) => dist(t, d))) < 0.15) continue;
        g.strokes = rest; g.lp = lp; const dl = new Array(17).fill(-9); dl[14] = 0; groups.push({ strokes: [d], lp: dl }); break;
      }
    }
    // an accidental in one stroke that was swallowed the same way: left of the head and level with it
    for (const g of groups.slice()) {
      if (g.strokes.length < 3 || !isNote(bestSymbol(g.lp))) continue;
      for (const d of g.strokes) {
        if (d.b.h < 1.1 || d.b.w > 1.8 || blob(d) || g.strokes.some((t) => t.head === d)) continue;
        const rest = g.strokes.filter((t) => t !== d), sign = classify([d]); if (Math.max(sign[12], sign[13]) < -0.5 || !rest.some((t) => t.v)) continue;
        const lp = classify(rest), rc = bestSymbol(lp); if (!isNote(rc) || lp[rc] < -1.6) continue;
        // behind the head it belongs to the next note
        const h = findHead(rest, rc), behind = d.b.x0 - h.x > 0.3 && lp[rc] > -0.7 && Math.max(sign[12], sign[13]) > -0.25; if (h.weak || !behind && (h.x - d.b.cx < 0.5 || Math.abs(d.b.y1 - 0.5 - h.y) > 1.2)) continue;
        g.strokes = rest; g.lp = lp; groups.push({ strokes: [d], lp: sign }); break;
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
      let lp = g.lp; const f = isNote(bestSymbol(lp)) && countFlags(g.strokes);
      if (f) {
        // the strokes say how many flags there are, and an open head is one turn of the pen; the network only leans one way
        const ring = f.round > 0.95 && f.round < 1.45 && f.h.b.w > 1.15 && enclosed(f.h.P) > 0.4, full = f.round > 1.6;
        const was = lp[bestSymbol(lp)]; lp = lp.map((v, c) => (c === 1 ? v - 4 : c < 1 || c > 6 ? v : f.n === 0 ? v - (c > 3 ? (f.joined ? 1 : 4) : (c === 3 ? ring : full) ? 4 : 0) : v - (c < 4 ? 4 : c - 3 === Math.min(3, f.n) ? 0 : f.joined && c - 3 > f.n ? 1 : (c - 3 > f.n ? 3 : 4) / (f.own ? 2 : 1))));
        const up = was - Math.max(...lp.slice(1, 7)); lp = lp.map((v, c) => (c > 0 && c < 7 ? v + up : v));
      }
      // a head drawn as a single dash encloses nothing: it is no half note
      const loose = g.strokes.filter((t) => !t.v); if (loose.length === 1 && g.strokes.length > 1) { const [t] = loose, a = t.P[0], z = t.P[t.P.length - 1]; if (Math.hypot(z[0] - a[0], z[1] - a[1]) > 0.8 * arc(t.P) && lp[3] > -4) lp = lp.map((v, c) => (c === 2 ? Math.min(v, lp[3] - 3) : v)); }
      for (let c = 1; c <= 14; c++) if (!g.strokes.some((t) => t.beamed) || c < 7 || c > 10) alts.push([c, lp[c]]);
      // a head on its ledger line with a stem is a note, whatever its shape looks like to the network
      if (g.strokes.some((t) => t.onLedger) && g.strokes.some((t) => t.v)) { const N = alts.filter(([c]) => isNote(c)), up = Math.max(0, Math.log(0.7) - Math.max(...N.map((a) => a[1]))); alts.splice(0, alts.length, ...N.map(([c, l]) => [c, l + up])); }
      alts.sort((p, q) => q[1] - p[1]);
      const extra = g.chord?.map((t) => ({ x: t.b.cx, y: t.b.cy }));
      return { ...g, b, alts, extra, c: alts[0][0], p: Math.exp(alts[0][1]) };
    });
    // a bare line that no reading explains is no note, unless this writer draws the notes without heads: it stays unread
    const line = (it) => isNote(it.c) && it.p < 0.1 && !it.known && it.strokes.length === 1 && it.b.w + it.b.h > 1.6 && arc(it.strokes[0].P) < 1.25 * Math.hypot(it.b.w, it.b.h), bareLines = items.filter(line);
    if (bareLines.length) { const N = items.filter((it) => isNote(it.c)), clear = N.filter((it) => it.p > 0.6 && !findHead(it.strokes, it.c).weak); items = items.filter((it) => !bareLines.includes(it) || (it.b.h > 0.5 * it.b.w && clear.length < 0.6 * N.length)); }
    // what stands around a sign tells a dot, a rest and an accidental apart
    const heads = items.filter((it) => isNote(it.c)).map((it) => { const h = it.known ?? findHead(it.strokes, it.c); return { it, x: h.x, ys: [h.y, ...(it.extra ?? []).map((e) => e.y)] }; });
    const rename = (it, from, to) => { const best = it.alts.filter(([c]) => c >= from && c <= to); it.alts = [...best, ...it.alts.filter((a) => !best.includes(a))]; it.c = best[0][0]; it.p = Math.exp(best[0][1]); };
    for (const it of items) {
      const { b, c } = it, level = (h, y, d) => h.ys.some((v) => Math.abs(v - y) < d);
      if (c === 10 && b.w < 2.1 && b.h < 1.1 && (Math.abs(b.cy - 1.5) > 0.75 || b.w < 1.1) && heads.some((h) => b.cx - h.x > 0.8 && b.x0 - h.x < 2 && level(h, b.cy, 0.6))) rename(it, 14, 14);
      const next = heads.filter((h) => h.x > b.cx).sort((p, q) => p.x - q.x)[0], alt = (from, to) => Math.max(...it.alts.filter(([k]) => k >= from && k <= to).map((a) => a[1]));
      // an accidental stands before a head, at its height
      if (c > 10 && c < 14 && b.h > 1.2 && Math.abs(b.cy - 2) < 1.2 && !(next && next.x - b.x1 < 2.8 && level(next, c === 12 ? b.y1 - 0.5 : b.cy, 1.4)) && alt(7, 9) > -7) rename(it, 7, 9);
      // a rest stands in the middle of the staff
      else if (c > 6 && c < 10 && Math.abs(b.cy - 2) > 0.75 && next && next.x - b.x1 < 1.6 && level(next, b.cy, 0.75) && alt(11, 13) > it.alts[0][1] - 5) rename(it, 11, 13);
    }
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
    const posts = items.filter((it) => isNote(it.c)).flatMap((it) => it.strokes.filter((t) => t.v && t.v.len > 1));
    const events = [...stemmed].map(([s, t]) => {
      const mine = beams.filter((b) => meets(t.v, b) > b.x0 - 0.6 && meets(t.v, b) < b.x1 + 0.6 && Math.min(Math.abs(b.s.b.cy - t.v.y0), Math.abs(b.s.b.cy - t.v.y1)) < 2.6); mine.forEach((b) => (b.used = true)); const up = t.b.cy < s.b.cy;
      return { type: 'slash', strokes: [s, t], b: s.b, x: s.b.cx, conf: 1, dots: 0, options: [[16 >> mine.length, 0]], base: 16 >> mine.length, beams: mine, stem: up ? 'up' : 'down', stemUp: up, heads: [{ x: s.b.cx, y: 2 }] };
    }).concat(slashes.map((s) => ({ type: 'slash', strokes: [s], b: s.b, x: s.b.cx, conf: 1, dots: 0, options: [[16, 0]], base: 16, beams: [], heads: [{ x: s.b.cx, y: 2 }] }))), marks = [];
    for (const it of items) {
      if (it.c >= 11 && it.c <= 14) { marks.push(it); continue; }
      const e = { strokes: [...it.strokes, ...(it.chord ?? [])], b: it.b, conf: it.p, dots: 0, options: [] };
      if (isNote(it.c)) {
        let stem = null; for (const s of it.strokes) if (s.v && (!stem || s.v.len > stem.len)) stem = s.v;
        let mine = stem ? beams.filter((b) => b.stem ? it.strokes.includes(b.stem) : holds(b, stem, beams, posts)) : [];
        // beams at both ends belong to two groups: the stem hangs on those that reach it
        if (mine.some((b) => b.up) && mine.some((b) => !b.up) && !mine.some((b) => b.kneed)) { const side = mine.reduce((p, q) => (beside(q, stem) < beside(p, stem) ? q : p)).up; mine = mine.filter((b) => b.up === side); }
        const beamTop = mine.length && (mine[0].kneed ? (Math.abs(stem.x - mine[0].x0) < Math.abs(stem.x - mine[0].x1)) === mine[0].up : mine[0].up);
        const head = it.known ?? findHead(it.strokes, it.c, mine.length ? (beamTop ? 'top' : 'bottom') : null);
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
      if (h.accidental) marks.clash = true;
      h.accidental = { 11: 'sharp', 12: 'flat', 13: 'natural' }[m.c]; host.strokes = [...host.strokes, ...m.strokes];
    }
    for (const e of events) if (e.heads) for (const h of e.heads) h.pos = e.type === 'note' ? posOf(h, ledger) : Math.round(h.y * 2);
    // half spaces below the top line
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
      const full = hit && hit.cost < (sum0 > capacity || complete ? 5 : 1.5);
      // no full bar, and it stops between two eighths: a lone flagged note is far more often an eighth than a sixteenth
      const even = !full && sum0 < capacity && sum0 % 8 ? [...T].filter(([t]) => t % 8 === 0).map((q) => q[1]).sort((p, q) => p.cost - q.cost)[0] : null;
      if (even && even.cost < 2) events.forEach((e, i) => { if (e.base !== even.pick[i]) { e.base = even.pick[i]; e.corrected = true; } });
      if (full) { events.forEach((e, i) => { if (e.base !== hit.pick[i]) { e.base = hit.pick[i]; e.corrected = true; } }); fixed = true; }
    }
    // the bar stays short although a reading nearly as good would fill it, or one head has two accidentals: somebody should have a look
    let unsure = Boolean(marks.clash);
    if (!unsure && events.length && total() < capacity) {
      let T = new Map([[0, 0]]);
      for (const e of events) { const N = new Map(); for (const [t, cost] of T) for (const [v, c] of e.options) { const k = t + len(v, e); if (k <= capacity && (N.get(k) ?? 99) > cost + c) N.set(k, cost + c); } T = N; }
      unsure = (T.get(capacity) ?? 99) < 3;
    }
    return { events, unsure, total: total(), capacity, fixed, ledger, beams, ties, chords };
  }

  const rater = (net) => { const known = new Map(); return (g) => {
    const key = g.map((s) => s.id).sort((a, b) => a - b).join(); if (known.has(key)) return known.get(key);
    const raw = g.map((s) => s.whole), b = box(raw.flat()), k = 4.4 / Math.max(b.w, b.h, 0.05), lp = net(raw.flatMap((q) => resample(q.map((p) => [p[0] * k, p[1] * k])))); known.set(key, lp); return lp;
  }; };
  const rateText = rater(textNet), rateJoined = joinedNet && rater(joinedNet);
  const looseStroke = new WeakMap();
  const loose = (raw) => { if (!looseStroke.has(raw)) { const whole = calm(raw, 0.08, 0.06), P = resample(whole); looseStroke.set(raw, { id: ++uid, P, whole, b: box(P), v: null, raw }); } return looseStroke.get(raw); };
  // strokes of one letter lie over each other; only an upright may stand at the side
  const sameLetter = (a, b) => { const over = Math.min(a.b.x1, b.b.x1) - Math.max(a.b.x0, b.b.x0), thin = (t) => t.b.w < 0.4 * t.b.h && t.b.h > 1; return over > 0.3 * Math.min(a.b.w, b.b.w) || ((thin(a) || thin(b)) && over > -0.35); };
  /** Finds the letters and what they spell in one go: a stroke belongs to the letter that makes a chord symbol. */
  function spell(w, after) {
    const C = w.slice().sort((a, b) => a.b.x0 - b.b.x0), n = C.length, link = 0.45 * Math.min(1.6, Math.max(1, box(C.flatMap((s) => s.P)).h / 2.6));
    const dot = (a, b) => a.b.w < 0.4 && a.b.h < 0.4 && a.b.y1 < b.b.y0 + 0.1 && b.b.y0 - a.b.y1 < 0.8 && a.b.cx > b.b.x0 - 0.4 && a.b.cx < b.b.x1 + 0.4; // over an i or a j
    const adj = C.map((a) => C.map((b) => a !== b && ((dist(a, b) < link && sameLetter(a, b)) || dot(a, b) || dot(b, a))));
    const letters = new Map(); // first stroke -> what it can be a part of
    const lettersAt = (i) => {
      if (letters.has(i)) return letters.get(i);
      const sets = [], seen = new Set();
      const grow = (set) => {
        const key = set.slice().sort((a, b) => a - b).join(); if (seen.has(key)) return; seen.add(key);
        const g = set.map((k) => C[k]), b = box(g.flatMap((s) => [[s.b.x0, s.b.y0], [s.b.x1, s.b.y1]])); if (set.length > 1 && (b.w > 4 || b.h > 6)) return;
        const lp = rateText(g), costs = {}; TEXT.forEach((c, k) => { if (c && k < lp.length) costs[c] = Math.min(costs[c] ?? 99, -lp[k]); });
        if (costs.D < costs.B && costs.B < 4 && notch(g) > 0.07) [costs.B, costs.D] = [costs.D, costs.B];
        costs['7'] = Math.min(costs['7'], costs['2'] + 0.8, costs['1'] + 2.5); // a seven with a bar through it, drawn in one go, looks like a two
        for (const [c, d, more] of ALIKE) costs[c] = Math.min(costs[c], (costs[d] ?? 99) + more);
        if (rateJoined && b.w > 0.5) { const word = rateJoined(g); JOINED.forEach((c, k) => { if (c) costs[c] = 0.3 - word[k]; }); }
        const signs = Object.entries(costs).filter(([, v]) => v < 9); if (set.length === 1) signs.push(['11', costs.m + 0.8]);
        sets.push({ mask: set.reduce((m, k) => m | (1 << k), 0), size: set.length, signs, b });
        if (set.length < 4) for (let j = i + 1; j < n; j++) if (!set.includes(j) && set.some((k) => adj[k][j])) grow([...set, j]);
      };
      grow([i]); letters.set(i, sets); return sets;
    };
    // the ring of a diminished chord is small, a triangle is not; M7 and m7 have nearly the same shape: a capital is as high as the figure behind it, a small letter is not, or it begins lower
    const tall = (s, c, h, top) => (c.length > 1 && c !== '11' ? 0 : c === 'o' && s.n <= 2 ? Math.min(2, 5 * Math.max(0, h / (s.root ?? h) - 0.55)) : /\d/.test(c) && /m$/i.test(s.t) ? Math.min(1.5, Math.max(0, s.t.endsWith('M') ? 3 * (0.9 - s.h / h) + 2 * Math.max(0, (s.box.y0 - top) / h - 0.3) : 3 * (s.h / h - 0.85))) : c === '/' || (LETTER.test(c) && s.t.endsWith('/')) ? Math.min(2, 4 * Math.max(0, 0.65 - h / (s.root ?? h))) * (s.t.endsWith('6') ? 0.3 : 1) : 0);
    const steps = Array.from({ length: n + 1 }, () => new Map()), put = (k, s) => { const key = s.mask + s.t + (s.adds ? '+' : '') + s.before.length, old = steps[k].get(key); if (!old || old.cost > s.cost) steps[k].set(key, s); };
    put(0, { mask: 0, t: '', cost: 0, n: 0, at: START, before: [] }); if (after) put(0, { mask: 0, t: '', cost: 0, n: 0, at: after, adds: true, before: [] });
    for (let k = 0; k < n; k++) for (const s of [...steps[k].values()].sort((p, q) => p.cost - q.cost).slice(0, 80)) {
      let i = 0; while (s.mask & (1 << i)) i++;
      const whole = s.n && endCost(s.at); // the next symbol of a full bar may begin close behind this one
      for (const g of lettersAt(i)) if (!(s.mask & g.mask)) {
        // letters stand side by side: two that share their place are more likely parts of one
        const over = s.box ? 3 * Math.max(0, (Math.min(s.box.x1, g.b.x1) - Math.max(s.box.x0, g.b.x0)) / Math.max(0.3, Math.min(s.box.w, g.b.w)) - 0.4) : 0;
        for (const [c, cost] of g.signs) {
          if (s.n && whole !== null && LETTER.test(c) && g.b.x0 - s.right > 0.4) put(k + g.size, { mask: s.mask | g.mask, t: c, cost: s.cost + whole + cost + 2.1, n: 1, at: step(START, c), root: g.b.h, h: g.b.h, box: g.b, right: g.b.x1, before: [...s.before, { t: s.t, n: s.n, cost: s.cost + whole, mask: s.mask, adds: s.adds }] });
          let at = s.at; for (const one of c) at = at && step(at, one); if (!at) continue;
          put(k + g.size, { mask: s.mask | g.mask, t: s.t + c, cost: s.cost + cost + 0.6 + tall(s, c, g.b.h, g.b.y0) + over, n: s.n + 1, at, adds: s.adds, h: g.b.h, root: s.root ?? g.b.h, box: g.b, right: Math.max(s.right ?? -99, g.b.x1), before: s.before });
        }
      }
    }
    let best = null; for (const s of steps[n].values()) { const end = s.n ? endCost(s.at) : null; if (end !== null && (!best || s.cost + end < best.cost)) best = { ...s, cost: s.cost + end }; }
    if (!best) return [];
    let cost = 0, mask = 0;
    return [...best.before, best].map((q) => { const own = q.mask & ~mask, hit = { t: q.t, n: q.n, adds: q.adds, cost: q.cost - cost - 0.6 * q.n, w: C.filter((_, k) => own & (1 << k)) }; cost = q.cost; mask = q.mask; return hit; });
  }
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
    const low = all.filter((s) => s.b.y1 >= -0.75 && s.b.y1 < -0.1 && s.b.h < 3.4).sort((a, b) => b.b.h - a.b.h), hung = new Set(), deep = new Set();
    const join = (w, q) => { w.push(...q); words.splice(words.indexOf(q), 1); };
    const gather = (w, s) => { for (const q of words.filter((o) => o !== w && o.some((t) => beside(s, t, 1.5) && (Math.min(s.b.y1, t.b.y1) - Math.max(s.b.y0, t.b.y0) > 0.3 || (t.b.h < 0.5 && t.b.cy > s.b.y0 - 0.5 && t.b.cy < s.b.y1))))) join(w, q); };
    for (let more = true; more;) {
      more = false;
      for (const s of low) if (!hung.has(s)) {
        const w = words.find((q) => q.some((t) => beside(s, t, 1.3) && (Math.min(s.b.y1, t.b.y1) - Math.max(s.b.y0, t.b.y0) > 0.3 || (hung.has(t) && s.b.h < 0.5 && s.b.w < 2 && beside(s, t, 0) && s.b.y0 < t.b.y1 + 0.3))));
        if (!w) continue;
        w.push(s); hung.add(s); more = true; gather(w, s);
      }
      // what stands low as a whole: only as a symbol of several clear signs
      const first = more ? null : low.find((s) => !hung.has(s)); if (first) { const w = [first]; words.push(w); deep.add(w); hung.add(first); gather(w, first); more = true; }
    }
    for (const w of words) while (w.length > 30) { // more than one symbol can hold: cut at the widest gap
      const q = w.slice().sort((a, b) => a.b.x0 - b.b.x0); let end = -99, cut = 1, wide = -99;
      q.forEach((s, i) => { if (i && s.b.x0 - end > wide) { wide = s.b.x0 - end; cut = i; } end = Math.max(end, s.b.x1); });
      const part = cut <= q.length / 2 ? q.slice(0, cut) : q.slice(cut); words.push(part); if (deep.has(w)) deep.add(part);
      const stay = w.filter((s) => !part.includes(s)); w.length = 0; w.push(...stay);
    }
    for (const w of words.sort((p, q) => Math.min(...p.map((s) => s.b.x0)) - Math.min(...q.map((s) => s.b.x0)))) {
      const b = box(w.flatMap((s) => s.P)); if (b.h < 0.9 || w.length > 30) continue;
      const left = [...printed.map((c) => ({ c, end: c.x + 0.95 * c.name.length })), ...out.map((c) => ({ c, end: c.x1 }))].filter((q) => b.x0 > q.c.x + 0.6 * (q.end - q.c.x) && b.x0 - q.end < 3).sort((p, q) => q.c.x - p.c.x)[0]?.c;
      const found = spell(w, left && walk(left.text)), weak = (hit) => hit.cost / hit.n > (deep.has(w) ? 1.6 : 2.2)
        || (deep.has(w) && hit.n < 2 && hit.cost > 0.1) || (hit.n === 1 && hit.cost > 0.5); // a lone letter must be a clear one: it could be a high note
      for (const hit of found.filter((h) => !weak(h))) {
      const b = box(hit.w.flatMap((s) => s.P));
      if (hit.adds) hit.to = left;
      const conf = Math.exp(-hit.cost / hit.n), raws = hit.w.map((s) => s.raw);
      if (hit.to) { const c = hit.to, text = c.text + hit.t, i = out.indexOf(c), n = { text, name: chordName(text), x: c.x, x1: b.x1, conf: i < 0 ? conf : Math.min(conf, c.conf), raws: i < 0 ? raws : [...c.raws, ...raws], adds: i < 0 ? c : c.adds }; if (i < 0) out.push(n); else out[i] = n; continue; }
      out.push({ text: hit.t, name: chordName(hit.t), x: b.x0, x1: b.x1, conf, raws });
      }
    }
    return out.sort((p, q) => p.x - q.x);
  }
  return { readBar, readChords, classify: (raws) => net(raws.flatMap((r) => resample(calm(r)))), findHead: (raws, c) => findHead(reachHeads(raws.map((r) => { const P = resample(r); return { id: ++uid, P, b: box(P), v: verticalRun(P) }; })), c) };
}
