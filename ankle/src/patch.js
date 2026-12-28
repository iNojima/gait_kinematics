// 模様による追跡（反射マーカーなど、色のない目印用）
// 下腿と足部を「外くるぶしでつながった2本の棒」とみなし、目印のまわりの模様が最も合う位置と向きをコマごとに探す
const D = 180 / Math.PI;
export const toGray = (img, g) => { const s = new Uint32Array(img.data.buffer, img.data.byteOffset, img.width * img.height), o = g && g.data.length === s.length ? g.data : new Uint8Array(s.length); for (let i = 0; i < s.length; i++) { const c = s[i]; o[i] = ((c & 255) * 77 + (c >> 8 & 255) * 150 + (c >> 16 & 255) * 29) >> 8; } return { data: o, w: img.width, h: img.height, x0: 0, y0: 0 }; };
function grid(r, n, sg) { const a = [], b = [], w = []; for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (i * i + j * j <= n * n + .5) { a.push(i * r / n); b.push(j * r / n); w.push(sg ? Math.exp(-(i * i + j * j) / (n * n) / (2 * sg * sg)) : 1); } return { x: Float32Array.from(a), y: Float32Array.from(b), w: Float32Array.from(w), W: w.reduce((q, v) => q + v, 0), n: a.length }; } // w：中心（目印）を重く見る
const buf = new Float32Array(2048);
// 必要な範囲だけぼかした画像を作る（動きぶれのあるコマどうしを比べるため）
function soften(im, cx, cy, R, k) { const x0 = Math.max(im.x0, Math.floor(cx - R)), y0 = Math.max(im.y0, Math.floor(cy - R)), x1 = Math.min(im.x0 + im.w, Math.ceil(cx + R)), y1 = Math.min(im.y0 + im.h, Math.ceil(cy + R)), w = x1 - x0, h = y1 - y0; if (w < 4 || h < 4) return im; let a = new Float32Array(w * h), b = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = im.data[(y + y0 - im.y0) * im.w + x + x0 - im.x0];
  for (let n = 0; n < 2; n++) { for (const [N, M, p, q] of [[h, w, w, 1], [w, h, 1, w]]) { for (let i = 0; i < N; i++) { let s = 0, c = 0; const o = i * p; for (let j = 0; j < Math.min(k, M); j++) { s += a[o + j * q]; c++; } for (let j = 0; j < M; j++) { if (j + k < M) { s += a[o + (j + k) * q]; c++; } if (j - k - 1 >= 0) { s -= a[o + (j - k - 1) * q]; c--; } b[o + j * q] = s / c; } } [a, b] = [b, a]; } } return { data: a, w, h, x0, y0 }; }
function sample(im, G, cx, cy, ang, out) { const c = Math.cos(ang), s = Math.sin(ang), W = im.w, H = im.h, d = im.data; cx -= im.x0; cy -= im.y0; let m = 0;
  for (let k = 0; k < G.n; k++) { const x = cx + G.x[k] * c - G.y[k] * s, y = cy + G.x[k] * s + G.y[k] * c; let X = Math.floor(x), Y = Math.floor(y); if (X < 0 || Y < 0 || X >= W - 1 || Y >= H - 1) return false; const fx = x - X, fy = y - Y, o = Y * W + X, v = (d[o] * (1 - fx) + d[o + 1] * fx) * (1 - fy) + (d[o + W] * (1 - fx) + d[o + W + 1] * fx) * fy; out[k] = v; m += v * G.w[k]; }
  m /= G.W; let q = 0; for (let k = 0; k < G.n; k++) { const v = out[k] - m; q += v * v * G.w[k]; out[k] = v * Math.sqrt(G.w[k]); } const z = 1 / Math.sqrt(q + 40 * G.W); for (let k = 0; k < G.n; k++) out[k] *= z; return true; }
const dot = (T, G) => { let s = 0; for (let k = 0; k < G.n; k++) s += T[k] * buf[k]; return s; };
const rot = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }; };

