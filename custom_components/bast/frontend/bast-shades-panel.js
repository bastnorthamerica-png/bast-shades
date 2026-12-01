/*
 * BAST Shades panel for Home Assistant.
 * One screen for every shade and blind in the home (BAST, Bond, Tuya, Somfy, Zigbee, Matter...).
 * No build step, no dependencies.
 */

const ORANGE = "#E87632";
const F_OPEN = 1, F_CLOSE = 2, F_SET_POS = 4, F_STOP = 8;

const ICONS = {
  up: "M7.41,15.41L12,10.83L16.59,15.41L18,14L12,8L6,14L7.41,15.41Z",
  down: "M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z",
  stop: "M7,7H17V17H7V7Z",
  menu: "M3,6H21V8H3V6M3,11H21V13H3V11M3,16H21V18H3V16Z",
  half: "M3,4H21V7H3V4M5,8H19V12H5V8M3,13H21V14H3V13Z",
  allUp: "M7.41,18.41L12,13.83L16.59,18.41L18,17L12,11L6,17L7.41,18.41M7.41,12.41L12,7.83L16.59,12.41L18,11L12,5L6,11L7.41,12.41Z",
  allDown: "M16.59,5.59L12,10.17L7.41,5.59L6,7L12,13L18,7L16.59,5.59M16.59,11.59L12,16.17L7.41,11.59L6,13L12,19L18,13L16.59,11.59Z",
};

