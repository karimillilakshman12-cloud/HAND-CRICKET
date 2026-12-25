// Start with "node accounts.js". Adds login, stats, leaderboard and Find opponent to server.js.
const http = require('http'), crypto = require('crypto'), { EventEmitter } = require('events');
const { Pool } = require('pg');
if (!process.env.DATABASE_URL) throw new Error('Set the DATABASE_URL environment variable');
const db = new Pool({ connectionString: process.env.DATABASE_URL });
db.on('error', e => console.error(e.message));

let game; // the request handler inside server.js
const realCreate = http.createServer;
const rooms = {}, fails = {};
let waiting = null;
const sha = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const scrypt = (p, salt) => crypto.scryptSync(p, salt, 32).toString('hex');

function inner(body) { // ask server.js to do a game action
  return new Promise(done => {
    const req = Object.assign(new EventEmitter(), { method: 'POST', url: '/api', destroy() {} });
    game(req, { writeHead() {}, end: t => done(JSON.parse(t)) });
    req.emit('data', JSON.stringify(body)); req.emit('end');
  });
}

async function save(p, winner, reason, scores) { // winner: 0, 1 or null for a tie
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    await c.query('INSERT INTO matches(p1,p2,winner,reason,scores) VALUES($1,$2,$3,$4,$5)',
      [p[0].id, p[1].id, winner === null ? null : p[winner].id, reason, scores]);
    for (const i of [0, 1]) {
      const sql = winner === null ? 'UPDATE users SET ties=ties+1 WHERE id=$1'
        : i === winner ? 'UPDATE users SET wins=wins+1, streak=streak+1, best=CASE WHEN streak+1>best THEN streak+1 ELSE best END WHERE id=$1'
        : 'UPDATE users SET losses=losses+1, streak=0 WHERE id=$1';
      await c.query(sql, [p[i].id]);
    }
    await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK'); console.error('Save failed:', e.message); }
  finally { c.release(); }
}

async function seat(user, q) { // create or join a room as this user
  const a = await inner({ ...q, name: user.name });
  if (a.error) return a;
  if (q.do === 'create') rooms[a.code] = { p: [user], seen: [Date.now()], live: false, saved: 0 };
  else Object.assign(rooms[a.code], { p: [rooms[a.code].p[0], user], seen: [Date.now(), Date.now()] });
  return a;
}

async function play(user, q) {
  if (q.do === 'create') return seat(user, q);
  const room = Object.hasOwn(rooms, q.code) ? rooms[q.code] : null;
  if (!room) return { error: 'Room not found' };
  if (q.do === 'join') return room.p[0].id === user.id ? { error: 'You cannot play yourself' } : seat(user, q);
  const me = room.p.findIndex(u => u.id === user.id);
  if (me < 0) return { error: 'Not your room' };
  if (q.do === 'leave') { // Home button: leaving mid-match is a loss
    if (!room.gone) {
      room.gone = user.id;
      room.note = room.live ? 'Your friend left. You win!' : 'Your friend went home.';
      if (room.live) { room.live = false; await save(room.p, 1 - me, 'quit', ''); }
    }
    return {};
  }
  if (room.gone) return { error: room.gone === user.id ? 'You left that match. It counts as a loss.' : room.note || 'Your friend left. You win!' };
  room.seen[me] = Date.now();
  const r = await inner(q);
  if (r.error) return r;
  if (r.inn > 0) room.live = r.phase !== 'over';
  if (r.phase === 'over' && room.saved !== r.turn) {
    room.saved = r.turn;
    const w = r.names.findIndex(n => r.msg.endsWith(' ' + n + ' wins!'));
    await save(room.p, w < 0 ? null : w, 'finished', `${r.names[1 - r.bat]} ${r.first}, ${r.names[r.bat]} ${r.runs}`);
  }
  return r;
}

// quitting: one player silent for 60 seconds while the other is still there
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of Object.entries(rooms)) {
    if (room.seen.every(t => now - t > 3600000)) { delete rooms[code]; continue; }
    if (!room.live || room.gone) continue;
    const q = room.seen.findIndex(t => now - t > 60000);
    if (q >= 0 && now - room.seen[1 - q] < 10000) {
      room.gone = room.p[q].id; room.live = false;
      save(room.p, 1 - q, 'quit', '');
    }
  }
}, 2000).unref();

