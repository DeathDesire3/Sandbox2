const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function start(storage = new Map()) {
  const context = vm.createContext({
    EventTarget, CustomEvent, console,
    localStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) }
  });
  for (const name of ["mapdata", "world", "data", "gangs", "interior", "entities", "sim"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../game", name + ".js"), "utf8"), context, { filename: name + ".js" });
  }
  const game = vm.runInContext("Game", context), world = vm.runInContext("World", context), ent = vm.runInContext("Ent", context), data = vm.runInContext("Data", context), gangs = vm.runInContext("Gangs", context);
  function step(frames, ...keys) {
    game.input.clear();
    keys.forEach(k => game.input.add(k));
    for (let i = 0; i < frames; i++) game.tick(1 / 60);
    game.input.clear();
  }
  const enterStarter = () => { const c = game.S.lastCar; game.p.x = c.x + 22; game.p.y = c.y; game.enterExit(); };
  const visit = id => { const v = world.byId[id]; if (game.p.car) game.enterExit(); game.p.x = v.x; game.p.y = v.y; game.action(); return v; };
  return { game, world, ent, data, gangs, step, storage, enterStarter, visit };
}

test("the map grows east from the map file: the Redrock Range, the Strait, and open land for Marina City", () => {
  const { world } = start();
  const B = world.B, count = {};
  for (let i = 256; i < world.cols; i++) for (let j = 0; j < world.rows; j++) { const r = world.region(i, j); count[r] = (count[r] || 0) + 1; }
  assert.ok(count.mountain > 3000 && count.plain > 5000 && count.city > 8000, "mountains, the east plain and Marina City");
  // the Strait splits the county from top to bottom and joins the sea
  for (let y = 2; y < 200; y += 6) assert.ok(world.water(305 * B, y * B), "strait at " + y);
  assert.equal(world.district(305 * B, 80 * B), "The Strait");
  assert.ok(!world.water(320 * B, 150 * B) && !world.water(280 * B, 120 * B), "land on both sides");
  assert.ok(world.coastY(380 * B) > world.coastY(200 * B) + 15 * B, "the east shore reaches further south");
  // the range is high along its spine and falls away to the desert; crags block the peaks
  assert.ok(world.elev(286 * B, 80 * B) > world.elev(268 * B, 80 * B));
  assert.equal(world.elev(240 * B, 80 * B), 0);
  assert.equal(world.surface(286.5 * B, 80.5 * B), "rock");
  let crags = 0;
  for (let j = 20; j < 160; j += 3) for (let i = 270; i < 298; i += 2) crags += world.lot(i, j).buildings.filter(b => b.style === "crag").length;
  assert.ok(crags > 60, "crags: " + crags);
  assert.equal(world.district(286 * B, 80 * B), "Redrock Range");
  assert.equal(world.area(380 * B, 60 * B), "EAST OF THE STRAIT");
  assert.equal(world.district(300 * B, 40 * B), "The Strait");
  // the country roads come from the map file
  for (const r of world.MAP.roads) assert.ok(world.polys.some(p => p.name === r.name), r.name);
  assert.ok(world.LABELS.some(l => l[0] === "MARINA CITY"));
});

test("the link: expressway, Redrock Tunnel and Strait Bridge reach the east; Coast Road and causeway loop back", () => {
  const { world } = start();
  const B = world.B, byName = n => world.polys.filter(p => p.name === n);
  // a route from Palm City to the east bank now exists, over the bridge
  const route = world.findPath(world.JN("rampE120"), "bridgeE");
  assert.ok(route && route.length > 20, "Palm City to Marina by road");
  const tunnel = byName("Redrock Tunnel")[0], bridge = byName("Strait Bridge")[0];
  assert.equal(tunnel.kind, "tunnel"); assert.equal(bridge.kind, "bridge");
  // inside the tunnel: the road is open, the walls are solid, and it's named
  const mid = tunnel.pts[tunnel.pts.length >> 1], a = tunnel.pts[(tunnel.pts.length >> 1) + 1], l = Math.hypot(a.x - mid.x, a.y - mid.y), nx = -(a.y - mid.y) / l, ny = (a.x - mid.x) / l;
  assert.equal(world.blocked(mid.x, mid.y, 8), false);
  assert.equal(world.blocked(mid.x + nx * (world.HW[3] + 20), mid.y + ny * (world.HW[3] + 20), 8), true, "tunnel wall");
  assert.equal(world.district(mid.x, mid.y), "Redrock Tunnel");
  assert.ok(world.tunnelAt(mid.x, mid.y).depth > 20 * B / 2, "deep under the range");
  // the bridge and the causeway carry traffic over the water
  const bm = bridge.pts[bridge.pts.length >> 1];
  assert.ok(world.water(bm.x, bm.y) && !world.blocked(bm.x, bm.y, 8));
  assert.equal(world.district(bm.x, bm.y), "Strait Bridge");
  const cw = byName("Strait Causeway")[0], cm = cw.pts[cw.pts.length >> 1];
  assert.ok(world.water(cm.x, cm.y) && !world.blocked(cm.x, cm.y, 8));
  // a loop: every junction on the link has at least two roads, so traffic never dead-ends
  for (const k of ["redrockJ", "tunnelW", "tunnelE", "bridgeE", "causewayE", "causewayW"]) assert.ok(world.pnodes.get(k).adj.length >= 2, k);
  // the races from before the link still use only the original roads
  for (const rc of world.races.filter(r => !r.newRoads)) for (const q of world.raceRoute(rc).points) assert.ok(!world.tunnelAt(q.x, q.y) || world.tunnelAt(q.x, q.y).d > 200, rc.id);
  assert.ok(world.SIGNS.length >= 4);
});

