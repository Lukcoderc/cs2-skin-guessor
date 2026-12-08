(() => {
  "use strict";

  const MIN = 0.03, MAX = 5000, STEPS = 1000, ROUNDS = 10, K = 2.2;
  const EXP_MIN = 50;                                // „teuer“ = Variante ab 50 €
  let LO = MIN, LN = Math.log(MAX / LO);             // untere Slider-Grenze (im Teuer-Modus 50 €)
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = id => document.getElementById(id);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const raf = () => new Promise(r => requestAnimationFrame(r));

  const el = {
    intro: $("intro"), game: $("game"), end: $("end"), hud: $("hud"), main: $("main"),
    pips: $("pips"), roundNum: $("roundNum"), totalBox: $("totalBox"),
    startBtn: $("startBtn"), expBtn: $("expBtn"), bestLine: $("bestLine"), bestNum: $("bestNum"), introArt: $("introArt"), introTitle: $("introTitle"),
    tapeA: $("tapeA"), tapeB: $("tapeB"),
    stage: $("stage"), stageImg: $("stageImg"), img: $("skinImg"), fallback: $("imgFallback"), ghost: $("ghost"),
    weapon: $("weapon"), skinName: $("skinName"), rarityTag: $("rarityTag"), wearBar: $("wearBar"), wearName: $("wearName"),
    panel: $("panel"), track: $("track"), slider: $("slider"), ticks: $("ticks"), flagPrice: $("flagPrice"),
    hint: $("hint"), result: $("result"), stamp: $("stamp"), stampText: $("stampText"), delta: $("delta"),
    lockBtn: $("lockBtn"), nextBtn: $("nextBtn"), nextText: $("nextText"),
    rank: $("rank"), badge: $("badge"), newBest: $("newBest"), recap: $("recap"),
    againBtn: $("againBtn"), copyBtn: $("copyBtn"), brand: $("brand"), soundBtn: $("soundBtn"),
    reelLayer: $("reelLayer"), reelStrip: $("reelStrip"), reelWindow: $("reelWindow"),
    wipe: $("wipe"), flash: $("flash"), confetti: $("confetti"),
  };

  /* ---------- Zahlen ---------- */
  const nf2 = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const nf0 = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
  const num = p => (p < 100 ? nf2 : nf0).format(p);
  const eur = p => num(p) + " €";
  const int = n => nf0.format(Math.round(n));
  const toPrice = v => LO * Math.pow(MAX / LO, v / STEPS);
  const toT = p => Math.min(1, Math.max(0, Math.log(p / LO) / LN));
  const snap = p => {
    const s = p < 1 ? 0.01 : p < 10 ? 0.05 : p < 100 ? 0.5 : p < 1000 ? 5 : 10;
    return Math.max(LO, Math.round(p / s) * s);
  };
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const score = (g, a) => Math.abs(g / a - 1) <= 0.03 ? 1000 : Math.round(1000 * Math.exp(-K * Math.abs(Math.log(g / a))));

  const TIERS = [
    [950, "Volltreffer", "--good"], [800, "Sehr nah", "--good"], [550, "Nah dran", "--mid"],
    [300, "Geht so", "--mid"], [100, "Weit weg", "--bad"], [0, "Daneben", "--bad"],
  ];
  const tierOf = s => TIERS.find(t => s >= t[0]);
  const RANKS = [
    [9000, "Global Elite", 6], [8000, "Supreme", 5], [6500, "Legendary Eagle", 4],
    [5000, "Master Guardian", 3], [3000, "Gold Nova", 2], [0, "Silver", 1],
  ];
  const WEARS = ["Factory New", "Minimal Wear", "Field-Tested", "Well-Worn", "Battle-Scarred"];
  // Farbe je Preisklasse in Anlehnung an die CS-Seltenheitsstufen
  const priceColor = p => p < 2 ? "#b0c3d9" : p < 8 ? "#5e98d9" : p < 25 ? "#4b69ff" : p < 80 ? "#8847ff" : p < 300 ? "#d32ee6" : p < 1500 ? "#eb4b4b" : "#ffd700";

  const store = {
    get(k, d) { try { const v = localStorage.getItem("skincheck." + k); return v === null ? d : v; } catch { return d; } },
    set(k, v) { try { localStorage.setItem("skincheck." + k, v); } catch {} },
  };

  /* ---------- Odometer ---------- */
  const DIGITS = Array.from({ length: 10 }, (_, i) => `<span>${i}</span>`).join("");
  class Odo {
    constructor(node) { this.el = node; this.sig = null; this.strips = []; }
    set(str, { dur = .45, stagger = 0, fromZero = true } = {}) {
      const chars = [...str];
      const sig = chars.map(c => /\d/.test(c) ? "d" : c).join("");
      this.el.setAttribute("role", "img");
      this.el.setAttribute("aria-label", str);
      if (sig !== this.sig) {
        this.sig = sig;
        this.el.innerHTML = chars.map(c => /\d/.test(c)
          ? `<span class="col d"><span class="strip">${DIGITS}</span></span>`
          : `<span class="sep${/[.,\s]/.test(c) ? " narrow" : ""}">${c === " " ? "&nbsp;" : c}</span>`).join("");
        this.strips = [...this.el.querySelectorAll(".strip")];
        if (fromZero && !reduce) {
          this.strips.forEach(s => { s.style.transition = "none"; s.style.setProperty("--n", 0); });
          void this.el.offsetWidth;
          this.strips.forEach(s => { s.style.transition = ""; });
        }
      }
      const digits = chars.filter(c => /\d/.test(c));
      this.strips.forEach((s, i) => {
        s.style.setProperty("--dur", dur + "s");
        s.style.transitionDelay = i * stagger + "ms";
        s.style.setProperty("--n", digits[i]);
      });
    }
  }
  const odo = {
    total: new Odo($("totalOdo")), guess: new Odo($("guessOdo")),
    score: new Odo($("scoreOdo")), final: new Odo($("finalOdo")),
  };

  /* ---------- Sound (WebAudio, komplett synthetisch) ---------- */
  const Sound = {
    on: store.get("sound", "1") !== "0", ctx: null, last: 0,
    ensure() {
      if (!this.on) return null;
      if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
      if (this.ctx.state === "suspended") this.ctx.resume();
      return this.ctx;
    },
    tone({ f = 440, to = f, t = .08, type = "square", g = .05, delay = 0 }) {
      const c = this.ensure(); if (!c) return;
      const o = c.createOscillator(), v = c.createGain(), t0 = c.currentTime + delay;
      o.type = type; o.frequency.setValueAtTime(f, t0); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + t);
      v.gain.setValueAtTime(g, t0); v.gain.exponentialRampToValueAtTime(.0001, t0 + t);
      o.connect(v).connect(c.destination); o.start(t0); o.stop(t0 + t + .02);
    },
    noise({ t = .2, g = .2, f = 1200, delay = 0 }) {
      const c = this.ensure(); if (!c) return;
      const len = Math.floor(c.sampleRate * t), b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const s = c.createBufferSource(), fl = c.createBiquadFilter(), v = c.createGain(), t0 = c.currentTime + delay;
      s.buffer = b; fl.type = "lowpass"; fl.frequency.value = f; v.gain.value = g;
      s.connect(fl).connect(v).connect(c.destination); s.start(t0);
    },
    tick(p = 0) { const n = performance.now(); if (n - this.last < 32) return; this.last = n; this.tone({ f: 700 + p * 500, to: 500 + p * 300, t: .03, g: .035 }); },
    click() { this.tone({ f: 220, to: 90, t: .09, type: "square", g: .08 }); },
    thud() { this.tone({ f: 150, to: 38, t: .4, type: "sine", g: .4 }); this.noise({ t: .25, g: .25, f: 900 }); },
    win(n = 3) { [0, 4, 7, 12, 16].slice(0, n + 2).forEach((s, i) => this.tone({ f: 520 * Math.pow(2, s / 12), t: .22, type: "square", g: .045, delay: i * .07 })); },
    lose() { this.tone({ f: 200, to: 60, t: .5, type: "sawtooth", g: .08 }); },
    whoosh() { this.noise({ t: .35, g: .09, f: 3500 }); },
  };
  const syncSoundBtn = () => el.soundBtn.setAttribute("aria-pressed", String(Sound.on));

  /* ---------- Effekte ---------- */
  function shake(px) {
    if (reduce) return;
    document.body.style.setProperty("--sk", px);
    document.body.classList.remove("shake"); void document.body.offsetWidth; document.body.classList.add("shake");
    setTimeout(() => document.body.classList.remove("shake"), 520);
  }
  function flash(color, peak = .5, ms = 520) {
    if (reduce) return;
    el.flash.style.setProperty("--fc", color);
    el.flash.getAnimations().forEach(a => a.cancel());
    el.flash.animate([{ opacity: peak }, { opacity: 0 }], { duration: ms, easing: "cubic-bezier(.2,.7,.2,1)" });
  }
  async function wipe(mid, dur = 340) {
    if (reduce) { await mid(); return; }
    const bars = [...el.wipe.children], ease = "cubic-bezier(.75,0,.25,1)";
    el.wipe.style.visibility = "visible"; Sound.whoosh();
    await Promise.all(bars.map((b, i) => b.animate([{ transform: "translateX(-120%)" }, { transform: "translateX(0)" }], { duration: dur, delay: i * 70, easing: ease, fill: "forwards" }).finished));
    await mid();
    await Promise.all(bars.map((b, i) => b.animate([{ transform: "translateX(0)" }, { transform: "translateX(120%)" }], { duration: dur, delay: (2 - i) * 70, easing: ease, fill: "forwards" }).finished));
    bars.forEach(b => b.getAnimations().forEach(a => a.cancel()));
    el.wipe.style.visibility = "hidden";
  }

  /* Konfetti */
  const cx = el.confetti.getContext("2d");
  let parts = [], confettiRun = false;
  function sizeCanvas() {
    const d = Math.min(2, devicePixelRatio || 1);
    el.confetti.width = innerWidth * d; el.confetti.height = innerHeight * d; cx.setTransform(d, 0, 0, d, 0, 0);
  }
  addEventListener("resize", sizeCanvas); sizeCanvas();
  function burst(x, y, count, colors, power = 1) {
    if (reduce) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, v = (6 + Math.random() * 13) * power;
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 7 * power, w: 7 + Math.random() * 10, h: 4 + Math.random() * 7,
        r: Math.random() * 6, vr: (Math.random() - .5) * .5, c: colors[i % colors.length], life: 1 });
    }
    if (!confettiRun) { confettiRun = true; requestAnimationFrame(stepConfetti); }
  }
  function stepConfetti() {
    cx.clearRect(0, 0, innerWidth, innerHeight);
    parts = parts.filter(p => p.life > 0 && p.y < innerHeight + 40);
    for (const p of parts) {
      p.vy += .42; p.vx *= .985; p.vy *= .985; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life -= .004;
      cx.save(); cx.translate(p.x, p.y); cx.rotate(p.r); cx.scale(1, Math.abs(Math.cos(p.r * 1.7)) * .8 + .2);
      cx.fillStyle = p.c; cx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); cx.restore();
    }
    if (parts.length) requestAnimationFrame(stepConfetti); else { confettiRun = false; cx.clearRect(0, 0, innerWidth, innerHeight); }
  }
  const cssVar = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

  /* ---------- Deck: je Runde eine andere Seltenheitsstufe, jeder Skin nur einmal ---------- */
  const bucketOf = s => (s.k !== "gun" || s.r === "Contraband") ? "special" : s.r;
  function pickDeck(n, expensive) {
    if (expensive) {                                 // nur teure Skins: jeder Skin einmal, zufällige teure Abnutzung
      const m = new Map();
      window.SKINS.forEach((s, i) => { if (s.p >= EXP_MIN) { if (!m.has(s.key)) m.set(s.key, []); m.get(s.key).push(i); } });
      return shuffle([...m.keys()]).slice(0, n).map(k => { const vs = m.get(k); return vs[Math.random() * vs.length | 0]; });
    }
    const buckets = new Map();                       // Stufe -> Map(skin-key -> Indizes der Abnutzungsvarianten)
    window.SKINS.forEach((s, i) => {
      const b = bucketOf(s); if (!buckets.has(b)) buckets.set(b, new Map());
      const m = buckets.get(b); if (!m.has(s.key)) m.set(s.key, []); m.get(s.key).push(i);
    });
    const used = new Set(), out = [];
    let order = [];
    while (out.length < n) {
      if (!order.length) order = shuffle([...buckets.keys()]);   // jede Runde-Gruppe enthält alle Stufen
      const bk = order.pop(), m = buckets.get(bk); if (!m) continue;
      const keys = [...m.keys()].filter(k => !used.has(k));
      if (!keys.length) { buckets.delete(bk); if (!buckets.size) break; continue; }
      const key = keys[Math.random() * keys.length | 0], vs = m.get(key);
      used.add(key); out.push(vs[Math.random() * vs.length | 0]);
    }
    return shuffle(out);
  }

  /* ---------- Zustand ---------- */
  const hooks = { lock: null, next: null, brand: null };
  let deck = [], round = 0, total = 0, history = [], phase = "intro", current = null, guess = 0;
  const setPhase = p => { phase = p; document.body.dataset.phase = p; };
  const preload = s => { if (s) { const i = new Image(); i.referrerPolicy = "no-referrer"; i.src = s.img; } };
  const SCREENS = ["intro", "game", "end", "mpMenu", "lobby", "mpEnd"];
  const show = name => {
    for (const k of SCREENS) { const n = $(k); if (n) n.hidden = k !== name; }
    el.hud.hidden = name !== "game";
    window.scrollTo({ top: 0 });
  };
  const restart = (node, cls) => { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); };

  /* ---------- Skala ---------- */
  function buildTicks() {
    const marks = LO > MIN ? [[LO, "50 €"], [100, "100 €"], [200, "200 €"], [500, "500 €"], [1000, "1k €"], [MAX, "5k €"]]
      : [[MIN, "0,03"], [1, "1 €"], [10, "10 €"], [100, "100 €"], [1000, "1k €"], [MAX, "5k €"]];
    el.ticks.innerHTML = marks.map(([p, l]) => `<span style="--p:${toT(p)}">${l}</span>`).join("");
  }
  function setRange(expensive) { LO = expensive ? EXP_MIN : MIN; LN = Math.log(MAX / LO); buildTicks(); }
  buildTicks();

  let lastTickV = 500, hotTimer = 0;
  function setGuessFromSlider(fromUser) {
    const v = +el.slider.value;
    guess = snap(toPrice(v));
    el.track.style.setProperty("--g", v / STEPS);
    odo.guess.set(eur(guess), { dur: .28, fromZero: false });
    el.slider.setAttribute("aria-valuetext", eur(guess));
    if (fromUser) {
      if (Math.abs(v - lastTickV) >= 14) { lastTickV = v; Sound.tick(v / STEPS); }
      const o = $("guessOdo"); o.classList.add("hot"); clearTimeout(hotTimer); hotTimer = setTimeout(() => o.classList.remove("hot"), 120);
    }
  }

  /* ---------- Start ---------- */
  let expOn = store.get("exp", "0") === "1";
  const syncExp = () => { el.expBtn.setAttribute("aria-pressed", String(expOn)); };
  function renderIntro() {
    const pool = window.SKINS.filter(s => s.k === "gun" && s.p >= 20);
    const pick = shuffle(pool.slice()).slice(0, 3);
    el.introArt.innerHTML = pick.map(s => `<div class="art" style="--c:${s.c}"><img src="${s.img}" alt="" referrerpolicy="no-referrer" decoding="async"></div>`).join("");
    const names = shuffle([...new Set(window.SKINS.map(s => `${s.w} ${s.s}`))]).slice(0, 12);
    const run = names.map(n => `<span>${n}</span>`).join("");
    el.tapeA.innerHTML = run + run; el.tapeB.innerHTML = run + run;
    [...el.introTitle.querySelectorAll(".w")].forEach((w, i) => w.style.setProperty("--i", i));
    const b = +store.get("best", 0);
    el.bestLine.hidden = !b; $("bestNum").textContent = int(b);
    syncExp();
    show("intro"); setPhase("intro");
    if (!reduce) setTimeout(() => { if (phase === "intro") shake(9); }, 1050);
  }

  async function start() {
    if (phase !== "intro" && phase !== "end") return;
    Sound.ensure(); Sound.click();
    setPhase("busy");
    setRange(expOn);
    deck = pickDeck(ROUNDS, expOn).map(i => window.SKINS[i]);
    round = 0; total = 0; history = [];
    el.pips.innerHTML = deck.map(() => "<li></li>").join("");
    odo.total.set("0", { fromZero: false });
    await wipe(async () => { show("game"); nextRound(); });
  }

  /* ---------- Runde ---------- */
  function nextRound() { setupRound(deck[round], round, deck[round + 1]); }
  function setupRound(skin, rIdx, upcoming) {
    current = skin; setPhase("guess");
    el.roundNum.textContent = String(rIdx + 1).padStart(2, "0");
    [...el.pips.children].forEach((li, i) => li.classList.toggle("now", i === rIdx));

    el.stage.style.setProperty("--rc", current.c);
    el.ghost.textContent = current.w;
    el.ghost.style.setProperty("--gs", Math.max(80, Math.min(250, (el.stage.clientWidth * .9) / (current.w.length * .43))) + "px");
    el.weapon.textContent = current.k !== "gun" ? "★ " + current.w : current.w;
    el.rarityTag.textContent = current.k === "knife" ? "Messer" : current.k === "glove" ? "Handschuhe" : current.r;
    el.skinName.textContent = current.s;
    const wi = WEARS.indexOf(current.wear);
    [...el.wearBar.children].forEach((i, k) => { i.className = k === wi ? "on" : ""; });
    el.wearName.textContent = current.wear;

    el.fallback.hidden = true; el.fallback.textContent = current.w;
    el.img.hidden = false; el.img.classList.add("loading");
    el.img.onload = () => el.img.classList.remove("loading");
    el.img.onerror = () => { el.img.hidden = true; el.fallback.hidden = false; };
    el.img.alt = `${current.w} | ${current.s} (${current.wear})`;
    el.img.src = current.img;
    preload(upcoming);

    el.slider.disabled = false; el.slider.value = 500; lastTickV = 500;
    el.track.classList.remove("revealed");
    el.track.style.removeProperty("--tone");
    el.result.hidden = true; el.result.classList.remove("go"); el.hint.hidden = false;
    el.lockBtn.hidden = false; el.nextBtn.hidden = true;
    setGuessFromSlider(false);
    restart(el.game, "enter");
    el.slider.focus({ preventScroll: true });
  }

  /* Case-Opening-Reel */
  let reelSkip = null;
  async function runReel(actual) {
    if (reduce) return;
    const WIN = 40, N = 50;
    const base = LO > MIN ? LO : MIN * 2, rnd = () => snap(base * Math.pow(MAX / base, Math.random()));
    const prices = Array.from({ length: N }, (_, i) => i === WIN ? actual : i === WIN - 1 ? snap(actual * (.45 + Math.random() * .3)) : i === WIN + 1 ? snap(actual * (1.5 + Math.random())) : rnd());
    el.reelStrip.innerHTML = prices.map(p => `<div class="tile" style="--tc:${priceColor(p)}"><b>${eur(p)}</b></div>`).join("");
    el.reelStrip.style.transform = "translateX(0)";
    el.reelLayer.classList.remove("out"); el.reelLayer.classList.add("on");
    await raf(); await raf();
    const tiles = [...el.reelStrip.children];
    const pitch = tiles[1].offsetLeft - tiles[0].offsetLeft;
    const W = el.reelWindow.clientWidth;
    const jitter = (Math.random() - .5) * tiles[0].offsetWidth * .6;
    const endX = -(tiles[WIN].offsetLeft + tiles[WIN].offsetWidth / 2 + jitter - W / 2);
    const DUR = 4600;
    let skipped = false; reelSkip = () => { skipped = true; };
    const t0 = performance.now(); let lastIdx = -1;
    await new Promise(res => {
      const step = now => {
        const k = skipped ? 1 : Math.min(1, (now - t0) / DUR);
        const e = 1 - Math.pow(1 - k, 4.4);
        const x = endX * e;
        el.reelStrip.style.transform = `translate3d(${x}px,0,0)`;
        const idx = Math.floor((-x + W / 2 - tiles[0].offsetLeft) / pitch);
        if (idx !== lastIdx && idx >= 0 && idx < N) {
          tiles[lastIdx]?.classList.remove("hit"); tiles[idx].classList.add("hit"); lastIdx = idx;
          if (!skipped) Sound.tick(Math.min(1, e));
        }
        k < 1 ? requestAnimationFrame(step) : res();
      };
      requestAnimationFrame(step);
    });
    reelSkip = null;
    tiles.forEach(t => t.classList.remove("hit")); tiles[WIN].classList.add("win");
    Sound.thud(); shake(16); flash("#ffffff", .55, 400);
    const r = tiles[WIN].getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 2, 40, ["#f2d16b", "#ffffff", priceColor(actual)], .8);
    await sleep(1000);
    el.reelLayer.classList.add("out");
    await sleep(380);
    el.reelLayer.classList.remove("on", "out");
  }

  async function lock() {
    if (phase !== "guess") return;
    setPhase("busy");
    Sound.ensure(); Sound.click();
    const actual = current.p;
    const t = toT(guess), ta = toT(actual);
    el.slider.value = Math.round(t * STEPS); setGuessFromSlider(false);
    el.slider.disabled = true; el.lockBtn.hidden = true; el.hint.hidden = true;
    shake(5);

    await runReel(actual);

    const pts = score(guess, actual), tier = tierOf(pts), tone = `var(${tier[2]})`;
    el.track.style.setProperty("--a", ta);
    el.track.style.setProperty("--lo", Math.min(t, ta));
    el.track.style.setProperty("--hi", Math.max(t, ta));
    el.track.style.setProperty("--origin", actual > guess ? "left" : "right");
    el.track.style.setProperty("--tone", tone);
    el.flagPrice.textContent = eur(actual);
    el.track.classList.add("revealed");

    el.result.style.setProperty("--tone", tone);
    el.result.hidden = false; restart(el.result, "go");
    el.stampText.textContent = tier[1];
    odo.score.set("0", { fromZero: false });
    const diff = guess - actual, pct = Math.abs(guess / actual - 1) * 100;
    el.delta.textContent = pts === 1000 && Math.abs(diff) < 0.005 ? "Auf den Cent genau." :
      pct <= 3 ? `Nur ${eur(Math.abs(diff))} daneben.` :
      guess > actual ? (pct >= 1000 ? `Um das ${int(guess / actual)}-Fache zu hoch.` : `${eur(Math.abs(diff))} zu hoch (${Math.round(pct)} %).`) :
      `${eur(Math.abs(diff))} zu niedrig (${Math.round(100 - guess / actual * 100)} %).`;

    setPhase("reveal");
    await sleep(reduce ? 0 : 420);
    // Stempel schlägt ein
    if (pts >= 950) { Sound.win(5); } else if (pts >= 550) { Sound.win(2); } else if (pts < 100) { Sound.lose(); } else { Sound.thud(); }
    if (pts < 300) shake(pts < 100 ? 20 : 9); else shake(7);
    flash(cssVar(tier[2]), pts >= 800 ? .45 : .28, 600);
    const sr = el.stamp.getBoundingClientRect();
    if (pts >= 800) burst(sr.left + sr.width / 2, sr.top + sr.height / 2, pts >= 950 ? 160 : 90, [cssVar(tier[2]), "#f2d16b", "#ffffff", "#1b3a78"], pts >= 950 ? 1.25 : 1);
    odo.score.set(String(pts), { dur: 1.1, stagger: 110 });

    history.push({ skin: current, guess, pts });
    const pip = el.pips.children[round];
    pip.classList.remove("now"); pip.classList.add("done"); pip.style.setProperty("--c", tone);

    await sleep(reduce ? 0 : 1100);
    // Punkte fliegen in die Gesamtwertung
    total += pts;
    const from = $("scoreOdo").getBoundingClientRect(), to = el.totalBox.getBoundingClientRect();
    const landed = () => { odo.total.set(int(total), { dur: .7, stagger: 60 }); restart(el.totalBox, "pulse"); Sound.tick(1); };
    if (reduce) landed(); else {
      const f = document.createElement("div"); f.className = "fly"; f.textContent = "+" + int(pts);
      f.style.setProperty("--tone", tone); f.style.left = from.left + "px"; f.style.top = from.top + "px";
      document.body.append(f);
      const a = f.animate([{ transform: "translate(0,0) scale(1) rotate(0)" }, { transform: `translate(${to.left - from.left}px,${to.top - from.top}px) scale(.32) rotate(-12deg)` }], { duration: 800, easing: "cubic-bezier(.55,0,.2,1)" });
      Sound.whoosh();
      await a.finished.catch(() => {}); f.remove(); landed();
    }

    const last = round === ROUNDS - 1;
    el.nextText.textContent = last ? "Endergebnis" : "Nächste Runde";
    el.nextBtn.hidden = false; restart(el.nextBtn, "enter-btn");
    el.nextBtn.focus({ preventScroll: true });
  }

  async function advance() {
    if (phase !== "reveal" || el.nextBtn.hidden) return;
    setPhase("busy"); Sound.click();
    if (++round >= ROUNDS) { await wipe(async () => finish()); celebrate(); }
    else await wipe(async () => nextRound());
  }

  /* ---------- Ende ---------- */
  function badgeSvg(n) {
    const cheb = Array.from({ length: n }, (_, i) => {
      const y = 62 + (n - 1) * 5.5 - i * 11;
      return `<path d="M36 ${y + 9}L60 ${y - 5}L84 ${y + 9}" fill="none" stroke="#14213f" stroke-width="7" stroke-linejoin="miter"/>`;
    }).join("");
    return `<polygon points="60,5 109,32 109,88 60,115 11,88 11,32" fill="#f2d16b" stroke="#14213f" stroke-width="6"/>${cheb}`;
  }
  let finalRank = null;
  function finish() {
    setPhase("end");
    finalRank = RANKS.find(r => total >= r[0]);
    const prev = +store.get("best", 0), isBest = total > prev;
    if (isBest) store.set("best", total);
    el.rank.innerHTML = finalRank[1].split(" ").map(w => `<span style="white-space:nowrap">${[...w].map(c => `<span class="ch">${c}</span>`).join("")}</span>`).join(" ");
    [...el.rank.querySelectorAll(".ch")].forEach((c, i) => c.style.setProperty("--i", i));
    el.rank.setAttribute("aria-label", finalRank[1]);
    el.badge.innerHTML = badgeSvg(finalRank[2]);
    el.newBest.hidden = !(isBest && total > 0);
    odo.final.set("0", { fromZero: false });
    el.recap.innerHTML = history.map((h, i) => {
      const tier = tierOf(h.pts);
      return `<li style="--i:${i};--c:var(${tier[2]})">
        <img src="${h.skin.img}" alt="" loading="lazy" referrerpolicy="no-referrer">
        <div class="rc-name"><b>${h.skin.k !== "gun" ? "★ " : ""}${h.skin.w} | ${h.skin.s}</b><span>${eur(h.guess)} → ${eur(h.skin.p)}</span></div>
        <div class="rc-pts">${int(h.pts)}</div></li>`;
    }).join("");
    show("end"); restart(el.end, "go");
    el.againBtn.focus({ preventScroll: true });
  }
  async function celebrate() {
    await sleep(reduce ? 0 : 700);
    odo.final.set(int(total), { dur: 1.8, stagger: 140 });
    Sound.thud(); shake(12);
    await sleep(reduce ? 0 : 1500);
    Sound.win(Math.min(5, finalRank[2] - 1));
    if (total >= 3000) {
      const w = innerWidth, h = innerHeight, cols = ["#f2d16b", "#ffffff", "#2f56c0", "#46ec7f", "#ff5a3c"];
      burst(w * .25, h * .5, 70 + total / 90, cols, 1.2);
      setTimeout(() => burst(w * .75, h * .45, 70 + total / 90, cols, 1.2), 220);
      if (total >= 8000) setTimeout(() => burst(w * .5, h * .35, 160, cols, 1.5), 500);
    }
  }

  async function copyResult() {
    const sq = h => h.pts >= 800 ? "🟩" : h.pts >= 300 ? "🟨" : "🟥";
    const txt = `Skin Check · ${int(total)} / 10.000 · ${finalRank[1]}\n${history.map(sq).join("")}\n${location.href.split("#")[0]}`;
    const label = el.copyBtn.firstElementChild;
    try { await navigator.clipboard.writeText(txt); label.textContent = "Kopiert ✓"; }
    catch { label.textContent = "Kopieren nicht möglich"; }
    setTimeout(() => (label.textContent = "Ergebnis kopieren"), 2000);
  }

  /* ---------- Pointer-Effekte ---------- */
  let tiltRaf = 0;
  el.stage.addEventListener("pointermove", e => {
    if (e.pointerType === "touch" || tiltRaf) return;
    tiltRaf = requestAnimationFrame(() => {
      tiltRaf = 0;
      const r = el.stage.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      const s = el.stageImg.style;
      s.setProperty("--ry", (x * 16).toFixed(2) + "deg"); s.setProperty("--rx", (-y * 12).toFixed(2) + "deg");
      s.setProperty("--sx", (x * 28).toFixed(1)); s.setProperty("--sy", (y * 28).toFixed(1));
    });
  });
  el.stage.addEventListener("pointerleave", () => {
    const s = el.stageImg.style;
    ["--ry", "--rx", "--sx", "--sy"].forEach(k => s.removeProperty(k));
  });
  el.intro.addEventListener("pointermove", e => {
    if (reduce || e.pointerType === "touch") return;
    el.introArt.style.setProperty("--mx", (e.clientX / innerWidth - .5).toFixed(3));
    el.introArt.style.setProperty("--my", (e.clientY / innerHeight - .5).toFixed(3));
  });

  /* ---------- Events ---------- */
  el.slider.addEventListener("input", () => setGuessFromSlider(true));
  el.startBtn.addEventListener("click", start);
  el.expBtn.addEventListener("click", () => { expOn = !expOn; store.set("exp", expOn ? "1" : "0"); syncExp(); Sound.ensure(); Sound.tick(expOn ? .9 : .3); });
  $("mpBtn").addEventListener("click", () => window.SC.mp && window.SC.mp.open());
  el.lockBtn.addEventListener("click", () => (hooks.lock || lock)());
  el.nextBtn.addEventListener("click", () => (hooks.next || advance)());
  el.againBtn.addEventListener("click", start);
  el.copyBtn.addEventListener("click", copyResult);
  el.brand.addEventListener("click", () => { if (hooks.brand) return hooks.brand(); if (phase === "guess" || phase === "reveal" || phase === "end") wipe(async () => renderIntro()); });
  el.soundBtn.addEventListener("click", () => { Sound.on = !Sound.on; store.set("sound", Sound.on ? "1" : "0"); syncSoundBtn(); Sound.click(); });
  el.reelLayer.addEventListener("click", () => reelSkip && reelSkip());
  document.addEventListener("keydown", e => {
    if (reelSkip && (e.key === " " || e.key === "Enter" || e.key === "Escape")) { e.preventDefault(); reelSkip(); return; }
    if (e.key !== "Enter" || e.target.closest("button")) return;
    if (phase === "guess") { e.preventDefault(); (hooks.lock || lock)(); }
    else if (phase === "reveal") { e.preventDefault(); (hooks.next || advance)(); }
    else if (phase === "intro") { e.preventDefault(); start(); }
  });

  syncSoundBtn();
  renderIntro();

  /* ---------- Schnittstelle für den Multiplayer-Modus (mp.js) ---------- */
  window.SC = {
    el, odo, Sound, reduce, $, sleep, raf, eur, int, num, toPrice, toT, snap, score, tierOf, TIERS, cssVar, priceColor,
    shake, flash, wipe, burst, show, setPhase, restart, store, shuffle, hooks, preload, renderIntro, setGuessFromSlider,
    setupRound, runReel, pickDeck, setRange,
    get phase() { return phase; }, get current() { return current; }, get guess() { return guess; },
    mp: null,
  };
})();
