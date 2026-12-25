// Hand Cricket: run "node server.js", then open http://localhost:3000
const http = require('http'), crypto = require('crypto'), fs = require('fs'), path = require('path');
const rooms = {};

function next(r, phase) { r.phase = phase; r.picks = [null, null]; r.turn++; r.end = Date.now() + 5500; }
function ready(r, then) { r.then = then; next(r, 'ready'); }
// Hand Cricket: run "node server.js", then open http://localhost:3000
const http = require('http'), crypto = require('crypto'), fs = require('fs'), path = require('path');
const rooms = {};

function next(r, phase) { r.phase = phase; r.picks = [null, null]; r.turn++; r.end = Date.now() + 5500; }
function ready(r, then) { r.then = then; next(r, 'ready'); }

function resolve(r) {
  const [a, b] = r.picks, N = r.names, late = Date.now() > r.end, both = a !== null && b !== null;
  if (r.phase === 'call' && a) { r.call = a; r.msg = `${N[0]} called ${a}.`; ready(r, 'toss'); }
  else if (r.phase === 'ready' && both) next(r, r.then);
  else if (r.phase === 'toss' && (both || late)) {
    const [x, y] = r.picks.map(n => n ?? 1 + Math.floor(Math.random() * r.max));
    r.winner = ((x + y) % 2 ? 'odd' : 'even') === r.call ? 0 : 1;
    r.msg = `${x} + ${y} = ${x + y}. ${N[r.winner]} wins the toss!`; next(r, 'choose');
  } else if (r.phase === 'choose' && r.picks[r.winner]) {
    r.bat = r.picks[r.winner] === 'bat' ? r.winner : 1 - r.winner;
    Object.assign(r, { inn: 1, runs: 0, balls: 0, first: 0, msg: `${N[r.bat]} will hit first.` }); ready(r, 'play');
  } else if (r.phase === 'play' && (both || late)) {
    const s = r.picks[r.bat], g = r.picks[1 - r.bat], out = s !== null && s === g;
    r.balls++;
    if (s !== null && !out) r.runs += s;
    r.msg = out ? `OUT! Both chose ${s}.` : s === null ? `${N[r.bat]} was too slow. No run.` : `${N[r.bat]} hit ${s}, guess was ${g ?? 'missing'}. +${s} runs!`;
    const won = r.inn === 2 && r.runs > r.first;
    if (r.inn === 1 && out) {
      Object.assign(r, { first: r.runs, runs: 0, balls: 0, inn: 2, bat: 1 - r.bat });
      r.msg += ` Innings over. Now score ${r.first + 1} to win!`; ready(r, 'play');
    } else if (won || out) {
      r.msg += won ? ` ${N[r.bat]} wins!` : r.runs === r.first ? ' It is a tie!' : ` ${N[1 - r.bat]} wins!`;
      next(r, 'over');
    } else ready(r, 'play');
  } else if (r.phase === 'over' && (a || b)) { Object.assign(r, { inn: 0, runs: 0, balls: 0, first: 0, msg: '' }); next(r, 'call'); }
}

function api(q) {
  const name = String(q.name || 'Player').slice(0, 14);
  if (q.do === 'create') {
    const code = crypto.randomBytes(3).toString('hex').toUpperCase(), id = crypto.randomUUID();
    const max = Math.min(10, Math.max(2, parseInt(q.max) || 6));
    rooms[code] = { ids: [id], names: [name], max, phase: 'lobby', turn: 0, picks: [null, null] };
    return { code, id };
  }
  const r = Object.hasOwn(rooms, q.code) ? rooms[q.code] : null;
  if (!r) return { error: 'Room not found' };
  if (q.do === 'join') {
    if (r.ids.length > 1) return { error: 'Room is full' };
    const id = crypto.randomUUID(); r.ids.push(id); r.names.push(name); next(r, 'call');
    return { code: q.code, id };
  }
  const me = r.ids.indexOf(q.id);
  if (me < 0) return { error: 'Not your room' };
  resolve(r);
  if (q.do === 'pick' && q.turn === r.turn && r.picks[me] === null) {
    const v = q.value, num = Number.isInteger(v) && v >= 1 && v <= r.max;
    const ok = { call: me === 0 && (v === 'odd' || v === 'even'), toss: num, play: num,
      ready: v === 'ready', choose: me === r.winner && (v === 'bat' || v === 'bowl'), over: v === 'again' }[r.phase];
    if (ok) { r.picks[me] = v; resolve(r); }
  }
  const { ids, picks, end, ...view } = r;
  return { ...view, me, other: r.picks[1 - me] !== null, locked: r.picks[me] !== null, left: Math.max(0, Math.floor((r.end - Date.now()) / 1000)) };
}

