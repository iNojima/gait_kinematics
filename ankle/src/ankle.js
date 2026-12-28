// 計算部分（画面から独立）。角度は底屈＝正。node src/test.js で確認できる
const K = ['ST', 'LM', 'HE', 'MT'], NAMES = ['下腿の上', '外くるぶし', 'かかと', '小指の付け根'];
const hyp = Math.hypot, deg = 180 / Math.PI, dist = (a, b) => hyp(a.x - b.x, a.y - b.y);
const mean = a => a.reduce((q, v) => q + v, 0) / a.length, sd = a => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((q, v) => q + (v - m) ** 2, 0) / (a.length - 1)); };
const median = a => { const b = [...a].sort((x, y) => x - y), n = b.length; return n ? (b[(n - 1) >> 1] + b[n >> 1]) / 2 : NaN; };
const wrap = a => ((a + 540) % 360 + 360) % 360 - 180;

/* ---- シールの色 ---- */
function hsv(r, g, b) { const M = Math.max(r, g, b), m = Math.min(r, g, b), c = M - m; let h = 0; if (c) h = M === r ? ((g - b) / c + 6) % 6 : M === g ? (b - r) / c + 2 : (r - g) / c + 4; return { h: h * 60, s: M ? c / M : 0, v: M / 255 }; }
const hueD = (a, b) => Math.abs(wrap(a - b));
function sampleColor(img, x, y, r = 2) { const c = [[], [], []]; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const X = Math.round(x) + i, Y = Math.round(y) + j; if (X < 0 || Y < 0 || X >= img.width || Y >= img.height) continue; const o = (Y * img.width + X) * 4; for (let k = 0; k < 3; k++) c[k].push(img.data[o + k]); } return hsv(...c.map(median)); }
const match = (p, m) => p.s >= Math.max(.2, .5 * m.s) && p.v >= .35 * m.v && hueD(p.h, m.h) <= 20;
// 同じ色のシールは1つの組にまとめる
function makeLut(cols) { const cls = [], of = []; for (const c of cols) { let i = cls.findIndex(q => hueD(q.h, c.h) < 18); if (i < 0) { cls.push({ ...c }); i = cls.length - 1; } else { cls[i].s = Math.min(cls[i].s, c.s); cls[i].v = Math.min(cls[i].v, c.v); } of.push(i); }
  const lut = new Uint8Array(32768); for (let i = 0; i < 32768; i++) { const p = hsv((i >> 10) * 8 + 4, (i >> 5 & 31) * 8 + 4, (i & 31) * 8 + 4); let b = 0; cls.forEach((c, k) => { if (match(p, c)) b |= 1 << k; }); lut[i] = b; } return { lut, of, n: cls.length }; }
// 色の合う画素のかたまり（面積と重心）
function blobs(img, L, minA = 8) { const { width: W, height: H, data: D } = img, out = Array.from({ length: L.n }, () => []);
  const px = new Uint8Array(W * H); const d32 = new Uint32Array(D.buffer, D.byteOffset, W * H), lut = L.lut; let any = 0;
  for (let i = 0; i < d32.length; i++) { const c = d32[i], b = lut[((c & 0xf8) << 7) | ((c >> 6) & 0x3e0) | ((c >> 19) & 31)]; px[i] = b; any |= b; }
  for (let k = 0; k < L.n; k++) { const bit = 1 << k; if (!(any & bit)) continue; const par = [], A = [], X = [], Y = [], f = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }; let prev = [];
    for (let y = 0; y < H; y++) { const cur = []; let x = y * W, e = x + W, r = x;
      while (x < e) { if (!(px[x] & bit)) { x++; continue; } const s = x; while (x < e && px[x] & bit) x++; const a = s - r, z = x - r, id = par.length; par.push(id); A.push(z - a); X.push((a + z - 1) / 2 * (z - a)); Y.push(y * (z - a)); cur.push([a, z, id]); }
      let j = 0; for (const c of cur) { while (j < prev.length && prev[j][1] < c[0]) j++; for (let q = j; q < prev.length && prev[q][0] <= c[1]; q++) { const u = f(prev[q][2]), v = f(c[2]); if (u !== v) par[v] = u; } } prev = cur; }
    const S = new Map(); for (let i = 0; i < par.length; i++) { const r = f(i); let o = S.get(r); if (!o) S.set(r, o = { a: 0, x: 0, y: 0 }); o.a += A[i]; o.x += X[i]; o.y += Y[i]; }
    for (const o of S.values()) if (o.a >= minA) out[k].push({ a: o.a, x: o.x / o.a, y: o.y / o.a }); out[k].sort((p, q) => q.a - p.a); }
  return out; }