async function account(q) {
  const name = String(q.user || ''), key = name.toLowerCase(), pass = String(q.pass || '');
  if (!/^[A-Za-z0-9_]{3,14}$/.test(name)) return { error: 'Username: 3 to 14 letters, numbers or _' };
  if (pass.length < 6 || pass.length > 100) return { error: 'Password: at least 6 characters' };
  const f = fails[key];
  if (f && f.n >= 5 && Date.now() - f.at < 300000) return { error: 'Too many tries. Wait 5 minutes.' };
  let u = (await db.query('SELECT id,name,pass FROM users WHERE ukey=$1', [key])).rows[0];
  if (q.do === 'register') {
    if (u) return { error: 'That username is taken' };
    const salt = crypto.randomBytes(16).toString('hex');
    u = (await db.query('INSERT INTO users(name,ukey,pass) VALUES($1,$2,$3) RETURNING id,name', [name, key, salt + ':' + scrypt(pass, salt)])).rows[0];
  } else {
    const [salt, hash] = u ? u.pass.split(':') : [];
    if (!u || scrypt(pass, salt) !== hash) {
      fails[key] = { n: f && Date.now() - f.at < 300000 ? f.n + 1 : 1, at: Date.now() };
      return { error: 'Wrong username or password' };
    }
  }
  delete fails[key];
  const token = crypto.randomBytes(24).toString('hex');
  await db.query('INSERT INTO sessions(token,user_id) VALUES($1,$2)', [sha(token), u.id]);
  return { token, name: u.name };
}

async function route(url, q) {
  if (url === '/x' && (q.do === 'register' || q.do === 'login')) return account(q);
  const user = (await db.query('SELECT u.id,u.name FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=$1', [sha(q.token)])).rows[0];
  if (!user) return { error: 'Please log in', login: true };
  if (url === '/api') return play(user, q);
  if (q.do === 'board') {
    const top = (await db.query('SELECT name,wins,losses,ties,streak,best FROM users ORDER BY wins DESC, best DESC, name LIMIT 20')).rows;
    const mine = (await db.query('SELECT name,wins,losses,ties,streak,best FROM users WHERE id=$1', [user.id])).rows[0];
    return { top, mine };
  }
  if (q.do === 'find') {
    const w = waiting, room = w && rooms[w.code];
    if (room && !room.gone && w.user !== user.id && room.p.length === 1 && Date.now() - room.seen[0] < 5000) {
      waiting = null;
      return seat(user, { do: 'join', code: w.code });
    }
    const a = await seat(user, { do: 'create', max: 6 });
    waiting = { code: a.code, user: user.id };
    return a;
  }
  return { error: 'Unknown request' };
}

