"use strict";

/* HUD, menus, input (keyboard, mouse, touch) and the main loop. */
(() => {
  const G = Game, W = World, D = Data, A = Art, E = Ent, $ = s => document.querySelector(s);
  const stage = $("#stage"), overlay = $("#overlay"), body = document.body;
  const money = n => "$" + Math.floor(n).toLocaleString("en-US");
  const hyp = Math.hypot;
  const paths = {
    map: "M2 5l6-3 8 3 6-3v17l-6 3-8-3-6 3z M8 2v17 M16 5v17",
    pause: "M8 5v14 M16 5v14",
    mute: "M3 9h4l5-4v14l-5-4H3z M16 9l5 6 M21 9l-5 6",
    sound: "M3 9h4l5-4v14l-5-4H3z M16 8q5 4 0 8 M19 5q8 7 0 14",
    close: "M5 5l14 14 M19 5L5 19",
    full: "M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5",
    unfull: "M9 4v5H4 M15 4v5h5 M9 20v-5H4 M15 20v-5h5"
  };
  const icon = k => '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="' + paths[k] + '"/></svg>';
  document.querySelectorAll("[data-icon]").forEach(v => v.innerHTML = icon(v.dataset.icon));
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));

  // ---------------------------------------------------------------- feedback
  let toastT = 0, bigT = 0, areaT = 0, vehT = 0;
  function toast(s) { const t = $("#toast"); t.textContent = s; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2600); }
  function bigMsg(title, sub, kind, ms = 2600) {
    const b = $("#bigMsg");
    b.className = "on " + (kind || "");
    b.querySelector("strong").textContent = title;
    const s = b.querySelector("span"); s.textContent = sub || ""; s.hidden = !sub;
    clearTimeout(bigT); bigT = setTimeout(() => b.classList.remove("on"), ms);
  }
  const ev = (n, f) => G.events.addEventListener(n, e => f(e.detail));
  const distTo = o => { const b = G.worldPos(); return hyp(o.x - b.x, o.y - b.y); };
  ev("notice", toast);
  ev("big", d => { bigMsg(d.title, d.sub, d.kind, d.kind === "wasted" || d.kind === "busted" ? 3200 : 2600); if (d.kind !== "count") Sfx.big(); });
  ev("hurt", () => { const f = $("#flash"); f.classList.remove("hit"); void f.offsetWidth; f.classList.add("hit"); Sfx.hurt(); });
  ev("shot", d => Sfx.shot(D.weapons[d.wid]?.pitch || 1, distTo(d)));
  ev("explosion", d => { Sfx.boom(distTo(d)); const dd = distTo(d); if (dd < 600) G.cam.shake = Math.max(G.cam.shake, 14 * (1 - dd / 600)); });
  ev("crash", d => { if (distTo(d.v) < 500) Sfx.crash(d.power); });
  ev("horn", v => { if (distTo(v) < 500) Sfx.horn(); });
  ev("ping", () => Sfx.ping());
  ev("beep", () => { Sfx.beep(); buzz(30); });
  ev("punch", () => Sfx.punch());
  ev("thud", () => Sfx.thud());
  ev("pickup", () => Sfx.pickup());
  ev("cash", () => { Sfx.cash(); flashMoney("flash"); });
  ev("spend", () => { Sfx.cash(); flashMoney("loss"); });
  ev("deny", () => Sfx.deny());
  ev("count", n => { bigMsg(String(n), "", "count", 900); Sfx.count(n); });
  ev("go", () => Sfx.count(0));
  ev("enter", v => { const n = $("#vehName"); n.textContent = v.M.name; n.classList.add("on"); clearTimeout(vehT); vehT = setTimeout(() => n.classList.remove("on"), 2600); });
  ev("wasted", () => stage.classList.add("dead"));
  $("#respawnBtn").addEventListener("click", e => { e.stopPropagation(); buzz(20); G.respawnNow(); });
  $("#respawnBtn").addEventListener("pointerdown", e => e.stopPropagation());
  ev("busted", () => stage.classList.add("dead"));
  ev("weapon", () => drawWeapon(true));
  ev("wanted", lvl => { if (lvl) Sfx.tone(300 + lvl * 80, .25, "square", .05); });
  ev("saved", () => Sfx.ping());
  // ---------------------------------------------------------------- phone helpers
  const store = { get: (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } } };
  let haptics = store.get("sundown-haptics", "1") === "1";
  const buzz = ms => { if (haptics && body.classList.contains("touch") && navigator.vibrate) try { navigator.vibrate(ms); } catch { /* unsupported */ } };
  const root = document.documentElement;
  const canFull = !!(root.requestFullscreen || root.webkitRequestFullscreen);
  const standalone = matchMedia("(display-mode: fullscreen)").matches || matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  function goFull() {
    const f = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!f || isFull()) return;
    try { const r = f.call(root, { navigationUI: "hide" }); if (r && r.catch) r.catch(() => {}); } catch { /* denied */ }
  }
  function exitFull() { const f = document.exitFullscreen || document.webkitExitFullscreen; if (f && isFull()) try { const r = f.call(document); if (r && r.catch) r.catch(() => {}); } catch { /* ignore */ } }
  const fullBtn = $("#btnFull");
  fullBtn.hidden = !canFull || standalone;
  fullBtn.onclick = () => isFull() ? exitFull() : goFull();
  const fullIcon = () => { fullBtn.innerHTML = icon(isFull() ? "unfull" : "full"); };
  document.addEventListener("fullscreenchange", fullIcon);
  document.addEventListener("webkitfullscreenchange", fullIcon);
  let installPrompt = null;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installPrompt = e; });
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("sw.js").catch(() => {});
  ev("hurt", () => buzz(35));
  ev("crash", d => { if (d.v === G.p.car) buzz(Math.min(90, 15 + d.power / 6)); });
  ev("explosion", d => { if (distTo(d) < 500) buzz(90); });
  ev("wasted", () => buzz([120, 60, 240]));
  ev("busted", () => buzz([120, 60, 240]));
  ev("land", v => { if (v === G.p.car) buzz(45); });
  ev("shot", d => { if (d.player) buzz(7); });
  ev("ping", () => buzz(20));

  function flashMoney(cls) { const m = $("#money"); m.classList.remove("flash", "loss"); void m.offsetWidth; m.classList.add(cls); setTimeout(() => m.classList.remove(cls), 500); }

  // ---------------------------------------------------------------- sound button
  $("#btnSound").onclick = async () => {
    const on = await Sfx.toggle();
    $("#btnSound").innerHTML = icon(on ? "sound" : "mute");
    $("#btnSound").setAttribute("aria-label", on ? "Mute" : "Turn sound on");
  };
  $("#btnMap").onclick = () => view("map");
  $("#btnPause").onclick = () => view(G.mode === "play" ? "pause" : "play");
  $("#radarBox").onclick = () => view("map");
  $("#weaponBox").onclick = () => G.cycleWeapon(1);

  // ---------------------------------------------------------------- views & menus
  let result = null, mapState = null, rangeEnd = 0, hits = 0;
  function view(m) {
    if (G.mode === "range" && m !== "range") { G.rangeReward(hits); return; }
    if (G.mode === "shop" && m !== "shop") { G.closeShop(); if (m === "play") return; }
    if (m === G.mode && m !== "play") m = "play";
    if (G.p.dead && m !== "play") return;
    G.setMode(m);
  }
  let curShop = null;
  function frame(title, kicker, html, wide = false) {
    const back = G.mode === "shop" && curShop && curShop.mall && !curShop.walk ? curShop.mall : null;
    if (back) html = '<button class="btn back" id="mallBack">‹ ' + esc(back.name) + " directory</button>" + html;
    overlay.innerHTML = '<article class="sheet' + (wide ? " wide" : "") + '"><div class="sheet-head"><div><div class="overline">' + esc(kicker) + '</div><h2>' + esc(title) + '</h2></div><button class="iconbtn close" aria-label="Close">' + icon("close") + "</button></div>" + html + "</article>";
    overlay.querySelector(".close").onclick = () => view("play");
    if (back) overlay.querySelector("#mallBack").onclick = () => { Sfx.click(); shopMenu(back); };
    return overlay.querySelector(".sheet");
  }
  const cashline = () => '<div class="cashline"><span>CASH</span><b>' + money(G.p.cash) + "</b></div>";
  function menu(m) {
    overlay.hidden = m === "play";
    if (m === "play") { overlay.innerHTML = ""; mapState = null; document.activeElement?.blur?.(); return; }
    if (m === "map") mapMenu();
    else if (m === "pause") pauseMenu();
    else if (m === "guide") guideMenu();
    else if (m === "result") resultMenu();
    else if (m === "range") rangeMenu();
  }
  ev("mode", menu);
  ev("result", r => { result = r; Sfx.count(r.won ? 0 : 1); });
  ev("shop", v => shopMenu(v));
  ev("purchase", () => { if (G.mode === "shop" && G.S.venue) shopMenu(G.S.venue, true); });

  function gangMenu() { // the police Gang Unit's file on each gang
    if (typeof Gangs === "undefined") return;
    const R = Gangs.report(), news = Gangs.news();
    const bar = (v, col) => '<span class="gbar"><span class="fill" style="width:' + Math.max(2, Math.min(100, v)) + "%;background:" + col + '"></span></span>';
    const html = '<p class="small">Sundown County Police · Gang Unit. Bounties are paid when a listed gangster is taken out. Turf, strength and heat update live.</p>' +
      R.map(g => '<section class="gang" style="--gc:' + g.color + '"><header><b>' + esc(g.name) + '</b><em class="war w' + g.war + '">' + esc(g.warName) + (g.war ? "" : " to you") + "</em></header>" +
        "<p>" + esc(g.blurb) + "</p>" + (g.mafia ? "<p>Known fronts: " + esc(g.fronts.join(" · ")) + ". Estimated take: $" + Math.round(Math.max(0, g.take.casino) + g.take.protection).toLocaleString() + " (casino $" + Math.round(Math.max(0, g.take.casino)).toLocaleString() + ", protection $" + Math.round(g.take.protection).toLocaleString() + ").</p>" : "") + (g.mafia ? '<p class="sealed">FILE ACCESS RESTRICTED by order of the Deputy Commissioner. Most incidents involving this family are never logged.</p>' : "") +
        '<div class="gstats"><span>Turf<b>' + g.turf + ' blocks</b></span><span>Strength<b>' + g.strength + "%</b>" + bar(g.strength, g.color) + '</span><span>Heat on you<b>' + g.heat + "</b>" + bar(g.heat, "#e05a4a") + "</span>" +
        "<span>Crimes logged<b>" + g.stats.crimes + "</b></span><span>Murders<b>" + g.stats.murders + "</b></span><span>Carjackings<b>" + g.stats.jacks + "</b></span><span>Robberies<b>" + g.stats.robberies + "</b></span>" +
        "<span>Members down<b>" + g.stats.down + "</b><small>you " + g.stats.byPlayer + " · police " + g.stats.byPolice + " · rivals " + g.stats.byRivals + "</small></span><span>Arrests<b>" + g.stats.arrests + "</b></span><span>Turf won / lost<b>" + g.stats.turfWon + " / " + g.stats.turfLost + "</b></span></div>" +
        '<ul class="notables">' + g.notables.map(n => "<li" + (n.alive ? "" : ' class="dead"') + "><b>" + esc(n.name) + "</b><small>" + esc(n.title || (n.rank === "leader" ? "Leader" : "Lieutenant")) + " · " + esc(n.where) + "</small><em>" + (!n.alive ? "Deceased" : n.protected ? "Protected · no charges filed" : "At large · bounty $" + n.bounty.toLocaleString()) + "</em></li>").join("") + "</ul></section>").join("") +
      "<h3>Recent incidents</h3>" + (news.length ? '<ul class="feed">' + news.slice(0, 14).map(n => "<li><time>" + esc(n.t) + "</time>" + esc(n.text) + "</li>").join("") + "</ul>" : '<p class="small">Nothing reported yet.</p>') +
      '<div class="actions"><button class="btn primary" id="turfMap">Show turf map</button><button class="btn" id="gangBack">Back</button></div>';
    const sheet = frame("Gang file", "POLICE GANG UNIT · INTELLIGENCE", html, true);
    sheet.querySelector("#turfMap").onclick = () => { mapState = mapState || { cx: G.worldPos().x, cy: G.worldPos().y, units: 22, sel: null, filter: "all" }; mapState.filter = "gangs"; view("map"); };
    sheet.querySelector("#gangBack").onclick = () => G.mode === "map" ? mapMenu() : pauseMenu();
  }
  function bugMenu() { // the debug log, to copy and paste to the developer
    if (typeof Log === "undefined") return;
    Log.event("REPORT", "opened bug report @ " + G.snap());
    const text = Log.text();
    const sheet = frame("Bug report", "DEBUG LOG · " + Log.count() + " LINES", "<p>Something weird happen? Copy this log and paste it into the chat. It lists recent events (deaths, shops, races, errors) with times and places. Nothing is sent anywhere by itself.</p>" +
      '<textarea id="logText" readonly spellcheck="false" style="width:100%;height:42vh;font:11px/1.35 monospace;background:#151b18;color:#d9e6dc;border:1px solid #f6ebd133;border-radius:8px;padding:8px;white-space:pre"></textarea>' +
      '<div class="actions"><button class="btn primary" id="copyLog">Copy log</button>' + (navigator.share ? '<button class="btn" id="shareLog">Share</button>' : "") + '<button class="btn" id="clearLog">Clear</button><button class="btn" id="backPause">Back</button></div>', true);
    const ta = sheet.querySelector("#logText");
    ta.value = text; ta.scrollTop = ta.scrollHeight;
    sheet.querySelector("#copyLog").onclick = async () => {
      try { await navigator.clipboard.writeText(text); toast("Log copied — paste it in the chat"); }
      catch { ta.focus(); ta.select(); try { document.execCommand("copy"); toast("Log copied"); } catch { toast("Select the text and copy it"); } }
    };
    if (sheet.querySelector("#shareLog")) sheet.querySelector("#shareLog").onclick = () => navigator.share({ title: "Sundown County log", text }).catch(() => {});
    sheet.querySelector("#clearLog").onclick = () => { Log.clear(); bugMenu(); };
    sheet.querySelector("#backPause").onclick = () => pauseMenu();
  }
  function pauseMenu() {
    const S = G.S, st = S.stats;
    const sheet = frame("Paused", "SUNDOWN COUNTY · " + (document.getElementById("ver")?.textContent || ""), '<div class="statsgrid">' +
      [["Cash", money(G.p.cash)], ["Packages", S.packages.length + " / " + W.packages.length], ["Stunt jumps", S.jumps.length + " / " + W.STUNTS.length], ["Races won", st.races], ["Garage", S.garage.length + " cars"], ["Properties", S.props.length], ["Distance driven", (st.distance / 8000).toFixed(1) + " km"], ["Peds dropped", st.kills], ["Cops dropped", st.cops]].map(([k, v]) => "<div>" + k + "<b>" + v + "</b></div>").join("") +
      '</div><div class="actions"><button class="btn primary" id="resume">Resume</button><button class="btn" id="openmap">Map</button><button class="btn" id="handbook">Field guide</button>' +
      (G.race ? '<button class="btn danger" id="abandon">Abandon race</button>' : "") +
      (S.delivery ? '<button class="btn" id="drop">Abandon delivery</button>' : "") +
      (S.taxi ? '<button class="btn" id="offduty">End taxi shift</button>' : "") +
      '<button class="btn" id="zoomBtn">Camera: ' + ["Normal", "Far", "Close"][zoomMode] + "</button>" +
      (body.classList.contains("touch") ? '<button class="btn" id="hapBtn">Vibration: ' + (haptics ? "On" : "Off") + "</button>" : "") +
      (canFull && !standalone ? '<button class="btn" id="fullBtn2">' + (isFull() ? "Exit fullscreen" : "Fullscreen") + "</button>" : "") +
      (installPrompt ? '<button class="btn" id="installBtn">Install app</button>' : "") +
      '<button class="btn" id="gangBtn">Gang file</button><button class="btn" id="bugBtn">Bug report</button><button class="btn danger" id="reset">New game</button></div><h3>Cheat code</h3><form id="cheatForm" class="cheatrow"><input id="cheatIn" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Type a cheat…" maxlength="14"><button class="btn" type="submit">Enter</button></form><p class="small">Codes are listed in the Field guide.</p>');
    sheet.querySelector("#resume").onclick = () => view("play");
    sheet.querySelector("#openmap").onclick = () => view("map");
    sheet.querySelector("#handbook").onclick = () => view("guide");
    sheet.querySelector("#zoomBtn").onclick = () => { cycleZoom(); pauseMenu(); };
    sheet.querySelector("#bugBtn").onclick = () => bugMenu();
    sheet.querySelector("#gangBtn").onclick = () => gangMenu();
    if (sheet.querySelector("#hapBtn")) sheet.querySelector("#hapBtn").onclick = () => { haptics = !haptics; store.set("sundown-haptics", haptics ? "1" : "0"); buzz(40); pauseMenu(); };
    if (sheet.querySelector("#fullBtn2")) sheet.querySelector("#fullBtn2").onclick = () => { isFull() ? exitFull() : goFull(); setTimeout(pauseMenu, 300); };
    if (sheet.querySelector("#installBtn")) sheet.querySelector("#installBtn").onclick = async () => { try { installPrompt.prompt(); await installPrompt.userChoice; } catch { /* dismissed */ } installPrompt = null; pauseMenu(); };
    sheet.querySelector("#cheatForm").onsubmit = e => {
      e.preventDefault();
      const code = sheet.querySelector("#cheatIn").value.toUpperCase().replace(/[^A-Z]/g, "");
      const known = D.cheats.some(c => c.code === code);
      if (!known) { toast("Nothing happened…"); Sfx.deny(); return; }
      view("play");
      for (const ch of code) G.typeLetter(ch);
    };
    if (G.race) sheet.querySelector("#abandon").onclick = () => { G.cancelRace(); view("play"); };
    if (S.delivery) sheet.querySelector("#drop").onclick = () => { G.cancelDelivery(); view("play"); };
    if (S.taxi) sheet.querySelector("#offduty").onclick = () => { G.toggleTaxi(); view("play"); };
    let armed = false;
    sheet.querySelector("#reset").onclick = e => {
      if (!armed) { armed = true; e.target.textContent = "Tap again to wipe your save"; return; }
      try { localStorage.removeItem("sundown-county.v2"); } catch { /* ignore */ }
      location.reload();
    };
  }
  function guideMenu() {
    const keys = [["Walk / drive (push the way you want to go)", "WASD · arrows"], ["Sprint", "Shift"], ["Handbrake / drift", "Space"], ["Enter, exit, carjack", "F"], ["Use shop · start race", "E"], ["Aim & fire", "Mouse · J"], ["Switch weapon", "Q · wheel · 1–7"], ["Throw grenade", "G"], ["Horn / siren", "H"], ["Taxi duty (in a cab)", "T"], ["Camera zoom", "C"], ["Map", "M"], ["Pause", "Esc · P"]];
    const touch = [["Walk / drive (push the way you want to go)", "Left stick"], ["Gas · brake · drift", "Pedals (in car)"], ["Fire (auto-aims)", "FIRE"], ["Get in or out", "CAR"], ["Shops & races", "USE"], ["Switch weapon", "WPN or weapon icon"]];
    frame("Field guide", "COUNTY HANDBOOK", '<p>No story, no rules — do what you want. Grab a car, follow the radar to a shop, or stop in a checkered circle to race. Cash comes from races, stunt jumps, taxi fares, freight runs, hidden packages and… less legal work.</p><div class="grid2"><div><h3>Keyboard & mouse</h3>' + keys.map(r => '<div class="guide-row"><span>' + r[0] + "</span><span>" + r[1] + "</span></div>").join("") + '</div><div><h3>Touch</h3>' + touch.map(r => '<div class="guide-row"><span>' + r[0] + "</span><span>" + r[1] + "</span></div>").join("") +
      '<h3>Wanted level</h3><p>Shooting, hitting people, stealing cop cars and robbing stores add stars. Break line of sight to make them flash and drop, or drive into any spray shop for a fresh coat of paint.</p></div></div>' +
      '<h3>Gangs</h3><p>Four gangs run turf: <b style="color:#2fb39d">JH Gang</b> (Old West End), <b style="color:#e0484f">Bloody Skullz</b> (East Foundry), <b style="color:#a86cf0">Young Bloods</b> (Palm District) and the <b style="color:#d9b45f">Giorno Family</b> (Downtown and North Terrace). Gangsters wear their colours, mug people, jack cars and fight rival crews over turf. Kill their members and they come for you: hostile in their turf, then hit squads, then a blood feud. Bigger names mean bigger trouble. The police Gang Unit pays bounties on gang bosses. Pause → Gang file has the intel; the map\'s Gangs tab shows turf and hideouts.</p>' +
      '<p>The Giorno Family is different. The police are on their payroll, so their crimes go unreported and killing their soldiers brings the cops down on you. The Godfather never stays in one place. Cross them and you won\'t see a war coming: just a stranger walking up in the crowd, or a beeping under your car seat.</p>' +
      '<h3>Cheats · type them while playing</h3>' + D.cheats.map(c => '<div class="guide-row"><span>' + c.desc + "</span><span>" + c.code + "</span></div>").join(""), true);
  }
  function resultMenu() {
    const r = result;
    if (!r) { view("play"); return; }
    const place = ["1st", "2nd", "3rd", "4th"][r.place - 1];
    const sheet = frame(r.place === 1 ? "You won!" : "Finished " + place, r.rc.name.toUpperCase(), '<div class="statsgrid"><div>Place<b>' + place + "</b></div><div>Time<b>" + fmtTime(r.time) + "</b></div><div>Best<b>" + fmtTime(r.best) + "</b></div><div>Prize<b>" + money(r.prize) + "</b></div></div>" + (r.newBest ? "<p>New personal best!</p>" : "") + '<div class="actions"><button class="btn primary" id="cont">Back to free roam</button></div>');
    sheet.querySelector("#cont").onclick = () => view("play");
  }
  const fmtTime = s => Math.floor(s / 60) + ":" + (s % 60).toFixed(1).padStart(4, "0");
  function rangeMenu() {
    hits = 0;
    rangeEnd = performance.now() + 15000;
    const sheet = frame("Target challenge", "TIN CAN ARMS", '<div class="cashline"><b id="hitcount">0 hits</b><span id="rangeTime">15s</span></div><div class="rangefield"><button class="target" aria-label="Shoot target"></button></div><p>Hit as many targets as you can in 15 seconds. $15 per hit.</p>');
    const t = sheet.querySelector(".target");
    const move = () => { t.style.left = 10 + Math.random() * 80 + "%"; t.style.top = 14 + Math.random() * 72 + "%"; };
    t.onpointerdown = e => { e.preventDefault(); if (performance.now() >= rangeEnd) return; hits++; sheet.querySelector("#hitcount").textContent = hits + " hits"; Sfx.shot(1); move(); };
    move();
  }

  // ---------------------------------------------------------------- shops
  let shopState = {};
  function shopMenu(v, refresh = false) {
    if (refresh && curShop && curShop.mall === v) v = curShop; // stay inside the mall shop after buying
    curShop = v;
    if (!refresh || shopState.id !== v.id) shopState = { id: v.id };
    const S = v.service;
    if (S === "mall") return mallMenu(v);
    if (S === "casino") return casinoMenu(v);
    if (S === "gear") return simpleMenu(v, [{ name: "Body armor", sub: "Armor " + Math.round(G.p.armor) + " / 100", price: 250, act: () => G.buyArmor() }]);
    if (S === "clothes") return clothesMenu(v);
    if (S === "guns") return gunsMenu(v);
    if (S === "spray") return sprayMenu(v);
    if (S === "dealer") return dealerMenu(v);
    if (S === "property" || S === "safehouse") return propertyMenu(v);
    if (S === "hospital") return simpleMenu(v, [{ name: "Treatment", sub: "Restore full health", price: 60, act: () => G.heal() }]);
    if (S === "food" || S === "mart") return foodMenu(v);
    if (S === "police") return simpleMenu(v, [{ name: "Make a donation", sub: G.wanted.level ? "Clear your wanted level" : "You're not wanted right now", price: 1500 * Math.max(1, G.wanted.level), act: () => { if (!G.wanted.level) { toast("Nothing to settle"); return; } if (G.p.cash < 1500 * G.wanted.level) { toast("Not enough cash"); return; } G.p.cash -= 1500 * G.wanted.level; G.setWanted(0); toast("The paperwork got lost…"); shopMenu(v, true); } }]);
    if (S === "dispatch") return dispatchMenu(v);
    if (S === "fbi") return fbiMenu(v);
    G.closeShop();
  }
  function rowsHTML(list) {
    return '<div class="rows">' + list.map((o, k) => '<button class="offer' + (o.sel ? " sel" : "") + '" data-k="' + k + '"' + (o.disabled ? " disabled" : "") + ">" + (o.swatch ? '<span class="swatch" style="flex:none;background:' + o.swatch + '"></span>' : o.icon ? '<canvas width="40" height="26" data-ico="' + o.icon + '"></canvas>' : "") + "<span>" + esc(o.name) + (o.sub ? "<small>" + esc(o.sub) + "</small>" : "") + "</span><strong" + (o.ownedTag ? ' class="owned"' : "") + ">" + o.tag + "</strong></button>").join("") + "</div>";
  }
  function bindRows(sheet, list) {
    sheet.querySelectorAll(".offer").forEach(b => b.onclick = () => { Sfx.click(); list[+b.dataset.k].act(); });
    sheet.querySelectorAll("canvas[data-ico]").forEach(cv => { const c = cv.getContext("2d"); A.weaponIcon(c, cv.dataset.ico, 20, 13, .9); });
  }
  function simpleMenu(v, items) {
    const list = items.map(o => ({ ...o, tag: o.price ? money(o.price) : "Free" }));
    const sheet = frame(v.name, v.kind.toUpperCase(), cashline() + rowsHTML(list) + '<p>Health ' + Math.round(G.p.hp) + " · Armor " + Math.round(G.p.armor) + "</p>");
    bindRows(sheet, list);
  }
  let casinoState = { game: "slots", bet: 50, last: null, num: 17 };
  function casinoMenu(v) {
    const C = G.casino, cs = casinoState, bj = C.bj;
    const SUITS = ["♠", "♥", "♦", "♣"], rank = c => ({ 1: "A", 11: "J", 12: "Q", 13: "K" })[c] || String(c);
    const cardHTML = (c, k, hide) => hide ? '<span class="pcard back">?</span>' : '<span class="pcard' + (k % 4 === 1 || k % 4 === 2 ? " red" : "") + '">' + rank(c) + SUITS[k % 4] + "</span>";
    const chips = [10, 50, 100, 500, 1000].map(b => '<button data-bet="' + b + '"' + (cs.bet === b ? ' class="on"' : "") + ">$" + b.toLocaleString() + "</button>").join("");
    let game = "";
    if (cs.game === "slots") {
      const r = cs.last && cs.last.reels ? cs.last : null;
      game = '<div class="reels">' + (r ? r.reels : ["7", "★", "BAR"]).map(x => '<span class="reel' + (x === "7" ? " seven" : "") + '">' + x + "</span>").join("") + "</div>" +
        '<p class="result">' + (r ? (r.win > 0 ? (r.mult > 1 ? "WIN $" + r.win.toLocaleString() + " (" + r.mult + "×)" : "Pair — money back") : "No luck") : "Three of a kind pays 8× to 100×. Any pair pays your bet back.") + "</p>" +
        '<div class="actions"><button class="btn primary" id="spin">Spin · $' + cs.bet.toLocaleString() + "</button></div>";
    } else if (cs.game === "roulette") {
      const r = cs.last && cs.last.n !== undefined ? cs.last : null;
      game = '<div class="wheel ' + (r ? r.color : "") + '">' + (r ? r.n : "—") + "</div>" +
        '<p class="result">' + (r ? (r.win > 0 ? "WIN $" + r.win.toLocaleString() : "House wins") : "Red/black, odd/even, low/high pay 2×. A single number pays 36×.") + "</p>" +
        '<div class="tabs">' + [["red", "Red"], ["black", "Black"], ["odd", "Odd"], ["even", "Even"], ["low", "1–18"], ["high", "19–36"]].map(([k, n]) => '<button data-rl="' + k + '">' + n + "</button>").join("") + "</div>" +
        '<div class="cheatrow"><input id="rlNum" type="number" min="0" max="36" value="' + cs.num + '" inputmode="numeric"><button class="btn" id="rlBetNum">Bet on number</button></div>';
    } else {
      const live = bj && !bj.done;
      game = bj ? '<div class="bjrow"><small>Dealer · ' + (live ? "?" : C.handVal(bj.dealer)) + "</small>" + bj.dealer.map((c, k) => cardHTML(c, k + 2, live && k === 1)).join("") + "</div>" +
        '<div class="bjrow"><small>You · ' + C.handVal(bj.you) + "</small>" + bj.you.map((c, k) => cardHTML(c, k)).join("") + "</div>" +
        '<p class="result">' + (bj.done ? bj.msg + (bj.win ? " · $" + bj.win.toLocaleString() + " back" : "") : "Bet $" + bj.bet.toLocaleString() + " · hit or stand?") + "</p>" : '<p class="result">Dealer stands on 17. Blackjack pays 3:2.</p>';
      game += '<div class="actions">' + (live ? '<button class="btn primary" id="bjHit">Hit</button><button class="btn" id="bjStand">Stand</button>' + (bj.you.length === 2 && G.p.cash >= bj.bet ? '<button class="btn" id="bjDouble">Double</button>' : "") : '<button class="btn primary" id="bjDeal">Deal · $' + cs.bet.toLocaleString() + "</button>") + "</div>";
    }
    const net = G.S.stats.casino || 0;
    const fed = v.house === "fbi";
    const sheet = frame(v.name, fed ? "CASINO · SKY PARK LEVEL 57" : "CASINO · THE FAMILY WELCOMES YOU", cashline() +
      '<div class="tabs">' + [["slots", "Slots"], ["roulette", "Roulette"], ["blackjack", "Blackjack"]].map(([k, n]) => '<button data-game="' + k + '"' + (cs.game === k ? ' class="on"' : "") + ">" + n + "</button>").join("") + "</div>" +
      '<h3>Bet</h3><div class="tabs chips">' + chips + "</div>" + '<div class="casino">' + game + "</div>" +
      '<p class="small">Max bet $' + C.MAX_BET.toLocaleString() + ". Your lifetime casino winnings: " + (net >= 0 ? "+$" : "−$") + Math.abs(net).toLocaleString() + (fed ? ". The high-roller tables by the window are where the Giorno money men play — always with somebody else's cash.</p>" : ". Owned and operated by the Giorno Family.</p>"));
    const again = () => casinoMenu(v);
    sheet.querySelectorAll("[data-game]").forEach(b => b.onclick = () => { cs.game = b.dataset.game; cs.last = null; Sfx.click(); again(); });
    sheet.querySelectorAll("[data-bet]").forEach(b => b.onclick = () => { cs.bet = +b.dataset.bet; Sfx.click(); again(); });
    const play = r => { if (r) { cs.last = r; buzz(r.win > 0 ? [30, 40, 30] : 15); } again(); };
    if (sheet.querySelector("#spin")) sheet.querySelector("#spin").onclick = () => play(C.slots(cs.bet));
    sheet.querySelectorAll("[data-rl]").forEach(b => b.onclick = () => play(C.roulette(cs.bet, b.dataset.rl)));
    if (sheet.querySelector("#rlBetNum")) sheet.querySelector("#rlBetNum").onclick = () => { const n = Math.max(0, Math.min(36, Math.floor(+sheet.querySelector("#rlNum").value || 0))); cs.num = n; play(C.roulette(cs.bet, n)); };
    for (const [id, fn] of [["bjDeal", () => C.bjDeal(cs.bet)], ["bjHit", C.bjHit], ["bjStand", C.bjStand], ["bjDouble", C.bjDouble]]) if (sheet.querySelector("#" + id)) sheet.querySelector("#" + id).onclick = () => { fn(); Sfx.click(); again(); };
  }
  function mallMenu(v) {
    const lv = (t, k) => t.menu === "foodcourt" ? "B1" : "Level " + (1 + k % 3);
    const col = { clothes: "#e9b6d8", food: "#ffc27a", gear: "#9cc0e6" };
    const list = v.tenants.map((t, k) => ({ name: t.name, sub: t.kind + " · " + lv(t, k), swatch: col[t.service] || "#ccc", tag: "Enter ›", ownedTag: true, act: () => shopMenu({ ...t, id: v.id + ":" + t.id, mall: v, x: v.x, y: v.y }) }));
    const sheet = frame(v.name, "SHOPPING MALL · DIRECTORY", cashline() + rowsHTML(list) + "<p>Health " + Math.round(G.p.hp) + " / 100 · Armor " + Math.round(G.p.armor) + " / 100. Food heals you — the food court is in the basement.</p>");
    bindRows(sheet, list);
  }
  function foodMenu(v) {
    const menu = (D.menus[v.menu] || D.food).filter(f => !v.only || v.only.includes(f.id));
    const list = menu.map(f => ({ name: f.name, sub: "+" + f.heal + " health", tag: money(f.price), disabled: G.p.hp >= 100, act: () => G.eat(f.id) }));
    const armed = G.canRob();
    if (!v.mall) list.push({ name: "Rob the register", sub: armed ? "Point your " + D.weapons[G.p.cur].name + " at the cashier (+2★)" : "You'd need a gun in your hand", tag: "$$$", disabled: !armed, act: () => G.rob() });
    const sheet = frame(v.name, v.kind.toUpperCase(), cashline() + rowsHTML(list) + "<p>Health " + Math.round(G.p.hp) + " / 100</p>");
    bindRows(sheet, list);
  }
  function fbiMenu(v) { // the field office: the Giorno case file, and work for an informant
    const F = G.S.fbi, J = G.FBI_JOBS, ev = Math.round(F.ev), gbar = (n, col) => '<span class="gbar"><span class="fill" style="width:' + Math.max(2, Math.min(100, n)) + "%;background:" + col + '"></span></span>';
    const list = [];
    if (F.job) list.push({ name: "Call off the current job", sub: J[F.job.kind].name, tag: "", act: () => { G.fbiQuit(); shopMenu(v, true); } });
    else if (F.raided) list.push({ name: J.tail.name, sub: "The Family is rebuilding. The Bureau still pays for eyes on its couriers.", tag: "+" + money(1500), act: () => G.fbiStart("tail") });
    else {
      list.push({ name: J.tail.name, sub: J.tail.sub + (F.tails ? " · done " + F.tails + "×" : ""), tag: "+" + money(J.tail.pay), act: () => G.fbiStart("tail") });
      list.push({ name: J.wire.name, sub: F.wire ? "Done · the salon is bugged" : J.wire.sub, tag: F.wire ? "✓" : "+" + money(J.wire.pay), disabled: F.wire, act: () => G.fbiStart("wire") });
      list.push({ name: J.raid.name, sub: ev >= 100 ? J.raid.sub + " Lose any heat before you get there." : "Needs the full case · evidence " + ev + "%", tag: "+" + money(J.raid.pay), disabled: ev < 100, act: () => G.fbiStart("raid") });
    }
    const file = F.raided
      ? "<p><b>Case closed.</b> The raid on the Giorno Grand Casino put the Family's lieutenants in federal custody. The Godfather is still out there.</p>"
      : "<p>The Giorno Family washes its casino take through <b>Bayfront Sands</b>. They don't know the Bureau has run the Sands for two years. Help us build the case and we'll pay — and the Family never learns your name.</p>";
    const sheet = frame(v.name, "OPERATION HIGH ROLLER · CASE FILE", '<div class="gstats"><span>Evidence<b>' + ev + "%</b>" + gbar(ev, "#8fb4ff") + "</span><span>Bagmen tailed<b>" + F.tails + "</b></span><span>Salon wired<b>" + (F.wire ? "Yes" : "No") + "</b></span></div>" + file + rowsHTML(list));
    bindRows(sheet, list);
  }
  function dispatchMenu(v) {
    const list = G.FREIGHT.map(f => { const d = W.byId[f.id]; return { name: f.name, sub: (hyp(d.x - v.x, d.y - v.y) / 8000).toFixed(1) + " km · any vehicle", tag: "+" + money(f.reward), act: () => G.startDelivery(f.id) }; });
    if (G.S.delivery) list.unshift({ name: "Abandon current delivery", sub: G.S.delivery.name, tag: "", act: () => { G.cancelDelivery(); shopMenu(v, true); } });
    const sheet = frame(v.name, "FREIGHT JOBS", "<p>Pick a load, drive it to the drop-off and slow down to unload. Longer hauls pay more.</p>" + rowsHTML(list));
    bindRows(sheet, list);
  }
  function clothesMenu(v) {
    const st = shopState;
    st.slot = st.slot || "top";
    st.look = st.look || { ...G.p.look };
    const items = D.clothes.filter(c => c.slot === st.slot && (!c.tier || c.tier === v.tier || G.p.wardrobe.includes(c.id)));
    const sel = st.sel && D.clothesById[st.sel];
    const list = items.map(c => {
      const owned = G.p.wardrobe.includes(c.id) || c.price === 0, wearing = G.p.look[c.slot] === c.id;
      return { name: c.name, sel: st.look[c.slot] === c.id, swatch: c.color || "transparent", tag: wearing ? "Wearing" : owned ? "Owned" : money(c.price), ownedTag: owned, act: () => { st.look[c.slot] = c.id; st.sel = c.id; clothesMenu(v); } };
    });
    const buyLabel = sel ? (G.p.look[sel.slot] === sel.id ? "Wearing" : G.p.wardrobe.includes(sel.id) || !sel.price ? "Wear it" : "Buy & wear · " + money(sel.price)) : "Pick something";
    const sheet = frame(v.name, v.tier === "lux" ? "DESIGNER BOUTIQUE" : "CLOTHES & ACCESSORIES", cashline() + '<div class="split"><div class="preview"><canvas id="doll" width="200" height="300"></canvas><span class="tag">FITTING ROOM</span></div><div><div class="tabs">' + D.slots.map(s => '<button data-slot="' + s + '"' + (s === st.slot ? ' class="on"' : "") + ">" + D.slotNames[s] + "</button>").join("") + "</div>" + '<div class="actions" style="margin:0 0 10px"><button class="btn primary" id="buy"' + (sel && G.p.look[sel.slot] !== sel.id ? "" : " disabled") + ">" + buyLabel + '</button><button class="btn" id="revert">Reset preview</button></div>' + rowsHTML(list) + "</div></div>", true);
    A.doll(sheet.querySelector("#doll").getContext("2d"), st.look, 200, 300);
    sheet.querySelectorAll("[data-slot]").forEach(b => b.onclick = () => { st.slot = b.dataset.slot; st.sel = null; clothesMenu(v); });
    bindRows(sheet, list);
    sheet.querySelector("#buy").onclick = () => { if (sel && G.buyClothes(sel.id)) { st.look = { ...G.p.look }; st.sel = null; } };
    sheet.querySelector("#revert").onclick = () => { st.look = { ...G.p.look }; st.sel = null; clothesMenu(v); };
  }
  function gunsMenu(v) {
    const list = D.weaponOrder.filter(w => w !== "fist").map(w => {
      const wp = D.weapons[w], own = G.owned(w);
      return { name: wp.name, icon: w, sub: own ? "Ammo: " + G.p.weapons[w] + " · buy +" + wp.ammo.n : (wp.rocket ? "Rocket launcher" : wp.thrown ? "Throw with G" : "Damage " + wp.dmg * (wp.pellets || 1) + " · range " + Math.round(wp.range / 8) + " m" + (wp.auto ? " · full-auto" : "")), tag: own ? money(wp.ammo.price) : money(wp.price), act: () => G.buyWeapon(w) };
    });
    list.push({ name: "Body armor", sub: "Armor " + Math.round(G.p.armor) + " / 100", swatch: "#3a6fb0", tag: money(250), act: () => G.buyArmor() });
    if (v.range) list.push({ name: "Target challenge", sub: "15 seconds · $15 per hit", swatch: "#c9493a", tag: "Play", ownedTag: true, act: () => G.setMode("range") });
    const sheet = frame(v.name, "WEAPONS · AMMO · ARMOR", cashline() + rowsHTML(list) + "<p>Firing in public draws the police. Drive-bys work with the pistol and SMG.</p>");
    bindRows(sheet, list);
  }
  function carPreview(cv, spec, t) {
    const c = cv.getContext("2d"), w = cv.width, h = cv.height;
    c.clearRect(0, 0, w, h);
    const M = D.vehicles[spec.model];
    const s = Math.min((w - 50) / M.len, (h - 40) / (M.wid * 1.7));
    c.save(); c.translate(w / 2, h / 2); c.scale(s, s);
    if (spec.neon) { c.globalAlpha = .6; A.ellipse(c, 0, 0, M.len * .75, M.wid, spec.neon); c.globalAlpha = 1; }
    A.car(c, { ...spec, x: 0, y: 0, a: 0, hp: M.hp, maxHp: M.hp, driver: null }, t);
    c.restore();
  }
  function sprayMenu(v) {
    const car = G.p.car;
    if (!car) { G.closeShop(); return; }
    const st = shopState;
    if (!st.opt) st.opt = { color: car.color, color2: car.color2 || "", livery: car.livery || "none", neon: car.neon || "" };
    const o = st.opt, quote = G.sprayQuote(o);
    const sw = (key, list, none) => '<div class="swatches">' + (none ? '<button class="swatch none' + (!o[key] ? " on" : "") + '" data-k="' + key + '" data-v="" aria-label="None"></button>' : "") + list.map(p => '<button class="swatch' + (o[key] === p.color ? " on" : "") + '" data-k="' + key + '" data-v="' + p.color + '" style="background:' + p.color + '" title="' + p.name + '" aria-label="' + p.name + '"></button>').join("") + "</div>";
    const sheet = frame(v.name, "RESPRAY · REPAIR · MODS", cashline() + '<div class="split"><div class="preview"><canvas id="carPrev" width="240" height="160"></canvas><span class="tag">' + esc(car.M.name) + " · " + Math.round(car.hp / car.maxHp * 100) + '% condition</span></div><div>' +
      '<div class="rows"><button class="offer" id="quick"><span>Quick respray<small>Random colour, full repair' + (G.wanted.level ? ", lose the cops" : "") + "</small></span><strong>" + money(D.sprayPrices.quick) + "</strong></button></div>" +
      "<h3>Primary colour · " + money(D.sprayPrices.primary) + "</h3>" + sw("color", D.paints) +
      "<h3>Secondary colour · " + money(D.sprayPrices.secondary) + "</h3>" + sw("color2", D.paints, true) +
      '<h3>Livery</h3><div class="tabs">' + D.liveries.map(l => '<button data-liv="' + l.id + '"' + (o.livery === l.id ? ' class="on"' : "") + ">" + l.name + (l.price ? " · $" + l.price : "") + "</button>").join("") + "</div>" +
      '<h3>Neon underglow</h3><div class="tabs">' + D.neons.map(n => '<button data-neon="' + n.id + '"' + (o.neon === n.id ? ' class="on"' : "") + ">" + n.name + (n.price ? " · $" + n.price : "") + "</button>").join("") + "</div>" +
      '<div class="actions"><button class="btn primary" id="apply">' + (quote ? "Apply · " + money(quote) : G.wanted.level ? "Respray to lose the cops" : "No changes") + '</button><button class="btn" id="leave">Drive out</button></div></div></div>', true);
    carPreview(sheet.querySelector("#carPrev"), { ...car, ...o, color2: o.color2 || null }, G.elapsed);
    sheet.querySelectorAll("[data-k]").forEach(b => b.onclick = () => { o[b.dataset.k] = b.dataset.v; Sfx.click(); sprayMenu(v); });
    sheet.querySelectorAll("[data-liv]").forEach(b => b.onclick = () => { o.livery = b.dataset.liv; sprayMenu(v); });
    sheet.querySelectorAll("[data-neon]").forEach(b => b.onclick = () => { o.neon = b.dataset.neon; sprayMenu(v); });
    sheet.querySelector("#quick").onclick = () => { if (G.sprayApply({ quick: true })) { st.opt = null; } };
    sheet.querySelector("#apply").onclick = () => { if (G.wanted.level && !quote) { G.sprayApply({ quick: true }); st.opt = null; return; } if (G.sprayApply({ ...o })) st.opt = null; };
    sheet.querySelector("#apply").disabled = !quote && !G.wanted.level;
    sheet.querySelector("#leave").onclick = () => view("play");
  }
  function dealerMenu(v) {
    const st = shopState, models = D.dealers[v.tier] || [];
    st.model = st.model || models[0];
    st.color = st.color || D.paints[0].color;
    const M = D.vehicles[st.model];
    const list = models.map(m => { const X = D.vehicles[m]; return { name: X.name, sub: X.cls, sel: m === st.model, tag: money(X.price), act: () => { st.model = m; dealerMenu(v); } }; });
    const bar = (label, val) => '<div class="stat"><span>' + label + '</span><i><b style="width:' + Math.round(Math.min(1, val) * 100) + '%"></b></i></div>';
    const sheet = frame(v.name, v.tier === "lux" ? "LUXURY & PERFORMANCE" : v.tier === "offroad" ? "TRUCKS & OFF-ROAD" : "NEW & USED", cashline() + '<div class="split"><div><div class="preview"><canvas id="carPrev" width="240" height="160"></canvas><span class="tag">' + esc(M.name) + "</span></div>" +
      bar("Top speed", M.max / 565) + bar("Acceleration", M.accel / 285) + bar("Handling", M.grip * M.steer / 28) + bar("Toughness", M.hp / 2200) + (M.offroad ? '<p>Off-road capable</p>' : "") +
      "<h3>Colour</h3>" + '<div class="swatches">' + D.paints.map(p => '<button class="swatch' + (st.color === p.color ? " on" : "") + '" data-c="' + p.color + '" style="background:' + p.color + '" aria-label="' + p.name + '"></button>').join("") + "</div></div><div>" + rowsHTML(list) +
      '<div class="actions"><button class="btn primary" id="buy">Buy ' + esc(M.name) + " · " + money(M.price) + "</button></div><p>Garage: " + G.S.garage.length + " / 12 cars. New cars are delivered to the showroom floor.</p></div></div>", true);
    carPreview(sheet.querySelector("#carPrev"), { model: st.model, color: st.color }, G.elapsed);
    sheet.querySelectorAll("[data-c]").forEach(b => b.onclick = () => { st.color = b.dataset.c; dealerMenu(v); });
    bindRows(sheet, list);
    sheet.querySelector("#buy").onclick = () => G.buyCar(st.model, st.color);
  }
  function propertyMenu(v) {
    const own = G.S.props.includes(v.id);
    if (!own) {
      const sheet = frame(v.name, "PROPERTY FOR SALE", cashline() + "<p>" + esc(W.district(v.x, v.y)) + ". Owning it gives you a save point, a respawn spot and access to your garage from here.</p>" + '<div class="actions"><button class="btn primary" id="buy">Buy · ' + money(v.price) + "</button></div>");
      sheet.querySelector("#buy").onclick = () => G.buyProperty(v.id);
      return;
    }
    const near = G.S.lastCar && !G.S.lastCar.dead && hyp(G.S.lastCar.x - v.x, G.S.lastCar.y - v.y) < 160 ? G.S.lastCar : null;
    const list = G.S.garage.map(g => { const M = D.vehicles[g.model], out = E.vehicles.some(q => q.gid === g.gid); return { name: M.name, sub: M.cls + (out ? " · out on the street" : " · in the garage") + (g.neon ? " · neon" : ""), swatch: g.color, tag: "Take out", act: () => G.retrieveCar(g.gid) }; });
    const sheet = frame(v.name, v.id === "motel" ? "SAFEHOUSE" : "YOUR PROPERTY", cashline() + '<div class="actions"><button class="btn primary" id="save">Save game</button>' + (near ? '<button class="btn" id="store">Store the ' + esc(near.M.name) + "</button>" : "") + "</div><h3>Garage · " + G.S.garage.length + " / 12</h3>" + (list.length ? rowsHTML(list) : "<p>No cars yet — buy one at a dealer, or drive one here and store it.</p>") + (G.S.garage.length > 1 ? '<h3>Sell a car (50%)</h3><div class="tabs">' + G.S.garage.map(g => '<button data-sell="' + g.gid + '">' + D.vehicles[g.model].name + " · $" + Math.floor(D.vehicles[g.model].price * .5).toLocaleString() + "</button>").join("") + "</div>" : ""));
    sheet.querySelector("#save").onclick = () => { G.saveAt(v.id); propertyMenu(v); };
    if (near) sheet.querySelector("#store").onclick = () => G.storeCar();
    bindRows(sheet, list);
    sheet.querySelectorAll("[data-sell]").forEach(b => b.onclick = () => G.sellCar(+b.dataset.sell));
  }

  // ---------------------------------------------------------------- map
  const FILTERS = { all: "All", shops: "Shops", races: "Races", homes: "Homes", services: "Services", sights: "Sights", gangs: "Gangs" };
  const cat = v => v.gang ? "gangs" : v.via || v.points ? "races" : ({ clothes: "shops", guns: "shops", spray: "shops", dealer: "shops", food: "shops", mart: "shops", property: "homes", safehouse: "homes", hospital: "services", police: "services", dispatch: "services", landmark: "sights", mall: "shops", mosque: "sights", casino: "shops" })[v.service];
  function mapMenu() {
    const pb = G.worldPos();
    mapState = mapState || { cx: pb.x, cy: pb.y, units: 22, sel: null, filter: "all" };
    const sheet = frame("County map", "SUNDOWN COUNTY ATLAS", '<div class="atlas"><div class="mapwrap"><canvas id="atlas" aria-label="County map. Tap a place or point to select it."></canvas><div class="zoom"><button data-z="in" aria-label="Zoom in">+</button><button data-z="out" aria-label="Zoom out">−</button><button data-z="all">County</button><button data-z="me">Me</button><button data-z="turf"' + (Scene.overlay.turf ? ' class="on"' : "") + ' aria-label="Show gang turf">Turfs</button></div></div><div><div class="tabs">' + Object.entries(FILTERS).map(([k, n]) => '<button data-f="' + k + '"' + (mapState.filter === k ? ' class="on"' : "") + ">" + n + "</button>").join("") + '</div><div class="destlist"></div></div></div><div class="atlas-foot" id="mapdetail"></div><div class="actions"><button class="btn primary" id="mark">Set GPS route</button><button class="btn" id="go">Fast travel</button><button class="btn" id="clear">Clear route</button><button class="btn" id="gangFile">Gang file</button></div>', true);
    sheet.querySelector("#gangFile").onclick = () => gangMenu();
    const ca = sheet.querySelector("#atlas");
    const all = [...W.places, ...W.races.map(r => ({ ...r, icon: "flag", color: "#ffcf7a", service: "race", race: true, kind: r.kind + " · $" + r.prize.toLocaleString() })), ...(typeof Gangs !== "undefined" ? Gangs.hideouts() : [])];
    Scene.overlay.turf = mapState.filter === "gangs" || !!mapState.turf;
    const fillList = () => {
      const box = sheet.querySelector(".destlist");
      box.innerHTML = "";
      const shown = all.filter(v => mapState.filter === "all" ? !v.gang : cat(v) === mapState.filter).sort((a, b) => distTo(a) - distTo(b));
      for (const v of shown) {
        const b = document.createElement("button");
        b.className = "dest" + (mapState.sel && mapState.sel.id === v.id ? " sel" : "");
        b.innerHTML = '<canvas width="20" height="20"></canvas><span>' + esc(v.name) + "<small>" + esc(v.kind) + " · " + (distTo(v) / 8000).toFixed(1) + " km</small></span>";
        const c = b.querySelector("canvas").getContext("2d"); c.fillStyle = "#24312a"; c.beginPath(); c.arc(10, 10, 9, 0, 7); c.fill(); Scene.icon(c, v.icon, 10, 10, .95, v.color);
        b.onclick = () => { mapState.sel = v; mapState.cx = v.x; mapState.cy = v.y; mapState.units = Math.min(mapState.units, 10); paint(); fillList(); };
        box.append(b);
      }
    };
    const paint = () => {
      if (!ca.isConnected) return;
      ca.width = Math.max(1, ca.clientWidth); ca.height = Math.max(1, ca.clientHeight);
      const s = mapState, v = s.sel;
      Scene.map(ca.getContext("2d"), ca.width, ca.height, s.cx, s.cy, s.units, v, G.elapsed);
      const det = sheet.querySelector("#mapdetail");
      det.textContent = v ? v.name + " · " + W.district(v.x, v.y) + " · " + (distTo(v) / 8000).toFixed(1) + " km" + (v.prize ? " · $" + v.prize.toLocaleString() + " purse" : "") + (v.price && !G.S.props.includes(v.id) ? " · for sale $" + v.price.toLocaleString() : "") : "Tap a place on the map or in the list.";
      sheet.querySelector("#mark").disabled = !v;
      sheet.querySelector("#go").disabled = !(v && v.id) || !!(v && v.noTravel);
    };
    const zoom = (m, f = 1) => {
      const s = mapState;
      if (m === "turf") { s.turf = !Scene.overlay.turf; Scene.overlay.turf = s.turf || s.filter === "gangs"; const tb = sheet.querySelector('[data-z="turf"]'); if (tb) tb.classList.toggle("on", Scene.overlay.turf); paint(); return; }
      if (m === "all") { s.cx = W.width / 2; s.cy = W.height / 2; s.units = Math.max(W.width / ca.clientWidth, W.height / ca.clientHeight) * 1.02; }
      else if (m === "me") { const b = G.worldPos(); s.cx = b.x; s.cy = b.y; s.units = 10; }
      else s.units = W.clamp(s.units * (m === "in" ? .6 : 1.65) * f, 2.5, 220);
      paint();
    };
    sheet.querySelectorAll("[data-z]").forEach(b => b.onclick = () => zoom(b.dataset.z));
    sheet.querySelectorAll("[data-f]").forEach(b => b.onclick = () => {
      mapState.filter = b.dataset.f; sheet.querySelectorAll("[data-f]").forEach(x => x.classList.toggle("on", x === b));
      Scene.overlay.turf = mapState.filter === "gangs" || !!mapState.turf;
      const tb = sheet.querySelector('[data-z="turf"]'); if (tb) tb.classList.toggle("on", Scene.overlay.turf);
      if (mapState.filter === "gangs") zoom("all"); else paint();
      fillList();
    });
    const pts = new Map();
    let drag = null, pinch = null;
    ca.onpointerdown = e => { ca.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 1) drag = { x: e.clientX, y: e.clientY, cx: mapState.cx, cy: mapState.cy, moved: false }; else { const [a, b] = [...pts.values()]; pinch = { d: hyp(a.x - b.x, a.y - b.y), units: mapState.units }; drag = null; } };
    ca.onpointermove = e => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size >= 2) { const [a, b] = [...pts.values()]; mapState.units = W.clamp(pinch.units * pinch.d / Math.max(10, hyp(a.x - b.x, a.y - b.y)), 2.5, 220); paint(); return; }
      if (!drag) return;
      if (hyp(e.clientX - drag.x, e.clientY - drag.y) > 6) drag.moved = true;
      mapState.cx = W.clamp(drag.cx - (e.clientX - drag.x) * mapState.units, 0, W.width);
      mapState.cy = W.clamp(drag.cy - (e.clientY - drag.y) * mapState.units, 0, W.height);
      paint();
    };
    ca.onpointerup = ca.onpointercancel = e => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (drag && !drag.moved && e.type === "pointerup") {
        const r = ca.getBoundingClientRect(), s = mapState;
        const loc = { x: W.clamp(s.cx + (e.clientX - r.left - r.width / 2) * s.units, 8, W.width - 8), y: W.clamp(s.cy + (e.clientY - r.top - r.height / 2) * s.units, 8, W.height - 8), name: "Custom point" };
        const near = all.slice().sort((a, b) => hyp(a.x - loc.x, a.y - loc.y) - hyp(b.x - loc.x, b.y - loc.y))[0];
        s.sel = hyp(near.x - loc.x, near.y - loc.y) < 14 * s.units ? near : loc;
        paint(); fillList();
      }
      drag = null;
    };
    ca.onwheel = e => { e.preventDefault(); zoom(e.deltaY < 0 ? "in" : "out"); };
    sheet.querySelector("#mark").onclick = () => { if (mapState.sel) G.waypoint(mapState.sel); };
    sheet.querySelector("#go").onclick = () => { const v = mapState.sel; if (!v) return; if (v.race) { G.travel({ x: v.x - 60, y: v.y, name: v.name }); } else G.travel(v); };
    sheet.querySelector("#clear").onclick = () => { G.waypoint(null); };
    fillList();
    requestAnimationFrame(paint);
  }

  // ---------------------------------------------------------------- input
  const handled = new Set(["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d", " ", "shift"]);
  document.addEventListener("keydown", e => {
    const k = e.key.toLowerCase();
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (!started) { if (k === "enter" || k === " ") { e.preventDefault(); if (!$("#play").hidden) begin(true); } return; }
    if (G.mode !== "play") {
      if (k === "escape") { e.preventDefault(); view("play"); }
      else if (k === "m" && (G.mode === "map" || G.mode === "pause")) view(G.mode === "map" ? "play" : "map");
      return;
    }
    if (k.length === 1 && /[a-z]/.test(k) && !e.repeat) G.typeLetter(k);
    if (handled.has(k) || "fejqghtmpc1234567".includes(k) || k === "escape" || k === "enter") e.preventDefault();
    if (e.repeat) return;
    if (handled.has(k)) G.input.add(k);
    switch (k) {
      case "f": G.enterExit(); break;
      case "e": case "enter": G.action(); break;
      case "q": G.cycleWeapon(1); break;
      case "g": G.throwGrenade(); break;
      case "h": horn(); break;
      case "t": G.toggleTaxi(); break;
      case "j": G.aim.active = false; G.S.fireHeld = true; break;
      case "m": view("map"); break;
      case "c": cycleZoom(); break;
      case "escape": case "p": view("pause"); break;
      default: if (k >= "1" && k <= "7") { const w = D.weaponOrder[+k - 1]; if (G.owned(w)) G.selectWeapon(w); }
    }
  });
  document.addEventListener("keyup", e => { const k = e.key.toLowerCase(); G.input.delete(k); if (k === "j") G.S.fireHeld = false; });
  function horn() {
    const v = G.p.car;
    if (!v) return;
    if (v.model === "police" || v.model === "medic") { v.siren = !v.siren; return; }
    Sfx.horn();
    E.scare(v.x + Math.cos(v.a) * 60, v.y + Math.sin(v.a) * 60, 80, v);
  }
  let zoomMode = 0;
  function cycleZoom() { zoomMode = (zoomMode + 1) % 3; toast("Camera · " + ["Normal", "Far", "Close"][zoomMode]); }
  window.addEventListener("blur", () => { G.input.clear(); G.S.fireHeld = false; G.save(); });
  window.addEventListener("pagehide", () => G.save());
  document.addEventListener("visibilitychange", () => { if (document.hidden) { G.input.clear(); G.save(); if (G.mode === "play" && !G.p.dead) view("pause"); } });

  // mouse aim
  const cv = $("#world");
  let mouse = null;
  cv.addEventListener("mousemove", e => { if (body.classList.contains("touch")) return; mouse = { x: e.clientX, y: e.clientY }; G.aim.active = true; });
  cv.addEventListener("mousedown", e => { if (body.classList.contains("touch")) return; if (e.button === 0) { mouse = { x: e.clientX, y: e.clientY }; G.aim.active = true; G.aim.down = true; G.S.fireHeld = true; } });
  window.addEventListener("mouseup", () => { if (!body.classList.contains("touch")) { G.aim.down = false; G.S.fireHeld = false; } });
  cv.addEventListener("mouseleave", () => { G.aim.active = false; G.aim.down = false; G.S.fireHeld = false; });
  cv.addEventListener("wheel", e => { e.preventDefault(); G.cycleWeapon(e.deltaY > 0 ? 1 : -1); }, { passive: false });
  cv.addEventListener("contextmenu", e => e.preventDefault());
  let touchAim = null;
  function updateAim() {
    if (touchAim) {
      const b = G.p.car || G.p, l = hyp(touchAim.dx, touchAim.dy) || 1;
      G.aim.active = true; G.aim.x = b.x + touchAim.dx / l * 240; G.aim.y = b.y + touchAim.dy / l * 240;
      return;
    }
    if (!mouse || !G.aim.active || body.classList.contains("touch")) return;
    const r = cv.getBoundingClientRect(), w = Scene.toWorld(mouse.x - r.left, mouse.y - r.top);
    G.aim.x = w.x; G.aim.y = w.y;
  }

  // touch
  const enableTouch = () => { if (!body.classList.contains("touch")) { body.classList.add("touch"); G.S.touch = true; G.aim.active = false; } };
  window.addEventListener("touchstart", enableTouch, { passive: true });
  if (matchMedia("(pointer: coarse)").matches) enableTouch();
  const zone = $("#stickZone"), baseEl = $("#stickBase"), knob = $("#stickKnob");
  let stickId = null;
  const stickMove = e => {
    const r = baseEl.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width / 2;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const d = hyp(dx, dy);
    if (d > R) { dx = dx / d * R; dy = dy / d * R; }
    knob.style.transform = "translate(" + dx + "px," + dy + "px)";
    G.stick.x = dx / R; G.stick.y = dy / R; G.stick.active = true;
  };
  zone.addEventListener("pointerdown", e => {
    e.preventDefault();
    if (stickId !== null) return;
    stickId = e.pointerId;
    zone.setPointerCapture(e.pointerId);
    const zr = zone.getBoundingClientRect(), R = baseEl.offsetWidth / 2;
    baseEl.style.left = Math.max(4, e.clientX - zr.left - R) + "px";
    baseEl.style.top = Math.max(4, e.clientY - zr.top - R) + "px";
    baseEl.style.bottom = "auto";
    baseEl.classList.add("live");
    zone.classList.add("active");
    stickMove(e);
  });
  zone.addEventListener("pointermove", e => { if (e.pointerId === stickId) stickMove(e); });
  const stickEnd = e => { if (e.pointerId !== stickId) return; stickId = null; knob.style.transform = ""; G.stick.x = G.stick.y = 0; G.stick.active = false; baseEl.style.left = baseEl.style.top = baseEl.style.bottom = ""; baseEl.classList.remove("live"); zone.classList.remove("active"); };
  zone.addEventListener("pointerup", stickEnd);
  zone.addEventListener("pointercancel", stickEnd);
  document.querySelectorAll("[data-hold]").forEach(b => {
    b.addEventListener("pointerdown", e => { e.preventDefault(); b.setPointerCapture(e.pointerId); G.input.add(b.dataset.hold); b.classList.add("on"); });
    const up = () => { G.input.delete(b.dataset.hold); b.classList.remove("on"); };
    b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up); b.addEventListener("lostpointercapture", up);
  });
  const tap = (id, f) => $(id).addEventListener("pointerdown", e => { e.preventDefault(); f(); });
  tap("#tCar", () => G.enterExit());
  tap("#tUse", () => G.action());
  tap("#tWeapon", () => G.cycleWeapon(1));
  tap("#tHorn", horn);
  const fire = $("#tFire"), aimDot = $("#aimDot");
  let fireC = null, fireId = null;
  fire.addEventListener("pointerdown", e => {
    e.preventDefault();
    fire.setPointerCapture(e.pointerId);
    fireId = e.pointerId;
    const r = fire.getBoundingClientRect();
    fireC = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    G.S.fireHeld = true; fire.classList.add("on");
  });
  fire.addEventListener("pointermove", e => {
    if (e.pointerId !== fireId || !fireC) return;
    const dx = e.clientX - fireC.x, dy = e.clientY - fireC.y, d = hyp(dx, dy);
    if (d > 16) { touchAim = { dx, dy }; const k = Math.min(1, d / 50) * 26 / d; aimDot.style.transform = "translate(" + dx * k + "px," + dy * k + "px)"; aimDot.style.opacity = 1; G.S.aimLine = true; }
    else { touchAim = null; aimDot.style.opacity = 0; G.S.aimLine = false; G.aim.active = false; }
  });
  const fireUp = () => { G.S.fireHeld = false; fire.classList.remove("on"); fireId = null; fireC = null; touchAim = null; G.S.aimLine = false; G.aim.active = false; aimDot.style.opacity = 0; aimDot.style.transform = ""; };
  fire.addEventListener("pointerup", fireUp); fire.addEventListener("pointercancel", fireUp); fire.addEventListener("lostpointercapture", fireUp);

  // ---------------------------------------------------------------- HUD
  const txt = (id, s) => { const el = document.getElementById(id); if (el.textContent !== s) el.textContent = s; };
  let shownCash = G.p.cash, lastDistrict = "", lastWeapon = "", lastAmmo = "";
  function drawWeapon(force) {
    const w = G.p.cur, ammo = w === "fist" ? "" : String(G.p.weapons[w] ?? 0);
    if (!force && w === lastWeapon && ammo === lastAmmo) return;
    lastWeapon = w; lastAmmo = ammo;
    const c = $("#weaponIcon").getContext("2d");
    c.clearRect(0, 0, 96, 56);
    A.weaponIcon(c, w, 48, 28, 2.2);
    txt("ammo", ammo);
    body.classList.toggle("drivegun", !!(D.weapons[w].driveby || w === "pistol"));
  }
  function hud(dt) {
    const p = G.p, S = G.S;
    shownCash += (p.cash - shownCash) * Math.min(1, dt * 8);
    if (Math.abs(p.cash - shownCash) < 1) shownCash = p.cash;
    txt("money", money(Math.round(shownCash)));
    $("#hpbar").style.width = Math.max(0, p.hp) + "%";
    $("#arbar").style.width = p.armor + "%";
    $(".bar.ar").classList.toggle("empty", p.armor <= 0);
    const lvl = G.wanted.level, starHTML = "<b>★</b>".repeat(lvl) + "☆".repeat(5 - lvl);
    const st = $("#stars");
    if (st.innerHTML !== starHTML) st.innerHTML = starHTML;
    st.classList.toggle("evade", lvl > 0 && !G.wanted.seen);
    if (typeof Gangs !== "undefined") {
      const gw = Gangs.IDS.filter(g => Gangs.war(g) > 0).map(g => '<span style="--gc:' + Gangs.GANGS[g].color + '">' + Gangs.GANGS[g].short + " " + "●".repeat(Gangs.war(g)) + "○".repeat(3 - Gangs.war(g)) + "</span>").join("");
      const gEl = $("#gangWar");
      if (gEl && gEl.innerHTML !== gw) gEl.innerHTML = gw;
    }
    const m = Math.floor(G.clock);
    txt("clock", String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"));
    drawWeapon(false);
    body.classList.toggle("driving", !!p.car);
    const b = G.worldPos(), turf = !G.S.inside && typeof Gangs !== "undefined" ? Gangs.ownerAt(b.x, b.y) : null;
    const d = G.S.inside ? G.S.inside.venue.name : W.district(b.x, b.y) + (turf ? "|" + turf : "");
    if (d !== lastDistrict) {
      lastDistrict = d;
      const a = $("#areaName");
      a.querySelector("small").textContent = G.S.inside ? "Shopping mall" : W.area(b.x, b.y) + (turf ? " · " + Gangs.GANGS[turf].name + " turf" : "");
      a.querySelector("span").textContent = d.split("|")[0];
      a.classList.add("on");
      clearTimeout(areaT); areaT = setTimeout(() => a.classList.remove("on"), 3400);
    }
    // speedo
    const sp = $("#speedo");
    sp.hidden = !p.car;
    if (p.car) sp.querySelector("b").textContent = Math.round(E.speedOf(p.car) * .45);
    // respawn button on WASTED / BUSTED
    const rb = $("#respawnBtn");
    if (rb) {
      const show = p.dead && S.deathT > .6;
      rb.hidden = !show;
      if (show) { const left = Math.max(0, Math.ceil(3.4 - S.deathT)), lbl = "Respawn now" + (left ? " · " + left : ""); if (rb.textContent !== lbl) rb.textContent = lbl; }
    }
    // prompt
    const touch = body.classList.contains("touch"), key = (k, label) => touch ? '<span class="kbd">' + label + "</span>" : "<kbd>" + k + "</kbd>";
    let html = "";
    if (G.S.inside) { const h = G.insideHint(); if (h) html = key("E", "USE") + esc(h); }
    else if (!S.cut && !p.dead) {
      const v = G.nearVenue(), r = G.race;
      if (r && r.phase === "intro") html = key("E", "USE") + "Skip intro";
      else if (!r && v && v.service !== "landmark" && v.service !== "mosque" && !(p.car && v.service !== "spray")) html = key("E", "USE") + esc(v.name);
      else if (!r && v && v.service === "spray" && !p.car) html = "Drive a car into the bay";
      else if (!p.car) { const nv = G.nearestVehicle(); if (nv) html = key("F", "CAR") + (nv.driver === "npc" ? "Carjack " : "Enter ") + esc(nv.M.name); }
      else if (p.car.model === "cab" && !S.taxi) html = key("T", "USE") + "Go on taxi duty";
    }
    const pr = $("#prompt");
    if (pr.innerHTML !== html) pr.innerHTML = html;
    pr.hidden = !html;
    // race / jobs
    const r = G.race, rh = $("#raceHud"), jh = $("#jobHud");
    rh.hidden = !(r && (r.phase === "run" || r.phase === "count"));
    if (!rh.hidden) {
      const cps = r.route.checkpoints, lap = cps[Math.min(r.cp, cps.length - 1)].lap + 1;
      const h2 = '<span class="pos">' + ["1st", "2nd", "3rd", "4th"][r.place - 1] + "</span><span>CP " + r.cp + "/" + cps.length + "</span>" + (r.rc.laps > 1 ? "<span>LAP " + lap + "/" + r.rc.laps + "</span>" : "") + "<span>" + fmtTime(r.time) + "</span>" + (r.out > 0 ? "<small>back in the car! " + Math.ceil(8 - r.out) + "s</small>" : "");
      if (rh.innerHTML !== h2) rh.innerHTML = h2;
    }
    let job = "";
    if (!r && S.taxi) job = S.taxi.stage === "pickup" ? "TAXI · pick up the fare (green ring)" : S.taxi.stage === "drop" ? "TAXI · " + esc(S.taxi.dest.name) + " · " + Math.max(0, Math.ceil(S.taxi.timer)) + "s · streak " + S.taxi.streak : "TAXI · finding a fare…";
    else if (!r && S.delivery) { const dv = W.byId[S.delivery.dest]; job = "CARGO → " + esc(dv.name) + " · " + (distTo(dv) / 8000).toFixed(1) + " km" + (p.car ? "" : " · get a vehicle"); }
    else if (!r && S.fbi.job) {
      const j = S.fbi.job, km = q => (distTo(q) / 8000).toFixed(1) + " km";
      if (j.kind === "tail") job = j.phase === "go" ? "FBI · find the bagman's car in Chinatown · " + km(W.byId.temple) : "FBI · TAIL · " + Math.round(distTo(j.car) / 8) + " m" + (j.near > .6 ? ' · <b class="warn">TOO CLOSE</b>' : j.far > 3 ? ' · <b class="warn">LOSING HIM</b>' : "");
      else if (j.kind === "wire") job = j.phase === "go" ? "FBI · get to Bayfront Sands · " + km(W.byId.sands) : "FBI · plant the wire by the salon door" + (j.prog > 0 ? " · " + Math.round(j.prog / 4 * 100) + "%" : " · on foot, unseen");
      else job = j.phase === "go" ? "FBI · meet the task force at the Giorno Grand Casino · " + km(W.byId.casino) : "FBI RAID · " + (j.left ?? "") + " gunmen left";
    }
    jh.hidden = !job;
    if (job && jh.innerHTML !== job) jh.innerHTML = job;
    // cinema
    const cut = S.cut, cin = $("#cinema");
    stage.classList.toggle("cinema", !!cut);
    const showCard = cut && (cut.kind === "race" || cut.kind === "reveal") && cut.t > .3;
    cin.hidden = !showCard;
    if (showCard) {
      cin.querySelector("small").textContent = cut.kind === "race" ? "STREET RACE" : "NEW RIDE";
      cin.querySelector("strong").textContent = cut.title;
      cin.querySelector("span").textContent = cut.sub + (cut.kind === "race" ? (touch ? " · tap USE to skip" : " · E to skip") : "");
    }
    if (!p.dead) stage.classList.remove("dead");
  }

  // ---------------------------------------------------------------- loop
  let last = 0, drawn = false, started = false, ft = 16, slowT = 0, fastT = 0;
  const Q = Scene.q;
  function quality(dt) {
    if (G.mode !== "play" || !started || document.hidden) return;
    ft = ft * .95 + dt * 1000 * .05;
    slowT = ft > 26 ? slowT + dt : 0;
    fastT = ft < 15 ? fastT + dt : 0;
    if (slowT > 2 && Q.dpr > .75) { Q.dpr = Math.max(.75, Q.dpr - .25); slowT = 0; if (Q.dpr <= 1) G.S.lowSpec = true; }
    if (fastT > 8 && Q.dpr < Q.max) { Q.dpr = Math.min(Q.max, Q.dpr + .25); fastT = 0; if (Q.dpr > 1) G.S.lowSpec = false; }
  }
  function zoomPref() {
    const w = innerWidth, h = innerHeight;
    G.S.zoomPref = W.clamp(Math.min(w, h) / 760, .5, 1.05) * [1, .72, 1.3][zoomMode];
  }
  let errToastT = 0;
  const safe = (where, fn) => { // one bad frame must never freeze the game: log it and keep going
    try { fn(); } catch (e) {
      if (typeof Log !== "undefined") Log.error(where, e);
      if (performance.now() - errToastT > 15000) { errToastT = performance.now(); toast("Something glitched — the game kept going. Pause → Bug report to copy the log."); }
    }
  };
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(.05, (now - last) / 1000 || 0);
    last = now;
    zoomPref();
    if (G.mode === "play") safe("tick", () => { updateAim(); G.tick(dt); });
    if (G.mode === "play" || !drawn) { safe("draw", () => Scene.draw(G.elapsed)); safe("radar", () => Scene.drawRadar(G.elapsed)); drawn = true; }
    if (G.mode !== "play") drawn = true;
    if (G.mode === "range") safe("range", () => { const left = Math.ceil((rangeEnd - now) / 1000); if (left <= 0) G.rangeReward(hits); else txt("rangeTime", left + "s"); });
    safe("hud", () => hud(dt));
    safe("quality", () => quality(dt));
    safe("audio", () => Sfx.update(G));
    // watchdog: dead for too long means something went wrong, so respawn anyway
    if (G.p.dead && G.S.deathT > 9) { if (typeof Log !== "undefined") Log.event("WATCH", "forced respawn after " + G.S.deathT.toFixed(1) + "s"); safe("respawn", () => G.respawnNow()); }
  }
  window.addEventListener("resize", () => { if (G.mode === "map" && mapState) { const ca = $("#atlas"); if (ca) { ca.width = ca.clientWidth; ca.height = ca.clientHeight; Scene.map(ca.getContext("2d"), ca.width, ca.height, mapState.cx, mapState.cy, mapState.units, mapState.sel, G.elapsed); } } });
  // warm up the tiles around the player, then show the start button
  function begin(sound) {
    if (started) return;
    if (typeof Log !== "undefined") Log.session((document.getElementById("ver")?.textContent || "").replace(/^v/, ""));
    started = true;
    const touch = body.classList.contains("touch");
    if (touch && canFull && !standalone) goFull();
    if (sound && !Sfx.on) $("#btnSound").onclick();
    $("#boot").classList.add("gone");
    buzz(30);
    setTimeout(() => toast(touch ? "Thumb anywhere on the left to move · CAR to get in · USE for shops · drag FIRE to aim" : "WASD to move · F to get in a car · E at shops · M for the map"), 700);
  }
  setTimeout(() => {
    const b = G.p.car || G.p;
    W.eachNear(b.x, b.y, innerWidth / 1.6 + 320, innerHeight / 1.6 + 320, (i, j) => A.tile(i, j));
    G.cam.x = b.x; G.cam.y = b.y;
    zoomPref();
    drawWeapon(true);
    requestAnimationFrame(loop);
    const touch = body.classList.contains("touch");
    $("#bootMsg").textContent = touch ? "Works in portrait or landscape" : "Click or press Enter to start";
    $("#bootTip").textContent = touch ? "Tip: add it to your home screen to play fullscreen like an app." : "Tip: there are cheats in the Field guide.";
    $("#play").hidden = false; $("#playQuiet").hidden = false;
    $("#play").onclick = () => begin(true);
    $("#playQuiet").onclick = () => begin(false);
  }, 40);
})();
