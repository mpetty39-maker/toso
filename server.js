// Toso online: a small Node server that hosts 2-player games over WebSockets.
// The server holds the real game state, checks every move, and sends each
// player only what they are allowed to see (their own hand, card counts for the rest).

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const E = require('./public/engine.js');

const PORT = process.env.PORT || 3000;
const PUB = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

// ---------- static files ----------
const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/healthz') { res.end('ok'); return; }
  if (u === '/') u = '/index.html';
  const f = path.normalize(path.join(PUB, u));
  if (!f.startsWith(PUB)) { res.writeHead(403); res.end(); return; }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// ---------- rooms ----------
const rooms = new Map(); // code -> room
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const newCode = () => { let c; do { c = Array.from({ length: 4 }, () => ABC[crypto.randomInt(ABC.length)]).join(''); } while (rooms.has(c)); return c; };
const newToken = () => crypto.randomBytes(16).toString('hex');
const cleanName = n => (String(n || '').replace(/\s+/g, ' ').trim().slice(0, 16)) || 'Player';
const send = (ws, o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
const online = p => !!(p && p.ws && p.ws.readyState === 1);

function startGame(room, first) {
  room.state = E.newState(room.players.map(p => p.name), first);
  room.rematch = [false, false];
  E.log(room.state, `New game. ${room.state.names[first]} goes first.`);
}

// What one seat is allowed to see.
function view(room, seat) {
  const S = room.state, opp = 1 - seat, over = S.phase === 'over';
  const v = JSON.parse(JSON.stringify(S));
  if (!over) v.hands[opp] = S.hands[opp].map(() => -1);
  v.deck = S.deck.map(() => -1);
  if (S.phase === 'opening' && S.picks[opp]) v.picks[opp] = { hidden: true };
  v.log = S.log.slice(0, 120);
  return v;
}

function broadcast(room) {
  const connected = room.players.map(online);
  room.players.forEach((p, i) => {
    if (!p) return;
    if (!room.state) send(p.ws, { t: 'waiting', code: room.code });
    else send(p.ws, { t: 'state', code: room.code, seat: i, state: view(room, i), connected, rematch: room.rematch });
  });
}

// ---------- move checking ----------
function handleAction(room, seat, m) {
  const S = room.state;
  if (!S) return 'The game has not started yet.';
  const hand = S.hands[seat];

  if (m.t === 'pick') {
    if (S.phase !== 'opening') return 'Opening cards are already placed.';
    if (S.picks[seat]) return 'You already chose your opening card.';
    if (!hand.includes(m.id) || ![0, 1, 2, 3].includes(m.rot)) return 'That card is not in your hand.';
    S.picks[seat] = { id: m.id, rot: m.rot };
    if (S.picks[0] && S.picks[1]) E.resolveOpening(S);
    return null;
  }

  if (m.t === 'rematch') {
    if (S.phase !== 'over') return 'The game is not over.';
    room.rematch[seat] = true;
    if (room.rematch[0] && room.rematch[1]) startGame(room, 1 - S.result.w); // loser goes first
    return null;
  }

  if (S.phase !== 'play') return 'The game is not in progress.';
  if (S.current !== seat) return "It's not your turn.";

  if (m.t === 'draw') {
    if (!(S.step === 1 || S.step === 2) || !E.canDraw(S, seat)) return "You can't draw right now.";
    if (m.src === 'deck') { if (!S.deck.length) return 'The deck is empty.'; }
    else if (!(m.src === 0 || m.src === 1) || S.faceUp[m.src] === undefined) return 'That card is not available.';
    E.act(S, { kind: 'draw', src: m.src });
    return null;
  }

  if (m.t === 'play') {
    if (!(S.step === 2 || S.step === 3)) return "You can't play a card right now.";
    const mv = m.move || {};
    if (!hand.includes(mv.id)) return 'That card is not in your hand.';
    let move;
    if (mv.type === 'village') {
      if (!E.legalCells(S).includes(mv.cell) || ![0, 1, 2, 3].includes(mv.rot)) return "You can't place a card there.";
      move = { type: 'village', id: mv.id, cell: mv.cell, rot: mv.rot };
    } else if (mv.type === 'house') {
      const opts = E.houseOpts(S, seat, mv.id);
      const as = E.CARDS[mv.id].wild ? mv.as : null;
      if (!opts.includes(as)) return 'A wild in your House must copy a card already there.';
      move = { type: 'house', id: mv.id, as };
    } else return 'Unknown play.';
    E.act(S, { kind: 'play', move });
    return null;
  }
  return 'Unknown action.';
}

// ---------- sockets ----------
const wss = new WebSocketServer({ server });

wss.on('connection', ws => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    const room = ws.code && rooms.get(ws.code);
    if (room) room.touched = Date.now();

    if (m.t === 'create') {
      const code = newCode(), token = newToken();
      rooms.set(code, { code, players: [{ name: cleanName(m.name), token, ws }, null], firstPref: ['me', 'them', 'random'].includes(m.first) ? m.first : 'random', state: null, rematch: [false, false], touched: Date.now() });
      ws.code = code; ws.seat = 0;
      send(ws, { t: 'joined', code, seat: 0, token });
      broadcast(rooms.get(code));
      return;
    }

    if (m.t === 'join') {
      const r = rooms.get(String(m.code || '').toUpperCase().trim());
      if (!r) return send(ws, { t: 'error', msg: 'No game with that code. Check the letters and try again.' });
      if (r.players[1]) return send(ws, { t: 'error', msg: 'That game already has two players.' });
      const token = newToken();
      r.players[1] = { name: cleanName(m.name), token, ws };
      ws.code = r.code; ws.seat = 1; r.touched = Date.now();
      send(ws, { t: 'joined', code: r.code, seat: 1, token });
      const f = r.firstPref === 'me' ? 0 : r.firstPref === 'them' ? 1 : crypto.randomInt(2);
      startGame(r, f);
      broadcast(r);
      return;
    }

    if (m.t === 'resume') {
      const r = rooms.get(String(m.code || '').toUpperCase());
      const seat = r ? r.players.findIndex(p => p && p.token === m.token) : -1;
      if (seat < 0) return send(ws, { t: 'gone' });
      const old = r.players[seat].ws;
      if (old && old !== ws) { old.code = null; try { old.close(); } catch {} }
      r.players[seat].ws = ws; ws.code = r.code; ws.seat = seat; r.touched = Date.now();
      send(ws, { t: 'joined', code: r.code, seat, token: m.token });
      broadcast(r);
      return;
    }

    if (!room) return send(ws, { t: 'error', msg: 'You are not in a game.' });
    const err = handleAction(room, ws.seat, m);
    if (err) send(ws, { t: 'error', msg: err });
    broadcast(room);
  });

  ws.on('close', () => {
    const room = ws.code && rooms.get(ws.code);
    if (room) broadcast(room);
  });
});

// Keep connections alive (hosts close idle sockets) and drop dead ones.
setInterval(() => {
  wss.clients.forEach(ws => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false; ws.ping();
  });
}, 25000);

// Forget games nobody has touched for 24 hours.
setInterval(() => {
  const cutoff = Date.now() - 24 * 3600 * 1000;
  for (const [code, r] of rooms) if (r.touched < cutoff) rooms.delete(code);
}, 3600 * 1000);

server.listen(PORT, () => console.log(`Toso online listening on port ${PORT}`));