test("Marina City: districts, its own street grids, lights, a roundabout, turned buildings, traffic and people", () => {
  const { game, world, ent } = start();
  const B = world.B, L = (x, y) => [(318 + x) * B, (96 + y) * B];
  // districts by name, and the city is "city"
  for (const [x, y, name] of [[54, 70, "Chinatown"], [74, 66, "Raffles Place"], [18, 68, "Tiong Bahru"], [30, 28, "Orchard"], [72, 46, "Civic District"], [20, 91, "Keppel Harbour"]]) {
    const [px, py] = L(x, y);
    assert.equal(world.region(Math.floor(px / B), Math.floor(py / B)), "city", name);
    assert.equal(world.cityDistrict(Math.floor(px / B), Math.floor(py / B)).name, name);
  }
  assert.equal(world.area(...L(54, 70)), "MARINA CITY");
  // water: Marina Bay, the river, Kallang Basin, the eastern sea
  for (const [x, y, nm] of [[100, 58, "Marina Bay"], [30, 51.2, "The River"], [104, 18, "Kallang Basin"]]) { assert.ok(world.water(...L(x, y)), nm); assert.equal(world.district(...L(x, y)), nm); }
  assert.ok(world.water(442 * B, 100 * B), "eastern sea");
  // the street network: many roads, every junction reachable from the Strait Bridge, lights, the fountain roundabout
  const roads = world.polys.filter(p => p.marina), keys = new Set(roads.flatMap(p => [p.a, p.b]));
  assert.ok(roads.length > 1200 && keys.size > 800, roads.length + " roads");
  for (const k of [...keys].filter((k, n) => n % 25 === 0)) assert.ok(world.findPath("bridgeE", k, 400000), k + " reachable");
  assert.ok([...world.signals.keys()].filter(k => k.startsWith("mc")).length > 20, "traffic lights");
  assert.ok(world.miniRb.some(m => m.key.startsWith("mc") && m.plaza), "fountain roundabout");
  for (const n of ["Orchard Road", "Shenton Way", "Nicoll Highway", "Merdeka Bridge", "Central Expressway", "Marina Coastal Tunnel", "Pagoda Street"]) assert.ok(roads.some(p => p.name === n), n);
  // buildings are turned to their streets, and none stand on a road
  let turned = 0, n = 0;
  for (let j = 100; j < 188; j += 4) for (let i = 322; i < 428; i += 4) for (const b of world.lot(i, j).buildings) {
    if (b.rot == null || !b.solid) continue; turned++;
    if (n++ % 7) continue;
    for (const [x, y] of world.obbCorners(b)) assert.ok(!world.polyAt(x, y, 0, true), "building clear of the road");
    assert.ok(world.blocked(b.cx, b.cy, 2), "turned buildings are solid");
  }
  assert.ok(turned > 300, turned + " turned buildings");
  // landmarks: on the map, clear of the roads, a walkable footbridge, and a hawker centre that serves food
  const marks = world.MAP.marina.landmarks;
  assert.ok(marks.length >= 18);
  for (const l of marks) assert.ok(world.byId[l.id], l.id + " is on the map");
  for (const l of marks.filter(l => l.kind !== "walkway")) {
    const v = world.byId[l.id], lot = world.lot(Math.floor(v.x / B), Math.floor(v.y / B));
    for (const b of lot.buildings.filter(b => b.lm === l.id && b.solid)) for (const [x, y] of world.obbCorners(b)) assert.ok(!world.polyAt(x, y, 0, true), l.id + " clear of the road");
  }
  const sc = L(...marks.find(l => l.id === "sands").at), sl = world.lot(Math.floor(sc[0] / B), Math.floor(sc[1] / B));
  assert.ok(sl.buildings.some(b => b.lm === "sands"), "Bayfront Sands is built");
  const hx = marks.find(l => l.id === "helix"), mid = L((hx.from[0] + hx.to[0]) / 2, (hx.from[1] + hx.to[1]) / 2);
  assert.ok(!world.water(...mid) && !world.blocked(...mid, 5), "walk across the Helix Bridge");
  const hk = world.byId.chinahawker;
  game.p.x = hk.x; game.p.y = hk.y; game.action();
  assert.equal(game.mode, "shop", "the hawker centre serves food");
  game.closeShop();
  // traffic and pedestrians in town
  const sp = world.roadSpot(...L(54, 68));
  game.p.x = sp.x; game.p.y = sp.y;
  for (let k = 0; k < 60 * 15; k++) { game.p.hp = 100; game.tick(1 / 60); }
  const near = o => Math.hypot(o.x - game.p.x, o.y - game.p.y) < 1500;
  assert.ok(ent.vehicles.filter(v => v.ai && near(v)).length > 5, "traffic");
  assert.ok(ent.peds.filter(near).length > 10, "people on the pavements");
});

test("the county is big: 448×210 blocks with an organic ~12,000-block city, forest, desert, beach and water", () => {
  const { world } = start();
  assert.equal(world.width, 448 * 320);
  assert.equal(world.height, 210 * 320);
  const count = {};
  for (let i = 0; i < world.cols; i++) for (let j = 0; j < world.rows; j++) { const r = world.region(i, j); count[r] = (count[r] || 0) + 1; }
  assert.ok(count.city > 11000, "city is big");
  // the outline is irregular: rows of the city have different widths and starts
  const rowsW = new Set(), rowsStart = new Set();
  for (let j = 40; j < 168; j += 4) { let a = -1, n = 0; for (let i = 0; i < world.cols; i++) if (world.region(i, j) === "city") { n++; if (a < 0) a = i; } rowsW.add(n); rowsStart.add(a); }
  assert.ok(rowsW.size > 15 && rowsStart.size > 12, "outline is not a rectangle");
  for (const r of ["forest", "desert", "beach", "ocean", "town", "airport"]) assert.ok(count[r] > 0, r);
  assert.ok(world.water(world.riverX(100 * 320), 100 * 320), "river runs through the city");
  for (const v of world.places) if (["clothes", "guns", "spray", "dealer", "hospital", "police"].includes(v.service) && !v.noLot) assert.ok(["city", "town"].includes(world.region(v.i, v.j)), v.id + " is in town");
  assert.equal(world.packages.length, 50);
});

