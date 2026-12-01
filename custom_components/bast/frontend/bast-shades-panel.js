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
  plus: "M19,13H13V19H11V13H5V11H11V5H13V11H19V13Z",
  close: "M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z",
  chevron: "M8.59,16.58L13.17,12L8.59,7.41L10,6L16,12L10,18L8.59,16.58Z",
};

/* Blind brands -> Home Assistant integration that adds them.
 * path: page to open when that integration is already set up (optional). */
const BRANDS = [
  { name: "BAST Zigbee motors", sub: "Pair a BAST Zigbee 3.0 motor", domain: "zha", path: "/config/zha/add", bast: true },
  { name: "BAST Matter motors", sub: "Matter over Wi-Fi / Thread", domain: "matter", bast: true },
  { name: "Bond Bridge", sub: "Bond, RF shades and fans", domain: "bond" },
  { name: "Somfy TaHoma / Connexoon", sub: "Somfy io and RTS", domain: "overkiz" },
  { name: "Somfy myLink", sub: "Somfy RTS via myLink", domain: "somfy_mylink" },
  { name: "Hunter Douglas PowerView", sub: "Gen 2 and Gen 3 hubs", domain: "hunterdouglas_powerview" },
  { name: "Lutron Cas\u00E9ta / Serena", sub: "Lutron Smart Bridge", domain: "lutron_caseta" },
  { name: "Motionblinds", sub: "Coulisse, Brel, Bloc, Dooya and more", domain: "motion_blinds" },
  { name: "Rollease Acmeda Automate", sub: "Automate Pulse hub", domain: "acmeda" },
  { name: "Tuya / Smart Life (cloud)", sub: "Tuya, Smart Life and OEM apps", domain: "tuya" },
  { name: "Tuya Local", sub: "Tuya devices without the cloud", domain: "tuya_local" },
  { name: "SwitchBot", sub: "Curtain, Roller Shade, Blind Tilt (Bluetooth)", domain: "switchbot" },
  { name: "Shelly", sub: "Shelly shutter relays", domain: "shelly" },
  { name: "Velux", sub: "KLF 200 gateway", domain: "velux" },
  { name: "Soma", sub: "Soma Connect / Smart Shades", domain: "soma" },
  { name: "Other Zigbee shades", sub: "IKEA, Aqara, Zemismart and more", domain: "zha", path: "/config/zha/add" },
  { name: "Other Matter shades", sub: "Eve, IKEA and more", domain: "matter" },
  { name: "HomeKit shades", sub: "NEO, Eve and other HomeKit devices", domain: "homekit_controller" },
];

