// Sundown County: walkable mall interiors. Each mall has a basement food court (B1) and three shop
// floors (L1–L3) joined by escalators. Walk into a shop and up to the cashier to buy (E / USE).
// Pure layout and simulation; drawing takes the Art module as an argument, so this also runs headless.
const Interior = (() => {
  const W = World, D = Data;
  const FW = 1400, FH = 900, WT = 20;
  const hyp = Math.hypot;
  const FLOORS = ["B1", "L1", "L2", "L3"];
  const FLOOR_NAME = { B1: "Basement 1", L1: "Level 1", L2: "Level 2", L3: "Level 3" };
  // north row of three shop units, plus one on the west wall
  const SLOTS = [
    { x: 60, y: WT, w: 380, h: 270, side: "n" },
    { x: 510, y: WT, w: 380, h: 270, side: "n" },
    { x: 960, y: WT, w: 380, h: 270, side: "n" },
    { x: WT, y: 350, w: 270, h: 380, side: "w" }
  ];
  // shops that fill the empty units: nice to browse, nothing for sale
  const FILLERS = [
    { name: "Gadget Hub", look: "phones", col: "#2f5f9a" },
    { name: "Toy Town", look: "toys", col: "#d0603c" },
    { name: "Book Nook", look: "books", col: "#6e4f33" },
    { name: "Optic Point", look: "optics", col: "#2f7f85" },
    { name: "Gold & Jade", look: "jewel", col: "#a8822e" },
    { name: "Sole Mates", look: "shoes", col: "#9a4f5f" }
  ];
  // stall sign, colour, and which food-court dishes it sells (indexes into Data.menus.foodcourt)
  const STALLS = [["CHICKEN RICE", "#c9493a", [0, 7]], ["NASI LEMAK", "#2f7f4a", [1, 6]], ["LAKSA", "#d0803a", [2, 4]], ["CHAR KWAY TEOW", "#5a3a22", [3]], ["MALA", "#a02a2a", [5]], ["DRINKS", "#2f6f9a", [6, 7]]];
  const PAD = { up: { x: 1180, y: 440, w: 70, h: 200 }, down: { x: 1270, y: 440, w: 70, h: 200 } };
  const EXIT = { x: 630, w: 140 };
  const MART = { id: "fairmart", name: "FairMart Supermarket", service: "food", kind: "Supermarket", menu: "mart" };
  const cache = new Map();

  const level = (t, k) => t.menu === "foodcourt" ? "B1" : "L" + (1 + k % 3);
  function frameOf(s) { // local shop coordinates: u runs along the shopfront, v from the back wall out
    const n = s.side === "n", U = n ? s.w : s.h, V = n ? s.h : s.w;
    return {
      U, V, face: n ? Math.PI / 2 : 0,
      pt: (u, v) => n ? { x: s.x + u, y: s.y + v } : { x: s.x + v, y: s.y + u },
      rc: (u, v, w, h) => n ? { x: s.x + u, y: s.y + v, w, h } : { x: s.x + v, y: s.y + u, w: h, h: w }
    };
  }
  function brand(t) {
    if (!t) return "#555";
    if (t.service === "clothes") return t.tier === "lux" ? "#6b3f5e" : t.tier === "mall" ? "#24252a" : "#a85a68";
    return { pharmacy: "#2f7f52", bubbletea: "#7a4a2e", cafe: "#4a3020", mart: "#2f6f42", foodcourt: "#c4503c" }[t.menu] || (t.service === "gear" ? "#2a5272" : "#555");
  }
  function lookFor(tier, seed) { // a mannequin dressed from the shop's own range
    const pick = slot => { const list = D.clothes.filter(c => c.slot === slot && c.tier === tier); return list.length ? list[Math.floor(W.hash(seed, slot.length, 9) * list.length)].id : D.defaultLook[slot]; };
    return { skin: "#e9e5dc", hair: "#e9e5dc", hat: tier === "lux" ? pick("hat") : "hat-none", glasses: "glasses-none", top: pick("top"), pants: pick("pants"), shoes: pick("shoes"), extra: "extra-none" };
  }
  function makeShop(fl, s, k, tenant, filler) {
    const f = frameOf(s), { U, V } = f, half = U / 2;
    const shop = { slot: s, f, tenant, filler, name: tenant ? tenant.name : filler.name, col: tenant ? brand(tenant) : filler.col, kind: tenant ? (tenant.service === "clothes" ? "clothes" : tenant.menu || tenant.service) : filler.look, racks: [], mannequins: [] };
    shop.area = f.rc(0, 0, U, V);
    shop.walls = [f.rc(0, 0, 10, V), f.rc(U - 10, 0, 10, V)];
    shop.glass = [f.rc(0, V - 10, half - 55, 10), f.rc(half + 55, V - 10, half - 55, 10)];
    shop.counter = f.rc(half - 70, 46, 140, 26);
    shop.cashier = { ...f.pt(half, 30), a: f.face };
    for (const v of [118, 172]) { shop.racks.push(f.rc(34, v, half - 100, 16)); shop.racks.push(f.rc(half + 66, v, half - 100, 16)); }
    if (shop.kind === "clothes" || shop.kind === "gear") for (const u of [56, U - 56]) shop.mannequins.push({ ...f.pt(u, V - 34), a: f.face, look: lookFor(tenant.tier || "budget", k * 7 + u) });
    fl.solids.push(...shop.walls, ...shop.glass, shop.counter, ...shop.racks);
    for (const m of shop.mannequins) fl.solids.push({ x: m.x, y: m.y, r: 6 });
    const spot = f.pt(half, 104);
    fl.spots.push({ x: spot.x, y: spot.y, r: 62, kind: tenant ? "shop" : "browse", tenant, name: shop.name });
    fl.staff.push({ x: shop.cashier.x, y: shop.cashier.y, a: shop.cashier.a, staff: true, look: { ...D.defaultLook, top: "polo", pants: "black", skin: D.pedSkins[k % D.pedSkins.length] } });
    fl.browse.push(f.rc(30, 96, U - 60, V - 130));
    fl.shops.push(shop);
  }
  function layout(v) {
    if (cache.has(v.id)) return cache.get(v.id);
    const lay = { id: v.id, name: v.name, floors: [] };
    for (const id of FLOORS) {
      const fl = { id, name: FLOOR_NAME[id], solids: [], shops: [], spots: [], staff: [], browse: [], stalls: [], tables: [], decor: [], pads: {}, exit: null, void: null };
      const n = FLOORS.indexOf(id);
      if (n < FLOORS.length - 1) fl.pads.up = { ...PAD.up, to: n + 1 };
      if (n > 0) fl.pads.down = { ...PAD.down, to: n - 1 };
      fl.solids.push({ x: 1250, y: 440, w: 20, h: 200 }); // rail between the escalators
      if (id === "B1") { // food court: six hawker stalls, tables, and a supermarket on the west wall
        STALLS.forEach(([name, col, dishes], k) => {
          const x0 = 100 + k * 200, st = { x: x0, y: WT, w: 190, h: 150, name, col };
          st.counter = { x: x0 + 10, y: 140, w: 170, h: 22 };
          fl.solids.push({ x: x0, y: WT, w: 8, h: 130 }, { x: x0 + 182, y: WT, w: 8, h: 130 }, st.counter);
          fl.staff.push({ x: x0 + 95, y: 118, a: Math.PI / 2, staff: true, look: { ...D.defaultLook, top: "tee-white", pants: "black", hat: k % 2 ? "cap-red" : "hat-none", skin: D.pedSkins[(k * 3) % D.pedSkins.length] } });
          fl.spots.push({ x: x0 + 95, y: 200, r: 60, kind: "shop", tenant: v.tenants.find(t => t.menu === "foodcourt"), name: name.charAt(0) + name.slice(1).toLowerCase() + " stall", only: dishes.map(d => "foodcourt:" + d) });
          fl.stalls.push(st);
        });
        for (let cx = 360; cx <= 1060; cx += 140) for (let cy = 320; cy <= 760; cy += 128) { fl.tables.push({ x: cx, y: cy }); fl.solids.push({ x: cx, y: cy, r: 22 }); }
        makeShop(fl, SLOTS[3], 3, MART, null);
      } else {
        const here = v.tenants.filter((t, k) => level(t, k) === id);
        SLOTS.forEach((s, k) => {
          const t = here[k] || null;
          makeShop(fl, s, k + n * 5, t, t ? null : FILLERS[(Math.floor(W.hash(v.i, n, 31) * FILLERS.length) + k) % FILLERS.length]);
        });
        if (id === "L1") { // entrance, atrium fountain, mall directory
          fl.exit = { x: EXIT.x, y: FH - WT, w: EXIT.w, h: WT };
          fl.decor.push({ kind: "fountain", x: 700, y: 560 });
          fl.solids.push({ x: 700, y: 560, r: 52 });
          fl.decor.push({ kind: "kiosk", x: 470, y: 790 });
          fl.solids.push({ x: 452, y: 780, w: 36, h: 20 });
          fl.spots.push({ x: 470, y: 820, r: 46, kind: "directory", name: "Mall directory" });
          fl.staff.push({ x: 600, y: 846, a: -Math.PI / 2, staff: true, look: { ...D.defaultLook, top: "tee-black", pants: "black", hat: "cap-blue", skin: D.pedSkins[4] } });
        } else { // atrium void looking down
          fl.void = { x: 520, y: 430, w: 360, h: 250 };
          fl.solids.push(fl.void);
        }
        for (const [x, y] of [[360, 360], [1040, 360], [360, 800], [1040, 800]]) { fl.decor.push({ kind: "planter", x, y }); fl.solids.push({ x, y, r: 16 }); }
        for (const [x, y] of [[560, 720], [840, 720]]) { fl.decor.push({ kind: "bench", x, y }); fl.solids.push({ x: x - 26, y: y - 8, w: 52, h: 16 }); }
      }
      lay.floors.push(fl);
    }
    lay.start = { f: 1, x: 700, y: 836, a: -Math.PI / 2 };
    cache.set(v.id, lay);
    return lay;
  }

  // ---------------------------------------------------------------- collision and triggers
  function hit(o, x, y, r) {
    if (o.r) return hyp(x - o.x, y - o.y) < o.r + r;
    return x > o.x - r && x < o.x + o.w + r && y > o.y - r && y < o.y + o.h + r;
  }
  function blockedOn(fl, x, y, r = 5) {
    const inDoor = fl.exit && x > fl.exit.x + r && x < fl.exit.x + fl.exit.w - r && y < FH + 30;
    if (x < WT + r || x > FW - WT - r || y < WT + r || (y > FH - WT - r && !inDoor)) return true;
    for (const o of fl.solids) if (hit(o, x, y, r)) return true;
    return false;
  }
  const blocked = (st, x, y, r) => blockedOn(st.lay.floors[st.f], x, y, r);
  const inRect = (q, x, y) => x > q.x && x < q.x + q.w && y > q.y && y < q.y + q.h;
  function trigger(st, p) { // "exit", or an escalator to ride
    const fl = st.lay.floors[st.f];
    if (fl.exit && p.y > FH - WT + 4 && p.x > fl.exit.x && p.x < fl.exit.x + fl.exit.w) return { kind: "exit" };
    if (st.cool > 0) return null;
    for (const dir of ["up", "down"]) { const q = fl.pads[dir]; if (q && inRect(q, p.x, p.y)) return { kind: "escalator", dir, to: q.to }; }
    return null;
  }
  function arrive(st, dir) { st.cool = 1.4; return dir === "up" ? { x: 1100, y: 480, a: Math.PI } : { x: 1100, y: 600, a: Math.PI }; }
  function nearest(st, p) {
    const fl = st.lay.floors[st.f];
    let best = null;
    for (const it of fl.spots) { const d = hyp(it.x - p.x, it.y - p.y); if (d < it.r && (!best || d < best.d)) best = { ...it, d }; }
    return best;
  }

  // ---------------------------------------------------------------- shoppers
  const CORRIDOR = { x: 310, y: 320, w: 840, h: 540 };
  function randIn(fl, q, rnd) {
    for (let k = 0; k < 20; k++) { const x = q.x + rnd() * q.w, y = q.y + rnd() * q.h; if (!blockedOn(fl, x, y, 7)) return { x, y }; }
    return null;
  }
  function populate(lay, rnd = Math.random) {
    return lay.floors.map(fl => {
      const list = fl.staff.map(s => ({ ...s }));
      const add = (q, n) => { for (let k = 0; k < n; k++) { const p = randIn(fl, q, rnd); if (p) list.push({ ...p, a: rnd() * 6.28, look: D.randomLook(rnd), home: q, sp: 34 + rnd() * 26, wait: rnd() * 3, tx: p.x, ty: p.y, phase: rnd() * 6 }); } };
      add(CORRIDOR, fl.id === "B1" ? 6 : 12);
      for (const q of fl.browse) add(q, rnd() < .7 ? 1 : 2);
      if (fl.id === "B1") for (const t of fl.tables) for (const [dx, dy] of [[-34, 0], [34, 0], [0, -34], [0, 34]]) if (rnd() < .4) list.push({ x: t.x + dx, y: t.y + dy, a: Math.atan2(-dy, -dx), look: D.randomLook(rnd), seated: true });
      return list;
    });
  }
  function step(st, dt, p, rnd = Math.random) {
    const fl = st.lay.floors[st.f];
    // after an escalator ride, step off before another one can take you
    if (st.cool > 0) st.cool -= dt;
    for (const n of st.npcs[st.f]) {
      n.moving = false;
      if (n.staff || n.seated) continue;
      if (n.wait > 0) { n.wait -= dt; if (n.wait <= 0) { const q = randIn(fl, n.home, rnd); if (q) { n.tx = q.x; n.ty = q.y; } } continue; }
      const dx = n.tx - n.x, dy = n.ty - n.y, d = hyp(dx, dy);
      if (d < 6) { n.wait = 1 + rnd() * 4; continue; }
      if (hyp(p.x - n.x, p.y - n.y) < 18) continue; // let the player past
      const sx = dx / d * n.sp * dt, sy = dy / d * n.sp * dt;
      if (blockedOn(fl, n.x + sx, n.y + sy, 5)) { n.wait = .3 + rnd(); continue; }
      n.x += sx; n.y += sy; n.a = Math.atan2(dy, dx); n.moving = true;
    }
  }

  // ---------------------------------------------------------------- drawing
  function draw(c, st, t, A) {
    const fl = st.lay.floors[st.f], { rect, ellipse, label, poly } = A;
    rect(c, -400, -400, FW + 800, FH + 800, "#1c2124");
    // floor tiles
    const base = fl.id === "B1" ? "#d6c2a4" : "#e6e1d5", grout = fl.id === "B1" ? "#c8b291" : "#d6d0c2";
    rect(c, 0, 0, FW, FH, base);
    for (let x = 0; x < FW; x += 50) rect(c, x, 0, 1, FH, grout);
    for (let y = 0; y < FH; y += 50) rect(c, 0, y, FW, 1, grout);
    if (fl.id !== "B1") rect(c, 320, 330, 820, 520, "#ece8de55");
    // shops
    for (const s of fl.shops) {
      const a = s.area, inner = { lux: "#b98e63", books: "#a98459", jewel: "#efe9dc", pharmacy: "#f2f2ec", mart: "#ecece6" };
      rect(c, a.x, a.y, a.w, a.h, s.tenant && s.tenant.tier === "lux" ? inner.lux : inner[s.kind] || "#dcdbd4");
      for (const r of s.racks) {
        if (s.kind === "clothes" || s.kind === "gear") {
          rect(c, r.x, r.y + r.h / 2 - 1, r.w, 2, "#7e8582");
          const pal = s.kind === "gear" ? ["#2f4f6f", "#3a5a7a", "#4a4f55"] : D.clothes.filter(q => q.tier === (s.tenant.tier || "budget") && q.color).map(q => q.color);
          const vert = r.h > r.w;
          for (let k = 3; k < (vert ? r.h : r.w) - 3; k += 6) vert ? rect(c, r.x + 1, r.y + k, r.w - 2, 4, pal[k % pal.length]) : rect(c, r.x + k, r.y + 1, 4, r.h - 2, pal[(k / 6 | 0) % pal.length]);
        } else {
          rect(c, r.x, r.y, r.w, r.h, s.kind === "jewel" || s.kind === "optics" ? "#bfe0e6" : "#cfc8b8");
          rect(c, r.x, r.y, r.w, 2, "#ffffff88");
          const goods = { pharmacy: ["#e6f0f6", "#3a8a5a", "#d9534f"], mart: ["#d9534f", "#f2c94c", "#4a90c2", "#7fbf5a"], books: ["#7a2f2f", "#2f4f7a", "#c9a14a", "#3f6f4a"], toys: ["#e05a4a", "#f2c94c", "#4ab0e0", "#7fd05a"], phones: ["#1e1f24", "#3a3d44"], jewel: ["#e8c35a", "#7fbf9a"], optics: ["#2a2a2a", "#8a6a4a"], shoes: ["#e9e6dc", "#d94a3a", "#1e1f24"], bubbletea: ["#c9a37a", "#b48ac9"], cafe: ["#5a3a22", "#e6d2a0"] }[s.kind] || ["#999"];
          const vert = r.h > r.w;
          for (let k = 3; k < (vert ? r.h : r.w) - 5; k += 7) vert ? rect(c, r.x + 3, r.y + k, r.w - 6, 5, goods[(k / 7 | 0) % goods.length]) : rect(c, r.x + k, r.y + 3, 5, r.h - 6, goods[(k / 7 | 0) % goods.length]);
        }
      }
      const ct = s.counter;
      rect(c, ct.x, ct.y, ct.w, ct.h, "#5a4a3a"); rect(c, ct.x + 2, ct.y + 2, ct.w - 4, ct.h - 6, "#8a6e52");
      rect(c, ct.x + ct.w / 2 - 8, ct.y + 4, 16, 10, "#2a2e2b"); rect(c, ct.x + ct.w / 2 - 6, ct.y + 5, 12, 5, "#7fd0a0");
      for (const w of s.walls) rect(c, w.x, w.y, w.w, w.h, "#6b726e");
      for (const g of s.glass) { rect(c, g.x, g.y, g.w, g.h, "#a9d6e0"); rect(c, g.x, g.y, g.w, 2, "#e8f6f8"); }
      // fascia sign over the door, on the mall side
      const f = s.f, sp = f.pt(f.U / 2, f.V + 14), vert = s.slot.side === "w";
      const sw = Math.min(200, s.name.length * 9 + 24);
      if (vert) { rect(c, sp.x - 2, sp.y - sw / 2, 22, sw, s.col); c.save(); c.translate(sp.x + 14, sp.y); c.rotate(-Math.PI / 2); label(c, s.name.toUpperCase(), 0, 0, 11, "#f6f1e4"); c.restore(); }
      else { rect(c, sp.x - sw / 2, sp.y - 10, sw, 20, s.col); label(c, s.name.toUpperCase(), sp.x, sp.y + 4, 11, "#f6f1e4"); }
    }
    // food court
    for (const s of fl.stalls) {
      rect(c, s.x, s.y, s.w, s.h, "#efe6d6");
      rect(c, s.x + 20, s.y + 20, 60, 30, "#9a9f9c"); ellipse(c, s.x + 40, s.y + 35, 10, 10, "#55595a"); ellipse(c, s.x + 64, s.y + 35, 9, 9, "#55595a");
      rect(c, s.x + 110, s.y + 22, 60, 26, "#c9c2b2");
      rect(c, s.x, s.y, 8, 130, "#6b726e"); rect(c, s.x + 182, s.y, 8, 130, "#6b726e");
      const ct = s.counter; rect(c, ct.x, ct.y, ct.w, ct.h, "#b8b2a2"); rect(c, ct.x, ct.y, ct.w, 3, "#e9e4d8");
      for (let k = 0; k < 4; k++) ellipse(c, ct.x + 25 + k * 40, ct.y + 11, 6, 6, k % 2 ? "#f2e2b0" : "#e9d7a0");
      rect(c, s.x + 15, s.y + s.h + 14, s.w - 30, 20, s.col); label(c, s.name, s.x + s.w / 2, s.y + s.h + 28, s.name.length > 11 ? 9 : 11, "#fff6e0");
    }
    for (const tb of fl.tables) {
      for (const [dx, dy] of [[-34, 0], [34, 0], [0, -34], [0, 34]]) ellipse(c, tb.x + dx, tb.y + dy, 7, 7, "#7a5a3e");
      ellipse(c, tb.x + 3, tb.y + 3, 23, 23, "#00000022"); ellipse(c, tb.x, tb.y, 22, 22, "#e9e2d2"); ellipse(c, tb.x, tb.y, 18, 18, "#f6f1e6");
    }
    // atrium, fixtures
    if (fl.void) {
      const q = fl.void;
      rect(c, q.x, q.y, q.w, q.h, "#9a9486");
      for (let x = q.x; x < q.x + q.w; x += 50) rect(c, x, q.y, 1, q.h, "#8a8476");
      ellipse(c, q.x + q.w / 2, q.y + q.h / 2, 46, 40, "#7f9aa0");
      rect(c, q.x - 4, q.y - 4, q.w + 8, 6, "#bfe0e8"); rect(c, q.x - 4, q.y + q.h - 2, q.w + 8, 6, "#bfe0e8");
      rect(c, q.x - 4, q.y - 4, 6, q.h + 8, "#bfe0e8"); rect(c, q.x + q.w - 2, q.y - 4, 6, q.h + 8, "#bfe0e8");
      rect(c, q.x - 4, q.y - 4, q.w + 8, 1, "#ffffff");
    }
    for (const d of fl.decor) {
      if (d.kind === "fountain") { ellipse(c, d.x + 4, d.y + 4, 54, 54, "#00000022"); ellipse(c, d.x, d.y, 54, 54, "#cfc6b2"); ellipse(c, d.x, d.y, 46, 46, "#5f9fb8"); ellipse(c, d.x, d.y, 14, 14, "#cfc6b2"); for (let k = 0; k < 8; k++) { const a = k * .785 + t; ellipse(c, d.x + Math.cos(a) * (22 + Math.sin(t * 3 + k) * 4), d.y + Math.sin(a) * (22 + Math.sin(t * 3 + k) * 4), 2, 2, "#e6f6fa"); } }
      if (d.kind === "planter") { ellipse(c, d.x + 3, d.y + 3, 17, 17, "#00000022"); ellipse(c, d.x, d.y, 17, 17, "#8b7f6b"); for (let k = 0; k < 7; k++) { const a = k * .9; ellipse(c, d.x + Math.cos(a) * 8, d.y + Math.sin(a) * 8, 7, 4, k % 2 ? "#4f7a45" : "#6f9a5c"); } }
      if (d.kind === "bench") { rect(c, d.x - 26, d.y - 8, 52, 16, "#6b5a45"); for (let k = -24; k < 26; k += 8) rect(c, d.x + k, d.y - 7, 5, 14, "#8f7a5c"); }
      if (d.kind === "kiosk") { rect(c, d.x - 18, d.y - 10, 36, 20, "#2f3a36"); rect(c, d.x - 15, d.y - 7, 30, 13, "#7fc6d8"); label(c, "i", d.x, d.y + 5, 12, "#ffffff"); }
    }
    // escalators
    for (const dir of ["up", "down"]) {
      const q = fl.pads[dir] || PAD[dir];
      rect(c, q.x - 4, q.y - 4, q.w + 8, q.h + 8, "#3e4542");
      if (!fl.pads[dir]) { rect(c, q.x, q.y, q.w, q.h, "#5a615e"); continue; }
      rect(c, q.x, q.y, q.w, q.h, "#8d9692");
      const flow = dir === "up" ? -1 : 1, off = ((t * 40 * flow) % 10 + 10) % 10;
      for (let y = q.y + off; y < q.y + q.h; y += 10) rect(c, q.x + 4, y, q.w - 8, 2, "#6c7572");
      rect(c, q.x, q.y, 4, q.h, "#2a2e2b"); rect(c, q.x + q.w - 4, q.y, 4, q.h, "#2a2e2b");
      const cy = q.y + q.h / 2, ax = q.x + q.w / 2;
      poly(c, dir === "up" ? [[ax - 14, cy + 4], [ax, cy - 12], [ax + 14, cy + 4]] : [[ax - 14, cy - 4], [ax, cy + 12], [ax + 14, cy - 4]], "#f2c94c");
      label(c, (dir === "up" ? "UP " : "DOWN ") + FLOORS[q.to], ax, q.y - 10, 10, "#f6f1e4");
    }
    rect(c, 1250, 440, 20, 200, "#3e4542");
    // walls and the entrance
    rect(c, 0, 0, FW, WT, "#4d5552"); rect(c, 0, 0, WT, FH, "#4d5552"); rect(c, FW - WT, 0, WT, FH, "#4d5552");
    if (fl.exit) {
      rect(c, 0, FH - WT, fl.exit.x, WT, "#4d5552"); rect(c, fl.exit.x + fl.exit.w, FH - WT, FW - fl.exit.x - fl.exit.w, WT, "#4d5552");
      rect(c, fl.exit.x, FH - WT, fl.exit.w, 60, "#cfc8b4"); rect(c, fl.exit.x + 10, FH - 34, fl.exit.w - 20, 14, "#6a6a5e");
      rect(c, fl.exit.x - 30, FH - WT - 2, 30, 4, "#bfe0e8"); rect(c, fl.exit.x + fl.exit.w, FH - WT - 2, 30, 4, "#bfe0e8");
      rect(c, fl.exit.x + fl.exit.w / 2 - 26, FH - WT - 30, 52, 16, "#2f7f52"); label(c, "EXIT", fl.exit.x + fl.exit.w / 2, FH - WT - 18, 11, "#ffffff");
    } else rect(c, 0, FH - WT, FW, WT, "#4d5552");
    rect(c, WT, WT, FW - WT * 2, 2, "#6b726e");
    // people
    const ppl = st.npcs[st.f];
    for (const n of ppl) if (n.seated) { A.person(c, n, t); ellipse(c, n.x + Math.cos(n.a) * 12, n.y + Math.sin(n.a) * 12, 4, 4, "#f2e2b0"); }
    for (const s of fl.shops) for (const m of s.mannequins) A.person(c, m, 0);
    for (const n of ppl) if (!n.seated) A.person(c, n, t);
  }
  function drawMini(c, st, size, p) { // radar: floor plan with you on it
    const fl = st.lay.floors[st.f], k = (size - 20) / FW, ox = 10, oy = size / 2 - FH * k / 2;
    const R = (q, col) => { c.fillStyle = col; c.fillRect(ox + q.x * k, oy + q.y * k, q.w * k, q.h * k); };
    c.fillStyle = "#1c2124"; c.fillRect(0, 0, size, size);
    R({ x: 0, y: 0, w: FW, h: FH }, fl.id === "B1" ? "#b9a688" : "#cfcabd");
    for (const s of fl.shops) R(s.area, s.col);
    for (const s of fl.stalls) R(s, s.col);
    if (fl.void) R(fl.void, "#7f8a86");
    for (const dir of ["up", "down"]) if (fl.pads[dir]) R(fl.pads[dir], "#f2c94c");
    if (fl.exit) R({ x: fl.exit.x, y: FH - 40, w: fl.exit.w, h: 40 }, "#5ff07a");
    c.fillStyle = "#ffffff"; c.beginPath(); c.arc(ox + p.x * k, oy + p.y * k, 4, 0, 7); c.fill();
    c.fillStyle = "#f6f1e4"; c.font = "bold 12px monospace"; c.textAlign = "center"; c.fillText(fl.id, size / 2, 22); c.textAlign = "left";
  }

  return { FW, FH, FLOORS, FLOOR_NAME, layout, populate, step, blocked, trigger, arrive, nearest, draw, drawMini, level };
})();
if (typeof module !== "undefined") module.exports = Interior;