test("every venue marker is reachable and next to the road network", () => {
  const { world } = start();
  for (const v of world.places) {
    assert.equal(world.blocked(v.x, v.y, 6), false, v.id + " marker blocked");
    assert.ok(world.nearestNode(v.x, v.y, 2) || world.roadAt(v.x, v.y, 80) || world.surface(v.x, v.y) === "road", v.id + " has no road nearby");
  }
});

test("every race route follows connected roads", () => {
  const { world } = start();
  for (const rc of world.races) {
    const r = world.raceRoute(rc);
    assert.ok(r, rc.id + " has no route");
    for (let k = 1; k < r.points.length; k++) {
      const a = r.points[k - 1], b = r.points[k];
      for (let n = 0; n <= 20; n++) {
        const x = a.x + (b.x - a.x) * n / 20, y = a.y + (b.y - a.y) * n / 20;
        assert.ok(world.roadAt(x, y) || world.surface(x, y) === "road", rc.id + " leaves the road");
        assert.equal(world.blocked(x, y, 8), false, rc.id + " is blocked");
      }
    }
  }
});

test("a new player can get in the starter car, drive and get out", () => {
  const { game, step, enterStarter } = start();
  assert.equal(game.p.cash, 2500);
  enterStarter();
  assert.ok(game.p.car, "entered the car");
  const y0 = game.p.car.y;
  step(90, "gas");
  assert.ok(game.p.car.y > y0 + 60, "drove forward out of the lot");
  step(60, " ");
  game.enterExit();
  assert.equal(game.p.car, null);
});

test("curved expressways and country roads connect the county", () => {
  const { world } = start();
  const names = new Set(world.polys.map(p => p.name));
  for (const n of ["Sundown Beltway", "Route 1", "Route 9", "Lakeshore Road", "Mesa Road"]) assert.ok(names.has(n), n);
  // every town and the city can reach each other over the road graph
  for (const [a, b] of [[[100, 128], [19, 60]], [[100, 128], [213, 100]], [[19, 60], "airE"], [[213, 100], world.JN("beltNW")]]) assert.ok(world.findPath(a, b), JSON.stringify([a, b]));
  // the city has uneven blocks
  const shapes = new Set();
  for (let j = 40; j < 168; j += 3) for (let i = 70; i < 190; i += 3) { const L = world.lot(i, j); shapes.add(L.sw + "x" + L.sh); }
  for (const sh of ["1x1", "2x1", "1x2", "2x2"]) assert.ok(shapes.has(sh), sh);
  // roundabouts, curvy suburbs with cul-de-sacs, and Y-shaped highway interchanges
  assert.ok(world.roundabouts.size >= 5 && world.roundabouts.size <= 10 && world.miniRb.length >= 8, "roundabouts");
  // Boon Lay Way: a long arterial with signalised junctions, plus the tilted-grid estate and its canal
  const blw = world.polys.filter(p => p.name === "Boon Lay Way");
  assert.ok(blw.length >= 10 && blw.reduce((n, p) => n + p.len, 0) > 100 * world.B, "Boon Lay Way is long");
  assert.ok(world.signals.size >= 10, "junction lights");
  assert.ok(world.findPath("blw1", "blw12"), "Boon Lay Way connects");
  assert.ok(world.ZONES.some(z => z.kind === "tilted"), "tilted estate");
  assert.ok(world.water((world.CANAL.x1 + world.CANAL.x2) / 2, (world.CANAL.y1 + world.CANAL.y2) / 2), "canal");
  assert.ok(world.ZONES.some(z => z.kind === "plaza") && world.ZONES.some(z => z.kind === "oldtown"), "plazas and old town");
  for (const z of world.ZONES) for (const k of world.pnodes.keys()) if (k.startsWith(z.id)) assert.ok(world.findPath([100, 128], k), k + " reachable");
  assert.ok(world.culdesacs.length >= 10, "cul-de-sacs");
  assert.ok(world.polys.filter(p => p.name === "Beltway exit").length >= 16, "slip roads");
});

test("traffic drives the expressway", () => {
  const { game, world, ent, step } = start();
  const belt = world.polys.filter(p => p.name === "Sundown Beltway").sort((a, b) => b.len - a.len)[0], mid = belt.pts[belt.pts.length >> 1];
  const q = belt.pts[(belt.pts.length >> 1) + 1], l = Math.hypot(q.x - mid.x, q.y - mid.y);
  game.p.x = mid.x - (q.y - mid.y) / l * 200; game.p.y = mid.y + (q.x - mid.x) / l * 200; // beside the road, not on it
  step(60 * 20);
  const cars = ent.vehicles.filter(v => v.ai && v.ai.kind === "traffic");
  assert.ok(cars.length >= 3, "highway traffic spawned");
  assert.ok(cars.every(v => world.roadAt(v.x, v.y, 6)), "stays on the road");
  assert.ok(cars.filter(v => ent.speedOf(v) > 150).length >= cars.length / 2, "highway speeds");
});

test("traffic drives on the roads and stops for lights", () => {
  const { game, world, ent, step } = start();
  game.p.x = 120 * 320 + 40; game.p.y = 100 * 320 + 40;
  step(60 * 10);
  const cars = ent.vehicles.filter(v => v.ai && v.ai.kind === "traffic");
  assert.ok(cars.length >= 10, "traffic spawned");
  assert.ok(cars.filter(v => world.roadAt(v.x, v.y)).length >= cars.length * .85, "traffic stays on the road");
  assert.ok(cars.filter(v => ent.speedOf(v) > 40).length >= cars.length * .4, "traffic is moving");
});

