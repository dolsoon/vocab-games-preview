/* 나만의 카드 컬렉션 — 전 게임 공유 메타 레이어 (외부 의존성 0, file:// OK).
 * 사용:
 *   게임 페이지에서 <script src="../../shared/cards.js"> 로 포함 (루트 기준 base 지정)
 *   VocabCards.config({ base: "../../" });          // 이미지 경로 = 루트 기준 상대경로
 *   VocabCards.registerCatalog("boss-battle", [ {id,game,gameLabel,kind,title,image,baseRarity}, ... ]);
 *   const res = VocabCards.award({ id, game, gameLabel, kind, title, image, rarity, meta });
 *   const el  = VocabCards.renderCard(card, { size: 160, locked:false });
 *   VocabCards.renderAlbum(container, { game: "boss-battle" });   // game 생략 시 전체
 * 카드 = { id, game, gameLabel, kind, title, image(루트상대), rarity, count, earnedAt, meta }
 */
(function (global) {
  "use strict";
  var STORE = "vocabcards.v1";
  var CATALOG = "vocabcards.catalog.v1";
  var BASE = "";

  var RARITIES = [
    { key: "common",    label: "커먼",      rank: 0, color: "#9fb0cc", holo: false },
    { key: "rare",      label: "레어",      rank: 1, color: "#5b8cff", holo: false },
    { key: "epic",      label: "에픽",      rank: 2, color: "#7c5cff", holo: true  },
    { key: "legendary", label: "레전더리",  rank: 3, color: "#ffcc66", holo: true  },
  ];
  function rar(key) { return RARITIES.find(function (r) { return r.key === key; }) || RARITIES[0]; }
  function rank(key) { return rar(key).rank; }

  function read(k, def) { try { return JSON.parse(localStorage.getItem(k)) || def; } catch (e) { return def; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  function getCollection() { return read(STORE, {}); }            // { id: card }
  function getCatalog() { return read(CATALOG, {}); }             // { game: [cardDef] }

  /* 성장·성취 점수(0..1) → 희귀도. 첫 획득은 최소 rare로 끌어올려 "처음"을 특별하게.
     improved(이전의 나 대비 성장) 시 한 단계 상승 → 형평성(성장 보상). */
  function rarityFromScore(score, opts) {
    opts = opts || {};
    var idx = score >= 0.85 ? 3 : score >= 0.6 ? 2 : score >= 0.3 ? 1 : 0;
    if (opts.first && idx < 1) idx = 1;       // 첫 획득 = 최소 레어
    if (opts.improved) idx = Math.min(3, idx + 1); // 성장하면 한 단계 업
    return RARITIES[idx].key;
  }

  /* 카드 획득. 같은 id면 count++; 더 높은 희귀도면 업그레이드.
     return { card, isNew, upgraded } */
  function award(input) {
    if (!input || !input.id) return null;
    var col = getCollection();
    var prev = col[input.id];
    var isNew = !prev, upgraded = false;
    var card = prev || {
      id: input.id, game: input.game, gameLabel: input.gameLabel || input.game,
      kind: input.kind || "card", title: input.title || input.id,
      image: input.image || "", rarity: input.rarity || "common",
      count: 0, earnedAt: input.earnedAt || nowISO(), meta: input.meta || {}
    };
    // 메타·이미지·제목 최신화
    card.title = input.title || card.title;
    card.image = input.image || card.image;
    card.gameLabel = input.gameLabel || card.gameLabel;
    if (input.meta) card.meta = Object.assign({}, card.meta, input.meta);
    if (input.rarity && rank(input.rarity) > rank(card.rarity)) { card.rarity = input.rarity; upgraded = true; }
    card.count = (card.count || 0) + 1;
    card.lastAt = nowISO();
    col[input.id] = card;
    write(STORE, col);
    try { enqueueEarn(input, card); flushEarn(); } catch (e) {}  // 허브(익명 계정)로 적립 동기화
    return { card: card, isNew: isNew, upgraded: upgraded };
  }

  function nowISO() { try { return new Date().toISOString(); } catch (e) { return ""; } }

  function registerCatalog(game, defs) {
    var cat = getCatalog(); cat[game] = defs || []; write(CATALOG, cat);
  }

  function config(o) { if (o && typeof o.base === "string") BASE = o.base; injectStyles(); }
  function resolveImg(src) { if (!src) return ""; if (/^(https?:|data:|\/)/.test(src)) return src; return BASE + src; }

  var stylesInjected = false;
  function injectStyles() {
    if (stylesInjected || typeof document === "undefined") return; stylesInjected = true;
    var css =
      ".vc-card{position:relative;border-radius:14px;overflow:hidden;background:#0b0f1a;border:3px solid var(--vc-c,#9fb0cc);box-shadow:0 6px 16px rgba(0,0,0,.4);}" +
      ".vc-card .vc-img{width:100%;aspect-ratio:1/1;object-fit:cover;display:block;image-rendering:auto;}" +
      ".vc-card.vc-locked .vc-img{filter:brightness(.18) grayscale(1);}" +
      ".vc-card .vc-meta{padding:7px 9px;font-family:-apple-system,'Apple SD Gothic Neo','Pretendard',sans-serif;}" +
      ".vc-card .vc-title{font-weight:700;font-size:.92rem;color:#eaf0fb;}" +
      ".vc-card .vc-rar{font-size:.72rem;font-weight:700;color:var(--vc-c,#9fb0cc);}" +
      ".vc-card .vc-count{position:absolute;top:6px;left:6px;background:rgba(11,15,26,.85);color:#eaf0fb;border-radius:999px;font-size:.72rem;padding:1px 7px;border:1px solid #33405c;}" +
      ".vc-card.vc-locked .vc-title{color:#6b7a96;}.vc-card.vc-locked .vc-q{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:2.4rem;color:#445e7a;}" +
      ".vc-card.vc-holo::after{content:'';position:absolute;inset:0;pointer-events:none;background:linear-gradient(120deg,transparent 30%,rgba(255,255,255,.28) 48%,transparent 66%);background-size:250% 250%;animation:vcHolo 3.2s linear infinite;mix-blend-mode:screen;}" +
      ".vc-card.vc-new{animation:vcPop .5s cubic-bezier(.2,1.4,.4,1);}" +
      "@keyframes vcHolo{0%{background-position:120% 0}100%{background-position:-40% 0}}" +
      "@keyframes vcPop{0%{transform:scale(.7);opacity:0}100%{transform:scale(1);opacity:1}}" +
      ".vc-album{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:14px;}" +
      ".vc-album h3{grid-column:1/-1;margin:14px 0 2px;color:#eaf0fb;font-size:1.05rem;}" +
      "@media(prefers-reduced-motion:reduce){.vc-card.vc-holo::after,.vc-card.vc-new{animation:none}}";
    var s = document.createElement("style"); s.textContent = css; document.head.appendChild(s);
  }

  function renderCard(card, opts) {
    opts = opts || {}; injectStyles();
    var R = rar(card.rarity);
    var el = document.createElement(opts.locked ? "div" : "div");
    el.className = "vc-card" + (R.holo && !opts.locked ? " vc-holo" : "") + (opts.locked ? " vc-locked" : "") + (opts.isNew ? " vc-new" : "");
    el.style.setProperty("--vc-c", R.color);
    if (opts.size) el.style.maxWidth = opts.size + "px";
    var imgSrc = resolveImg(card.image);
    el.innerHTML =
      (opts.locked ? '<div class="vc-q">？</div>' : "") +
      (card.count > 1 && !opts.locked ? '<div class="vc-count">×' + card.count + "</div>" : "") +
      '<img class="vc-img" alt="" loading="lazy" src="' + (opts.locked ? "" : imgSrc) + '">' +
      '<div class="vc-meta"><div class="vc-title">' + (opts.locked ? "？？？" : esc(card.title)) +
      '</div><div class="vc-rar">' + (opts.locked ? "미획득" : R.label + (card.gameLabel ? " · " + esc(card.gameLabel) : "")) + "</div></div>";
    return el;
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]; }); }

  /* 앨범 렌더: 수집 카드 + (카탈로그 있으면) 빈 슬롯. game 지정 시 그 게임만. */
  function renderAlbum(container, opts) {
    opts = opts || {}; injectStyles();
    if (typeof container === "string") container = document.querySelector(container);
    if (!container) return;
    var col = getCollection(), cat = getCatalog();
    var games = opts.game ? [opts.game] : uniqueGames(col, cat);
    container.innerHTML = "";
    games.forEach(function (g) {
      var defs = cat[g] || [];
      var owned = Object.values(col).filter(function (c) { return c.game === g; });
      var label = (owned[0] && owned[0].gameLabel) || (defs[0] && defs[0].gameLabel) || g;
      var grid = document.createElement("div"); grid.className = "vc-album";
      grid.innerHTML = "<h3>" + esc(label) + " · " + owned.length + (defs.length ? "/" + defs.length : "") + "</h3>";
      var ownedIds = {}; owned.forEach(function (c) { ownedIds[c.id] = c; });
      var list = defs.length ? defs.map(function (d) { return ownedIds[d.id] || Object.assign({ locked: true }, d); })
                             : owned;
      list.forEach(function (c) { grid.appendChild(renderCard(c, { locked: !!c.locked })); });
      container.appendChild(grid);
    });
    if (!games.length) container.innerHTML = '<p style="color:#9fb0cc">아직 모은 카드가 없어요. 게임을 플레이하면 카드가 모여요!</p>';
  }
  function uniqueGames(col, cat) {
    var set = {}; Object.values(col).forEach(function (c) { set[c.game] = 1; }); Object.keys(cat).forEach(function (g) { set[g] = 1; });
    return Object.keys(set);
  }

  /* ===== 허브 동기화(earn-event) — 익명 계정으로 카드 적립을 올려보낸다 =====
     게임을 허브에서 열면 URL `?t=<token>&hub=<base>`로 토큰이 전달된다(브릿지).
     토큰이 없으면 로컬에만 쌓이고, 다음에 토큰이 생기면 큐가 flush된다(점진적 향상).
     멱등: 각 적립에 고유 nonce를 붙여 서버가 중복을 무시 → 재전송도 안전. */
  var QKEY = "vocabcards.earnqueue.v1";
  var HUB_TOKEN_KEY = "vocabcards.hub.token.v1";
  var HUB_BASE_KEY = "vocabcards.hub.base.v1";
  var flushing = false;

  function hubToken() { try { return localStorage.getItem(HUB_TOKEN_KEY); } catch (e) { return null; } }
  function hubBase() { try { return localStorage.getItem(HUB_BASE_KEY) || ""; } catch (e) { return ""; } }

  function initHub() {
    try {
      var p = new URLSearchParams(location.search);
      var t = p.get("t"), base = p.get("hub");
      if (t) localStorage.setItem(HUB_TOKEN_KEY, t);
      if (base) localStorage.setItem(HUB_BASE_KEY, base.replace(/\/+$/, ""));
    } catch (e) {}
    flushEarn();
  }

  function randNonce() {
    return "n_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 10);
  }

  function enqueueEarn(input, card) {
    var q = read(QKEY, []);
    q.push({
      nonce: randNonce(),
      cardId: input.id,
      gameId: input.game,
      kind: input.kind || "card",
      title: (card && card.title) || input.title || input.id,
      image: (card && card.image) || input.image || "",
      rarity: (card && card.rarity) || input.rarity || "common",
      growth: (input.meta && typeof input.meta.growth === "number") ? input.meta.growth : undefined,
      meta: input.meta || undefined
    });
    if (q.length > 200) q = q.slice(-200);   // 폭주 방지 상한
    write(QKEY, q);
  }

  function flushEarn() {
    if (flushing) return;
    var token = hubToken(), base = hubBase();
    if (!token || typeof fetch === "undefined") return;
    var q = read(QKEY, []);
    if (!q.length) return;
    flushing = true;
    var batch = q.slice(0, 50);
    fetch(base + "/api/earn", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
      body: JSON.stringify({ events: batch }),
      keepalive: true
    }).then(function (r) {
      flushing = false;
      if (r.ok) {
        var rest = read(QKEY, []).slice(batch.length); // 보낸 batch만 앞에서 제거(FIFO)
        write(QKEY, rest);
        if (rest.length) flushEarn();
      }
    }).catch(function () { flushing = false; });   // 실패 시 큐 유지 → 다음 기회에 재시도
  }

  /* 익명 연구 데이터(세션 단위) 적재. 토큰 있을 때만. */
  function postResult(gameId, payload) {
    var token = hubToken(), base = hubBase();
    if (!token || typeof fetch === "undefined") return;
    try {
      fetch(base + "/api/result", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
        body: JSON.stringify(Object.assign({ gameId: gameId }, payload || {})),
        keepalive: true
      }).catch(function () {});
    } catch (e) {}
  }

  global.VocabCards = {
    RARITIES: RARITIES, config: config, award: award, registerCatalog: registerCatalog,
    rarityFromScore: rarityFromScore, getCollection: getCollection, getCatalog: getCatalog,
    renderCard: renderCard, renderAlbum: renderAlbum, injectStyles: injectStyles,
    initHub: initHub, flushEarn: flushEarn, hubToken: hubToken, postResult: postResult
  };
  if (typeof window !== "undefined") { try { initHub(); } catch (e) {} }  // 페이지 로드 시 브릿지 토큰 수신 + 큐 flush
})(typeof window !== "undefined" ? window : this);
