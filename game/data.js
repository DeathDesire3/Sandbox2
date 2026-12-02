"use strict";

/* Static catalogs: vehicles, weapons, clothing, paints, shop inventories, cheats. */
const Data = (() => {
  const vehicles = {
    pico: { name: "Pico", cls: "Compact", style: "compact", len: 26, wid: 14, max: 300, accel: 150, grip: 6.5, steer: 2.9, mass: .8, hp: 600, price: 4500 },
    meridian: { name: "Meridian", cls: "Sedan", style: "sedan", len: 31, wid: 15, max: 335, accel: 155, grip: 6.4, steer: 2.7, mass: 1, hp: 800, price: 7000 },
    cab: { name: "Meridian Cab", cls: "Taxi", style: "taxi", len: 31, wid: 15, max: 340, accel: 160, grip: 6.4, steer: 2.7, mass: 1, hp: 850, price: 0 },
    stallion: { name: "Stallion 77", cls: "Muscle", style: "muscle", len: 33, wid: 16, max: 425, accel: 195, grip: 5.4, steer: 2.6, mass: 1.15, hp: 950, price: 18000 },
    comet: { name: "Comet GT", cls: "Sports", style: "sports", len: 31, wid: 15, max: 455, accel: 215, grip: 7, steer: 2.95, mass: 1, hp: 750, price: 26000 },
    velo: { name: "Velo RS", cls: "Super", style: "super", len: 32, wid: 16, max: 515, accel: 250, grip: 7.6, steer: 3.05, mass: 1, hp: 720, price: 65000 },
    phantom: { name: "Phantom X", cls: "Hyper", style: "hyper", len: 33, wid: 16, max: 565, accel: 285, grip: 8, steer: 3.1, mass: 1.05, hp: 720, price: 120000 },
    mesa: { name: "Mesa 4×4", cls: "SUV", style: "suv", len: 34, wid: 18, max: 365, accel: 170, grip: 6, steer: 2.6, mass: 1.4, hp: 1250, price: 22000, offroad: true },
    rancher: { name: "Rancher", cls: "Pickup", style: "pickup", len: 36, wid: 17, max: 350, accel: 160, grip: 5.6, steer: 2.5, mass: 1.35, hp: 1150, price: 15000, offroad: true },
    scorpion: { name: "Scorpion", cls: "Dune buggy", style: "buggy", len: 26, wid: 17, max: 430, accel: 240, grip: 6.8, steer: 3.1, mass: .75, hp: 600, price: 30000, offroad: true },
    boxvan: { name: "Boxline", cls: "Van", style: "van", len: 40, wid: 18, max: 285, accel: 120, grip: 5.6, steer: 2.3, mass: 1.7, hp: 1300, price: 12000 },
    hauler: { name: "Hauler", cls: "Truck", style: "truck", len: 54, wid: 20, max: 265, accel: 95, grip: 5.2, steer: 1.9, mass: 3, hp: 2200, price: 40000 },
    bus: { name: "Coach", cls: "Bus", style: "bus", len: 66, wid: 20, max: 250, accel: 85, grip: 5, steer: 1.7, mass: 3.4, hp: 2500, price: 0 },
    police: { name: "Interceptor", cls: "Police", style: "police", len: 32, wid: 16, max: 470, accel: 225, grip: 7, steer: 2.9, mass: 1.25, hp: 1200, price: 0 },
    fbi: { name: "Bureau SUV", cls: "Federal", style: "suv", len: 35, wid: 18, max: 455, accel: 215, grip: 6.6, steer: 2.6, mass: 1.6, hp: 1700, price: 0 },
    medic: { name: "Medic", cls: "Ambulance", style: "medic", len: 40, wid: 18, max: 345, accel: 150, grip: 5.8, steer: 2.4, mass: 1.6, hp: 1400, price: 0 },
    bike: { name: "Sprint 600", cls: "Motorbike", style: "bike", len: 20, wid: 7, max: 490, accel: 265, grip: 8, steer: 3.5, mass: .45, hp: 350, price: 14000, bike: true }
  };
  const traffic = { city: ["meridian", "meridian", "pico", "pico", "cab", "comet", "stallion", "mesa", "boxvan", "rancher", "meridian", "bike", "bus", "pico", "velo"], rural: ["rancher", "rancher", "mesa", "meridian", "hauler", "boxvan", "stallion", "pico", "scorpion", "hauler"] };

  const weapons = {
    fist: { name: "Fists", slot: 1, melee: true, dmg: 10, rate: .38, range: 22, icon: "fist" },
    pistol: { name: "Kestrel 9", slot: 2, dmg: 24, rate: .26, range: 430, spread: .03, price: 400, ammo: { n: 36, price: 60 }, start: 36, icon: "pistol", pitch: 1 },
    smg: { name: "Viper SMG", slot: 3, dmg: 13, rate: .075, range: 360, spread: .09, auto: true, price: 1500, ammo: { n: 120, price: 140 }, start: 120, icon: "smg", pitch: 1.3, driveby: true },
    shotgun: { name: "Ranchhand 12", slot: 4, dmg: 13, pellets: 8, rate: .85, range: 230, spread: .32, price: 1200, ammo: { n: 16, price: 80 }, start: 16, icon: "shotgun", pitch: .6 },
    rifle: { name: "Longhorn AR", slot: 5, dmg: 28, rate: .11, range: 600, spread: .035, auto: true, price: 3500, ammo: { n: 90, price: 200 }, start: 90, icon: "rifle", pitch: .85 },
    rpg: { name: "Thunder RPG", slot: 6, rocket: true, dmg: 200, rate: 1.4, range: 900, speed: 720, price: 8000, ammo: { n: 3, price: 450 }, start: 3, icon: "rpg" },
    grenade: { name: "Grenades", slot: 7, thrown: true, dmg: 180, rate: .9, range: 320, price: 300, ammo: { n: 5, price: 300 }, start: 5, icon: "grenade" }
  };
  const weaponOrder = ["fist", "pistol", "smg", "shotgun", "rifle", "rpg", "grenade"];

  // ---------------------------------------------------------------- clothing
  // slot, name, price, tier, color(s), style
  const clothes = [
    { id: "hat-none", slot: "hat", name: "No hat", price: 0 },
    { id: "cap-red", slot: "hat", name: "Red cap", price: 45, style: "cap", color: "#c9493a", tier: "budget" },
    { id: "cap-blue", slot: "hat", name: "Navy cap", price: 45, style: "cap", color: "#2f4a6b", tier: "budget" },
    { id: "cap-sand", slot: "hat", name: "Canvas cap", price: 55, style: "cap", color: "#d6b176", tier: "budget" },
    { id: "beanie", slot: "hat", name: "Knit beanie", price: 40, style: "beanie", color: "#58705a", tier: "budget" },
    { id: "bucket", slot: "hat", name: "Bucket hat", price: 60, style: "bucket", color: "#e6dcc0", tier: "budget" },
    { id: "bandana", slot: "hat", name: "Bandana", price: 35, style: "bandana", color: "#2b5fa8", tier: "budget" },
    { id: "cowboy", slot: "hat", name: "Cattleman hat", price: 140, style: "cowboy", color: "#8a6440", tier: "budget" },
    { id: "fedora", slot: "hat", name: "Silk fedora", price: 420, style: "fedora", color: "#2b2b30", tier: "lux" },
    { id: "beret", slot: "hat", name: "Wool beret", price: 300, style: "beret", color: "#7b2d3a", tier: "lux" },
    { id: "glasses-none", slot: "glasses", name: "No glasses", price: 0 },
    { id: "shades", slot: "glasses", name: "Wraparound shades", price: 60, style: "shades", color: "#1d1f24", tier: "budget" },
    { id: "aviators", slot: "glasses", name: "Gold aviators", price: 380, style: "aviators", color: "#c9a14a", tier: "lux" },
    { id: "round", slot: "glasses", name: "Round frames", price: 260, style: "round", color: "#5a3b2a", tier: "lux" },
    { id: "visor", slot: "glasses", name: "Sport visor", price: 90, style: "visor", color: "#e46d4e", tier: "budget" },
    { id: "tee-sun", slot: "top", name: "Sunset tee", price: 0, style: "tee", color: "#df9663", tier: "budget" },
    { id: "tee-white", slot: "top", name: "White tee", price: 30, style: "tee", color: "#ecebe4", tier: "budget" },
    { id: "tee-black", slot: "top", name: "Black tee", price: 30, style: "tee", color: "#2a2b2e", tier: "budget" },
    { id: "tank", slot: "top", name: "Tank top", price: 25, style: "tank", color: "#e9e4d4", tier: "budget" },
    { id: "hoodie", slot: "top", name: "Grey hoodie", price: 85, style: "hoodie", color: "#8a8d8f", tier: "budget" },
    { id: "flannel", slot: "top", name: "Flannel shirt", price: 70, style: "flannel", color: "#a43c33", color2: "#2b2b2b", tier: "budget" },
    { id: "denim", slot: "top", name: "Denim jacket", price: 140, style: "jacket", color: "#527ea4", tier: "budget" },
    { id: "hawaiian", slot: "top", name: "Hibiscus shirt", price: 95, style: "hawaiian", color: "#2f8f8a", color2: "#f2c94c", tier: "budget" },
    { id: "track", slot: "top", name: "Track jacket", price: 110, style: "track", color: "#2a6e3f", color2: "#f2f0e6", tier: "budget" },
    { id: "work", slot: "top", name: "Sage work shirt", price: 85, style: "tee", color: "#759c79", tier: "budget" },
    { id: "leather", slot: "top", name: "Leather jacket", price: 650, style: "jacket", color: "#3a2a22", tier: "lux" },
    { id: "suit-black", slot: "top", name: "Black suit", price: 1200, style: "suit", color: "#202227", color2: "#f2efe6", tier: "lux" },
    { id: "suit-white", slot: "top", name: "Ivory suit", price: 1400, style: "suit", color: "#ebe3cf", color2: "#2b5fa8", tier: "lux" },
    { id: "silk", slot: "top", name: "Silk shirt", price: 520, style: "hawaiian", color: "#7b2d6a", color2: "#e9b6d8", tier: "lux" },
    { id: "jeans", slot: "pants", name: "Blue jeans", price: 0, style: "long", color: "#3f5675", tier: "budget" },
    { id: "khakis", slot: "pants", name: "Khakis", price: 50, style: "long", color: "#b9a37a", tier: "budget" },
    { id: "black", slot: "pants", name: "Black jeans", price: 60, style: "long", color: "#25262a", tier: "budget" },
    { id: "shorts", slot: "pants", name: "Board shorts", price: 40, style: "shorts", color: "#e07a4f", tier: "budget" },
    { id: "trackpants", slot: "pants", name: "Track pants", price: 70, style: "long", color: "#2a6e3f", tier: "budget" },
    { id: "slacks", slot: "pants", name: "Tailored slacks", price: 480, style: "long", color: "#3c3f47", tier: "lux" },
    { id: "whites", slot: "pants", name: "Linen trousers", price: 420, style: "long", color: "#efe9da", tier: "lux" },
    { id: "sneakers", slot: "shoes", name: "Sneakers", price: 0, style: "sneaker", color: "#e9e6dc", tier: "budget" },
    { id: "boots", slot: "shoes", name: "Work boots", price: 90, style: "boot", color: "#6b4a2e", tier: "budget" },
    { id: "flipflops", slot: "shoes", name: "Flip-flops", price: 15, style: "sandal", color: "#2fa3b5", tier: "budget" },
    { id: "loafers", slot: "shoes", name: "Leather loafers", price: 360, style: "loafer", color: "#3a2316", tier: "lux" },
    { id: "kicks", slot: "shoes", name: "Limited kicks", price: 550, style: "sneaker", color: "#d94a3a", tier: "lux" },
    { id: "extra-none", slot: "extra", name: "Nothing extra", price: 0 },
    { id: "backpack", slot: "extra", name: "Backpack", price: 75, style: "backpack", color: "#c9853a", tier: "budget" },
    { id: "scarf", slot: "extra", name: "Crimson scarf", price: 45, style: "scarf", color: "#c9493a", tier: "budget" },
    { id: "chain", slot: "extra", name: "Gold chain", price: 900, style: "chain", color: "#e8c35a", tier: "lux" },
    { id: "watch", slot: "extra", name: "Diamond watch", price: 2500, style: "watch", color: "#dfe8ee", tier: "lux" },
    // gang colours (worn by gangsters, never sold)
    { id: "jh-track", slot: "top", name: "JH track jacket", price: 0, style: "track", color: "#1f8a7a", color2: "#e8f2ee", tier: "gang" },
    { id: "jh-tee", slot: "top", name: "JH tee", price: 0, style: "tee", color: "#2fb39d", tier: "gang" },
    { id: "jh-cap", slot: "hat", name: "JH cap", price: 0, style: "cap", color: "#1f8a7a", tier: "gang" },
    { id: "skz-tank", slot: "top", name: "Skullz vest", price: 0, style: "tank", color: "#1d1d1f", tier: "gang" },
    { id: "skz-jacket", slot: "top", name: "Skullz leather", price: 0, style: "jacket", color: "#5a1a1e", tier: "gang" },
    { id: "skz-bandana", slot: "hat", name: "Red bandana", price: 0, style: "bandana", color: "#c8323a", tier: "gang" },
    { id: "yb-hoodie", slot: "top", name: "YB hoodie", price: 0, style: "hoodie", color: "#6f45c2", tier: "gang" },
    { id: "yb-tee", slot: "top", name: "YB tee", price: 0, style: "tee", color: "#9a63e6", tier: "gang" },
    { id: "yb-beanie", slot: "hat", name: "YB beanie", price: 0, style: "beanie", color: "#4b2d8a", tier: "gang" },
    // mall fashion (sold only at Threadline in the malls)
    { id: "snapback", slot: "hat", name: "Snapback", price: 65, style: "cap", color: "#1e1f24", tier: "mall" },
    { id: "cap-mint", slot: "hat", name: "Mint dad cap", price: 55, style: "cap", color: "#8fd0b8", tier: "mall" },
    { id: "sportshades", slot: "glasses", name: "Sport shades", price: 120, style: "shades", color: "#3a5f8a", tier: "mall" },
    { id: "batik", slot: "top", name: "Batik shirt", price: 160, style: "hawaiian", color: "#7a4a2a", color2: "#e0b45a", tier: "mall" },
    { id: "jersey", slot: "top", name: "Football jersey", price: 120, style: "tee", color: "#c7353a", tier: "mall" },
    { id: "puffer", slot: "top", name: "Puffer jacket", price: 240, style: "jacket", color: "#e2a63a", tier: "mall" },
    { id: "varsity", slot: "top", name: "Varsity jacket", price: 210, style: "track", color: "#23345a", color2: "#efe6cf", tier: "mall" },
    { id: "polo", slot: "top", name: "Pique polo", price: 75, style: "tee", color: "#3f7fbf", tier: "mall" },
    { id: "cargo", slot: "pants", name: "Cargo pants", price: 95, style: "long", color: "#6b6a4a", tier: "mall" },
    { id: "joggers", slot: "pants", name: "Joggers", price: 80, style: "long", color: "#4a4d55", tier: "mall" },
    { id: "bermudas", slot: "pants", name: "Bermudas", price: 60, style: "shorts", color: "#b9a37a", tier: "mall" },
    { id: "runners", slot: "shoes", name: "Running shoes", price: 180, style: "sneaker", color: "#3fb6c9", tier: "mall" },
    { id: "slides", slot: "shoes", name: "Slides", price: 35, style: "sandal", color: "#1e1f24", tier: "mall" },
    { id: "sling", slot: "extra", name: "Sling bag", price: 90, style: "backpack", color: "#2a2b2e", tier: "mall" },
    { id: "smartwatch", slot: "extra", name: "Smart watch", price: 450, style: "watch", color: "#30343a", tier: "mall" }
  ];
  const clothesById = Object.fromEntries(clothes.map(c => [c.id, c]));
  const slots = ["hat", "glasses", "top", "pants", "shoes", "extra"];
  const slotNames = { hat: "Hats", glasses: "Glasses", top: "Tops", pants: "Pants", shoes: "Shoes", extra: "Extras" };
  const defaultLook = { skin: "#c69672", hair: "#3a2c22", hat: "hat-none", glasses: "glasses-none", top: "tee-sun", pants: "jeans", shoes: "sneakers", extra: "extra-none" };
  const pedSkins = ["#f1c9a5", "#e0ac84", "#c69672", "#a8744f", "#8a5a3c", "#6b4430", "#4a2f22"];
  const pedHair = ["#2a1e16", "#4a3324", "#8a5a30", "#d6b06a", "#1a1a1a", "#9a9a9a", "#6b2f1f"];
  function randomLook(r) {
    const by = s => clothes.filter(c => c.slot === s && c.tier !== "gang"); // civilians never wear gang colours
    const pickS = (s, chanceNone = 0) => { const list = by(s); return r() < chanceNone ? list[0].id : list[1 + Math.floor(r() * (list.length - 1))].id; };
    return { skin: pedSkins[Math.floor(r() * pedSkins.length)], hair: pedHair[Math.floor(r() * pedHair.length)], hat: pickS("hat", .7), glasses: pickS("glasses", .75), top: pickS("top"), pants: pickS("pants"), shoes: pickS("shoes"), extra: pickS("extra", .85) };
  }

  // ---------------------------------------------------------------- paint shop
  const paints = [
    ["Burnt coral", "#db7053"], ["Seafoam", "#69aaa2"], ["Marigold", "#edc668"], ["Storm blue", "#7495ac"], ["Ivory", "#e5d9ba"], ["Mulberry", "#ab6471"],
    ["Gunmetal", "#4c5a63"], ["Silver", "#b9c2c4"], ["Racing green", "#3f6b4f"], ["Copper", "#d9a05b"], ["Midnight", "#2f3b52"], ["Pearl", "#f1ede4"],
    ["Candy red", "#c8302c"], ["Electric lime", "#9fd13a"], ["Hot pink", "#e55ca0"], ["Jet black", "#1b1c1f"], ["Sky", "#7fc2e8"], ["Royal purple", "#5b3c8f"]
  ].map(([name, color]) => ({ name, color }));
  const liveries = [
    { id: "none", name: "Plain", price: 0 },
    { id: "stripes", name: "Racing stripes", price: 250 },
    { id: "twotone", name: "Two-tone", price: 200 },
    { id: "flames", name: "Hot-rod flames", price: 400 },
    { id: "checker", name: "Checker roof", price: 350 },
    { id: "number", name: "Race number", price: 300 }
  ];
  const neons = [
    { id: "", name: "No neon", price: 0 },
    { id: "#45e0ff", name: "Ice blue neon", price: 500 },
    { id: "#ff4fd8", name: "Magenta neon", price: 500 },
    { id: "#6dff6a", name: "Toxic green neon", price: 500 },
    { id: "#ffb347", name: "Amber neon", price: 500 },
    { id: "#ff3b3b", name: "Red neon", price: 500 },
    { id: "#b18cff", name: "Violet neon", price: 500 }
  ];
  const sprayPrices = { quick: 100, primary: 150, secondary: 100, repair: 60 };

  const dealers = {
    budget: ["pico", "meridian", "rancher", "boxvan", "stallion", "bike"],
    lux: ["comet", "velo", "phantom", "mesa", "bike"],
    offroad: ["rancher", "mesa", "scorpion", "hauler"]
  };

  // food heals: every food place has its own menu (venue.menu); items are [name, price, heal]
  const MENUS = {
    basic: [["Snack", 8, 20], ["Combo meal", 15, 50], ["Family feast", 30, 100]],
    burger: [["Fries", 5, 12], ["Cheeseburger", 9, 30], ["Double combo", 16, 55], ["Milkshake", 6, 15]],
    tacos: [["Street tacos", 7, 25], ["Loaded burrito", 12, 45], ["Nachos grande", 15, 55], ["Horchata", 4, 10]],
    diner: [["Bottomless coffee", 3, 8], ["Pancake stack", 9, 30], ["Steak & eggs", 18, 60], ["Apple pie", 6, 20], ["Family feast", 30, 100]],
    mart: [["Chips", 3, 8], ["Sandwich", 6, 20], ["Energy drink", 4, 12], ["Bandages", 12, 25]],
    hawker: [["Chicken rice", 4, 35], ["Nasi lemak", 4, 40], ["Roti prata", 3, 25], ["Satay (10 sticks)", 8, 50], ["Hokkien mee", 5, 40], ["Mee rebus", 4, 35], ["Kopi", 2, 8], ["Sugarcane juice", 3, 10]],
    foodcourt: [["Chicken rice", 5, 35], ["Nasi lemak", 6, 40], ["Laksa", 7, 45], ["Char kway teow", 7, 45], ["Ban mian", 6, 40], ["Mala xiang guo", 12, 70], ["Teh tarik", 2, 8], ["Iced lemon tea", 2, 8]],
    cafe: [["Kaya toast set", 5, 30], ["Soft-boiled eggs", 3, 15], ["Kopi-O", 2, 8], ["Teh-C", 2, 8]],
    bubbletea: [["Brown sugar milk", 6, 15], ["Taro milk tea", 5, 12], ["Passionfruit green tea", 5, 12]],
    pharmacy: [["Plasters", 8, 15], ["Painkillers", 15, 30], ["First-aid kit", 45, 70], ["Vitamin water", 4, 8]]
  };
  const menus = {}, foodById = {};
  for (const [m, list] of Object.entries(MENUS)) menus[m] = list.map(([name, price, heal], k) => (foodById[m + ":" + k] = { id: m + ":" + k, name, price, heal }));
  const food = menus.basic;

  const cheats = [
    { code: "GIMMECASH", desc: "+$50,000" },
    { code: "FULLKIT", desc: "All weapons, ammo and armor" },
    { code: "PATCHUP", desc: "Full health, armor and repair" },
    { code: "COOLDOWN", desc: "Clear wanted level" },
    { code: "BADDAY", desc: "+2 wanted stars" },
    { code: "SUPERCAR", desc: "Spawn a Phantom X" },
    { code: "TIMEWARP", desc: "Skip ahead 6 hours" },
    { code: "BLASTOFF", desc: "Launch the nearest cars into the air" }
  ];

  return { vehicles, traffic, weapons, weaponOrder, clothes, clothesById, slots, slotNames, defaultLook, randomLook, pedSkins, paints, liveries, neons, sprayPrices, dealers, food, menus, foodById, cheats };
})();