test("clothes, weapons, armor, paint, cars and property purchases persist", () => {
  const { game, data, visit, enterStarter, storage } = start();
  game.p.cash = 200000;
  visit("threads");
  assert.equal(game.mode, "shop");
  assert.ok(game.buyClothes("cap-red") && game.buyClothes("denim"));
  game.closeShop();
  visit("range");
  assert.ok(game.buyWeapon("pistol") && game.buyWeapon("pistol") && game.buyArmor());
  assert.equal(game.p.weapons.pistol, data.weapons.pistol.start + data.weapons.pistol.ammo.n);
  game.closeShop();
  enterStarter();
  game.setWanted(2);
  assert.ok(game.sprayApply({ color: "#5b3c8f", livery: "flames", neon: "#45e0ff" }));
  assert.equal(game.wanted.level, 0, "respray clears the wanted level");
  assert.equal(game.p.car.color, "#5b3c8f");
  visit("apex");
  assert.ok(game.buyCar("velo", "#c8302c"));
  assert.equal(game.p.car.model, "velo");
  visit("villa");
  assert.ok(game.buyProperty("villa"));
  game.save();
  const again = start(storage).game;
  assert.equal(again.p.look.hat, "cap-red");
  assert.equal(again.p.look.top, "denim");
  assert.equal(again.p.armor, 100);
  assert.ok(again.p.weapons.pistol > 0);
  assert.equal(again.S.garage.length, 2);
  assert.equal(again.S.garage[0].livery, "flames");
  assert.ok(again.S.props.includes("villa"));
  assert.equal(again.p.cash, game.p.cash);
});

test("gunfire draws the police, and getting wasted respawns at a hospital", () => {
  const { game, world, step } = start();
  game.p.weapons.pistol = 50;
  game.selectWeapon("pistol");
  game.S.fireHeld = true;
  step(40);
  game.S.fireHeld = false;
  assert.ok(game.wanted.level >= 1, "wanted after shooting");
  const cash = game.p.cash;
  game.hurtPlayer(500);
  assert.equal(game.p.dead, true);
  step(60 * 4);
  assert.equal(game.p.dead, false);
  assert.equal(game.p.hp, 100);
  assert.equal(game.wanted.level, 0);
  assert.equal(game.p.cash, cash - 100);
  const h = world.places.filter(v => v.service === "hospital").some(v => Math.hypot(v.x - game.p.x, v.y - game.p.y) < 40);
  assert.ok(h, "respawned at a hospital");
});

for (const id of ["strip", "drag", "strait"]) {
  test(id + " race: circle starts the cutscene, countdown, and can be finished", () => {
    const { game, world, step } = start();
    const rc = world.races.find(r => r.id === id);
    game.p.x = rc.x; game.p.y = rc.y;
    step(2);
    assert.ok(game.race, "stepping into the circle starts a race");
    assert.equal(game.race.phase, "intro");
    assert.ok(game.S.cut && game.S.cut.kind === "race", "intro cutscene plays");
    assert.ok(game.p.car && game.p.car.loaner, "on-foot racers get a loaner");
    step(60 * 7);
    assert.ok(game.race.phase === "count" || game.race.phase === "run");
    step(60 * 3.2);
    assert.equal(game.race.phase, "run");
    const cps = game.race.route.checkpoints, path = game.race.route.points;
    let pi = 0;
    for (let f = 0; game.race && f < 60 * 420; f++) {
      // follow the route line a little ahead of the car (or the next checkpoint, if that's nearer)
      const v = game.p.car;
      while (pi < path.length - 1 && Math.hypot(path[pi].x - v.x, path[pi].y - v.y) < 140) pi++;
      for (let k = pi; k < Math.min(path.length, pi + 40); k++) if (Math.hypot(path[k].x - v.x, path[k].y - v.y) < Math.hypot(path[pi].x - v.x, path[pi].y - v.y) - 40) pi = k;
      const ck = cps[game.race.cp], cp = Math.hypot(ck.x - v.x, ck.y - v.y) < Math.hypot(path[pi].x - v.x, path[pi].y - v.y) ? ck : path[pi];
      const ang = Math.atan2(cp.y - v.y, cp.x - v.x) - v.a, turn = Math.atan2(Math.sin(ang), Math.cos(ang));
      const d = Math.hypot(cp.x - v.x, cp.y - v.y), sp = Math.hypot(v.vx, v.vy);
      const want = Math.abs(turn) > .5 ? 90 : d < 220 ? 170 : 400;
      // push the stick toward the next checkpoint, easing off when too fast
      const a = Math.atan2(cp.y - v.y, cp.x - v.x), mag = sp < want ? 1 : sp > want + 30 ? .21 : .5;
      game.stick.x = Math.cos(a) * mag; game.stick.y = Math.sin(a) * mag; game.stick.active = true;
      step(1, ...(sp > want + 60 ? ["brake"] : []));
    }
    game.stick.active = false;
    assert.equal(game.mode, "result", "race finished");
    assert.ok(game.S.records[id] > 0);
    assert.equal(game.race, null);
    assert.equal(game.p.car, null, "loaner returned");
  });
}

test("stunt ramps launch the car and pay a unique bonus", () => {
  const { game, world, ent, step } = start();
  const st = world.STUNTS[0];
  const car = ent.spawnVehicle("comet", st.x - Math.cos(st.a) * 260, st.y - Math.sin(st.a) * 260, st.a);
  game.p.x = car.x + 20; game.p.y = car.y;
  game.enterExit();
  assert.equal(game.p.car, car);
  const cash = game.p.cash;
  let air = false;
  for (let k = 0; k < 400 && !(air && !car.z); k++) { step(1, "gas"); if (car.z > 0) air = true; }
  step(30);
  assert.ok(air, "went airborne");
  assert.ok(game.S.jumps.includes(st.id));
  assert.ok(game.p.cash > cash);
});

test("cheats, carjacking and the taxi job", () => {
  const { game, ent, step } = start();
  for (const ch of "GIMMECASH") game.typeLetter(ch);
  assert.equal(game.p.cash, 52500);
  game.p.x = 120 * 320 + 40; game.p.y = 100 * 320 + 40;
  const cab = ent.spawnVehicle("cab", game.p.x + 20, game.p.y, 0);
  cab.driver = "npc";
  game.enterExit();
  assert.equal(game.p.car, cab, "carjacked the cab");
  assert.ok(ent.peds.some(q => Math.hypot(q.x - cab.x, q.y - cab.y) < 40), "driver got out");
  game.toggleTaxi();
  step(10);
  assert.ok(game.S.taxi && game.S.taxi.stage === "pickup", "a fare is waiting");
});

