const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function start(storage = new Map()) {
  const context = vm.createContext({
    EventTarget, CustomEvent,
    localStorage: {
      getItem: key => storage.get(key),
      setItem: (key, value) => storage.set(key, value)
    }
  });
  for (const name of ["world", "sim"]) {
    const source = fs.readFileSync(path.join(__dirname, "../game", name + ".js"), "utf8");
    vm.runInContext(source, context);
  }
  const game = vm.runInContext("Game", context);
  const world = vm.runInContext("World", context);
  function step(frames, ...keys) {
    game.input.clear();
    keys.forEach(key => game.input.add(key));
    for (let i = 0; i < frames; i++) game.tick(1 / 60);
    game.input.clear();
  }
  function travel(id) {
    game.setMode("map");
    game.travel(world.byId[id]);
  }
  return { game, world, step, travel, storage };
}

test("the county contains 9,240 city blocks and all race legs follow connected roads", () => {
  const { world } = start();
  let count = 0;
  for (let i = 0; i < world.cols; i++) {
    for (let j = 0; j < world.rows; j++) count += Number(world.city(i, j));
  }
  assert.equal(count, 9240);
  assert.equal(world.width, 61440);
  assert.equal(world.height, 46080);
  for (const venue of world.places.filter(p => p.route)) {
    let previous = venue;
    for (const gate of venue.route) {
      for (let n = 0; n <= 100; n++) {
        const x = previous.x + (gate.x - previous.x) * n / 100;
        const y = previous.y + (gate.y - previous.y) * n / 100;
        assert.ok(world.roadAt(x, y), venue.name);
        assert.equal(world.blocked(x, y, 8), false);
      }
      previous = gate;
    }
  }
});

test("a new player can enter, drive, brake and leave the starter coupe", () => {
  const { game, step } = start();
  const x = game.p.x;
  assert.equal(game.nearCar.id, "starter");
  game.enterExit();
  step(60, "w");
  assert.ok(game.riding && game.car.speed > 120 && game.p.x > x);
  step(60, " ");
  game.enterExit();
  assert.equal(game.riding, false);
});

test("purchases, range earnings and the active vehicle survive reloading", () => {
  const { game, travel, storage } = start();
  const shop = (place, item) => { travel(place); game.action(); game.buy(place, item); };
  shop("threads", "cap");
  shop("threads", "blue");
  shop("paint", "finish1");
  shop("range", "blaster");
  shop("range", "session");
  assert.equal(game.mode, "range");
  game.rangeReward(3);
  assert.equal(game.p.cash, 1250 - 55 - 140 - 90 - 300 + 36);
  shop("cars", "velo");
  assert.equal(game.car.model, "comet");
  const loaded = start(storage).game;
  assert.equal(loaded.p.cash, game.p.cash);
  assert.equal(loaded.p.acc, "cap");
  assert.equal(loaded.p.shirt, "#527ea4");
  assert.equal(loaded.car.color, "#69aaa2");
  assert.ok(loaded.p.gun);
});

for (const id of ["strip", "pines", "dunes"]) {
  test(id + " can be won by driving every gate with the normal controls", () => {
    const { game, world, step, travel } = start();
    const venue = world.byId[id];
    travel(id);
    const parkedX = game.car.x;
    step(40, "d");
    assert.equal(game.race.phase, "intro");
    step(330);
    assert.equal(game.race.phase, "run");
    for (let frame = 0; game.race && frame < 60 * (venue.limit + 2); frame++) {
      const gate = venue.route[game.race.gate];
      const dx = gate.x - game.p.x, dy = gate.y - game.p.y;
      const angle = Math.atan2(dy, dx) - game.car.a;
      const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
      const speed = Math.abs(turn) > 0.45 ? 78 : Math.hypot(dx, dy) < 115 ? 115 : 245;
      const keys = [];
      if (game.car.speed < speed) keys.push("w");
      if (game.car.speed > speed + 14) keys.push(" ");
      if (Math.abs(turn) > 0.025) keys.push(turn > 0 ? "d" : "a");
      step(1, ...keys);
    }
    assert.equal(game.mode, "result");
    assert.ok(game.p.records[id] > 0 && game.p.records[id] < venue.limit);
    assert.equal(game.p.cash, 1250 + venue.prize);
    assert.equal(game.riding, false);
    assert.equal(game.car.id, "starter");
    assert.equal(game.car.x, parkedX);
  });
}

test("race timeout releases the loaner without awarding cash", () => {
  const { game, step, travel } = start();
  travel("strip");
  step(40, "d");
  step(60 * 56);
  assert.equal(game.mode, "result");
  assert.equal(game.p.cash, 1250);
  assert.equal(game.car.id, "starter");
});

test("cargo persists and requires a slow vehicle at the selected stop", () => {
  const { game, storage, travel } = start();
  travel("dispatch");
  game.action();
  game.buy("dispatch", "cars");
  assert.equal(game.p.delivery, "cars");
  travel("cars");
  assert.equal(game.mode, "map");
  const restored = start(storage);
  assert.equal(restored.game.p.delivery, "cars");
  const location = restored.world.byId.cars;
  // Seed a save just before unloading to isolate the arrival and double-payment rules.
  const saveKey = "sundown-county.v1";
  const data = JSON.parse(storage.get(saveKey));
  Object.assign(data.p, { x: location.x, y: location.y });
  Object.assign(data.car, { x: location.x, y: location.y });
  data.riding = true;
  storage.set(saveKey, JSON.stringify(data));
  const arrival = start(storage);
  arrival.step(5);
  assert.equal(arrival.game.p.delivery, null);
  assert.equal(arrival.game.p.cash, 1375);
});

test("clinic recovery charges once and leaves the player on foot", () => {
  const { game, world, step } = start();
  game.p.hp = 1;
  const traffic = game.traffic.find(v => world.distance(v, game.p) < 350);
  Object.assign(game.p, { x: traffic.x, y: traffic.y });
  step(1);
  assert.equal(game.p.hp, 100);
  assert.equal(game.p.cash, 1150);
  assert.equal(game.riding, false);
  assert.equal(game.p.x, world.byId.clinic.x);
});
