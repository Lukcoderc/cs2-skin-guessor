(() => {
  "use strict";

  const MIN = 0.05, MAX = 5000, STEPS = 1000, ROUNDS = 10, K = 2.2;
  const LN = Math.log(MAX / MIN);
  const $ = id => document.getElementById(id);
  const el = {
    intro: $("intro"), game: $("game"), end: $("end"), hud: $("hud"),
    pips: $("pips"), roundNum: $("roundNum"), totalNum: $("totalNum"),
    startBtn: $("startBtn"), bestLine: $("bestLine"), bestNum: $("bestNum"), introArt: $("introArt"),
    stage: $("stage"), img: $("skinImg"), fallback: $("imgFallback"),
    weapon: $("weapon"), skinName: $("skinName"), rarityName: $("rarityName"), wearChip: $("wearChip"),
    guessVal: $("guessVal"), actualVal: $("actualVal"), actualBox: $("actualBox"),
    track: $("track"), slider: $("slider"), ticks: $("ticks"),
    hint: $("hint"), result: $("result"), scoreNum: $("scoreNum"), tier: $("tier"), delta: $("delta"),
    lockBtn: $("lockBtn"), nextBtn: $("nextBtn"),
    rank: $("rank"), finalScore: $("finalScore"), newBest: $("newBest"), recap: $("recap"),
    againBtn: $("againBtn"), copyBtn: $("copyBtn"), brand: $("brand"),
  };

  /* ---------- Helfer ---------- */
  const eur = p => new Intl.NumberFormat("de-DE", {
    style: "currency", currency: "EUR",
    minimumFractionDigits: p < 100 ? 2 : 0, maximumFractionDigits: p < 100 ? 2 : 0,
  }).format(p);
  const int = n => new Intl.NumberFormat("de-DE").format(Math.round(n));
  const toPrice = v => MIN * Math.pow(MAX / MIN, v / STEPS);
  const toT = p => Math.min(1, Math.max(0, Math.log(p / MIN) / LN));
  const snap = p => {
    const s = p < 1 ? 0.01 : p < 10 ? 0.05 : p < 100 ? 0.5 : p < 1000 ? 5 : 10;
    return Math.max(MIN, Math.round(p / s) * s);
  };
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const score = (g, a) => Math.abs(g / a - 1) <= 0.03 ? 1000 : Math.round(1000 * Math.exp(-K * Math.abs(Math.log(g / a))));

  const TIERS = [
    [950, "Volltreffer", "--good"], [800, "Sehr nah dran", "--good"], [550, "Nah dran", "--mid"],
    [300, "Geht so", "--mid"], [100, "Weit weg", "--bad"], [0, "Komplett daneben", "--bad"],
  ];
  const tierOf = s => TIERS.find(t => s >= t[0]);
  const RANKS = [
    [8500, "Markt-Orakel"], [7000, "Inventar-Profi"], [5200, "Erfahrener Trader"],
    [3500, "Case-Opener"], [1800, "Skin-Neuling"], [0, "Noch nie getradet?"],
  ];

  const store = {
    get best() { try { return +localStorage.getItem("skincheck.best") || 0; } catch { return 0; } },
    set best(v) { try { localStorage.setItem("skincheck.best", v); } catch {} },
  };

  /* ---------- Zustand ---------- */
  let deck = [], round = 0, total = 0, history = [], phase = "intro", current = null, guess = 0;

  const show = name => {
    for (const k of ["intro", "game", "end"]) el[k].hidden = k !== name;
    el.hud.hidden = name !== "game";
    const s = el[name]; s.style.animation = "none"; void s.offsetWidth; s.style.animation = "";
    window.scrollTo({ top: 0 });
  };

  const preload = s => { if (s) { const i = new Image(); i.referrerPolicy = "no-referrer"; i.src = s.img; } };

  function countUp(node, to, ms, format = int) {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || ms <= 0) { node.textContent = format(to); return; }
    const t0 = performance.now();
    const tick = now => {
      const k = Math.min(1, (now - t0) / ms);
      node.textContent = format(to * (1 - Math.pow(1 - k, 4)));
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /* ---------- Skala ---------- */
  function buildTicks() {
    const marks = [[MIN, eur(MIN)], [1, "1 €"], [10, "10 €"], [100, "100 €"], [1000, "1k €"], [MAX, "5k €"]];
    el.ticks.innerHTML = marks.map(([p, l]) => `<span style="--p:${toT(p)}">${l}</span>`).join("");
  }

  function setGuessFromSlider() {
    guess = snap(toPrice(+el.slider.value));
    const t = +el.slider.value / STEPS;
    el.track.style.setProperty("--g", t);
    el.guessVal.textContent = eur(guess);
    el.slider.setAttribute("aria-valuetext", eur(guess));
  }

  /* ---------- Start ---------- */
  function renderIntro() {
    const pick = shuffle(window.SKINS.filter(s => !s.knife && s.p >= 20)).slice(0, 3);
    el.introArt.innerHTML = pick.map(s => `<div class="art" style="--c:${s.c}"><img src="${s.img}" alt="" referrerpolicy="no-referrer" decoding="async"></div>`).join("");
    const b = store.best;
    el.bestLine.hidden = !b; el.bestNum.textContent = int(b);
    show("intro"); phase = "intro";
  }

  function start() {
    deck = shuffle(window.SKINS.slice()).slice(0, ROUNDS);
    round = 0; total = 0; history = [];
    el.pips.innerHTML = deck.map(() => "<li></li>").join("");
    el.totalNum.textContent = "0";
    show("game");
    nextRound();
  }

  /* ---------- Runde ---------- */
  function nextRound() {
    current = deck[round]; phase = "guess";
    el.roundNum.textContent = round + 1;
    [...el.pips.children].forEach((li, i) => { li.classList.toggle("now", i === round); });

    const st = el.stage;
    st.style.setProperty("--rc", current.c);
    el.weapon.textContent = current.knife ? "★ " + current.w : current.w;
    el.skinName.textContent = current.s;
    el.rarityName.textContent = current.knife ? "Messer" : current.r;
    el.wearChip.textContent = current.wear;

    el.fallback.hidden = true; el.fallback.textContent = current.w;
    el.img.hidden = false; el.img.classList.add("loading");
    el.img.onload = () => el.img.classList.remove("loading");
    el.img.onerror = () => { el.img.hidden = true; el.fallback.hidden = false; };
    el.img.alt = `${current.w} | ${current.s} (${current.wear})`;
    el.img.src = current.img;
    preload(deck[round + 1]);

    el.slider.disabled = false; el.slider.value = 500;
    el.track.classList.remove("revealed");
    el.track.style.removeProperty("--tone");
    el.actualBox.classList.remove("show");
    el.actualVal.textContent = "???";
    el.result.hidden = true; el.hint.hidden = false;
    el.lockBtn.hidden = false; el.nextBtn.hidden = true;
    setGuessFromSlider();
    el.slider.focus({ preventScroll: true });
  }

  function lock() {
    if (phase !== "guess") return;
    phase = "reveal";
    const actual = current.p;
    const t = toT(guess), ta = toT(actual);
    const pts = score(guess, actual);
    const tier = tierOf(pts);

    el.slider.value = Math.round(t * STEPS);
    setGuessFromSlider();
    el.slider.disabled = true;
    el.track.style.setProperty("--a", ta);
    el.track.style.setProperty("--lo", Math.min(t, ta));
    el.track.style.setProperty("--hi", Math.max(t, ta));
    el.track.style.setProperty("--tone", `var(${tier[2]})`);
    el.track.classList.add("revealed");

    el.actualBox.classList.add("show");
    const fmtActual = v => eur(actual < 100 ? Math.round(v * 100) / 100 : Math.round(v));
    countUp(el.actualVal, actual, 900, fmtActual);

    el.hint.hidden = true; el.result.hidden = false;
    el.result.style.setProperty("--tone", `var(${tier[2]})`);
    el.result.querySelector(".score").style.setProperty("--tone", `var(${tier[2]})`);
    el.scoreNum.textContent = "0";
    countUp(el.scoreNum, pts, 900);
    el.tier.textContent = tier[1];

    const diff = guess - actual, pct = Math.abs(guess / actual - 1) * 100;
    el.delta.textContent = pts === 1000 && Math.abs(diff) < 0.005 ? "Auf den Cent genau." :
      pct <= 3 ? `Nur ${eur(Math.abs(diff))} daneben.` :
      guess > actual ? `Du lagst ${eur(Math.abs(diff))} (${Math.round(pct)} %) zu hoch.` :
      `Du lagst ${eur(Math.abs(diff))} (${Math.round(100 - guess / actual * 100)} %) zu niedrig.`;

    total += pts;
    history.push({ skin: current, guess, pts });
    countUp(el.totalNum, total, 900);
    const pip = el.pips.children[round];
    pip.classList.remove("now"); pip.classList.add("done"); pip.style.setProperty("--c", `var(${tier[2]})`);

    const last = round === ROUNDS - 1;
    el.nextBtn.firstChild.textContent = last ? "Ergebnis ansehen " : "Nächste Runde ";
    el.lockBtn.hidden = true; el.nextBtn.hidden = false;
    el.nextBtn.focus({ preventScroll: true });
  }

  function advance() {
    if (phase !== "reveal") return;
    if (++round >= ROUNDS) return finish();
    nextRound();
  }

  /* ---------- Ende ---------- */
  function finish() {
    phase = "end";
    const rank = RANKS.find(r => total >= r[0])[1];
    const prev = store.best, isBest = total > prev;
    if (isBest) store.best = total;
    el.rank.textContent = rank;
    el.newBest.hidden = !(isBest && total > 0);
    el.finalScore.textContent = "0";
    el.recap.innerHTML = history.map((h, i) => {
      const tier = tierOf(h.pts);
      return `<li style="--i:${i};--c:var(${tier[2]})">
        <img src="${h.skin.img}" alt="" loading="lazy" referrerpolicy="no-referrer">
        <div class="rc-name"><b>${h.skin.knife ? "★ " : ""}${h.skin.w} | ${h.skin.s}</b>
          <span>${eur(h.guess)}<i class="arrow">→</i>${eur(h.skin.p)}</span></div>
        <div class="rc-pts">${int(h.pts)}</div></li>`;
    }).join("");
    show("end");
    countUp(el.finalScore, total, 1400);
    el.againBtn.focus({ preventScroll: true });
  }

  async function copyResult() {
    const sq = h => h.pts >= 800 ? "🟩" : h.pts >= 300 ? "🟨" : "🟥";
    const txt = `Skin Check · ${int(total)} / 10.000\n${history.map(sq).join("")}\n${location.href.split("#")[0]}`;
    try { await navigator.clipboard.writeText(txt); el.copyBtn.textContent = "Kopiert ✓"; }
    catch { el.copyBtn.textContent = "Kopieren nicht möglich"; }
    setTimeout(() => (el.copyBtn.textContent = "Ergebnis kopieren"), 2000);
  }

  /* ---------- Events ---------- */
  el.slider.addEventListener("input", setGuessFromSlider);
  el.startBtn.addEventListener("click", start);
  el.lockBtn.addEventListener("click", lock);
  el.nextBtn.addEventListener("click", advance);
  el.againBtn.addEventListener("click", start);
  el.copyBtn.addEventListener("click", copyResult);
  el.brand.addEventListener("click", () => { if (phase !== "intro") renderIntro(); });
  document.addEventListener("keydown", e => {
    if (e.key !== "Enter" || e.target.closest("button")) return;
    if (phase === "guess") { e.preventDefault(); lock(); }
    else if (phase === "reveal") { e.preventDefault(); advance(); }
    else if (phase === "intro") { e.preventDefault(); start(); }
  });

  buildTicks();
  renderIntro();
})();