test("malls have shops to buy from, mosques stand around the city, and food heals", () => {
  const { world, game, data } = start();
  const malls = world.places.filter(v => v.service === "mall");
  assert.ok(malls.length >= 3, "malls");
  for (const m of malls) {
    assert.ok(m.tenants.some(t => t.service === "clothes") && m.tenants.some(t => t.menu === "foodcourt"), m.id + " has fashion and a food court");
    for (const t of m.tenants) if (t.service === "food") assert.ok(data.menus[t.menu].length, t.id + " has a menu");
  }
  assert.ok(world.places.filter(v => v.service === "mosque").length >= 5, "mosques");
  assert.ok(data.clothes.some(c => c.tier === "mall"), "mall-only clothes");
  game.p.hp = 30; game.p.cash = 50;
  assert.equal(game.eat("hawker:1"), true);
  assert.equal(game.p.hp, 70, "nasi lemak heals 40");
  assert.equal(game.p.cash, 46);
  game.p.hp = 100;
  assert.equal(game.eat("foodcourt:0"), false, "can't eat when full");
});

test("you can walk into a mall, shop at a counter, ride the escalators and walk back out", () => {
  const { world, game, step } = start();
  const shops = [];
  game.events.addEventListener("shop", e => shops.push(e.detail));
  const mall = world.places.find(v => v.service === "mall");
  game.p.x = mall.x; game.p.y = mall.y;
  step(1);
  game.action();
  assert.ok(game.S.inside, "inside the mall");
  const st = game.S.inside, floor = () => st.lay.floors[st.f].id;
  assert.equal(floor(), "L1");
  assert.ok(st.npcs[st.f].filter(n => !n.staff).length >= 8, "shoppers");
  // walk up to a cashier and buy
  const spot = st.lay.floors[st.f].spots.find(s => s.kind === "shop");
  game.p.x = spot.x; game.p.y = spot.y;
  game.action();
  assert.equal(game.mode, "shop");
  assert.equal(shops.at(-1).name, spot.tenant.name);
  game.closeShop();
  // escalator down to the food court, buy laksa at its stall
  game.p.x = 1300; game.p.y = 540;
  step(1);
  assert.equal(floor(), "B1");
  const laksa = st.lay.floors[st.f].spots.find(s => s.name === "Laksa stall");
  game.p.x = laksa.x; game.p.y = laksa.y; game.p.hp = 40;
  game.action();
  assert.ok(shops.at(-1).only.includes("foodcourt:2"));
  assert.equal(game.eat("foodcourt:2"), true);
  assert.equal(game.p.hp, 85);
  game.closeShop();
  // back up and out through the doors
  step(100);
  game.p.x = 1215; game.p.y = 540;
  step(1);
  assert.equal(floor(), "L1");
  game.p.x = 700; game.p.y = 860;
  step(60, "s");
  assert.equal(game.S.inside, null, "left the mall");
  assert.ok(Math.hypot(game.p.x - mall.x, game.p.y - mall.y) < 200, "back on the street by the door");
  assert.equal(world.blocked(game.p.x, game.p.y, 5), false);
});

test("a fatal crash in a car leads to WASTED and a respawn (used to freeze the game)", () => {
  const { game, ent, step } = start();
  for (const model of ["stallion", "bike"]) {
    const v = ent.spawnVehicle(model, game.p.x + 40, game.p.y, 0);
    game.p.x = v.x; game.p.y = v.y; game.p.car = v; v.driver = "player"; game.p.hp = 2;
    game.crashHurt(400);
    assert.equal(game.p.dead, true, model + " crash was fatal");
    assert.equal(game.p.car, null);
    game.respawnNow();
    assert.equal(game.p.dead, false, "respawn button works");
    step(10);
    assert.equal(game.p.hp, 100);
  }
});

test("four gangs hold turf; killing members starts a war, and notables carry police bounties", () => {
  const { game, world, ent, gangs, step, storage } = start();
  const B = world.B;
  assert.deepEqual([...gangs.IDS], ["jh", "skullz", "yb", "giorno"]);
  assert.equal(gangs.ownerAt(84 * B, 104 * B), "jh", "Old West End is JH Gang turf");
  assert.equal(gangs.ownerAt(170 * B, 80 * B), "skullz", "East Foundry is Bloody Skullz turf");
  assert.equal(gangs.ownerAt(110 * B, 125 * B), "yb", "Palm District is Young Bloods turf");
  assert.equal(gangs.ownerAt(128 * B, 95 * B), "giorno", "Downtown belongs to the Giorno Family");
  // gangsters show up in their turf
  const spot = world.roadSpot(84 * B, 104 * B);
  game.p.x = spot.x + 30; game.p.y = spot.y;
  step(60 * 15);
  assert.ok(ent.peds.some(p => p.gang === "jh" && !p.dead), "JH crews on the street");
  // killing members raises the gang's heat until they declare war
  for (let k = 0; k < 4; k++) { const g = ent.spawnGangster("jh", game.p.x + 200, game.p.y); ent.damagePed(g, 999, "player", 0); }
  assert.ok(gangs.war("jh") >= 2, "JH Gang at war with you");
  assert.equal(gangs.war("skullz"), 0, "other gangs don't care");
  assert.equal(gangs.report().find(r => r.id === "jh").stats.byPlayer, 4);
  // a lieutenant spawns at his hideout; taking him out pays the bounty and he's replaced a day later
  game.S.noCops = true;
  const n = gangs.notables().find(q => q.id === "skullz-lt0");
  game.p.x = n.i * B + 200; game.p.y = n.j * B + 200;
  step(60 * 2);
  const lt = ent.peds.find(p => p.notable && p.notable.id === "skullz-lt0");
  assert.ok(lt, "lieutenant at his hideout");
  const cash = game.p.cash;
  ent.damagePed(lt, 999, "player", 0);
  step(2);
  assert.ok(game.p.cash >= cash + 2000, "bounty paid");
  assert.equal(gangs.notables().find(q => q.id === "skullz-lt0").alive, false);
  assert.ok(gangs.war("skullz") >= 1, "his gang wants revenge");
  gangs.step(24 * 60 + 1, game);
  assert.equal(gangs.notables().find(q => q.id === "skullz-lt0").alive, true, "a successor steps up");
  // gang state survives a save
  game.save();
  const saved = JSON.parse(storage.get("sundown-county.v2")).gangs;
  assert.ok(saved && saved.turf.length > 100 && saved.notables.length >= 9 && saved.stats.jh.byPlayer === 4);
});

