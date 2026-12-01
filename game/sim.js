"use strict";

const Game = (() => {
  const W = World,
    start = W.byId.motel,
    key = "sundown-county.v1";
  const input = new Set(),
    events = new EventTarget();
  const emit = (name, detail) => events.dispatchEvent(new CustomEvent(name, {
    detail
  }));
  const msg = s => emit("notice", s);
  const initialCar = {
    ...W.point(96, 72, 92, 28),
    a: 0,
    speed: 0,
    color: W.paints[0],
    model: "comet",
    id: "starter"
  };
  const p = {
    x: start.x,
    y: start.y,
    a: 0,
    hp: 100,
    cash: 1250,
    shirt: "#df9663",
    acc: "none",
    gun: false,
    delivery: null,
    records: {},
    owned: [],
    moving: false
  };
  let car = {
      ...initialCar
    },
    riding = false,
    mode = "play",
    race = null,
    way = null,
    elapsed = 0,
    clock = 0,
    heat = 0;
  let alarm = null,
    suppressed = null,
    contact = 0,
    lastShot = -1,
    nearCar = null,
    nearPlace = null,
    traffic = [],
    people = [],
    police = null;
  const spent = new Set(),
    effects = [],
    camera = {
      x: p.x,
      y: p.y
    };
  const offers = {
    dispatch: [{
      id: "cars",
      name: "Dealer parts · Vista Motors",
      price: 0,
      reward: 125
    }, {
      id: "foundry",
      name: "Steel fittings · East Foundry",
      price: 0,
      reward: 675
    }, {
      id: "gardens",
      name: "Flower crates · Terrace Gardens",
      price: 0,
      reward: 550
    }, {
      id: "sawmill",
      name: "Mill supplies · Pinewood",
      price: 0,
      reward: 1350
    }, {
      id: "station",
      name: "Fuel filters · Redrock",
      price: 0,
      reward: 1500
    }],
    threads: [{
      id: "sage",
      name: "Sage work shirt",
      price: 85,
      shirt: "#759c79"
    }, {
      id: "blue",
      name: "Denim jacket",
      price: 140,
      shirt: "#527ea4"
    }, {
      id: "sun",
      name: "Sunset tee",
      price: 0,
      shirt: "#df9663"
    }, {
      id: "cap",
      name: "Canvas cap",
      price: 55,
      acc: "cap"
    }, {
      id: "scarf",
      name: "Crimson scarf",
      price: 45,
      acc: "scarf"
    }, {
      id: "bare",
      name: "Remove accessory",
      price: 0,
      acc: "none"
    }],
    cars: [{
      id: "comet",
      name: "Comet GT",
      price: 1200,
      model: "comet"
    }, {
      id: "mesa",
      name: "Mesa 4×4",
      price: 1600,
      model: "mesa"
    }, {
      id: "velo",
      name: "Velo RS",
      price: 2400,
      model: "velo"
    }],
    paint: W.paints.map((color, i) => ({
      id: "finish" + i,
      name: ["Burnt coral", "Seafoam", "Marigold", "Storm blue", "Ivory", "Mulberry"][i],
      price: 90,
      color
    })),
    range: [{
      id: "blaster",
      name: "Arcade sidearm",
      price: 300
    }, {
      id: "session",
      name: "Target challenge",
      price: 0
    }],
    clinic: [{
      id: "heal",
      name: "Restore health",
      price: 60
    }]
  };
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({
        v: 1,
        p,
        car: race?.returnCar || car,
        riding: riding && !race?.returnCar,
        spent: [...spent].slice(-300),
        clock
      }));
    } catch {}
  }
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(key));
      if (d?.v !== 1) return;
      const pos = v => v && Number.isFinite(v.x) && Number.isFinite(v.y) && v.x >= 0 && v.y >= 0 && v.x < W.width && v.y < W.height;
      if (!pos(d.p) || !pos(d.car) || !Object.hasOwn(W.models, d.car.model) || !Number.isFinite(d.p.cash) || !Number.isFinite(d.p.hp)) return;
      Object.assign(p, d.p, {
        moving: false,
        hp: W.clamp(d.p.hp, 1, 100),
        cash: Math.max(0, Math.floor(d.p.cash)),
        owned: Array.isArray(d.p.owned) ? d.p.owned : [],
        records: d.p.records || {}
      });
      car = {
        ...d.car,
        speed: 0
      };
      riding = !!d.riding;
      clock = Number(d.clock) || 0;
      for (const id of d.spent || []) spent.add(id);
      camera.x = p.x;
      camera.y = p.y;
    } catch {}
  }
  const hold = (...keys) => keys.some(k => input.has(k));
  function setMode(m) {
    mode = m;
    input.clear();
    emit("mode", m);
  }
  function spot(v) {
    for (const r of [17, 26, 40, 56, 80]) for (let i = 0; i < 8; i++) {
      const a = v.a + Math.PI / 2 + i * Math.PI / 4,
        x = v.x + Math.cos(a) * r,
        y = v.y + Math.sin(a) * r;
      if (!W.blocked(x, y, 5)) return {
        x,
        y
      };
    }
    return {
      x: v.x,
      y: v.y
    };
  }
  function activeCars() {
    const all = [car, ...traffic];
    W.eachNear(p.x, p.y, 640, 640, t => t.cars.forEach(v => {
      if (v.id !== car.id && !spent.has(v.id)) all.push(v);
    }));
    return all;
  }
  function refresh() {
    const list = activeCars();
    nearCar = riding ? null : list.filter(v => W.distance(p, v) < 36).sort((a, b) => W.distance(p, a) - W.distance(p, b))[0] || null;
    nearPlace = W.places.find(v => W.distance(p, v) < (v.route ? 26 : 45)) || null;
    if (suppressed && W.distance(p, W.byId[suppressed]) > 48) suppressed = null;
  }
  function enterExit() {
    if (mode !== "play" || race) return;
    refresh();
    if (riding) {
      if (Math.abs(car.speed) > 85) {
        msg("Slow down to get out");
        return;
      }
      Object.assign(p, spot(car));
      riding = false;
      car.speed = 0;
      msg("On foot");
    } else if (nearCar) {
      if (nearCar !== car) {
        if (nearCar.npc) {
          heat = 22;
          msg("Vehicle taken · patrol alerted");
        } else msg(W.models[nearCar.model].name);
        spent.add(nearCar.id);
        car = {
          ...nearCar,
          speed: 0,
          npc: false
        };
      } else msg(W.models[car.model].name);
      riding = true;
      Object.assign(p, {
        x: car.x,
        y: car.y,
        a: car.a
      });
    } else return;
    refresh();
    save();
  }
  function action() {
    if (mode !== "play" || race) return;
    refresh();
    if (nearPlace?.route) {
      startRace(nearPlace);
      return;
    }
    if (nearPlace && offers[nearPlace.id]) {
      setMode("shop");
      emit("shop", nearPlace);
      return;
    }
    enterExit();
  }
  function buy(place, id) {
    if (mode !== "shop" || nearPlace?.id !== place) return;
    const o = offers[place]?.find(v => v.id === id);
    if (!o) return;
    if (o.reward) {
      if (p.delivery) {
        msg("Finish or abandon your current delivery");
        return;
      }
      p.delivery = id;
      setMode("play");
      save();
      msg("Cargo loaded · drive to " + W.byId[id].name);
      return;
    }
    const wearable = place === "threads",
      already = wearable && p.owned.includes(id),
      cost = already ? 0 : o.price;
    if (o.shirt === p.shirt || o.acc === p.acc || o.color === car.color || o.model === car.model || id === "blaster" && p.gun) {
      msg("Already equipped");
      return;
    }
    if (place === "paint" && W.distance(p, car) > 90) {
      msg("Bring your car into the respray bay");
      return;
    }
    if (id === "session") {
      if (!p.gun) {
        msg("Buy the sidearm to enter the range");
        return;
      }
      setMode("range");
      return;
    }
    if (id === "heal" && p.hp === 100) {
      msg("Already at full health");
      return;
    }
    if (p.cash < cost) {
      msg("Insufficient cash");
      return;
    }
    p.cash -= cost;
    if (wearable) {
      if (!already) p.owned.push(id);
      if (o.shirt) p.shirt = o.shirt;else p.acc = o.acc;
    } else if (o.color) car.color = o.color;else if (o.model) {
      car = {
        ...W.point(98, 72, 160, 18),
        model: o.model,
        color: W.paints[1],
        a: 0,
        speed: 0,
        id: "dealer"
      };
      riding = true;
      Object.assign(p, {
        x: car.x,
        y: car.y,
        a: 0
      });
    } else if (id === "heal") p.hp = 100;else if (id === "blaster") p.gun = true;
    msg(o.name + (cost ? " · −$" + cost : ""));
    save();
    emit("purchase", place);
  }
  function travel(v) {
    if (race || mode !== "map" || !W.places.includes(v)) return;
    if (p.delivery) {
      msg("Drive the cargo to its destination, or abandon it from Pause");
      return;
    }
    const dest = {
      x: v.x - (v.route ? 48 : 0),
      y: v.y
    };
    Object.assign(p, dest);
    Object.assign(car, {
      x: dest.x,
      y: v.route ? v.y + 16 : Math.floor(v.y / W.B) * W.B + 19,
      speed: 0,
      a: 0
    });
    if (riding) Object.assign(p, {
      x: car.x,
      y: car.y
    });
    heat = 0;
    police = null;
    way = null;
    suppressed = null;
    Object.assign(camera, dest);
    setMode("play");
    ambient();
    refresh();
    save();
    msg(v.name);
  }
  function waypoint(v) {
    way = {
      name: v.name || "Waypoint",
      x: v.x,
      y: v.y
    };
    setMode("play");
    msg("Waypoint set · " + way.name);
  }
  function startRace(v) {
    if (race || mode !== "play" || p.delivery) return;
    const returnCar = riding ? null : car;
    if (returnCar) {
      car = {
        ...initialCar,
        x: v.x,
        y: v.y,
        id: "race-loaner",
        a: 0,
        color: "#c7975b"
      };
      riding = true;
    }
    car.speed = 0;
    Object.assign(p, {
      x: car.x,
      y: car.y,
      a: car.a
    });
    race = {
      venue: v,
      returnCar,
      phase: "intro",
      phaseTime: 0,
      gate: 0,
      time: 0,
      pace: {
        x: v.x,
        y: v.y,
        a: 0,
        model: "velo",
        color: "#70b3a9",
        gate: 0
      }
    };
    heat = 0;
    police = null;
    input.clear();
    emit("race", race);
  }
  function endRace() {
    suppressed = race.venue.id;
    if (race.returnCar) {
      Object.assign(p, spot(car));
      car = race.returnCar;
      riding = false;
    }
    race = null;
    car.speed = 0;
  }
  function finishRace(won) {
    const r = race;
    if (!r) return;
    if (won) {
      p.cash += r.venue.prize;
      p.records[r.venue.id] = Math.min(p.records[r.venue.id] || Infinity, r.time);
    }
    endRace();
    save();
    emit("result", {
      won,
      time: r.time,
      venue: r.venue
    });
    setMode("result");
  }
  function cancelRace() {
    if (race) {
      endRace();
      msg("Time trial abandoned");
      save();
    }
  }
  function doRace(dt) {
    if (!race) return;
    const r = race;
    r.phaseTime += dt;
    if (r.phase === "intro" && r.phaseTime >= 2.4) {
      r.phase = "count";
      r.phaseTime = 0;
    } else if (r.phase === "count" && r.phaseTime >= 3) {
      r.phase = "run";
      r.phaseTime = 0;
      msg("Go! Follow the checkpoint markers");
    } else if (r.phase === "run") {
      r.time += dt;
      const pace = r.pace,
        target = r.venue.route[pace.gate];
      if (target) {
        const dx = target.x - pace.x,
          dy = target.y - pace.y,
          d = Math.hypot(dx, dy),
          step = dt * 185;
        if (d <= step) {
          pace.x = target.x;
          pace.y = target.y;
          pace.gate++;
        } else {
          pace.a = Math.atan2(dy, dx);
          pace.x += dx / d * step;
          pace.y += dy / d * step;
        }
      }
      if (r.time > r.venue.limit) {
        finishRace(false);
        return;
      }
      if (W.distance(p, r.venue.route[r.gate]) < 40) {
        r.gate++;
        if (r.gate === r.venue.route.length) {
          finishRace(true);
          return;
        }
        emit("ping");
        msg("Checkpoint " + r.gate + " / " + r.venue.route.length);
      }
    }
  }
  function hurt(n) {
    if (contact > 0) return;
    contact = 1.25;
    p.hp = Math.max(0, p.hp - n);
    emit("hurt");
    if (p.hp <= 0) {
      if (race) cancelRace();
      riding = false;
      heat = 0;
      police = null;
      car.speed = 0;
      p.hp = 100;
      p.cash = Math.max(0, p.cash - 100);
      Object.assign(p, {
        x: W.byId.clinic.x,
        y: W.byId.clinic.y
      });
      Object.assign(camera, {
        x: p.x,
        y: p.y
      });
      save();
      msg("Palm Clinic · recovered · $100 fee");
    }
  }
  function drive(dt) {
    const m = W.models[car.model],
      gas = hold("w", "arrowup"),
      brake = hold("s", "arrowdown"),
      hand = hold(" ");
    const turn = Number(hold("d", "arrowright")) - Number(hold("a", "arrowleft"));
    let s = car.speed + (gas ? m.accel : 0) * dt - (brake ? car.speed > 0 ? 330 : 130 : 0) * dt;
    const drag = hand ? 350 : gas || brake ? 8 : 65;
    s = Math.sign(s) * Math.max(0, Math.abs(s) - drag * dt);
    const off = !W.roadAt(car.x, car.y),
      max = m.max * (off && car.model !== "mesa" ? .7 : 1);
    s = W.clamp(s, -112, max);
    car.a += turn * m.steer * W.clamp(Math.abs(s) / 72, 0, 1) * Math.sign(s) * (hand ? 1.45 : 1) * dt;
    const x = car.x + Math.cos(car.a) * s * dt,
      y = car.y + Math.sin(car.a) * s * dt;
    const nose = Math.sign(s) * 10;
    if (W.blocked(x, y, 7) || W.blocked(x + Math.cos(car.a) * nose, y + Math.sin(car.a) * nose, 6)) {
      car.speed = -s * .24;
      if (Math.abs(s) > 125) hurt(Math.round(Math.abs(s) / 24));
    } else {
      car.x = x;
      car.y = y;
      car.speed = s;
    }
    if (riding) Object.assign(p, {
      x: car.x,
      y: car.y,
      a: car.a,
      moving: false
    });
  }
  function walk(dt) {
    let dx = Number(hold("d", "arrowright")) - Number(hold("a", "arrowleft")),
      dy = Number(hold("s", "arrowdown")) - Number(hold("w", "arrowup"));
    const d = Math.hypot(dx, dy);
    p.moving = d > 0;
    if (!d) return;
    const step = dt * (hold("shift") ? 146 : 92);
    dx /= d;
    dy /= d;
    p.a = Math.atan2(dy, dx);
    if (!W.blocked(p.x + dx * step, p.y)) p.x += dx * step;
    if (!W.blocked(p.x, p.y + dy * step)) p.y += dy * step;
  }
  function ambient() {
    traffic = [];
    people = [];
    const ci = Math.floor(p.x / W.B),
      cj = Math.floor(p.y / W.B),
      period = World.cols * W.B;
    // A lane's traffic moves along the entire road. Derive only the nearby vehicles.
    for (let dir = 0; dir < 2; dir++) for (let lane = (dir ? ci : cj) - 2; lane <= (dir ? ci : cj) + 2; lane++) {
      if (lane < 1 || lane >= (dir ? W.cols : W.rows)) continue;
      for (const sign of [-1, 1]) {
        if (race) continue;
        const speed = 44 + W.hash(lane, dir, sign) * 30,
          gap = 390 + Math.floor(W.hash(lane, dir, 8) * 165);
        const off = elapsed * speed * sign + W.hash(lane, sign) * period;
        const axis = dir ? p.y : p.x,
          first = Math.floor((axis - off) / gap);
        for (let n = first - 2; n <= first + 2; n++) {
          const pos = off + n * gap,
            x = dir ? lane * W.B - sign * 14 : pos,
            y = dir ? pos : lane * W.B + sign * 14;
          if (x <= 0 || y <= 0 || x >= W.width || y >= W.height) continue;
          if (!(dir ? W.vroad(lane, Math.floor(y / W.B)) : W.hroad(Math.floor(x / W.B), lane))) continue;
          const id = "t" + [dir, lane, sign, n].join("_");
          if (id === car.id || spent.has(id)) continue;
          traffic.push({
            x,
            y,
            a: dir ? sign * Math.PI / 2 : sign > 0 ? 0 : Math.PI,
            color: W.paints[Math.floor(W.hash(lane, n, dir) * 6)],
            model: W.hash(n, lane) > .72 ? "mesa" : "comet",
            id,
            npc: true
          });
        }
      }
    }
    W.eachNear(p.x, p.y, 650, 500, t => {
      if (t.zone !== "city") return;
      for (let k = 0; k < 3; k++) {
        const sx = t.i * W.B + (k === 1 ? 39 : 160),
          sy = t.j * W.B + (k === 1 ? 160 : k === 2 ? 282 : 39);
        let stride = elapsed * (8 + k * 2);
        if (alarm && Math.hypot(sx - alarm.x, sy - alarm.y) < 310) {
          stride += Math.min(elapsed - alarm.time, 3) * 52;
        }
        const v = (stride + W.hash(t.i, t.j, k) * 400) % 400,
          dist = v < 200 ? v : 400 - v;
        people.push({
          x: t.i * W.B + (k === 1 ? 39 : 60 + dist),
          y: t.j * W.B + (k === 1 ? 60 + dist : k === 2 ? 282 : 39),
          a: (k === 1 ? Math.PI / 2 : 0) + (v > 200 ? Math.PI : 0),
          moving: true,
          shirt: W.paints[Math.floor(W.hash(t.i, t.j, k + 2) * 6)]
        });
      }
    });
  }
  function shoot(target) {
    if (mode !== "play" || !p.gun || riding || elapsed - lastShot < .27) return;
    if (target) p.a = Math.atan2(target.y - p.y, target.x - p.x);
    lastShot = elapsed;
    heat = Math.max(heat, 16);
    alarm = {
      x: p.x,
      y: p.y,
      time: elapsed
    };
    let length = 10;
    while (length < 135 && !W.blocked(p.x + Math.cos(p.a) * length, p.y + Math.sin(p.a) * length, 1)) length += 5;
    effects.push({
      x: p.x,
      y: p.y,
      a: p.a,
      length,
      life: .16
    });
    emit("shot");
  }
  function touchesTraffic(v) {
    const dx = p.x - v.x,
      dy = p.y - v.y,
      cs = Math.cos(v.a),
      sn = Math.sin(v.a);
    const along = dx * cs + dy * sn,
      across = dy * cs - dx * sn;
    return Math.abs(along) < (riding ? 24 : 15) && Math.abs(across) < (riding ? 12 : 9);
  }
  function patrol(dt) {
    if (heat <= 0) {
      police = null;
      return;
    }
    heat = Math.max(0, heat - dt);
    if (!police) police = {
      x: p.x - 175,
      y: p.y + 12,
      a: 0,
      model: "comet",
      color: "#c3c8bf"
    };
    const a = Math.atan2(p.y - police.y, p.x - police.x);
    police.a = a;
    const dx = Math.cos(a) * dt * 105,
      dy = Math.sin(a) * dt * 105;
    if (!W.blocked(police.x + dx, police.y, 7)) police.x += dx;
    if (!W.blocked(police.x, police.y + dy, 7)) police.y += dy;
    if (W.distance(p, police) < 20) {
      heat = 0;
      police = null;
      p.cash = Math.max(0, p.cash - 90);
      msg("Patrol fine · $90");
      save();
    }
  }
  let saveTime = 0;
  function tick(dt) {
    if (mode !== "play") return;
    elapsed += dt;
    clock += dt;
    contact = Math.max(0, contact - dt);
    if (!race || race.phase === "run") {
      if (riding) drive(dt);else walk(dt);
    }
    ambient();
    patrol(dt);
    if ((!race || race.phase === "run") && contact <= 0 && traffic.some(touchesTraffic)) {
      if (riding) {
        if (Math.abs(car.speed) > 105) {
          hurt(8);
          car.speed *= -.25;
        }
      } else hurt(6);
    }
    if (p.delivery && riding) {
      const dest = W.byId[p.delivery],
        order = offers.dispatch.find(o => o.id === p.delivery);
      if (!dest || !order) p.delivery = null;else if (W.distance(p, dest) < 46 && Math.abs(car.speed) < 55) {
        p.cash += order.reward;
        p.delivery = null;
        save();
        msg("Delivered · +$" + order.reward);
      }
    }
    refresh();
    if (nearPlace?.route && !race && nearPlace.id !== suppressed) startRace(nearPlace);
    doRace(dt);
    if (way && W.distance(p, way) < 40) {
      way = null;
      msg("Waypoint reached");
    }
    for (let i = effects.length - 1; i >= 0; i--) {
      effects[i].life -= dt;
      if (effects[i].life <= 0) effects.splice(i, 1);
    }
    const aim = {
      x: p.x,
      y: p.y
    };
    if (race?.phase === "intro") {
      const amount = Math.sin(Math.PI * Math.min(1, race.phaseTime / 2.4)) * .42,
        g = race.venue.route[0];
      aim.x += (g.x - p.x) * amount;
      aim.y += (g.y - p.y) * amount;
    } else if (riding) {
      aim.x += Math.cos(car.a) * car.speed * .2;
      aim.y += Math.sin(car.a) * car.speed * .2;
    }
    const k = 1 - Math.exp(-dt * 7);
    camera.x += (aim.x - camera.x) * k;
    camera.y += (aim.y - camera.y) * k;
    saveTime += dt;
    if (saveTime > 4) {
      save();
      saveTime = 0;
    }
  }
  function cancelDelivery() {
    if (p.delivery) {
      p.delivery = null;
      save();
      msg("Delivery abandoned");
    }
  }
  function rangeReward(hits) {
    if (mode !== "range") return;
    const prize = hits * 12;
    p.cash += prize;
    save();
    msg(hits + " hits · +$" + prize);
    setMode("play");
  }
  load();
  ambient();
  refresh();
  return {
    p,
    input,
    events,
    camera,
    offers,
    effects,
    spent,
    save,
    tick,
    setMode,
    enterExit,
    action,
    buy,
    travel,
    waypoint,
    cancelRace,
    cancelDelivery,
    shoot,
    rangeReward,
    get car() {
      return car;
    },
    get riding() {
      return riding;
    },
    get mode() {
      return mode;
    },
    get race() {
      return race;
    },
    get way() {
      return W.byId[p.delivery] || way;
    },
    get elapsed() {
      return elapsed;
    },
    get clock() {
      return clock;
    },
    get heat() {
      return heat;
    },
    get police() {
      return police;
    },
    get traffic() {
      return traffic;
    },
    get people() {
      return people;
    },
    get nearCar() {
      return nearCar;
    },
    get nearPlace() {
      return nearPlace;
    }
  };
})();