const svgIcon = (path, size = 22) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path fill="currentColor" d="${path}"/></svg>`;

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

class BastShadesPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._room = "all";
    this._sig = "";
    this._dragging = null;
    this._clock = null;
  }

  set panel(p) {
    this._panel = p;
    this._render(true);
  }

  set narrow(n) {
    this._narrow = n;
    this._render(true);
  }

  set hass(h) {
    this._hass = h;
    this._render(false);
  }

  connectedCallback() {
    this._clock = setInterval(() => this._tickClock(), 15000);
  }

  disconnectedCallback() {
    clearInterval(this._clock);
  }

  get _config() {
    return (this._panel && this._panel.config) || {};
  }

  /* ---------- data ---------- */

  _shades() {
    const h = this._hass;
    if (!h) return [];
    const cfg = this._config;
    const exclude = new Set(cfg.exclude || []);
    const ents = h.entities || {};
    const devs = h.devices || {};
    const areas = h.areas || {};
    const out = [];
    for (const [id, st] of Object.entries(h.states)) {
      if (!id.startsWith("cover.") || exclude.has(id)) continue;
      const reg = ents[id];
      if (reg && (reg.hidden || reg.hidden_by || reg.disabled_by || reg.entity_category)) continue;
      const dev = reg && reg.device_id ? devs[reg.device_id] : undefined;
      const manu = (dev && dev.manufacturer) || "";
      const isBast = /bast/i.test(manu) || /bast/i.test((dev && dev.model) || "");
      if (cfg.only_bast && !isBast) continue;
      const areaId = (reg && reg.area_id) || (dev && dev.area_id) || null;
      const area = areaId && areas[areaId] ? areas[areaId].name : "Other";
      out.push({
        id,
        st,
        name: st.attributes.friendly_name || id,
        area,
        isBast,
        brand: manu,
      });
    }
    out.sort((a, b) => a.area.localeCompare(b.area) || a.name.localeCompare(b.name));
    return out;
  }

  _filtered(all) {
    return this._room === "all" ? all : all.filter((s) => s.area === this._room);
  }

  _call(service, ids, data = {}) {
    if (!ids.length) return;
    this._hass.callService("cover", service, { entity_id: ids, ...data });
  }

  /* ---------- render ---------- */

  _render(force) {
    if (!this._hass) return;
    const all = this._shades();
    const sig =
      this._room +
      "|" +
      (this._narrow ? 1 : 0) +
      "|" +
      all.map((s) => `${s.id}:${s.st.state}:${s.st.attributes.current_position}:${s.area}:${s.name}`).join(";");
    if (!force && sig === this._sig) return;
    if (this._dragging) return; // never redraw under a finger
    this._sig = sig;

    const rooms = [...new Set(all.map((s) => s.area))];
    if (this._room !== "all" && !rooms.includes(this._room)) this._room = "all";
    const list = this._filtered(all);
    const open = list.filter((s) => s.st.state === "open" || s.st.state === "opening").length;
    const offline = list.filter((s) => s.st.state === "unavailable").length;
    const title = this._config.title || "BAST Shades";

    this.shadowRoot.innerHTML = `
      <style>${STYLE}</style>
      <div class="bg"></div>
      <div class="wrap">
        <header>
          ${this._narrow ? `<button class="menu" data-act="menu" aria-label="Menu">${svgIcon(ICONS.menu)}</button>` : ""}
          <div class="brand"><span class="word">BAST</span><span class="reg">\u00AE</span></div>
          <div class="ttl">${esc(title)}</div>
          <div class="spacer"></div>
          <div class="clock"><div class="time" id="time"></div><div class="date" id="date"></div></div>
        </header>

        <section class="hero">
          <div class="hello">
            <div class="h1">${this._greeting()}</div>
            <div class="sub">${list.length} shade${list.length === 1 ? "" : "s"} \u00B7 ${open} open${
      offline ? ` \u00B7 <span class="bad">${offline} offline</span>` : ` \u00B7 <span class="ok">all online</span>`
    }</div>
          </div>
          <div class="scenes">
            <button class="scene s-open" data-act="scene" data-svc="open_cover">${svgIcon(ICONS.allUp)}<span>Open all</span></button>
            <button class="scene s-half" data-act="scene" data-svc="half">${svgIcon(ICONS.half)}<span>50%</span></button>
            <button class="scene s-stop" data-act="scene" data-svc="stop_cover">${svgIcon(ICONS.stop)}<span>Stop</span></button>
            <button class="scene s-close" data-act="scene" data-svc="close_cover">${svgIcon(ICONS.allDown)}<span>Close all</span></button>
          </div>
        </section>

        <nav class="rooms">
          <button class="chip ${this._room === "all" ? "on" : ""}" data-act="room" data-room="all">All <b>${all.length}</b></button>
          ${rooms
            .map(
              (r) =>
                `<button class="chip ${this._room === r ? "on" : ""}" data-act="room" data-room="${esc(r)}">${esc(r)} <b>${
                  all.filter((s) => s.area === r).length
                }</b></button>`
            )
            .join("")}
        </nav>

        <main class="grid">
          ${list.length ? list.map((s) => this._card(s)).join("") : `<div class="empty">No shades found in this home yet.</div>`}
        </main>
        <footer>BAST\u00AE Motorized Blinds \u00B7 Designed &amp; Serviced in Canada</footer>
      </div>`;
    this._tickClock();
    this._bind();
  }

  _card(s) {
    const a = s.st.attributes;
    const f = a.supported_features || 0;
    const state = s.st.state;
    const assumed = a.assumed_state === true;
    const pos = typeof a.current_position === "number" ? a.current_position : state === "closed" ? 0 : state === "open" ? 100 : null;
    const unavailable = state === "unavailable";
    const moving = state === "opening" || state === "closing";
    const canPos = !!(f & F_SET_POS) && !unavailable;
    const stateTxt = unavailable
      ? "Offline"
      : state === "unknown"
      ? pos !== null
        ? `${pos}%`
        : "Ready"
      : `${state.charAt(0).toUpperCase() + state.slice(1)}${pos !== null && !moving ? ` \u00B7 ${pos}%` : ""}`;
    const dis = (cond) => (unavailable || (!assumed && cond) ? "disabled" : "");
    const fill = pos === null ? 50 : 100 - pos; // fabric covering the window
    return `
      <article class="card ${unavailable ? "off" : ""} ${moving ? "moving" : ""}" data-id="${s.id}">
        <div class="top" data-act="info" data-id="${s.id}">
          <div class="win"><div class="fabric" style="height:${fill}%"></div><div class="bar"></div></div>
          <div class="meta">
            <div class="name">${esc(s.name)}</div>
            <div class="state">${esc(stateTxt)}</div>
            <div class="tags"><span class="tag">${esc(s.area)}</span>${s.isBast ? `<span class="tag bast">BAST</span>` : ""}</div>
          </div>
        </div>
        ${
          canPos
            ? `<div class="slider" data-id="${s.id}"><div class="track"><div class="val" style="width:${pos ?? 0}%"></div></div><div class="pct">${
                pos ?? "\u2013"
              }%</div></div>`
            : ""
        }
        <div class="btns">
          ${f & F_OPEN || !f ? `<button data-act="svc" data-svc="open_cover" data-id="${s.id}" ${dis(state === "open" && pos === 100)} aria-label="Open">${svgIcon(ICONS.up)}</button>` : ""}
          ${f & F_STOP || !f ? `<button data-act="svc" data-svc="stop_cover" data-id="${s.id}" ${unavailable ? "disabled" : ""} aria-label="Stop">${svgIcon(ICONS.stop, 18)}</button>` : ""}
          ${f & F_CLOSE || !f ? `<button data-act="svc" data-svc="close_cover" data-id="${s.id}" ${dis(state === "closed")} aria-label="Close">${svgIcon(ICONS.down)}</button>` : ""}
        </div>
      </article>`;
  }

  _greeting() {
    const hr = new Date().getHours();
    const who = (this._hass.user && this._hass.user.name) || "";
    const g = hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening";
    return `${g}${who ? `, ${esc(who)}` : ""}`;
  }

  _tickClock() {
    const t = this.shadowRoot && this.shadowRoot.getElementById("time");
    if (!t) return;
    const now = new Date();
    const lang = (this._hass && this._hass.locale && this._hass.locale.language) || undefined;
    t.textContent = now.toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" });
    this.shadowRoot.getElementById("date").textContent = now.toLocaleDateString(lang, {
      weekday: "long",
      month: "long",
      day: "numeric",
    });
  }

  /* ---------- events ---------- */

  _bind() {
    const root = this.shadowRoot;
    root.querySelectorAll("[data-act]").forEach((el) => {
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const act = el.dataset.act;
        const ids = this._filtered(this._shades())
          .filter((s) => s.st.state !== "unavailable")
          .map((s) => s.id);
        if (act === "menu") this.dispatchEvent(new Event("hass-toggle-menu", { bubbles: true, composed: true }));
        else if (act === "room") {
          this._room = el.dataset.room;
          this._render(true);
        } else if (act === "scene") {
          if (el.dataset.svc === "half") {
            const posIds = this._filtered(this._shades())
              .filter((s) => (s.st.attributes.supported_features || 0) & F_SET_POS)
              .map((s) => s.id);
            this._call("set_cover_position", posIds, { position: 50 });
          } else this._call(el.dataset.svc, ids);
          this._pulse(el);
        } else if (act === "svc") {
          this._call(el.dataset.svc, [el.dataset.id]);
          this._pulse(el);
        } else if (act === "info") {
          this.dispatchEvent(
            new CustomEvent("hass-more-info", { detail: { entityId: el.dataset.id }, bubbles: true, composed: true })
          );
        }
      });
    });

    root.querySelectorAll(".slider").forEach((sl) => {
      const track = sl.querySelector(".track");
      const val = sl.querySelector(".val");
      const pct = sl.querySelector(".pct");
      const at = (ev) => {
        const r = track.getBoundingClientRect();
        return Math.round(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)) * 100);
      };
      track.addEventListener("pointerdown", (ev) => {
        this._dragging = sl.dataset.id;
        track.setPointerCapture(ev.pointerId);
        const p = at(ev);
        val.style.width = p + "%";
        pct.textContent = p + "%";
      });
      track.addEventListener("pointermove", (ev) => {
        if (this._dragging !== sl.dataset.id) return;
        const p = at(ev);
        val.style.width = p + "%";
        pct.textContent = p + "%";
      });
      const end = (ev) => {
        if (this._dragging !== sl.dataset.id) return;
        this._dragging = null;
        this._call("set_cover_position", [sl.dataset.id], { position: at(ev) });
      };
      track.addEventListener("pointerup", end);
      track.addEventListener("pointercancel", () => (this._dragging = null));
    });
  }

  _pulse(el) {
    el.classList.remove("hit");
    void el.offsetWidth;
    el.classList.add("hit");
  }
}

const STYLE = `
:host { display:block; min-height:100vh; color:#fff; font-family: "Segoe UI", Roboto, Helvetica, Arial, sans-serif; background:#040404; position:relative; overflow-x:hidden; }
.bg { position:fixed; inset:0; pointer-events:none;
  background:
    radial-gradient(900px 520px at 8% 0%, rgba(232,118,50,.28), transparent 70%),
    radial-gradient(800px 600px at 100% 100%, rgba(255,90,31,.18), transparent 70%),
    radial-gradient(600px 400px at 55% 40%, rgba(232,118,50,.07), transparent 70%); }
.wrap { position:relative; max-width:1500px; margin:0 auto; padding:20px clamp(14px,3vw,36px) 28px; }
header { display:flex; align-items:center; gap:16px; margin-bottom:22px; }
.menu { background:none; border:0; color:#fff; padding:6px; cursor:pointer; }
.brand { display:flex; align-items:flex-start; color:${ORANGE}; }
.word { font-family: "Arial Black", "Segoe UI", Arial, sans-serif; font-weight:900; font-size:30px; letter-spacing:.32em; line-height:1; }
.reg { font-size:11px; margin-left:-2px; }
.ttl { font-size:13px; letter-spacing:.25em; text-transform:uppercase; color:rgba(255,255,255,.55); padding-left:16px; border-left:1px solid rgba(255,255,255,.15); }
.spacer { flex:1; }
.clock { text-align:right; }
.time { font-size:30px; font-weight:700; line-height:1; }
.date { font-size:12px; color:rgba(255,255,255,.55); margin-top:4px; }
.hero { display:flex; flex-wrap:wrap; gap:18px; align-items:center; justify-content:space-between;
  padding:22px 24px; border-radius:28px; background:linear-gradient(180deg, rgba(255,255,255,.08), rgba(255,255,255,.025));
  border:1px solid rgba(232,118,50,.28); box-shadow:0 12px 40px rgba(0,0,0,.55); backdrop-filter:blur(18px); -webkit-backdrop-filter:blur(18px); }
.h1 { font-size:clamp(22px,2.4vw,32px); font-weight:700; }
.sub { margin-top:6px; color:rgba(255,255,255,.6); font-size:14px; }
.ok { color:#8BE28F; } .bad { color:#ff7a6b; }
.scenes { display:flex; gap:12px; flex-wrap:wrap; }
.scene { display:flex; align-items:center; gap:10px; border:1px solid rgba(255,255,255,.14); color:#fff; font-size:15px; font-weight:700;
  padding:14px 22px; border-radius:999px; cursor:pointer; transition:transform .12s ease, box-shadow .2s ease, filter .2s; }
.scene:hover { filter:brightness(1.12); }
.scene:active, .hit { transform:scale(.94); }
.s-open { background:linear-gradient(135deg,#ff9a4d,#d4561c); box-shadow:0 0 24px rgba(232,118,50,.55); }
.s-half { background:linear-gradient(135deg,#f2b84b,#b7791f); }
.s-stop { background:linear-gradient(135deg,#3a3a40,#1f1f24); }
.s-close { background:linear-gradient(135deg,#c2410c,#7c1d0a); }
.rooms { display:flex; gap:10px; flex-wrap:wrap; margin:22px 0 18px; }
.chip { background:rgba(255,255,255,.05); border:1px solid rgba(255,255,255,.12); color:rgba(255,255,255,.8); border-radius:999px;
  padding:9px 16px; font-size:14px; cursor:pointer; transition:all .2s; }
.chip b { color:rgba(255,255,255,.45); font-weight:600; margin-left:4px; }
.chip.on { background:linear-gradient(135deg,#ff9a4d,#d4561c); color:#fff; border-color:transparent; box-shadow:0 0 18px rgba(232,118,50,.5); }
.chip.on b { color:rgba(255,255,255,.85); }
.grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(270px, 1fr)); gap:16px; }
.card { border-radius:24px; padding:18px; background:linear-gradient(180deg, rgba(255,255,255,.075), rgba(255,255,255,.025));
  border:1px solid rgba(255,255,255,.09); box-shadow:0 8px 28px rgba(0,0,0,.5); display:flex; flex-direction:column; gap:14px; transition:border-color .3s, box-shadow .3s; }
.card:hover { border-color:rgba(232,118,50,.45); }
.card.moving { border-color:rgba(232,118,50,.8); box-shadow:0 0 26px rgba(232,118,50,.45); }
.card.off { opacity:.5; }
.top { display:flex; gap:14px; align-items:center; cursor:pointer; }
.win { position:relative; width:54px; height:62px; flex:none; border-radius:10px; overflow:hidden;
  background:linear-gradient(180deg,#2b3a4a,#16202b); border:2px solid rgba(255,255,255,.18); }
.fabric { position:absolute; left:0; right:0; top:0; background:repeating-linear-gradient(180deg, ${ORANGE} 0 5px, #c85f25 5px 7px); transition:height .6s ease; }
.bar { position:absolute; left:0; right:0; top:0; height:6px; background:#bbb; }
.name { font-size:17px; font-weight:700; }
.state { font-size:13px; color:rgba(255,255,255,.6); margin-top:3px; }
.tags { display:flex; gap:6px; margin-top:7px; }
.tag { font-size:11px; padding:2px 9px; border-radius:999px; background:rgba(255,255,255,.07); color:rgba(255,255,255,.65); }
.tag.bast { background:rgba(232,118,50,.18); color:${ORANGE}; font-weight:700; letter-spacing:.08em; }
.slider { display:flex; align-items:center; gap:12px; }
.track { flex:1; height:30px; border-radius:15px; background:rgba(255,255,255,.07); position:relative; overflow:hidden; cursor:pointer; touch-action:none; }
.val { position:absolute; left:0; top:0; bottom:0; background:linear-gradient(90deg,#d4561c,#ff9a4d); border-radius:15px; transition:width .25s ease; }
.pct { width:44px; text-align:right; font-size:14px; font-weight:700; color:${ORANGE}; }
.btns { display:grid; grid-template-columns:repeat(3,1fr); gap:10px; }
.btns button { height:46px; border-radius:16px; border:1px solid rgba(232,118,50,.3); background:rgba(255,255,255,.06); color:#fff;
  display:flex; align-items:center; justify-content:center; cursor:pointer; transition:transform .12s, background .2s, box-shadow .2s; }
.btns button:hover:not([disabled]) { background:rgba(232,118,50,.22); box-shadow:0 0 14px rgba(232,118,50,.45); }
.btns button:active:not([disabled]) { transform:scale(.92); }
.btns button[disabled] { opacity:.3; cursor:default; }
.empty { grid-column:1/-1; text-align:center; padding:60px 0; color:rgba(255,255,255,.55); }
footer { text-align:center; color:rgba(255,255,255,.3); font-size:12px; margin-top:30px; letter-spacing:.05em; }
@media (max-width: 600px) {
  .ttl, .date { display:none; }
  .word { font-size:24px; }
  .scene { padding:12px 16px; font-size:14px; flex:1 1 40%; justify-content:center; }
  .scenes { width:100%; }
}
`;

if (!customElements.get("bast-shades-panel")) customElements.define("bast-shades-panel", BastShadesPanel);
