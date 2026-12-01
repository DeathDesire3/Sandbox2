"use strict";

/* Sundown County world model.
   Pure data + geometry: no DOM, so the simulation can run in Node tests.
   Coordinates: world units. A block is B units square; road lines sit on block boundaries. */
const World = (() => {
  const B = 320, cols = 256, rows = 192;
  const width = B * cols, height = B * rows;
  const SIDEWALK = 16, HW = [0, 30, 46];
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const mod = (a, n) => ((a % n) + n) % n;
  function hash(x, y, k = 0) {
    let n = Math.imul(x + 123, 374761393) + Math.imul(y + 91, 668265263) + Math.imul(k, 69069);
    n = Math.imul(n ^ n >>> 13, 1274126177);
    return ((n ^ n >>> 16) >>> 0) / 4294967296;
  }
  const pick = (arr, r) => arr[Math.min(arr.length - 1, Math.floor(r * arr.length))];

  // ---------------------------------------------------------------- regions
  const CITY = { x0: 70, y0: 40, x1: 190, y1: 168 };
  const TOWNS = [
    { id: "pinecrest", name: "Pinecrest", x0: 14, y0: 60, x1: 24, y1: 70, biome: "forest" },
    { id: "dustwater", name: "Dustwater", x0: 208, y0: 92, x1: 218, y1: 102, biome: "desert" }
  ];
  const AIRPORT = { x0: 198, y0: 40, x1: 230, y1: 56 };
  const inRect = (r, i, j) => i >= r.x0 && i < r.x1 && j >= r.y0 && j < r.y1;
  const townAt = (i, j) => TOWNS.find(t => inRect(t, i, j));

  // ---------------------------------------------------------------- water
  const riverX = y => B * (152 + 5 * Math.sin(y / B * .045) + 2 * Math.sin(y / B * .12 + 1.3));
  const RIVER = 250;
  const coastY = x => B * (173.6 + 1.2 * Math.sin(x / B * .05) + .7 * Math.sin(x / B * .17 + 2));
  const LAKE = { x: 30 * B, y: 30 * B, r: 4.2 * B };
  const PIERS = [{ x0: 132.25 * B, x1: 132.75 * B, y0: 169.2 * B, y1: 179 * B }];
  const onPier = (x, y) => PIERS.some(p => x > p.x0 && x < p.x1 && y > p.y0 && y < p.y1);
  const lakeR = a => LAKE.r * (1 + .12 * Math.sin(a * 3) + .07 * Math.sin(a * 5 + 1));
  function inLake(x, y) {
    const dx = x - LAKE.x, dy = y - LAKE.y, d = Math.hypot(dx, dy);
    return d < LAKE.r * 1.2 && d < lakeR(Math.atan2(dy, dx));
  }
  const inRiver = (x, y) => Math.abs(x - riverX(y)) < RIVER + 14 * Math.sin(y * .004);
  const ocean = (x, y) => y > coastY(x) && !onPier(x, y);
  function water(x, y) {
    if (onPier(x, y)) return false;
    return y > coastY(x) || inRiver(x, y) || inLake(x, y);
  }

  const wild = (i, j) => i + j * .55 + 7 * Math.sin(j * .09) + 5 * Math.sin(i * .07 + 1) < 150 ? "forest" : "desert";
  function region(i, j) {
    if (i < 0 || j < 0 || i >= cols || j >= rows) return "ocean";
    const cx = (i + .5) * B, cy = (j + .5) * B;
    if (cy > coastY(cx) + 140) return "ocean";
    if (inRect(CITY, i, j)) return "city";
    if (townAt(i, j)) return "town";
    if (inRect(AIRPORT, i, j)) return "airport";
    if ((i >= CITY.x0 && i < CITY.x1 && j >= CITY.y1) || cy > coastY(cx) - 2.2 * B) return "beach";
    return wild(i, j);
  }
  const urban = r => r === "city" || r === "town";

  // ---------------------------------------------------------------- districts
  const DISTRICTS = {
    terrace: { id: "terrace", name: "North Terrace", plaza: "#c9c2a6", w: { villa: 5, houses: 4, park: 2, apartments: 1 }, big: ["mansion", "park2", "mansion"] },
    westend: { id: "westend", name: "Old West End", plaza: "#c4b9a0", w: { shops: 4, houses: 3, warehouse: 2, apartments: 2, parking: 1, gas: 1 }, big: ["mall", "park2", "parking2"] },
    midtown: { id: "midtown", name: "Midtown", plaza: "#c3bfae", w: { apartments: 4, office: 4, shops: 2, parking: 2, park: 1, gas: 1 }, big: ["mall", "park2", "plaza2"] },
    downtown: { id: "downtown", name: "Downtown", plaza: "#c9c6b8", w: { tower: 9, office: 3, parking: 1, park: 1 }, big: ["plaza2", "plaza2", "park2"] },
    palm: { id: "palm", name: "Palm District", plaza: "#c7bda6", w: { motel: 3, shops: 3, apartments: 3, parking: 2, houses: 2, gas: 1, park: 1 }, big: ["park2", "mall", "parking2"] },
    southbank: { id: "southbank", name: "Southbank", plaza: "#d3c7a5", w: { hotel: 4, shops: 2, apartments: 2, park: 1, parking: 2 }, big: ["hotel2", "park2"] },
    foundry: { id: "foundry", name: "East Foundry", plaza: "#b9b29f", w: { warehouse: 5, containers: 3, parking: 1, gas: 1, factory: 2 }, big: ["factory2", "containers2", "factory2"] }
  };
  function cityDistrict(i, j) {
    if (i + .5 > riverX((j + .5) * B) / B) return DISTRICTS.foundry;
    if (j >= 146) return DISTRICTS.southbank;
    if (i >= 112 && i < 144 && j >= 76 && j < 112) return DISTRICTS.downtown;
    if (j < 72) return DISTRICTS.terrace;
    if (i < 96) return DISTRICTS.westend;
    if (j < 112) return DISTRICTS.midtown;
    return DISTRICTS.palm;
  }

  // ---------------------------------------------------------------- venues
  const V = (id, name, kind, service, icon, color, i, j, extra = {}) => ({ id, name, kind, service, icon, color, i, j, span: 1, ...extra });
  const places = [
    V("motel", "Palm Motel", "Safehouse", "safehouse", "bed", "#ffd67c", 99, 127, { price: 0 }),
    V("threads", "Thread Supply", "Clothes & accessories", "clothes", "shirt", "#f5a9aa", 97, 127, { tier: "budget" }),
    V("paint", "Sunset Customs", "Respray & mods", "spray", "spray", "#9edacc", 101, 127),
    V("range", "Tin Can Arms", "Gun store & range", "guns", "target", "#f5a9aa", 103, 127, { range: true }),
    V("burger", "Burger Shack", "Food", "food", "food", "#ffc27a", 105, 127),
    V("cars", "Vista Motors", "Car dealer", "dealer", "car", "#9edacc", 97, 135, { tier: "budget" }),
    V("hospital", "St. Clare Hospital", "Hospital", "hospital", "health", "#aadaaf", 100, 134, { span: 2 }),
    V("mart", "Corner Mart", "Convenience store", "mart", "bag", "#ffd67c", 103, 135),
    V("precinct", "Central Precinct", "Police station", "police", "badge", "#9cc0e6", 121, 95),
    V("vale", "Maison Vale", "Designer clothes", "clothes", "shirt", "#e9b6d8", 129, 95, { tier: "lux" }),
    V("loft", "Downtown Loft", "Property", "property", "home", "#ffd67c", 136, 103, { price: 60000 }),
    V("tower", "Sundown Tower", "Landmark", "landmark", "pin", "#cfd8e6", 126, 86, { span: 2 }),
    V("apex", "Apex Autohaus", "Luxury cars", "dealer", "car", "#e9b6d8", 108, 63, { tier: "lux" }),
    V("villa", "Terrace Villa", "Property", "property", "home", "#ffd67c", 90, 51, { price: 35000 }),
    V("gardens", "Terrace Gardens", "Botanical gardens", "landmark", "pin", "#bcdb93", 102, 50, { span: 2 }),
    V("stadium", "Westfield Stadium", "Stadium", "landmark", "flag", "#cbda9a", 84, 100, { span: 2 }),
    V("drivein", "Starlite Drive-In", "Outdoor cinema", "landmark", "star", "#efb3a4", 72, 140, { span: 2 }),
    V("westmart", "West End Mart", "Convenience store", "mart", "bag", "#ffd67c", 81, 119),
    V("dispatch", "County Dispatch", "Freight depot", "dispatch", "box", "#ffd67c", 168, 87),
    V("riverspray", "Riverside Respray", "Respray & mods", "spray", "spray", "#9edacc", 170, 111),
    V("harbor", "Harbor Arms", "Gun store", "guns", "target", "#f5a9aa", 176, 131),
    V("yard", "East Foundry Yard", "Steelworks", "landmark", "box", "#e6b991", 180, 94, { span: 2 }),
    V("tacos", "Taco Loco", "Food", "food", "food", "#ffc27a", 172, 103),
    V("beachhouse", "Beach House", "Property", "property", "home", "#ffd67c", 120, 167, { price: 45000 }),
    V("pier", "Sundown Pier", "Boardwalk & wheel", "landmark", "pin", "#efb3a4", 132, 170, { noLot: true, mx: 132.5 * B, my: 171.2 * B }),
    V("pinepaint", "Pinecrest Paint", "Respray & mods", "spray", "spray", "#9edacc", 17, 64),
    V("pineclinic", "Pinecrest Clinic", "Clinic", "hospital", "health", "#aadaaf", 19, 64),
    V("cabin", "Forest Cabin", "Property", "property", "home", "#ffd67c", 21, 64, { price: 12000 }),
    V("pinemart", "Pinecrest General", "Convenience store", "mart", "bag", "#ffd67c", 16, 67),
    V("dusttrucks", "Dustwater Trucks", "Off-road dealer", "dealer", "car", "#e6b991", 210, 96, { tier: "offroad" }),
    V("desertarms", "Desert Arms", "Gun store", "guns", "target", "#f5a9aa", 212, 96),
    V("dustspray", "Dustwater Spray", "Respray & mods", "spray", "spray", "#9edacc", 214, 96),
    V("dustclinic", "Dustwater Clinic", "Clinic", "hospital", "health", "#aadaaf", 216, 96),
    V("diner", "Dustwater Diner", "Food", "food", "food", "#ffc27a", 212, 99),
    V("ranch", "Desert Ranch", "Property", "property", "home", "#ffd67c", 222, 103, { price: 20000 }),
    V("sawmill", "Pinewood Sawmill", "Freight stop", "landmark", "box", "#b2d6a3", 36, 23),
    V("lodge", "Mirror Lake Lodge", "Lakeside lodge", "landmark", "pin", "#b2d6a3", 29, 23),
    V("fuel", "Redrock Fuel", "Gas & freight stop", "landmark", "fuel", "#f4ca8d", 200, 103),
    V("airfield", "Redrock Airfield", "Airport", "landmark", "plane", "#cfd8e6", 213, 47, { noLot: true, mx: 213.5 * B, my: 46.4 * B })
  ];
  const byId = Object.fromEntries(places.map(p => [p.id, p]));
  const venueBlock = new Map();
  for (const v of places) if (!v.noLot) for (let a = 0; a < v.span; a++) for (let b = 0; b < v.span; b++) venueBlock.set((v.i + a) + "," + (v.j + b), v);

  // ---------------------------------------------------------------- superblocks
  const CW = (CITY.x1 - CITY.x0) >> 1, CH = (CITY.y1 - CITY.y0) >> 1;
  const mergeMemo = new Int8Array(CW * CH).fill(-1);
  function merged(cx, cy) {
    if (cx < 0 || cy < 0 || cx >= CW || cy >= CH) return false;
    const k = cy * CW + cx;
    if (mergeMemo[k] >= 0) return mergeMemo[k] === 1;
    const i = CITY.x0 + 2 * cx, j = CITY.y0 + 2 * cy;
    let res, venue = null;
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) venue = venue || venueBlock.get((i + a) + "," + (j + b));
    if (venue) res = venue.span === 2 && venue.i === i && venue.j === j;
    else {
      const d = cityDistrict(i, j).id;
      const p = d === "downtown" ? .3 : d === "terrace" || d === "foundry" ? .3 : .17;
      res = hash(cx, cy, 77) < p;
    }
    mergeMemo[k] = res ? 1 : 0;
    return res;
  }

  // ---------------------------------------------------------------- roads
  function rawV(i, j) { // vertical segment x=i*B, from node (i,j) to (i,j+1)
    if (i <= 0 || i >= cols || j < 0 || j >= rows) return 0;
    if (i >= CITY.x0 && i <= CITY.x1 && j >= CITY.y0 && j < CITY.y1) {
      const o = i - CITY.x0;
      if (o % 8 === 0) return 2;
      if (o % 2 === 1 && merged((o - 1) >> 1, (j - CITY.y0) >> 1)) return 0;
      return 1;
    }
    for (const t of TOWNS) if (i >= t.x0 && i <= t.x1 && j >= t.y0 && j < t.y1) return 1;
    if (i > AIRPORT.x0 && i < AIRPORT.x1 && j >= AIRPORT.y0 && j < AIRPORT.y1) return 0;
    if (mod(i - CITY.x0, 16) === 0) return mod(i - CITY.x0, 32) === 0 ? 2 : 1;
    return 0;
  }
  function rawH(i, j) { // horizontal segment y=j*B, from node (i,j) to (i+1,j)
    if (j <= 0 || j >= rows || i < 0 || i >= cols) return 0;
    if (j >= CITY.y0 && j <= CITY.y1 && i >= CITY.x0 && i < CITY.x1) {
      const o = j - CITY.y0;
      if (o % 8 === 0) return 2;
      if (o % 2 === 1 && merged((i - CITY.x0) >> 1, (o - 1) >> 1)) return 0;
      return 1;
    }
    for (const t of TOWNS) if (j >= t.y0 && j <= t.y1 && i >= t.x0 && i < t.x1) return 1;
    if (j > AIRPORT.y0 && j < AIRPORT.y1 && i >= AIRPORT.x0 && i < AIRPORT.x1) return 0;
    if (mod(j - CITY.y0, 16) === 0) return mod(j - CITY.y0, 32) === 0 ? 2 : 1;
    return 0;
  }
  function nearWater(x0, y0, x1, y1) { // cheap bounding test before sampling
    const m = 420;
    if (Math.max(y0, y1) > Math.min(coastY(x0), coastY(x1)) - m) return true;
    for (const y of [y0, (y0 + y1) / 2, y1]) { const rx = riverX(y); if (rx > Math.min(x0, x1) - RIVER - m && rx < Math.max(x0, x1) + RIVER + m) return true; }
    return Math.hypot((x0 + x1) / 2 - LAKE.x, (y0 + y1) / 2 - LAKE.y) < LAKE.r * 1.25 + m + B;
  }
  const vMemo = new Int8Array((cols + 1) * (rows + 1)).fill(-1), hMemo = new Int8Array((cols + 1) * (rows + 1)).fill(-1);
  function vroad(i, j) {
    if (i < 0 || j < 0 || i > cols || j > rows) return 0;
    const k = j * (cols + 1) + i;
    if (vMemo[k] >= 0) return vMemo[k];
    let c = rawV(i, j);
    if (c && nearWater(i * B, j * B, i * B, (j + 1) * B)) {
      const x = i * B, m = HW[c] + 8;
      for (let y = j * B - m; y <= (j + 1) * B + m; y += 24) if (water(x - m, y) || water(x + m, y) || water(x, y)) { c = 0; break; }
    }
    vMemo[k] = c;
    return c;
  }
  function hroad(i, j) {
    if (i < 0 || j < 0 || i > cols || j > rows) return 0;
    const k = j * (cols + 1) + i;
    if (hMemo[k] >= 0) return hMemo[k];
    let c = rawH(i, j);
    if (c && nearWater(i * B, j * B, (i + 1) * B, j * B)) {
      const y = j * B, m = HW[c] + 8;
      for (let x = i * B - m; x <= (i + 1) * B + m; x += 24) {
        for (const yy of [y - m, y, y + m]) {
          if (inLake(x, yy) || y + m > coastY(x) - 20) { c = 0; break; }
          if (inRiver(x, yy) && c === 1) { c = 0; break; }
        }
        if (!c) break;
      }
    }
    hMemo[k] = c;
    return c;
  }
  const bridge = (i, j) => {
    const c = hroad(i, j);
    if (c !== 2) return false;
    for (let x = i * B; x <= (i + 1) * B; x += 32) if (inRiver(x, j * B)) return true;
    return false;
  };
  // edge from node (i,j) in direction d (0 E, 1 S, 2 W, 3 N)
  const edge = (i, j, d) => d === 0 ? hroad(i, j) : d === 1 ? vroad(i, j) : d === 2 ? hroad(i - 1, j) : vroad(i, j - 1);
  const nodeClass = (i, j) => Math.max(hroad(i, j), hroad(i - 1, j), vroad(i, j), vroad(i, j - 1));
  const nodeHW = (i, j) => HW[nodeClass(i, j)];
  const branches = (i, j) => (edge(i, j, 0) ? 1 : 0) + (edge(i, j, 1) ? 1 : 0) + (edge(i, j, 2) ? 1 : 0) + (edge(i, j, 3) ? 1 : 0);
  const crossHW = (i, j, d) => HW[Math.max(edge(i, j, (d + 1) % 4), edge(i, j, (d + 3) % 4))] || 0;
  function roadAt(x, y, m = 0) {
    const i = Math.round(x / B), j = Math.floor(y / B);
    let c = vroad(i, j);
    if (c && Math.abs(x - i * B) < HW[c] + m) return c;
    const jj = Math.round(y / B), ii = Math.floor(x / B);
    c = hroad(ii, jj);
    if (c && Math.abs(y - jj * B) < HW[c] + m) return c;
    const h = nodeHW(i, jj);
    if (h && Math.abs(x - i * B) < h + m && Math.abs(y - jj * B) < h + m) return 1;
    return 0;
  }
  function sidewalkAt(x, y) {
    if (!urban(region(Math.floor(x / B), Math.floor(y / B)))) return false;
    return !roadAt(x, y) && roadAt(x, y, SIDEWALK) > 0;
  }
  function surface(x, y) {
    if (roadAt(x, y)) return "road";
    const i = Math.floor(x / B), j = Math.floor(y / B), r = region(i, j);
    if (r === "airport") return "road";
    if (onPier(x, y)) return "road";
    if (urban(r)) return "pave";
    if (r === "beach") return "sand";
    if (r === "desert") return "sand";
    return "grass";
  }
  const laneOffset = (c, lane) => c === 2 ? (lane ? 34 : 12) : 15;

  // ---------------------------------------------------------------- names
  const AVE_V = ["Westgate Blvd", "Alder Ave", "Birch Ave", "Cedar Ave", "Dune Ave", "Elm Ave", "Fig Ave", "Grove Ave", "Holly Ave", "Iris Ave", "Juniper Ave", "Kingsway", "Laurel Ave", "Mesa Ave", "Navy Ave", "Eastgate Blvd"];
  const AVE_H = ["Ridge Road", "Terrace Ave", "Crown Ave", "Hillcrest Ave", "Grand Ave", "Union Ave", "Market St", "Commerce Ave", "Central Ave", "Mission Ave", "Harbor Ave", "Palm Boulevard", "Sunset Ave", "Marina Ave", "Seaview Ave", "Coral Ave", "Ocean Drive"];
  const ST_V = ["Ashby", "Bowery", "Carver", "Delmar", "Ellis", "Fulton", "Garnet", "Hayes", "Irving", "Jasper", "Kearny", "Larkin", "Mason", "Noriega", "Ortega", "Pacheco", "Quintara", "Rivera", "Steiner", "Taraval", "Ulloa", "Vicente", "Wawona", "Yorba"];
  const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
  function streetName(x, y) {
    const i = Math.round(x / B), j = Math.round(y / B), fi = Math.floor(x / B), fj = Math.floor(y / B);
    const dv = Math.abs(x - i * B), dh = Math.abs(y - j * B);
    const vc = vroad(i, fj), hc = hroad(fi, j);
    const useV = vc && dv < HW[vc] + SIDEWALK && (!hc || dv < dh);
    const useH = hc && dh < HW[hc] + SIDEWALK;
    const town = townAt(fi, fj);
    if (useV) {
      if (town) return i === Math.round((town.x0 + town.x1) / 2) ? "Main Street" : ST_V[mod(i, ST_V.length)] + " Road";
      if (i >= CITY.x0 && i <= CITY.x1 && fj >= CITY.y0 && fj < CITY.y1) return (i - CITY.x0) % 8 === 0 ? AVE_V[(i - CITY.x0) / 8] : ST_V[mod(i - CITY.x0, ST_V.length)] + " Street";
      return vc === 2 ? "Route " + (1 + mod(i - CITY.x0, 256) / 32 * 2 | 0) : "County Road " + (100 + (i >> 4));
    }
    if (useH) {
      if (town) return town.name + " " + ord(1 + j - town.y0) + " St";
      if (j >= CITY.y0 && j <= CITY.y1 && fi >= CITY.x0 && fi < CITY.x1) return (j - CITY.y0) % 8 === 0 ? AVE_H[(j - CITY.y0) / 8] : ord(1 + j - CITY.y0) + " Street";
      return hc === 2 ? "Highway " + (10 + mod(j - CITY.y0, 192) / 32 * 10) : "County Road " + (200 + (j >> 4));
    }
    return null;
  }
  function district(x, y) {
    const i = Math.floor(x / B), j = Math.floor(y / B), r = region(i, j);
    if (onPier(x, y)) return "Sundown Pier";
    if (water(x, y)) return ocean(x, y) ? "Sundown Bay" : inLake(x, y) ? "Mirror Lake" : "Sundown River";
    if (r === "beach") return i >= CITY.x0 && i < CITY.x1 ? "Southbank Beach" : "Sundown Coast";
    if (r === "town") return townAt(i, j).name;
    if (r === "airport") return "Redrock Airfield";
    if (r === "forest") return "Pinewood Forest";
    if (r === "desert") return "Redrock Desert";
    if (r === "ocean") return "Sundown Bay";
    return cityDistrict(i, j).name;
  }
  function area(x, y) { // broad area for HUD eyebrow
    const r = region(Math.floor(x / B), Math.floor(y / B));
    return r === "forest" ? "WESTERN HIGHLANDS" : r === "desert" || r === "airport" ? "EASTERN BADLANDS" : r === "town" ? "COUNTY TOWN" : "PALM CITY";
  }

  // ---------------------------------------------------------------- stunts, packages, pickups
  const STUNTS = [
    { id: "s1", x: 204 * B, y: 48.2 * B, a: 0, name: "Runway Rocket" },
    { id: "s2", x: 224 * B, y: 53.4 * B, a: Math.PI, name: "Hangar Hop" },
    { id: "s3", x: 226 * B, y: 72 * B + 190, a: 0, name: "Mesa Leap" },
    { id: "s4", x: 240 * B, y: 88 * B + 190, a: Math.PI, name: "Badlands Bounce" },
    { id: "s5", x: 230 * B + 190, y: 124 * B, a: -Math.PI / 2, name: "Coyote Canyon" },
    { id: "s6", x: 50 * B, y: 40 * B + 190, a: Math.PI, name: "Timberline Launch" },
    { id: "s7", x: 110 * B, y: 170.6 * B, a: 0, name: "Boardwalk Bash" },
    { id: "s8", x: 192 * B + 160, y: 120 * B + 190, a: 0, name: "County Line Kicker" }
  ];
  const stuntNear = (i, j) => STUNTS.filter(s => Math.abs(s.x - (i + .5) * B) < B * 1.6 && Math.abs(s.y - (j + .5) * B) < B * 1.6);

  function spotNear(i, j, k) { // a sidewalk/shoulder spot by a road node
    if (!nodeClass(i, j)) return null;
    const h = nodeHW(i, j) + 10, sx = hash(i, j, k) > .5 ? 1 : -1, sy = hash(i, j, k + 1) > .5 ? 1 : -1;
    const p = { x: i * B + sx * h, y: j * B + sy * h };
    return water(p.x, p.y) ? null : p;
  }
  const packages = [];
  for (let k = 0; packages.length < 50 && k < 3000; k++) {
    const i = 2 + Math.floor(hash(k, 3, 11) * (cols - 4)), j = 2 + Math.floor(hash(k, 5, 13) * (rows - 4));
    const p = spotNear(i, j, k * 3);
    if (!p || packages.some(q => Math.abs(q.x - p.x) + Math.abs(q.y - p.y) < 30 * B)) continue;
    packages.push({ id: "pkg" + packages.length, ...p });
  }
  const PICKUP_KINDS = ["health", "armor", "pistol", "smg", "shotgun", "health", "cash", "rifle", "grenade", "armor"];
  const pickups = [];
  for (let k = 0; pickups.length < 70 && k < 4000; k++) {
    const i = 2 + Math.floor(hash(k, 7, 21) * (cols - 4)), j = 2 + Math.floor(hash(k, 9, 23) * (rows - 4));
    const r = region(i, j), urb = urban(r);
    if (!urb && hash(k, 1, 5) > .3) continue;
    const p = spotNear(i, j, k * 5 + 1);
    if (!p || pickups.some(q => Math.abs(q.x - p.x) + Math.abs(q.y - p.y) < 6 * B)) continue;
    pickups.push({ id: "pu" + pickups.length, kind: pick(PICKUP_KINDS, hash(k, 2, 9)), ...p });
  }

  // ---------------------------------------------------------------- lots
  const PR = { pine: 7, oak: 8, palm: 4, bush: 0, cactus: 4, rock: 8, lamp: 2, bench: 0, hydrant: 2, bin: 3, umbrella: 0, towel: 0, planter: 6, fountain: 26, chimney: 9, pump: 4, plane: 34, tower: 0, wheel: 40, crane: 0, net: 0, stump: 3, log: 5, tent: 9 };
  const lotCache = new Map();
  function lotOrigin(i, j) {
    if (inRect(CITY, i, j)) {
      const cx = (i - CITY.x0) >> 1, cy = (j - CITY.y0) >> 1;
      if (merged(cx, cy)) return [CITY.x0 + 2 * cx, CITY.y0 + 2 * cy, 2];
    }
    return [i, j, 1];
  }
  function lot(i, j) {
    i = clamp(i, 0, cols - 1);
    j = clamp(j, 0, rows - 1);
    const [ox, oy, s] = lotOrigin(i, j), key = ox + "," + oy;
    let L = lotCache.get(key);
    if (L) return L;
    L = makeLot(ox, oy, s, key);
    if (lotCache.size > 3000) lotCache.delete(lotCache.keys().next().value);
    lotCache.set(key, L);
    return L;
  }
  const CARPOOL = ["pico", "meridian", "meridian", "mesa", "comet", "stallion", "rancher", "boxvan", "pico", "meridian"];
  const PAINT = ["#db7053", "#69aaa2", "#edc668", "#7495ac", "#e5d9ba", "#ab6471", "#4c5a63", "#b9c2c4", "#3f6b4f", "#d9a05b", "#2f3b52", "#e8e4dc"];
  function makeLot(ox, oy, s, key) {
    const L = { key, i: ox, j: oy, s, x: ox * B, y: oy * B, size: s * B, region: region(ox, oy), type: "wild", district: null, venue: venueBlock.get(key) || null, buildings: [], props: [], ground: [], parked: [], ramps: [] };
    let seed = 0;
    const r = () => hash(ox, oy, 1000 + seed++);
    const urb = urban(L.region);
    const edgeHW = side => {
      let c = 0;
      for (let k = 0; k < s; k++) c = Math.max(c, side === "n" ? hroad(ox + k, oy) : side === "s" ? hroad(ox + k, oy + s) : side === "w" ? vroad(ox, oy + k) : vroad(ox + s, oy + k));
      return c ? HW[c] + (urb ? SIDEWALK : 8) : (urb ? 10 : 2);
    };
    const iN = edgeHW("n"), iS = edgeHW("s"), iW = edgeHW("w"), iE = edgeHW("e");
    const inn = { x: L.x + iW, y: L.y + iN, w: s * B - iW - iE, h: s * B - iN - iS };
    L.inn = inn;
    const dry = (x, y, w, h) => !water(x, y) && !water(x + w, y) && !water(x, y + h) && !water(x + w, y + h) && !water(x + w / 2, y + h / 2);
    const bld = (x, y, w, h, style, o = {}) => {
      if (w < 8 || h < 8 || !dry(x - 4, y - 4, w + 8, h + 8)) return null;
      const b = { x, y, w, h, style, floors: 1, solid: true, ...o };
      L.buildings.push(b);
      return b;
    };
    const prop = (x, y, kind, o = {}) => {
      if (water(x, y) || roadAt(x, y, 6)) return;
      L.props.push({ x, y, kind, r: PR[kind] || 0, s: 1, a: 0, ...o });
    };
    const gnd = (x, y, w, h, kind, o = {}) => L.ground.push({ x, y, w, h, kind, ...o });
    const car = (x, y, a, model) => {
      if (water(x, y)) return;
      L.parked.push({ x, y, a, model: model || pick(CARPOOL, r()), color: pick(PAINT, r()), id: key + "#" + L.parked.length });
    };
    const parkingRow = (x, y, w, facing, n, chance = .6) => { // stalls along a row
      const step = 26;
      for (let k = 0; k * step + 20 < w && k < n; k++) {
        gnd(x + k * step, y, 1, 34, "stall");
        if (r() < chance) car(x + k * step + 13, y + 17, facing);
      }
      gnd(x + Math.floor(Math.min(n, w / step)) * step, y, 1, 34, "stall");
    };
    const trees = (n, kind, area = inn, pad = 10) => {
      for (let k = 0; k < n; k++) prop(area.x + pad + r() * (area.w - pad * 2), area.y + pad + r() * (area.h - pad * 2), kind, { s: .8 + r() * .6 });
    };
    const lamps = () => {
      if (!urb) return;
      for (const [x, y] of [[L.x + iW - 9, L.y + iN - 9], [L.x + s * B - iE + 9, L.y + s * B - iS + 9]]) prop(x, y, "lamp");
    };
    const notOnBuilding = p => !L.buildings.some(b => p.x > b.x - 6 && p.x < b.x + b.w + 6 && p.y > b.y - 6 && p.y < b.y + b.h + 6);
    const cleanProps = () => { L.props = L.props.filter(notOnBuilding); };

    if (L.venue) {
      venueLot(L, inn, L.venue, { bld, prop, gnd, car, r, parkingRow, trees, lamps, dry });
      cleanProps();
      return L;
    }
    if (L.region === "city" || L.region === "town") {
      const d = L.region === "city" ? cityDistrict(ox, oy) : { id: "town", plaza: "#c7bc9f", w: { houses: 5, shops: 2, park: 1, gas: 1 } };
      L.district = d.id;
      // riverside lots become promenades
      let wet = 0;
      for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) if (water(inn.x + inn.w * a / 4, inn.y + inn.h * b / 4)) wet++;
      if (wet) L.type = "riverside";
      else if (s === 2) L.type = pick(d.big, r());
      else {
        const entries = Object.entries(d.w), total = entries.reduce((n, e) => n + e[1], 0);
        let roll = r() * total;
        L.type = entries.find(e => (roll -= e[1]) < 0)[0];
      }
      urbanLot(L, inn, d, { bld, prop, gnd, car, r, parkingRow, trees, lamps, dry });
      lamps();
      cleanProps();
      return L;
    }
    // ---------------- rural, beach, airport
    const stunts = stuntNear(ox, oy);
    const clear = (x, y) => !stunts.some(st => {
      const dx = x - st.x, dy = y - st.y, along = dx * Math.cos(st.a) + dy * Math.sin(st.a), across = -dx * Math.sin(st.a) + dy * Math.cos(st.a);
      return Math.abs(across) < 70 && along > -420 && along < 520;
    });
    const scatter = (n, kinds, pad = 12) => {
      for (let k = 0; k < n; k++) {
        const x = L.x + pad + r() * (B - pad * 2), y = L.y + pad + r() * (B - pad * 2), kind = pick(kinds, r());
        if (roadAt(x, y, 16) || !clear(x, y)) continue;
        prop(x, y, kind, { s: .75 + r() * .7 });
      }
    };
    for (const st of STUNTS) if (Math.floor(st.x / B) === ox && Math.floor(st.y / B) === oy) L.ramps.push(st);
    if (L.region === "forest") {
      const roll = r();
      if (roll < .035 && !roadAt(L.x + 160, L.y + 160, 120)) {
        L.type = "cabin";
        gnd(L.x + 90, L.y + 100, 150, 120, "dirt");
        bld(L.x + 110, L.y + 112, 76, 58, "cabin", { floors: 1 });
        prop(L.x + 210, L.y + 150, "log");
        scatter(16, ["pine", "pine", "oak"]);
      } else if (roll < .07) {
        L.type = "camp";
        gnd(L.x + 100, L.y + 100, 120, 110, "dirt");
        prop(L.x + 130, L.y + 140, "tent");
        prop(L.x + 185, L.y + 160, "tent", { a: 1 });
        prop(L.x + 160, L.y + 190, "stump");
        scatter(14, ["pine", "oak", "pine"]);
      } else scatter(22 + Math.floor(r() * 16), ["pine", "pine", "pine", "oak", "bush", "rock"]);
      L.props = L.props.filter(p => notOnBuilding(p) && !(L.type !== "wild" && p.x > L.x + 90 && p.x < L.x + 245 && p.y > L.y + 95 && p.y < L.y + 225 && p.kind !== "tent" && p.kind !== "log" && p.kind !== "stump"));
    } else if (L.region === "desert") {
      const roll = r();
      if (roll < .05 && !roadAt(L.x + 160, L.y + 160, 140) && clear(L.x + 160, L.y + 160)) {
        L.type = "mesa";
        const w = 120 + r() * 100, h = 100 + r() * 90;
        bld(L.x + 160 - w / 2, L.y + 160 - h / 2, w, h, "mesa", { floors: 3 });
        scatter(5, ["rock", "cactus"]);
      } else if (roll < .07 && !roadAt(L.x + 160, L.y + 160, 110)) {
        L.type = "shack";
        gnd(L.x + 100, L.y + 110, 130, 100, "dirt");
        bld(L.x + 120, L.y + 125, 62, 44, "shack");
        scatter(6, ["cactus", "rock"]);
      } else scatter(5 + Math.floor(r() * 9), ["cactus", "cactus", "rock", "bush"]);
      L.props = L.props.filter(notOnBuilding);
    } else if (L.region === "beach") {
      L.type = "beach";
      for (let k = 0; k < 7; k++) {
        const x = L.x + 20 + r() * 280, y = L.y + 40 + r() * 260;
        if (!clear(x, y) || water(x, y + 30) || onPier(x, y)) continue;
        if (r() < .6) { prop(x, y, "umbrella", { c: pick(["#e6735c", "#5fb3ad", "#f0c75e", "#e9e2cf"], r()) }); prop(x + 14, y + 8, "towel", { c: pick(["#d95f5f", "#6aa6d6", "#f1c35a"], r()) }); }
        else if (L.j < CITY.y1 + 2 && r() < .5) prop(x, y, "palm", { s: 1 + r() * .3 });
      }
      if (hash(ox, oy, 5) < .12 && !onPier(L.x + 160, L.y + 160)) { bld(L.x + 150, L.y + 120, 30, 30, "lifeguard"); }
      if (hash(ox, oy, 6) < .08) prop(L.x + 160, L.y + 200, "net");
      if (PIERS.some(p => p.x0 < L.x + B && p.x1 > L.x && p.y0 < L.y + B && p.y1 > L.y)) {
        L.type = "pier";
        if (oy === 177) prop(132.5 * B, 177.4 * B, "wheel");
      }
    } else if (L.region === "airport") {
      L.type = "airport";
      const jj = oy - AIRPORT.y0, ii = ox - AIRPORT.x0;
      if (jj === 1 && ii % 4 === 2 && ii < 30) {
        bld(L.x + 30, L.y + 20, 260, 170, "hangar", { floors: 2 });
        if (r() < .7) prop(L.x + 160, L.y + 260, "plane", { a: -Math.PI / 2 });
      }
      if (jj === 13 && ii >= 4 && ii <= 6) bld(L.x + 20, L.y + 60, 280, 180, "terminal", { floors: 3, sign: ii === 5 ? "REDROCK AIRFIELD" : "" });
      if (jj === 4 && ii % 6 === 4 && ii < 28) prop(L.x + 160, L.y + 140, "plane", { a: 0 });
    }
    return L;
  }

  function urbanLot(L, inn, d, h) {
    const { bld, prop, gnd, car, r, parkingRow, trees } = h;
    const { x, y, w, h: hh } = inn;
    const cx = x + w / 2, cy = y + hh / 2;
    const roofs = ["#b7b6a7", "#a6b4ab", "#c7b5a1", "#a8afb2", "#bdb0a0", "#9faab0"];
    const warm = ["#c08367", "#c79774", "#ad8274", "#b9775f", "#cf9b7c"];
    const town = L.region === "town";
    switch (L.type) {
      case "tower": {
        gnd(x, y, w, hh, "plaza");
        const m = 18 + r() * 14, floors = 10 + Math.floor(r() * 12);
        bld(x + m, y + m, w - m * 2, hh - m * 2 - 8, "tower", { floors, roof: pick(["#8f9ea6", "#a3a9a0", "#7f8e96", "#b0aa9a", "#6f8590"], r()), deco: Math.floor(r() * 4) });
        for (const [px, py] of [[x + 8, y + 8], [x + w - 8, y + 8], [x + 8, y + hh - 8], [x + w - 8, y + hh - 8]]) prop(px, py, "planter");
        break;
      }
      case "office": {
        gnd(x, y, w, hh, "lot");
        const bh = hh * (.5 + r() * .12);
        bld(x + 12, y + 10, w - 24, bh, "office", { floors: 4 + Math.floor(r() * 5), roof: pick(roofs, r()) });
        parkingRow(x + 16, y + bh + 30, w - 32, -Math.PI / 2, 8, .55);
        break;
      }
      case "apartments": {
        gnd(x, y, w, hh, "lawn");
        const f = 3 + Math.floor(r() * 4);
        bld(x + 10, y + 10, w * .42, hh - 20, "apartment", { floors: f, roof: pick(roofs, r()) });
        bld(x + w * .58, y + 10, w * .42 - 10, hh * .55, "apartment", { floors: f - 1, roof: pick(roofs, r()) });
        trees(4, d.id === "palm" || d.id === "southbank" ? "palm" : "oak", { x: x + w * .55, y: y + hh * .62, w: w * .45, h: hh * .38 });
        prop(x + w * .7, y + hh * .8, "bench");
        break;
      }
      case "shops": {
        gnd(x, y, w, hh, "lot");
        const names = town ? ["DINER", "FEED & SEED", "HARDWARE", "POST OFFICE", "SALOON", "BAIT SHOP"] : ["MERCADO", "RECORDS", "HARDWARE", "BAKERY", "LAUNDRY", "PHARMACY", "PAWN", "NOODLES", "VIDEO", "DONUTS", "BARBER", "TATTOO"];
        const n = w > 200 ? 3 : 2, sw = (w - 20) / n;
        for (let k = 0; k < n; k++) bld(x + 10 + k * sw, y + 10, sw - 4, hh * .42, "shop", { floors: 1 + (r() < .3 ? 1 : 0), roof: pick(roofs, r()), sign: pick(names, r()), awning: pick(["#b77649", "#ad6d78", "#487f80", "#677b68", "#c49a4c"], r()) });
        parkingRow(x + 16, y + hh * .42 + 40, w - 32, -Math.PI / 2, 8, .5);
        break;
      }
      case "motel": {
        gnd(x, y, w, hh, "lot");
        bld(x + 6, y + 8, w * .56, 60, "motel", { floors: 2, roof: "#cf9277", sign: town ? "MOTEL" : pick(["SUNSET INN", "PALMS MOTEL", "STARLITE", "EL RANCHO", "VACANCY"], r()) });
        bld(x + 6, y + 80, 52, hh - 92, "rooms", { floors: 1, roof: "#c98b72" });
        bld(x + w * .55, y + 92, w * .3, hh * .3, "pool", { floors: 0, solid: true });
        for (let k = 0; k < 4; k++) car(x + 82 + k * 30, y + hh - 26, -Math.PI / 2);
        prop(x + w - 18, y + 20, "palm");
        prop(x + w - 18, y + hh * .55, "palm");
        break;
      }
      case "houses": {
        gnd(x, y, w, hh, "lawn");
        const cell = [[0, 0], [1, 0], [0, 1], [1, 1]];
        for (const [a, b] of cell) {
          const hx = x + 10 + a * w / 2, hy = y + 10 + b * hh / 2, hw2 = w / 2 - 34, hh2 = hh / 2 - 44;
          if (r() < .1) { trees(2, "oak", { x: hx, y: hy, w: w / 2 - 20, h: hh / 2 - 20 }); continue; }
          bld(hx + 4, hy + 4, hw2, hh2, "house", { floors: 1 + (r() < .3 ? 1 : 0), roof: pick(warm, r()) });
          gnd(hx + hw2 + 8, hy + 6, 22, hh / 2 - 22, "drive");
          if (r() < .55) car(hx + hw2 + 19, hy + hh2 - 4, Math.PI / 2);
          prop(hx + 14, hy + hh2 + 22, r() < .5 ? "oak" : (d.id === "palm" ? "palm" : "bush"), { s: .8 });
        }
        break;
      }
      case "villa": {
        gnd(x, y, w, hh, "lawn");
        bld(x + 14, y + 14, w * .55, hh * .45, "villa", { floors: 2, roof: pick(warm, r()) });
        bld(x + w * .2, y + hh * .62, w * .36, hh * .22, "pool", { floors: 0 });
        gnd(x + w * .72, y + 10, 30, hh - 20, "drive");
        car(x + w * .72 + 15, y + hh * .4, Math.PI / 2, pick(["velo", "comet", "phantom", "mesa"], r()));
        trees(5, r() < .5 ? "palm" : "oak", { x: x + w * .62, y: y + hh * .55, w: w * .36, h: hh * .4 });
        break;
      }
      case "warehouse": {
        gnd(x, y, w, hh, "yard");
        bld(x + 10, y + 10, w - 20, hh * .5, "warehouse", { floors: 2, roof: pick(["#8f9a9a", "#a2a598", "#9b8f84"], r()), sign: r() < .5 ? pick(["WESTERN STORAGE", "COLD STORAGE", "FREIGHT CO.", "MACHINE WORKS", "STEEL SUPPLY", "PALLET YARD"], r()) : "" });
        for (let k = 0; k < 3; k++) if (r() < .6) bld(x + 14 + k * 64, y + hh * .5 + 34, 54, 22, "container", { color: pick(["#a8553f", "#3f6b80", "#6b7b3f", "#c08a3a", "#7b4f6b"], r()) });
        if (r() < .6) car(x + w - 40, y + hh - 34, Math.PI, pick(["boxvan", "hauler"], r()));
        break;
      }
      case "containers": {
        gnd(x, y, w, hh, "yard");
        for (let rr = 0; rr < Math.floor((hh - 20) / 34); rr++) for (let k = 0; k < Math.floor((w - 20) / 62); k++) if (r() < .75) bld(x + 12 + k * 62, y + 12 + rr * 34, 56, 24, "container", { color: pick(["#a8553f", "#3f6b80", "#6b7b3f", "#c08a3a", "#7b4f6b", "#5b6770"], r()) });
        break;
      }
      case "factory": {
        gnd(x, y, w, hh, "yard");
        bld(x + 12, y + 12, w * .62, hh * .7, "factory", { floors: 3, roof: "#8d8d83" });
        prop(x + w * .82, y + 40, "chimney");
        prop(x + w * .82, y + 100, "chimney");
        break;
      }
      case "park": case "riverside": {
        gnd(x, y, w, hh, "lawn");
        if (L.type === "park") { gnd(cx - 7, y, 14, hh, "path"); gnd(x, cy - 7, w, 14, "path"); if (r() < .4) prop(cx, cy, "fountain"); }
        else gnd(x, y + hh * .1, w, 14, "path");
        trees(L.type === "riverside" ? 6 : 9, d.id === "palm" || d.id === "southbank" ? "palm" : "oak");
        prop(cx + 30, cy + 20, "bench");
        prop(cx - 30, cy - 20, "bench");
        break;
      }
      case "parking": case "parking2": {
        gnd(x, y, w, hh, "lot");
        for (let rr = 0; rr < Math.floor((hh - 30) / 80); rr++) parkingRow(x + 14, y + 16 + rr * 80, w - 28, rr % 2 ? Math.PI / 2 : -Math.PI / 2, 30, .55);
        if (L.type === "parking2") bld(cx - 20, cy - 14, 40, 28, "booth");
        break;
      }
      case "gas": {
        gnd(x, y, w, hh, "lot");
        bld(x + 12, y + 12, w * .4, hh * .28, "shop", { floors: 1, roof: "#c7b5a1", sign: town ? "GAS & GO" : pick(["SUN OIL", "GAS & GO", "XPRESS", "FUEL"], r()), awning: "#c49a4c" });
        gnd(x + w * .2, y + hh * .48, w * .6, hh * .3, "canopy");
        for (let k = 0; k < 3; k++) prop(x + w * .3 + k * w * .2, y + hh * .63, "pump");
        break;
      }
      case "hotel": {
        gnd(x, y, w, hh, "plaza");
        bld(x + 12, y + 12, w - 24, hh * .48, "hotel", { floors: 6 + Math.floor(r() * 7), roof: pick(["#d9c6a3", "#cdb8a6", "#b8c8c4"], r()), sign: pick(["OCEAN GRAND", "CORAL HOTEL", "SEAVIEW", "THE PELICAN", "SUNDOWN SUITES"], r()) });
        bld(x + 20, y + hh * .62, w * .42, hh * .24, "pool", { floors: 0 });
        trees(4, "palm", { x: x + w * .6, y: y + hh * .58, w: w * .38, h: hh * .38 });
        break;
      }
      case "mall": {
        gnd(x, y, w, hh, "lot");
        bld(x + 40, y + 30, w - 80, hh * .5, "mall", { floors: 3, roof: "#b4b2a6", sign: pick(["SUNDOWN MALL", "PLAZA CENTER", "GALLERIA"], r()) });
        for (let rr = 0; rr < 3; rr++) parkingRow(x + 30, y + hh * .5 + 60 + rr * 74, w - 60, rr % 2 ? Math.PI / 2 : -Math.PI / 2, 40, .5);
        break;
      }
      case "plaza2": {
        gnd(x, y, w, hh, "plaza");
        bld(x + 20, y + 20, w * .38, hh * .38, "tower", { floors: 14 + Math.floor(r() * 10), roof: pick(["#8f9ea6", "#7f8e96", "#6f8590"], r()), deco: 1 + Math.floor(r() * 3) });
        bld(x + w * .58, y + 20, w * .36, hh * .55, "tower", { floors: 18 + Math.floor(r() * 10), roof: pick(["#a3a9a0", "#b0aa9a", "#8f9ea6"], r()), deco: Math.floor(r() * 4) });
        bld(x + 20, y + hh * .62, w * .32, hh * .32, "office", { floors: 6, roof: "#a8afb2" });
        prop(x + w * .62, y + hh * .78, "fountain");
        trees(6, "oak", { x: x + w * .45, y: y + hh * .62, w: w * .5, h: hh * .36 });
        break;
      }
      case "park2": {
        gnd(x, y, w, hh, "lawn");
        gnd(x, cy - 8, w, 16, "path");
        gnd(cx - 8, y, 16, hh, "path");
        bld(x + w * .58, y + hh * .58, w * .3, hh * .28, "pond", { floors: 0 });
        trees(22, d.id === "palm" || d.id === "southbank" ? "palm" : "oak");
        for (let k = 0; k < 4; k++) prop(cx + (k % 2 ? 26 : -26), cy + (k < 2 ? 40 : -40), "bench");
        prop(cx, cy, "fountain");
        break;
      }
      case "mansion": {
        gnd(x, y, w, hh, "lawn");
        bld(x + 40, y + 40, w * .45, hh * .32, "villa", { floors: 2, roof: pick(warm, r()) });
        bld(x + 60, y + hh * .5, w * .3, hh * .16, "pool", { floors: 0 });
        gnd(x + w * .6, y + 40, w * .3, hh * .2, "court");
        gnd(x + w * .5, y + hh * .75, 30, hh * .25, "drive");
        car(x + w * .5 + 15, y + hh * .82, Math.PI / 2, pick(["phantom", "velo", "comet"], r()));
        trees(18, r() < .5 ? "palm" : "oak", { x: x + 10, y: y + hh * .7, w: w * .4, h: hh * .28 });
        trees(8, "oak", { x: x + w * .6, y: y + hh * .5, w: w * .38, h: hh * .45 });
        break;
      }
      case "hotel2": {
        gnd(x, y, w, hh, "plaza");
        bld(x + 30, y + 30, w * .5, hh * .55, "hotel", { floors: 14 + Math.floor(r() * 6), roof: "#d9c6a3", sign: "GRAND SUNDOWN" });
        bld(x + w * .62, y + 40, w * .3, hh * .3, "pool", { floors: 0 });
        trees(12, "palm", { x: x + w * .58, y: y + hh * .45, w: w * .4, h: hh * .5 });
        break;
      }
      case "factory2": {
        gnd(x, y, w, hh, "yard");
        bld(x + 30, y + 30, w * .55, hh * .45, "factory", { floors: 4, roof: "#8d8d83" });
        for (let k = 0; k < 3; k++) prop(x + w * .75, y + 60 + k * 70, "chimney");
        for (let k = 0; k < 6; k++) bld(x + 30 + k * 76, y + hh * .7, 64, 26, "container", { color: pick(["#a8553f", "#3f6b80", "#6b7b3f", "#c08a3a"], r()) });
        car(x + w - 70, y + hh * .58, Math.PI, "hauler");
        break;
      }
      case "containers2": {
        gnd(x, y, w, hh, "yard");
        for (let rr = 0; rr < Math.floor((hh - 40) / 40); rr++) for (let k = 0; k < Math.floor((w - 40) / 66); k++) if (r() < .7 && !(rr % 4 === 3)) bld(x + 20 + k * 66, y + 20 + rr * 40, 58, 26, "container", { color: pick(["#a8553f", "#3f6b80", "#6b7b3f", "#c08a3a", "#7b4f6b", "#5b6770"], r()) });
        prop(x + w - 40, y + hh / 2, "crane");
        break;
      }
      default:
        gnd(x, y, w, hh, "lawn");
        trees(5, "oak");
    }
  }

  function venueLot(L, inn, v, h) {
    const { bld, prop, gnd, car, r, parkingRow, trees } = h;
    const { x, y, w, h: hh } = inn;
    L.type = "venue";
    L.district = L.region === "city" ? cityDistrict(L.i, L.j).id : L.region;
    const front = y + hh; // south edge of the lot interior (marker side)
    const S = v.service;
    const sign = v.name.toUpperCase();
    if (S === "safehouse") {
      gnd(x, y, w, hh, "lot");
      bld(x + 6, y + 8, w * .56, 62, "motel", { floors: 2, roof: "#cf9277", sign: "PALM MOTEL" });
      bld(x + 6, y + 80, 52, Math.max(30, hh - 150), "rooms", { floors: 1, roof: "#c98b72" });
      bld(x + w * .55, y + 92, w * .32, hh * .28, "pool", { floors: 0 });
      gnd(x + 6, front - 58, 64, 48, "garage");
      prop(x + w - 14, y + 18, "palm");
    } else if (S === "clothes") {
      gnd(x, y, w, hh, "plaza");
      bld(x + 10, y + 10, w - 20, hh * .55, "store", { floors: v.tier === "lux" ? 4 : 1, roof: v.tier === "lux" ? "#c9b8c8" : "#a8afb2", sign, awning: v.tier === "lux" ? "#7b4f6b" : "#ad6d78" });
      trees(2, v.tier === "lux" ? "oak" : "palm", { x: x + 10, y: front - 50, w: 40, h: 40 });
    } else if (S === "guns") {
      gnd(x, y, w, hh, "lot");
      bld(x + 10, y + 10, w * .6, hh * .5, "store", { floors: 1, roof: "#9b9b8c", sign, awning: "#677b68" });
      if (v.range) { gnd(x + w * .66, y + 10, w * .3, hh * .6, "range"); }
      parkingRow(x + 14, front - 46, w - 28, -Math.PI / 2, 6, .3);
    } else if (S === "spray") {
      gnd(x, y, w, hh, "lot");
      bld(x + 8, y + 8, w - 16, hh * .42, "garagebldg", { floors: 1, roof: "#8fa6a0", sign, awning: "#408887", bay: true });
      gnd(x + w / 2 - 40, y + hh * .42 + 8, 80, hh * .58 - 10, "bay");
    } else if (S === "dealer") {
      gnd(x, y, w, hh, "plaza");
      bld(x + 10, y + 10, w - 20, hh * .38, "showroom", { floors: 2, roof: v.tier === "lux" ? "#b8c3c9" : "#a6b4ab", sign, awning: v.tier === "lux" ? "#2f3b52" : "#487f80" });
      gnd(x + 10, y + hh * .38 + 18, w - 20, hh * .62 - 28, "showfloor");
    } else if (S === "hospital") {
      gnd(x, y, w, hh, "plaza");
      bld(x + 16, y + 16, w - 32, hh * (v.span > 1 ? .55 : .5), "hospital", { floors: v.span > 1 ? 8 : 2, roof: "#d7d9cf", sign, helipad: v.span > 1 });
      if (v.span > 1) for (let k = 0; k < 2; k++) car(x + 60 + k * 40, front - 40, -Math.PI / 2, "medic");
    } else if (S === "police") {
      gnd(x, y, w, hh, "lot");
      bld(x + 10, y + 10, w - 20, hh * .5, "precinct", { floors: 4, roof: "#9aa3ab", sign: "POLICE" });
      for (let k = 0; k < 3; k++) car(x + 30 + k * 40, y + hh * .5 + 50, -Math.PI / 2, "police");
    } else if (S === "food") {
      gnd(x, y, w, hh, "lot");
      bld(x + 30, y + 20, w * .5, hh * .42, "diner", { floors: 1, roof: "#d8b36a", sign: sign, awning: "#c4503c" });
      parkingRow(x + 14, front - 46, w - 28, -Math.PI / 2, 6, .4);
    } else if (S === "mart") {
      gnd(x, y, w, hh, "lot");
      bld(x + 20, y + 20, w * .6, hh * .45, "store", { floors: 1, roof: "#b7b6a7", sign, awning: "#c49a4c" });
      parkingRow(x + 14, front - 46, w - 28, -Math.PI / 2, 6, .4);
    } else if (S === "property") {
      gnd(x, y, w, hh, L.region === "desert" || L.region === "forest" ? "dirt" : "lawn");
      const style = v.id === "loft" ? "tower" : v.id === "cabin" ? "cabin" : v.id === "ranch" ? "ranch" : "villa";
      bld(x + 14, y + 14, w * .6, hh * .45, style, { floors: style === "tower" ? 16 : 2, roof: style === "tower" ? "#8f9ea6" : "#b9775f", deco: 2 });
      if (v.id === "villa" || v.id === "beachhouse") bld(x + w * .66, y + 20, w * .26, hh * .3, "pool", { floors: 0 });
      gnd(x + 6, front - 58, 64, 48, "garage");
      trees(4, L.region === "forest" ? "pine" : L.region === "desert" ? "cactus" : "palm", { x: x + w * .7, y: y + hh * .45, w: w * .28, h: hh * .3 });
    } else if (S === "dispatch") {
      gnd(x, y, w, hh, "yard");
      bld(x + 10, y + 10, w - 20, hh * .45, "warehouse", { floors: 2, roof: "#9b8f84", sign: "COUNTY FREIGHT" });
      car(x + 40, front - 40, -Math.PI / 2, "boxvan");
      car(x + w - 50, front - 40, -Math.PI / 2, "hauler");
    } else if (v.id === "tower") {
      gnd(x, y, w, hh, "plaza");
      bld(x + w * .25, y + hh * .15, w * .5, hh * .55, "tower", { floors: 40, roof: "#7f8e96", deco: 3, spire: true });
      prop(x + w / 2, y + hh * .85, "fountain");
      trees(10, "oak", { x: x + 10, y: y + hh * .75, w: w - 20, h: hh * .2 });
    } else if (v.id === "gardens") {
      gnd(x, y, w, hh, "lawn");
      bld(x + w * .3, y + 30, w * .4, hh * .2, "glass", { floors: 2 });
      for (let k = 0; k < 8; k++) gnd(x + 40 + (k % 4) * (w - 80) / 4, y + hh * .4 + Math.floor(k / 4) * hh * .25, (w - 80) / 4 - 16, hh * .2, "flowers");
      trees(14, "oak", { x: x + 10, y: y + hh * .85, w: w - 20, h: hh * .14 });
    } else if (v.id === "stadium") {
      gnd(x, y, w, hh, "lot");
      gnd(x + 60, y + 50, w - 120, hh - 160, "pitch");
      bld(x + 30, y + 20, w - 60, 28, "stand", { floors: 3 });
      bld(x + 30, y + hh - 110, w - 60, 28, "stand", { floors: 3 });
      bld(x + 20, y + 50, 28, hh - 160, "stand", { floors: 3 });
      bld(x + w - 48, y + 50, 28, hh - 160, "stand", { floors: 3 });
      parkingRow(x + 30, y + hh - 70, w - 60, -Math.PI / 2, 20, .5);
    } else if (v.id === "drivein") {
      gnd(x, y, w, hh, "dirt");
      bld(x + 60, y + 30, w - 120, 18, "screen", { floors: 4 });
      for (let rr = 0; rr < 5; rr++) for (let k = 0; k < 9; k++) { gnd(x + 70 + k * 46, y + 120 + rr * 70, 1, 30, "stall"); if (r() < .45) car(x + 93 + k * 46, y + 135 + rr * 70, -Math.PI / 2); }
      bld(x + w / 2 - 30, y + hh - 90, 60, 40, "booth");
    } else if (v.id === "yard") {
      gnd(x, y, w, hh, "yard");
      bld(x + 30, y + 30, w * .5, hh * .5, "foundry", { floors: 4, roof: "#8d7c6a", sign: "EAST FOUNDRY" });
      for (const k of [0, 1, 2]) prop(x + w * .7, y + 60 + k * 90, "chimney");
      car(x + 60, y + hh * .7, 0, "hauler");
    } else if (v.id === "sawmill") {
      gnd(x + 20, y + 20, w - 40, hh - 30, "dirt");
      bld(x + 40, y + 40, 140, 80, "mill", { floors: 2, roof: "#8a6a4f", sign: "PINEWOOD MILL" });
      for (let k = 0; k < 4; k++) prop(x + 200 + (k % 2) * 30, y + 60 + k * 30, "log");
      car(x + 80, y + hh - 40, 0, "rancher");
    } else if (v.id === "lodge") {
      gnd(x + 20, y + 40, w - 40, hh - 50, "dirt");
      bld(x + 60, y + 60, 150, 90, "cabin", { floors: 2, sign: "LODGE" });
      for (let k = 0; k < 6; k++) prop(x + 30 + r() * (w - 60), y + 20 + r() * 40, "pine");
    } else if (v.id === "fuel") {
      gnd(x + 10, y + 20, w - 20, hh - 20, "lot");
      bld(x + 30, y + 40, 110, 60, "shop", { floors: 1, roof: "#c7b5a1", sign: "REDROCK FUEL", awning: "#ad6953" });
      gnd(x + 150, y + 130, 120, 70, "canopy");
      for (let k = 0; k < 3; k++) prop(x + 170 + k * 40, y + 165, "pump");
      car(x + 60, y + hh - 30, 0, "hauler");
    } else {
      gnd(x, y, w, hh, "plaza");
      bld(x + 20, y + 20, w - 40, hh * .5, "store", { floors: 2, sign });
    }
  }

  // ---------------------------------------------------------------- places: markers
  for (const v of places) {
    if (v.noLot) { v.x = v.mx; v.y = v.my; continue; }
    const sy = (v.j + v.span) * B, c = hroad(v.i, v.j + v.span) || hroad(v.i + v.span - 1, v.j + v.span);
    v.x = (v.i + v.span / 2) * B;
    v.y = sy - (c ? HW[c] + SIDEWALK : 10) - 20;
  }

  // ---------------------------------------------------------------- collision
  function solidAt(L, x, y, r) {
    for (const b of L.buildings) if (b.solid && x > b.x - r && x < b.x + b.w + r && y > b.y - r && y < b.y + b.h + r) return b;
    for (const p of L.props) if (p.r && (x - p.x) * (x - p.x) + (y - p.y) * (y - p.y) < (p.r + r) * (p.r + r)) return p;
    return null;
  }
  function blocked(x, y, r = 5) {
    if (x < r || y < r || x > width - r || y > height - r) return true;
    if (water(x, y) && !roadAt(x, y)) return true;
    const i = Math.floor(x / B), j = Math.floor(y / B);
    const L = lot(i, j);
    if (solidAt(L, x, y, r)) return true;
    const m = r + 12;
    const seen = [L.key];
    for (const [ax, ay] of [[x - m, y], [x + m, y], [x, y - m], [x, y + m]]) {
      const L2 = lot(Math.floor(ax / B), Math.floor(ay / B));
      if (seen.includes(L2.key)) continue;
      seen.push(L2.key);
      if (solidAt(L2, x, y, r)) return true;
    }
    return false;
  }
  // bullets: buildings only (props and trees let shots through)
  function wallAt(x, y) {
    if (x < 0 || y < 0 || x > width || y > height) return true;
    const L = lot(Math.floor(x / B), Math.floor(y / B));
    for (const b of L.buildings) if (b.solid && b.floors > 0 && x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) return true;
    return false;
  }
  function eachNear(x, y, rx, ry, fn) {
    for (let j = Math.max(0, Math.floor((y - ry) / B)); j <= Math.min(rows - 1, Math.floor((y + ry) / B)); j++)
      for (let i = Math.max(0, Math.floor((x - rx) / B)); i <= Math.min(cols - 1, Math.floor((x + rx) / B)); i++) fn(i, j);
  }
  function eachLotNear(x, y, rx, ry, fn) {
    const seen = new Set();
    eachNear(x, y, rx, ry, (i, j) => { const L = lot(i, j); if (!seen.has(L.key)) { seen.add(L.key); fn(L); } });
  }
  function nearestNode(x, y, maxR = 4) {
    const ci = Math.round(x / B), cj = Math.round(y / B);
    let best = null, bd = Infinity;
    for (let r = 0; r <= maxR && !best; r++)
      for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || !nodeClass(i, j)) continue;
        const d = Math.hypot(i * B - x, j * B - y);
        if (d < bd) { bd = d; best = [i, j]; }
      }
    return best;
  }

  // ---------------------------------------------------------------- A* routing on the road graph
  const NW = cols + 1, NN = NW * (rows + 1);
  const gS = new Float32Array(NN * 4), came = new Int32Array(NN * 4), stamp = new Uint32Array(NN * 4);
  let gen = 0;
  function findPath(a, b, maxIter = 200000) {
    if (!a || !b) return null;
    gen++;
    const goal = b[1] * NW + b[0];
    const hf = [], hi = [];
    const push = (f, idx) => {
      let k = hf.length;
      hf.push(f); hi.push(idx);
      while (k > 0) { const p = (k - 1) >> 1; if (hf[p] <= f) break; hf[k] = hf[p]; hi[k] = hi[p]; k = p; }
      hf[k] = f; hi[k] = idx;
    };
    const pop = () => {
      const top = hi[0], lf = hf.pop(), li = hi.pop();
      if (hf.length) {
        let k = 0;
        for (;;) {
          let c = 2 * k + 1;
          if (c >= hf.length) break;
          if (c + 1 < hf.length && hf[c + 1] < hf[c]) c++;
          if (hf[c] >= lf) break;
          hf[k] = hf[c]; hi[k] = hi[c]; k = c;
        }
        hf[k] = lf; hi[k] = li;
      }
      return top;
    };
    const heur = (i, j) => (Math.abs(i - b[0]) + Math.abs(j - b[1])) * .8;
    const s = a[1] * NW + a[0];
    for (let d = 0; d < 4; d++) { const idx = s * 4 + d; gS[idx] = 0; came[idx] = -1; stamp[idx] = gen; push(heur(a[0], a[1]), idx); }
    let it = 0;
    while (hf.length && it++ < maxIter) {
      const idx = pop(), node = idx >> 2, d = idx & 3, g = gS[idx];
      if (node === goal) {
        const out = [];
        for (let k = idx; k >= 0; k = came[k]) { const n = k >> 2; out.push([n % NW, (n / NW) | 0]); }
        out.reverse();
        return out.filter((p, k) => !k || p[0] !== out[k - 1][0] || p[1] !== out[k - 1][1]);
      }
      const i = node % NW, j = (node / NW) | 0;
      for (let nd = 0; nd < 4; nd++) {
        if (came[idx] >= 0 && nd === (d + 2) % 4) continue;
        const c = edge(i, j, nd);
        if (!c) continue;
        const ni = i + DX[nd], nj = j + DY[nd], nidx = (nj * NW + ni) * 4 + nd;
        const cost = g + (c === 2 ? .8 : 1) + (came[idx] >= 0 && nd !== d ? 2.2 : 0);
        if (stamp[nidx] !== gen || cost < gS[nidx]) {
          stamp[nidx] = gen; gS[nidx] = cost; came[nidx] = idx;
          push(cost + heur(ni, nj), nidx);
        }
      }
    }
    return null;
  }

  // ---------------------------------------------------------------- races
  const races = [
    { id: "strip", name: "Palm Strip Sprint", kind: "City circuit", via: [[106, 128], [126, 128], [126, 112], [102, 112], [102, 128], [106, 128]], laps: 1, prize: 1200, model: "comet" },
    { id: "downtown", name: "Downtown Circuit", kind: "2-lap circuit", via: [[118, 88], [142, 88], [142, 104], [118, 104], [118, 88]], laps: 2, prize: 2200, model: "velo" },
    { id: "riverrun", name: "River Run", kind: "Bridge circuit", via: [[134, 96], [174, 96], [174, 120], [134, 120], [134, 96]], laps: 1, prize: 1800, model: "stallion" },
    { id: "ocean", name: "Ocean Drive Dash", kind: "Coastal sprint", via: [[78, 168], [182, 168]], laps: 1, prize: 1500, model: "comet" },
    { id: "terrace", name: "Terrace Loop", kind: "Hill circuit", via: [[86, 48], [118, 48], [118, 64], [86, 64], [86, 48]], laps: 1, prize: 1300, model: "stallion" },
    { id: "pines", name: "Pinewood Run", kind: "Forest rally", via: [[54, 56], [22, 56], [22, 72], [38, 72], [38, 40], [54, 40], [54, 56]], laps: 1, prize: 2000, model: "mesa" },
    { id: "dunes", name: "Redrock Rally", kind: "Desert rally", via: [[214, 72], [246, 72], [246, 104], [214, 104], [214, 72]], laps: 1, prize: 2200, model: "rancher" },
    { id: "drag", name: "Airfield Drag", kind: "Drag race", points: [[201 * B, 50 * B], [228.5 * B, 50 * B]], laps: 1, prize: 900, model: "phantom" },
    { id: "tour", name: "Sundown Grand Tour", kind: "Cross-county", via: [[102, 40], [102, 8], [38, 8], [38, 72], [102, 72], [102, 40]], laps: 1, prize: 5000, model: "velo" }
  ];
  const raceCache = new Map();
  function raceRoute(rc) {
    if (raceCache.has(rc.id)) return raceCache.get(rc.id);
    let nodes = [], points, cps = [];
    if (rc.points) {
      points = rc.points.map(([x, y]) => ({ x, y }));
      const [a, b] = points, n = 6;
      for (let k = 1; k <= n; k++) cps.push({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n });
    } else {
      for (let k = 0; k + 1 < rc.via.length; k++) {
        const seg = findPath(rc.via[k], rc.via[k + 1]);
        if (!seg) return null;
        nodes = nodes.concat(nodes.length ? seg.slice(1) : seg);
      }
      points = nodes.map(([i, j]) => ({ x: i * B, y: j * B }));
      let last = 0;
      for (let k = 1; k < nodes.length; k++) {
        const p = nodes[k - 1], c = nodes[k], n = nodes[k + 1];
        const turn = n && (Math.sign(c[0] - p[0]) !== Math.sign(n[0] - c[0]) || Math.sign(c[1] - p[1]) !== Math.sign(n[1] - c[1]));
        if (turn || k === nodes.length - 1 || k - last >= 5) { cps.push(points[k]); last = k; }
      }
    }
    const lapCps = [];
    for (let l = 0; l < rc.laps; l++) lapCps.push(...cps.map(c => ({ ...c, lap: l })));
    const a0 = Math.atan2(points[1].y - points[0].y, points[1].x - points[0].x);
    const start = rc.points ? { x: points[0].x - 30, y: points[0].y, a: a0 } : { x: points[0].x + Math.cos(a0) * 130, y: points[0].y + Math.sin(a0) * 130, a: a0 };
    let len = 0;
    for (let k = 1; k < points.length; k++) len += Math.hypot(points[k].x - points[k - 1].x, points[k].y - points[k - 1].y);
    const out = { nodes, points, checkpoints: lapCps, start, length: len * rc.laps, loop: !rc.points && rc.via[0][0] === rc.via[rc.via.length - 1][0] && rc.via[0][1] === rc.via[rc.via.length - 1][1] };
    raceCache.set(rc.id, out);
    return out;
  }
  // race circle positions (start points) without solving the whole route
  for (const rc of races) {
    if (rc.points) { rc.x = rc.points[0][0] - 30; rc.y = rc.points[0][1]; }
    else {
      const [i, j] = rc.via[0], [i2, j2] = rc.via[1];
      const a = Math.atan2(Math.sign(j2 - j), Math.sign(i2 - i));
      rc.x = i * B + Math.cos(a) * 130; rc.y = j * B + Math.sin(a) * 130;
    }
  }

  return {
    B, cols, rows, width, height, HW, SIDEWALK, DX, DY, CITY, TOWNS, AIRPORT, LAKE, PIERS, STUNTS,
    clamp, distance, hash, mod, pick, region, urban, cityDistrict, district, area, streetName,
    water, ocean, inRiver, inLake, onPier, riverX, coastY,
    vroad, hroad, bridge, edge, nodeClass, nodeHW, branches, crossHW, roadAt, sidewalkAt, surface, laneOffset,
    places, byId, races, raceRoute, packages, pickups,
    lot, blocked, wallAt, eachNear, eachLotNear, nearestNode, findPath, merged
  };
})();
if (typeof module !== "undefined") module.exports = World;