/* ---- 4点の形 ---- */
const side = p => { const u = { x: p[3].x - p[2].x, y: p[3].y - p[2].y }, v = { x: p[1].x - p[2].x, y: p[1].y - p[2].y }; return u.x * v.y - u.y * v.x < 0 ? 1 : -1; }; // 1：画面の右向き
function geom(p, F) { const u = Math.atan2(p[3].y - p[2].y, p[3].x - p[2].x) * deg, s = Math.atan2(p[0].y - p[1].y, p[0].x - p[1].x) * deg; return { pf: wrap(-F * (s - u)) - 90, pitch: F > 0 ? u : wrap(180 - u) }; }
function makeModel(taps, img) { // taps: タップした4点。色と間隔を覚える
  const cols = taps.map(p => sampleColor(img, p.x, p.y)), weak = cols.map((c, i) => c.s < .35 ? i : -1).filter(i => i >= 0), L = makeLut(cols), B = blobs(img, L, 6), pts = [], area = [];
  taps.forEach((p, k) => { const b = B[L.of[k]].filter(q => dist(q, p) < Math.max(14, 1.6 * Math.sqrt(q.a))).sort((q, r) => dist(q, p) - dist(r, p))[0]; pts.push(b ? { x: b.x, y: b.y } : { ...p }); area.push(b ? b.a : null); });
  const bad = area.map((a, i) => a === null || a > img.width * img.height * .01 ? i : -1).filter(i => i >= 0), F = side(pts), D = {}; for (const [a, b] of [[0, 1], [1, 2], [1, 3], [2, 3]]) D[a + '' + b] = dist(pts[a], pts[b]);
  return { cols, L, pts, area: area.map(a => a || 60), F, D, len: D['23'], pf: geom(pts, F).pf, weak, bad, same: pts.some((p, i) => pts.some((q, j) => j > i && dist(p, q) < 4)) }; }
function assign(B, M, pred, gate) {
  const c = K.map((_, k) => { let q = B[M.L.of[k]].filter(b => b.a >= Math.max(6, .1 * M.area[k]) && b.a <= 7 * M.area[k]); if (pred) q = q.filter(b => dist(b, pred[k]) < 2.2 * gate).sort((a, b) => dist(a, pred[k]) - dist(b, pred[k])); return q.slice(0, 14); });
  const r = (a, b, key) => dist(a, b) / M.D[key] - 1, pc = (b, k) => pred ? .5 * (dist(b, pred[k]) / gate) ** 2 : 0; let best = null, bc = pred ? 9 : 4;
  for (const he of c[2]) for (const mt of c[3]) { if (mt === he) continue; const a = r(he, mt, '23'); if (Math.abs(a) > .25) continue; const c1 = (a / .1) ** 2 + pc(he, 2) + pc(mt, 3); if (c1 >= bc) continue;
    for (const lm of c[1]) { if (lm === he || lm === mt) continue; const b = r(lm, he, '12'), d = r(lm, mt, '13'); if (Math.abs(b) > .4 || Math.abs(d) > .3) continue; const c2 = c1 + (b / .16) ** 2 + (d / .12) ** 2 + pc(lm, 1); if (c2 >= bc) continue;
      for (const st of c[0]) { if (st === lm || st === he || st === mt) continue; const e = r(st, lm, '01'); if (Math.abs(e) > .2) continue; const p = [st, lm, he, mt]; if (side(p) !== M.F) continue; const g = geom(p, M.F).pf - M.pf; if (g < -60 || g > 75) continue; const c3 = c2 + (e / .07) ** 2 + pc(st, 0); if (c3 < bc) { bc = c3; best = p; } } } }
  if (best || !pred) return best;
  // 1点だけ隠れたときは、残り3点を予測位置から拾う
  const near = c.map((q, k) => q[0] && dist(q[0], pred[k]) < gate ? q[0] : null); const used = new Set(), p = near.map(b => b && !used.has(b) ? (used.add(b), b) : null);
  const ok = (a, b, key, tol) => !p[a] || !p[b] || Math.abs(r(p[a], p[b], key)) < tol; if (p.filter(Boolean).length < 3 || !ok(0, 1, '01', .15) || !ok(1, 2, '12', .35) || !ok(1, 3, '13', .25) || !ok(2, 3, '23', .2)) return null; return p; }
