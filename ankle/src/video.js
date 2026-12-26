// MP4 / MOV の各コマの正確な時刻を読み、順番に取り出す
import { createFile } from 'mp4box';
export async function openVideo(file) {
  const mp4 = createFile(false); let info = null, err = null; mp4.onReady = i => { info = i; }; mp4.onError = (m, x) => { err = x || m; };
  const CH = 4 << 20; let pos = 0, n = 0; const frag = () => info && info.isFragmented;
  while (pos < file.size && !err && (!info || frag()) && n++ < 4000) { const b = await file.slice(pos, pos + CH).arrayBuffer(); b.fileStart = pos; const nx = mp4.appendBuffer(b, pos + CH >= file.size); pos = nx > pos ? nx : pos + CH; }
  mp4.flush(); const tr = info?.videoTracks?.[0]; if (!tr) throw new Error('この動画は読み込めません。MP4 または MOV の動画を選んでください。');
  const trak = mp4.getTrackById(tr.id), S = mp4.getTrackSamplesInfo(tr.id), ed = trak.edts?.elst?.entries || []; let shift = 0, lead = 0;
  for (const e of ed) { if (e.media_time < 0) lead += e.segment_duration / info.timescale; else { shift = e.media_time; break; } } if (!ed.length) shift = Math.min(...S.slice(0, 40).map(s => s.cts));
  const smp = S.map((s, i) => ({ i, off: s.offset, size: s.size, key: s.is_sync, cts: s.cts, t: (s.cts - shift) / s.timescale + lead })), T = smp.filter(s => s.t > -1e-6).map(s => s.t).sort((a, b) => a - b);
  if (T.length < 5) throw new Error('コマの情報を読み取れませんでした。');
  const m = trak.tkhd.matrix, rot = m ? (Math.round(Math.atan2(m[1], m[0]) * 180 / Math.PI) + 360) % 360 : 0, d = trak.mdia.minf.stbl.stsd.entries[0], box = d.avcC || d.hvcC || d.vpcC || d.av1C; let desc;
  if (box && !d.vpcC) { const { DataStream } = await import('mp4box'); const s = new DataStream(undefined, 0, 0); box.write(s); desc = new Uint8Array(s.buffer.slice(8, s.getPosition ? s.getPosition() : undefined)); }
  const dt = T.slice(1).map((v, i) => v - T[i]).sort((a, b) => a - b)[(T.length - 1) >> 1], cfg = { codec: tr.codec, codedWidth: tr.video.width, codedHeight: tr.video.height, description: desc };
  return { file, smp, T, rot, cfg, fps: 1 / dt, codec: tr.codec, w: rot % 180 ? tr.video.height : tr.video.width, h: rot % 180 ? tr.video.width : tr.video.height }; }
// a〜b秒のコマを順に cb(描画元, 時刻, 回転) へ渡す
export async function eachFrame(V, a, b, video, cb) {
  let ok = false; try { ok = typeof VideoDecoder !== 'undefined' && (await VideoDecoder.isConfigSupported(V.cfg)).supported; } catch { }
  if (ok) try { return await decode(V, a, b, cb); } catch (e) { if (e.stop) throw e; console.warn('コマ送り方式に切り替えます', e); }
  for (const t of V.T) { if (t < a - 1e-6 || t > b + 1e-6) continue; await seek(video, t + .5 / V.fps); await cb(video, t, 0); } return 'seek'; }
export const seek = (v, t) => new Promise((ok, no) => { t = Math.min(t, (v.duration || 1e9) - 1e-3); if (Math.abs(v.currentTime - t) < 1e-4 && !v.seeking && v.readyState >= 2) return ok(); const z = setTimeout(() => no(new Error('動画の表示が止まりました')), 8000); let drawn = false, fin = null; v.requestVideoFrameCallback?.(() => { drawn = true; fin?.(); });
  v.addEventListener('seeked', () => { clearTimeout(z); if (drawn) return ok(); const w = setTimeout(ok, 120); fin = () => { clearTimeout(w); ok(); }; }, { once: true }); // 新しいコマが表示されるまで待つ（Safariは少し遅れる）
  v.currentTime = t; });
async function decode(V, a, b, cb) {
  let s0 = 0, s1 = 0; V.smp.forEach((s, i) => { if (s.key && s.t <= a + 1e-6) s0 = i; if (s.t <= b + 1e-6) s1 = i; }); const q = []; let wake = () => { }, bad = null; const ping = () => { const w = wake; wake = () => { }; w(); }, wait = () => new Promise(r => { wake = r; setTimeout(r, 200); });
  const dec = new VideoDecoder({ output: f => { q.push(f); ping(); }, error: e => { bad = e; ping(); } }); dec.configure(V.cfg); let i = s0, buf = null, bs = 0, done = false, n = 0, idle = 0;
  const T = new Map(V.smp.map(s => [Math.round(s.t * 1e6), s.t]));
  try { while (true) { if (bad) throw bad;
      while (i <= s1 && dec.decodeQueueSize < 12 && q.length < 6) { const s = V.smp[i]; if (!buf || s.off < bs || s.off + s.size > bs + buf.byteLength) { bs = s.off; buf = await V.file.slice(bs, bs + Math.max(s.size, 8 << 20)).arrayBuffer(); } dec.decode(new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: Math.round(s.t * 1e6), data: new Uint8Array(buf, s.off - bs, s.size) })); i++; }
      if (i > s1 && !done) { done = true; dec.flush().then(() => { done = 2; ping(); }, e => { bad = e; ping(); }); }
      if (q.length) { idle = 0; const f = q.shift(), t = T.get(f.timestamp) ?? f.timestamp / 1e6; try { if (t >= a - 1e-6 && t <= b + 1e-6) { n++; await cb(f, t, V.rot); } } finally { f.close(); } }
      else if (done === 2) break; else { await wait(); if (++idle > 100) throw new Error('動画の読み取りが止まりました'); } } }
  finally { q.forEach(f => f.close()); if (dec.state !== 'closed') dec.close(); } if (!n) throw new Error('コマを取り出せませんでした'); return 'webcodecs'; }
