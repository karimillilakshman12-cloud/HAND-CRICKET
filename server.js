
// Hand Cricket: run "node server.js", then open http://localhost:3000
const http = require('http'), crypto = require('crypto');
const rooms = {};
 
function next(r, phase) { r.phase = phase; r.picks = [null, null]; r.turn++; r.end = Date.now() + 10500; }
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
  } else if (r.phase === 'over' && (a || b)) next(r, 'call');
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
 
const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Hand Cricket</title>
<style>
body{font:18px system-ui;background:#dff4ff;color:#14235c;text-align:center;max-width:420px;margin:auto;padding:16px}
#app{background:#fff;border-radius:24px;padding:18px;border-bottom:10px solid #127a48}
button,input,select{font:bold 18px system-ui;padding:12px;margin:5px;border-radius:12px;border:2px solid #127a48}
button{background:#ffc531;border:0}
.n{width:60px;height:60px;border-radius:50%;background:#d1274b;color:#fff}
.big{font-size:44px;font-weight:bold}
</style>
<h1>🏏 Hand Cricket</h1><div id="app"></div>
<script>
let s = JSON.parse(sessionStorage.hc || 'null'), shown = '', turn = 0;
const app = document.getElementById('app'), $ = i => document.getElementById(i);
const esc = t => String(t).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
const call = body => fetch('/api', { method: 'POST', body: JSON.stringify(body) }).then(r => r.json());
const btn = (v, t, c) => '<button class="' + (c || '') + '" data-v="' + v + '">' + t + '</button>';
function home(err) {
  s = null; shown = ''; sessionStorage.removeItem('hc');
  app.innerHTML = '<input id="nm" placeholder="Your name" maxlength="14"><br>Numbers 1 to <select id="mx">' +
    [2,3,4,5,6,7,8,9,10].map(n => '<option' + (n === 6 ? ' selected' : '') + '>' + n + '</option>').join('') +
    '</select><br><button id="cr">Create room</button><hr><input id="cd" placeholder="Room code" maxlength="6"><button id="jn">Join</button><p>' + (err || '') + '</p>';
  const go = async q => { const a = await call({ ...q, name: $('nm').value }); if (a.error) return home(a.error); s = a; sessionStorage.hc = JSON.stringify(a); };
  $('cr').onclick = () => go({ do: 'create', max: $('mx').value });
  $('jn').onclick = () => go({ do: 'join', code: $('cd').value.trim().toUpperCase() });
}
function draw(r) {
  turn = r.turn;
  const N = r.names.map(esc), p = r.phase, me = r.me;
  const nums = Array.from({ length: r.max }, (_, i) => btn(i + 1, i + 1, 'n')).join('');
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
  app.innerHTML = h;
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
        if ($('t')) $('t').textContent = r.left;
      }
    }
  } catch (e) {}
  setTimeout(poll, 500);
}
if (!s) home(); poll();
</script>`;
 
const server = http.createServer((req, res) => {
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
 