export class PatchTracker {
  constructor(im, pts, fps) { const [ST, LM, HE, MT] = pts, sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y }); this.L = Math.hypot(MT.x - HE.x, MT.y - HE.y); this.fps = fps;
    const s = sub(ST, LM), h = sub(HE, LM), m = sub(MT, LM), mul = (p, k) => ({ x: p.x * k, y: p.y * k }), L = this.L; this.Gc = grid(.3 * L, 4); this.Gf = grid(.2 * L, Math.max(4, Math.min(9, Math.round(.2 * L))), .5); this.Gm = grid(.17 * L, Math.max(4, Math.min(8, Math.round(.17 * L))), .55); this.seedPose = { x: LM.x, y: LM.y, s: 0, f: 0 }; this.lost = 0; this.f0 = this.dir(HE, MT); this.s0 = this.dir(LM, ST); this.kb = Math.max(1, Math.round(.07 * L)); this.R = Math.hypot(s.x, s.y) + 1.6 * L; this.off = [0, 1, 2, 3].map(() => ({ x: 0, y: 0 }));
    // seg 0：下腿、1：足部。rel は外くるぶしからの位置（最初のコマの向き）
    this.an = [{ seg: 0, rel: s, w: 1, pt: 0 }, { seg: 1, rel: { x: 0, y: 0 }, w: 1, pt: 1 }, { seg: 1, rel: h, w: .8, pt: 2 }, { seg: 1, rel: m, w: 1, pt: 3 }, { seg: 0, rel: mul(s, .3), w: 1 }, { seg: 0, rel: mul(s, .62), w: .7 }, { seg: 1, rel: { x: (h.x + m.x) / 2, y: (h.y + m.y) / 2 }, w: .7 }, { seg: 1, rel: { x: m.x * .72, y: m.y * .72 - .03 * L }, w: .8 }];
    this.W = this.an.reduce((q, a) => q + a.w, 0); this.bank = [[], []]; // 向きごとの見え方。明るさの当たり方が変わっても追えるように、約7°ごとに覚える
    this.M0 = pts.map(q => { const o = new Float32Array(this.Gm.n); return sample(im, this.Gm, q.x, q.y, 0, o) ? o : null; }); // 目印そのもの。球は体が回っても光の当たり方が同じなので、向きを変えずに比べる
    const t = this.learn(im, this.seedPose, pts); this.ok = !!t; if (t) { this.T0 = t; this.bank[0].push({ a: 0, T: t, v: 0 }); this.bank[1].push({ a: 0, T: t, v: 0 }); } this.pose = { ...this.seedPose }; this.v = null; this.score = 1; this.okPose = this.pose; }
  dir(a, b) { return Math.atan2(b.y - a.y, b.x - a.x); }
  at(p, a) { const r = rot(a.rel, a.seg ? p.f : p.s); return { x: p.x + r.x, y: p.y + r.y }; }
  learn(im, p, pts) { const T = [], sm = soften(im, p.x, p.y, this.R, this.kb); for (let i = 0; i < this.an.length; i++) { const a = this.an[i], q = pts[i] || this.at(p, a), g = a.seg ? p.f : p.s, c = new Float32Array(this.Gc.n), f = new Float32Array(this.Gf.n), b = new Float32Array(this.Gc.n); if (!sample(im, this.Gc, q.x, q.y, g, c) || !sample(im, this.Gf, q.x, q.y, g, f) || !sample(sm, this.Gc, q.x, q.y, g, b)) return null; T.push({ c, f, b }); } return T; }
  near(k, a) { let b = null; for (const e of this.bank[k]) if (!b || Math.abs(e.a - a) < Math.abs(b.a - a)) b = e; return b; }
  eval(im, p) { let s = 0; const key = this.soft ? 'b' : 'c', B = [this.near(0, p.s).T, this.near(1, p.f).T]; for (let i = 0; i < this.an.length; i++) { const a = this.an[i], q = this.at(p, a); if (!sample(im, this.Gc, q.x, q.y, a.seg ? p.f : p.s, buf)) { if (i < 4) s -= .2; continue; } const T = B[a.seg]; s += a.w * dot(T[i][key], this.Gc); } s /= this.W; const q = this.pr; if (q) { const L = this.L, k = this.fps / 60, cap = v => Math.min(v, 9), dp = Math.hypot(p.x - q.x, p.y - q.y) / L * k, df = (p.f - q.f) * k, dsk = (p.s - q.s) * k; s -= (this.pk || .012) * (cap((dp / .1) ** 2) + cap((df / .055) ** 2)) + .012 * Math.min((dsk / .04) ** 2, 30); } return s; } // 直前の動きから大きく外れるほど減点
  parts(im, p) { const key = this.soft ? 'b' : 'c'; return this.an.map(a => { const q = this.at(p, a), g = a.seg ? p.f : p.s; return sample(im, this.Gc, q.x, q.y, g, buf) ? dot(this.near(a.seg, g).T[this.an.indexOf(a)][key], this.Gc) : 0; }); }
  search(im, p0, g, da) { let p = { ...p0 }, b = this.eval(im, p); const tryP = q => { const v = this.eval(im, q); if (v > b) { b = v; p = q; return true; } return false; }, o = { ...p };
    for (let y = -g; y <= g + 1e-6; y += g / 3) for (let x = -g; x <= g + 1e-6; x += g / 3) tryP({ ...o, x: o.x + x, y: o.y + y });
    for (const k of ['f', 's', 'f']) { const o2 = { ...p }; for (let a = -da; a <= da + 1e-6; a += da / 5) tryP({ ...o2, [k]: o2[k] + a }); }
    let sp = g / 3, sa = da / 8; while (sp > .06 || sa > .003) { let any = false; for (const [k, d] of [['x', sp], ['y', sp], ['f', sa], ['s', sa]]) for (const z of [d, -d]) if (tryP({ ...p, [k]: p[k] + z })) { any = true; break; } if (!any) { sp /= 2; sa /= 2; } } return { p, b }; }
  refine(im, p) { const lim = .17 * this.L, wt = []; const out = this.an.slice(0, 4).map((a, i) => { const q = this.at(p, a), g = a.seg ? p.f : p.s, o0 = rot({ x: .6 * this.off[i].x, y: .6 * this.off[i].y }, g), T = this.near(a.seg, g).T[i].f, M = this.M0[i];
      const nm = (x, y) => M && sample(im, this.Gm, q.x + x, q.y + y, 0, buf) ? dot(M, this.Gm) : 0, f = (x, y) => { if (!sample(im, this.Gf, q.x + x, q.y + y, g, buf)) return -9; const n = dot(T, this.Gf); return .4 * n + .6 * nm(x, y) - ((this.soft ? 1.5 : .25) * (x * x + y * y) + .35 * ((x - o0.x) ** 2 + (y - o0.y) ** 2)) / (lim * lim); };
      let x = o0.x, y = o0.y, b = f(x, y); const d0 = lim / 4; for (let v = -4; v <= 4; v++) for (let u = -4; u <= 4; u++) { if (u * u + v * v > 16) continue; const n = f(u * d0, v * d0); if (n > b) { b = n; x = u * d0; y = v * d0; } } let d = d0 / 2; while (d > .02) { let any = false; for (const [u, v] of [[d, 0], [-d, 0], [0, d], [0, -d]]) { const n = f(x + u, y + v); if (n > b) { b = n; x += u; y += v; any = true; break; } } if (!any) d /= 2; }
      wt.push(nm(x, y)); const o = rot({ x, y }, -g); this.off[i] = o; return { x: q.x + x, y: q.y + y }; }); this.mk = wt; return out; }
  // 見失ったとき：足底接地中の見え方を、前の位置から進行方向へ広く探す
  step(im0) { let im = im0; const L = this.L, v = this.v, p = this.pose, q = v ? { x: p.x + v.x, y: p.y + v.y, s: p.s + v.s, f: p.f + v.f } : { ...p }, k = 60 / this.fps; this.pr = v ? q : null; this.soft = !!v && Math.hypot(v.x, v.y) / k > .2 * L; if (this.soft) im = soften(im0, q.x, q.y, this.R + L, this.kb); let r = this.search(im, q, L * (.1 + .14 * k), .12 + .28 * k); if (r.b < .7 && v) { this.pk = .002; const r2 = this.search(im, q, L * (.15 + .25 * k), .7); this.pk = 0; if (r2.b > r.b + .06) r = r2; }
    this.q = this.parts(im, r.p); this.score = r.b; const n = { ...r.p }; im = im0; const pts = this.refine(im, n), m = this.mk; // 目印がはっきり見えていれば、向きを目印の位置から決め直す（少しずつのずれをためない）
    if (m[2] > .6 && m[3] > .6) n.f = this.dir(pts[2], pts[3]) - this.f0 + 0; if (m[0] > .6 && m[1] > .6) n.s = this.dir(pts[1], pts[0]) - this.s0; for (const k2 of ['f', 's']) n[k2] = Math.atan2(Math.sin(n[k2]), Math.cos(n[k2])); if (m[1] > .6) { n.x = pts[1].x; n.y = pts[1].y; } const al = v ? .65 : 1, mix = (k2) => al * (n[k2] - p[k2]) + (1 - al) * (v ? v[k2] : 0); this.v = { x: mix('x'), y: mix('y'), s: mix('s'), f: mix('f') }; this.pose = n;
    const sp = Math.hypot(this.v.x, this.v.y) / L; if (r.b > (this.soft ? .74 : .6)) for (const [k, a] of [[0, n.s], [1, n.f]]) { const e = this.near(k, a), far = Math.abs(e.a - a) > .1; if (far || (e.v > .1 && sp < .5 * e.v && r.b > .75 && Math.abs(e.a - a) < .03)) { const T = this.learn(im, n, pts.map((z, i) => this.mk[i] > .55 ? z : null)); if (T) { if (far) this.bank[k].push({ a, T, v: sp }); else Object.assign(e, { a, T, v: sp }); } } }
    return { b: r.b, q: this.q, soft: this.soft, pts, pose: n }; } }

