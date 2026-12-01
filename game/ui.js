"use strict";

(() => {
  const G = Game,
    W = World,
    $ = s => document.querySelector(s),
    overlay = $("#overlay");
  const paths = {
    box: "M3 7l9-5 9 5v11l-9 5-9-5z M3 7l9 5 9-5 M12 12v11",
    drive: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0 M3 11l7 2 2 7 2-7 7-2 M10 10h4",
    map: "M2 5l6-3 8 3 6-3v17l-6 3-8-3-6 3z M8 2v17 M16 5v17",
    book: "M3 4q5-2 9 2 4-4 9-2v15q-5-2-9 2-4-4-9-2z M12 6v15",
    pause: "M8 5v14 M16 5v14",
    mute: "M3 9h4l5-4v14l-5-4H3z M16 9l5 6 M21 9l-5 6",
    sound: "M3 9h4l5-4v14l-5-4H3z M16 8q5 4 0 8 M19 5q8 7 0 14",
    pin: "M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0z M10 10a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
    cash: "M2 5h20v14H2z M5 9q2 0 2-2 M19 15q-2 0-2 2 M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
    health: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z",
    close: "M5 5l14 14 M19 5L5 19",
    car: "M4 10l2-5h11l3 5 M2 11h20v7H2z M5 18v2 M19 18v2 M5 14h2 M17 14h2",
    flag: "M4 21V3q5-3 9 0t8 0v10q-5 3-9 0t-8 0",
    shirt: "M8 3q4 5 8 0l6 4-3 5-3-2v11H8V10l-3 2-3-5z",
    bed: "M3 5v15 M3 16h19v4 M6 11V8h4v3z M11 14V8h8l2 5",
    spray: "M7 9h10v12H7z M9 6h6v3 M10 3h5 M18 5l3-1 M19 8h3",
    target: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0 M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0"
  };
  const icon = k => '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="' + paths[k] + '"/></svg>';
  document.querySelectorAll("[data-icon]").forEach(v => v.innerHTML = icon(v.dataset.icon));
  document.querySelectorAll("[data-view]").forEach(v => {
    v.setAttribute("aria-label", v.textContent);
    v.onclick = () => view(v.dataset.view);
  });
  const money = n => "$" + Math.floor(n).toLocaleString("en-US");
  let audio = null,
    sound = false,
    shop = null,
    result = null,
    mapState = null,
    rangeEnd = 0,
    hits = 0,
    toastTimer = 0;
  function beep(freq = 440, duration = .09, type = "sine") {
    if (!sound || !audio) return;
    const t = audio.currentTime,
      o = audio.createOscillator(),
      gain = audio.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(.045, t);
    gain.gain.exponentialRampToValueAtTime(.001, t + duration);
    o.connect(gain);
    gain.connect(audio.destination);
    o.start(t);
    o.stop(t + duration);
  }
  $("#sound").onclick = async () => {
    try {
      if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
      await audio.resume();
      sound = !sound;
      $("#sound").innerHTML = icon(sound ? "sound" : "mute");
      $("#sound").setAttribute("aria-label", sound ? "Mute sound" : "Turn sound on");
      beep();
    } catch {
      notice("Sound unavailable in this browser");
    }
  };
  function notice(s) {
    const t = $("#toast");
    t.textContent = s;
    t.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("on"), 2300);
  }
  function view(mode) {
    if (G.mode === "range" && mode !== "range") {
      G.rangeReward(hits);
      if (mode === "play") return;
    }
    if (mode === "map" && G.race) {
      notice("Finish or abandon the time trial to open the map");
      return;
    }
    if (mode === G.mode && mode !== "play") mode = "play";
    G.setMode(mode);
  }
  $("#radarBox").onclick = () => view("map");
  $("#pause").onclick = () => view(G.mode === "play" ? "pause" : "play");
  function frame(title, kicker, body, wide = false) {
    overlay.innerHTML = '<article class="sheet' + (wide ? ' wide' : '') + '"><div class="sheet-head"><div><div class="overline">' + kicker + '</div><h2>' + title + '</h2></div><button class="iconbtn close" aria-label="Close">' + icon("close") + '</button></div>' + body + '</article>';
    overlay.querySelector(".close").onclick = () => view("play");
    overlay.querySelector(".close").focus({
      preventScroll: true
    });
  }
  function shopMenu() {
    if (!shop) return;
    frame(shop.name, shop.kind.toUpperCase(), '<div class="shopCash"><span>AVAILABLE CASH</span><b>' + money(G.p.cash) + '</b></div><div class="rows" id="offers"></div>');
    const list = $("#offers");
    G.offers[shop.id].forEach(o => {
      const b = document.createElement("button");
      b.className = "offer";
      const equipped = o.shirt === G.p.shirt || o.acc === G.p.acc || o.color === G.car.color || o.model === G.car.model || o.id === "blaster" && G.p.gun;
      const price = o.reward ? "+" + money(o.reward) : equipped ? "Equipped" : G.p.owned.includes(o.id) ? "Wear" : o.price ? money(o.price) : "Free";
      const sw = o.shirt || o.color;
      b.innerHTML = (sw ? '<span class="swatch" style="background:' + sw + '"></span>' : icon(shop.icon)) + '<span>' + o.name + '</span><strong>' + price + '</strong>';
      b.onclick = () => G.buy(shop.id, o.id);
      list.appendChild(b);
    });
  }
  function mapMenu() {
    mapState = {
      selected: null,
      cx: G.p.x,
      cy: G.p.y,
      units: 8
    };
    frame("County map", "SUNDOWN COUNTY ATLAS", '<div class="atlas"><div class="mapwrap"><canvas id="atlas" aria-label="County atlas. Select a destination or click a point to mark it."></canvas><div class="zoom"><button data-z="in" aria-label="Zoom in">+</button><button data-z="out" aria-label="Zoom out">−</button><button data-z="all">County</button><button data-z="me">Me</button></div></div><div><h3>Destinations</h3><div class="destinations"></div></div></div><div class="atlas-foot" id="mapdetail"></div><div class="actions"><button class="btn primary" id="mark">Set waypoint</button><button class="btn" id="go">Travel here</button></div>', true);
    const ca = $("#atlas");
    for (const v of W.places) {
      const b = document.createElement("button");
      b.className = "dest";
      b.dataset.id = v.id;
      b.innerHTML = icon(v.icon) + v.name;
      b.onclick = () => {
        mapState.selected = v;
        mapState.cx = v.x;
        mapState.cy = v.y;
        mapState.units = 8;
        paintMap();
      };
      $(".destinations").append(b);
    }
    function zoom(mode) {
      const s = mapState;
      if (mode === "all") {
        s.cx = W.width / 2;
        s.cy = W.height / 2;
        s.units = Math.max(W.width / ca.clientWidth, W.height / ca.clientHeight) * 1.02;
      } else if (mode === "me") {
        s.cx = G.p.x;
        s.cy = G.p.y;
        s.units = 8;
      } else s.units = W.clamp(s.units * (mode === "in" ? .55 : 1.85), 2, 700);
      paintMap();
    }
    document.querySelectorAll("[data-z]").forEach(b => b.onclick = () => zoom(b.dataset.z));
    let drag = null;
    ca.onpointerdown = e => {
      drag = {
        x: e.clientX,
        y: e.clientY,
        cx: mapState.cx,
        cy: mapState.cy
      };
      ca.setPointerCapture(e.pointerId);
    };
    ca.onpointermove = e => {
      if (!drag) return;
      mapState.cx = W.clamp(drag.cx - (e.clientX - drag.x) * mapState.units, 0, W.width);
      mapState.cy = W.clamp(drag.cy - (e.clientY - drag.y) * mapState.units, 0, W.height);
      paintMap();
    };
    ca.onpointerup = e => {
      if (drag && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) {
        const r = ca.getBoundingClientRect(),
          s = mapState,
          loc = {
            x: W.clamp(s.cx + (e.clientX - r.left - r.width / 2) * s.units, 8, W.width - 8),
            y: W.clamp(s.cy + (e.clientY - r.top - r.height / 2) * s.units, 8, W.height - 8),
            name: "Custom waypoint"
          };
        const near = W.places.slice().sort((a, b) => W.distance(a, loc) - W.distance(b, loc))[0];
        s.selected = W.distance(near, loc) < 9 * s.units ? near : loc;
        paintMap();
      }
      drag = null;
    };
    ca.onpointercancel = () => drag = null;
    ca.onwheel = e => {
      e.preventDefault();
      zoom(e.deltaY < 0 ? "in" : "out");
    };
    $("#mark").onclick = () => {
      if (mapState.selected) G.waypoint(mapState.selected);
    };
    $("#go").onclick = () => G.travel(mapState.selected);
    paintMap();
  }
  function paintMap() {
    const ca = $("#atlas");
    if (!ca || !mapState) return;
    ca.width = Math.max(1, ca.clientWidth);
    ca.height = Math.max(1, ca.clientHeight);
    const s = mapState,
      v = s.selected;
    Scene.map(ca.getContext("2d"), ca.width, ca.height, s.cx, s.cy, s.units, false, v);
    document.querySelectorAll(".dest").forEach(b => b.classList.toggle("sel", b.dataset.id === v?.id));
    $("#mapdetail").textContent = v ? v.name + " · " + W.district(v.x, v.y) + (v.prize ? " · " + money(v.prize) + " purse" : "") : "Choose a destination or mark a point on the map.";
    $("#mark").disabled = !v;
    $("#go").disabled = !v?.id;
  }
  function guide() {
    const rows = [["Walk or drive", "W A S D / Arrows"], ["Sprint on foot", "Shift"], ["Handbrake", "Space"], ["Enter or leave a car", "F"], ["Use a shop or nearby car", "E"], ["Fire equipped sidearm", "Click / J"], ["County map", "M"], ["Pause or close menu", "Esc"]];
    frame("Field guide", "COUNTY HANDBOOK", '<p>Take the coupe outside Palm Motel, explore a highway, or open the county map to visit a venue.</p>' + rows.map(r => '<div class="guide-row"><span>' + r[0] + '</span><span>' + r[1] + '</span></div>').join("") + '<p>Step or drive into a checkered circle to start a time trial. Chase the green pace car and finish before the clock runs out to earn the purse. County Dispatch also pays for cargo runs. Drive to the marked destination and slow down to unload. Cash, gear, your current car and best times save on this device.</p>');
  }
  function rangeMenu() {
    hits = 0;
    rangeEnd = performance.now() + 15000;
    frame("Tin can challenge", "TIN CAN ARMS", '<div class="shopCash"><b id="hitcount">0 hits</b><span id="rangeTime">15s</span></div><div class="rangefield"><button class="target" aria-label="Shoot target"></button></div><p>Hit as many targets as you can in 15 seconds. Earn $12 per hit.</p>');
    const b = $(".target"),
      move = () => {
        b.style.left = 10 + Math.random() * 80 + "%";
        b.style.top = 14 + Math.random() * 72 + "%";
      };
    b.onclick = () => {
      if (performance.now() >= rangeEnd) return;
      hits++;
      $("#hitcount").textContent = hits + " hits";
      beep(600, .07);
      move();
    };
    move();
  }
  function menu(m) {
    overlay.hidden = m === "play";
    $("#touch").style.visibility = m === "play" ? "" : "hidden";
    document.querySelectorAll("[data-view]").forEach(b => {
      b.classList.toggle("active", b.dataset.view === m);
      b.setAttribute("aria-pressed", String(b.dataset.view === m));
    });
    if (m === "play") {
      overlay.innerHTML = "";
      mapState = null;
      document.activeElement?.blur();
      return;
    }
    if (m === "shop") return;
    if (m === "map") mapMenu();
    if (m === "guide") guide();
    if (m === "range") rangeMenu();
    if (m === "pause") {
      frame("Game paused", "FREE ROAM", '<div class="rows"><button class="btn primary" id="resume">Resume game</button><button class="btn" id="handbook">Field guide</button>' + (G.race ? '<button class="btn" id="abandon">Abandon time trial</button>' : '<button class="btn" id="openmap">County map</button>') + (G.p.delivery ? '<button class="btn" id="drop">Abandon delivery</button>' : '') + '</div>');
      if ($("#drop")) $("#drop").onclick = () => {
        G.cancelDelivery();
        view("play");
      };
      $("#resume").onclick = () => view("play");
      $("#handbook").onclick = () => view("guide");
      if ($("#abandon")) $("#abandon").onclick = () => {
        G.cancelRace();
        view("play");
      };else $("#openmap").onclick = () => view("map");
    }
    if (m === "result" && result) {
      const r = result,
        best = G.p.records[r.venue.id];
      frame(r.won ? "Race complete" : "Time expired", r.venue.name.toUpperCase(), '<p>' + (r.won ? "Finished in " + r.time.toFixed(2) + "s · earned " + money(r.venue.prize) : "Return to the starting circle for another run.") + '</p>' + (best ? '<p>Personal best · ' + best.toFixed(2) + 's</p>' : '') + '<button class="btn primary" id="continue">Back to free roam</button>');
      $("#continue").onclick = () => view("play");
    }
  }
  G.events.addEventListener("mode", e => menu(e.detail));
  G.events.addEventListener("shop", e => {
    shop = e.detail;
    shopMenu();
  });
  G.events.addEventListener("purchase", () => {
    beep(520);
    shopMenu();
  });
  G.events.addEventListener("result", e => {
    result = e.detail;
    beep(result.won ? 700 : 140, .3);
  });
  G.events.addEventListener("notice", e => notice(e.detail));
  G.events.addEventListener("ping", () => beep(640));
  G.events.addEventListener("shot", () => beep(80, .07, "square"));
  G.events.addEventListener("hurt", () => {
    const f = $("#flash");
    f.classList.remove("hit");
    void f.offsetWidth;
    f.classList.add("hit");
    beep(100, .14);
  });
  const handled = ["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d", " ", "shift", "e", "f", "j", "m", "escape"];
  document.addEventListener("keydown", e => {
    const k = e.key.toLowerCase();
    if (!handled.includes(k) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (G.mode !== "play" && k !== "escape" && k !== "m") return;
    e.preventDefault();
    if (e.repeat) return;
    if (k === "escape") {
      view(G.mode === "play" ? "pause" : "play");
      return;
    }
    if (k === "m") {
      view("map");
      return;
    }
    G.input.add(k);
    if (k === "f") G.enterExit();
    if (k === "e") G.action();
    if (k === "j") G.shoot();
  });
  document.addEventListener("keyup", e => G.input.delete(e.key.toLowerCase()));
  window.addEventListener("blur", () => {
    G.input.clear();
    G.save();
  });
  window.addEventListener("pagehide", G.save);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      G.input.clear();
      G.save();
      if (G.mode === "play") G.setMode("pause");
    }
  });
  document.querySelectorAll("[data-key]").forEach(b => {
    b.onpointerdown = e => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      const key = b.id === "touchRun" && G.riding ? " " : b.dataset.key;
      b.dataset.held = key;
      G.input.add(key);
    };
    b.onlostpointercapture = b.onpointerup = b.onpointercancel = () => G.input.delete(b.dataset.held);
  });
  $("#touchAct").onclick = G.action;
  $("#touchCar").onclick = G.enterExit;
  $("#touchFire").onclick = () => G.shoot();
  $("#world").onpointerdown = e => {
    const r = e.currentTarget.getBoundingClientRect();
    G.shoot(Scene.pointToWorld(e.clientX - r.left, e.clientY - r.top));
  };
  function txt(id, s) {
    const el = document.getElementById(id);
    if (el.textContent !== s) el.textContent = s;
  }
  function hud() {
    const p = G.p,
      d = W.district(p.x, p.y),
      r = G.race,
      place = G.nearPlace;
    txt("districtName", d);
    txt("region", d.includes("Forest") ? "WESTERN HIGHLANDS" : d.includes("Desert") ? "EASTERN BADLANDS" : "SUNDOWN COUNTY");
    txt("street", d === "Palm District" && Math.abs(p.y - 72 * W.B) < 65 ? "Palm Boulevard" : d.includes("Forest") ? "Pinewood Highlands" : d.includes("Desert") ? "Redrock Flats" : W.roadAt(p.x, p.y) ? "County road" : "City blocks");
    txt("money", money(p.cash));
    txt("hp", String(p.hp));
    $("#hpbar").style.width = p.hp + "%";
    txt("stars", G.heat > 0 ? "★☆☆" : "☆☆☆");
    const min = (1000 + Math.floor(G.clock / 4)) % 1440;
    txt("clock", String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0"));
    txt("vehicleLabel", G.riding ? "BEHIND THE WHEEL" : "ON FOOT");
    let title = G.riding ? W.models[G.car.model].name : place?.id === "motel" ? "Palm Motel" : "Free roam",
      k = G.riding ? "F" : "WASD",
      hint = G.riding ? Math.round(Math.abs(G.car.speed) * .32) + " km/h · Exit car" : "Move";
    if (place && G.offers[place.id]) {
      title = place.name;
      k = "E";
      hint = "Visit " + place.kind.toLowerCase();
    } else if (!G.riding && G.nearCar) {
      title = W.models[G.nearCar.model].name;
      k = "F";
      hint = "Enter vehicle";
    }
    txt("contextTitle", title);
    const h = $("#contextHint"),
      v = '<kbd>' + k + '</kbd>' + hint;
    if (h.innerHTML !== v) h.innerHTML = v;
    txt("touchRun", G.riding ? "Brake" : "Run");
    $("#touchFire").hidden = !p.gun || G.riding;
    const guide = $("#guidance"),
      cin = $("#cinema");
    guide.hidden = !(G.way || r?.phase === "run");
    cin.hidden = !r || r.phase === "run";
    if (r && r.phase !== "run") {
      cin.querySelector("strong").textContent = r.phase === "intro" ? r.venue.name : String(Math.ceil(3 - r.phaseTime));
      cin.querySelector("span").textContent = r.phase === "intro" ? r.venue.route.length + " checkpoints · " + money(r.venue.prize) : "Get ready";
    }
    if (r?.phase === "run") guide.textContent = "⚑  " + (r.gate + 1) + " / " + r.venue.route.length + "   ·   " + Math.max(0, r.venue.limit - r.time).toFixed(1) + "s";else if (G.way) guide.textContent = (p.delivery ? "Cargo · " : "↗ ") + G.way.name + " · " + Math.round(W.distance(G.way, p) / 8) + " m";
  }
  let last = 0,
    uiTime = 0;
  function loop(now) {
    const dt = Math.min(.05, (now - last) / 1000 || 0);
    last = now;
    if (G.mode === "play") {
      G.tick(dt);
      Scene.draw();
    }
    if (G.mode === "range") {
      const left = Math.ceil((rangeEnd - now) / 1000);
      if (left <= 0) G.rangeReward(hits);else txt("rangeTime", left + "s");
    }
    if (now > uiTime) {
      hud();
      Scene.drawRadar();
      uiTime = now + 90;
    }
    requestAnimationFrame(loop);
  }
  window.addEventListener("resize", () => {
    if (G.mode === "map") paintMap();
    Scene.draw();
  });
  Scene.draw();
  Scene.drawRadar();
  hud();
  requestAnimationFrame(loop);
})();
