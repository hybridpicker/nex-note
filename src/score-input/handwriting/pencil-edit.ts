// @ts-nocheck -- numeric stroke geometry, ported from a prototype; `read-handwriting.ts` is its typed front.
/**
 * What a pencil does to a bar that has music in it. Printed notes stay as far as they can:
 * - a line or a scribble through a note, an accidental or a chord symbol deletes it;
 * - a head at another height moves the note, a hollow head makes it a half note;
 * - written notes, groups and rests take the place of what stands there; a note they cover only in part is shortened;
 * - a short value clearly behind a longer note takes the end of that note;
 * - a dot takes its time from what follows, and where nothing follows the value goes on over the bar line;
 * - beams drawn from stem to stem shorten the notes, a stem on a rhythm slash gives it one.
 * `bar` is changed in place. Values are in 64ths, places in staff spaces.
 */
import { box, calm, resample, verticalRun } from './recognizer';

const REACH = 1.7;
export function pencilEdit(bar, raws, R) {
  const did = [], touched = new Set();
  const len = (s) => s.reduce((a, p, i) => a + (i ? Math.hypot(p[0] - s[i - 1][0], p[1] - s[i - 1][1]) : 0), 0);
  const items = raws.map((raw) => { const s = calm(raw, 0.12, 0.1), b = box(s), a = s[0], z = s[s.length - 1]; return { raw, s, b, l: len(s), chord: Math.hypot(z[0] - a[0], z[1] - a[1]), diag: Math.hypot(b.w, b.h) }; });
  const straight = (t) => t.l > 1.1 && t.chord > 0.86 * t.l, scribble = (t) => t.l > 2.6 * t.diag && t.diag > 1.3 || t.l > 2 * t.diag && t.diag > 2.2;
  const stemLike = (t) => t.b.h > 1.5 && t.b.w < 0.6 * t.b.h && t.l < 1.3 * t.diag, dotLike = (t) => t.b.w < 2.1 && t.b.h < 1.6 && t.l > 1.4 * t.diag, slashLike = (t) => straight(t) && t.l > 2.1 && t.b.h > 0.3 * t.b.w && t.b.w > 0.55 * t.b.h && (t.s[t.s.length - 1][0] - t.s[0][0]) * (t.s[t.s.length - 1][1] - t.s[0][1]) < 0, reach = (p, q) => (stemLike(p) && (dotLike(q) || slashLike(q) || (q.diag > 0.6 && q.diag < 1.8 && q.chord > 0.7 * q.l && (q.s[q.s.length - 1][0] - q.s[0][0]) * (q.s[q.s.length - 1][1] - q.s[0][1]) < 0))) && Math.min(...p.s.map((a) => Math.min(...q.s.map((c) => Math.hypot(a[0] - c[0], a[1] - c[1]))))) < 0.8;
  const notes = () => bar.events.filter((e) => e.type === 'note'), accX = (e) => e.x - 1.55;
  const near = (t, x, y) => Math.min(...resample(t.s).map((p) => Math.hypot(p[0] - x, p[1] - y)));
  const across = (t, x, y) => near(t, x, y) < 0.4 && t.b.x0 < x - 0.25 && t.b.x1 > x + 0.25; // runs over the point, not up to it
  const inside = (t, x, y) => x > t.b.x0 - 0.2 && x < t.b.x1 + 0.2 && y > t.b.y0 - 0.2 && y < t.b.y1 + 0.2;
  const dur = (e) => e.base * (e.dots ? 1.5 : 1);
  const unbeam = (e) => { for (const q of e.beams ?? []) { const N = bar.events.filter((o) => o !== e && o.beams.includes(q)); if (N.length < 2) { N.forEach((o) => { o.beams = o.beams.filter((v) => v !== q); }); bar.beams = bar.beams.filter((v) => v !== q); } } e.beams = []; };
  /** nearest event; each one owns the space halfway to its neighbours, the last one up to the bar line */
  const target = (x) => { const E = bar.events, i = E.reduce((p, q, k) => (Math.abs(q.x - x) < Math.abs(E[p].x - x) ? k : p), 0), d = x - E[i].x; return !E.length || (d < 0 && i === 0 && d < -3 && E[0].type !== 'rest') ? -1 : i; }; // the rest of an empty bar stands in its middle
  const FIT = [[64, 0], [32, 1], [32, 0], [16, 1], [16, 0], [8, 1], [8, 0], [4, 1], [4, 0], [2, 0]];
  /** put written events W in place of what starts at event i; shorter leaves rests, longer takes from what follows */
  let written_ = null; // the last value written in this go: the next one follows it
  function write(i, W, whole = 0) {
    const E = bar.events, room = E.slice(i).reduce((a, e) => a + dur(e), 0); let want = W.reduce((a, e) => a + dur(e), 0), cut = false;
    if (want > room && bar.mayRunOver) { E.slice(i).forEach(unbeam); let x = E[i].x; W.forEach((e, k) => { e.x = x + k * 3; touched.add(e); }); E.splice(i, E.length - i, ...W); bar.total = E.reduce((a, e) => a + dur(e), 0); did.push('write'); written_ = W[W.length - 1]; return true; }
    if (want > room) { // does not fit into the bar: the last note gets what is left
      const z = W[W.length - 1], left = room - (want - dur(z)), f = FIT.find(([v, d]) => v * (d ? 1.5 : 1) <= left); if (!f) return false; [z.base, z.dots] = f; cut = true; want = W.reduce((a, e) => a + dur(e), 0); }
    let j = i, sum = 0; while (sum < Math.max(want, whole)) sum += dur(E[j++]);
    const gone = E.slice(i, j), x0 = E[i].x, x1 = E[j]?.x ?? Math.max(E[j - 1].x + 3, 30.5), fill = []; let rest = sum - want, kept = [];
    // a printed note that is only partly covered stays: it starts later and is shorter
    const last = gone[gone.length - 1], stay = !whole && gone.length > 1 && last.type !== 'rest' && FIT.find(([v, d]) => v * (d ? 1.5 : 1) <= rest);
    if (stay) rest -= stay[0] * (stay[1] ? 1.5 : 1);
    while (rest > 0) { const f = FIT.find(([v, d]) => !d && v <= rest); if (!f) break; fill.unshift({ type: 'rest', base: f[0], dots: 0, beams: [], strokes: [], conf: 1 }); rest -= f[0]; }
    gone.forEach(unbeam); bar.ties = (bar.ties ?? []).filter((q) => !gone.includes(q.from) && !gone.includes(q.to));
    if (stay) { [last.base, last.dots] = stay; kept = [last]; }
    const N = [...W, ...kept, ...fill]; const wide = N.reduce((a, e) => a + Math.sqrt(dur(e)), 0); let t = 0; for (const e of N) { e.x = x0 + (x1 - x0) * t / wide; t += Math.sqrt(dur(e)); touched.add(e); } // short notes get more than their share of the width
    E.splice(i, j - i, ...N); bar.beams.push(...new Set(W.flatMap((e) => e.beams))); bar.total = E.reduce((a, e) => a + dur(e), 0); did.push(cut ? 'write cut' : 'write'); written_ = W[W.length - 1]; return true;
  }
  const drop = (e) => {
    unbeam(e);
    bar.ties = (bar.ties ?? []).filter((q) => q.from !== e && q.to !== e); e.type = 'rest'; delete e.heads; touched.add(e); did.push('delete');
  };
  /** a dot behind a note, slash or rest: what follows starts later and gives up the time, but no printed note is lost */
  function dot(C) {
    const b = box(C.flatMap((t) => t.s)); if (Math.hypot(b.w, b.h) > 0.7) return false; const x = b.cx, y = b.cy, E = bar.events;
    const e = E.filter((q, k) => x - q.x > 0.6 && x - q.x < 2.8 && !(E[k + 1] && E[k + 1].x - x < 0.6) && (q.type === 'note' ? q.heads.some((h) => Math.abs(h.pos / 2 - y) < 0.9) : y > 0.4 && y < 3.6)).pop(); if (!e) return false;
    if (e.dots) return true; const i = E.indexOf(e), plan = []; let need = e.base / 2;
    for (let j = i + 1; j < E.length && need > 0; j++) { const d = dur(E[j]), note = E[j].type !== 'rest', f = note ? FIT.map(([v, k]) => [v, k, v * (k ? 1.5 : 1)]).filter((q) => q[2] < d && q[2] >= d / 2 && d - q[2] <= need).pop() : null; if (note && !f) break; const give = note ? d - f[2] : Math.min(d, need); plan.push([E[j], f, d - give]); need -= give; }
    if (e.base < 4) { did.push('no room'); return true; }
    if (need > 0) { // nothing left to take it from: the value goes on over the bar line
      if (E[i + 1] || !bar.mayRunOver) { did.push('no room'); return true; }
      e.dots = 1; bar.total = E.reduce((a, q) => a + dur(q), 0); touched.add(e); did.push('dot'); return true;
    }
    const n = plan.length, x0 = e.x, x1 = E[i + n + 1]?.x ?? Math.max(E[i + n].x + 3, 30.5), N = [e]; e.dots = 1;
    for (const [q, f, left] of plan) {
      if (f) { [q.base, q.dots] = f; N.push(q); const want = q.base >= 16 ? 0 : { 8: 1, 4: 2, 2: 3 }[q.base]; if (!want) unbeam(q);
        while (q.beams.length && q.beams.length < want) { const k = E.indexOf(q), l = q.beams.length, by = [E[k - 1], E[k + 1]].find((o) => o?.beams?.[0] === q.beams[0] && o.beams.length > l), m = by ? by.beams[l] : { up: q.beams[0].up }; if (!by) bar.beams.push(m); q.beams = [...q.beams, m]; } // 8ths under a beam that became 16ths
      } else { let r = left; const L = []; while (r > 0) { const g = FIT.find(([v, d]) => !d && v <= r); if (!g) break; L.unshift({ type: 'rest', base: g[0], dots: 0, beams: [], strokes: [], conf: 1 }); r -= g[0]; } N.push(...L); }
    }
    E.splice(i, n + 1, ...N); const wide = N.reduce((a, q) => a + Math.sqrt(dur(q)), 0); let s = 0; for (const q of N) { q.x = x0 + (x1 - x0) * s / wide; s += Math.sqrt(dur(q)); touched.add(q); }
    bar.total = E.reduce((a, q) => a + dur(q), 0); did.push('dot'); return true;
  }
  function append(W) { const E = bar.events; let x = E[E.length - 1].x; for (const e of W) { x += 3; e.x = x; E.push(e); touched.add(e); } bar.total = E.reduce((a, q) => a + dur(q), 0); did.push('write'); written_ = W[W.length - 1]; return true; }
  /** put W where it was written; clearly behind a longer note it takes the end of that note instead of replacing it */
  function place(x, W) {
    let i = target(x); const E = bar.events, after = written_ ? E.indexOf(written_) + 1 : 0;
    // rests at the end of a bar are room to write in: the next value follows what was written last,
    // else the last note, unless it stands right on one of the rests
    let open = E.length; while (open > 0 && E[open - 1].type === 'rest') open--;
    if (!after && open > 0 && i === open - 1 && open < E.length && x - E[i].x > 1.3) i = open;
    if (!after && i >= open && open < E.length) {
      let tick = 0; const next = bar.writtenUntil == null ? -1 : E.findIndex((q) => { const here = tick === bar.writtenUntil; tick += dur(q); return here; });
      if (next >= open) i = next; else if (Math.abs(E[i].x - x) > 0.9) i = open;
    }
    // written in one go: the next value follows the last one while only rests lie between them
    if (after > 0 && i >= after && E.slice(after, i + 1).every((q) => q.type === 'rest')) i = after;
    if (after > 0 && after === E.length && bar.total > bar.capacity && x - E[after - 1].x > 1.3) return append(W);
    const last = E[E.length - 1]; if (bar.total > bar.capacity && i === E.length - 1 && x - last.x > 1.3) return append(W); // the bar is over-full already: the rest of the music goes on behind it
    const e = E[i]; if (i < 0) return false; const sum = W.reduce((a, q) => a + dur(q), 0), left = dur(e) - sum;
    if (e.type === 'rest' || x - e.x < 1.3 || left < sum || !FIT.some(([v, d]) => v * (d ? 1.5 : 1) === left)) return write(i, W);
    const first = { ...e, heads: e.heads.map((h) => ({ ...h })), beams: [], strokes: [], base: 0, dots: 0 }; [first.base, first.dots] = FIT.find(([v, d]) => v * (d ? 1.5 : 1) === left); return write(i, [first, ...W]);
  }
  /** head, stem and flags as separate strokes: the head is the filled blot, the flag a plain stroke at the other end */
  const hole = (t) => Math.abs(t.s.reduce((v, p, i) => { const q = t.s[(i + 1) % t.s.length]; return v + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2 / (t.b.w * t.b.h || 1);
  const rising = (t) => (t.s[t.s.length - 1][0] - t.s[0][0]) * (t.s[t.s.length - 1][1] - t.s[0][1]) < 0;
  function flagged(C) {
    if (C.length === 2) { // stem and flag in one go, the head a short slanted stroke or blot at the free end of the stem
      const [t, u] = C[0].b.h < C[1].b.h ? C : [C[1], C[0]]; if (t.b.h > 1.5 || t.b.w > 1.9 || t.diag < 0.45 || !((rising(t) && t.chord > 0.7 * t.l) || (dotLike(t) && hole(t) < 0.35)) || u.b.h < 1.7 || u.l > 2.2 * u.diag) return null;
      let P = resample(u.s); const far = (p) => Math.min(...t.s.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))); if (far(P[P.length - 1]) < far(P[0])) P = P.slice().reverse(); if (far(P[0]) > 0.9) return null;
      const a = P[0], z = P[P.length - 1], L = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1, off = (p) => Math.abs((z[0] - a[0]) * (p[1] - a[1]) - (z[1] - a[1]) * (p[0] - a[0])) / L, k = P.reduce((m, p, i) => (off(p) > off(P[m]) ? i : m), 0), c = P[k], tail = len(P.slice(k));
      const dy = Math.abs(c[1] - a[1]), pos = Math.round(t.b.cy * 2); if (off(c) < 0.3 || dy < 1.2 || Math.abs(c[0] - a[0]) > 0.5 * dy || len(P.slice(0, k + 1)) > 1.25 * Math.hypot(c[0] - a[0], c[1] - a[1]) || tail < 0.7 || tail > 3.2 || Math.abs(z[0] - c[0]) < 0.5 || pos < -8 || pos > 16) return null;
      return { x: t.b.cx, W: [{ type: 'note', base: 8, dots: 0, heads: [{ pos }], beams: [], strokes: [], conf: 1, stemUp: c[1] < a[1] }] };
    }
    // an accidental in front of the head
    const blot = C.filter((t) => dotLike(t) && !stemLike(t) && t.b.w > 0.4 && t.l > 1.5 * t.chord).sort((p, q) => q.b.cx - p.b.cx)[0], A = blot ? C.filter((t) => t !== blot && t.b.x1 < blot.b.x0 + 0.35 && t.b.h > 1.2 && Math.abs(t.b.cy - blot.b.cy) < 1.3) : [];
    if (A.length) { const f = flagged(C.filter((t) => !A.includes(t))); if (!f) return null; const lp = R.classify(A.map((t) => t.raw)), c = [11, 12, 13].reduce((p, q) => (lp[q] > lp[p] ? q : p)); if (Math.exp(lp[c]) < 0.1) return null; f.W[0].heads[0].accidental = { 11: 'sharp', 12: 'flat', 13: 'natural' }[c]; return f; }
    const stem = C.filter(stemLike), O = C.filter((t) => !stemLike(t)); if (stem.length !== 1 || O.length < 2 || O.length > 3) return null; const s = stem[0], end = (t) => Math.sign(t.b.cy - s.b.cy);
    let H = O.filter((t) => dotLike(t) && t.b.w > 0.4 && t.l > 1.5 * t.chord); if (!H.length) { const V = O.filter((t) => rising(t) && t.diag < 1.8); if (V.length === 1) H = V; } // or the only one that slants like a head
    const F = O.filter((t) => !H.includes(t)); if (H.length !== 1 || F.some((t) => t.chord < 0.7 * t.l || end(t) === end(H[0]) || gapTo(t, s) > 0.9) || gapTo(H[0], s) > 0.9) return null;
    const h = H[0], pos = Math.round(h.b.cy * 2); return Math.min(Math.abs(h.b.cy - s.b.y0), Math.abs(h.b.cy - s.b.y1)) > 1.2 || pos < -8 || pos > 16 ? null : { x: h.b.cx, W: [{ type: 'note', base: 16 >> F.length, dots: 0, heads: [{ pos }], beams: [], strokes: [], conf: 1, stemUp: end(h) > 0 }] };
  }
  const upOf = (e) => (e.beams?.length ? e.beams[0].up : e.stemUp ?? e.heads[0].pos > 4);
  /** beams for a run of events: they become 8ths, 16ths or 32nds and what is left of their time turns into rests */
  function beam(N, count, up) {
    const i = bar.events.indexOf(N[0]), base = 8 >> (count - 1), L = Array.from({ length: count }, () => ({ up })); if (N.length < 2 || !base || N.some((e, k) => e.type === 'rest' || bar.events[i + k] !== e)) return false;
    const old = N.reduce((a, e) => a + dur(e), 0), W = N.map((e) => ({ type: e.type, stem: e.type === 'slash' ? (up ? 'up' : 'down') : undefined, base, dots: 0, heads: e.heads.map((h) => ({ ...h })), beams: L.slice(), strokes: [], conf: 1, stemUp: up }));
    if (base * N.length > old) return false; // beams only make notes shorter
    write(i, W, old); did[did.length - 1] = 'beam'; return true;
  }
  /** lines that run from stem to stem, clear of the heads */
  function beamLines(L) {
    const done = [], C = L.filter((t) => straight(t) && t.b.w > 1.8 && t.b.h < 0.6 * t.b.w && !(L.some((q) => q !== t && stemLike(q) && gapTo(q, t) < 0.8) && t.l < 5.5 && t.b.h > 0.3 * t.b.w && t.b.y1 < 4.6 && t.b.y0 > -0.6));
    const under = (t) => { const a = t.s[0][0] < t.s[t.s.length - 1][0] ? t.s : t.s.slice().reverse(), yAt = (x) => a.reduce((p, q) => (Math.abs(q[0] - x) < Math.abs(p[0] - x) ? q : p))[1]; const E = bar.events.filter((e) => e.x > t.b.x0 - 1.1 && e.x < t.b.x1 + 1.1); if (E.length < 2 || E.some((e) => e.type === 'rest' || e.base > 32)) return null; const side = E.map((e) => { const d = yAt(e.x) - e.heads[0].pos / 2; return Math.abs(d) < 1.2 ? 0 : Math.sign(d); }); return side[0] && side.every((v) => v === side[0]) ? { t, E, up: side[0] < 0 } : null; };
    // a line that belongs to notes written along with it is not meant for the printed ones
    const own = (t) => L.some((q) => q !== t && !C.includes(q) && !stemLike(q) && q.b.x1 > t.b.x0 - 1.8 && q.b.x0 < t.b.x1 + 1.8 && q.b.y1 > -0.7);
    const B = C.filter((t) => !own(t)).map(under).filter(Boolean);
    while (B.length) { const f = B.shift(), same = [f]; for (const q of B.slice()) if (q.up === f.up && q.E.filter((e) => f.E.includes(e)).length >= 2) { same.push(q); B.splice(B.indexOf(q), 1); }
      const E = same.reduce((a, q) => (q.E.length > a.length ? q.E : a), []), had = Math.min(...E.map((e) => e.beams.length)); if (beam(E, had + same.length, had ? upOf(E[0]) : f.up)) done.push(...same.map((q) => q.t), ...L.filter((q) => stemLike(q) && q.b.cx > f.t.b.x0 - 1 && q.b.cx < f.t.b.x1 + 1)); }
    return done;
  }
  /** a stem of its own under or over a rhythm slash */
  function slashStem(C) { if (C.length !== 1 || !stemLike(C[0])) return false; const t = C[0], e = bar.events.filter((q) => q.type === 'slash' && Math.abs(q.x - t.b.cx) < 2 && t.b.y0 < 4.6 && t.b.y1 > -0.6).sort((p, q) => Math.abs(p.x - t.b.cx) - Math.abs(q.x - t.b.cx))[0]; if (!e) return false; e.stem = t.b.cy > 2 ? 'down' : 'up'; touched.add(e); did.push('stem'); return true; }
  /** strike or scribble: what lies under it goes */
  function remove(t) {
    const hit = scribble(t) ? inside : across, c = (bar.chords ?? []).filter((q) => t.b.y1 < -0.5 && t.b.x1 > q.x && t.b.x0 < q.x + 0.95 * q.name.length);
    if (c.length) { bar.chords = bar.chords.filter((q) => !c.includes(q)); did.push('delete chord'); return true; }
    const acc = notes().flatMap((e) => e.heads.filter((h) => h.accidental && hit(t, accX(e), h.pos / 2)).map((h) => ({ e, h }))), N = bar.events.filter((e) => e.type === 'slash' ? hit(t, e.x, 2) : e.type === 'note' && (e.heads.some((h) => hit(t, e.x, h.pos / 2)) || (straight(t) && t.b.w > 0.8 * t.b.h && stemHit(t, e))));
    if (N.length) { N.forEach(drop); return true; }
    if (acc.length) { acc.forEach(({ e, h }) => { delete h.accidental; touched.add(e); }); did.push('delete accidental'); return true; }
    return false;
  }
  function stemHit(t, e) { if (e.base >= 64 || t.b.w > 3) return false; const up = e.beams.length ? e.beams[0].up : e.stemUp ?? e.heads[0].pos > 4, x = e.x + (up ? 0.55 : -0.55), y = (up ? Math.min(...e.heads.map((h) => h.pos)) : Math.max(...e.heads.map((h) => h.pos))) / 2; return [0.8, 1.4, 2, 2.6].some((d) => across(t, x, y + (up ? -d : d))); }
  function accidental(C) {
    const b = box(C.flatMap((t) => t.s)); if (b.h < 1 || b.h > 7 || b.w > 4) return false;
    const lp = R.classify(C.map((t) => t.raw)), c = [11, 12, 13].reduce((p, q) => (lp[q] > lp[p] ? q : p)); if (Math.exp(lp[c]) < 0.2 || lp[c] < Math.max(...lp.slice(1, 7), lp[14])) return false;
    const y = c === 12 ? b.y1 - 0.5 : b.cy, e = notes().filter((q) => q.x - b.cx > 0.4 && q.x - b.cx < 3.4).sort((p, q) => p.x - q.x)[0]; if (!e) return false;
    const h = e.heads.reduce((p, q) => (Math.abs(q.pos / 2 - y) < Math.abs(p.pos / 2 - y) ? q : p)); if (Math.abs(h.pos / 2 - y) > 1.8) return false;
    h.accidental = { 11: 'sharp', 12: 'flat', 13: 'natural' }[c]; touched.add(e); did.push(h.accidental); return true;
  }
  /** a whole note drawn without lifting the pen: a clear stem with a head at one end, and the model agrees */
  function oneStroke(t) { const v = verticalRun(resample(t.s), 1.8); if (!v || t.l > 4 * t.diag) return false; const lp = R.classify([t.raw]), p = lp.slice(2, 7).reduce((a, q) => a + Math.exp(q), 0); return p > 0.75 && t.l > 1.25 * t.diag; }
  const ring = (t) => { let a = 0; const P = t.s; for (let i = 0; i < P.length; i++) { const q = P[(i + 1) % P.length]; a += P[i][0] * q[1] - q[0] * P[i][1]; } return t.b.w > 0.7 && t.b.w < 2.6 && t.b.h > 0.5 && t.b.h < 1.9 && Math.abs(a / 2) > 0.45 * t.b.w * t.b.h && t.chord < 0.45 * t.diag && passes(t) < 4; };
  /** a rest, or notes with stems: read them like any handwriting and put them in place */
  function sign(C) {
    if (C.length === 1 && passes(C[0]) > 3) return false; // scribbled
    const f = flagged(C); if (f) return place(f.x, f.W);
    const b = box(C.flatMap((t) => t.s)), raws = C.map((t) => t.raw), lp = R.classify(raws), c = lp.indexOf(Math.max(...lp.slice(1, 15)));
    if (c >= 7 && c <= 9 && Math.exp(lp[c]) > 0.3 && b.h > 1.4 && b.w < 1.05 * b.h) { const i = target(b.cx), e = bar.events[i];
      if (c === 7 && e && e.type !== 'rest' && Math.abs(e.x - b.cx) < 1.6) { drop(e); return true; } // a zigzag over a note crosses it out, however much it looks like a quarter rest
      return i >= 0 && place(b.cx, [{ type: 'rest', base: { 7: 16, 8: 8, 9: 4 }[c], dots: 0, beams: [], strokes: [], conf: 1 }]); }
    if (!C.some((t) => stemLike(t) || oneStroke(t) || verticalRun(resample(t.s), 1.4))) return false;
    // small, tight writing between printed notes: read it once more enlarged
    const bad = (o, p = 0.3) => !o.events.length || o.events.some((e) => (e.type !== 'note' && !e.stem) || e.conf < p) || (raws.length > 3 && o.events.length > 1 && !o.beams.length), m = new Map(); let o = R.readBar(raws);
    if (bad(o)) for (const k of [1.4]) { const g = R.readBar(raws.map((q) => q.map((p) => [p[0] * k, p[1] * k]))); if (bad(g, 0.6) || g.ledger.length) continue; for (const e of g.events) { e.x /= k; for (const h of e.heads) h.pos = Math.round(2 * h.y / k); } o = g; break; }
    if (bad(o)) return false;
    const W = o.events.map((e) => ({ type: e.type, stem: e.stem, base: e.base, dots: e.dots, strokes: [], conf: 1, stemUp: e.stemUp, heads: e.heads.map((h) => ({ pos: h.pos, accidental: h.accidental })), beams: e.beams.map((q) => { if (!m.has(q)) m.set(q, { up: q.up }); return m.get(q); }) }));
    for (const q of m.values()) if (W.filter((e) => e.beams.includes(q)).length < 2) W.forEach((e) => { e.beams = e.beams.filter((v) => v !== q); });
    return place(o.events[0].x, W);
  }
  /** how often a stroke runs back and forth across most of its own size */
  const passes = (t) => Math.max(...[0, 1].map((k) => { const lo = k ? t.b.y0 : t.b.x0, d = k ? t.b.h : t.b.w; let n = 0, dir = 0, ext = t.s[0][k]; for (const p of t.s) { if (dir >= 0 && p[k] < ext - 0.55 * d) { n++; dir = -1; ext = p[k]; } else if (dir <= 0 && p[k] > ext + 0.55 * d) { n++; dir = 1; ext = p[k]; } else if ((dir >= 0 && p[k] > ext) || (dir <= 0 && p[k] < ext)) ext = p[k]; } return n; }));
  /** one stroke that the model takes for a note or rest, not for scribbling */
  const written = (t) => { if (passes(t) > 3) return false; const p = R.classify([t.raw]).map(Math.exp), notes = p.slice(2, 7).reduce((a, q) => a + q, 0), rests = p[7] + p[8] + p[9]; return t.b.h > 1.4 && (notes > 0.75 || (rests > 0.3 && rests > 0.7 * Math.max(...p.slice(1, 15)) && t.b.h > 0.95 * t.b.w)); };
  function head(C) {
    if (C.every((t) => straight(t) && !oneStroke(t))) return false; // a bare line is no note
    const level = (t) => t.b.w > 0.7 && t.b.h < 0.4 && t.l < 1.3 * t.b.w, upright = (t) => t.b.h > 1.5 && t.b.w < 0.6 * t.b.h && t.l < 1.3 * t.diag, body = C.length > 1 ? C.filter((t) => !level(t) && !upright(t)) : oneStroke(C[0]) ? [] : C;
    if (C.filter((t) => t.b.h > 1.3 && (upright(t) || verticalRun(resample(t.s), 1.2))).length > 1) return false; // several stems: more than one note
    let x, y;
    if (body.length && body.every((t) => t.b.w < 2.1 && t.b.h < 1.8) && Math.max(...body.map((t) => t.l)) > 0.8) { const b = box(body.flatMap((t) => t.s)); x = b.cx; y = b.cy; }
    else { const n = R.readBar(C.map((t) => t.raw)).events.filter((e) => e.type === 'note'); if (n.length !== 1) return false; x = n[0].x; y = n[0].heads[0].y; } // head and stem in one go
    const pos = Math.round(y * 2), e = bar.events.reduce((p, q) => (!p || Math.abs(q.x - x) < Math.abs(p.x - x) ? q : p), null); if (!e || Math.abs(e.x - x) > REACH || pos < -8 || pos > 16) return false;
    const hollow = body.length === 1 && ring(body[0]);
    if (hollow && e.base < 32) { const acc = e.heads?.find((h) => h.pos === pos)?.accidental; return write(bar.events.indexOf(e), [{ type: 'note', base: 32, dots: 0, heads: [{ pos, accidental: acc }], beams: [], strokes: [], conf: 1, stemUp: pos > 4 }]); } // a hollow head makes a half note
    if (e.type !== 'note') { e.type = 'note'; e.heads = [{ pos }]; e.beams = []; e.stemUp = pos > 4; touched.add(e); did.push('note'); return true; }
    const h = e.heads.reduce((p, q) => (Math.abs(q.pos - pos) < Math.abs(p.pos - pos) ? q : p));
    if (h.pos === pos) { if (hollow) return true; if (body.length === 1 && C.length === 1 && Math.abs(e.x - x) < 0.8 && !oneStroke(C[0])) { drop(e); return true; } return false; } // scribbled over the head itself
    h.pos = pos; delete h.accidental; if (!e.beams.length) e.stemUp = Math.max(...e.heads.map((q) => q.pos)) > 4;
    bar.ties = (bar.ties ?? []).filter((q) => (q.from !== e && q.to !== e) || !q.tie); touched.add(e); did.push('pitch'); return true;
  }
  const gapTo = (p, q) => Math.min(...p.s.map((a) => Math.min(...q.s.map((c) => Math.hypot(a[0] - c[0], a[1] - c[1])))));
  let rest = items, lost = 0; const lostRaws = [];
  if (!bar.writtenUntil && bar.events.every((e) => e.type === 'rest')) {
    const o = R.readBar(raws, { capacity: bar.capacity, complete: false, printed: bar.chords ?? [] });
    const known = new Set([...o.chords.flatMap((c) => c.raws)]);
    if (o.events.length > 1 && o.events.every((e) => e.conf >= 0.3)) {
      const m = new Map(), W = o.events.map((e) => ({ type: e.type, stem: e.stem, base: e.base, dots: e.dots, strokes: [], conf: 1, x: e.x, stemUp: e.stemUp, heads: e.heads?.map((h) => ({ pos: h.pos, accidental: h.accidental })), beams: e.beams.map((q) => { if (!m.has(q)) m.set(q, { up: q.up }); return m.get(q); }) }));
      const sum = W.reduce((a, e) => a + dur(e), 0);
      if (sum <= bar.capacity || bar.mayRunOver) {
        bar.events = []; W.forEach((e) => { bar.events.push(e); touched.add(e); }); let left = bar.capacity - sum; const fill = [];
        while (left > 0) { const f = FIT.find(([v, d]) => !d && v <= left); if (!f) break; fill.unshift({ type: 'rest', base: f[0], dots: 0, x: W[W.length - 1].x + 3 * (fill.length + 1), beams: [], strokes: [], conf: 1 }); left -= f[0]; }
        bar.events.push(...fill); bar.beams = [...m.values()]; bar.total = Math.max(sum, bar.capacity); did.push('write');
        for (const c of o.chords) { const n = { text: c.text, name: c.name, x: c.x, conf: c.conf, raws: [] }; bar.chords.push(n); touched.add(n); did.push('chord ' + c.text); }
        for (const q of o.ties) if (q.tie) { const a = W[o.events.indexOf(q.from)]; if (a) a.tie = true; }
        return { did, touched, lost: 0, lostRaws: [], last: W[W.length - 1] };
      }
    }
  }
  const above = items.filter((t) => t.b.y1 < -0.5), top = above.length ? box(above.flatMap((t) => t.s)) : null;
  if (top && top.h > 1.2) for (const c of R.readBar(above.map((t) => t.raw), { printed: bar.chords ?? [] }).chords) {
    const right = (q) => q.x + 0.95 * q.name.length, old = c.adds ?? (bar.chords ??= []).filter((q) => Math.abs(q.x - c.x) < 4 && c.x < q.x + 0.8 * (right(q) - q.x)).sort((p, q) => Math.abs(p.x - c.x) - Math.abs(q.x - c.x))[0]; if (old) bar.chords = bar.chords.filter((q) => q !== old);
    const n = { text: c.text, name: c.name, x: c.x, conf: c.conf, raws: [] }; bar.chords.push(n); touched.add(n); rest = rest.filter((t) => !c.raws.includes(t.raw)); did.push('chord ' + c.text);
    if (c.conf < 0.45) { lost++; lostRaws.push(...c.raws); } // unsure: shown, and Claude has a look
  }
  // several signs above the staff that make no chord symbol: text, never notes; Claude has a look
  const text = rest.filter((t) => t.b.y1 < -0.3); if (text.length > 2 && !text.some((t) => stemLike(t) && t.b.h > 2) && box(text.flatMap((t) => t.s)).w > 2.5) { lost++; lostRaws.push(...text.map((t) => t.raw)); rest = rest.filter((t) => !text.includes(t)); }
  const beamed = beamLines(rest); rest = rest.filter((t) => !beamed.includes(t));
  const groups = []; // signs that belong together overlap or nearly touch
  for (const t of rest) { const m = groups.filter((g) => g.some((q) => reach(t, q) || reach(q, t) || t.b.x0 - q.b.x1 < 0.35 && q.b.x0 - t.b.x1 < 0.35 && t.b.y0 - q.b.y1 < 0.35 && q.b.y0 - t.b.y1 < 0.35)); const g = [t, ...m.flat()]; for (const q of m) groups.splice(groups.indexOf(q), 1); groups.push(g); }
  // hasty beamed notes: stems and a beam with the heads standing off belong together
  for (const g of groups.slice()) {
    if (!groups.includes(g) || g.filter((t) => stemLike(t) || (t.b.h > 1.5 && t.b.w < 0.35 * t.b.h) || verticalRun(resample(t.s), 1.2)).length < 2) continue; const b = box(g.flatMap((t) => t.s));
    for (const q of groups.slice()) if (q !== g && q.every((t) => dotLike(t) || (t.b.w < 1.6 && t.b.h < 1.2))) { /* a head may be a mere dash */ const c = box(q.flatMap((t) => t.s)); if (c.cx > b.x0 - 1.8 && c.cx < b.x1 + 1.8 && Math.min(Math.abs(c.cy - b.y0), Math.abs(c.cy - b.y1)) < 2) { g.push(...q); groups.splice(groups.indexOf(q), 1); } }
  }
  groups.sort((p, q) => box(p.flatMap((t) => t.s)).x0 - box(q.flatMap((t) => t.s)).x0);
  for (const C of groups) {
    if (dot(C)) continue;
    if (C.length === 1 && ring(C[0]) && head(C)) continue;
    if (C.length === 1 && slashLike(C[0]) && C[0].b.y0 > -0.8 && C[0].b.y1 < 4.8) { const i = target(C[0].b.cx), e = bar.events[i]; if (e?.type === 'rest' && write(i, [{ type: 'slash', base: Math.min(16, e.base), dots: 0, heads: [{ pos: 4 }], beams: [], strokes: [], conf: 1 }])) continue; } // a slash on a rest
    if (C.length === 1 && !straight(C[0]) && written(C[0]) && sign(C)) continue;
    if (C.length === 1 && (straight(C[0]) || (scribble(C[0]) && !oneStroke(C[0]))) && remove(C[0])) continue;
    if (slashStem(C) || accidental(C) || sign(C) || head(C)) continue;
    if (C.every((t) => straight(t) || scribble(t)) && C.map(remove).some(Boolean)) continue; // crossed out
    lost++; lostRaws.push(...C.map((t) => t.raw));
  }
  return { did, touched, lost, lostRaws, last: written_ };
}
