/* Multiplayer: Lobby-Code + WebRTC (PeerJS). Der Host ist die Autorität:
   er verteilt die Skins, sammelt die Tipps, vergibt die Punkte und schickt das Ergebnis an alle. */
(() => {
  "use strict";
  const SC = window.SC;
  if (!SC) return;
  const { el, odo, Sound, $, sleep, eur, int, score, tierOf, toT, snap, cssVar, burst, shake, flash, wipe, show, setPhase, restart, store, shuffle, hooks, reduce } = SC;

  const PREFIX = "scguess-cs2-";
  const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const COLORS = ["#f2d16b", "#ff5a3c", "#46ec7f", "#5ec8ff", "#d36bff", "#ff8fd0", "#ffffff", "#ffa63c"];
  const MAX_PLAYERS = 8;
  const ui = {
    menu: $("mpMenu"), lobby: $("lobby"), end: $("mpEnd"), board: $("board"), boardList: $("boardList"),
    name: $("nameInput"), code: $("codeInput"), create: $("createBtn"), join: $("joinBtn"), msg: $("mpMsg"), back: $("mpBack"), form: $("mpForm"),
    lobbyCode: $("lobbyCode"), lobbyRole: $("lobbyRole"), lobbyHint: $("lobbyHint"), copyLink: $("copyLink"), players: $("players"), plCount: $("plCount"),
    segRounds: $("segRounds"), segSkins: $("segSkins"), segTimer: $("segTimer"), startMp: $("startMpBtn"), lobbyMsg: $("lobbyMsg"), leave: $("leaveBtn"),
    timer: $("timer"), timerFill: $("timerFill"), timerText: $("timerText"), rrank: $("rrank"), rrCap: $("rrCap"),
    winnerName: $("winnerName"), winnerOdo: $("winnerOdo"), youPlace: $("youPlace"), standings: $("standings"), backLobby: $("backLobbyBtn"), leaveEnd: $("leaveEndBtn"),
  };
  const winOdo = new (odo.final.constructor)(ui.winnerOdo);

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cleanName = s => String(s || "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 14);

  /* ---------- Zustand ---------- */
  const M = {
    active: false, isHost: false, peer: null, conn: null, conns: new Map(), code: "",
    me: { id: null, name: "" }, players: [], settings: { rounds: 10, timer: 0, exp: 0 },
    deck: [], round: 0, inGame: false, locked: new Set(), lockedMe: false, canReady: false,
    guesses: new Map(), ready: new Set(), roundTimer: 0, nextTimer: 0, timerRAF: 0, queue: Promise.resolve(), myTotal: 0, resolved: false,
  };

  const setMsg = (node, text, err) => { node.textContent = text || ""; node.classList.toggle("err", !!err); };
  const peerOpts = () => {
    const q = new URLSearchParams(location.search);
    if (["localhost", "127.0.0.1"].includes(location.hostname) && q.get("peerhost"))
      return { host: q.get("peerhost"), port: +q.get("peerport") || 9000, path: q.get("peerpath") || "/", secure: false, config: { iceServers: [] } };
    return {};
  };
  const randCode = () => Array.from({ length: 5 }, () => ALPHABET[Math.random() * ALPHABET.length | 0]).join("");
  const inviteLink = () => `${location.origin}${location.pathname}?lobby=${M.code}`;

  function openPeer(id) {
    return new Promise((resolve, reject) => {
      const PeerCtor = window.Peer || (window.peerjs && window.peerjs.Peer);
      if (!PeerCtor) return reject({ type: "nolib" });
      const peer = new PeerCtor(id, peerOpts());
      const to = setTimeout(() => { peer.destroy(); reject({ type: "timeout" }); }, 12000);
      peer.on("open", () => { clearTimeout(to); resolve(peer); });
      peer.on("error", e => { clearTimeout(to); reject(e); });
    });
  }
  const errText = e => ({
    "unavailable-id": "Code schon vergeben, bitte nochmal versuchen.",
    "peer-unavailable": "Lobby nicht gefunden. Stimmt der Code?",
    timeout: "Keine Verbindung zum Vermittlungsserver. Später nochmal versuchen.",
    network: "Netzwerkfehler. Bist du online?", "server-error": "Vermittlungsserver nicht erreichbar.",
    "socket-error": "Verbindung zum Vermittlungsserver verloren.", nolib: "Netzwerk-Bibliothek konnte nicht geladen werden.",
  }[e && e.type] || "Verbindung fehlgeschlagen.");

  /* ---------- Senden ---------- */
  const broadcast = m => { for (const c of M.conns.values()) if (c.open) c.send(m); };
  const emit = m => { broadcast(m); enqueue(m); };            // Host: an alle + an sich selbst
  const toHost = m => { if (M.isHost) onHostData("h", m); else if (M.conn && M.conn.open) M.conn.send(m); };

  /* ---------- Menü ---------- */
  function open(prefillCode) {
    M.active = true; setPhase("mp");
    hooks.lock = mpLock; hooks.next = mpReady; hooks.brand = () => leave(true);
    ui.name.value = store.get("name", "");
    if (prefillCode) ui.code.value = prefillCode.toUpperCase();
    setMsg(ui.msg, "");
    show("mpMenu");
    (ui.name.value ? (prefillCode ? ui.join : ui.name) : ui.name).focus({ preventScroll: true });
  }
  const busy = on => { ui.create.disabled = ui.join.disabled = on; };

  async function createLobby() {
    const name = cleanName(ui.name.value);
    if (!name) return setMsg(ui.msg, "Bitte gib zuerst deinen Namen ein.", true);
    store.set("name", name); busy(true); setMsg(ui.msg, "Lobby wird erstellt …");
    try {
      let peer = null, code = "";
      for (let i = 0; i < 5 && !peer; i++) {
        code = randCode();
        try { peer = await openPeer(PREFIX + code); } catch (e) { if (!e || e.type !== "unavailable-id") throw e; }
      }
      if (!peer) throw { type: "unavailable-id" };
      M.peer = peer; M.isHost = true; M.code = code; M.me = { id: "h", name };
      M.players = [{ id: "h", name, color: COLORS[0], connected: true, total: 0, hist: [] }];
      M.settings = { rounds: +store.get("rounds", 10), timer: +store.get("timer", 0), exp: +store.get("exp", 0) };
      peer.on("connection", onIncoming);
      peer.on("disconnected", () => { try { peer.reconnect(); } catch {} });
      peer.on("error", e => setMsg(ui.lobbyMsg, errText(e), true));
      enterLobby();
    } catch (e) { setMsg(ui.msg, errText(e), true); }
    busy(false);
  }

  async function joinLobby() {
    const name = cleanName(ui.name.value), code = ui.code.value.trim().toUpperCase();
    if (!name) return setMsg(ui.msg, "Bitte gib zuerst deinen Namen ein.", true);
    if (!/^[A-Z0-9]{5}$/.test(code)) return setMsg(ui.msg, "Der Code hat 5 Zeichen.", true);
    store.set("name", name); busy(true); setMsg(ui.msg, "Verbinde …");
    let peer = null;
    try {
      peer = await openPeer(undefined);
      const conn = peer.connect(PREFIX + code, { reliable: true, metadata: { name } });
      await new Promise((res, rej) => {
        const to = setTimeout(() => rej({ type: "timeout" }), 12000);
        conn.on("open", () => { clearTimeout(to); res(); });
        peer.on("error", e => { clearTimeout(to); rej(e); });
        conn.on("error", e => { clearTimeout(to); rej(e); });
      });
      M.peer = peer; M.conn = conn; M.isHost = false; M.code = code; M.me = { id: null, name };
      conn.on("data", onClientData);
      conn.on("close", () => hostGone());
      peer.on("error", e => { if (M.active && !M.isHost) setMsg(ui.lobbyMsg, errText(e), true); });
      conn.send({ t: "hello", name });
      enterLobby();
    } catch (e) { try { peer && peer.destroy(); } catch {} setMsg(ui.msg, errText(e), true); }
    busy(false);
  }

  /* ---------- Host: Verbindungen ---------- */
  function onIncoming(conn) {
    conn.on("open", () => {
      if (M.inGame || M.players.filter(p => p.connected).length >= MAX_PLAYERS) {
        conn.send({ t: "reject", why: M.inGame ? "Das Spiel läuft bereits." : "Die Lobby ist voll." });
        setTimeout(() => conn.close(), 400); return;
      }
      const id = conn.peer;
      let name = cleanName(conn.metadata && conn.metadata.name) || "Spieler";
      const taken = n => M.players.some(p => p.connected && p.name.toLowerCase() === n.toLowerCase());
      for (let i = 2; taken(name); i++) name = cleanName(name.replace(/ \d+$/, "")).slice(0, 12) + " " + i;
      M.conns.set(id, conn);
      const used = new Set(M.players.filter(p => p.connected).map(p => p.color));
      M.players.push({ id, name, color: COLORS.find(c => !used.has(c)) || COLORS[1], connected: true, total: 0, hist: [] });
      conn.send({ t: "welcome", id });
      Sound.tick(.6); broadcastLobby();
    });
    conn.on("data", d => onHostData(conn.peer, d));
    conn.on("close", () => onPeerGone(conn.peer));
    conn.on("error", () => onPeerGone(conn.peer));
  }
  function onPeerGone(id) {
    if (!M.conns.has(id)) return;
    M.conns.delete(id);
    const p = M.players.find(x => x.id === id);
    if (!p) return;
    if (M.inGame) { p.connected = false; M.locked.delete(id); emit({ t: "status", locked: [...M.locked], players: pub() }); checkAllLocked(); checkAllReady(); }
    else { M.players = M.players.filter(x => x.id !== id); broadcastLobby(); }
  }
  const pub = () => M.players.map(p => ({ id: p.id, name: p.name, color: p.color, connected: p.connected, total: p.total }));
  function broadcastLobby() { broadcast({ t: "lobby", players: pub(), settings: M.settings }); renderLobby(); }

  function onHostData(id, m) {
    if (!m || typeof m !== "object") return;
    const p = M.players.find(x => x.id === id);
    if (!p || !p.connected) return;
    if (m.t === "guess" && M.inGame && m.r === M.round && !M.resolved && !M.locked.has(id)) {
      const g = +m.g;
      if (!isFinite(g) || g < 0.01 || g > 20000) return;
      M.guesses.set(id, g); M.locked.add(id);
      emit({ t: "status", locked: [...M.locked], players: pub() });
      checkAllLocked();
    } else if (m.t === "ready" && M.inGame && m.r === M.round && M.resolved) {
      M.ready.add(id); checkAllReady();
    }
  }
  const checkAllLocked = () => { if (M.inGame && !M.resolved && M.players.filter(p => p.connected).every(p => M.locked.has(p.id))) resolveRound(); };
  const checkAllReady = () => { if (M.inGame && M.resolved && M.players.filter(p => p.connected).every(p => M.ready.has(p.id))) advanceRound(); };

  function startGame() {
    if (!M.isHost || M.inGame) return;
    if (M.players.filter(p => p.connected).length < 2) return setMsg(ui.lobbyMsg, "Du brauchst mindestens einen Mitspieler.", true);
    M.deck = SC.pickDeck(M.settings.rounds, M.settings.exp === 1);
    M.inGame = true; M.round = 0;
    M.players.forEach(p => { p.total = 0; p.hist = []; });
    M.locked = new Set(); M.guesses = new Map(); M.ready = new Set(); M.resolved = false;
    armRoundTimer(3500);
    emit({ t: "start", deck: M.deck, settings: M.settings, players: pub() });
  }
  const armRoundTimer = slack => {
    clearTimeout(M.roundTimer);
    if (M.settings.timer > 0) M.roundTimer = setTimeout(() => { if (M.inGame && !M.resolved) resolveRound(); }, M.settings.timer * 1000 + slack + 1500);
  };
  function resolveRound() {
    if (M.resolved) return;
    M.resolved = true; clearTimeout(M.roundTimer);
    const actual = window.SKINS[M.deck[M.round]].p;
    const results = M.players.filter(p => p.connected).map(p => {
      const g = M.guesses.get(p.id) ?? null, pts = g ? score(g, actual) : 0;
      p.total += pts; p.hist.push(pts);
      return { id: p.id, name: p.name, color: p.color, g, pts, total: p.total };
    });
    M.ready = new Set();
    clearTimeout(M.nextTimer); M.nextTimer = setTimeout(advanceRound, 40000);
    emit({ t: "reveal", r: M.round, results });
  }
  function advanceRound() {
    if (!M.inGame || !M.resolved) return;
    clearTimeout(M.nextTimer);
    if (M.round + 1 >= M.deck.length) return endGame();
    M.round++; M.locked = new Set(); M.guesses = new Map(); M.ready = new Set(); M.resolved = false;
    armRoundTimer(2500);
    emit({ t: "round", r: M.round });
  }
  function endGame() {
    clearTimeout(M.nextTimer); clearTimeout(M.roundTimer);
    const standings = [...M.players].sort((a, b) => b.total - a.total).map(p => ({ id: p.id, name: p.name, color: p.color, total: p.total, hist: p.hist, connected: p.connected }));
    M.inGame = false;
    emit({ t: "end", standings });
  }
  function backToLobby() {
    if (!M.isHost) return;
    M.players = M.players.filter(p => p.connected);
    M.players.forEach(p => { p.total = 0; p.hist = []; });
    M.inGame = false;
    broadcast({ t: "toLobby", players: pub(), settings: M.settings }); toLobby();
  }

  /* ---------- Client: Nachrichten ---------- */
  function onClientData(m) {
    if (!m || typeof m !== "object") return;
    if (m.t === "reject") { setMsg(ui.msg, m.why, true); closeNet(); show("mpMenu"); return; }
    if (m.t === "closed") return hostGone();
    if (m.t === "welcome") { M.me.id = m.id; return; }
    enqueue(m);
  }
  function hostGone() {
    if (!M.active || M.isHost) return;
    closeNet(); resetGameUi(); show("mpMenu"); setPhase("mp");
    setMsg(ui.msg, "Der Host hat die Lobby verlassen.", true);
  }

  /* ---------- Gemeinsame Verarbeitung (Host lokal + Clients) ---------- */
  function enqueue(m) {
    if (m.t === "status" || m.t === "lobby" || m.t === "toLobby") { handle(m); return; }
    M.queue = M.queue.then(() => handle(m)).catch(e => console.error(e));
  }
  async function handle(m) {
    switch (m.t) {
      case "lobby":
        if (!M.isHost) { M.players = m.players.map(p => ({ ...p, hist: [] })); M.settings = m.settings; }
        renderLobby(); break;
      case "status":
        M.locked = new Set(m.locked);
        if (!M.isHost) M.players.forEach(p => { const q = m.players.find(x => x.id === p.id); if (q) p.connected = q.connected; });
        renderBoard(); break;
      case "toLobby": if (!M.isHost) { M.players = m.players.map(p => ({ ...p, hist: [] })); M.settings = m.settings; } toLobby(); break;
      case "start": await onStart(m); break;
      case "round": await onRound(m); break;
      case "reveal": await onReveal(m); break;
      case "end": await onEnd(m); break;
    }
  }

  /* ---------- Lobby-Ansicht ---------- */
  function enterLobby() {
    ui.lobbyCode.innerHTML = [...M.code].map((c, i) => `<span style="--i:${i}">${c}</span>`).join("");
    ui.lobbyRole.textContent = M.isHost ? "· du bist Host" : "";
    setMsg(ui.lobbyMsg, "");
    show("lobby"); setPhase("lobby"); renderLobby();
  }
  function toLobby() {
    resetGameUi(); M.inGame = false;
    enterLobby();
  }
  function renderLobby() {
    if (ui.lobby.hidden) return;
    const list = M.players.filter(p => p.connected);
    ui.plCount.textContent = `${list.length}/${MAX_PLAYERS}`;
    ui.players.innerHTML = list.map((p, i) => `<li style="--pc:${p.color};animation-delay:${i * 60}ms"><b>${esc(p.name)}</b>
      ${p.id === "h" ? '<span class="pill">Host</span>' : ""}${p.id === M.me.id ? '<span class="pill you">Du</span>' : ""}</li>`).join("");
    for (const [seg, key] of [[ui.segRounds, "rounds"], [ui.segSkins, "exp"], [ui.segTimer, "timer"]])
      seg.querySelectorAll("button").forEach(b => { b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(+b.dataset.v === M.settings[key])); b.disabled = !M.isHost; });
    ui.startMp.hidden = !M.isHost;
    ui.startMp.disabled = list.length < 2;
    ui.lobbyHint.textContent = M.isHost
      ? "Teile den Code oder den Link. Sobald mindestens zwei Spieler da sind, kannst du starten."
      : "Du bist drin. Der Host startet die Runde gleich.";
  }

  /* ---------- Spiel ---------- */
  function resetGameUi() {
    stopTimer();
    ui.board.hidden = true; ui.timer.hidden = true; ui.rrank.hidden = true; ui.rrank.innerHTML = ""; ui.rrCap.hidden = true;
    el.track.classList.remove("revealed"); el.nextBtn.disabled = false;
  }
  async function onStart(m) {
    SC.setRange(m.settings.exp === 1);
    M.deck = m.deck; M.settings = m.settings; M.round = 0; M.inGame = true; M.myTotal = 0;
    M.players = M.isHost ? M.players : m.players.map(p => ({ ...p, hist: [] }));
    M.players.forEach(p => { p.total = 0; });
    M.locked = new Set();
    el.pips.innerHTML = M.deck.map(() => "<li></li>").join("");
    odo.total.set("0", { fromZero: false });
    Sound.thud();
    await wipe(async () => { show("game"); beginRound(); });
  }
  async function onRound(m) {
    M.round = m.r; M.locked = new Set();
    await wipe(async () => beginRound());
  }
  function beginRound() {
    const r = M.round, skin = window.SKINS[M.deck[r]];
    M.lockedMe = false; M.canReady = false; M.resolved = false;
    SC.setupRound(skin, r, window.SKINS[M.deck[r + 1]]);
    setPhase("guess");
    ui.board.hidden = false; ui.rrank.hidden = true; ui.rrank.innerHTML = ""; ui.rrCap.hidden = true;
    el.nextBtn.disabled = false; el.hint.textContent = "← → fein · Bild↑↓ grob · Enter festlegen";
    renderBoard();
    if (M.settings.timer > 0) startTimer(M.settings.timer); else ui.timer.hidden = true;
  }

  function renderBoard() {
    const sorted = [...M.players].sort((a, b) => b.total - a.total);
    const top = sorted[0] && sorted[0].total > 0 ? sorted[0].total : -1;
    ui.boardList.innerHTML = sorted.map(p => `<li class="pchip${p.id === M.me.id ? " me" : ""}${M.locked.has(p.id) ? " locked" : ""}${p.connected ? "" : " gone"}${p.total === top ? " lead" : ""}" style="--pc:${p.color}">
      <b>${esc(p.name)}</b><span class="ps">${int(p.total)}</span><i class="st" title="${M.locked.has(p.id) ? "Tipp abgegeben" : "überlegt"}"></i></li>`).join("");
  }

  /* Timer */
  function startTimer(sec) {
    stopTimer();
    ui.timer.hidden = false; ui.timer.classList.remove("low");
    const end = performance.now() + sec * 1000; let lastSec = -1;
    const step = now => {
      const left = Math.max(0, end - now), s = Math.ceil(left / 1000);
      ui.timerFill.style.transform = `scaleX(${left / (sec * 1000)})`;
      ui.timerText.textContent = `0:${String(s).padStart(2, "0")}`;
      ui.timer.classList.toggle("low", s <= 5);
      if (s !== lastSec) { lastSec = s; if (s <= 5 && s > 0) Sound.tick(.9); }
      if (left <= 0) { M.timerRAF = 0; mpLock(true); return; }
      M.timerRAF = requestAnimationFrame(step);
    };
    M.timerRAF = requestAnimationFrame(step);
  }
  function stopTimer() { cancelAnimationFrame(M.timerRAF); M.timerRAF = 0; }

  function mpLock(auto) {
    if (SC.phase !== "guess" || M.lockedMe) return;
    M.lockedMe = true; stopTimer();
    Sound.click(); setPhase("wait");
    el.slider.disabled = true; el.lockBtn.hidden = true;
    el.hint.hidden = false; el.hint.textContent = auto === true ? "Zeit abgelaufen, dein Tipp wurde gesetzt. Warte auf die anderen …" : "Tipp gesperrt. Warte auf die anderen …";
    ui.timer.hidden = true;
    SC.shake(4);
    toHost({ t: "guess", r: M.round, g: SC.guess });
  }

  async function onReveal(m) {
    if (m.r !== M.round) return;
    stopTimer(); setPhase("busy"); M.canReady = false;
    ui.timer.hidden = true; el.lockBtn.hidden = true; el.slider.disabled = true;
    const skin = SC.current, actual = skin.p;
    const apply = x => { const p = M.players.find(q => q.id === x.id); if (p) p.total = x.total; };
    m.results.forEach(apply);
    await SC.runReel(actual);

    const me = m.results.find(x => x.id === M.me.id) || { g: null, pts: 0, total: M.myTotal };
    const g = me.g ?? SC.guess, pts = me.pts, tier = tierOf(pts), tone = `var(${tier[2]})`;
    const t = toT(g), ta = toT(actual);
    el.track.style.setProperty("--a", ta); el.track.style.setProperty("--lo", Math.min(t, ta)); el.track.style.setProperty("--hi", Math.max(t, ta));
    el.track.style.setProperty("--origin", actual > g ? "left" : "right"); el.track.style.setProperty("--tone", tone);
    el.flagPrice.textContent = eur(actual);
    el.track.classList.add("revealed");

    el.hint.hidden = true; el.result.hidden = false; el.result.style.setProperty("--tone", tone);
    restart(el.result, "go"); el.stampText.textContent = me.g == null ? "Keine Zeit" : tier[1];
    odo.score.set("0", { fromZero: false });
    const diff = g - actual, pct = Math.abs(g / actual - 1) * 100;
    el.delta.textContent = me.g == null ? "Kein Tipp abgegeben." : pct <= 3 ? `Nur ${eur(Math.abs(diff))} daneben.` :
      g > actual ? (pct >= 1000 ? `Um das ${int(g / actual)}-Fache zu hoch.` : `${eur(Math.abs(diff))} zu hoch (${Math.round(pct)} %).`) : `${eur(Math.abs(diff))} zu niedrig (${Math.round(100 - g / actual * 100)} %).`;
    renderBoard();

    await sleep(reduce ? 0 : 420);
    if (pts >= 950) Sound.win(5); else if (pts >= 550) Sound.win(2); else if (pts < 100) Sound.lose(); else Sound.thud();
    shake(pts < 100 ? 18 : pts < 300 ? 9 : 7);
    flash(cssVar(tier[2]), pts >= 800 ? .45 : .28, 600);
    const sr = el.stamp.getBoundingClientRect();
    if (pts >= 800) burst(sr.left + sr.width / 2, sr.top + sr.height / 2, pts >= 950 ? 140 : 80, [cssVar(tier[2]), "#f2d16b", "#ffffff", "#1b3a78"], pts >= 950 ? 1.2 : 1);
    odo.score.set(String(pts), { dur: 1.1, stagger: 110 });
    renderRoundRank(m.results, actual);

    const pip = el.pips.children[M.round];
    if (pip) { pip.classList.remove("now"); pip.classList.add("done"); pip.style.setProperty("--c", tone); }

    await sleep(reduce ? 0 : 1100);
    M.myTotal = me.total;
    const from = $("scoreOdo").getBoundingClientRect(), to = el.totalBox.getBoundingClientRect();
    const landed = () => { odo.total.set(int(me.total), { dur: .7, stagger: 60 }); restart(el.totalBox, "pulse"); Sound.tick(1); };
    if (reduce) landed(); else {
      const f = document.createElement("div"); f.className = "fly"; f.textContent = "+" + int(pts);
      f.style.setProperty("--tone", tone); f.style.left = from.left + "px"; f.style.top = from.top + "px"; document.body.append(f);
      const a = f.animate([{ transform: "translate(0,0) scale(1)" }, { transform: `translate(${to.left - from.left}px,${to.top - from.top}px) scale(.32) rotate(-12deg)` }], { duration: 800, easing: "cubic-bezier(.55,0,.2,1)" });
      Sound.whoosh(); await a.finished.catch(() => {}); f.remove(); landed();
    }
    const last = M.round >= M.deck.length - 1;
    el.nextBtn.firstElementChild.textContent = last ? "Endstand" : "Bereit";
    el.nextBtn.hidden = false; el.nextBtn.disabled = false; restart(el.nextBtn, "enter-btn");
    M.canReady = true; setPhase("reveal");
    el.nextBtn.focus({ preventScroll: true });
  }

  /* Abstands-Auswertung: pro Spieler eine Zeile mit Balken vom Marktpreis (weiße Linie) bis zum Tipp.
     Die Skala ist auf den Bereich der Tipps gezoomt, damit auch knappe Unterschiede sichtbar werden.
     Sortiert vom Nächsten zum Entferntesten. */
  function renderRoundRank(results, actual) {
    const ta = toT(actual), withG = results.filter(x => x.g != null);
    const ts = withG.map(x => toT(x.g)).concat(ta);
    let lo = Math.min(...ts), hi = Math.max(...ts);
    if (hi - lo < .06) { const c = (hi + lo) / 2; lo = c - .03; hi = c + .03; }
    const pad = (hi - lo) * .12; lo -= pad; hi += pad;
    const X = t => Math.min(1, Math.max(0, (t - lo) / (hi - lo)));
    const sorted = [...results].sort((a, b) => b.pts - a.pts || (a.g == null) - (b.g == null));
    const n = sorted.length, A = X(ta);
    ui.rrank.hidden = false;
    ui.rrank.innerHTML = sorted.map((x, i) => {
      const place = sorted.filter(q => q.pts > x.pts).length + 1;
      const tg = x.g == null ? null : X(toT(x.g));
      const ratio = x.g == null ? 0 : x.g / actual;
      const delta = x.g == null ? "kein Tipp" : Math.abs(ratio - 1) <= .005 ? "exakt" : ratio >= 11 ? `×${int(ratio)}` : ratio > 1 ? `+${Math.round((ratio - 1) * 100)} %` : `−${Math.round((1 - ratio) * 100)} %`;
      const dist = x.g == null ? "" : `${eur(Math.abs(x.g - actual))} ${x.g > actual ? "zu hoch" : "zu niedrig"}`;
      return `<li class="${x.id === M.me.id ? "me " : ""}${place === 1 ? "first" : ""}" style="--i:${i};--d:${(n - 1 - i) * 170}ms;--pc:${x.color};--c:var(${tierOf(x.pts)[2]});--a:${A};--lo:${tg == null ? A : Math.min(A, tg)};--hi:${tg == null ? A : Math.max(A, tg)};--x:${tg ?? A};--org:${tg != null && tg < A ? "right" : "left"}">
        <div class="rr-top"><span class="pos">${place}.</span><b>${esc(x.name)}</b><span class="gp">${x.g == null ? "–" : eur(x.g)}</span><span class="dl" title="${esc(dist)}">${delta}</span><span class="p">+${int(x.pts)}</span></div>
        <div class="lane" title="${x.g == null ? "" : esc(x.name + ": " + eur(x.g))}"><i class="bar"></i><i class="aline"></i>${tg == null ? "" : `<i class="pin">${esc((x.name[0] || "?").toUpperCase())}</i>`}</div></li>`;
    }).join("");
    const pl = eur(snap(SC.toPrice(Math.max(0, lo) * 1000))), pr = eur(snap(SC.toPrice(Math.min(1, hi) * 1000)));
    ui.rrCap.hidden = false;
    ui.rrCap.innerHTML = `<span>${pl}</span><span>Marktpreis = weiße Linie · Balken = Abstand</span><span>${pr}</span>`;
    if (!reduce) setTimeout(() => Sound.tick(1), n * 170 + 200);
  }

  function mpReady() {
    if (SC.phase !== "reveal" || !M.canReady) return;
    M.canReady = false; Sound.click();
    el.nextBtn.disabled = true; el.nextBtn.firstElementChild.textContent = "Warte auf die anderen …";
    toHost({ t: "ready", r: M.round });
  }

  /* ---------- Ende ---------- */
  async function onEnd(m) {
    M.inGame = false;
    await wipe(async () => {
      resetGameUi();
      const st = m.standings, best = st[0].total, winners = st.filter(p => p.total === best);
      ui.winnerName.textContent = winners.map(w => w.name).join(" & ");
      const myIdx = st.findIndex(p => p.id === M.me.id), myPlace = st.filter(p => p.total > (st[myIdx]?.total ?? -1)).length + 1;
      const won = winners.some(w => w.id === M.me.id);
      ui.youPlace.textContent = won ? (winners.length > 1 ? "Unentschieden – ihr teilt euch den Sieg!" : "Du hast gewonnen!") : `Du: Platz ${myPlace} von ${st.length}`;
      winOdo.set("0", { fromZero: false });
      ui.standings.innerHTML = st.map((p, i) => {
        const place = st.filter(q => q.total > p.total).length + 1;
        return `<li class="${place === 1 ? "first" : ""}${p.id === M.me.id ? " me" : ""}" style="--i:${i};--c:${p.color}">
          <span class="place">${place}.</span>
          <div class="rc-name"><b>${esc(p.name)}${p.connected ? "" : " (weg)"}</b><div class="rounds">${p.hist.map(h => `<i style="--c:var(${tierOf(h)[2]})" title="${int(h)}"></i>`).join("")}</div></div>
          <div class="rc-pts">${int(p.total)}</div></li>`;
      }).join("");
      ui.backLobby.hidden = !M.isHost;
      ui.backLobby.nextElementSibling.firstElementChild.textContent = M.isHost ? "Verlassen" : "Lobby verlassen";
      show("mpEnd"); setPhase("mpend"); restart(ui.end, "go");
      M.endWinner = best;
    });
    await sleep(reduce ? 0 : 600);
    winOdo.set(int(M.endWinner), { dur: 1.8, stagger: 140 });
    Sound.thud(); shake(12);
    await sleep(reduce ? 0 : 1500);
    const won = m.standings.filter(p => p.total === M.endWinner).some(w => w.id === M.me.id);
    Sound.win(won ? 5 : 2);
    const w = innerWidth, h = innerHeight, cols = ["#f2d16b", "#ffffff", "#2f56c0", "#46ec7f", "#ff5a3c"];
    burst(w * .3, h * .5, won ? 140 : 40, cols, 1.2); setTimeout(() => burst(w * .7, h * .45, won ? 140 : 40, cols, 1.2), 220);
    if (won) setTimeout(() => burst(w * .5, h * .3, 180, cols, 1.5), 500);
    (M.isHost ? ui.backLobby : ui.leaveEnd).focus({ preventScroll: true });
  }

  /* ---------- Beenden ---------- */
  function closeNet() {
    clearTimeout(M.roundTimer); clearTimeout(M.nextTimer); stopTimer();
    try { M.conn && M.conn.close(); } catch {}
    for (const c of M.conns.values()) try { c.close(); } catch {}
    try { M.peer && M.peer.destroy(); } catch {}
    M.peer = null; M.conn = null; M.conns = new Map(); M.players = []; M.inGame = false; M.isHost = false; M.resolved = false;
  }
  function leave(toIntro) {
    if (M.isHost) broadcast({ t: "closed" });
    const wasActive = M.active;
    closeNet(); resetGameUi();
    M.active = false; hooks.lock = hooks.next = hooks.brand = null; M.queue = Promise.resolve();
    history.replaceState(null, "", location.pathname);
    if (wasActive && toIntro) wipe(async () => SC.renderIntro()); else SC.renderIntro();
  }

  /* ---------- Events ---------- */
  ui.create.addEventListener("click", createLobby);
  ui.form.addEventListener("submit", e => { e.preventDefault(); joinLobby(); });
  ui.code.addEventListener("input", () => { ui.code.value = ui.code.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); });
  ui.back.addEventListener("click", () => leave(true));
  ui.leave.addEventListener("click", () => leave(true));
  ui.leaveEnd.addEventListener("click", () => leave(true));
  ui.backLobby.addEventListener("click", backToLobby);
  ui.startMp.addEventListener("click", startGame);
  ui.copyLink.addEventListener("click", async () => {
    const lab = ui.copyLink.firstElementChild;
    try { await navigator.clipboard.writeText(inviteLink()); lab.textContent = "Kopiert ✓"; } catch { lab.textContent = inviteLink(); }
    setTimeout(() => (lab.textContent = "Einladungslink kopieren"), 2200);
  });
  for (const [seg, key] of [[ui.segRounds, "rounds"], [ui.segSkins, "exp"], [ui.segTimer, "timer"]])
    seg.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b || !M.isHost || M.inGame) return;
      M.settings[key] = +b.dataset.v; store.set(key, b.dataset.v); Sound.tick(.5); broadcastLobby();
    });
  addEventListener("pagehide", () => { if (M.active) { try { if (M.isHost) broadcast({ t: "closed" }); } catch {} } });

  SC.mp = { open, state: M };
  const q = new URLSearchParams(location.search).get("lobby");
  if (q && /^[A-Za-z0-9]{5}$/.test(q)) open(q);
})();
