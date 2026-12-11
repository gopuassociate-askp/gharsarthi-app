'use strict';
// Draws the day's news reel (runs on GitHub's free machines each morning; see social/reel/reel.yml).
// Needs no keys: the script and Sneha's voice come from our n8n server, which holds the voice key itself.
//   node render.js <YYYY-MM-DD> <out-dir>      (N8N=https://app.sadasneha.in by default)
// Output: <out-dir>/reel.mp4 (1080x1920, under 60 s) and poster.jpg. Exits 3 when there is no reel to draw today.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const N8N = process.env.N8N || 'https://app.sadasneha.in';
const SITE = 'https://sadasneha.in';
const PAD = 0.35;   // a short breath after each line
const [date, outDir] = process.argv.slice(2);
if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !outDir) { console.error('usage: node render.js YYYY-MM-DD out-dir'); process.exit(2); }
fs.mkdirSync(outDir, { recursive: true });
const W = (f) => path.join(outDir, f);
const run = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'] }).toString();
const dur = (f) => parseFloat(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]));
const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function get(url, binary) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return binary ? Buffer.from(await r.arrayBuffer()) : r.json();
      console.error('  ', r.status, url.replace(/\?.*/, ''));
    } catch (e) { console.error('  ', e.message); }
    await new Promise((ok) => setTimeout(ok, 3000 * (i + 1)));
  }
  throw new Error('could not fetch ' + url.replace(/\?.*/, ''));
}

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Mukta:wght@500;700;800&display=swap');
*{margin:0;box-sizing:border-box} body{width:1080px;height:1920px;font-family:'Mukta','Noto Sans Devanagari',sans-serif;color:#fff;overflow:hidden;
background:radial-gradient(1200px 900px at 50% 28%,#1e3a8a 0%,#0b1b3a 55%,#060f24 100%);position:relative}
.top{position:absolute;top:56px;left:56px;right:56px;display:flex;align-items:center;gap:20px}
.top img{width:92px;height:92px;border-radius:24px}
.brand b{display:block;font-size:46px;font-weight:800;line-height:1}
.brand span{font-size:28px;color:#fdba74;font-weight:700}
.date{margin-left:auto;background:#ffffff1f;border:2px solid #ffffff33;border-radius:999px;padding:10px 26px;font-size:30px;font-weight:700}
.ring{position:absolute;top:250px;left:220px;width:640px;height:640px;border-radius:50%;background:conic-gradient(#f59e0b,#ea580c,#f59e0b);padding:14px;box-shadow:0 30px 80px #0008}
.ring i{display:block;width:100%;height:100%;border-radius:50%;background:#000}
.live{position:absolute;top:896px;left:50%;transform:translateX(-50%);background:#dc2626;border-radius:999px;padding:8px 26px;font-size:30px;font-weight:800;letter-spacing:1px}
.card{position:absolute;left:56px;right:56px;top:990px;background:#ffffff;color:#1f2937;border-radius:44px;padding:52px 54px;box-shadow:0 30px 80px #0007;min-height:560px}
.tag{display:inline-block;background:#ea580c;color:#fff;border-radius:999px;padding:8px 26px;font-size:34px;font-weight:800}
.tag.good{background:#15803d}
.head{margin-top:26px;font-size:74px;line-height:1.22;font-weight:800;color:#111827}
.head.long{font-size:64px}
.src{margin-top:24px;font-size:32px;color:#6b7280;font-weight:600}
.dots{position:absolute;bottom:200px;left:0;right:0;display:flex;justify-content:center;gap:18px}
.dots i{width:22px;height:22px;border-radius:50%;background:#ffffff40}.dots i.on{background:#f59e0b;width:64px;border-radius:12px}
.foot{position:absolute;bottom:0;left:0;right:0;height:150px;background:linear-gradient(90deg,#c2410c,#ea580c,#f59e0b);display:flex;align-items:center;justify-content:center;gap:18px;font-size:40px;font-weight:800}
.note{position:absolute;bottom:160px;right:56px;font-size:22px;color:#ffffff99}
.outro .head{font-size:80px}.cta{margin-top:30px;display:inline-block;background:#111827;color:#fff;border-radius:24px;padding:18px 34px;font-size:44px;font-weight:800}`;

function cardHtml(s, dateHi, count, logo) {
  const n = /^n(\d)$/.test(s.k) ? +s.k.slice(1) : 0, outro = s.k === 'outro';
  return `<!doctype html><meta charset="utf-8"><style>${CSS}</style><body class="${outro ? 'outro' : ''}">
<div class="top"><img src="${logo}"><div class="brand"><b>सदा स्नेहा</b><span>ताज़ा ख़बरें</span></div><div class="date">${esc(dateHi)}</div></div>
<div class="ring"><i></i></div><div class="live">● स्नेहा के साथ</div>
<div class="card"><span class="tag${s.good ? ' good' : ''}">${esc(s.tag)}</span><div class="head${s.head.length > 48 ? ' long' : ''}">${esc(s.head)}</div>
${outro ? '<span class="cta">📲 सदा स्नेहा ऐप – मुफ़्त</span>' : s.src ? `<div class="src">${esc(s.src)}</div>` : ''}</div>
<div class="dots">${Array.from({ length: count }, (_, i) => `<i class="${i + 1 === n ? 'on' : ''}"></i>`).join('')}</div>
<div class="note">स्नेहा – डिजिटल प्रस्तोता · ख़बरें हमारे अपने शब्दों में</div>
<div class="foot">▶ पूरी ख़बरें देखिए – सदा स्नेहा ऐप · sadasneha.in</div></body>`;
}

(async () => {
  const sc = await get(`${N8N}/webhook/reel-script?date=${date}`);
  if (!sc || !sc.ok || !Array.isArray(sc.segs) || sc.segs.length < 5) { console.log('no reel to draw for', date); process.exit(3); }
  const segs = sc.segs, count = segs.filter((s) => /^n\d$/.test(s.k)).length;
  console.log('reel', date, '–', count, 'items');

  // 1. Sneha's voice, line by line
  for (const s of segs) {
    const wav = await get(`${N8N}/webhook/reel-voice?date=${date}&k=${s.k}`, true);
    if (wav.slice(0, 4).toString() !== 'RIFF') throw new Error('voice for ' + s.k + ' is not a sound file');
    fs.writeFileSync(W(s.k + '.wav'), wav);
    s.dur = dur(W(s.k + '.wav'));
    if (!(s.dur > 1 && s.dur < 20)) throw new Error(`voice for ${s.k} is ${s.dur}s`);
  }
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono', '-t', String(PAD), W('gap.wav')]);
  fs.writeFileSync(W('aud.txt'), segs.map((s) => `file '${s.k}.wav'\nfile 'gap.wav'\n`).join(''));
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', W('aud.txt'), '-c:a', 'pcm_s16le', W('voice.wav')]);
  const total = dur(W('voice.wav'));
  if (total > 59.5) console.warn('warning: reel is', total.toFixed(1), 's (over 60 s it is not a Short)');

  // 2. one card per line, and the round mask for Sneha's face
  fs.writeFileSync(W('sneha.mp4'), await get(`${SITE}/face/video/sneha-talk1.mp4`, true));
  const logo = 'data:image/png;base64,' + (await get(`${SITE}/icon-192.png`, true)).toString('base64');
  let chromium;
  try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('playwright-core')); }
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  for (const [i, s] of segs.entries()) {
    await p.setContent(cardHtml(s, sc.dateHi, count, logo), { waitUntil: 'networkidle' });
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(200);
    await p.screenshot({ path: W(`card${i}.png`) });
  }
  await p.setViewportSize({ width: 612, height: 612 });
  await p.setContent('<body style="margin:0;background:#000"><div style="width:612px;height:612px;border-radius:50%;background:#fff"></div></body>');
  await p.screenshot({ path: W('mask.png') });
  await b.close();
  fs.writeFileSync(W('cards.txt'), segs.map((s, i) => `file 'card${i}.png'\nduration ${(s.dur + PAD).toFixed(3)}\n`).join('') + `file 'card${segs.length - 1}.png'\n`);

  // 3. put it together: cards + Sneha in the circle + voice
  const fc = '[0:v]fps=30,scale=1080:1920,format=yuv420p[bg];[1:v]fps=30,scale=612:612,format=rgba[sv];[2:v]format=gray,scale=612:612[m];'
    + '[sv][m]alphamerge[sc];[bg][sc]overlay=234:264:shortest=0[v]';
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', W('cards.txt'), '-stream_loop', '-1', '-i', W('sneha.mp4'), '-loop', '1', '-i', W('mask.png'),
    '-i', W('voice.wav'), '-filter_complex', fc, '-map', '[v]', '-map', '3:a', '-t', total.toFixed(2), '-c:v', 'libx264', '-preset', 'medium', '-crf', '20',
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-movflags', '+faststart',
    '-metadata', 'title=आज की ताज़ा ख़बरें – ' + sc.dateHi, '-metadata', 'comment=SadaSneha. Presenter Sneha is a digital (computer-made) voice and face.', W('reel.mp4')]);
  const first = segs[0].dur + PAD + 1.5;   // the first news card, Sneha speaking
  run('ffmpeg', ['-v', 'error', '-y', '-ss', first.toFixed(2), '-i', W('reel.mp4'), '-frames:v', '1', '-q:v', '3', W('poster.jpg')]);
  const info = run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size:stream=width,height', '-of', 'json', W('reel.mp4')]);
  const j = JSON.parse(info), v = j.streams.find((x) => x.width);
  if (v.width !== 1080 || v.height !== 1920 || !(+j.format.duration > 20)) throw new Error('video came out wrong: ' + info);
  console.log(`done: ${(+j.format.duration).toFixed(1)} s, ${(j.format.size / 1e6).toFixed(1)} MB`);
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