const svgIcon = (path, size = 22) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path fill="currentColor" d="${path}"/></svg>`;

const alertish = (el, msg) =>
  el.dispatchEvent(new CustomEvent("hass-notification", { detail: { message: msg }, bubbles: true, composed: true }));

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
    this._addOpen = false;
    this._pair = null;
    this._pairTimer = null;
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
    clearInterval(this._pairTimer);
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
      const isBast =
        /bast/i.test(manu) || /bast/i.test((dev && dev.model) || "") || /^bast\b/i.test((dev && dev.name_by_user) || "");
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
      (this._addOpen ? 1 : 0) +
      "|" +
      JSON.stringify(this._pair) +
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
          <button class="add" data-act="add" aria-label="Add blinds">${svgIcon(ICONS.plus, 26)}</button>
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
        ${this._addOpen ? this._addSheet() : ""}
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

  _addSheet() {
    if (this._pair) return this._pairSheet();
    const comps = new Set((this._hass.config && this._hass.config.components) || []);
    const admin = !!(this._hass.user && this._hass.user.is_admin);
    if (!admin)
      return `
      <div class="veil" data-act="addclose"></div>
      <div class="sheet" role="dialog" aria-label="Add a blind motor">
        <div class="sheet-head">
          <div><div class="sheet-title">Add a blind motor</div><div class="sheet-sub">Only blind and shade motors can be added to this hub</div></div>
          <button class="x" data-act="addclose" aria-label="Close">${svgIcon(ICONS.close)}</button>
        </div>
        <div class="brands">${this._pairRow()}</div>
        <div class="sheet-foot">Other brands are added by your BAST installer.</div>
      </div>`;
    return `
      <div class="veil" data-act="addclose"></div>
      <div class="sheet" role="dialog" aria-label="Add blinds">
        <div class="sheet-head">
          <div><div class="sheet-title">Add blinds</div><div class="sheet-sub">Pick the brand or hub to connect to this home</div></div>
          <button class="x" data-act="addclose" aria-label="Close">${svgIcon(ICONS.close)}</button>
        </div>
        <div class="brands">
          ${this._pairRow()}
          <div class="sep">Connect a brand or hub (installer)</div>
          ${BRANDS.map(
            (b, i) => `
            <button class="brand-row ${b.bast ? "is-bast" : ""}" data-act="brand" data-i="${i}">
              <span class="logo">${b.bast ? "B" : esc(b.name.charAt(0))}</span>
              <span class="bt"><span class="bn">${esc(b.name)}</span><span class="bs">${esc(b.sub)}</span></span>
              ${comps.has(b.domain) ? `<span class="on-tag">Connected</span>` : ""}
              ${svgIcon(ICONS.chevron, 20)}
            </button>`
          ).join("")}
        </div>
        <div class="sheet-foot">Don't see your brand? <button class="link" data-act="brand" data-i="-1">Browse all integrations</button></div>
      </div>`;
  }

  _pairRow() {
    return `
      <button class="brand-row is-bast pair-row" data-act="pairstart">
        <span class="logo">B</span>
        <span class="bt"><span class="bn">Pair a blind motor</span><span class="bs">BAST and other Zigbee blind motors \u00B7 2 minutes</span></span>
        ${svgIcon(ICONS.chevron, 20)}
      </button>`;
  }

  _pairSheet() {
    const p = this._pair;
    const found = (p.results || []).filter((r) => r.ok && r.time * 1000 >= p.since).pop();
    if (found) return this._foundSheet(found);
    const mm = Math.floor((p.remaining || 0) / 60), ss = String((p.remaining || 0) % 60).padStart(2, "0");
    const res = (p.results || [])
      .filter((r) => r.time * 1000 >= p.since)
      .map(
        (r) =>
          `<div class="res ${r.ok ? "good" : "bad"}">${r.ok ? "\u2713 Added" : "\u2715 Removed"} \u00B7 <b>${esc(r.name)}</b>${
            r.ok ? "" : `<div class="why">${esc(r.reason)}</div>`
          }</div>`
      )
      .join("");
    const active = !p.error && p.remaining > 0;
    return `
      <div class="veil" data-act="pairclose"></div>
      <div class="sheet" role="dialog" aria-label="Pairing">
        <div class="sheet-head">
          <div><div class="sheet-title">Pair a blind motor</div><div class="sheet-sub">${
            p.error ? esc(p.error) : active ? "The hub is listening for new motors" : "Pairing window closed"
          }</div></div>
          <button class="x" data-act="pairclose" aria-label="Close">${svgIcon(ICONS.close)}</button>
        </div>
        <div class="pairbody">
          ${active ? `<div class="radar"><span></span><span></span><b>${mm}:${ss}</b></div>` : ""}
          <ol class="steps">
            <li>Power the motor and stand near it.</li>
            <li>Put it in pairing mode (usually hold the motor button until it jogs or beeps).</li>
            <li>Wait about a minute. The new shade appears on this screen.</li>
          </ol>
          ${res || (active ? `<div class="res wait">Waiting for a motor\u2026</div>` : "")}
        </div>
        <div class="sheet-foot pairfoot">
          ${active ? `<button class="pill-btn" data-act="pairstop">Stop pairing</button>` : `<button class="pill-btn on" data-act="pairstart">Pair another motor</button>`}
          <span>Devices that are not blind motors are removed automatically.</span>
        </div>
      </div>`;
  }

  _foundSheet(r) {
    const saved = this._pair.saved;
    return `
      <div class="veil" data-act="pairclose"></div>
      <div class="sheet" role="dialog" aria-label="Motor found">
        <div class="sheet-head">
          <div><div class="sheet-title">Motor found</div><div class="sheet-sub">Pairing has stopped. Give the motor a name.</div></div>
          <button class="x" data-act="pairclose" aria-label="Close">${svgIcon(ICONS.close)}</button>
        </div>
        <div class="pairbody">
          <div class="found"><span>\u2713</span></div>
          <label class="lbl" for="nm">Motor name</label>
          <input id="nm" class="nm" type="text" maxlength="60" value="${esc(r.name)}" />
          <div class="hint">${saved ? `<span class="okmsg">Saved as <b>${esc(saved)}</b></span>` : "For example: Living Room Left, Master Bedroom, Kitchen"}</div>
        </div>
        <div class="sheet-foot pairfoot row">
          <button class="pill-btn on" data-act="rename" data-dev="${esc(r.device_id || "")}">Save name</button>
          <button class="pill-btn" data-act="pairstart">Pair another motor</button>
          <button class="pill-btn" data-act="pairclose">Done</button>
        </div>
      </div>`;
  }

  async _rename(deviceId) {
    const input = this.shadowRoot.getElementById("nm");
    const name = ((input && input.value) || "").trim();
    if (!name || !deviceId) return;
    try {
      const r = await this._hass.callWS({ type: "bast/rename", device_id: deviceId, name });
      this._pair.saved = r.name;
      (this._pair.results || []).forEach((x) => {
        if (x.device_id === deviceId) x.name = r.name;
      });
    } catch (e) {
      this._pair.saved = "";
      alertish(this, (e && e.message) || "Could not rename the motor.");
    }
    this._render(true);
  }

  async _pairStart() {
    this._addOpen = true;
    this._pair = { remaining: 0, results: [], since: Date.now() - 2000, saved: "" };
    try {
      const r = await this._hass.callWS({ type: "bast/pair_start" });
      this._pair.remaining = r.seconds;
    } catch (e) {
      this._pair.error = (e && e.message) || "Pairing could not start.";
    }
    this._render(true);
    clearInterval(this._pairTimer);
    if (this._pair.error) return;
    this._pairTimer = setInterval(async () => {
      try {
        const st = await this._hass.callWS({ type: "bast/pair_status" });
        if (!this._pair) return clearInterval(this._pairTimer);
        const pinned = this._pair.results || [];
        this._pair.remaining = st.remaining;
        this._pair.results = st.results.map((r) => {
          const mine = pinned.find((x) => x.device_id && x.device_id === r.device_id);
          return mine ? { ...r, name: mine.name } : r;
        });
        if (this._pair.results.some((r) => r.ok && r.time * 1000 >= this._pair.since)) {
          clearInterval(this._pairTimer);
          this._pair.remaining = 0;
        }
        if (this.shadowRoot.activeElement && this.shadowRoot.activeElement.id === "nm") return;
        this._render(true);
        if (st.remaining <= 0 && Date.now() - this._pair.since > 200000) clearInterval(this._pairTimer);
      } catch (e) {
        /* keep polling */
      }
    }, 2000);
  }

  _go(path) {
    this._addOpen = false;
    history.pushState(null, "", path);
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
  }

  _addBrand(i) {
    if (i < 0) return this._go("/config/integrations/dashboard");
    const b = BRANDS[i];
    const comps = new Set((this._hass.config && this._hass.config.components) || []);
    if (comps.has(b.domain) && b.path) return this._go(b.path);
    if (comps.has(b.domain) && b.domain === "matter") return this._go("/config/devices/dashboard");
    this._go(`/config/integrations/dashboard/add?domain=${encodeURIComponent(b.domain)}`);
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
        if (act === "add") {
          this._addOpen = true;
          this._render(true);
          return;
        }
        if (act === "addclose") {
          this._addOpen = false;
          this._render(true);
          return;
        }
        if (act === "brand") return this._addBrand(Number(el.dataset.i));
        if (act === "pairstart") return this._pairStart();
        if (act === "rename") return this._rename(el.dataset.dev);
        if (act === "pairstop") {
          this._hass.callWS({ type: "bast/pair_stop" }).catch(() => {});
          if (this._pair) this._pair.remaining = 0;
          this._render(true);
          return;
        }
        if (act === "pairclose") {
          clearInterval(this._pairTimer);
          this._pair = null;
          this._addOpen = false;
          this._render(true);
          return;
        }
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

    const nm = root.getElementById("nm");
    if (nm)
      nm.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") {
          const b = root.querySelector('[data-act="rename"]');
          if (b) this._rename(b.dataset.dev);
        }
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
.add { width:48px; height:48px; border-radius:50%; border:0; cursor:pointer; color:#fff; display:flex; align-items:center; justify-content:center;
  background:linear-gradient(135deg,#ff9a4d,#d4561c); box-shadow:0 0 22px rgba(232,118,50,.6); transition:transform .15s; margin-right:6px; }
.add:hover { transform:rotate(90deg) scale(1.05); }
.veil { position:fixed; inset:0; background:rgba(0,0,0,.6); backdrop-filter:blur(4px); -webkit-backdrop-filter:blur(4px); z-index:10; }
.sheet { position:fixed; z-index:11; top:84px; right:clamp(12px,3vw,36px); width:min(440px, calc(100vw - 24px)); max-height:calc(100vh - 110px);
  display:flex; flex-direction:column; border-radius:26px; background:linear-gradient(180deg,#1b1410,#0b0b0d); border:1px solid rgba(232,118,50,.4);
  box-shadow:0 24px 70px rgba(0,0,0,.75), 0 0 40px rgba(232,118,50,.2); animation:drop .18s ease-out; }
@keyframes drop { from { opacity:0; transform:translateY(-10px) scale(.98); } to { opacity:1; transform:none; } }
.sheet-head { display:flex; justify-content:space-between; align-items:flex-start; padding:20px 20px 12px; }
.sheet-title { font-size:20px; font-weight:700; }
.sheet-sub { font-size:13px; color:rgba(255,255,255,.55); margin-top:4px; }
.x { background:rgba(255,255,255,.06); border:0; color:#fff; width:38px; height:38px; border-radius:50%; cursor:pointer; display:flex; align-items:center; justify-content:center; }
.brands { overflow-y:auto; padding:4px 12px 8px; display:flex; flex-direction:column; gap:6px; }
.brand-row { display:flex; align-items:center; gap:14px; width:100%; text-align:left; padding:12px; border-radius:16px; cursor:pointer;
  background:rgba(255,255,255,.035); border:1px solid rgba(255,255,255,.06); color:#fff; transition:background .15s, border-color .15s; }
.brand-row:hover { background:rgba(232,118,50,.14); border-color:rgba(232,118,50,.45); }
.brand-row > svg { color:rgba(255,255,255,.35); flex:none; }
.logo { width:40px; height:40px; flex:none; border-radius:12px; display:flex; align-items:center; justify-content:center; font-weight:800; font-size:17px;
  background:rgba(255,255,255,.08); color:rgba(255,255,255,.85); }
.is-bast .logo { background:linear-gradient(135deg,#ff9a4d,#d4561c); color:#fff; font-family:"Arial Black",Arial,sans-serif; }
.is-bast { border-color:rgba(232,118,50,.35); }
.bt { flex:1; display:flex; flex-direction:column; min-width:0; }
.bn { font-size:15px; font-weight:600; }
.bs { font-size:12px; color:rgba(255,255,255,.5); margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.on-tag { font-size:11px; font-weight:700; color:#8BE28F; background:rgba(76,175,80,.14); padding:3px 9px; border-radius:999px; }
.sheet-foot { padding:12px 20px 18px; font-size:13px; color:rgba(255,255,255,.55); border-top:1px solid rgba(255,255,255,.06); }
.sep { font-size:11px; letter-spacing:.18em; text-transform:uppercase; color:rgba(255,255,255,.4); margin:12px 6px 4px; }
.pair-row { background:rgba(232,118,50,.12); }
.pairbody { padding:6px 20px 14px; overflow-y:auto; }
.radar { position:relative; width:150px; height:150px; margin:6px auto 14px; display:flex; align-items:center; justify-content:center; }
.radar span { position:absolute; inset:0; border-radius:50%; border:2px solid ${ORANGE}; animation:ping 2s ease-out infinite; opacity:0; }
.radar span:nth-child(2) { animation-delay:1s; }
.radar b { width:84px; height:84px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:22px;
  background:linear-gradient(135deg,#ff9a4d,#d4561c); box-shadow:0 0 30px rgba(232,118,50,.7); }
@keyframes ping { 0% { transform:scale(.55); opacity:.9; } 100% { transform:scale(1.15); opacity:0; } }
.steps { margin:0 0 12px; padding-left:20px; color:rgba(255,255,255,.75); font-size:14px; line-height:1.6; }
.res { padding:10px 14px; border-radius:14px; margin-top:8px; font-size:14px; }
.res.good { background:rgba(76,175,80,.14); color:#8BE28F; }
.res.bad { background:rgba(244,67,54,.14); color:#ff8a80; }
.res.wait { background:rgba(255,255,255,.05); color:rgba(255,255,255,.6); }
.why { font-size:12px; opacity:.8; margin-top:3px; }
.pairfoot { display:flex; flex-direction:column; gap:10px; align-items:flex-start; }
.found { width:96px; height:96px; margin:4px auto 16px; border-radius:50%; display:flex; align-items:center; justify-content:center;
  background:linear-gradient(135deg,#5fd068,#2e8b3a); box-shadow:0 0 34px rgba(95,208,104,.55); font-size:44px; font-weight:800; }
.lbl { display:block; font-size:12px; letter-spacing:.12em; text-transform:uppercase; color:rgba(255,255,255,.55); margin-bottom:8px; }
.nm { width:100%; box-sizing:border-box; font-size:18px; font-weight:600; color:#fff; padding:14px 16px; border-radius:14px;
  border:1px solid rgba(232,118,50,.5); background:rgba(255,255,255,.06); outline:none; }
.nm:focus { border-color:${ORANGE}; box-shadow:0 0 16px rgba(232,118,50,.4); }
.hint { font-size:12px; color:rgba(255,255,255,.5); margin-top:8px; min-height:16px; }
.okmsg { color:#8BE28F; }
.pairfoot.row { flex-direction:row; flex-wrap:wrap; }
.pill-btn { border:1px solid rgba(255,255,255,.18); background:rgba(255,255,255,.06); color:#fff; border-radius:999px; padding:10px 18px; font-weight:700; cursor:pointer; }
.pill-btn.on { background:linear-gradient(135deg,#ff9a4d,#d4561c); border-color:transparent; }
.link { background:none; border:0; color:${ORANGE}; font-weight:700; cursor:pointer; padding:0; font-size:13px; }
@media (max-width: 600px) {
  .sheet { top:70px; right:12px; left:12px; width:auto; }
  .time { font-size:20px; }
  .add { width:40px; height:40px; }
  header { gap:10px; }
  .ttl, .date { display:none; }
  .word { font-size:24px; }
  .scene { padding:12px 16px; font-size:14px; flex:1 1 40%; justify-content:center; }
  .scenes { width:100%; }
}
`;

if (!customElements.get("bast-shades-panel")) customElements.define("bast-shades-panel", BastShadesPanel);