// 動画を頭から順に処理する。seeds は「点を置いたコマ → 4点」。置いたコマごとに新しく追いかけ始め、少し前のコマへもさかのぼる。
// ぶれて足が読めなくなったら、まちがった点を出さずに空（null）にする
export class PatchRun {
  constructor(seeds, o) {
    this.seeds = seeds; this.P = []; this.B = []; this.fps = o.fps; this.T = null; this.ring = [];
    const all = [...seeds.values()], L = Math.max(...all.map(p => Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y))), ys = all.flat().map(p => p.y);
    this.y0 = Math.max(0, Math.floor(Math.min(...ys) - 2 * L)); this.y1 = Math.min(o.h, Math.ceil(Math.max(...ys) + 2 * L));
    const xs = all.flat().map(p => p.x); this.x0 = o.still ? Math.max(0, Math.floor(Math.min(...xs) - 3 * L)) : 0; this.x1 = o.still ? Math.min(o.w, Math.ceil(Math.max(...xs) + 3 * L)) : o.w; // その場の動作は足のまわりだけを見る
    this.keep = Math.max(30, Math.floor((o.mem || 220e6) / ((this.x1 - this.x0) * (this.y1 - this.y0)))); // さかのぼるために覚えておくコマ数
  }
  // full は w×h の白黒画像
  crop(full) {
    const { x0, y0 } = this, w = this.x1 - x0, h = this.y1 - y0, d = this.ring.length >= this.keep ? this.ring.shift().im.data : new Uint8Array(w * h);
    for (let y = 0; y < h; y++) d.set(full.data.subarray((y0 + y) * full.w + x0, (y0 + y) * full.w + x0 + w), y * w);
    return { data: d, w, h, x0, y0 };
  }
  // 足部（甲・小指側）と全体の一致度で「見えている」を決める
  ok(T, r) {
    if (r.b < .5 || (r.q[6] + r.q[7]) / 2 < .5 || r.q[3] < .4) return false;
    if (r.soft && Math.min(r.q[3], r.q[6], r.q[7]) < .58) return false; // 速い動きのときは足部の3か所すべてが合うことを求める
    T.bad = r.b < .62 ? (T.bad || 0) + 1 : 0; return T.bad < 4;
  }
  put(i, r) { this.P[i] = r.pts; this.B[i] = r.b; }
  push(i, full) {
    const im = this.crop(full), sd = this.seeds.get(i); this.P[i] = null; this.B[i] = 0; this.ring.push({ i, im });
    if (sd) {
      this.P[i] = sd.map(q => ({ x: q.x, y: q.y })); this.B[i] = 1; this.T = new PatchTracker(im, sd, this.fps);
      const T = new PatchTracker(im, sd, this.fps);
      for (let j = this.ring.length - 2; j >= 0; j--) { const e = this.ring[j]; if (this.seeds.has(e.i)) break; const r = T.step(e.im); if (!this.ok(T, r) || this.B[e.i] >= r.b) break; this.put(e.i, r); }
      return;
    }
    if (!this.T) return;
    const r = this.T.step(im); if (this.ok(this.T, r)) this.put(i, r); else this.T = null;
  }
}