test("rival gangsters fight each other, and the police log who took them down", () => {
  const { game, world, ent, gangs, step } = start();
  game.S.noCops = true;
  const spot = world.roadSpot(128 * world.B, 95 * world.B);
  game.p.x = spot.x + 45; game.p.y = spot.y + 260;
  const a = ent.spawnGangster("jh", spot.x, spot.y, { armed: "smg", hp: 60 });
  const b = ent.spawnGangster("yb", spot.x + 90, spot.y, { armed: "smg", hp: 60 });
  for (let k = 0; k < 60 * 20 && !a.dead && !b.dead; k++) step(1);
  assert.ok(a.dead || b.dead, "one of them went down");
  const loser = a.dead ? "jh" : "yb";
  assert.equal(gangs.report().find(r => r.id === loser).stats.byRivals, 1);
  assert.equal(gangs.war("jh") + gangs.war("yb"), 0, "nothing to do with you");
});

test("the Giorno Family: police on the payroll, a hidden Godfather, hitmen and car bombs", () => {
  const { game, ent, gangs, step } = start();
  assert.ok(gangs.isMafia("giorno"));
  // no bounties, the Godfather's whereabouts unknown
  const file = gangs.report().find(r => r.id === "giorno");
  assert.ok(file.mafia && file.notables.every(n => n.bounty === 0 && n.protected));
  assert.equal(file.notables.find(n => n.rank === "leader").where, "Whereabouts unknown");
  assert.ok(gangs.hideouts().find(h => h.gang === "giorno" && h.rank === "leader").noTravel);
  // killing a made man brings the police down harder than killing a street gangster
  const s1 = ent.spawnGangster("giorno", game.p.x + 120, game.p.y);
  ent.damagePed(s1, 999, "player", 0);
  assert.ok(game.wanted.level >= 2, "dirty cops respond");
  game.setWanted(0);
  // at war, the Godfather sends a disguised hitman
  game.S.noCops = true;
  gangs.addHeat("giorno", 50);
  assert.ok(gangs.war("giorno") >= 2);
  const spot = { x: game.p.x, y: game.p.y };
  for (let k = 0; k < 60 * 40 && !ent.peds.some(p => p.disguised); k++) { game.p.x = spot.x; game.p.y = spot.y; game.p.hp = 100; step(1); }
  const hit = ent.peds.find(p => p.disguised);
  assert.ok(hit, "a hitman was sent");
  assert.equal(hit.gang, "giorno");
  assert.notEqual(hit.look.top.startsWith("suit"), true, "dressed like anyone else");
  // and a car you left parked can be rigged
  const car = game.S.lastCar;
  let tries = 0;
  while (!game.S.bomb && tries++ < 60) { if (game.p.car) game.enterExit(); car.leftT = 60; game.p.x = car.x + 22; game.p.y = car.y; game.enterExit(); }
  assert.ok(game.S.bomb, "car bomb armed");
  game.enterExit();
  game.p.x += 300;
  step(60 * 5);
  assert.ok(car.dead || car.burn > 0, "the car went up");
  assert.equal(game.p.dead, false, "you got out in time");
});

test("the Giorno Grand Casino: slots, roulette and blackjack, the house edge feeds the Family, big winners get shown out", () => {
  const { game, world, gangs, visit } = start();
  game.p.cash = 5000;
  visit("casino");
  assert.equal(game.mode, "shop", "walked in");
  const C = game.casino;
  const cash0 = game.p.cash;
  const r = C.slots(100);
  assert.equal(r.reels.length, 3);
  assert.equal(game.p.cash, cash0 - 100 + r.win);
  const rl = C.roulette(100, "red");
  assert.ok(rl.n >= 0 && rl.n <= 36 && (rl.win === 0 || rl.win === 200));
  let b = C.bjDeal(100);
  while (!b.done && C.handVal(b.you) < 17) b = C.bjHit();
  if (!b.done) b = C.bjStand();
  assert.ok(b.done && b.msg);
  assert.ok(C.slots(5000) === null, "max bet $1,000");
  // over many spins the house wins, and the Family takes it
  let net = 0;
  for (let k = 0; k < 20000; k++) { game.p.cash = 5000; const s = C.roulette(100, "black"); net += s.win - 100; } // enough spins that luck can't beat the edge
  assert.ok(net < 0, "house edge");
  assert.ok(gangs.report().find(g => g.id === "giorno").take.casino > 0);
  // a big winner gets walked out
  game.S.casinoNet = 19950; game.p.cash = 5000;
  for (let k = 0; k < 400 && !(game.S.casinoBan > game.S.elapsed); k++) { game.S.casinoNet = 19950; game.p.cash = 5000; C.slots(1000); }
  assert.ok(game.S.casinoBan > game.S.elapsed, "banned for the day after winning big");
  assert.equal(C.slots(10), null);
  // at war with the Family, security won't let you in
  game.closeShop(); game.S.casinoBan = 0; gangs.addHeat("giorno", 30);
  visit("casino");
  assert.notEqual(game.mode, "shop");
});

