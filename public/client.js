// Toso online: browser client. The server decides everything; this file draws the game and sends clicks.
(() => {
const E = window.TosoEngine;
const { CARDS, LAY, CN, SH, HEX, TK } = E;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SAVE = 'toso-online-seat';
const load = () => { try { return JSON.parse(localStorage.getItem(SAVE) || 'null'); } catch (e) { return null; } };
const store = o => { try { o ? localStorage.setItem(SAVE, JSON.stringify(o)) : localStorage.removeItem(SAVE); } catch (e) {} };
try { $('name').value = localStorage.getItem('toso-name') || ''; } catch (e) {}

let ws, S = null, me = 0, code = null, connected = [true, true], rematch = [false, false];
let sel = null, picking = false, retry = 0, screen = '';

// ---------- connection ----------
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  ws.onopen = () => {
    retry = 0; net(true);
    const s = load(), urlCode = new URLSearchParams(location.search).get('g');
    if (s && s.token && (!urlCode || urlCode.toUpperCase() === s.code)) sendMsg({ t: 'resume', code: s.code, token: s.token });
    else if (screen !== 'lobby') showLobby(urlCode);
  };
  ws.onmessage = e => onMsg(JSON.parse(e.data));
  ws.onclose = () => { net(false); setTimeout(connect, Math.min(5000, 600 * ++retry)); };
}
const sendMsg = o => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
function net(ok) { $('net').textContent = ok ? 'Online' : 'Reconnecting…'; $('net').className = 'net' + (ok ? '' : ' off'); }

function onMsg(m) {
  if (m.t === 'joined') {
    code = m.code; me = m.seat; store({ code, token: m.token });
    history.replaceState(null, '', '?g=' + code);
  } else if (m.t === 'waiting') {
    show('waiting');
    $('wcode').textContent = m.code;
    $('wlink').value = `${location.origin}/?g=${m.code}`;
  } else if (m.t === 'state') {
    const prev = S;
    S = m.state; me = m.seat; code = m.code; connected = m.connected; rematch = m.rematch;
    if (sel && !S.hands[me].includes(sel.id)) { sel = null; picking = false; }
    if (prev && prev.phase !== S.phase) { sel = null; picking = false; }
    show('game'); render();
  } else if (m.t === 'gone') {
    store(null); history.replaceState(null, '', '/'); showLobby(null, 'That game has ended or expired.');
  } else if (m.t === 'error') {
    if (screen === 'lobby') $('err').textContent = m.msg; else toast(m.msg);
  }
}

function show(which) {
  screen = which;
  $('lobby').hidden = which !== 'lobby';
  $('waiting').hidden = which !== 'waiting';
  $('game').hidden = which !== 'game';
  $('leave').hidden = which === 'lobby';
}
function showLobby(urlCode, msg) {
  show('lobby'); S = null;
  $('err').textContent = msg || '';
  if (urlCode) { $('joincode').value = urlCode.toUpperCase(); $('err').textContent = msg || 'Enter your name and press Join.'; }
  $('who').textContent = '';
  document.title = 'Toso';
}
let toastT;
function toast(t) {
  let el = document.querySelector('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = t; clearTimeout(toastT); toastT = setTimeout(() => el.remove(), 2600);
}

// ---------- card drawing ----------
function shapeEl(s, fill, stroke, sw) {
  const a = `fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"`;
  return { Square: `<rect x="30" y="30" width="40" height="40" ${a}/>`, Circle: `<circle cx="50" cy="50" r="22" ${a}/>`, Triangle: `<polygon points="50,26 74,70 26,70" ${a}/>`, Rectangle: `<rect x="21" y="37" width="58" height="26" ${a}/>`, 'Skinny diamond': `<polygon points="50,19 63,50 50,81 37,50" ${a}/>` }[s];
}
function cardSVG(id, rot = 0, size = 70) {
  const c = CARDS[id]; let inner = '';
  if (c.color && c.shape) inner = shapeEl(c.shape, HEX[c.color], '#1d1d1d', 2.5);
  else if (c.wild === 'color') inner = CN.map((n, i) => `<rect x="${4 + i * 18.4}" y="4" width="18.4" height="92" fill="${HEX[n]}"/>`).join('') + `<circle cx="50" cy="50" r="17" fill="#fff"/><text x="50" y="57" font-size="20" font-weight="800" text-anchor="middle" fill="#222">?</text>`;
  else inner = SH.map((s, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / 5; return `<g transform="translate(${50 + 25 * Math.cos(a)} ${50 + 25 * Math.sin(a)}) scale(.34) translate(-50 -50)">${shapeEl(s, 'none', '#1d1d1d', 8)}</g>`; }).join('') + `<text x="50" y="57" font-size="20" font-weight="800" text-anchor="middle" fill="#222">?</text>`;
  let d = '';
  const pos = (side, n) => [...Array(n).keys()].map(k => { const o = (k - (n - 1) / 2) * 13; return side === 0 ? [50 + o, 9] : side === 1 ? [91, 50 + o] : side === 2 ? [50 + o, 91] : [9, 50 + o]; });
  LAY[c.layout].forEach((n, side) => pos(side, n).forEach(([x, y]) => d += `<circle cx="${x}" cy="${y}" r="5.6" fill="#111" stroke="#fff" stroke-width="1.4"/>`));
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="${E.cname(id)}"><g transform="rotate(${rot * 90} 50 50)"><rect x="1.5" y="1.5" width="97" height="97" rx="8" fill="#f7f8fb" stroke="#6d7a8e" stroke-width="2.5"/>${inner}${d}</g></svg>`;
}
const backSVG = (size = 70) => `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-label="Face-down card"><rect x="1.5" y="1.5" width="97" height="97" rx="8" fill="#22304a" stroke="#6d7a8e" stroke-width="2.5"/><text x="50" y="57" fill="#fff" font-size="19" font-weight="800" text-anchor="middle" font-family="Nunito,sans-serif">TOSO</text></svg>`;
const tokIcon = k => { const [t, v] = E.split(k); return t === 'color' ? `<span class="dot1" style="background:${HEX[v]}"></span>` : `<svg viewBox="0 0 100 100" width="16" height="16">${shapeEl(v, 'none', 'currentColor', 9)}</svg>`; };

// ---------- render ----------
const opp = () => 1 - me;
const N = p => esc(S.names[p]);
const myPlay = () => S.phase === 'play' && S.current === me && (S.step === 2 || S.step === 3) && E.hasPlay(S, me);
const myDraw = () => S.phase === 'play' && S.current === me && (S.step === 1 || S.step === 2) && E.canDraw(S, me);

function render() {
  const o = opp();
  $('who').textContent = `Game ${code} · You are ${S.names[me]}`;
  // status
  let st = '', sub = '', mine = false;
  if (S.phase === 'opening') {
    if (!S.picks[me]) { mine = true; st = 'Choose your opening card'; sub = 'Select a card, rotate it if you like, then press Lock in. Both cards are revealed together and placed diagonally in the center.'; }
    else st = `Waiting for ${N(o)} to choose an opening card…`;
  } else if (S.phase === 'play') {
    if (S.current === me) {
      mine = true;
      st = 'Your turn: ' + (S.step === 1 ? 'step 1 of 3, draw a card' : S.step === 2 ? (E.canDraw(S, me) ? 'step 2 of 3, draw another card or play one' : 'step 2 of 3, hand is full, play a card') : 'step 3 of 3, play a card');
      sub = S.step === 1 ? 'Click the deck or a face-up card.' : 'Select a card in your hand, rotate it (R key or the buttons), then click a highlighted Village space or Play to House.' + (S.step === 2 && E.canDraw(S, me) ? ' Or click the deck or a face-up card to draw.' : '');
    } else st = `${N(o)}'s turn (step ${S.step} of 3)…`;
  } else st = 'Game over';
  let h = `${st}<small>${sub}</small>`;
  if (!connected[o]) h += `<div class="warn">${N(o)} is disconnected. They can rejoin by reopening the game link on the same device.</div>`;
  if (S.endTrigger && S.phase === 'play') h += `<div class="final">Final round: ${esc(S.endTrigger.reason)}.</div>`;
  if (S.phase === 'over') {
    const r = S.result, w = r.w;
    h += `<div class="over"><b>${w === me ? 'You win' : N(w) + ' wins'}, ${r.sc[w]} to ${r.sc[1 - w]}</b><br>${esc(r.why)}. The end was triggered because ${esc(S.endTrigger ? S.endTrigger.reason : '?')}.
      <br>${rematch[me] ? `Waiting for ${N(o)} to agree to a rematch…` : `<button class="pri" id="rematch">Play again${rematch[o] ? ` (${N(o)} is ready)` : ''}</button>`}
      <br><small>The loser of this game goes first.</small></div>`;
  }
  $('status').innerHTML = h;
  $('status').className = 'status' + (mine ? ' mine' : '');
  document.title = (mine ? '● Your move · ' : '') + 'Toso';

  // seats
  for (const p of [me, o]) {
    const isMe = p === me;
    const canPick = isMe && ((S.phase === 'opening' && !S.picks[me]) || myPlay());
    const hand = S.hands[p].map(id => {
      if (id < 0) return backSVG(58);
      const isSel = sel && sel.id === id;
      const picked = isMe && S.phase === 'opening' && S.picks[me] && S.picks[me].id === id;
      return `<span class="${canPick ? 'click' : ''} ${isSel || picked ? 'selc' : ''}" ${canPick ? `tabindex="0" data-hand="${id}"` : ''} title="${E.cname(id)}">${cardSVG(id, picked ? S.picks[me].rot : isSel ? sel.rot : 0, 62)}</span>`;
    }).join('') || '<span class="lbl" style="width:auto">no cards</span>';
    const house = S.houses[p].map(e => `<span class="hcard" title="${E.cname(e.id)}${e.as ? ' as ' + e.as : ''}">${cardSVG(e.id, 0, 42)}${e.as ? `<span class="as">${e.as}</span>` : ''}</span>`).join('') || '<span class="lbl" style="width:auto">empty</span>';
    const held = TK.filter(k => S.tokens[k] === p).length;
    const tag = !isMe && S.phase === 'opening' && S.picks[p] ? ' · opening card chosen' : '';
    $(isMe ? 'seatMe' : 'seatOpp').innerHTML = `<div class="seat ${S.phase === 'play' && S.current === p ? 'active' : ''}"><div class="seathead"><span class="dot1" style="background:var(--p${p})"></span><h2>${isMe ? 'You' : N(p)}${S.first === p ? ' <small style="font-weight:400;color:var(--mute)">(first player)</small>' : ''}</h2><span class="score">${E.score(S, p)} pts</span><span>${held} dominance${tag}</span></div>
      <div class="row"><span class="lbl">Hand</span>${hand}</div><div class="row"><span class="lbl">House</span>${house}</div></div>`;
  }

  // village
  const legal = myPlay() && sel ? E.legalCells(S) : [];
  $('village').innerHTML = S.village.map((v, i) => {
    if (v) return `<div class="cell ${S.lastCell === i ? 'last' : ''}" title="${E.cname(v.id)}">${cardSVG(v.id, v.rot)}</div>`;
    const L = legal.includes(i);
    return `<div class="cell ${L ? 'legal' : ''}" ${L ? `data-cell="${i}" tabindex="0"` : ''}>${L ? `<div class="ghost">${cardSVG(sel.id, sel.rot)}</div>` : ''}</div>`;
  }).join('');

  // deck and face-up row
  const dr = myDraw();
  $('pile').innerHTML = `<div><div class="ttl">Deck (${S.deck.length})</div><span ${dr && S.deck.length ? 'class="drawable" tabindex="0" data-draw="deck"' : ''}>${S.deck.length ? backSVG(70) : '<span style="opacity:.6">empty</span>'}</span></div>
    <div><div class="ttl">Face up</div><div class="fu">${S.faceUp.map((id, i) => `<span ${dr ? `class="drawable" tabindex="0" data-draw="${i}"` : ''} title="${E.cname(id)}">${cardSVG(id, 0, 70)}</span>`).join('')}</div></div>`;

  // actions
  let a = '';
  if (S.phase === 'opening' && !S.picks[me]) {
    a = sel ? `<button data-rot="-1">⟲ Rotate</button><button data-rot="1">⟳ Rotate</button><button class="pri" id="lock">Lock in ${E.cname(sel.id)}</button>` : '<span class="hint">Select a card from your hand.</span>';
  } else if (myPlay()) {
    if (sel) {
      const opts = E.houseOpts(S, me, sel.id);
      a = `<button data-rot="-1">⟲ Rotate</button><button data-rot="1">⟳ Rotate</button>`;
      if (!CARDS[sel.id].wild) a += `<button class="pri" data-house="">Play to House</button>`;
      else if (!opts.length) a += `<span class="hint">A wild can go to your House only alongside a card it can copy.</span>`;
      else if (!picking) a += `<button class="pri" id="pickw">Play to House…</button>`;
      else a += `<span class="hint">Count it as:</span>` + opts.map(x => `<button data-house="${x}">${x}</button>`).join('');
      a += `<span class="hint">${E.cname(sel.id)}</span>`;
    } else a = '<span class="hint">Select a card from your hand.</span>';
  }
  $('actions').innerHTML = a;

  // dominance track (blue = seat 0, orange = seat 1)
  const lv = [...Array(9).keys()].reverse();
  $('track').innerHTML = `<div class="tcol tnum"><div class="thd"></div>${lv.map(n => `<div class="tc">${n}</div>`).join('')}</div>` + TK.map(k => {
    const [t, v] = E.split(k), c = [E.hcount(S, 0, t, v), E.hcount(S, 1, t, v)], ow = S.tokens[k];
    return `<div class="tcol" title="${v}"><div class="thd">${tokIcon(k)}</div>${lv.map(n => {
      if (n > 0 && c[0] === n && c[1] === n && ow !== null) return `<div class="tc"><span class="stk"><i class="m m${1 - ow}"></i><i class="m m${ow}"></i></span></div>`;
      return `<div class="tc">${c[0] === n ? '<i class="m m0"></i>' : ''}${c[1] === n ? '<i class="m m1"></i>' : ''}</div>`;
    }).join('')}</div>`;
  }).join('');

  // dominance table
  const nm = p => p === me ? 'You' : N(p);
  $('tokens').innerHTML = `<table><thead><tr><th></th><th>Kind</th><th>${nm(0)}</th><th>${nm(1)}</th><th>Holder</th><th>Value</th></tr></thead><tbody>${TK.map(k => {
    const [t, v] = E.split(k), ow = S.tokens[k];
    return `<tr><td>${tokIcon(k)}</td><td>${v}</td><td>${E.hcount(S, 0, t, v)}</td><td>${E.hcount(S, 1, t, v)}</td><td class="${ow === null ? '' : 'own' + ow}">${ow === null ? '·' : nm(ow)}</td><td><b>${E.tokenValue(S.village, k)}</b></td></tr>`;
  }).join('')}</tbody></table>`;

  // log
  $('log').innerHTML = S.log.map(l => `<li class="${l.cls || ''}">${esc(l.msg)}</li>`).join('');
}

// ---------- input ----------
function rotate(d) { if (sel) { sel.rot = (sel.rot + d + 4) % 4; render(); } }
function act(msg) { sendMsg(msg); sel = null; picking = false; }

document.addEventListener('click', e => {
  if (e.target.id === 'create') {
    const name = $('name').value.trim();
    if (!name) { $('err').textContent = 'Please enter your name first.'; $('name').focus(); return; }
    try { localStorage.setItem('toso-name', name); } catch (er) {}
    sendMsg({ t: 'create', name, first: $('first').value }); return;
  }
  if (e.target.id === 'join') {
    const name = $('name').value.trim(), c = $('joincode').value.trim().toUpperCase();
    if (!name) { $('err').textContent = 'Please enter your name first.'; $('name').focus(); return; }
    if (c.length !== 4) { $('err').textContent = 'Game codes are 4 letters.'; return; }
    try { localStorage.setItem('toso-name', name); } catch (er) {}
    sendMsg({ t: 'join', code: c, name }); return;
  }
  if (e.target.id === 'copy') {
    navigator.clipboard.writeText($('wlink').value).then(() => toast('Link copied'), () => { $('wlink').select(); toast('Press Ctrl+C to copy'); });
    return;
  }
  if (e.target.id === 'leave') {
    if (!S || S.phase === 'over' || confirmLeave()) { store(null); history.replaceState(null, '', '/'); showLobby(); }
    return;
  }
  if (!S) return;
  const t = e.target.closest('[data-hand],[data-cell],[data-draw],[data-rot],[data-house],#lock,#pickw,#rematch');
  if (!t) return;
  if (t.dataset.hand !== undefined) { const id = +t.dataset.hand; sel = sel && sel.id === id ? null : { id, rot: 0 }; picking = false; render(); }
  else if (t.dataset.cell !== undefined && sel) act({ t: 'play', move: { type: 'village', id: sel.id, cell: +t.dataset.cell, rot: sel.rot } });
  else if (t.dataset.draw !== undefined) act({ t: 'draw', src: t.dataset.draw === 'deck' ? 'deck' : +t.dataset.draw });
  else if (t.dataset.rot !== undefined) rotate(+t.dataset.rot);
  else if (t.dataset.house !== undefined && sel) act({ t: 'play', move: { type: 'house', id: sel.id, as: t.dataset.house || null } });
  else if (t.id === 'pickw') { picking = true; render(); }
  else if (t.id === 'lock' && sel) act({ t: 'pick', id: sel.id, rot: sel.rot });
  else if (t.id === 'rematch') sendMsg({ t: 'rematch' });
});
// Leaving mid-game uses a two-click confirm (pop-up dialogs are unreliable in some browsers).
let leaveArmed = 0;
function confirmLeave() {
  if (Date.now() - leaveArmed < 4000) return true;
  leaveArmed = Date.now(); toast('Press Leave game again to leave. You can rejoin later with the game link.');
  return false;
}
document.addEventListener('keydown', e => {
  if (['INPUT', 'SELECT'].includes(e.target.tagName)) { if (e.key === 'Enter' && e.target.id === 'joincode') $('join').click(); return; }
  if (e.key === 'r' || e.key === 'R') rotate(e.shiftKey ? -1 : 1);
  else if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[tabindex="0"]')) { e.preventDefault(); e.target.click(); }
});

connect();
})();