const addOn = `<style>
#nm{display:none}
#gate{position:fixed;inset:0;z-index:20;background:#050a1cf2;display:none;flex-direction:column;justify-content:center;align-items:center;gap:8px;padding:20px;overflow:auto;color:#fff}
#gate input,#gate button{width:100%;max-width:320px;margin:0}
#bar{position:fixed;bottom:10px;left:0;right:0;z-index:10;display:flex;justify-content:center}
#bar button{padding:10px;font-size:14px}
#gate table{border-collapse:collapse;font-size:15px}#gate td,#gate th{padding:5px 7px}
</style>
<script>
(() => {
  const plain = window.fetch.bind(window);
  const get = () => localStorage.getItem('hcToken');
  const post = (url, body) => plain(url, { method: 'POST', body: JSON.stringify(body) }).then(r => r.json());
  window.fetch = async (url, o) => {
    if (url !== '/api') return plain(url, o);
    const res = await plain(url, { ...o, body: JSON.stringify({ ...JSON.parse(o.body), token: get() }) });
    if ((await res.clone().json()).login) { localStorage.removeItem('hcToken'); gate(); }
    return res;
  };
  addEventListener('DOMContentLoaded', () => {
    document.body.insertAdjacentHTML('beforeend', '<div id="gate"></div><div id="bar"><button id="home">🏠 Home</button><button id="lead">Leaderboard</button><button id="logout">Log out</button></div>');
    const el = id => document.getElementById(id);
    el('lead').onclick = board;
    el('home').onclick = async () => {
      const room = s;
      if (!room || (document.querySelector('#app .n, [data-v=ready]') && !confirm('Leave now? A match in progress counts as a loss.'))) return;
      home();
      await post('/api', { ...room, do: 'leave', token: get() });
    };
    el('logout').onclick = () => { localStorage.removeItem('hcToken'); home(); gate(); };
    setInterval(() => { // keep Find opponent on the home screen
      const create = el('cr');
      if (!create || el('find')) return;
      create.insertAdjacentHTML('beforebegin', '<button id="find">🔍 Find opponent</button>');
      el('find').onclick = find;
    }, 100);
    setInterval(() => { el('home').style.display = s ? '' : 'none'; }, 300);
    if (!get()) gate();
  });
  function gate(msg) {
    const g = document.getElementById('gate');
    if (!g || (g.style.display === 'flex' && !msg)) return;
    g.style.display = 'flex';
    g.innerHTML = '<h2>Log in to play</h2><input id="u" placeholder="Username" maxlength="14" autocapitalize="off"><input id="p" type="password" placeholder="Password (6 or more)"><button id="in">Log in</button><button id="up">Create account</button><p>' + (msg || '') + '</p>';
    const go = async what => {
      const a = await post('/x', { do: what, user: document.getElementById('u').value.trim(), pass: document.getElementById('p').value });
      if (a.error) return gate(a.error);
      localStorage.setItem('hcToken', a.token); g.style.display = 'none';
    };
    document.getElementById('in').onclick = () => go('login');
    document.getElementById('up').onclick = () => go('register');
  }
  async function find() {
    const a = await post('/x', { do: 'find', token: get() });
    if (a.login) return gate();
    if (a.error) return home(a.error);
    s = a; sessionStorage.hc = JSON.stringify(a);
    const g = document.getElementById('gate'), end = Date.now() + 30000;
    g.style.display = 'flex';
    g.innerHTML = '<h2>🔍 Searching for an opponent…</h2><h2 id="secs">30</h2><button id="stop">Cancel</button>';
    let over = false;
    const quit = async msg => {
      over = true; g.style.display = 'none'; home(msg);
      await post('/api', { ...a, do: 'leave', token: get() });
    };
    document.getElementById('stop').onclick = () => quit();
    const look = async () => {
      if (over) return;
      let r = {};
      try { r = await post('/api', { ...a, do: 'state', token: get() }); } catch (e) {}
      if (over) return;
      if (r.phase && r.phase !== 'lobby') { g.style.display = 'none'; return; }
      const left = Math.ceil((end - Date.now()) / 1000);
      if (left <= 0) return quit('😕 No opponents right now. Tap Create room and invite your friend with the code.');
      document.getElementById('secs').textContent = left;
      setTimeout(look, 1000);
    };
    look();
  }
  async function board() {
    const d = await post('/x', { do: 'board', token: get() });
    if (d.login) return gate();
    const g = document.getElementById('gate'), m = d.mine;
    g.style.display = 'flex';
    g.innerHTML = '<h2>🏆 Leaderboard</h2><p>' + m.name + ': ' + m.wins + ' wins, ' + m.losses + ' losses, ' + m.ties + ' ties<br>Streak ' + m.streak + ', best ' + m.best + '</p><table><tr><th>#</th><th>Player</th><th>Wins</th><th>Streak</th><th>Best</th></tr>' +
      d.top.map((u, i) => '<tr><td>' + (i + 1) + '</td><td>' + u.name + '</td><td>' + u.wins + '</td><td>' + u.streak + '</td><td>' + u.best + '</td></tr>').join('') + '</table><button id="close">Close</button>';
    document.getElementById('close').onclick = () => { g.style.display = 'none'; };
  }
})();
</script>`;

http.createServer = handler => {
  game = handler;
  return realCreate((req, res) => {
    if (req.method !== 'POST') {
      if (req.url.endsWith('.mp3')) return game(req, res);
      const end = res.end.bind(res);
      res.end = html => end(String(html).replace('</title>', () => '</title>' + addOn));
      return game(req, res);
    }
    let body = '';
    req.on('data', d => { body += d; if (body.length > 2000) req.destroy(); });
    req.on('end', async () => {
      let out;
      try { out = await route(req.url, JSON.parse(body)); } catch (e) { console.error(e.message); out = { error: 'Server error, try again' }; }
      res.end(JSON.stringify(out));
    });
  });
};

(async () => {
  await db.query('CREATE TABLE IF NOT EXISTS users(id SERIAL PRIMARY KEY, name TEXT NOT NULL, ukey TEXT UNIQUE NOT NULL, pass TEXT NOT NULL, wins INT DEFAULT 0, losses INT DEFAULT 0, ties INT DEFAULT 0, streak INT DEFAULT 0, best INT DEFAULT 0)');
  await db.query('CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INT NOT NULL)');
  await db.query('CREATE TABLE IF NOT EXISTS matches(id SERIAL PRIMARY KEY, p1 INT, p2 INT, winner INT, reason TEXT, scores TEXT, played_at TIMESTAMP DEFAULT now())');
  require('./server.js');
})().catch(e => { console.error('Could not start:', e.message); process.exit(1); });
