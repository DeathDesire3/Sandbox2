"use strict";

/* Game state and rules. Headless: the UI drives it through tick() and the action methods. */
const Game = (() => {
  const W = World, D = Data, E = Ent, B = W.B, hyp = Math.hypot, clamp = W.clamp;
  const KEY = "sundown-county.v2";
  const events = new EventTarget();
  const emit = (name, detail) => { audit(name, detail); events.dispatchEvent(new CustomEvent(name, { detail })); };
  // debug log (game/log.js): key events go to Pause → Bug report
  const LOGGED = { wasted: 1, busted: 1, shop: 1, purchase: 1, mall: 1, race: 1, result: 1, wanted: 1, mode: 1, enter: 1, exit: 1, notice: 1, big: 1, cut: 1, saved: 0 };
  function audit(name, d) {
    if (typeof Log === "undefined" || !LOGGED[name]) return;
    let msg = "";
    try { msg = typeof d === "string" ? d : d && typeof d === "object" ? (d.name || d.title || d.id || d.kind || "") + (d.sub ? " · " + d.sub : "") : d === undefined || d === null ? "" : String(d); } catch { msg = "?"; }
    Log.event(name.toUpperCase().slice(0, 6), (msg + " @ " + snap()).trim());
  }
  function snap() {
    try {
      const b = S.inside ? S.inside.back : (p.car || p), car = p.car ? p.car.M.name : "on foot";
      return (b.x / B).toFixed(1) + "," + (b.y / B).toFixed(1) + " hp " + Math.round(p.hp) + " $" + Math.floor(p.cash) + " " + car + (wanted.level ? " " + wanted.level + "★" : "") + (S.inside ? " in " + S.inside.venue.id + ":" + S.inside.lay.floors[S.inside.f].id : "") + " mode " + S.mode;
    } catch { return "?"; }
  }
  const notice = s => emit("notice", s);
  const big = (title, sub = "", kind = "") => emit("big", { title, sub, kind });
  const input = new Set();
  const aim = { x: 0, y: 0, active: false, down: false };
  const stick = { x: 0, y: 0, active: false };
  const THRESH = [0, .3, 4, 9, 16, 26];
  const START = W.byId.motel;

  const p = {
    x: START.x, y: START.y, a: -Math.PI / 2, vx: 0, vy: 0, hp: 100, armor: 0, cash: 2500,
    look: { ...D.defaultLook }, wardrobe: ["tee-sun", "jeans", "sneakers", "hat-none", "glasses-none", "extra-none"],
    weapons: { fist: Infinity }, cur: "fist", car: null, moving: false, running: false, punch: 0, phase: 0, dead: false, knockX: 0, knockY: 0, player: true
  };
  const wanted = { level: 0, heat: 0, evade: 0, seen: false, bust: 0 };
  const S = {
    mode: "play", elapsed: 0, clock: 16 * 60 + 40, timeScale: 1, lastShot: -9, cut: null, deathT: 0, deathKind: "",
    garage: [], props: ["motel"], spawn: "motel", records: {}, jumps: [], packages: [], stats: { kills: 0, cops: 0, races: 0, jumps: 0, distance: 0 },
    taken: new Map(), drops: [], venue: null, suppressRace: null, way: null, air: null, taxi: null, delivery: null, robbed: {}, cheat: "", gid: 1,
    lastCar: null, viewW: 1200, viewH: 800, zoom: 1.3, saveT: 0, gps: null, gpsKey: "", gpsT: 0, fireHeld: false,
    inside: null, fade: 0,
    fbi: { ev: 0, tails: 0, wire: false, raided: false, job: null, loose: [] }
  };
  const cam = { x: p.x, y: p.y, zoom: 1.35, shake: 0 };
  let race = null;

  // ---------------------------------------------------------------- helpers
  const body = () => p.car || p;
  const blk = (x, y, r) => S.inside ? Interior.blocked(S.inside, x, y, r) : W.blocked(x, y, r);
  const worldPos = () => S.inside ? { x: S.inside.back.x, y: S.inside.back.y } : { x: body().x, y: body().y };
  const viewR = () => hyp(S.viewW, S.viewH) / 2 / cam.zoom;
  // any police in sight of (x, y): a patrol car (chasing or not), an officer on foot, or the helicopter
  const copsSee = (x, y, r) => E.vehicles.some(v => (v.model === "police" || v.model === "fbi") && v.driver && !v.dead && hyp(v.x - x, v.y - y) < r) || E.peds.some(q => q.cop && !q.dead && hyp(q.x - x, q.y - y) < r * .8) || !!(E.heli && hyp(E.heli.x - x, E.heli.y - y) < 900);
  const nearCops = (x, y, r) => E.vehicles.some(v => v.ai && v.ai.kind === "cop" && hyp(v.x - x, v.y - y) < r) || E.peds.some(q => q.cop && !q.dead && hyp(q.x - x, q.y - y) < r * .8);
  const garageSpot = v => {
    if (v.bay) return { x: v.bay.x, y: v.bay.y, a: v.bay.a }; // a Marina venue's bay, squared to its street
    const L = W.lot(v.i, v.j), g = L.ground.find(q => q.kind === "garage" || q.kind === "showfloor" || q.kind === "bay");
    return g ? { x: g.x + g.w / 2, y: g.y + g.h / 2 } : { x: v.x, y: v.y - 30 };
  };
  const carSpec = v => ({ model: v.model, color: v.color, color2: v.color2, livery: v.livery, neon: v.neon, num: v.num });
  function garageEntry(v) { return v && v.gid ? S.garage.find(g => g.gid === v.gid) : null; }
  function syncGarage(v) { const g = garageEntry(v); if (g) Object.assign(g, carSpec(v)); }

  // ---------------------------------------------------------------- save / load
  function save() {
    try {
      const car = p.car || S.lastCar;
      localStorage.setItem(KEY, JSON.stringify({
        v: 2,
        p: { x: worldPos().x, y: worldPos().y, hp: Math.max(1, Math.round(p.hp)), armor: Math.round(p.armor), cash: Math.floor(p.cash), look: p.look, wardrobe: p.wardrobe, weapons: Object.fromEntries(Object.entries(p.weapons).filter(([k]) => k !== "fist")), cur: p.cur },
        garage: S.garage, props: S.props, spawn: S.spawn, records: S.records, jumps: S.jumps, packages: S.packages, stats: S.stats, clock: S.clock, gid: S.gid,
        delivery: S.delivery,
        fbi: { ev: S.fbi.ev, tails: S.fbi.tails, wire: S.fbi.wire, raided: S.fbi.raided },
        gangs: typeof Gangs !== "undefined" ? Gangs.save() : null,
        car: car && !car.dead && !car.loaner ? { ...carSpec(car), gid: car.gid || 0, x: car.x, y: car.y, a: car.a, hp: car.hp, riding: p.car === car } : null
      }));
    } catch { /* storage may be unavailable */ }
  }
  function load() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(KEY)); } catch { d = null; }
    if (!d || d.v !== 2 || !d.p || !Number.isFinite(d.p.x) || !Number.isFinite(d.p.y)) return false;
    const inWorld = (x, y) => x > 0 && y > 0 && x < W.width && y < W.height;
    if (!inWorld(d.p.x, d.p.y)) return false;
    Object.assign(p, { x: d.p.x, y: d.p.y, hp: clamp(+d.p.hp || 100, 1, 100), armor: clamp(+d.p.armor || 0, 0, 100), cash: Math.max(0, Math.floor(+d.p.cash || 0)) });
    if (d.p.look) for (const k of Object.keys(D.defaultLook)) if (d.p.look[k] && (k === "skin" || k === "hair" || D.clothesById[d.p.look[k]])) p.look[k] = d.p.look[k];
    if (Array.isArray(d.p.wardrobe)) p.wardrobe = [...new Set([...p.wardrobe, ...d.p.wardrobe.filter(id => D.clothesById[id])])];
    if (d.p.weapons) for (const [k, n] of Object.entries(d.p.weapons)) if (D.weapons[k] && Number.isFinite(n)) p.weapons[k] = n;
    if (D.weapons[d.p.cur] && p.weapons[d.p.cur] !== undefined) p.cur = d.p.cur;
    S.garage = Array.isArray(d.garage) ? d.garage.filter(g => D.vehicles[g.model]) : [];
    S.props = Array.isArray(d.props) ? d.props.filter(id => W.byId[id]) : ["motel"];
    if (!S.props.includes("motel")) S.props.unshift("motel");
    S.spawn = W.byId[d.spawn] ? d.spawn : "motel";
    S.records = d.records || {};
    S.jumps = Array.isArray(d.jumps) ? d.jumps : [];
    S.packages = Array.isArray(d.packages) ? d.packages : [];
    S.stats = { ...S.stats, ...(d.stats || {}) };
    S.clock = Number(d.clock) || S.clock;
    if (typeof Gangs !== "undefined") Gangs.load(d.gangs);
    S.gid = Math.max(S.gid, Number(d.gid) || 1, ...S.garage.map(g => g.gid + 1));
    S.delivery = d.delivery && W.byId[d.delivery.dest] ? d.delivery : null;
    if (d.fbi) Object.assign(S.fbi, { ev: clamp(+d.fbi.ev || 0, 0, 100), tails: +d.fbi.tails || 0, wire: !!d.fbi.wire, raided: !!d.fbi.raided });
    if (d.car && D.vehicles[d.car.model] && inWorld(d.car.x, d.car.y)) {
      const v = E.spawnVehicle(d.car.model, d.car.x, d.car.y, d.car.a || 0, { color: d.car.color, color2: d.car.color2, livery: d.car.livery, neon: d.car.neon, num: d.car.num, gid: d.car.gid || 0 });
      v.hp = clamp(+d.car.hp || v.maxHp, 1, v.maxHp);
      v.persistent = true;
      S.lastCar = v;
      if (d.car.riding) { p.car = v; v.driver = "player"; p.x = v.x; p.y = v.y; }
    }
    cam.x = p.x; cam.y = p.y;
    return true;
  }
  function newGame() {
    const v = garageSpot(START);
    const car = E.spawnVehicle("stallion", v.x, v.y, Math.PI / 2, { color: "#db7053", gid: S.gid });
    S.garage.push({ gid: S.gid++, ...carSpec(car) });
    car.persistent = true;
    S.lastCar = car;
  }

  // ---------------------------------------------------------------- modes & view
  function setMode(m) {
    S.mode = m;
    input.clear();
    S.fireHeld = false;
    aim.down = false;
    emit("mode", m);
  }
  function setView(w, h) { S.viewW = w; S.viewH = h; }

  // ---------------------------------------------------------------- crime & wanted
  function crime(kind, x, y) {
    if (S.noCops || p.dead) return;
    const fj = S.fbi.job;
    if (fj && fj.kind === "raid" && fj.phase === "fight" && kind !== "hitcop" && kind !== "killcop" && kind !== "copcar" && hyp(x - fj.at.x, y - fj.at.y) < 900) return; // the agents have your back
    // hitting someone with your car only counts if the police see it; shooting is heard everywhere
    if ((kind === "runover" || kind === "roadkill") && !copsSee(x, y, 650)) { if (kind === "roadkill") S.stats.kills++; return; }
    const add = { shots: .35, assault: .6, hitped: 1.2, killped: 2.2, runover: 1.2, roadkill: 2.2, hitcop: 2.5, killcop: 5, copcar: 3, carjack: 1.2, destroy: 1.5, explosion: 1.6, rob: 5, killgang: 1.3, killmob: 4.2 }[kind] || 1;
    if (kind === "carjack" && !nearCops(x, y, 520)) return;
    if (kind === "assault" && !nearCops(x, y, 520) && !E.peds.some(q => !q.dead && hyp(q.x - x, q.y - y) < 220)) return;
    if (kind === "killped" || kind === "roadkill" || kind === "killgang" || kind === "killmob") S.stats.kills++;
    if (kind === "killcop") S.stats.cops++;
    wanted.heat = Math.min(40, wanted.heat + add);
    let lvl = 0;
    for (let k = 1; k < 6; k++) if (wanted.heat >= THRESH[k]) lvl = k;
    if (kind === "killcop" || kind === "rob") lvl = Math.max(lvl, 2);
    if (lvl > wanted.level) { wanted.level = lvl; emit("wanted", lvl); }
    wanted.evade = 0;
  }
  function setWanted(lvl) {
    wanted.level = clamp(lvl, 0, 5);
    wanted.heat = THRESH[wanted.level] + (wanted.level ? .01 : 0);
    wanted.evade = 0;
    if (!wanted.level) E.clearPolice();
    emit("wanted", wanted.level);
  }
  function wantedStep(dt) {
    if (!wanted.level) { wanted.seen = false; wanted.bust = 0; return; }
    const b = body();
    const seen = E.vehicles.some(v => v.ai && v.ai.kind === "cop" && hyp(v.x - b.x, v.y - b.y) < 620) || E.peds.some(q => q.cop && !q.dead && hyp(q.x - b.x, q.y - b.y) < 420) || (E.heli && hyp(E.heli.x - b.x, E.heli.y - b.y) < 900);
    wanted.seen = seen;
    if (seen) wanted.evade = 0;
    else {
      wanted.evade += dt;
      if (wanted.evade > 7 + wanted.level * 3) {
        wanted.level--; wanted.heat = THRESH[wanted.level] + (wanted.level ? .01 : 0); wanted.evade = 0;
        emit("wanted", wanted.level);
        if (!wanted.level) notice("You lost the cops");
      }
    }
    // arrest
    let grab = false;
    for (const q of E.peds) {
      if (!q.cop || q.dead || q.knock) continue;
      const d = hyp(q.x - b.x, q.y - b.y);
      if (!p.car && d < 18 && !p.running) grab = true;
      if (p.car && d < 34 && E.speedOf(p.car) < 25) grab = true;
    }
    wanted.bust = grab ? wanted.bust + dt : Math.max(0, wanted.bust - dt * 2);
    if (wanted.bust > 1.4) busted();
  }

  // ---------------------------------------------------------------- health, death
  function hurtPlayer(dmg, src) {
    if (p.dead || S.god || dmg <= 0) return;
    S.lastHurt = src && src.explosion ? "explosion" : src && src.vehicle ? "hit by a car" : src && src.by ? "shot/punched" : p.car ? "crash" : "hurt";
    if (p.armor > 0) { const a = Math.min(p.armor, dmg * .7); p.armor -= a; dmg -= a; }
    p.hp -= dmg;
    emit("hurt", dmg);
    if (src && src.explosion) cam.shake = Math.max(cam.shake, 10);
    if (p.hp <= 0) { p.hp = 0; die("wasted"); }
  }
  function crashHurt(impact) {
    const v = p.car;
    if (!v) return;
    cam.shake = Math.max(cam.shake, Math.min(12, impact / 40));
    if (impact > 170) hurtPlayer((impact - 170) * (v.M.bike ? .22 : .05), null);
    // a fatal crash already pulled you out of the car (that used to freeze the game on WASTED)
    if (v.M.bike && impact > 230 && !p.dead && p.car === v) { exitCar(true); notice("Thrown off the bike!"); v.ctl.hand = 1; }
  }
  function die(kind) {
    if (p.dead) return;
    p.dead = true;
    S.deathKind = kind;
    S.deathT = 0;
    S.timeScale = .35;
    if (race) endRace(false, true);
    if (S.taxi) S.taxi = null;
    if (typeof Gangs !== "undefined") Gangs.playerDied();
    if (p.car) { const v = p.car; p.car = null; v.driver = null; }
    if (typeof Log !== "undefined") Log.event("DEATH", kind + " (" + (S.lastHurt || "?") + ") @ " + snap());
    big(kind === "wasted" ? "WASTED" : "BUSTED", kind === "wasted" ? "Hospital fee $100" : "Fine $" + 250 * Math.max(1, wanted.level), kind);
    emit(kind);
  }
  function busted() { if (!p.dead) die("busted"); }
  function respawn() {
    const kind = S.deathKind;
    const list = W.places.filter(v => v.service === (kind === "wasted" ? "hospital" : "police"));
    const at = list.reduce((b, v) => hyp(v.x - p.x, v.y - p.y) < hyp(b.x - p.x, b.y - p.y) ? v : b, list[0]);
    const fee = kind === "wasted" ? 100 : 250 * Math.max(1, wanted.level);
    p.cash = Math.max(0, p.cash - fee);
    p.dead = false; p.hp = 100; p.armor = 0; p.knockX = p.knockY = 0;
    if (typeof Log !== "undefined") Log.event("RESPWN", at.name + " fee $" + fee + " after " + S.deathT.toFixed(1) + "s");
    setWanted(0);
    E.clearAround(at.x, at.y, 300);
    p.x = at.x; p.y = at.y + 8; p.a = Math.PI / 2;
    cam.x = p.x; cam.y = p.y;
    S.timeScale = 1;
    save();
  }

  // ---------------------------------------------------------------- vehicles
  function nearestVehicle(r = 34) {
    if (S.inside) return null;
    let best = null, bd = r;
    for (const v of E.vehicles) {
      if (v.dead || (v.z || 0) > 4 || v.driver === "player") continue;
      const d = Math.min(...E.circles(v).map(([cx, cy, rr]) => hyp(cx - p.x, cy - p.y) - rr));
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  }
  function enterExit() {
    if (p.dead || S.cut || S.mode !== "play" || S.inside) return;
    if (race && race.phase !== "run" && race.phase !== "done") return;
    if (p.car) { exitCar(); return; }
    const v = nearestVehicle();
    if (!v) return;
    if (v.burn > 0) { notice("It's on fire!"); return; }
    if (v.ai && v.ai.kind === "racer") return;
    if (v.driver === "npc") {
      const victim = E.bail(v, E.rand() < .75);
      crime("carjack", v.x, v.y);
      if (victim) notice("Carjacked a " + v.M.name);
    } else if (v.driver === "cop" || (v.ai && v.ai.kind === "cop")) {
      for (let k = 0; k < (v.crew || 1); k++) E.spawnPed(v.x + Math.cos(v.a + 1.6) * 18 * (k ? -1 : 1), v.y + Math.sin(v.a + 1.6) * 18 * (k ? -1 : 1), { cop: true, state: "cop", armed: "pistol" });
      crime("copcar", v.x, v.y);
    } else if (v.parkedCop || v.model === "police") crime("copcar", v.x, v.y);
    v.driver = "player"; v.ai = null; v.siren = false; v.crew = 0;
    if (v.parkedId) E.takenParked.add(v.parkedId);
    if (S.lastCar && S.lastCar !== v && !S.lastCar.gid) S.lastCar.persistent = false;
    v.persistent = true;
    // the Family plants bombs in cars you leave lying around
    if (v === S.lastCar && (v.leftT || 0) > 40 && !S.bomb && typeof Gangs !== "undefined" && Gangs.war("giorno") >= 2 && E.rand() < .35) {
      S.bomb = { v, t: 3.6, beep: 0 };
      notice("You hear a faint beeping under the seat… GET OUT!");
      if (typeof Log !== "undefined") Log.event("BOMB", "car bomb armed @ " + snap());
    }
    v.leftT = 0;
    S.lastCar = v;
    p.car = v;
    p.x = v.x; p.y = v.y;
    emit("enter", v);
  }
  function exitCar(thrown = false) {
    const v = p.car;
    if (!v) return;
    const sp = E.speedOf(v);
    let spot = null;
    for (const side of [-1, 1]) for (const d of [20, 28, 36]) {
      const a = v.a + side * Math.PI / 2, x = v.x + Math.cos(a) * d, y = v.y + Math.sin(a) * d;
      if (!spot && !W.blocked(x, y, 5) && !E.vehicles.some(o => o !== v && hyp(o.x - x, o.y - y) < 14)) spot = { x, y };
    }
    if (!spot) for (const d of [30, 40]) for (const s of [1, -1]) { const x = v.x + Math.cos(v.a) * d * s, y = v.y + Math.sin(v.a) * d * s; if (!spot && !W.blocked(x, y, 5)) spot = { x, y }; }
    if (!spot) { notice("No room to get out"); return; }
    p.car = null;
    v.driver = null;
    v.ctl = { gas: 0, brake: 0, steer: 0, hand: sp < 60 ? 1 : 0 };
    p.x = spot.x; p.y = spot.y;
    if (sp > 90 || thrown) {
      hurtPlayer(Math.min(40, sp * .06), null);
      p.knockX = v.vx * .5; p.knockY = v.vy * .5;
      if (!thrown) notice("Bailed out!");
    }
    if (S.taxi) { endTaxi("You left the cab"); }
    emit("exit", v);
  }

  // ---------------------------------------------------------------- weapons
  const owned = w => w === "fist" || p.weapons[w] !== undefined;
  function cycleWeapon(dir = 1) {
    const list = D.weaponOrder.filter(owned);
    const k = list.indexOf(p.cur);
    p.cur = list[(k + dir + list.length) % list.length];
    emit("weapon", p.cur);
  }
  function selectWeapon(w) { if (owned(w)) { p.cur = w; emit("weapon", w); } }
  function aimAngle() {
    const b = body();
    if (aim.active) return Math.atan2(aim.y - b.y, aim.x - b.x);
    const wp = D.weapons[p.cur], range = wp.melee ? 40 : Math.min(wp.range, 340);
    const face = p.car ? p.car.a : p.a;
    let best = null, bs = Infinity;
    const consider = (o, pri) => {
      const d = hyp(o.x - b.x, o.y - b.y);
      if (d > range || d < 4) return;
      const da = Math.abs(E.angDiff(face, Math.atan2(o.y - b.y, o.x - b.x)));
      if (da > (stick.active || S.touch ? 1.2 : .5)) return;
      const score = d * (1 + da) * pri;
      if (score < bs) { bs = score; best = o; }
    };
    for (const q of E.peds) if (!q.dead) consider(q, q.cop || q.state === "fight" ? .4 : 1);
    for (const v of E.vehicles) if (!v.dead && v !== p.car && v.ai && v.ai.kind === "cop") consider(v, .6);
    return best ? Math.atan2(best.y - b.y, best.x - b.x) : face;
  }
  function tryFire() {
    if (p.dead || S.cut || (race && race.phase !== "run")) return;
    if (S.inside) { if (S.elapsed - S.lastShot > 2) { S.lastShot = S.elapsed; notice("No weapons inside the mall"); } return; }
    const w = p.cur, wp = D.weapons[w];
    if (S.elapsed - S.lastShot < wp.rate) return;
    if (!wp.melee && !(p.weapons[w] > 0)) { notice("Out of ammo"); const k = D.weaponOrder.filter(x => x === "fist" || p.weapons[x] > 0); p.cur = k[k.length - 1]; emit("weapon", p.cur); return; }
    if (p.car && !(wp.driveby || w === "pistol")) return;
    S.lastShot = S.elapsed;
    const ang = aimAngle();
    if (wp.melee) { melee(ang); return; }
    if (!p.car) p.a = ang;
    p.weapons[w]--;
    const b = body();
    const throwDist = aim.active ? hyp(aim.x - b.x, aim.y - b.y) : 240;
    E.fire({ x: b.x, y: b.y, player: true, vehicle: p.car, moving: p.moving }, w, ang, { throwDist });
    if (!wp.thrown && !wp.rocket) crime("shots", b.x, b.y);
  }
  function melee(ang) {
    p.punch = .2;
    p.a = ang;
    emit("punch", p);
    let best = null, bd = 24;
    for (const q of E.peds) {
      if (q.dead) continue;
      const d = hyp(q.x - p.x, q.y - p.y);
      if (d < bd && Math.abs(E.angDiff(ang, Math.atan2(q.y - p.y, q.x - p.x))) < 1.2) { bd = d; best = q; }
    }
    if (best) E.damagePed(best, D.weapons.fist.dmg, "player", ang, 70);
  }
  function throwGrenade() {
    if (S.inside) { notice("No weapons inside the mall"); return; }
    if (!(p.weapons.grenade > 0)) { notice("No grenades"); return; }
    const prev = p.cur;
    p.cur = "grenade";
    S.lastShot = -9;
    tryFire();
    if (owned(prev) && (prev === "fist" || p.weapons[prev] > 0)) p.cur = prev;
  }

  // ---------------------------------------------------------------- per-frame player
  const hold = (...k) => k.some(x => input.has(x));
  function playerStep(dt) {
    p.punch = Math.max(0, p.punch - dt);
    if (p.car) {
      const v = p.car;
      let gas = 0, brake = 0, steer = 0;
      // the car drives toward the screen direction you push: stick, arrows or WASD
      let sx = (hold("d", "arrowright") ? 1 : 0) - (hold("a", "arrowleft") ? 1 : 0), sy = (hold("s", "arrowdown") ? 1 : 0) - (hold("w", "arrowup") ? 1 : 0);
      if (stick.active && hyp(stick.x, stick.y) > .2) { sx = stick.x; sy = stick.y; }
      const smag = Math.min(1, hyp(sx, sy));
      if (smag > .2) {
        const want = Math.atan2(sy, sx), vf = E.fwdSpeed(v), diff = E.angDiff(v.a, want);
        if (Math.abs(diff) > 2.35 && vf < 70) { // pointing behind you: back up toward it
          brake = smag; gas = 0;
          steer = clamp(-E.angDiff(v.a, want + Math.PI) * 1.8, -1, 1);
        } else {
          steer = clamp(diff * 2, -1, 1);
          gas = smag * (Math.abs(diff) > 1.5 ? .55 : 1);
          if (Math.abs(diff) > 1.9 && vf > 140) { gas = 0; brake = .7; } // sharp U-turn: slow down first
        }
      }
      if (input.has("gas")) gas = 1;
      if (input.has("brake")) brake = 1;
      v.ctl.gas = gas; v.ctl.brake = brake; v.ctl.steer = steer; v.ctl.hand = hold(" ", "hand") ? 1 : 0;
      if (race && race.phase !== "run") { v.ctl.gas = v.ctl.steer = 0; v.ctl.hand = 1; }
      p.x = v.x; p.y = v.y; p.a = v.a; p.vx = v.vx; p.vy = v.vy;
      p.moving = false;
      if (v.dead) { const sp = E.speedOf(v); p.car = null; v.driver = null; hurtPlayer(150, { explosion: true }); return; }
      if (v.burn > 0 && !v.warned) { v.warned = true; notice("Your car is on fire — get out!"); }
      if (S.fireHeld) tryFire();
      S.stats.distance += E.speedOf(v) * dt;
      return;
    }
    let mx = (hold("d", "arrowright") ? 1 : 0) - (hold("a", "arrowleft") ? 1 : 0), my = (hold("s", "arrowdown") ? 1 : 0) - (hold("w", "arrowup") ? 1 : 0);
    let mag = hyp(mx, my);
    if (stick.active && hyp(stick.x, stick.y) > .15) { mx = stick.x; my = stick.y; mag = Math.min(1, hyp(mx, my)); }
    p.running = hold("shift", "run") || (stick.active && mag > .9);
    const sp = (p.running ? 150 : 92) * (mag ? Math.max(.4, mag) : 0);
    p.moving = mag > 0;
    let dx = 0, dy = 0;
    if (mag) { const l = hyp(mx, my); dx = mx / l * sp * dt; dy = my / l * sp * dt; if (!aim.active || !S.fireHeld) p.a = Math.atan2(my, mx); }
    if (p.knockX || p.knockY) { dx += p.knockX * dt; dy += p.knockY * dt; const f = Math.exp(-5 * dt); p.knockX *= f; p.knockY *= f; if (hyp(p.knockX, p.knockY) < 5) p.knockX = p.knockY = 0; }
    if (!blk(p.x + dx, p.y, 5)) p.x += dx;
    if (!blk(p.x, p.y + dy, 5)) p.y += dy;
    if (!S.inside) for (const v of E.vehicles) { // don't walk through cars
      if (Math.abs(v.x - p.x) > 40 || Math.abs(v.y - p.y) > 40 || (v.z || 0) > 10) continue;
      for (const [cx, cy, r] of E.circles(v)) { const d = hyp(p.x - cx, p.y - cy), m = r + 5; if (d < m && d > 0) { const nx = cx + (p.x - cx) / d * m, ny = cy + (p.y - cy) / d * m; if (!W.blocked(nx, ny, 5)) { p.x = nx; p.y = ny; } } }
    }
    if (aim.active && (S.fireHeld || aim.down)) p.a = Math.atan2(aim.y - p.y, aim.x - p.x);
    if (S.fireHeld) tryFire();
  }

  // ---------------------------------------------------------------- pickups, drops, packages
  function dropCash(x, y, amount) { S.drops.push({ x, y, kind: "cash", amount, t: 0 }); if (S.drops.length > 40) S.drops.shift(); }
  function pickupsStep(dt) {
    const b = body(), now = S.elapsed;
    for (const pu of W.pickups) {
      if (Math.abs(pu.x - b.x) > 30 || Math.abs(pu.y - b.y) > 30) continue;
      const until = S.taken.get(pu.id);
      if (until && until > now) continue;
      if (hyp(pu.x - b.x, pu.y - b.y) > 22) continue;
      if (!givePickup(pu.kind)) continue;
      S.taken.set(pu.id, now + 150);
    }
    for (let k = S.drops.length - 1; k >= 0; k--) {
      const dr = S.drops[k];
      dr.t += dt;
      if (dr.t > 60) { S.drops.splice(k, 1); continue; }
      if (dr.t > .4 && hyp(dr.x - b.x, dr.y - b.y) < 20) { p.cash += dr.amount; S.drops.splice(k, 1); emit("cash", dr.amount); }
    }
    for (const pk of W.packages) {
      if (Math.abs(pk.x - b.x) > 24 || Math.abs(pk.y - b.y) > 24 || S.packages.includes(pk.id)) continue;
      if (hyp(pk.x - b.x, pk.y - b.y) > 20) continue;
      S.packages.push(pk.id);
      p.cash += 250;
      const n = S.packages.length;
      big("HIDDEN PACKAGE", n + " of " + W.packages.length + " · +$250", "pkg");
      if (n === W.packages.length) { p.cash += 25000; big("ALL PACKAGES FOUND", "+$25,000 bonus", "pkg"); }
      emit("cash", 250);
      save();
    }
  }
  function givePickup(kind) {
    if (kind === "health") { if (p.hp >= 100) return false; p.hp = Math.min(100, p.hp + 50); notice("+Health"); }
    else if (kind === "armor") { if (p.armor >= 100) return false; p.armor = Math.min(100, p.armor + 50); notice("+Armor"); }
    else if (kind === "cash") { const n = 100 + Math.floor(E.rand() * 400); p.cash += n; emit("cash", n); }
    else if (D.weapons[kind]) {
      const wp = D.weapons[kind], first = p.weapons[kind] === undefined;
      p.weapons[kind] = (p.weapons[kind] || 0) + Math.ceil(wp.start / 2);
      if (first) p.cur = kind;
      notice(wp.name + (first ? " picked up" : " ammo"));
      emit("weapon", p.cur);
    }
    emit("pickup", kind);
    return true;
  }

  // ---------------------------------------------------------------- venues / shops
  function nearVenue() {
    if (S.inside) return null;
    const b = body();
    return W.places.find(v => hyp(v.x - b.x, v.y - b.y) < (p.car ? 48 : 34)) || null;
  }
  function nearRace() {
    if (S.inside) return null;
    const b = body();
    return W.races.find(rc => hyp(rc.x - b.x, rc.y - b.y) < (p.car ? 44 : 30)) || null;
  }
  function action() {
    if (p.dead || S.mode !== "play") return;
    if (S.cut && S.cut.kind === "race") { if (race && race.phase === "intro") race.t = 99; return; }
    if (S.cut) return;
    const rc = nearRace();
    if (rc && !race) { startRace(rc); return; }
    if (S.inside) { insideAction(); return; }
    const v = nearVenue();
    if (v) { openVenue(v); return; }
    if (!p.car) enterExit();
    else if (p.car.model === "cab") toggleTaxi();
  }
  function openVenue(v) {
    if (v.service === "landmark") { notice(v.name + " · " + v.kind); return; }
    if (v.service === "mosque") { notice(v.name + " · a place of prayer"); return; }
    if (v.service === "mall") { enterMall(v); return; }
    if (v.service === "casino") {
      if (p.car) { notice("Valet only — park up and walk in"); return; }
      const fed = v.house === "fbi";
      if (!fed && typeof Gangs !== "undefined" && Gangs.raided()) { notice("Closed by federal order. Agents are still carrying out boxes."); return; }
      if (!fed && typeof Gangs !== "undefined" && Gangs.war("giorno") >= 1) { notice("Security: \"The Family doesn't want your money. Walk away.\""); return; }
      if ((fed ? S.sandsBan || 0 : S.casinoBan || 0) > S.elapsed) { notice(fed ? "The floor manager says the tables are closed to you tonight" : "Security won't let you back in today"); return; }
    }
    if (v.service === "spray") {
      if (!p.car) { notice("Drive a car into the spray bay"); return; }
      if (p.car.M.bike || p.car.model === "bus" || p.car.model === "hauler") { notice("We can't fit that in the bay"); return; }
      sprayIn(v);
      return;
    }
    if (v.service === "dispatch" && !p.car && false) return;
    S.venue = v;
    setMode("shop");
    emit("shop", v);
  }
  // ---------------------------------------------------------------- the Giorno Grand Casino (the house always wins, and the Family takes it)
  const SLOT = ["7", "BAR", "★", "♦", "♥", "♣"], SLOT_W = [1, 2, 3, 4, 4, 4], SLOT_PAY = [100, 30, 15, 8, 8, 8];
  const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
  const MAX_BET = 1000;
  function canBet(bet) {
    if (((S.venue && S.venue.house === "fbi" ? S.sandsBan : S.casinoBan) || 0) > S.elapsed) { notice("Security won't let you back in today"); return false; }
    if (!(bet > 0) || bet > MAX_BET) return false;
    if (p.cash < bet) { notice("Not enough cash"); emit("deny"); return false; }
    return true;
  }
  function settle(bet, win, prepaid = false) { // pay out, and the house watches winners
    p.cash += prepaid ? win : win - bet;
    const net = win - bet, fed = S.venue && S.venue.house === "fbi";
    if (fed) { // Bayfront Sands: the Bureau's casino. It keeps the house edge; the Family's money is only washed here
      if (net > 0) emit("cash", net); else if (net < 0) emit("spend", -net);
      S.stats.casino = (S.stats.casino || 0) + net;
      S.sandsNet = (S.sandsNet || 0) + net;
      if (S.sandsNet > 30000) { S.sandsBan = S.elapsed + 12 * 60; S.sandsNet = 0; notice("The floor manager comps you a suite and suggests you call it a night."); emit("casinoBan"); }
      return;
    }
    if (net > 0) emit("cash", net); else if (net < 0) emit("spend", -net);
    S.stats.casino = (S.stats.casino || 0) + net;
    S.casinoNet = (S.casinoNet || 0) + net;
    if (typeof Gangs !== "undefined") Gangs.take(-net, "casino");
    if (typeof Log !== "undefined" && Math.abs(net) >= 500) Log.event("CASINO", (net > 0 ? "won $" : "lost $") + Math.abs(net) + " · session " + S.casinoNet);
    if (S.casinoNet > 20000) {
      S.casinoBan = S.elapsed + 24 * 60; S.casinoNet = 0;
      notice("Two men in suits walk you to the door. The Family doesn't like big winners.");
      emit("casinoBan");
    } else if (S.casinoNet > 8000 && !S.casinoWarned) { S.casinoWarned = true; notice("The pit boss is watching you very closely…"); }
  }
  function slots(bet) {
    if (!canBet(bet)) return null;
    const spin = () => { let r = Math.random() * 18; for (let k = 0; k < 6; k++) { r -= SLOT_W[k]; if (r < 0) return k; } return 5; };
    const r = [spin(), spin(), spin()];
    const three = r[0] === r[1] && r[1] === r[2], pair = !three && (r[0] === r[1] || r[1] === r[2] || r[0] === r[2]);
    const mult = three ? SLOT_PAY[r[0]] : pair ? 1 : 0;
    settle(bet, bet * mult);
    return { reels: r.map(k => SLOT[k]), mult, win: bet * mult };
  }
  function roulette(bet, pick) { // pick: red, black, odd, even, low, high, or a number 0–36
    if (!canBet(bet)) return null;
    const n = Math.floor(Math.random() * 37), color = n === 0 ? "green" : RED.has(n) ? "red" : "black";
    let win = 0;
    if (typeof pick === "number") win = pick === n ? bet * 36 : 0;
    else if (n !== 0) {
      const hit = pick === "red" || pick === "black" ? color === pick : pick === "odd" ? n % 2 === 1 : pick === "even" ? n % 2 === 0 : pick === "low" ? n <= 18 : n >= 19;
      if (hit) win = bet * 2;
    }
    settle(bet, win);
    return { n, color, win, pick };
  }
  const card = () => 1 + Math.floor(Math.random() * 13);
  const handVal = h => { let t = 0, aces = 0; for (const c of h) { t += c === 1 ? 11 : Math.min(10, c); if (c === 1) aces++; } while (t > 21 && aces--) t -= 10; return t; };
  function bjDeal(bet) {
    if (S.bj && !S.bj.done) return S.bj;
    if (!canBet(bet)) return null;
    p.cash -= bet;
    S.bj = { bet, you: [card(), card()], dealer: [card(), card()], done: false, msg: "", win: 0 };
    if (handVal(S.bj.you) === 21) return bjStand();
    return S.bj;
  }
  function bjHit() {
    const b = S.bj;
    if (!b || b.done) return b;
    b.you.push(card());
    if (handVal(b.you) > 21) { b.done = true; b.msg = "Bust"; settle(b.bet, 0, true); }
    else if (handVal(b.you) === 21) return bjStand();
    return b;
  }
  function bjDouble() {
    const b = S.bj;
    if (!b || b.done || b.you.length !== 2 || p.cash < b.bet) return b;
    p.cash -= b.bet; b.bet *= 2; b.you.push(card());
    if (handVal(b.you) > 21) { b.done = true; b.msg = "Bust"; settle(b.bet, 0, true); return b; }
    return bjStand();
  }
  function bjStand() {
    const b = S.bj;
    if (!b || b.done) return b;
    const y = handVal(b.you), natural = y === 21 && b.you.length === 2;
    if (!natural) while (handVal(b.dealer) < 17) b.dealer.push(card());
    const d = handVal(b.dealer), dNatural = d === 21 && b.dealer.length === 2;
    let win = 0;
    if (natural && !dNatural) { win = Math.floor(b.bet * 2.5); b.msg = "Blackjack!"; }
    else if (natural && dNatural) { win = b.bet; b.msg = "Push"; }
    else if (d > 21) { win = b.bet * 2; b.msg = "Dealer busts — you win"; }
    else if (y > d) { win = b.bet * 2; b.msg = "You win"; }
    else if (y === d) { win = b.bet; b.msg = "Push"; }
    else b.msg = "Dealer wins";
    b.win = win; b.done = true;
    settle(b.bet, win, true);
    return b;
  }
  // ---------------------------------------------------------------- the Giorno Family's reach: dirty cops and car bombs
  function mobStep(dt) {
    const lvl = Gangs.war("giorno"), b = body();
    S.dirtyT = Math.max(0, (S.dirtyT || 0) - dt);
    if (lvl >= 2 && !Gangs.raided() && !(S.fbi.job && S.fbi.job.kind === "raid") && !wanted.level && !S.noCops && S.dirtyT <= 0 && !p.dead && Gangs.ownerAt(b.x, b.y) === "giorno") {
      setWanted(1); emit("wanted", 1);
      notice("A cop on the Family's payroll called you in");
      S.dirtyT = 150;
    }
    if (S.lastCar && p.car !== S.lastCar) S.lastCar.leftT = (S.lastCar.leftT || 0) + dt;
    const bm = S.bomb;
    if (bm) {
      bm.t -= dt; bm.beep -= dt;
      if (bm.beep <= 0) { bm.beep = Math.max(.1, bm.t / 7); emit("beep"); }
      if (bm.t <= 0) { S.bomb = null; if (!bm.v.dead) E.explode(bm.v.x, bm.v.y, null, 1.6); }
    }
  }
  // ---------------------------------------------------------------- walking around inside a mall
  function enterMall(v) {
    if (p.car) { notice("Park up and walk in"); return; }
    if (wanted.level) { notice("Security won't let you in with the cops after you"); return; }
    const lay = Interior.layout(v);
    S.inside = { venue: v, lay, f: lay.start.f, back: { x: p.x, y: p.y }, npcs: Interior.populate(lay) };
    p.x = lay.start.x; p.y = lay.start.y; p.a = lay.start.a; p.knockX = p.knockY = 0;
    cam.x = p.x; cam.y = p.y - 60;
    S.fade = 1;
    notice("Welcome to " + v.name);
    emit("mall", v);
  }
  function leaveMall(quiet = false) {
    const st = S.inside;
    if (!st) return;
    S.inside = null;
    p.x = st.back.x; p.y = st.back.y + 10; p.a = Math.PI / 2;
    cam.x = p.x; cam.y = p.y;
    S.fade = quiet ? 0 : 1;
    if (!quiet) notice(st.venue.name);
    emit("mall", null);
  }
  function insideAction() {
    const st = S.inside, it = Interior.nearest(st, p);
    if (!it) return false;
    if (it.kind === "browse") { notice(it.name + " · just browsing"); return true; }
    const v = st.venue;
    S.venue = v;
    setMode("shop");
    emit("shop", it.kind === "directory" ? v : { ...it.tenant, id: v.id + ":" + it.tenant.id, name: it.only ? it.name : it.tenant.name, only: it.only || null, mall: v, walk: true, x: v.x, y: v.y });
    return true;
  }
  function insideStep(dt) {
    const st = S.inside;
    Interior.step(st, dt, p);
    const tr = Interior.trigger(st, p);
    if (!tr) return;
    if (tr.kind === "exit") { leaveMall(); return; }
    const to = Interior.arrive(st, tr.dir);
    st.f = tr.to; p.x = to.x; p.y = to.y; p.a = to.a;
    cam.x = p.x; cam.y = p.y;
    S.fade = .8;
    notice(st.lay.floors[st.f].name);
  }
  function insideHint() {
    if (!S.inside) return null;
    const it = Interior.nearest(S.inside, p);
    return it ? it.name : null;
  }
  function closeShop() {
    const v = S.venue;
    S.venue = null;
    setMode("play");
    if (v && v.service === "spray" && p.car) cutscene("sprayOut", 1.3, { venue: v, x: p.car.x, y: p.car.y });
  }
  function sprayIn(v) {
    const car = p.car, spot = garageSpot(v);
    car.vx = car.vy = 0;
    car.x = spot.x; car.y = spot.y; car.a = spot.a ?? -Math.PI / 2;
    cutscene("sprayIn", 1.5, { venue: v, x: spot.x, y: spot.y }, () => { S.venue = v; setMode("shop"); emit("shop", v); });
  }
  function cutscene(kind, dur, data = {}, onEnd = null) {
    S.cut = { kind, t: 0, dur, onEnd, ...data };
    emit("cut", S.cut);
  }
  const spend = n => { if (p.cash < n) { notice("Not enough cash"); emit("deny"); return false; } p.cash -= n; emit("spend", n); return true; };
  function buyClothes(id) {
    const c = D.clothesById[id];
    if (!c) return false;
    const have = p.wardrobe.includes(id);
    if (!have && !spend(c.price)) return false;
    if (!have) p.wardrobe.push(id);
    p.look[c.slot] = id;
    emit("purchase", "clothes");
    save();
    return true;
  }
  function buyWeapon(id) {
    const wp = D.weapons[id];
    if (!wp || wp.melee) return false;
    if (owned(id)) { if (!spend(wp.ammo.price)) return false; p.weapons[id] += wp.ammo.n; notice(wp.name + " ammo +" + wp.ammo.n); }
    else { if (!spend(wp.price)) return false; p.weapons[id] = wp.start; p.cur = id; notice(wp.name + " purchased"); emit("weapon", id); }
    emit("purchase", "guns");
    save();
    return true;
  }
  function buyArmor() { if (p.armor >= 100) { notice("Armor already full"); return false; } if (!spend(250)) return false; p.armor = 100; emit("purchase", "armor"); save(); return true; }
  function sprayQuote(o) {
    const v = p.car;
    if (!v) return 0;
    let cost = 0;
    if (o.quick) return D.sprayPrices.quick;
    if (o.color && o.color !== v.color) cost += D.sprayPrices.primary;
    if (o.color2 !== undefined && o.color2 !== (v.color2 || "")) cost += D.sprayPrices.secondary;
    if (o.livery !== undefined && o.livery !== (v.livery || "none")) cost += D.liveries.find(l => l.id === o.livery).price;
    if (o.neon !== undefined && o.neon !== (v.neon || "")) cost += D.neons.find(n => n.id === o.neon).price;
    if (v.hp < v.maxHp) cost += D.sprayPrices.repair;
    return cost;
  }
  function sprayApply(o) {
    const v = p.car;
    if (!v) return false;
    const cost = sprayQuote(o);
    if (!cost && !wanted.level) { notice("Nothing to change"); return false; }
    if (!spend(cost || 0)) return false;
    if (o.quick) { let c; do c = W.pick(D.paints, E.rand()).color; while (c === v.color); v.color = c; }
    if (o.color) v.color = o.color;
    if (o.color2 !== undefined) v.color2 = o.color2 || null;
    if (o.livery !== undefined) { v.livery = o.livery; if (o.livery === "number") v.num = v.num || 1 + Math.floor(E.rand() * 98); }
    if (o.neon !== undefined) v.neon = o.neon;
    v.hp = v.maxHp; v.burn = 0; v.warned = false;
    if (wanted.level) { setWanted(0); notice("Fresh paint · the cops lost you"); }
    syncGarage(v);
    emit("purchase", "spray");
    save();
    return true;
  }
  function buyCar(model, color) {
    const M = D.vehicles[model], v = S.venue;
    if (!M || !v || !M.price) return false;
    if (S.garage.length >= 12) { notice("Garage full (12 cars)"); return false; }
    if (!spend(M.price)) return false;
    const spot = garageSpot(v);
    E.clearAround(spot.x, spot.y, 40);
    const car = E.spawnVehicle(model, spot.x, spot.y, spot.a ?? -Math.PI / 2, { color: color || W.pick(D.paints, E.rand()).color, gid: S.gid });
    S.garage.push({ gid: S.gid++, ...carSpec(car) });
    car.persistent = true;
    if (p.car) { const old = p.car; old.driver = null; if (!old.gid) old.persistent = false; }
    if (S.lastCar && S.lastCar !== car && !S.lastCar.gid) S.lastCar.persistent = false;
    p.car = car; car.driver = "player"; S.lastCar = car;
    p.x = car.x; p.y = car.y;
    S.venue = null;
    setMode("play");
    cutscene("reveal", 2.6, { x: car.x, y: car.y, title: M.name, sub: M.cls + " · yours now" });
    emit("purchase", "car");
    save();
    return true;
  }
  function buyProperty(id) {
    const v = W.byId[id];
    if (!v || S.props.includes(id)) return false;
    if (!spend(v.price)) return false;
    S.props.push(id);
    S.spawn = id;
    big("PROPERTY ACQUIRED", v.name, "prop");
    emit("purchase", "property");
    save();
    return true;
  }
  function saveAt(id) { if (!S.props.includes(id)) return; S.spawn = id; p.hp = Math.max(p.hp, 100); save(); notice("Game saved · " + W.byId[id].name); emit("saved"); }
  function retrieveCar(gid) {
    const g = S.garage.find(q => q.gid === gid), v = S.venue;
    if (!g || !v) return false;
    const existing = E.vehicles.find(q => q.gid === gid);
    if (existing && existing.driver === "player") { notice("You're already in it"); return false; }
    if (existing) E.removeVehicle(existing);
    const spot = garageSpot(v);
    E.clearAround(spot.x, spot.y, 40);
    const car = E.spawnVehicle(g.model, spot.x, spot.y, spot.a != null ? spot.a + Math.PI : Math.PI / 2, { ...g, gid });
    car.persistent = true;
    if (p.car) { const old = p.car; old.driver = null; if (!old.gid) old.persistent = false; }
    if (S.lastCar && S.lastCar !== car && !S.lastCar.gid) S.lastCar.persistent = false;
    S.lastCar = car;
    p.car = car; car.driver = "player";
    p.x = car.x; p.y = car.y;
    S.venue = null;
    setMode("play");
    emit("enter", car);
    return true;
  }
  function storeCar() {
    const v = S.venue, car = p.car || S.lastCar;
    if (!car || car.dead || hyp(car.x - v.x, car.y - v.y) > 160) { notice("Park the car by the garage first"); return false; }
    if (car.loaner) return false;
    if (car.model === "police" || car.model === "fbi" || car.model === "medic" || car.model === "bus") { notice("Too hot to keep — find another ride"); return false; }
    if (!car.gid) {
      if (S.garage.length >= 12) { notice("Garage full (12 cars)"); return false; }
      car.gid = S.gid++;
      S.garage.push({ gid: car.gid, ...carSpec(car) });
      notice(car.M.name + " added to your garage");
    } else { syncGarage(car); notice(car.M.name + " stored"); }
    if (p.car === car) { const spot = garageSpot(v); p.car = null; car.driver = null; p.x = v.x; p.y = v.y; }
    E.removeVehicle(car);
    if (S.lastCar === car) S.lastCar = null;
    save();
    emit("purchase", "garage");
    return true;
  }
  function sellCar(gid) {
    const k = S.garage.findIndex(g => g.gid === gid);
    if (k < 0 || S.garage.length <= 1) { notice("Keep at least one car"); return false; }
    const g = S.garage[k], price = Math.floor((D.vehicles[g.model].price || 3000) * .5);
    const existing = E.vehicles.find(q => q.gid === gid);
    if (existing && existing.driver === "player") { notice("Get out of it first"); return false; }
    if (existing) E.removeVehicle(existing);
    S.garage.splice(k, 1);
    p.cash += price;
    notice(D.vehicles[g.model].name + " sold · +$" + price.toLocaleString());
    emit("purchase", "garage");
    save();
    return true;
  }
  function heal() { if (p.hp >= 100) { notice("You're healthy"); return false; } if (!spend(60)) return false; p.hp = 100; emit("purchase", "heal"); return true; }
  function eat(id) {
    const f = D.foodById[id];
    if (!f) return false;
    if (p.hp >= 100) { notice("You're full — health is already 100"); return false; }
    if (!spend(f.price)) return false;
    const before = p.hp;
    p.hp = Math.min(100, p.hp + f.heal);
    notice(f.name + " · +" + Math.round(p.hp - before) + " health");
    emit("purchase", "food");
    return true;
  }
  function canRob() { return !!S.venue && (S.venue.service === "mart" || S.venue.service === "food") && p.cur !== "fist" && !D.weapons[p.cur].thrown && p.weapons[p.cur] !== undefined; }
  function rob() {
    const v = S.venue;
    if (!canRob()) { notice("You need a gun to rob the register"); return false; }
    if ((S.robbed[v.id] || -999) > S.elapsed - 300) { notice("The register is empty — come back later"); return false; }
    S.robbed[v.id] = S.elapsed;
    if (typeof Gangs !== "undefined" && Gangs.ownerAt(v.x, v.y) === "giorno") { Gangs.addHeat("giorno", 18); notice("That store pays the Giorno Family for protection. They'll remember this."); }
    const n = 250 + Math.floor(E.rand() * 450);
    p.cash += n;
    S.venue = null;
    setMode("play");
    crime("rob", v.x, v.y);
    E.scare(v.x, v.y, 300, p);
    big("REGISTER ROBBED", "+$" + n, "rob");
    emit("cash", n);
    return true;
  }
  const FREIGHT = [
    { id: "cars", name: "Parts run · Vista Motors", reward: 300 },
    { id: "hospital", name: "Medical supplies · St. Clare", reward: 350 },
    { id: "pier", name: "Snack crates · Sundown Pier", reward: 600 },
    { id: "lodge", name: "Camping gear · Mirror Lake Lodge", reward: 1500 },
    { id: "sawmill", name: "Mill blades · Pinewood Sawmill", reward: 1600 },
    { id: "fuel", name: "Fuel filters · Redrock Fuel", reward: 1700 },
    { id: "diner", name: "Produce · Dustwater Diner", reward: 1800 }
  ];
  function startDelivery(id) {
    const job = FREIGHT.find(f => f.id === id);
    if (!job) return false;
    if (S.delivery) { notice("Finish or abandon your current delivery"); return false; }
    S.delivery = { dest: job.id, reward: job.reward, name: job.name };
    S.venue = null;
    setMode("play");
    notice("Cargo loaded · drive to " + W.byId[job.id].name);
    save();
    return true;
  }
  function cancelDelivery() { if (S.delivery) { S.delivery = null; notice("Delivery abandoned"); save(); } }
  function rangeReward(hits) {
    const prize = hits * 15;
    p.cash += prize;
    notice(hits + " hits · +$" + prize);
    S.venue = null;
    setMode("play");
    save();
  }

  // ---------------------------------------------------------------- the FBI: Operation High Roller
  // The Family washes its casino take through Bayfront Sands, not knowing the Bureau runs the place. The field office
  // in Marina City pays informants to build the case: tail a bagman, wire the Family's salon, then join the raid.
  const FBI_JOBS = {
    tail: { name: "Tail the bagman", sub: "The Family's courier brings the casino take over the Strait and changes it in Chinatown. Follow him to his drop. Don't get close.", pay: 2500, ev: 34 },
    wire: { name: "Wire the private salon", sub: "Plant a bug by the Family's salon at the Sands while its money men aren't looking.", pay: 3000, ev: 33 },
    raid: { name: "The raid", sub: "Storm the Giorno Grand Casino with the task force.", pay: 25000 }
  };
  const fbiPlaces = () => ({ casino: W.byId.casino, sands: W.byId.sands, meet: W.byId.temple }); // the courier's money changer is in Chinatown
  function fbiStart(kind) {
    const F = S.fbi, J = FBI_JOBS[kind];
    if (!J) return false;
    if (F.job) { notice("Finish the job you're on first"); return false; }
    if (kind === "wire" && F.wire) return false;
    if (kind === "raid" && (F.ev < 100 || F.raided)) return false;
    if (kind !== "tail" && F.raided) return false;
    F.job = { kind, phase: "go", t: 0, crew: [], cars: [] };
    S.venue = null;
    setMode("play");
    big(J.name.toUpperCase(), { tail: "Find his car in Chinatown", wire: "Get to Bayfront Sands", raid: "Meet the task force at the Giorno Grand Casino" }[kind], "fed");
    save();
    return true;
  }
  function fbiQuit() { if (S.fbi.job) { fbiEnd(false, "Job called off"); save(); } }
  function fbiTarget() {
    const j = S.fbi.job, P = fbiPlaces();
    if (j.kind === "tail") return j.car ? { x: j.car.x, y: j.car.y, moving: j.phase === "tail", name: "Bagman" } : P.meet;
    if (j.kind === "wire") return j.phase === "go" ? P.sands : { x: P.sands.wire.x, y: P.sands.wire.y, name: "Salon door" };
    return P.casino;
  }
  function fbiEnd(ok, msg) {
    const F = S.fbi, j = F.job;
    if (!j) return;
    F.job = null;
    if (j.car && !j.car.dead) F.loose.push(j.car);
    for (const v of j.cars) v.persistent = false;
    for (const q of j.crew) if (!q.dead) { q.leave = true; if (q.gang) q.grudge = false; }
    S.gps = null;
    if (!ok) { big("JOB FAILED", msg, "fail"); emit("deny"); return; }
    const J = FBI_JOBS[j.kind];
    p.cash += J.pay; emit("cash", J.pay);
    if (j.kind === "raid") {
      F.raided = true;
      const r = Gangs.fbiRaid();
      big("RAID COMPLETE", (r.arrested.length ? r.arrested.join(" & ") + " arrested · " : "") + "+$" + J.pay.toLocaleString(), "fed");
    } else {
      if (j.kind === "tail") F.tails++; else F.wire = true;
      const was = F.ev;
      F.ev = Math.min(100, F.ev + (j.kind === "tail" && F.tails > 2 ? 10 : J.ev));
      big(j.kind === "tail" ? "BAGMAN TAILED" : "WIRE PLANTED", "Evidence " + was + "% → " + F.ev + "% · +$" + J.pay.toLocaleString(), "fed");
      if (F.ev >= 100) notice("The case is ready. The field office wants to see you about a raid.");
    }
    save();
  }
  function raidGuards(x0, y0, n, w, h) {
    const j = S.fbi.job;
    for (let k = 0, made = 0; k < n * 3 && made < n; k++) {
      const x = x0 + (E.rand() - .5) * w, y = y0 - E.rand() * h;
      if (W.blocked(x, y, 6) || W.water(x, y)) continue;
      j.guards.push(E.spawnGangster("giorno", x, y, { armed: k % 3 ? "rifle" : "smg", hp: 90, grudge: k % 2 === 0, raid: true }));
      made++;
    }
  }
  function fbiStep(dt) {
    const F = S.fbi;
    for (let k = F.loose.length - 1; k >= 0; k--) { // the bagman's car after the job: gone once out of sight
      const v = F.loose[k], ai = v.ai, done = v.dead || hyp(v.x - p.x, v.y - p.y) > viewR() + 500 || (ai && ai.k >= ai.points.length - 1);
      if (!done) continue;
      F.loose.splice(k, 1);
      if (v.dead || hyp(v.x - p.x, v.y - p.y) > viewR() + 300) E.removeVehicle(v); else { v.driver = null; v.ai = null; v.persistent = false; v.ctl = { gas: 0, brake: 1, steer: 0, hand: 1 }; }
    }
    const j = F.job;
    if (!j || S.inside) return;
    j.t += dt;
    if (p.dead) { fbiEnd(false, j.kind === "raid" ? "The task force pulls back" : "You're in no shape to work"); return; }
    const b = body(), P = fbiPlaces();
    if (j.kind === "tail") {
      if (j.phase === "go") {
        if (!j.car) { // his car waits outside the money changer
          if (hyp(P.meet.x - b.x, P.meet.y - b.y) > 1300) return;
          const st = W.roadSpot(P.meet.x, P.meet.y), en = W.roadSpot(P.sands.x, P.sands.y), a = st && W.nearestAny(st.x, st.y), z = en && W.nearestAny(en.x, en.y);
          const path = a && z ? W.findPath(a, z, 200000) : null;
          if (!path) { fbiEnd(false, "The bagman stayed home today"); return; }
          E.clearAround(st.x, st.y, 60);
          j.car = E.spawnBagman([{ x: st.x, y: st.y }, ...path.map(q => ({ x: q.x, y: q.y })), { x: en.x, y: en.y }]);
          j.car.ai.done = true;
          notice("That's his car. Wait for him to pull out, and keep your distance.");
        }
        if (hyp(j.car.x - b.x, j.car.y - b.y) > 520 || j.car.dead) return;
        j.car.ai.done = false;
        j.phase = "tail"; j.near = 0; j.far = 0;
        notice("He's moving. Stay back, but don't lose him.");
        return;
      }
      const v = j.car;
      if (!v || v.dead || !E.vehicles.includes(v)) { fbiEnd(false, "The bagman's car is wrecked. The Family will know."); return; }
      if (v.driver === "player") { fbiEnd(false, "You took the car. So much for undercover."); return; }
      if ((v.hitByPlayer || 0) > 60) { Gangs.addHeat("giorno", 10); v.ai.skill = .95; fbiEnd(false, "He knows he's being followed"); return; }
      const d = hyp(v.x - b.x, v.y - b.y);
      j.near = d < 140 ? j.near + dt : Math.max(0, j.near - dt * .5);
      j.far = d > 1800 ? j.far + dt : 0;
      if (j.near > 2.5) { Gangs.addHeat("giorno", 8); v.ai.skill = .95; fbiEnd(false, "The bagman made you"); return; }
      if (j.far > 12) { fbiEnd(false, "You lost him"); return; }
      if (v.ai.k >= v.ai.points.length - 1 && hyp(v.x - P.sands.x, v.y - P.sands.y) < 700) { v.ai.done = true; fbiEnd(true); }
      return;
    }
    if (j.kind === "wire") {
      const w = P.sands.wire;
      if (j.phase === "go") {
        if (hyp(P.sands.x - b.x, P.sands.y - b.y) > 700 && hyp(w.x - b.x, w.y - b.y) > 700) return;
        // the Family's money men: at the door, and by the salon
        for (const [x, y] of [[P.sands.x - 30, P.sands.y - 10], [P.sands.x + 30, P.sands.y - 14], [w.x + 150, w.y + 30], [w.x - 140, w.y + 50]]) {
          if (W.blocked(x, y, 6) || W.water(x, y)) continue;
          const q = E.spawnGangster("giorno", x, y, { armed: "pistol", hp: 70 });
          q.sands = true; j.crew.push(q);
        }
        j.phase = "plant"; j.prog = 0;
        notice("The salon door is round the side. Plant the wire on foot, while nobody's looking.");
        return;
      }
      const hot = j.crew.some(q => q.dead || q.hp < 70 || (q.foe && (q.foe === p || q.foe === p.car)));
      if (hot || wanted.level >= 2) { Gangs.addHeat("giorno", 20); for (const q of j.crew) if (!q.dead) q.grudge = true; fbiEnd(false, "The Family's men are onto you"); return; }
      const d = hyp(w.x - p.x, w.y - p.y);
      if (p.car || d > 40) { j.prog = Math.max(0, j.prog - dt); return; }
      for (const q of j.crew) { // seen planting it?
        if (q.dead) continue;
        const dq = hyp(p.x - q.x, p.y - q.y), look = Math.abs(E.angDiff(q.a, Math.atan2(p.y - q.y, p.x - q.x)));
        if (dq < 240 && look < .9) { j.seen = (j.seen || 0) + dt; if (j.seen > .6) { Gangs.addHeat("giorno", 20); for (const o of j.crew) if (!o.dead) o.grudge = true; fbiEnd(false, "Spotted at the salon door"); return; } }
      }
      j.prog += dt;
      if (j.prog >= 4) fbiEnd(true);
      return;
    }
    // the raid
    const c = P.casino;
    if (j.phase === "go") {
      if (hyp(c.x - b.x, c.y - b.y) > 650) return;
      if (wanted.level) { if (!j.warned) { j.warned = true; notice("Lose the cops first — the Bureau can't be seen with you"); } return; }
      j.at = { x: c.x, y: c.y };
      for (let k = 0; k < 3; k++) {
        const sp = W.roadSpot(c.x + (k - 1) * 160, c.y + 120);
        if (sp && !E.bodyBlocked({ x: sp.x, y: sp.y, a: sp.a, M: D.vehicles.fbi }, sp.x, sp.y, sp.a)) j.cars.push(E.spawnFedCar(sp.x, sp.y, sp.a));
      }
      j.crew.push(...E.spawnAgents(c.x, c.y + 60, 6));
      j.guards = [];
      raidGuards(c.x, c.y - 40, 9, 260, 160);
      j.wave = 18; // the Family's reinforcements arrive
      j.phase = "fight";
      big("FBI! NOBODY MOVE!", "Take down the Family's gunmen", "fed");
      return;
    }
    if (j.wave > 0 && (j.wave -= dt) <= 0) { raidGuards(c.x + (E.rand() < .5 ? -1 : 1) * 380, c.y - 120, 4, 120, 120); notice("More of the Family's gunmen are coming out the back!"); }
    const left = j.guards.filter(q => !q.dead && E.peds.includes(q)).length;
    j.left = left;
    if (hyp(c.x - b.x, c.y - b.y) > 1400) { fbiEnd(false, "You walked out on the raid"); return; }
    if (!left) fbiEnd(true);
  }

  // ---------------------------------------------------------------- missions
  function missionStep(dt) {
    const b = body();
    if (S.delivery && p.car) {
      const dest = W.byId[S.delivery.dest];
      if (dest && hyp(dest.x - b.x, dest.y - b.y) < 70 && E.speedOf(p.car) < 60) {
        p.cash += S.delivery.reward;
        big("DELIVERED", "+$" + S.delivery.reward.toLocaleString(), "job");
        emit("cash", S.delivery.reward);
        S.delivery = null;
        save();
      }
    }
    const tx = S.taxi;
    if (tx) {
      if (!p.car || p.car.model !== "cab") { endTaxi("Off duty"); return; }
      if (tx.stage === "pickup") {
        if (!E.peds.includes(tx.fare) || tx.fare.dead) { newFare(); return; }
        if (hyp(tx.fare.x - b.x, tx.fare.y - b.y) < 52 && E.speedOf(p.car) < 40) {
          E.peds.splice(E.peds.indexOf(tx.fare), 1);
          const dest = farDest(b.x, b.y);
          if (!dest) { newFare(); return; }
          const dist = hyp(dest.x - b.x, dest.y - b.y);
          Object.assign(tx, { stage: "drop", dest, timer: dist / 210 + 14, dist });
          notice("Fare picked up — get them there!");
        }
      } else if (tx.stage === "drop") {
        tx.timer -= dt;
        if (hyp(tx.dest.x - b.x, tx.dest.y - b.y) < 70 && E.speedOf(p.car) < 45) {
          tx.streak++;
          let pay = Math.round(25 + tx.dist / 28 + Math.max(0, tx.timer) * 3);
          if (tx.streak % 5 === 0) pay += 500;
          p.cash += pay;
          big("FARE COMPLETE", "+$" + pay + " · streak " + tx.streak, "job");
          emit("cash", pay);
          tx.stage = "wait"; tx.timer = 1.5;
        } else if (tx.timer <= 0) { notice("The fare got fed up and left"); tx.streak = 0; newFare(); }
      } else if (tx.stage === "wait") { tx.timer -= dt; if (tx.timer <= 0) newFare(); }
    }
  }
  function farDest(x, y) {
    for (let k = 0; k < 40; k++) {
      const a = E.rand() * 6.28, d = 1100 + E.rand() * 2600;
      const n = W.nearestNode(x + Math.cos(a) * d, y + Math.sin(a) * d, 2);
      if (!n || !W.urban(W.region(n[0], n[1]))) continue;
      const h = W.nodeHW(n[0], n[1]) + 8;
      const pt = { x: n[0] * B + h, y: n[1] * B + h, name: W.streetName(n[0] * B, n[1] * B + h) || "Destination" };
      if (!W.blocked(pt.x, pt.y, 5)) return pt;
    }
    return null;
  }
  function newFare() {
    const b = body();
    for (let k = 0; k < 40; k++) {
      const a = E.rand() * 6.28, d = 300 + E.rand() * 500;
      const n = W.nearestNode(b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, 2);
      if (!n || !W.urban(W.region(n[0], n[1]))) continue;
      const h = W.nodeHW(n[0], n[1]) + 8, sx = E.rand() < .5 ? 1 : -1, sy = E.rand() < .5 ? 1 : -1;
      const x = n[0] * B + sx * h, y = n[1] * B + sy * h;
      if (W.blocked(x, y, 5)) continue;
      const fare = E.spawnPed(x, y, { state: "fare" });
      Object.assign(S.taxi, { stage: "pickup", fare, dest: null });
      return;
    }
    endTaxi("No fares around here");
  }
  function toggleTaxi() {
    if (S.taxi) { endTaxi("Off duty"); return; }
    if (!p.car || p.car.model !== "cab") { notice("Taxi jobs need a Meridian Cab"); return; }
    S.taxi = { stage: "wait", timer: .1, streak: 0 };
    big("TAXI DUTY", "Pick up fares, beat the meter", "job");
  }
  function endTaxi(msg) {
    if (!S.taxi) return;
    if (S.taxi.fare && S.taxi.stage === "pickup" && E.peds.includes(S.taxi.fare)) S.taxi.fare.state = "stand";
    S.taxi = null;
    notice(msg);
  }

  // ---------------------------------------------------------------- races
  const RIVAL_POOL = { comet: ["comet", "velo", "stallion"], velo: ["velo", "comet", "phantom"], stallion: ["stallion", "comet", "stallion"], mesa: ["mesa", "rancher", "scorpion"], rancher: ["rancher", "scorpion", "mesa"], phantom: ["phantom", "velo", "velo"] };
  const RIVALS = ["Rico 'Slick' Vance", "Dee Navarro", "Hollis Crane", "Mags Okafor", "Tommy Reyes", "Juno Park"];
  function startRace(rc) {
    if (race || S.cut) return;
    if (wanted.level) { notice("Lose the cops before racing"); S.suppressRace = rc.id; return; }
    if (S.taxi) endTaxi("Off duty");
    const route = W.raceRoute(rc);
    if (!route) { notice("Route closed"); return; }
    for (let k = E.vehicles.length - 1; k >= 0; k--) { const v = E.vehicles[k]; if (v.ai && (v.ai.kind === "traffic" || v.ai.kind === "cop")) E.vehicles.splice(k, 1); }
    E.clearAround(route.start.x, route.start.y, 500, v => v === S.lastCar);
    const st = route.start, ca = Math.cos(st.a), sa = Math.sin(st.a);
    const slot = (along, across) => ({ x: st.x + ca * along - sa * across, y: st.y + sa * along + ca * across });
    let car = p.car, loaner = null;
    if (!car || car.M.mass > 2 || car.dead) {
      if (car) { car.driver = null; p.car = null; }
      loaner = E.spawnVehicle(rc.model, st.x, st.y, st.a, { color: "#c7975b", livery: "number", num: 1 });
      loaner.loaner = true;
      loaner.persistent = true;
      car = loaner;
      car.driver = "player"; p.car = car;
    }
    const s0 = slot(0, -14);
    Object.assign(car, { x: s0.x, y: s0.y, a: st.a, vx: 0, vy: 0, z: 0, vz: 0 });
    p.x = car.x; p.y = car.y;
    const loopPts = route.points.slice();
    let pts = [];
    for (let l = 0; l < rc.laps; l++) pts = pts.concat(l ? loopPts.slice(1) : loopPts);
    const pool = RIVAL_POOL[rc.model] || ["comet", "velo", "stallion"];
    const racers = [];
    const slots = [slot(0, 14), slot(-60, -14), slot(-60, 14)];
    for (let k = 0; k < 3; k++) {
      const v = E.spawnVehicle(pool[k], slots[k].x, slots[k].y, st.a, { color: ["#3f6b80", "#e5d9ba", "#ab6471"][k], livery: ["stripes", "twotone", "number"][k], color2: ["#f1ede4", "#1b1c1f", "#f1ede4"][k], num: 2 + k, persistent: true });
      v.driver = "racer";
      v.ai = { kind: "racer", points: pts, k: 1, skill: .82 + k * .035 + E.rand() * .05, offset: [12, -12, 0][k], band: 1 };
      racers.push({ v, cp: 0, done: false, time: 0, name: RIVALS[(k + rc.id.length) % RIVALS.length] });
    }
    race = { rc, route, phase: "intro", t: 0, cp: 0, time: 0, racers, loaner, place: 1, out: 0 };
    S.way = null;
    const flight = [{ x: st.x, y: st.y }];
    const cps = route.checkpoints.filter(c => !c.lap);
    const stepN = Math.max(1, Math.floor(cps.length / 7));
    for (let k = stepN - 1; k < cps.length; k += stepN) flight.push(cps[k]);
    flight.push({ x: st.x, y: st.y });
    race.flight = flight;
    race.introDur = Math.min(6, 2.6 + flight.length * .4);
    cutscene("race", race.introDur, { title: rc.name, sub: rc.kind + " · " + route.checkpoints.length + " checkpoints · $" + rc.prize.toLocaleString() });
    emit("race", race);
  }
  function racePos() {
    const b = body(), cps = race.route.checkpoints;
    const prog = (cp, x, y) => cp * 1e6 - (cps[cp] ? hyp(cps[cp].x - x, cps[cp].y - y) : 0);
    const me = prog(race.cp, b.x, b.y);
    let place = 1;
    for (const r of race.racers) if (r.done || prog(r.cp, r.v.x, r.v.y) > me) place++;
    return place;
  }
  function raceStep(dt) {
    if (!race) return;
    race.t += dt;
    const cps = race.route.checkpoints;
    if (race.phase === "intro") {
      if (race.t >= race.introDur) { race.phase = "count"; race.t = 0; S.cut = null; emit("count", 3); }
      return;
    }
    if (race.phase === "count") {
      const n = 3 - Math.floor(race.t);
      if (n !== race.lastCount && n > 0) { race.lastCount = n; emit("count", n); }
      if (race.t >= 3) { race.phase = "run"; race.t = 0; emit("go"); big("GO!", "", "go"); }
      return;
    }
    if (race.phase !== "run") return;
    race.time += dt;
    const b = body();
    if (race.cp < cps.length && hyp(cps[race.cp].x - b.x, cps[race.cp].y - b.y) < 80) {
      race.cp++;
      emit("ping");
      if (race.cp >= cps.length) { finishRace(); return; }
      if (race.rc.laps > 1 && cps[race.cp].lap !== cps[race.cp - 1].lap) big("LAP " + (cps[race.cp].lap + 1) + " / " + race.rc.laps, "", "lap");
    }
    for (const r of race.racers) {
      if (r.done || r.v.dead) continue;
      if (r.cp < cps.length && hyp(cps[r.cp].x - r.v.x, cps[r.cp].y - r.v.y) < 95) { r.cp++; if (r.cp >= cps.length) { r.done = true; r.time = race.time; r.v.ai.done = true; } }
      r.v.ai.band = r.cp > race.cp + 1 ? .9 : r.cp < race.cp - 1 ? 1.07 : 1;
    }
    race.place = racePos();
    if (!p.car || p.car.dead) {
      race.out += dt;
      if (race.out > 8 || (p.car && p.car.dead)) { endRace(false); return; }
    } else race.out = 0;
  }
  function finishRace() {
    const place = racePos(), rc = race.rc;
    const prize = Math.round(rc.prize * [1, .5, .25, 0][place - 1]);
    p.cash += prize;
    const best = S.records[rc.id];
    if (place === 1) S.stats.races++;
    if (!best || race.time < best) S.records[rc.id] = race.time;
    race.phase = "done";
    const result = { won: place === 1, place, time: race.time, prize, rc, best: S.records[rc.id], newBest: !best || race.time <= S.records[rc.id] };
    emit("result", result);
    endRace(true);
    setMode("result");
    save();
  }
  function endRace(finished, silent) {
    if (!race) return;
    for (const r of race.racers) E.removeVehicle(r.v);
    if (race.loaner) {
      const v = race.loaner;
      if (p.car === v) exitCarQuiet();
      E.removeVehicle(v);
      if (S.lastCar === v) S.lastCar = null;
      for (const q of E.vehicles) if (q.gid && !S.lastCar) S.lastCar = q;
    }
    if (!finished && !silent) { big("RACE FAILED", "", "fail"); }
    S.suppressRace = race.rc.id;
    if (S.cut && S.cut.kind === "race") S.cut = null;
    race = null;
  }
  function exitCarQuiet() {
    const v = p.car;
    if (!v) return;
    p.car = null; v.driver = null;
    for (const side of [-1, 1]) { const a = v.a + side * Math.PI / 2, x = v.x + Math.cos(a) * 24, y = v.y + Math.sin(a) * 24; if (!W.blocked(x, y, 5)) { p.x = x; p.y = y; return; } }
    p.x = v.x; p.y = v.y;
  }
  function cancelRace() { if (race) { endRace(false); setMode("play"); } }

  // ---------------------------------------------------------------- stunts
  function stuntStep(dt) {
    const v = p.car;
    if (!v) { S.air = null; return; }
    if (S.air) {
      S.air.t += dt / Math.max(.2, S.timeScale);
      if (!v.z && !v.vz) {
        const st = S.air.st, dist = hyp(v.x - S.air.x, v.y - S.air.y);
        S.timeScale = 1;
        if (S.air.t > .5 && !v.dead) {
          const fresh = !S.jumps.includes(st.id);
          const bonus = Math.round((fresh ? 500 : 50) + dist * (fresh ? .8 : .2));
          p.cash += bonus;
          if (fresh) { S.jumps.push(st.id); S.stats.jumps++; }
          big(fresh ? "UNIQUE STUNT BONUS" : "STUNT BONUS", st.name + " · " + Math.round(dist / 8) + " m · +$" + bonus, "stunt");
          emit("cash", bonus);
          save();
        }
        S.air = null;
      }
      return;
    }
    if (v.z) return;
    const sp = E.fwdSpeed(v);
    if (sp < 130) return;
    for (const st of W.STUNTS) {
      const dx = v.x - st.x, dy = v.y - st.y;
      if (Math.abs(dx) > 60 || Math.abs(dy) > 60) continue;
      const along = dx * Math.cos(st.a) + dy * Math.sin(st.a), across = -dx * Math.sin(st.a) + dy * Math.cos(st.a);
      if (Math.abs(along) < 36 && Math.abs(across) < 24 && Math.cos(v.a - st.a) > .75) {
        v.vz = 120 + sp * .42; v.z = 1;
        S.air = { st, t: 0, x: v.x, y: v.y };
        S.timeScale = .45;
        emit("jump", st);
        break;
      }
    }
  }

  // ---------------------------------------------------------------- cheats
  function typeLetter(ch) {
    S.cheat = (S.cheat + ch.toUpperCase()).slice(-12);
    for (const c of D.cheats) if (S.cheat.endsWith(c.code)) { S.cheat = ""; applyCheat(c.code); return; }
  }
  function applyCheat(code) {
    const b = body();
    switch (code) {
      case "GIMMECASH": p.cash += 50000; break;
      case "FULLKIT": for (const w of D.weaponOrder) if (w !== "fist") p.weapons[w] = (p.weapons[w] || 0) + D.weapons[w].start * 3; p.armor = 100; emit("weapon", p.cur); break;
      case "PATCHUP": p.hp = 100; p.armor = 100; if (p.car) { p.car.hp = p.car.maxHp; p.car.burn = 0; } break;
      case "COOLDOWN": setWanted(0); break;
      case "BADDAY": crime("shots", b.x, b.y); setWanted(Math.min(5, wanted.level + 2)); break;
      case "SUPERCAR": {
        const a = (p.car ? p.car.a : p.a), x = b.x + Math.cos(a) * 50, y = b.y + Math.sin(a) * 50;
        if (!W.blocked(x, y, 10)) E.spawnVehicle("phantom", x, y, a, { color: "#e55ca0", livery: "stripes", color2: "#1b1c1f", neon: "#ff4fd8" });
        break;
      }
      case "TIMEWARP": S.clock += 360; break;
      case "BLASTOFF": for (const v of E.vehicles) if (v !== p.car && hyp(v.x - b.x, v.y - b.y) < 400) { v.vz = 300 + E.rand() * 200; v.z = 1; } break;
    }
    big("CHEAT ACTIVATED", code, "cheat");
  }

  // ---------------------------------------------------------------- map
  function waypoint(pt) { S.way = pt ? { x: pt.x, y: pt.y, name: pt.name || "Waypoint" } : null; S.gps = null; if (pt) notice("Waypoint set · " + S.way.name); setMode("play"); }
  function travel(v) {
    if (race || p.dead || !v) return;
    if (S.inside) leaveMall(true);
    if (wanted.level) { notice("Can't fast travel with the cops on you"); return; }
    if (S.delivery) { notice("Deliver the cargo first, or abandon it from the pause menu"); return; }
    const tx = v.x, ty = v.y;
    let car = p.car;
    if (car) {
      const spot = W.roadSpot(tx, ty);
      if (spot && !W.blocked(spot.x, spot.y, 10)) { car.x = spot.x; car.y = spot.y; car.vx = car.vy = 0; car.a = spot.a; p.x = spot.x; p.y = spot.y; }
      else { exitCarQuiet(); p.x = tx; p.y = ty; }
    } else { p.x = tx; p.y = ty + 6; }
    E.clearAround(p.x, p.y, 3000, q => q === S.lastCar || !!q.gid);
    cam.x = p.x; cam.y = p.y;
    S.way = null;
    S.taxi = null;
    setMode("play");
    notice(v.name);
    save();
  }
  function gps() {
    if (S.inside) return null;
    const b = body();
    let tgt = null;
    if (race && race.phase === "run") tgt = race.route.checkpoints[race.cp];
    else if (S.taxi && S.taxi.stage === "pickup" && S.taxi.fare) tgt = S.taxi.fare;
    else if (S.taxi && S.taxi.stage === "drop") tgt = S.taxi.dest;
    else if (S.delivery) tgt = W.byId[S.delivery.dest];
    else if (S.fbi.job) tgt = fbiTarget();
    else tgt = S.way;
    if (!tgt) { S.gps = null; return null; }
    const tkey = tgt.moving ? "m" + Math.round(tgt.x / 500) + "," + Math.round(tgt.y / 500) : Math.round(tgt.x / 40) + "," + Math.round(tgt.y / 40); // a moving target re-plans every 500 units
    let off = true;
    if (S.gps && S.gpsTarget === tkey) { // still near the planned route?
      let best = Infinity, k0 = 1;
      for (let k = 1; k < Math.min(S.gps.length, 40); k++) { const d = hyp(S.gps[k].x - b.x, S.gps[k].y - b.y); if (d < best) { best = d; k0 = k; } }
      off = best > 420;
      if (k0 > 1 && best < 200) S.gps.splice(1, k0 - 1);
    }
    if (!S.gps || S.gpsTarget !== tkey || (off && S.elapsed - S.gpsT > 2.5)) {
      S.gpsT = S.elapsed; S.gpsTarget = tkey;
      const z = W.nearestAny(tgt.x, tgt.y);
      let path = null;
      const on = W.nearestPoly(b.x, b.y, 90), grid = W.nearestNode(b.x, b.y, 1);
      if (on && !(grid && hyp(grid[0] * B - b.x, grid[1] * B - b.y) < on.d + 60)) {
        // on an expressway or country road: try both directions along it
        let best = null;
        for (const fwd of [true, false]) {
          const p0 = on.p, pts = fwd ? p0.pts.slice(on.k) : p0.pts.slice(0, on.k).reverse();
          const endKey = fwd ? p0.b : p0.a, end = W.pnodes.get(endKey);
          const rest = W.findPath(end.grid || endKey, z, 80000);
          if (!rest) continue;
          let len = 0;
          const all = [...pts, ...rest];
          for (let k = 1; k < all.length; k++) len += hyp(all[k].x - all[k - 1].x, all[k].y - all[k - 1].y);
          if (!best || len < best.len) best = { len, all };
        }
        path = best && best.all;
      } else {
        const a = W.nearestAny(b.x, b.y);
        path = a && z ? W.findPath(a, z, 80000) : null;
      }
      S.gps = path ? [{ x: b.x, y: b.y }, ...path.map(q => ({ x: q.x, y: q.y })), { x: tgt.x, y: tgt.y }] : [{ x: b.x, y: b.y }, { x: tgt.x, y: tgt.y }];
    }
    S.gps[0] = { x: b.x, y: b.y };
    return { target: tgt, path: S.gps };
  }

  // ---------------------------------------------------------------- triggers & camera
  function triggers() {
    const b = body();
    if (S.suppressRace) { const rc = W.races.find(r => r.id === S.suppressRace); if (!rc || hyp(rc.x - b.x, rc.y - b.y) > 90) S.suppressRace = null; }
    if (!race && !S.cut) {
      const rc = nearRace();
      if (rc && rc.id !== S.suppressRace && (!p.car || E.speedOf(p.car) < 70)) startRace(rc);
    }
    if (p.car && !S.cut && !race) {
      const v = nearVenue();
      if (v && v.service === "spray" && E.speedOf(p.car) < 60 && v.id !== S.sprayCool) { S.sprayCool = v.id; openVenue(v); }
      if (!v || v.service !== "spray") S.sprayCool = null;
    }
    if (S.way && hyp(S.way.x - b.x, S.way.y - b.y) < 60) { S.way = null; notice("Waypoint reached"); }
  }
  function cameraStep(dt) {
    const b = body();
    let tx = b.x, ty = b.y, tz;
    if (p.car) {
      const sp = E.speedOf(p.car);
      tx += p.car.vx * .32; ty += p.car.vy * .32;
      tz = clamp(1.32 - sp / 1250, .74, 1.32);
      if (S.air) tz = .8;
    } else tz = S.inside ? 1.85 : 1.5;
    if (S.zoomPref) tz *= S.zoomPref;
    const cut = S.cut;
    if (cut) {
      const k = clamp(cut.t / cut.dur, 0, 1);
      if (cut.kind === "race" && race && race.flight) {
        const f = race.flight, pos = (k * k * (3 - 2 * k)) * (f.length - 1), i0 = Math.min(f.length - 2, Math.floor(pos)), t = pos - i0;
        tx = f[i0].x + (f[i0 + 1].x - f[i0].x) * t; ty = f[i0].y + (f[i0 + 1].y - f[i0].y) * t;
        tz = .62 + Math.sin(k * Math.PI) * -.08;
        cam.x = tx; cam.y = ty; cam.zoom += (tz - cam.zoom) * Math.min(1, dt * 4);
        return;
      }
      if (cut.kind === "reveal") { tx = cut.x; ty = cut.y; tz = 2.4 - k * .7; }
      if (cut.kind === "sprayIn" || cut.kind === "sprayOut") { tx = cut.x; ty = cut.y - 20; tz = 2; }
    }
    const f = 1 - Math.exp(-dt * 6);
    cam.x += (tx - cam.x) * f; cam.y += (ty - cam.y) * f;
    cam.zoom += (tz - cam.zoom) * (1 - Math.exp(-dt * 2.2));
    cam.shake = Math.max(0, cam.shake - dt * 20);
  }

  // ---------------------------------------------------------------- tick
  function tick(rawDt) {
    if (S.mode !== "play") return;
    const dt = rawDt * S.timeScale;
    S.elapsed += dt;
    S.clock = (S.clock + dt) % 1440;
    if (S.cut) {
      S.cut.t += rawDt;
      if (S.cut.t >= S.cut.dur && S.cut.kind !== "race") { const c = S.cut; S.cut = null; if (c.onEnd) c.onEnd(); }
    }
    S.fade = Math.max(0, S.fade - rawDt * 2.2);
    if (S.inside) { // the street waits while you shop
      if (!S.cut) playerStep(dt);
      insideStep(dt);
      cameraStep(rawDt);
      return;
    }
    S.logT = (S.logT || 0) + rawDt;
    if (S.logT > 30 && typeof Log !== "undefined") { S.logT = 0; Log.event("STATE", snap()); }
    if (p.dead) {
      S.deathT += rawDt;
      if (S.deathT > 3.4) respawn();
    } else if (!S.cut) playerStep(dt);
    else if (p.car) { p.car.ctl = { gas: 0, brake: 1, steer: 0, hand: 1 }; p.x = p.car.x; p.y = p.car.y; }
    E.update(dt, api);
    if (typeof Gangs !== "undefined") { Gangs.step(dt, api); mobStep(dt); }
    if (!p.dead) { wantedStep(dt); pickupsStep(dt); missionStep(dt); stuntStep(dt); triggers(); }
    fbiStep(dt);
    raceStep(dt);
    cameraStep(rawDt);
    S.saveT += rawDt;
    if (S.saveT > 8) { S.saveT = 0; if (!p.dead && !race) save(); }
  }
  function skid(v) { if (E.rand() < .5) E.decals.push({ kind: "skid", x: v.x - Math.cos(v.a) * v.M.len * .35, y: v.y - Math.sin(v.a) * v.M.len * .35, a: v.a, w: v.M.wid * .7, t: 0 }); }

  const api = {
    p, wanted, input, aim, stick, events, cam, S,
    get mode() { return S.mode; }, get elapsed() { return S.elapsed; }, get clock() { return S.clock; },
    get race() { return race; }, get viewR() { return viewR(); },
    emit, crime, hurtPlayer, crashHurt, dropCash, skid, notice,
    tick, setMode, setView, save, load, enterExit, action, cycleWeapon, selectWeapon, throwGrenade, tryFire, toggleTaxi, typeLetter, applyCheat,
    buyClothes, buyWeapon, buyArmor, sprayQuote, sprayApply, buyCar, buyProperty, saveAt, retrieveCar, storeCar, sellCar, heal, eat, rob, canRob, startDelivery, cancelDelivery, rangeReward, closeShop, FREIGHT,
    waypoint, travel, gps, cancelRace, setWanted, nearVenue, nearRace, nearestVehicle, garageSpot, startRace,
    owned, enterMall, leaveMall, insideHint, worldPos, snap,
    pay: (n, why) => { p.cash += n; emit("cash", n); if (why) notice(why + " · +$" + n.toLocaleString()); },
    respawnNow: () => { if (p.dead) respawn(); },
    FBI_JOBS, fbiStart, fbiQuit,
    casino: { slots, roulette, bjDeal, bjHit, bjStand, bjDouble, handVal, MAX_BET, get bj() { return S.bj; } }
  };
  E.bind(api);
  if (!load()) newGame();
  return api;
})();