const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="mobile-web-app-capable" content="yes"><meta name="theme-color" content="#2b0a5c">
<title>Hand Cricket</title>
<link href="https://fonts.googleapis.com/css2?family=Russo+One&family=Chakra+Petch:wght@600;700&display=swap" rel="stylesheet"><style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0 auto;max-width:520px;min-height:100vh;min-height:100dvh;padding:12px;display:flex;flex-direction:column;touch-action:manipulation;text-align:center;color:#eef6ff;font:600 18px 'Chakra Petch',system-ui,sans-serif;background:#050a1c}
canvas{position:fixed;inset:0;width:100%;height:100%;z-index:-1}
h1{margin:6px 0 12px;font:400 min(6vw,30px) 'Russo One',sans-serif;text-transform:uppercase;letter-spacing:.06em;color:#fff;animation:drop .7s both}
h2{font:400 22px/1.3 'Russo One',sans-serif;margin:12px 0}
#app{flex:1;display:flex;flex-direction:column;justify-content:center;padding:18px;border-radius:28px;background:#0b1533c4;border:1px solid #5ee7ff55;box-shadow:inset 0 0 40px #2a7fff22,0 0 30px #00d5ff33}
.box{width:100%}
button,input,select{font:700 18px 'Chakra Petch',system-ui,sans-serif;border-radius:14px;padding:14px;margin:6px;border:1px solid #5ee7ff66}
input,select{background:#081026;color:#fff}
input:focus,select:focus{outline:2px solid #5ee7ff}
button{cursor:pointer;background:#ffd23f;color:#1a1200;border:0;text-transform:uppercase;letter-spacing:.05em;transition:transform .12s,filter .12s}
button:hover{filter:brightness(1.15);transform:translateY(-2px)}
button:active{transform:scale(.92)}
.box>input,.box>button{width:100%;margin:7px 0;min-height:58px}
.pad{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:14px}
.n{--c:#22d3ee;margin:0;min-height:11vh;font:400 36px 'Russo One',sans-serif;color:#fff;background:#0d1d45;border:2px solid var(--c);box-shadow:0 0 14px -2px var(--c),inset 0 0 18px -6px var(--c)}
.n:nth-of-type(3n+2){--c:#ff4fa3}.n:nth-of-type(3n){--c:#8cff5a}
.n:active{background:var(--c);color:#050a1c}
.face{width:110px;height:110px;margin:0 auto 6px;border-radius:50%;display:grid;place-items:center;font-size:58px;border:3px solid #ffd23f;background:#081026;box-shadow:0 0 28px #ffd23f88;animation:float 2s ease-in-out infinite!important}
.big{font:400 56px 'Russo One',sans-serif;color:#ffd23f;letter-spacing:.08em}
[data-v=ready]{background:#3df58b;animation:glow 1.1s infinite!important}
#t{width:84px;height:84px;margin:8px auto;line-height:76px;border-radius:50%;border:4px solid #ff4060;font-size:40px;color:#fff;box-shadow:0 0 24px #ff4060}
#t.tick{animation:pop .4s}
.fresh>.box>*{animation:rise .45s cubic-bezier(.2,.9,.3,1.2) both}
.fresh h2,.alert{animation:pop .5s cubic-bezier(.3,1.7,.5,1) both}
.out{animation:shake .6s}
.fx{position:fixed;top:-40px;font-size:30px;pointer-events:none;animation:fall 2.5s ease-in forwards}
@keyframes drop{from{opacity:0;transform:translateY(-40px)}}
@keyframes rise{from{opacity:0;transform:translateY(30px)}}
@keyframes pop{from{opacity:0;transform:scale(.4)}}
@keyframes float{50%{transform:translateY(-10px)}}
@keyframes glow{50%{box-shadow:0 0 30px #3df58b;transform:scale(1.04)}}
@keyframes shake{20%,60%{transform:translateX(-16px);box-shadow:0 0 60px #ff1f4b;background:#5a0b22}40%,80%{transform:translateX(16px)}}
@keyframes fall{to{transform:translateY(110vh) rotate(360deg)}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}.fx{display:none}}
#snd{position:fixed;right:10px;bottom:calc(10px + env(safe-area-inset-bottom,0px));z-index:5;width:52px;height:52px;padding:0;margin:0;border-radius:50%;font-size:22px}
</style>
<h1>🏏 Hand Cricket</h1><canvas id="sky" aria-hidden="true"></canvas>
<script>
(() => {
  const cv = document.getElementById('sky'), x = cv.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // keep room under the card for the players, and move the music button to the top
  const css = document.createElement('style');
  css.textContent = 'body{padding-bottom:max(130px,19vh)}#snd{top:8px;bottom:auto;width:44px;height:44px}';
  document.head.append(css);
  let w, h;
  const size = () => { w = cv.width = innerWidth; h = cv.height = innerHeight; };
  const poly = (color, p) => { x.fillStyle = color; x.beginPath(); p.forEach((q, i) => i ? x.lineTo(...q) : x.moveTo(...q)); x.fill(); };
  const dot = (a, b, r, color) => { x.fillStyle = color; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); };
  const line = (color, width, p) => {
    x.strokeStyle = color; x.lineWidth = width; x.lineCap = x.lineJoin = 'round';
    x.beginPath(); p.forEach((q, i) => i ? x.lineTo(...q) : x.moveTo(...q)); x.stroke();
  };
  const part = v => Math.max(0, Math.min(1, v));

  function frame(t) {
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#030619'); g.addColorStop(.7, '#132a63'); g.addColorStop(1, '#0a5c3a');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) dot(i * 97 % w, i * 53 % (h * .7), 1, 'rgba(200,225,255,' + (.25 + .25 * Math.sin(t / 600 + i)) + ')');
    [0, 1].forEach(k => {
      const px = k ? w - 24 : 24, aim = w / 2 + Math.sin(t / 1800 + k * 3) * w * .4;
      poly('rgba(150,210,255,.09)', [[px, 30], [aim - 90, h], [aim + 90, h]]);
      for (let i = 0; i < 6; i++) dot(px - 12 + i % 3 * 12, 24 + (i > 2) * 12, 5, '#fff');
    });

    // pitch seen from the side: bowler on the left, batsman on the right
    const s = Math.min(h / 600, w / 300), gy = h - 20;
    x.fillStyle = '#0c7a46'; x.fillRect(0, gy - 14 * s, w, h);
    x.fillStyle = '#d8b66a'; x.fillRect(w * .06, gy - 5 * s, w * .88, 12 * s);
    const stumps = px => {
      [-5, 0, 5].forEach(d => line('#ffe9b0', 2 * s, [[px + d * s, gy], [px + d * s, gy - 28 * s]]));
      line('#ff4060', 2 * s, [[px - 6 * s, gy - 30 * s], [px + 6 * s, gy - 30 * s]]);
    };
    const p = still ? .6 : t % 2600 / 2600;
    const run = part(p / .4), bx = w * .2 - 34 * s * (1 - run), cx = w * .76;
    stumps(w * .2 + 17 * s); stumps(cx + 19 * s);

    // player drawn with feet on the ground, in small units scaled by s
    const player = (px, shirt, stride, body) => {
      x.save(); x.translate(px, gy); x.scale(s, s);
      line('#eef6ff', 6, [[-7 - stride, 0], [0, -26], [7 + stride, 0]]);
      line(shirt, 10, [[0, -27], [0, -47]]);
      dot(0, -59, 8, '#f2c197'); dot(0, -63, 6, shirt);
      body();
      x.restore();
    };

    // bowler: runs in, swings the arm over, follows through
    const arm = 2.2 + part((p - .3) / .3) * 4.8;
    player(bx, '#ff4fa3', run < 1 ? Math.sin(p * 60) * 7 : 3, () => {
      line('#f2c197', 4, [[0, -45], [13, -36]]);
      line('#f2c197', 4, [[0, -48], [Math.cos(arm) * 22, -48 + Math.sin(arm) * 22]]);
    });

    // batsman: lifts the bat, then swings through the ball
    const lift = part((p - .55) / .13), swing = part((p - .68) / .14);
    const bat = swing ? -.3 + swing * 4.2 : 1.75 - lift * 2.05;
    player(cx, '#22d3ee', 3, () => {
      const tip = n => [-6 + Math.cos(bat) * n, -34 + Math.sin(bat) * n];
      line('#f2c197', 4, [[0, -45], [-6, -34]]);
      line('#7a4a1f', 3, [[-6, -34], tip(10)]);
      line('#e8b45a', 7, [tip(10), tip(29)]);
    });

    // ball: in hand, then released, bounces, gets hit
    const rx = bx + 8 * s, ry = gy - 69 * s, hx = cx - 14 * s, hy = gy - 9 * s;
    let ax, ay;
    if (p < .48) { ax = bx + Math.cos(arm) * 22 * s; ay = gy + (-48 + Math.sin(arm) * 22) * s; }
    else if (p < .75) {
      const q = (p - .48) / .27;
      ax = rx + (hx - rx) * q;
      ay = q < .7 ? ry + (gy - 4 * s - ry) * (q / .7) ** 2 : gy - 4 * s + (hy - gy + 4 * s) * (q - .7) / .3;
    } else {
      const q = (p - .75) / .25;
      ax = hx - q * w * .75; ay = hy - Math.sin(q * 1.6) * h * .55;
      for (let i = 1; i < 6; i++) dot(ax + i * 9 * s, ay + i * 7 * s, (4 - i * .6) * s, 'rgba(255,70,90,' + (.6 - i * .1) + ')');
    }
    dot(ax, ay, 4.5 * s, '#ff4060');
    if (!still) requestAnimationFrame(frame);
  }
  addEventListener('resize', () => { size(); if (still) frame(0); });
  size(); frame(0);
})();
</script>
<div id="app"></div>
<button id="snd" aria-label="Music on or off">🔇</button>
<script>
(() => {
  // calm original tune made in code (no audio files, no drums)
  const b = document.getElementById('snd');
  let ac, out, step = 0, at = 0, on = false, off = false;
  const hz = n => 220 * Math.pow(2, n / 12);
  const lead = [19,null,22,null,24,null,22,null, 17,null,19,null,22,null,null,null, 15,null,19,null,24,null,22,null, 20,null,19,null,15,null,null,null];
  const chords = [[-9,-5,-2],[-14,-10,-7],[-12,-9,-5],[-16,-12,-9]];
  function tone(f, t, len, type, vol, attack) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(.001, t); g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(.001, t + len);
    o.connect(g).connect(out); o.start(t); o.stop(t + len);
  }
  function tick() {
    if (!on) return;
    const gap = 60 / 72 / 2;
    if (at < ac.currentTime) at = ac.currentTime + .05;
    while (at < ac.currentTime + .2) {
      const i = step % 32, chord = chords[i >> 3];
      if (i % 8 === 0) chord.forEach(n => tone(hz(n), at, gap * 9, 'sine', .14, .6));
      if (i % 2 === 0) tone(hz(chord[(i / 2) % 3] + 12), at, gap * 3, 'sine', .07, .05);
      if (lead[i] !== null) tone(hz(lead[i]), at, gap * 4, 'triangle', .11, .08);
      at += gap; step++;
    }
  }
  function start() {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      out = ac.createGain(); out.gain.value = .35; out.connect(ac.destination);
      setInterval(tick, 60);
    }
    ac.resume(); on = true; b.textContent = '🔊';
  }
  const clips = { start: new Audio('/start.mp3'), win: new Audio('/win.mp3') };
  const quiet = q => { if (out) out.gain.value = q ? 0 : .35; };
  window.stopClips = () => { Object.values(clips).forEach(a => { a.pause(); a.currentTime = 0; }); quiet(false); };
  window.playClip = name => {
    stopClips();
    if (off) return;
    clips[name].play().then(() => quiet(true)).catch(() => {});
  };
  Object.values(clips).forEach(a => a.onended = () => quiet(false));
  b.onclick = e => {
    stopClips();
    e.stopPropagation();
    if (on) { on = false; off = true; ac.suspend(); b.textContent = '🔇'; } else { off = false; start(); }
  };
  document.addEventListener('click', e => { if (!on && !off && e.target !== b) { start(); playClip('start'); } });
  document.addEventListener('visibilitychange', () => { if (ac && on) document.hidden ? ac.suspend() : ac.resume(); });
})();
</script>

<script>
let s = JSON.parse(sessionStorage.hc || 'null'), shown = '', turn = 0;
const app = document.getElementById('app'), $ = i => document.getElementById(i);
const esc = t => String(t).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
const call = body => fetch('/api', { method: 'POST', body: JSON.stringify(body) }).then(r => r.json());
const btn = (v, t, c) => '<button class="' + (c || '') + '" data-v="' + v + '">' + t + '</button>';
function home(err) {
  s = null; shown = ''; sessionStorage.removeItem('hc');
  app.innerHTML = '<div class="box"><input id="nm" placeholder="Your name" maxlength="14"><br>Numbers 1 to <select id="mx">' +
    [2,3,4,5,6,7,8,9,10].map(n => '<option' + (n === 6 ? ' selected' : '') + '>' + n + '</option>').join('') +
    '</select><br><button id="cr">Create room</button><hr><input id="cd" placeholder="Room code" maxlength="6"><button id="jn">Join</button><p class="alert">' + (err || '') + '</p></div>';
  const go = async q => { const a = await call({ ...q, name: $('nm').value }); if (a.error) return home(a.error); s = a; sessionStorage.hc = JSON.stringify(a); };
  $('cr').onclick = () => go({ do: 'create', max: $('mx').value });
  $('jn').onclick = () => go({ do: 'join', code: $('cd').value.trim().toUpperCase() });
}
function rain(icons) {
  for (let i = 0; i < 30; i++) {
    const e = document.createElement('span');
    e.className = 'fx'; e.textContent = icons[i % icons.length];
    e.style.left = Math.random() * 95 + 'vw'; e.style.animationDelay = Math.random() + 's';
    document.body.append(e); setTimeout(() => e.remove(), 4000);
  }
}
function face(r) {
  const m = r.msg || '', p = r.phase;
  if (p === 'lobby') return '📨';
  if (r.locked) return '🍿';
  if (p === 'call') return '🪙';
  if (p === 'toss') return '🎲';
  if (p === 'choose') return '🤔';
  if (p === 'play') return r.me === r.bat ? '🏏' : '🕵️';
  if (p === 'over') return m.includes('tie') ? '🤝' : m.includes(r.names[r.me] + ' wins') ? '🕺' : '😭';
  if (m.includes('OUT!')) return '😵';
  if (m.includes('too slow')) return '🐢';
  if (m.includes('wins the toss')) return '🥳';
  if (m.includes('hit ' + r.max + ',')) return '🚀';
  return m.includes(' hit ') ? '😎' : '💪';
}
function draw(r) {
  const fresh = r.turn !== turn;
  turn = r.turn;
  app.className = fresh ? 'fresh' : '';
  if (fresh) {
    void app.offsetWidth;
    if (r.msg && r.msg.includes('OUT!')) { app.classList.add('out'); rain(['🦆', '😵', '☝️']); }
    else if (r.msg && r.msg.includes('hit ' + r.max + ',')) rain(['🚀', '🔥', '💥']);
    if (r.phase === 'over') rain(['🎉', '🏆', '🏏', '✨']);
  }
  if (fresh && r.phase === 'play') stopClips();
  if (fresh && r.phase === 'over' && r.msg.includes(r.names[r.me] + ' wins')) playClip('win');
  const N = r.names.map(esc), p = r.phase, me = r.me;
  const nums = '<div class="pad">' + Array.from({ length: r.max }, (_, i) => btn(i + 1, i + 1, 'n')).join('') + '</div>';
  let h = '';
  if (p === 'lobby') h = 'Send this code to your friend<div class="big">' + s.code + '</div>';
  if (p === 'call') h = me ? N[0] + ' is calling odd or even…' : 'Call the toss<br>' + btn('odd', 'Odd') + btn('even', 'Even');
  const score = r.inn ? '<b>' + N[r.bat] + ': ' + r.runs + ' runs</b> (' + r.balls + ' balls)' + (r.inn === 2 ? '<br>Need ' + Math.max(0, r.first + 1 - r.runs) + ' more' : '') : '';
  const role = me === r.bat ? '🏏 HIT THE BALL!<br><small>Tap your runs. Do not let them guess it.</small>' : '🎯 GUESS THE NUMBER!<br><small>Match their number to get them out.</small>';
  if (p === 'toss') h = '<h2>Toss: tap any number</h2>' + nums;
  if (p === 'ready') h = '<h2>' + esc(r.msg) + '</h2>' + score + '<p>Next: ' + (r.then === 'toss' ? 'toss' : me === r.bat ? 'you HIT 🏏' : 'you GUESS 🎯') + ' (5 seconds)</p>' +
    (r.locked ? 'Waiting for your friend…' : (r.other ? '<p>Your friend is ready!</p>' : '') + btn('ready', "I'm ready"));
  if (p === 'choose') h = esc(r.msg) + '<br>' + (me === r.winner ? btn('bat', 'Bat') + btn('bowl', 'Bowl') : 'They are choosing…');
  if (p === 'play') h = score + '<h2>' + role + '</h2>' + nums;
  if (p === 'over') h = '<h2>' + esc(r.msg) + '</h2>' + btn('again', 'Rematch');
  if (r.locked && p !== 'ready') h = 'Locked in 🤫 Waiting for your friend…';
  if (p === 'toss' || p === 'play') h = '<div class="big" id="t"></div>' + h;
  app.innerHTML = '<div class="box"><div class="face">' + face(r) + '</div>' + h + '</div>';
  app.querySelectorAll('[data-v]').forEach(b => b.onclick = () => {
    const v = b.dataset.v;
    call({ ...s, do: 'pick', turn, value: isNaN(v) ? v : Number(v) });
  });
}
async function poll() {
  try {
    if (s) {
      const r = await call({ ...s, do: 'state' });
      if (r.error) home(r.error);
      else {
        const key = r.turn + r.phase + r.locked + r.other;
        if (key !== shown) { shown = key; draw(r); }
        const t = $('t');
        if (t && t.textContent !== String(r.left)) {
          t.textContent = r.left;
          t.classList.remove('tick'); void t.offsetWidth; t.classList.add('tick');
        }
      }
    }
  } catch (e) {}
  setTimeout(poll, 500);
}
if (!s) home(); poll();
</script>`;

const server = http.createServer((req, res) => {
  if (req.url === '/start.mp3' || req.url === '/win.mp3') {
    return fs.readFile(path.join(__dirname, req.url), (err, data) => {
      res.writeHead(err ? 404 : 200, { 'content-type': 'audio/mpeg' });
      res.end(data);
    });
  }
  if (req.method !== 'POST') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(page); }
  let body = '';
  req.on('data', d => { body += d; if (body.length > 2000) req.destroy(); });
  req.on('end', () => {
    let out;
    try { out = api(JSON.parse(body)); } catch (e) { out = { error: 'Bad request' }; }
    res.end(JSON.stringify(out));
  });
});
server.listen(process.env.PORT || 3000, () => console.log('Open http://localhost:' + server.address().port));
function resolve(r) {
  const [a, b] = r.picks, N = r.names, late = Date.now() > r.end, both = a !== null && b !== null;
  if (r.phase === 'call' && a) { r.call = a; r.msg = `${N[0]} called ${a}.`; ready(r, 'toss'); }
  else if (r.phase === 'ready' && both) next(r, r.then);
  else if (r.phase === 'toss' && (both || late)) {
    const [x, y] = r.picks.map(n => n ?? 1 + Math.floor(Math.random() * r.max));
    r.winner = ((x + y) % 2 ? 'odd' : 'even') === r.call ? 0 : 1;
    r.msg = `${x} + ${y} = ${x + y}. ${N[r.winner]} wins the toss!`; next(r, 'choose');
  } else if (r.phase === 'choose' && r.picks[r.winner]) {
    r.bat = r.picks[r.winner] === 'bat' ? r.winner : 1 - r.winner;
    Object.assign(r, { inn: 1, runs: 0, balls: 0, first: 0, msg: `${N[r.bat]} will hit first.` }); ready(r, 'play');
  } else if (r.phase === 'play' && (both || late)) {
    const s = r.picks[r.bat], g = r.picks[1 - r.bat], out = s !== null && s === g;
    r.balls++;
    if (s !== null && !out) r.runs += s;
    r.msg = out ? `OUT! Both chose ${s}.` : s === null ? `${N[r.bat]} was too slow. No run.` : `${N[r.bat]} hit ${s}, guess was ${g ?? 'missing'}. +${s} runs!`;
    const won = r.inn === 2 && r.runs > r.first;
    if (r.inn === 1 && out) {
      Object.assign(r, { first: r.runs, runs: 0, balls: 0, inn: 2, bat: 1 - r.bat });
      r.msg += ` Innings over. Now score ${r.first + 1} to win!`; ready(r, 'play');
    } else if (won || out) {
      r.msg += won ? ` ${N[r.bat]} wins!` : r.runs === r.first ? ' It is a tie!' : ` ${N[1 - r.bat]} wins!`;
      next(r, 'over');
    } else ready(r, 'play');
  } else if (r.phase === 'over' && (a || b)) { Object.assign(r, { inn: 0, runs: 0, balls: 0, first: 0, msg: '' }); next(r, 'call'); }
}

function api(q) {
  const name = String(q.name || 'Player').slice(0, 14);
  if (q.do === 'create') {
    const code = crypto.randomBytes(3).toString('hex').toUpperCase(), id = crypto.randomUUID();
    const max = Math.min(10, Math.max(2, parseInt(q.max) || 6));
    rooms[code] = { ids: [id], names: [name], max, phase: 'lobby', turn: 0, picks: [null, null] };
    return { code, id };
  }
  const r = Object.hasOwn(rooms, q.code) ? rooms[q.code] : null;
  if (!r) return { error: 'Room not found' };
  if (q.do === 'join') {
    if (r.ids.length > 1) return { error: 'Room is full' };
    const id = crypto.randomUUID(); r.ids.push(id); r.names.push(name); next(r, 'call');
    return { code: q.code, id };
  }
  const me = r.ids.indexOf(q.id);
  if (me < 0) return { error: 'Not your room' };
  resolve(r);
  if (q.do === 'pick' && q.turn === r.turn && r.picks[me] === null) {
    const v = q.value, num = Number.isInteger(v) && v >= 1 && v <= r.max;
    const ok = { call: me === 0 && (v === 'odd' || v === 'even'), toss: num, play: num,
      ready: v === 'ready', choose: me === r.winner && (v === 'bat' || v === 'bowl'), over: v === 'again' }[r.phase];
    if (ok) { r.picks[me] = v; resolve(r); }
  }
  const { ids, picks, end, ...view } = r;
  return { ...view, me, other: r.picks[1 - me] !== null, locked: r.picks[me] !== null, left: Math.max(0, Math.floor((r.end - Date.now()) / 1000)) };
}

const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="mobile-web-app-capable" content="yes"><meta name="theme-color" content="#2b0a5c">
<title>Hand Cricket</title>
<link href="https://fonts.googleapis.com/css2?family=Russo+One&family=Chakra+Petch:wght@600;700&display=swap" rel="stylesheet"><style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0 auto;max-width:520px;min-height:100vh;min-height:100dvh;padding:12px;display:flex;flex-direction:column;touch-action:manipulation;text-align:center;color:#eef6ff;font:600 18px 'Chakra Petch',system-ui,sans-serif;background:#050a1c}
canvas{position:fixed;inset:0;width:100%;height:100%;z-index:-1}
h1{margin:6px 0 12px;font:400 min(6vw,30px) 'Russo One',sans-serif;text-transform:uppercase;letter-spacing:.06em;color:#fff;animation:drop .7s both}
h2{font:400 22px/1.3 'Russo One',sans-serif;margin:12px 0}
#app{flex:1;display:flex;flex-direction:column;justify-content:center;padding:18px;border-radius:28px;background:#0b1533c4;border:1px solid #5ee7ff55;box-shadow:inset 0 0 40px #2a7fff22,0 0 30px #00d5ff33}
.box{width:100%}
button,input,select{font:700 18px 'Chakra Petch',system-ui,sans-serif;border-radius:14px;padding:14px;margin:6px;border:1px solid #5ee7ff66}
input,select{background:#081026;color:#fff}
input:focus,select:focus{outline:2px solid #5ee7ff}
button{cursor:pointer;background:#ffd23f;color:#1a1200;border:0;text-transform:uppercase;letter-spacing:.05em;transition:transform .12s,filter .12s}
button:hover{filter:brightness(1.15);transform:translateY(-2px)}
button:active{transform:scale(.92)}
.box>input,.box>button{width:100%;margin:7px 0;min-height:58px}
.pad{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:14px}
.n{--c:#22d3ee;margin:0;min-height:11vh;font:400 36px 'Russo One',sans-serif;color:#fff;background:#0d1d45;border:2px solid var(--c);box-shadow:0 0 14px -2px var(--c),inset 0 0 18px -6px var(--c)}
.n:nth-of-type(3n+2){--c:#ff4fa3}.n:nth-of-type(3n){--c:#8cff5a}
.n:active{background:var(--c);color:#050a1c}
.face{width:110px;height:110px;margin:0 auto 6px;border-radius:50%;display:grid;place-items:center;font-size:58px;border:3px solid #ffd23f;background:#081026;box-shadow:0 0 28px #ffd23f88;animation:float 2s ease-in-out infinite!important}
.big{font:400 56px 'Russo One',sans-serif;color:#ffd23f;letter-spacing:.08em}
[data-v=ready]{background:#3df58b;animation:glow 1.1s infinite!important}
#t{width:84px;height:84px;margin:8px auto;line-height:76px;border-radius:50%;border:4px solid #ff4060;font-size:40px;color:#fff;box-shadow:0 0 24px #ff4060}
#t.tick{animation:pop .4s}
.fresh>.box>*{animation:rise .45s cubic-bezier(.2,.9,.3,1.2) both}
.fresh h2,.alert{animation:pop .5s cubic-bezier(.3,1.7,.5,1) both}
.out{animation:shake .6s}
.fx{position:fixed;top:-40px;font-size:30px;pointer-events:none;animation:fall 2.5s ease-in forwards}
@keyframes drop{from{opacity:0;transform:translateY(-40px)}}
@keyframes rise{from{opacity:0;transform:translateY(30px)}}
@keyframes pop{from{opacity:0;transform:scale(.4)}}
@keyframes float{50%{transform:translateY(-10px)}}
@keyframes glow{50%{box-shadow:0 0 30px #3df58b;transform:scale(1.04)}}
@keyframes shake{20%,60%{transform:translateX(-16px);box-shadow:0 0 60px #ff1f4b;background:#5a0b22}40%,80%{transform:translateX(16px)}}
@keyframes fall{to{transform:translateY(110vh) rotate(360deg)}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}.fx{display:none}}
#snd{position:fixed;right:10px;bottom:calc(10px + env(safe-area-inset-bottom,0px));z-index:5;width:52px;height:52px;padding:0;margin:0;border-radius:50%;font-size:22px}
</style>
<h1>🏏 Hand Cricket</h1><canvas id="sky" aria-hidden="true"></canvas>
<script>
(() => {
  const cv = document.getElementById('sky'), x = cv.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // keep room under the card for the players, and move the music button to the top
  const css = document.createElement('style');
  css.textContent = 'body{padding-bottom:max(130px,19vh)}#snd{top:8px;bottom:auto;width:44px;height:44px}';
  document.head.append(css);
  let w, h;
  const size = () => { w = cv.width = innerWidth; h = cv.height = innerHeight; };
  const poly = (color, p) => { x.fillStyle = color; x.beginPath(); p.forEach((q, i) => i ? x.lineTo(...q) : x.moveTo(...q)); x.fill(); };
  const dot = (a, b, r, color) => { x.fillStyle = color; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); };
  const line = (color, width, p) => {
    x.strokeStyle = color; x.lineWidth = width; x.lineCap = x.lineJoin = 'round';
    x.beginPath(); p.forEach((q, i) => i ? x.lineTo(...q) : x.moveTo(...q)); x.stroke();
  };
  const part = v => Math.max(0, Math.min(1, v));

  function frame(t) {
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#030619'); g.addColorStop(.7, '#132a63'); g.addColorStop(1, '#0a5c3a');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) dot(i * 97 % w, i * 53 % (h * .7), 1, 'rgba(200,225,255,' + (.25 + .25 * Math.sin(t / 600 + i)) + ')');
    [0, 1].forEach(k => {
      const px = k ? w - 24 : 24, aim = w / 2 + Math.sin(t / 1800 + k * 3) * w * .4;
      poly('rgba(150,210,255,.09)', [[px, 30], [aim - 90, h], [aim + 90, h]]);
      for (let i = 0; i < 6; i++) dot(px - 12 + i % 3 * 12, 24 + (i > 2) * 12, 5, '#fff');
    });

    // pitch seen from the side: bowler on the left, batsman on the right
    const s = Math.min(h / 600, w / 300), gy = h - 20;
    x.fillStyle = '#0c7a46'; x.fillRect(0, gy - 14 * s, w, h);
    x.fillStyle = '#d8b66a'; x.fillRect(w * .06, gy - 5 * s, w * .88, 12 * s);
    const stumps = px => {
      [-5, 0, 5].forEach(d => line('#ffe9b0', 2 * s, [[px + d * s, gy], [px + d * s, gy - 28 * s]]));
      line('#ff4060', 2 * s, [[px - 6 * s, gy - 30 * s], [px + 6 * s, gy - 30 * s]]);
    };
    const p = still ? .6 : t % 2600 / 2600;
    const run = part(p / .4), bx = w * .2 - 34 * s * (1 - run), cx = w * .76;
    stumps(w * .2 + 17 * s); stumps(cx + 19 * s);

    // player drawn with feet on the ground, in small units scaled by s
    const player = (px, shirt, stride, body) => {
      x.save(); x.translate(px, gy); x.scale(s, s);
      line('#eef6ff', 6, [[-7 - stride, 0], [0, -26], [7 + stride, 0]]);
      line(shirt, 10, [[0, -27], [0, -47]]);
      dot(0, -59, 8, '#f2c197'); dot(0, -63, 6, shirt);
      body();
      x.restore();
    };

    // bowler: runs in, swings the arm over, follows through
    const arm = 2.2 + part((p - .3) / .3) * 4.8;
    player(bx, '#ff4fa3', run < 1 ? Math.sin(p * 60) * 7 : 3, () => {
      line('#f2c197', 4, [[0, -45], [13, -36]]);
      line('#f2c197', 4, [[0, -48], [Math.cos(arm) * 22, -48 + Math.sin(arm) * 22]]);
    });

    // batsman: lifts the bat, then swings through the ball
    const lift = part((p - .55) / .13), swing = part((p - .68) / .14);
    const bat = swing ? -.3 + swing * 4.2 : 1.75 - lift * 2.05;
    player(cx, '#22d3ee', 3, () => {
      const tip = n => [-6 + Math.cos(bat) * n, -34 + Math.sin(bat) * n];
      line('#f2c197', 4, [[0, -45], [-6, -34]]);
      line('#7a4a1f', 3, [[-6, -34], tip(10)]);
      line('#e8b45a', 7, [tip(10), tip(29)]);
    });

    // ball: in hand, then released, bounces, gets hit
    const rx = bx + 8 * s, ry = gy - 69 * s, hx = cx - 14 * s, hy = gy - 9 * s;
    let ax, ay;
    if (p < .48) { ax = bx + Math.cos(arm) * 22 * s; ay = gy + (-48 + Math.sin(arm) * 22) * s; }
    else if (p < .75) {
      const q = (p - .48) / .27;
      ax = rx + (hx - rx) * q;
      ay = q < .7 ? ry + (gy - 4 * s - ry) * (q / .7) ** 2 : gy - 4 * s + (hy - gy + 4 * s) * (q - .7) / .3;
    } else {
      const q = (p - .75) / .25;
      ax = hx - q * w * .75; ay = hy - Math.sin(q * 1.6) * h * .55;
      for (let i = 1; i < 6; i++) dot(ax + i * 9 * s, ay + i * 7 * s, (4 - i * .6) * s, 'rgba(255,70,90,' + (.6 - i * .1) + ')');
    }
    dot(ax, ay, 4.5 * s, '#ff4060');
    if (!still) requestAnimationFrame(frame);
  }
  addEventListener('resize', () => { size(); if (still) frame(0); });
  size(); frame(0);
})();
</script>
<div id="app"></div>
<button id="snd" aria-label="Music on or off">🔇</button>
<script>
(() => {
  // calm original tune made in code (no audio files, no drums)
  const b = document.getElementById('snd');
  let ac, out, step = 0, at = 0, on = false, off = false;
  const hz = n => 220 * Math.pow(2, n / 12);
  const lead = [19,null,22,null,24,null,22,null, 17,null,19,null,22,null,null,null, 15,null,19,null,24,null,22,null, 20,null,19,null,15,null,null,null];
  const chords = [[-9,-5,-2],[-14,-10,-7],[-12,-9,-5],[-16,-12,-9]];
  function tone(f, t, len, type, vol, attack) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(.001, t); g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(.001, t + len);
    o.connect(g).connect(out); o.start(t); o.stop(t + len);
  }
  function tick() {
    if (!on) return;
    const gap = 60 / 72 / 2;
    if (at < ac.currentTime) at = ac.currentTime + .05;
    while (at < ac.currentTime + .2) {
      const i = step % 32, chord = chords[i >> 3];
      if (i % 8 === 0) chord.forEach(n => tone(hz(n), at, gap * 9, 'sine', .14, .6));
      if (i % 2 === 0) tone(hz(chord[(i / 2) % 3] + 12), at, gap * 3, 'sine', .07, .05);
      if (lead[i] !== null) tone(hz(lead[i]), at, gap * 4, 'triangle', .11, .08);
      at += gap; step++;
    }
  }
  function start() {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      out = ac.createGain(); out.gain.value = .35; out.connect(ac.destination);
      setInterval(tick, 60);
    }
    ac.resume(); on = true; b.textContent = '🔊';
  }
  const clips = { start: new Audio('/start.mp3'), win: new Audio('/win.mp3') };
  const quiet = q => { if (out) out.gain.value = q ? 0 : .35; };
  window.stopClips = () => { Object.values(clips).forEach(a => { a.pause(); a.currentTime = 0; }); quiet(false); };
  window.playClip = name => {
    stopClips();
    if (off) return;
    clips[name].play().then(() => quiet(true)).catch(() => {});
  };
  Object.values(clips).forEach(a => a.onended = () => quiet(false));
  b.onclick = e => {
    stopClips();
    e.stopPropagation();
    if (on) { on = false; off = true; ac.suspend(); b.textContent = '🔇'; } else { off = false; start(); }
  };
  document.addEventListener('click', e => { if (!on && !off && e.target !== b) start(); });
  document.addEventListener('visibilitychange', () => { if (ac && on) document.hidden ? ac.suspend() : ac.resume(); });
})();
</script>

<script>
let s = JSON.parse(sessionStorage.hc || 'null'), shown = '', turn = 0;
const app = document.getElementById('app'), $ = i => document.getElementById(i);
const esc = t => String(t).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
const call = body => fetch('/api', { method: 'POST', body: JSON.stringify(body) }).then(r => r.json());
const btn = (v, t, c) => '<button class="' + (c || '') + '" data-v="' + v + '">' + t + '</button>';
function home(err) {
  s = null; shown = ''; sessionStorage.removeItem('hc');
  app.innerHTML = '<div class="box"><input id="nm" placeholder="Your name" maxlength="14"><br>Numbers 1 to <select id="mx">' +
    [2,3,4,5,6,7,8,9,10].map(n => '<option' + (n === 6 ? ' selected' : '') + '>' + n + '</option>').join('') +
    '</select><br><button id="cr">Create room</button><hr><input id="cd" placeholder="Room code" maxlength="6"><button id="jn">Join</button><p class="alert">' + (err || '') + '</p></div>';
  const go = async q => { const a = await call({ ...q, name: $('nm').value }); if (a.error) return home(a.error); s = a; sessionStorage.hc = JSON.stringify(a); };
  $('cr').onclick = () => go({ do: 'create', max: $('mx').value });
  $('jn').onclick = () => go({ do: 'join', code: $('cd').value.trim().toUpperCase() });
}
function rain(icons) {
  for (let i = 0; i < 30; i++) {
    const e = document.createElement('span');
    e.className = 'fx'; e.textContent = icons[i % icons.length];
    e.style.left = Math.random() * 95 + 'vw'; e.style.animationDelay = Math.random() + 's';
    document.body.append(e); setTimeout(() => e.remove(), 4000);
  }
}
function face(r) {
  const m = r.msg || '', p = r.phase;
  if (p === 'lobby') return '📨';
  if (r.locked) return '🍿';
  if (p === 'call') return '🪙';
  if (p === 'toss') return '🎲';
  if (p === 'choose') return '🤔';
  if (p === 'play') return r.me === r.bat ? '🏏' : '🕵️';
  if (p === 'over') return m.includes('tie') ? '🤝' : m.includes(r.names[r.me] + ' wins') ? '🕺' : '😭';
  if (m.includes('OUT!')) return '😵';
  if (m.includes('too slow')) return '🐢';
  if (m.includes('wins the toss')) return '🥳';
  if (m.includes('hit ' + r.max + ',')) return '🚀';
  return m.includes(' hit ') ? '😎' : '💪';
}
function draw(r) {
  const fresh = r.turn !== turn;
  turn = r.turn;
  app.className = fresh ? 'fresh' : '';
  if (fresh) {
    void app.offsetWidth;
    if (r.msg && r.msg.includes('OUT!')) { app.classList.add('out'); rain(['🦆', '😵', '☝️']); }
    else if (r.msg && r.msg.includes('hit ' + r.max + ',')) rain(['🚀', '🔥', '💥']);
    if (r.phase === 'over') rain(['🎉', '🏆', '🏏', '✨']);
  }
  if (fresh && r.phase === 'call') playClip('start');
  if (fresh && r.phase === 'play') stopClips();
  if (fresh && r.phase === 'over' && r.msg.includes(r.names[r.me] + ' wins')) playClip('win');
  const N = r.names.map(esc), p = r.phase, me = r.me;
  const nums = '<div class="pad">' + Array.from({ length: r.max }, (_, i) => btn(i + 1, i + 1, 'n')).join('') + '</div>';
  let h = '';
  if (p === 'lobby') h = 'Send this code to your friend<div class="big">' + s.code + '</div>';
  if (p === 'call') h = me ? N[0] + ' is calling odd or even…' : 'Call the toss<br>' + btn('odd', 'Odd') + btn('even', 'Even');
  const score = r.inn ? '<b>' + N[r.bat] + ': ' + r.runs + ' runs</b> (' + r.balls + ' balls)' + (r.inn === 2 ? '<br>Need ' + Math.max(0, r.first + 1 - r.runs) + ' more' : '') : '';
  const role = me === r.bat ? '🏏 HIT THE BALL!<br><small>Tap your runs. Do not let them guess it.</small>' : '🎯 GUESS THE NUMBER!<br><small>Match their number to get them out.</small>';
  if (p === 'toss') h = '<h2>Toss: tap any number</h2>' + nums;
  if (p === 'ready') h = '<h2>' + esc(r.msg) + '</h2>' + score + '<p>Next: ' + (r.then === 'toss' ? 'toss' : me === r.bat ? 'you HIT 🏏' : 'you GUESS 🎯') + ' (5 seconds)</p>' +
    (r.locked ? 'Waiting for your friend…' : (r.other ? '<p>Your friend is ready!</p>' : '') + btn('ready', "I'm ready"));
  if (p === 'choose') h = esc(r.msg) + '<br>' + (me === r.winner ? btn('bat', 'Bat') + btn('bowl', 'Bowl') : 'They are choosing…');
  if (p === 'play') h = score + '<h2>' + role + '</h2>' + nums;
  if (p === 'over') h = '<h2>' + esc(r.msg) + '</h2>' + btn('again', 'Rematch');
  if (r.locked && p !== 'ready') h = 'Locked in 🤫 Waiting for your friend…';
  if (p === 'toss' || p === 'play') h = '<div class="big" id="t"></div>' + h;
  app.innerHTML = '<div class="box"><div class="face">' + face(r) + '</div>' + h + '</div>';
  app.querySelectorAll('[data-v]').forEach(b => b.onclick = () => {
    const v = b.dataset.v;
    call({ ...s, do: 'pick', turn, value: isNaN(v) ? v : Number(v) });
  });
}
async function poll() {
  try {
    if (s) {
      const r = await call({ ...s, do: 'state' });
      if (r.error) home(r.error);
      else {
        const key = r.turn + r.phase + r.locked + r.other;
        if (key !== shown) { shown = key; draw(r); }
        const t = $('t');
        if (t && t.textContent !== String(r.left)) {
          t.textContent = r.left;
          t.classList.remove('tick'); void t.offsetWidth; t.classList.add('tick');
        }
      }
    }
  } catch (e) {}
  setTimeout(poll, 500);
}
if (!s) home(); poll();
</script>`;

const server = http.createServer((req, res) => {
  if (req.url === '/start.mp3' || req.url === '/win.mp3') {
    return fs.readFile(path.join(__dirname, req.url), (err, data) => {
      res.writeHead(err ? 404 : 200, { 'content-type': 'audio/mpeg' });
      res.end(data);
    });
  }
  if (req.method !== 'POST') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(page); }
  let body = '';
  req.on('data', d => { body += d; if (body.length > 2000) req.destroy(); });
  req.on('end', () => {
    let out;
    try { out = api(JSON.parse(body)); } catch (e) { out = { error: 'Bad request' }; }
    res.end(JSON.stringify(out));
  });
});
server.listen(process.env.PORT || 3000, () => console.log('Open http://localhost:' + server.address().port));