test("Giorno collectors shake down shops in their turf, and the take shows in the police file", () => {
  const { game, world, ent, gangs, step } = start();
  game.S.noCops = true;
  const sp = world.roadSpot(126 * world.B, 100 * world.B);
  let jobSeen = false;
  for (let k = 0; k < 60 * 300 && gangs.report().find(g => g.id === "giorno").take.protection === 0; k++) {
    game.p.x = sp.x + 40; game.p.y = sp.y; game.p.hp = 100; step(1);
    if (ent.peds.some(p => p.job)) jobSeen = true;
  }
  assert.ok(jobSeen, "collectors came");
  const take = gangs.report().find(g => g.id === "giorno").take.protection;
  // either someone paid, or every owner so far refused and got hurt for it
  assert.ok(take > 0 || ent.peds.some(p => p.keeper));
});

test("Marina City services: hospital and police respawns, a mall, an armoury, a respray bay, a dealer and flats with garages", () => {
  const { game, world, step, visit, enterStarter, storage } = start();
  const B = world.B, here = id => world.byId[id];
  for (const id of ["mgh", "cpd", "fbi", "orchardgate", "armoury", "kcustoms", "marinamotors", "m247", "kopitiam", "hajilane", "mbr", "tbflat"]) {
    const v = here(id);
    assert.ok(v && v.marina, id + " is a Marina place");
    assert.ok(!world.blocked(v.x, v.y, 6), id + " marker is clear");
    if (v.bay) assert.ok(!world.blocked(v.bay.x, v.bay.y, 12) && !world.water(v.bay.x, v.bay.y), id + " bay is clear");
  }
  // wasted in Marina City: wake up at Marina General
  game.p.x = here("cpd").x + 600; game.p.y = here("cpd").y;
  game.hurtPlayer(500);
  step(60 * 4);
  assert.ok(Math.hypot(game.p.x - here("mgh").x, game.p.y - here("mgh").y) < 40, "respawned at Marina General Hospital");
  game.p.cash = 400000;
  // Orchard Gate is a walk-in mall
  visit("orchardgate");
  assert.ok(game.S.inside && game.S.inside.venue.id === "orchardgate", "inside Orchard Gate");
  assert.equal(here("orchardgate").tenants.length, 7);
  game.leaveMall(true);
  visit("armoury");
  assert.equal(game.mode, "shop");
  assert.ok(game.buyWeapon("smg"));
  game.closeShop();
  // Kallang Customs: drive into the bay, turned to face the street
  enterStarter();
  const kc = here("kcustoms");
  game.p.car.x = kc.x; game.p.car.y = kc.y; game.p.car.vx = game.p.car.vy = 0; game.p.x = kc.x; game.p.y = kc.y;
  game.action();
  assert.equal(game.S.cut && game.S.cut.kind, "sprayIn");
  assert.ok(Math.hypot(game.p.car.x - kc.bay.x, game.p.car.y - kc.bay.y) < 2 && Math.abs(game.p.car.a - kc.bay.a) < 1e-6, "car parked in the bay");
  step(120);
  assert.ok(game.sprayApply({ color: "#2f6f5e" }));
  game.closeShop();
  step(120);
  // Marina Motors: the new car rolls out onto the show floor
  visit("marinamotors");
  assert.ok(game.buyCar("velo", "#c8302c"));
  assert.ok(Math.hypot(game.p.car.x - here("marinamotors").bay.x, game.p.car.y - here("marinamotors").bay.y) < 2);
  step(200);
  // a flat in Tiong Bahru, with its own garage
  visit("tbflat");
  assert.ok(game.buyProperty("tbflat"));
  game.save();
  const again = start(storage).game;
  assert.ok(again.S.props.includes("tbflat"));
  assert.equal(again.S.spawn, "tbflat");
});

test("Operation High Roller: the field office, tailing a bagman, wiring the salon, and the raid on the Giorno Grand Casino", () => {
  const { game, world, ent, gangs, step, visit, storage } = start();
  const notes = []; game.events.addEventListener("big", e => notes.push(e.detail.title));
  visit("fbi");
  assert.equal(game.mode, "shop");
  assert.equal(game.fbiStart("raid"), false, "no raid without evidence");
  // tail the bagman from Chinatown to Bayfront Sands, staying back
  assert.ok(game.fbiStart("tail"));
  const tp = world.byId.temple;
  game.p.x = tp.x + 700; game.p.y = tp.y; step(10);
  const car = game.S.fbi.job.car;
  assert.ok(car && car.bagman, "the bagman's car waits");
  game.p.x = car.x + 400; game.p.y = car.y; step(10);
  assert.equal(game.S.fbi.job.phase, "tail");
  for (let t = 0; t < 400 && game.S.fbi.job; t++) {
    game.p.hp = 100;
    game.p.x = car.x - Math.cos(car.a) * 350; game.p.y = car.y - Math.sin(car.a) * 350;
    step(30);
  }
  assert.equal(game.S.fbi.job, null);
  assert.equal(game.S.fbi.tails, 1, "tailed him to the Sands");
  assert.equal(game.S.fbi.ev, 34);
  // getting too close blows it
  game.fbiStart("tail");
  game.p.x = tp.x + 700; game.p.y = tp.y; step(10);
  const c2 = game.S.fbi.job.car;
  for (let k = 0; k < 60 * 5 && game.S.fbi.job; k++) { game.p.x = c2.x + 60; game.p.y = c2.y + 60; game.tick(1 / 60); }
  assert.equal(game.S.fbi.job, null);
  assert.ok(notes.includes("JOB FAILED"));
  assert.equal(game.S.fbi.tails, 1);
  // the wire: on foot by the salon door for four seconds, unseen
  const sd = world.byId.sands;
  for (let tries = 0; tries < 6 && !game.S.fbi.wire; tries++) {
    step(60 * 30);
    assert.ok(game.fbiStart("wire"));
    game.p.x = sd.x; game.p.y = sd.y + 40; step(10);
    assert.ok(game.S.fbi.job.crew.length >= 2, "the Family's money men are about");
    for (let k = 0; k < 60 * 6 && game.S.fbi.job; k++) { game.p.hp = 100; game.p.x = sd.wire.x; game.p.y = sd.wire.y; game.tick(1 / 60); }
  }
  assert.ok(game.S.fbi.wire, "salon wired");
  // a full case opens the raid
  game.S.fbi.ev = 100;
  game.setWanted(0);
  const casino = world.byId.casino, before = gangs.save().strength.giorno;
  visit("fbi"); game.closeShop();
  assert.ok(game.fbiStart("raid"));
  game.p.x = casino.x; game.p.y = casino.y + 400; step(10);
  const job = game.S.fbi.job;
  assert.equal(job.phase, "fight");
  assert.ok(job.crew.filter(q => q.fbi).length >= 4 && job.cars.length >= 1, "agents and Bureau SUVs on scene");
  assert.ok(job.guards.length >= 6, "Family gunmen");
  for (let t = 0; t < 120 && game.S.fbi.job; t++) {
    game.p.hp = 100; game.p.armor = 100;
    const g = job.guards.find(q => !q.dead && ent.peds.includes(q));
    if (g && t % 2 === 0) ent.damagePed(g, 500, "player", 0);
    step(30);
  }
  assert.equal(game.S.fbi.raided, true, "raid complete");
  assert.ok(notes.includes("RAID COMPLETE"));
  assert.equal(game.wanted.level, 0, "killing Family gunmen beside the agents isn't a crime");
  assert.ok(gangs.raided(), "the Family is lying low");
  assert.ok(gangs.save().strength.giorno < before - 30, "the Family is weaker");
  assert.ok(gangs.report().find(g => g.id === "giorno").notables.filter(n => n.rank === "lieutenant" && !n.alive).length >= 1, "lieutenants taken in");
  // the Grand Casino is shut, the Sands stays open
  game.p.x = casino.x; game.p.y = casino.y; game.action();
  assert.notEqual(game.mode, "shop", "Giorno casino closed by federal order");
  visit("sands");
  assert.equal(game.mode, "shop");
  const strength = gangs.save().strength.giorno;
  for (let k = 0; k < 200; k++) game.casino.slots(100);
  assert.equal(gangs.save().strength.giorno, strength, "the Sands' edge doesn't feed the Family");
  game.closeShop();
  game.save();
  const again = start(storage).game;
  assert.equal(again.S.fbi.raided, true);
  assert.equal(again.S.fbi.ev, 100);
  assert.ok(again.S.fbi.wire);
});