class Tracker { constructor(M, fps) { this.M = M; this.gate = M.len * (.12 + 18 / fps); this.h = []; this.lost = 99; this.max = Math.max(2, Math.round(.06 * fps)); }
  step(img, t) { const B = blobs(img, this.M.L); let pred = null; const n = this.h.length;
    if (n && this.lost <= this.max) { const a = this.h[n - 1], b = this.h[n - 2]; pred = a.p.map((q, k) => { if (!b) return q; const d = (t - a.t) / Math.max(1e-6, a.t - b.t); return { x: q.x + (q.x - b.p[k].x) * d, y: q.y + (q.y - b.p[k].y) * d }; }); }
    let p = assign(B, this.M, pred, this.gate); if (!p && pred) { p = assign(B, this.M, null, this.gate); if (p) this.h = []; }
    if (!p) { this.lost++; if (this.lost > this.max) this.h = []; return [null, null, null, null]; }
    this.lost = 0; this.h.push({ t, p: p.map((q, k) => q || pred[k]) }); if (this.h.length > 2) this.h.shift(); return p.map(q => q && { x: q.x, y: q.y }); } }

/* ---- 波形 ---- */
function butter(x, fs, fc) { // 2次を往復。往復後の遮断周波数が fc になるように補正
  const w = Math.tan(Math.PI * Math.min(fc / .802, fs * .45) / fs), q = Math.SQRT2 * w, n = 1 + q + w * w, b = w * w / n, a1 = 2 * (w * w - 1) / n, a2 = (1 - q + w * w) / n;
  const N = x.length, P = Math.min(N - 1, Math.round(fs * .3)); if (N < 6) return [...x]; let y = []; for (let i = P; i > 0; i--) y.push(2 * x[0] - x[i]); y.push(...x); for (let i = 1; i <= P; i++) y.push(2 * x[N - 1] - x[N - 1 - i]);
  const run = v => { const o = new Array(v.length); let x1 = v[0], x2 = v[0], y1 = v[0], y2 = v[0]; for (let i = 0; i < v.length; i++) { const r = b * (v[i] + 2 * x1 + x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = v[i]; y2 = y1; y1 = r; o[i] = r; } return o; };
  return run(run(y).reverse()).reverse().slice(P, P + N); }
const grad = (y, dt) => y.map((v, i) => i === 0 ? (y[1] - y[0]) / dt : i === y.length - 1 ? (y[i] - y[i - 1]) / dt : (y[i + 1] - y[i - 1]) / (2 * dt));
const interp = (T, V, t) => { let a = 0, b = T.length - 1; if (t <= T[0]) return V[0]; if (t >= T[b]) return V[b]; while (b - a > 1) { const m = (a + b) >> 1; T[m] <= t ? a = m : b = m; } return V[a] + (V[b] - V[a]) * (t - T[a]) / (T[b] - T[a]); };
// t：秒、P：各コマの4点（null は未検出）→ 通過ごとの波形
function series(t, P, M, o) { const dts = t.slice(1).map((v, i) => v - t[i]), dt = median(dts), fs = 1 / dt, gap = Math.max(.1, 2.1 * dt), segs = []; let cur = null;
  const seen = K.map((_, k) => t.map((_, i) => i).filter(i => P[i][k]));
  const at = (k, i) => { if (P[i][k]) return P[i][k]; const s = seen[k]; let lo = 0, hi = s.length; while (lo < hi) { const m = (lo + hi) >> 1; s[m] < i ? lo = m + 1 : hi = m; } const b = s[lo], a = s[lo - 1]; if (a === undefined || b === undefined || t[b] - t[a] > gap + 1e-6) return null; const f = (t[i] - t[a]) / (t[b] - t[a]); return { x: P[a][k].x + f * (P[b][k].x - P[a][k].x), y: P[a][k].y + f * (P[b][k].y - P[a][k].y) }; };
  t.forEach((v, i) => { const p = K.map((_, k) => at(k, i)); if (p.every(Boolean)) { if (!cur) segs.push(cur = { i0: i, T: [], p: [], miss: 0 }); cur.T.push(v); cur.p.push(p); if (P[i].some(q => !q)) cur.miss++; } else cur = null; });
  const L = M.len, out = [];
  for (const s of segs) { if (s.T.length < 8 || s.T.at(-1) - s.T[0] < .25) continue; const n = Math.floor((s.T.at(-1) - s.T[0]) / dt + 1e-6) + 1, T = Array.from({ length: n }, (_, i) => s.T[0] + i * dt), g = s.p.map(p => geom(p, M.F)), f = v => butter(T.map(x => interp(s.T, v, x)), fs, o.fc);
    const ang = f(g.map(q => q.pf - o.zero)), pitch = f(g.map(q => q.pitch)), xy = k => ({ x: f(s.p.map(p => p[k].x)), y: f(s.p.map(p => p[k].y)) }), sp = q => { const a = grad(q.x, dt), b = grad(q.y, dt); return a.map((v, i) => hyp(v, b[i]) / L); };
    out.push({ T, ang, vel: grad(ang, dt), pitch, vHE: sp(xy(2)), vMT: sp(xy(3)), miss: s.miss / s.T.length, i0: s.i0, i1: s.i0 + s.T.length - 1 }); }
  return { segs: out, dt, fs }; }
// 蹴り出し・反復の検出。mode: gait / hr / pf
function pushoffs(S, mode, pat) { // pat：模様で追ったとき。離地後のぶれで途切れても、角速度の山まで読めていれば使い、最大底屈は「以上」とする
  const steps = [], flat = []; for (const s of S.segs) s.T.forEach((_, i) => { if (s.vHE[i] < 1.5 && s.vMT[i] < 1.5) flat.push(s.pitch[i]); }); const base = flat.length > 4 ? median(flat) : 0, dt = S.dt, gait = mode === 'gait';
  S.segs.forEach((s, si) => { const { T, ang, vel } = s, n = T.length, w = x => Math.round(x / dt), pk = []; for (let i = 1; i < n - 1; i++) if (vel[i] >= vel[i - 1] && vel[i] > vel[i + 1] && vel[i] > (gait ? 40 : 60)) pk.push(i);
    const cand = pk.map(i => { let top = i; for (let j = i; j < Math.min(n, i + w(gait ? .35 : .9)) && vel[j] > -30; j++) if (ang[j] > ang[top]) top = j; let lo = i; for (let j = i; j >= Math.max(0, i - w(gait ? .45 : 1)); j--) if (ang[j] < ang[lo]) lo = j; return { i, top, lo }; })
      .filter(c => ang[c.top] - ang[c.lo] > 5 && (!gait || (s.pitch[c.top] - base > 12 && s.vMT[c.i] < 9))).sort((a, b) => vel[b.i] - vel[a.i]), keep = []; for (const c of cand) if (keep.every(q => Math.abs(q.i - c.i) * dt > (gait ? .5 : .8))) keep.push(c);
    for (const { i, top, lo } of keep.sort((a, b) => a.i - b.i)) { const e = { seg: si, tV: T[i], vel: vel[i], tPF: T[top], pf: ang[top], tDF: T[lo], df: ang[lo], rom: ang[top] - ang[lo], dur: T[top] - T[lo], edge: lo <= 1 || (!(pat && gait) && (top >= n - 2 || (n - 1 - top) * dt < .02)), cut: !!(pat && gait && (n - 1 - top) * dt < .034), use: true, iV: i, HO: null, TO: null, IC: null };
      if (gait) { let j = i; while (j > 0 && s.pitch[j] - base > 5) j--; if (s.pitch[j] - base <= 5) e.HO = T[j]; for (let q = i; q < Math.min(n, i + w(.25)); q++) if (s.vMT[q] > 3) { e.TO = T[q]; break; } let q = e.HO === null ? i : j; while (q > 0 && s.vHE[q] < 3) q--; if (q > 0 && e.HO !== null && s.vHE[q] >= 3) e.IC = T[q]; }
      if (e.cut) for (let j = i + 1; j <= top; j++) if (vel[j] > e.vel) { e.vel = vel[j]; e.tV = T[j]; e.iV = j; e.vcut = true; } // 山の手前で途切れた
      e.use = !e.edge && !e.vcut; steps.push(e); } });
  if (!gait) { const u = steps.filter(e => e.use), big = [...u].sort((p, q) => q.rom - p.rom).slice(0, Math.ceil(u.length / 2)), m = big.length ? median(big.map(e => e.rom)) : 0; for (const e of u) if (e.rom < .5 * m) { e.use = false; e.small = true; } } // 反復の前後の小さな動きは数えない
  return { steps, base }; }

/* ---- 立位（0°）の自動検出 ---- */
// 4点が映り始めてから sec 秒の中で、最も静かな区間（2秒。短ければ1秒）の角度の中央値を返す
function standing(t, P, M, sec = 5) { const all = [], dt = median(t.slice(1).map((v, i) => v - t[i])); let t0 = null; t.forEach((v, i) => { if (P[i].every(Boolean) && (t0 === null || v <= t0 + sec)) { t0 ??= v; const g = geom(P[i], M.F); all.push({ t: v, pf: g.pf, pitch: g.pitch, p: P[i] }); } });
  for (const w of [2, 1]) { const c = []; for (let a = t0; a !== null && a + w <= t0 + sec + dt; a += .1) { const q = all.filter(s => s.t >= a - 1e-6 && s.t < a + w); if (q.length < .8 * w / dt) continue; const move = Math.max(...[1, 2, 3].flatMap(k => ['x', 'y'].map(d => { const v = q.map(s => s.p[k][d]).sort((x, y) => x - y); return v[Math.floor(v.length * .95)] - v[Math.floor(v.length * .05)]; }))) / M.len; c.push({ v: median(q.map(s => s.pf)), sd: sd(q.map(s => s.pf)), pitch: median(q.map(s => s.pitch)), move, a, b: a + w }); }
    const low = Math.min(...c.map(q => q.pitch)), ok = c.filter(q => q.sd < 1.2 && q.move < .12 && q.pitch < low + 3).sort((x, y) => x.sd - y.sd); if (ok.length) return ok[0]; } // かかとを上げて止まっている区間は使わない
  return null; }

/* ---- 加速度センサー（Sync RecordTpro の Foot / Shark CSV） ---- */
function parseImu(txt) { const t = [], g = []; for (const l of txt.split(/\r?\n/)) { const c = l.split(','); if (c[0] !== 'ags' || c.length < 8) continue; const v = +c[1]; if (t.length && v <= t.at(-1)) continue; t.push(v); g.push(c.slice(2, 8).map(Number)); } if (t.length < 100) throw new Error('センサーの行（ags）が見つかりません'); return { t, g }; }
function imuAnkle(foot, shank, fc) { const t0 = Math.max(foot.t[0], shank.t[0]), t1 = Math.min(foot.t.at(-1), shank.t.at(-1)); if (t1 - t0 < 1000) throw new Error('FootとSharkの記録時刻が重なっていません'); const n = Math.floor((t1 - t0) / 2) + 1, col = (d, j, sc) => { const V = d.g.map(r => r[j] / sc); return Array.from({ length: n }, (_, i) => interp(d.t, V, t0 + 2 * i)); };
  const D = [foot, shank].map(d => [0, 1, 2, 3, 4, 5].map(j => col(d, j, j < 3 ? 10000 : 100))); let best = [Infinity, 0]; // 既存の解析と同じ：開始3秒内で最も静かな0.5秒を0とする
  for (let l = 0; l < 1250 && l + 250 <= n; l += 25) { let s = 0; for (const d of D) d.forEach((v, j) => { const q = v.slice(l, l + 250), m = mean(q); s += (j < 3 ? 1e4 : 1) * q.reduce((a, x) => a + (x - m) ** 2, 0) / 250; }); if (s < best[0]) best = [s, l]; }
  const b = D.map(d => mean(d[3].slice(best[1], best[1] + 250))), w = butter(D[0][3].map((v, i) => -((v - b[0]) - (D[1][3][i] - b[1]))), 500, fc), T = w.map((_, i) => i / 500), a = [0]; for (let i = 1; i < n; i++) a.push(a[i - 1] + (w[i] + w[i - 1]) / 1000); return { T, w, a }; }
// 角速度の波形どうしを重ね、時刻のずれを求める。t_imu = t_video + off
function alignImu(S, I) { const V = []; for (const s of S.segs) for (let t = s.T[0]; t <= s.T.at(-1); t += .01) V.push([t, interp(s.T, s.vel, t)]); if (V.length < 30) return []; const end = I.T.at(-1), at = t => { const i = t * 500, a = Math.floor(i); return I.w[a] + (I.w[Math.min(a + 1, I.w.length - 1)] - I.w[a]) * (i - a); };
  const score = off => { let n = 0, x = 0, y = 0, xx = 0, yy = 0, xy = 0, d = 0; for (const [t, v] of V) { const u = t + off; if (u < 0 || u > end) continue; const w = at(u); n++; x += v; y += w; xx += v * v; yy += w * w; xy += v * w; d += (v - w) ** 2; } if (n < .8 * V.length) return null; return { off, r: (xy - x * y / n) / Math.sqrt((xx - x * x / n) * (yy - y * y / n)), rmse: Math.sqrt(d / n) }; };
  let all = []; for (let o = -V.at(-1)[0]; o <= end; o += .01) { const q = score(o); if (q) all.push(q); } const out = []; all = all.sort((a, b) => a.rmse - b.rmse); for (const q of all) { if (out.length >= 5) break; if (out.every(p => Math.abs(p.off - q.off) > .25)) out.push(q); }
  return out.map(q => { let b = q; for (let d = -.012; d <= .0121; d += .002) { const z = score(q.off + d); if (z && z.rmse < b.rmse) b = z; } return b; }); }
export { standing, K, NAMES, mean, sd, median, dist, geom, makeModel, blobs, assign, Tracker, butter, series, pushoffs, parseImu, imuAnkle, alignImu, interp, side };
