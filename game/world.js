"use strict";

const World = (() => {
  const B = 320,
    cols = 192,
    rows = 144;
  const width = B * cols,
    height = B * rows;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function hash(x, y, k = 0) {
    let n = Math.imul(x + 123, 374761393) + Math.imul(y + 91, 668265263) + Math.imul(k, 69069);
    n = Math.imul(n ^ n >>> 13, 1274126177);
    return ((n ^ n >>> 16) >>> 0) / 4294967296;
  }
  const city = (x, y) => x >= 42 && x < 152 && y >= 30 && y < 114;
  const biome = (x, y) => city(x, y) ? "city" : x + y * .62 < 148 ? "forest" : "desert";
  const vroad = (x, y) => x % 6 === 0 || city(x, y) || city(x - 1, y);
  const hroad = (x, y) => y % 6 === 0 || city(x, y) || city(x, y - 1);
  function roadAt(x, y) {
    const i = Math.floor(x / B),
      j = Math.floor(y / B);
    return Math.abs(x - Math.round(x / B) * B) < 31 && vroad(Math.round(x / B), j) || Math.abs(y - Math.round(y / B) * B) < 31 && hroad(i, Math.round(y / B));
  }
  function district(x, y) {
    const i = Math.floor(x / B),
      j = Math.floor(y / B),
      zone = biome(i, j);
    if (zone === "forest") return "Pinewood Forest";
    if (zone === "desert") return "Redrock Desert";
    if (i > 122) return "East Foundry";
    if (j < 53) return "North Terrace";
    if (j > 91) return "Southbank";
    if (i < 71) return "Old West End";
    return "Palm District";
  }
  const point = (i, j, dx = 0, dy = 0) => ({
    x: i * B + dx,
    y: j * B + dy
  });
  const places = [{
    id: "motel",
    name: "Palm Motel",
    kind: "Landmark",
    icon: "bed",
    color: "#ffd67c",
    ...point(96, 72, 66, 35)
  }, {
    id: "strip",
    name: "Palm Strip Sprint",
    kind: "Time trial",
    icon: "flag",
    color: "#ffae61",
    ...point(97, 72, 90, 0),
    route: [point(99, 72), point(99, 70), point(97, 70), point(97, 72)],
    limit: 48,
    prize: 450
  }, {
    id: "threads",
    name: "Thread Supply",
    kind: "Clothes & accessories",
    icon: "shirt",
    color: "#f5a9aa",
    ...point(95, 72, 210, 38)
  }, {
    id: "paint",
    name: "Sunset Customs",
    kind: "Respray bay",
    icon: "spray",
    color: "#9edacc",
    ...point(96, 73, 95, 33)
  }, {
    id: "cars",
    name: "Vista Motors",
    kind: "Car dealership",
    icon: "car",
    color: "#9edacc",
    ...point(98, 72, 160, 38)
  }, {
    id: "range",
    name: "Tin Can Arms",
    kind: "Gun store & range",
    icon: "target",
    color: "#f5a9aa",
    ...point(95, 71, 90, 38)
  }, {
    id: "clinic",
    name: "Palm Clinic",
    kind: "Healthcare",
    icon: "health",
    color: "#aadaaf",
    ...point(94, 72, 120, 38)
  }, {
    id: "dispatch",
    name: "County Dispatch",
    kind: "Courier depot",
    icon: "box",
    color: "#ffd67c",
    ...point(97, 73, 110, 38)
  }, {
    id: "foundry",
    name: "East Foundry Yard",
    kind: "Steelworks",
    icon: "box",
    color: "#e6b991",
    ...point(138, 72, 120, 38)
  }, {
    id: "stadium",
    name: "Southbank Stadium",
    kind: "Athletics ground",
    icon: "flag",
    color: "#cbda9a",
    ...point(90, 102, 120, 38)
  }, {
    id: "drivein",
    name: "Starlite Drive-In",
    kind: "Outdoor cinema",
    icon: "bed",
    color: "#efb3a4",
    ...point(54, 78, 120, 38)
  }, {
    id: "gardens",
    name: "Terrace Gardens",
    kind: "Botanical gardens",
    icon: "pin",
    color: "#bcdb93",
    ...point(102, 42, 120, 38)
  }, {
    id: "sawmill",
    name: "Pinewood Sawmill",
    kind: "Freight stop",
    icon: "box",
    color: "#b2d6a3",
    ...point(36, 24, 130, 39)
  }, {
    id: "station",
    name: "Redrock Fuel",
    kind: "Freight stop",
    icon: "box",
    color: "#f4ca8d",
    ...point(174, 108, 130, 39)
  }, {
    id: "pines",
    name: "Pinewood Run",
    kind: "Forest time trial",
    icon: "flag",
    color: "#ffae61",
    ...point(30, 24, 90, 0),
    route: [point(36, 24), point(36, 18), point(30, 18), point(30, 24)],
    limit: 83,
    prize: 850
  }, {
    id: "dunes",
    name: "Redrock Rally",
    kind: "Desert time trial",
    icon: "flag",
    color: "#ffae61",
    ...point(168, 108, 90, 0),
    route: [point(174, 108), point(174, 114), point(168, 114), point(168, 108)],
    limit: 83,
    prize: 900
  }];
  const byId = Object.fromEntries(places.map(p => [p.id, p]));
  const landmark = new Map(places.filter(p => !p.route).map(p => [Math.floor(p.x / B) + "," + Math.floor(p.y / B), p.id]));
  const models = {
    comet: {
      name: "Comet GT",
      max: 405,
      accel: 166,
      steer: 2.8
    },
    mesa: {
      name: "Mesa 4×4",
      max: 330,
      accel: 152,
      steer: 2.65
    },
    velo: {
      name: "Velo RS",
      max: 490,
      accel: 202,
      steer: 3.05
    }
  };
  const paints = ["#db7053", "#69aaa2", "#edc668", "#7495ac", "#e5d9ba", "#ab6471"];
  const cache = new Map();
  function block(i, j) {
    const key = i + "," + j;
    if (cache.has(key)) return cache.get(key);
    const zone = biome(i, j),
      rnd = k => hash(i, j, k),
      special = landmark.get(key);
    const buildings = [],
      trees = [],
      cars = [];
    let type = "wild";
    if (zone === "city") {
      const n = rnd(0),
        area = district(i * B, j * B);
      const localStyle = area === "East Foundry" ? "warehouse" : area === "North Terrace" ? "villas" : area === "Southbank" ? "park" : area === "Old West End" ? "shops" : "apartments";
      type = special || (n < .35 ? localStyle : n < .44 ? "shops" : n < .64 ? "warehouse" : n < .78 ? "park" : n < .91 ? "villas" : "motel");
      const box = (x, y, w, h, style) => buildings.push({
        x,
        y,
        w,
        h,
        style
      });
      if (type === "foundry") {
        box(60, 65, 112, 88, "foundry");
        box(195, 78, 56, 156, "shed");
      } else if (type === "stadium") {
        box(65, 63, 185, 25, "stand");
        box(65, 227, 185, 24, "stand");
      } else if (type === "drivein") {
        box(66, 72, 179, 21, "screen");
        box(65, 220, 54, 27, "shed");
      } else if (type === "gardens") {
        box(90, 65, 122, 42, "glass");
      } else if (type === "motel") {
        box(56, 65, 124, 67, "motel");
        box(56, 144, 50, 101, "rooms");
      } else if (type === "apartments") {
        box(56, 60, 92, 134, "tower");
        box(171, 97, 87, 108, "tower");
      } else if (type === "villas") {
        box(57, 64, 78, 64, "villa");
        box(178, 68, 77, 63, "villa");
        box(66, 188, 78, 66, "villa");
        box(178, 180, 78, 68, "villa");
      } else if (type === "park") {/* Open lawns and paths. */} else if (type === "shops") {
        box(58, 66, 189, 73, "shops");
        box(91, 180, 125, 67, "warehouse");
      } else {
        box(57, 67, 184, 99, type);
        if (!special) box(78, 195, 100, 51, "shed");
      }
      for (let k = 0; k < (type === "park" ? 13 : 4); k++) {
        const x = type === "park" ? 68 + rnd(30 + k) * 184 : [49, 262, 263, 148][k];
        const y = type === "park" ? 70 + rnd(50 + k) * 180 : [166, 82, 234, 267][k];
        trees.push({
          x,
          y,
          s: 10 + rnd(80 + k) * 5,
          t: type === "park" && k % 2 ? "round" : "palm"
        });
      }
      if (special !== "motel" && rnd(17) > .18) cars.push({
        x: i * B + 140,
        y: j * B + 22,
        a: 0,
        model: rnd(19) > .6 ? "mesa" : "comet",
        color: paints[Math.floor(rnd(20) * 6)],
        id: key
      });
    } else {
      if (special) {
        type = special;
        buildings.push({
          x: 65,
          y: 90,
          w: 143,
          h: 76,
          style: special
        });
      }
      for (let k = 0; k < (zone === "forest" ? 32 : 9); k++) {
        const x = 12 + rnd(20 + k) * 296,
          y = 12 + rnd(70 + k) * 296;
        if (special && x < 260 && y < 220) continue;
        if (roadAt(i * B + x, j * B + y) || roadAt(i * B + x + 15, j * B + y + 15) || roadAt(i * B + x - 15, j * B + y - 15)) continue;
        trees.push({
          x,
          y,
          s: 9 + rnd(130 + k) * 12,
          t: zone === "forest" ? "pine" : k % 3 ? "cactus" : "rock"
        });
      }
    }
    const tile = {
      i,
      j,
      zone,
      type,
      buildings,
      trees,
      cars
    };
    if (cache.size > 500) cache.delete(cache.keys().next().value);
    cache.set(key, tile);
    return tile;
  }
  function blocked(x, y, r = 5) {
    if (x < r || y < r || x > width - r || y > height - r) return true;
    const i = Math.floor(x / B),
      j = Math.floor(y / B),
      t = block(i, j),
      lx = x - i * B,
      ly = y - j * B;
    return t.buildings.some(b => lx > b.x - r && lx < b.x + b.w + r && ly > b.y - r && ly < b.y + b.h + r) || t.trees.some(v => Math.hypot(lx - v.x, ly - v.y) < r + 3) || t.type === "motel" && lx > 163 - r && lx < 231 + r && ly > 165 - r && ly < 210 + r;
  }
  function eachNear(x, y, rx, ry, fn) {
    for (let j = Math.max(0, Math.floor((y - ry) / B)); j <= Math.min(rows - 1, Math.floor((y + ry) / B)); j++) for (let i = Math.max(0, Math.floor((x - rx) / B)); i <= Math.min(cols - 1, Math.floor((x + rx) / B)); i++) fn(block(i, j));
  }
  return {
    B,
    cols,
    rows,
    width,
    height,
    clamp,
    distance,
    hash,
    city,
    biome,
    vroad,
    hroad,
    roadAt,
    district,
    point,
    places,
    byId,
    models,
    paints,
    block,
    blocked,
    eachNear
  };
})();