test("at five stars the FBI joins the chase: black SUVs and agents in suits with rifles", () => {
  const { game, ent, step } = start();
  game.setWanted(5);
  let suv = false, agent = false;
  for (let s = 0; s < 40 && !(suv && agent); s++) {
    game.p.hp = 100; game.p.armor = 100;
    step(60);
    suv = suv || ent.vehicles.some(v => v.model === "fbi" && v.driver === "cop");
    agent = agent || ent.peds.some(p => p.fbi && p.cop && p.armed === "rifle" && p.look.top === "suit-black");
    if (game.wanted.level < 5) game.setWanted(5);
  }
  assert.ok(suv, "Bureau SUVs respond");
  assert.ok(agent, "agents deploy");
});

test("pedestrians jump clear of your car, and running someone over only draws the police if they see it", () => {
  const { game, world, ent, step, enterStarter } = start();
  enterStarter();
  const v = game.p.car;
  const road = world.polys.find(p => p.cls >= 2 && !p.kind && p.pts.length > 12), lane = world.polyLane(road, true, 0);
  const drive = (n, spd) => { for (let i = 0; i < n; i++) { v.vx = Math.cos(v.a) * spd; v.vy = Math.sin(v.a) * spd; v.ctl = { gas: 0, brake: 0, steer: 0, hand: 0 }; game.p.hp = 100; game.tick(1 / 60); } };
  const clearCops = () => { game.setWanted(0); for (const u of ent.vehicles.slice()) if (u.model === "police" || u.model === "fbi") ent.removeVehicle(u); for (const q of ent.peds.slice()) if (q.cop) q.dead = true; ent.heli = null; };
  // a crowd standing in the road: most get out of the way
  let inPath = 0, hurt = 0;
  for (let leg = 0; leg < 6; leg++) {
    clearCops();
    const q = lane[1], r = lane[4];
    v.x = q.x; v.y = q.y; v.a = Math.atan2(r.y - q.y, r.x - q.x);
    const crowd = [];
    for (let n = 1; n <= 5; n++) { const p = ent.spawnPed(v.x + Math.cos(v.a) * (90 + n * 60), v.y + Math.sin(v.a) * (90 + n * 60), {}); p.hp0 = p.hp; crowd.push(p); }
    drive(110, 280);
    inPath += crowd.length; hurt += crowd.filter(p => p.dead || p.hp < p.hp0).length;
  }
  assert.ok(hurt / inPath < .35, "most people dive clear (" + hurt + "/" + inPath + " hit)");
  // nobody official watching: no stars
  clearCops();
  let q = lane[1], r = lane[4];
  v.x = q.x; v.y = q.y; v.a = Math.atan2(r.y - q.y, r.x - q.x);
  let victim = ent.spawnPed(v.x + Math.cos(v.a) * 120, v.y + Math.sin(v.a) * 120, {}); victim.freeze = 9; victim.state = "stand"; victim.timer = 0; const hp0 = victim.hp;
  drive(60, 280);
  assert.ok(victim.dead || victim.hp < hp0, "hit the frozen pedestrian");
  assert.equal(game.wanted.level, 0, "no witnesses, no stars");
  // with a patrol car watching, it's a crime
  clearCops();
  v.x = q.x; v.y = q.y; v.vx = v.vy = 0;
  const cop = ent.spawnVehicle("police", v.x - Math.sin(v.a) * 120, v.y + Math.cos(v.a) * 120, v.a); cop.driver = "cop";
  victim = ent.spawnPed(v.x + Math.cos(v.a) * 120, v.y + Math.sin(v.a) * 120, {}); victim.freeze = 9; victim.state = "stand"; victim.timer = 0;
  drive(60, 280);
  assert.ok(game.wanted.level >= 1, "the police saw that");
});
