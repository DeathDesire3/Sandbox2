# Sundown County — Design v2

An original, top-down, single-player open-world sandbox in the spirit of the classic crime-sandbox games. No story and no mission chain. You spawn outside a motel with some cash and a car, and everything is optional: drive, race, shoot, get chased, shop, buy cars and houses, explore the forest and desert.

All names, art and routes are original. Everything is generated in code: no asset downloads and no build step. Open `index.html`, or serve the folder, and play.

---

## 1. Review of the v1 build (Codex)

**Keep**
- Deterministic, streamed block world. Cached 320×320 tiles. Pure-JS modules with no build.
- The faded pixel-art palette: warm concrete, palms, turquoise pools and readable shop signs.
- Headless simulation that runs in Node for tests. Local saves with recoverable failures.
- County map with waypoints and fast travel. The time-trial and freight concepts.

**Problems this version fixes**
| Area | v1 | v2 target |
| --- | --- | --- |
| City layout | Every block is the same size on a perfect grid, with about 8 repeated block templates | Avenues and streets, 2×2 superblocks, downtown towers, a river with bridges, a beach and ocean, districts with their own look |
| Traffic | Ghost cars computed from a formula. They pass through each other and you, and never stop | Physical cars that follow lanes, stop at traffic lights and behind other cars, turn at junctions, crash and can be carjacked |
| Pedestrians | Fixed back-and-forth tracks | Walk the sidewalks, cross at crosswalks, flee gunfire, can be hit, drop cash, some fight back |
| Guns | One "sidearm" whose bullets hit nothing. The range is a button-clicking minigame | 7 weapons with ammo, hitscan bullets, tracers, explosives, melee, aiming, drive-by |
| Police | 1 star max. One car that fines you $90 on touch | 5-star wanted level. Patrol cars that chase and ram, cops on foot who arrest or shoot, helicopter at 4★+, BUSTED / WASTED |
| Vehicles | 3 models, no damage | 14 models (compact to semi truck, bike, bus, police). Drift handling, damage, smoke, fire, explosions |
| Shops | 3 shirts, 2 accessories, 6 paint colours, dealer replaces your only car | Outfit slots (hat, glasses, top, pants, shoes, extra) with a live preview. Paint, two-tone liveries and neon. Respray clears your wanted level. 3 dealers, an owned-car garage, buyable properties |
| Races | 4-gate squares, ghost pace car, camera nudge as "cutscene" | Race circles with a letterbox flyover cutscene, title card and start-light countdown. 3 AI rivals, positions, laps. 9 routes in the city, forest, desert and airport |
| Presentation | Header bar eats the screen. Square radar. No day/night or sound | Fullscreen view, speed-based zoom, circular radar with GPS line, day/night lighting with headlights and street lamps, synthesized sound, touch joystick |

---

## 2. World

**Scale.** 256 × 192 blocks of 320 units = **81,920 × 61,440 units**. The city alone is **120 × 128 blocks** (15,360 blocks), bigger than the whole v1 city. At a supercar's top speed (~520 u/s) a straight west-to-east crossing takes about 2½ minutes. The map's fast travel keeps the size optional.

```
 col: 0        70                        ~152       190       256
row 0 ┌────────────── PINEWOOD FOREST ──────┊─────┐ REDROCK DESERT ─┐
      │   lake ◯                            ┊river│        ✈ airport │
   40 │          ┌──────── PALM CITY ───────┊─────┐                  │
      │ Pinecrest│ North Terrace            ┊     │                  │
      │  (town)  │ Old West │ Midtown│Downtown┊ East│     Dustwater    │
      │          │   End    │ Palm District  ┊Foundry      (town)    │
  168 │          └─ Southbank ── Ocean Drive ┊─────┘                  │
      │~~~~~~~~~~~~~~~~~~~ beach / pier ~~~~~┊~~~~~~~~~~~~~~~~~~~~~~~~│
  192 └───────────────────────── OCEAN ─────────────────────────────┘
```

**Regions** (block coordinates, `World.region(i, j)`):
- **City.** Bounding box `x 62–198, y 32–168`, but the real outline is `cityShape()`: a lumpy, noise-shaped blob (~12,000 blocks) that widens along the coast in the south. Streets exist only next to city blocks, so the edge is ragged. Districts: North Terrace (villas, gardens), Old West End (shops, row houses), Midtown (apartments), Downtown (towers, plazas), Palm District (motels, start area), East Foundry (industry, docks, east of the river) and Southbank (resort strip on the beach).
- **Towns.** Pinecrest (forest, `14–24 × 60–70`) and Dustwater (desert, `208–218 × 92–102`), each with services.
- **Airport** `198–230 × 40–56`. Open tarmac with runways and hangars, plus a drag strip.
- **Forest** to the west and north, with a lake. **Desert** to the east and south-east, with mesas and stunt ramps. The boundary is a wavy diagonal.
- **Water.** A river runs north to south through the forest and the east side of the city into the ocean. Its smooth centre is `riverX(y)`. The ocean fills the south edge, with a beach band above it. Water is a solid barrier for people and cars. Bridges and the pier are the only ways across. (Swimming and sinking cars are on the roadmap.)

**Roads** come in two kinds.
- **City and town grid.** Axis-aligned streets on block boundaries. `vroad(i, j)` and `hroad(i, j)` return 0 for none, 1 for a street (half-width 30) or 2 for an avenue (half-width 46). Avenues run every 8 blocks. The city is cut into 2×2 cells, and each cell can merge into one 2×2 lot, two 2×1 or 1×2 lots, or a single 2×1 or 1×2 lot. Merging removes streets, so blocks vary in size and many junctions are T-junctions.
- **Curved roads.** Catmull-Rom splines between graph nodes (`World.polys`). Classes: 1 country road, 2 ramp or boulevard, 3 expressway (6 lanes, half-width 54, concrete median).
  - **Sundown Beltway:** traced about 5 blocks outside the city outline (sampled by angle, smoothed and pushed clear of streets). It runs from the west end of Ocean Drive to the east end, with ramps into 11 avenues and a bridge over the river. Its junctions are generated, and other roads join it by name (`JN("rampW88")`, `JN("beltNW")` and so on).
  - **Interchanges:** each ramp is a Y — two one-lane "Beltway exit" slip roads leave the Beltway 3 nodes either side of the junction, merge at a fork node 3 blocks inward, and a 4-lane "Beltway ramp" carries on to the avenue.
  - **Roundabouts:** about 16 avenue × avenue crossings (hashed, never on race nodes, ramp ends, venues or suburbs) become roundabouts: radius 64 asphalt, a radius 24 planted island (solid), give-way dashes, no traffic lights. Traffic circles anticlockwise and exits on the lane it wants.
  - **Non-grid zones** (`ZONES`, avenue-aligned rectangles placed clear of races, venues, ramps and water; their inner grid lines are removed):
    - *Suburbs* (Hillcrest Heights, Terrace Hills, Coral Gardens, Mesa Vista, Westbrook, Eastgate Park, Ridgeview): winding streets meet at a mini-roundabout, and each arm has a cul-de-sac ("… Court") with a turning bulb where cars U-turn. Lots are scattered houses on one lawn. Traffic: 9 cars.
    - *Circus plaza* (Midtown Circus): 8 streets (4 straight avenues, 4 pinwheel diagonals) meet at a radius-104 roundabout around a fountain park. Traffic: 12 cars.
    - *Tilted-grid estate* (Tannery Works, inspired by Kallang / Geylang Bahru): streets on a lattice rotated ~34°, with Kallang Way (4 lanes) as its spine. Ways out run along each street to the nearest avenue node, so diagonals meet the grid with a bend. About 30% of cross lanes are knocked out and half of those leave dead-end lanes with turning bulbs. A straight canal (`CANAL`, part of `water()`) runs through it with bridges. Lots are warehouses, containers and factories.
    - *Old towns* (Old Harbor; Marina Quarter has no mini-roundabouts): a 5×3 warped lattice of free junctions joined by crooked lanes (Market Street, Cobble Lane…). About 30% of links are knocked out (each junction keeps ≥2 ways out), giving T-junctions and odd-shaped blocks; 4-way junctions become mini-roundabouts. Lots are packed terraced shops and houses.
    - Free-junction roundabouts are `miniRb` entries `{ key, x, y, r, isl }`; cars stop queuing lane points at the circle's edge, then circle anticlockwise at radius (r + isl) / 2.
  - **Boon Lay Way** (inspired by the Singapore road): a 6-lane arterial with a planted median, 116 blocks long. It curves from the west Beltway ramp (g78,120) to the east one (g190,120): past the Palm Strip and St. Clare Hospital, over the river, through East Foundry. Grid lines inside its corridor (`artMask`, blocks within 0.65 of the curve) are removed. Each crossing avenue meets it at a junction with traffic lights (`signals`: main road 11 s green, side road 9 s, 2 s amber; cars queue a stop point 84 units out and brake from 360 units). Traffic on it cruises about 30% faster than on city streets, and prefers going straight.
  - **Junction mix:** remaining grid crossings are 4-way with lights; merged blocks and the zone edges leave plenty of 3-way T-junctions.
  - **Route 1 and Route 9:** expressways to Pinecrest and Dustwater.
  - **Country roads:** Lakeshore Road, Timber Trail, Mesa Road, Airfield Road and Airfield Way.
  - A curved road ends at a city/town grid node (leaving along an axis, so lanes, lights and crosswalks line up) or at a free junction.
- Both kinds form one graph. `findPath` runs A* over grid nodes and junctions with a turn penalty, so GPS, cops and races use expressways. Traffic follows lane polylines on curved roads, slows for bends, and picks exits at junctions. Segments are spatially indexed per block (`segsAt`) for collision, rendering and spawning.

**Lots.** Each block belongs to a lot: 1×1, or a 2×2 superblock in the city. A lot is generated once from its coordinates and district. It holds buildings, props such as trees, lamps, benches and pools, ground patches, parked cars, and light sources, all in world coordinates. Tiles draw every lot item that overlaps them, so big lots render seamlessly. Collision uses the same lot data.

**Venues** (`World.places`) are fixed lots with a service, a sign and a marker on the sidewalk side. See §4.

---

## 3. Simulation

Everything below runs headless in `game/sim.js` and `game/entities.js` and is testable in Node.

### Vehicles
- Arcade physics. Velocity is split into forward and lateral parts. Grip reduces lateral velocity, and the handbrake lowers grip so the car drifts. Steering scales with speed.
- Cars collide with each other as two circles along the body and push each other by mass. Building contacts slide and bounce.
- Health per model. Below 35% the car smokes. At 0 it catches fire and explodes after about 4 s (90-unit blast that chains to other cars). The wreck stays.
- Ramps launch cars into the air. While airborne the car only follows gravity, and its shadow separates.

### Traffic AI
- Traffic spawns on road segments 700–1100 units from the player and despawns beyond 1500.
- A car drives a lane polyline using pure pursuit. At each node it picks a random exit, only U-turning at a dead end, and turns along entry and exit points.
- It stops for red lights at city intersections with 3+ branches. Lights are a cycle per node, offset by a hash, and are drawn as poles.
- It brakes for cars, peds and the player ahead, and honks when blocked.
- A hard hit or gunfire makes the driver panic and floor it, or bail out. An unstuck timer despawns stuck cars when they're off-screen.

### Pedestrians
- Peds walk between sidewalk corner points around each node and cross at crosswalks. They flee from gunfire and explosions, can be run over or shot, and drop cash.
- 25% are "tough" and punch back. Beach peds wander on the sand.

### Combat
| Weapon | Slot | Notes |
| --- | --- | --- |
| Fists | 1 | Always owned. Melee with knockback |
| Kestrel 9 pistol | 2 | Accurate semi-auto |
| Viper SMG | 3 | Fast and sprayy. Also used for drive-bys |
| Ranchhand shotgun | 4 | 8 pellets, short range |
| Longhorn rifle | 5 | Long range, full-auto |
| Thunder RPG | 6 | Explosive rocket projectile |
| Grenades | 7 | Thrown, 2 s fuse |

- Bullets are hitscan. A ray stops at buildings and hits the nearest ped or vehicle. Tracers and muzzle flash are effects only.
- Mouse aims on foot. With the keyboard only, J fires with a soft lock-on. Touch auto-aims at the nearest target in front.
- Body armor absorbs damage first.

### Wanted level (0–5★)
- Crimes add heat: shooting near people, hitting or killing peds, carjacking in view of a cop, hurting cops, destroying cars and robbing stores. Heat thresholds map to stars.
- Cop cars spawn by star count (2/4/6/8/10). They chase on roads and ram from 2★. Officers get out to arrest you at 1★ and shoot from 2★. A helicopter with a searchlight joins at 4★.
- Stay out of sight for `8 + 4×stars` seconds and the stars drop one at a time while they flash. A respray clears them instantly.
- **BUSTED:** a cop holds you while you're slow or on foot. Fine of $250 per star, respawn at Central Precinct.
- **WASTED:** HP reaches 0. $100 hospital fee, respawn at the nearest hospital.

### Gangs (`game/gangs.js` for strategy, `entities.js` for behaviour)
- **Four gangs:** JH Gang (teal, Old West End and west Midtown), Bloody Skullz (red, East Foundry and east Southbank), Young Bloods (purple, Palm District and west Southbank), and the Giorno Family (gold, Downtown and North Terrace). East Midtown is neutral.
- **Turf:** the city is split into 8×8-block cells, each with an owner and a hold (0–100). Off-screen clashes along borders every 35–75 s chip at the hold; at 0 the cell flips. On-screen raids: when you're near a border, a rival crew of 3–4 marches on the block. Kills there move the hold (defender killed −9, raider killed +4 for the defender).
- **Gangsters** wear gang colours (tier "gang" clothes, never sold or worn by civilians), stand in crews of 2–3 at corners, and carry pistols, SMGs and shotguns (Giorno: rifles). About 14% of traffic in a turf is gang cars in gang colours. Every 20–55 s a crew member commits a crime: a mugging, a carjacking (pulls the driver out and drives off) or shooting a bystander. Police send a two-officer patrol (state `copgang`) that shoots it out with them and arrests badly hurt gangsters. Rival gangsters fight on sight, and the shooter's gang is credited (`by: "gang:<id>"`).
- **War on you:** heat 0–100 per gang. A kill adds 13 (lieutenant 38, leader 70; Giorno 16/45/100); hitting a member adds a little; rivals' heat drops 3 per kill. Heat cools 0.12/s (0.05/s inside their turf), and dying cuts it by 40%. War levels at 15/45/80: **1 Hostile** (members attack you in their turf), **2 At war** (a hit squad car hunts you anywhere, with drive-bys, then piles out), **3 Blood feud** (two squads, SMGs and shotguns). The HUD shows tags like "JH ●●○" under the stars.
- **Notables:** each gang has a leader at its HQ (3 bodyguards) and two lieutenants (2 guards each), all named, with name tags in the world and bigger dots on the radar. Taking one out cuts gang strength, raises heat hard, and pays the police **Gang Unit bounty** ($5,000 leader, $2,000 lieutenant). A successor steps up after a game day (a 24-minute countdown that's saved with the game).
- **Police Gang Unit file** (Pause → Gang file, or the map): turf size, strength, heat on you, crimes logged (murders, carjackings, robberies), members down (by you, police or rivals), arrests, turf won and lost, notables with status and bounty, and a feed of recent incidents. Off-screen crimes and arrests keep the feed going.
- **Giorno Family (the mafia):**
  - The police are on their payroll: no patrols respond to their crimes, and 70% of their crimes are never logged.
  - Their bosses are protected (no bounties), and killing a soldier is a 4.2-heat crime, roughly 2★.
  - At war level 2+, being in their turf gets a dirty cop to call you in (1★, every 150 s).
  - Soldiers don't do street crime or raid turf; the Family rarely pushes, and its turf holds 1.6× harder.
  - The Godfather (Don Salvatore Giorno, 4 bodyguards) moves between three spots every 6–12 minutes, never while you're nearby. The map shows only "whereabouts unknown".
  - He orders hits on rival notables off-screen every 4–8 minutes ("found dead, police have no leads").
  - War on you is never announced openly: there's word on the street, then disguised hitmen (random civilian clothes, no ring or radar dot until they draw at about 70 units), 1–2 at a time.
  - At level 2+, the car you left parked for 40+ s may be rigged with a car bomb (35% when you get in): 3.6 s of speeding-up beeps, then it blows.
  - Squads come only at a blood feud.
  - **Money:** the **Giorno Grand Casino** in Downtown (128,90): burgundy and gold palace, red carpet, fountains, valet supercars. Inside are slots (weighted reels, ~15% house edge; pairs return the bet, triples pay 8×–100×), roulette (single zero; even-money bets or 36× on a number) and blackjack (dealer stands on 17, 3:2 naturals, double down). Max bet $1,000. Losses feed the Family's take and strength. Up $8k in a session and the pit boss watches you; up $20k and you're walked out for a game day. You can't get in while at war with the Family, or in a car. The Godfather sometimes holds court outside (4th hiding spot).
  - **Protection rackets:** every 60–130 s while you're in Family turf, two collectors walk the sidewalk to a storefront (a sign building, a Family-turf venue, or any frontage with a name like "Rossi's Trattoria"). The owner steps out: 78% pay $150–600 (it goes to the Family's take), the rest refuse and get beaten, with a shot fired. Kill a collector to drop the envelope with his cash. Robbing a register in Family turf adds 18 heat ("That store pays the Giorno Family for protection").
  - The Gang file lists the Family's fronts and estimated take (casino and protection).

### Time and lighting
The game clock runs 1 real second = 1 game minute. Night falls from 19:30 to 06:00. Street lamps, venue signs, headlights, tail lights, neon underglow and the police searchlight light up the darkness overlay.

---

## 4. Activities and venues

| Venue | Where | What |
| --- | --- | --- |
| Palm Motel | Palm District | Start safehouse: save, garage |
| Thread Supply / Maison Vale | Palm / Downtown | Budget and luxury clothes: hat, glasses, top, pants, shoes, extra. Preview, owned items are free to re-wear |
| Tin Can Arms / Harbor Arms / Desert Arms | Palm / East Foundry / Dustwater | Weapons, ammo, armor. Tin Can also runs the target range |
| Sunset Customs + 3 more spray shops | Palm, East Foundry, Pinecrest, Dustwater | Drive in, the door-close cutscene plays, the car is repaired and your wanted level cleared. Primary/secondary colour, livery (stripes, two-tone, flames, checker), neon |
| Vista Motors / Apex Autohaus / Dustwater Trucks | Palm / North Terrace / Dustwater | Buy cars. A purchase joins your garage and is delivered to the lot with a reveal cam |
| Properties | Downtown Loft, Terrace Villa, Beach House, Forest Cabin, Desert Ranch | Buyable safehouses: respawn point, save, garage |
| St. Clare Hospital, Pinecrest and Dustwater clinics | — | Heal, respawn after WASTED |
| Central Precinct | Downtown | Respawn after BUSTED |
| Food: Burger Shack, Taco Loco, Dustwater Diner, marts | Around the city and towns | Each has its own menu (`Data.menus`); every item restores health (capped at 100, no buying when full). Aim a gun at the cashier to rob the register (+2★) |
| Boon Lay / Tannery Hawker Centres | West End / by Tannery Works | Local dishes: chicken rice, nasi lemak, roti prata, satay, Hokkien mee, mee rebus, kopi, sugarcane juice |
| Malls: Boon Lay Point, Galleria Downtown, Marina Square | West End (by Boon Lay Way) / Downtown / east of the river | Walk in (on foot, not while wanted) and walk around inside (`game/interior.js`). B1 is a food court: six hawker stalls, each selling its own dishes (chicken rice, nasi lemak, laksa, char kway teow, mala, drinks), tables with seated diners, and a FairMart supermarket. L1–L3 each have 4 shop units: real shops where you walk up to the cashier to buy (fashion, boutique, Kopi & Kaya, Boba Bliss, pharmacy, outdoor gear), and browse-only fillers. L1 has the entrance, a fountain atrium and a directory kiosk; L2 and L3 have an atrium void with glass railings. Escalators (UP/DOWN pads) link the floors, and shoppers wander about. No weapons inside. The street pauses while you're in; save, map and GPS use the door position |
| Mosques: Masjid Al-Falah, An-Nur, Darul Aman, Al-Ikhlas, Ar-Rahman | West End, Palm, East Foundry, North Terrace, Southbank | Landmarks: white prayer hall with a domed roof, minaret, courtyard fountain and palms. Shown under Sights on the map |
| County Dispatch | East Foundry | Freight runs, from short city hops to cross-county hauls |
| Taxi jobs | Any taxi | Press **T** in a taxi to go on duty. Pick up fares, beat the timer |
| Races | 9 circles | Stop in the checkered circle to start the cutscene and countdown, then race 3 rivals. Prize by place, best times saved |
| Stunt jumps | Ramps in the desert, airport and docks | Slow-motion airtime, cash bonus the first time |
| Hidden packages | 50 across the county | $250 each, and a reward for all 50 |
| Cheats | Type during play | Listed in the Field guide |

**Races:** Palm Strip Sprint, Downtown Circuit (2 laps), River Run (bridges), Ocean Drive Dash, Terrace Loop, Beltway Blast (expressway), Pinewood Run, Redrock Rally, Airport Drag, Boon Lay Sprint (the length of Boon Lay Way, through 12 sets of lights) and the Sundown Grand Tour (cross-county). Routes are built at load time by an A* search on the road graph with a turn penalty, from a list of via-nodes, so they always follow real roads.

---

## 5. Controls

| Keyboard / mouse | Action |
| --- | --- |
| WASD / arrows | Walk, or drive: the car heads the screen direction you press (diagonals work; press away from the car to reverse) |
| Shift | Sprint on foot |
| Space | Handbrake |
| F | Enter or exit a vehicle. Carjack an occupied one |
| E | Use a shop, property or race, or rob a store |
| Mouse + left click, or J | Aim and fire. Drive-by while in a car |
| Q / wheel / 1–7 | Change weapon |
| G | Throw grenade (when owned) |
| H | Horn. In a police car: siren |
| T (or E in a cab) | Taxi duty |
| M | Map. Tap a destination for a GPS route |
| C | Camera zoom |
| Esc / P | Pause |

**Touch:** a left virtual joystick (steer and throttle when driving), the car drives toward the direction you push, plus buttons for Car, Use, Fire, Weapon, Run/Handbrake and Map. Fire auto-aims.

---

## 6. Code layout

| File | Responsibility |
| --- | --- |
| `game/world.js` | Dimensions, regions, water, road graph and classes, lots, venues, race definitions, A* routing |
| `game/data.js` | Vehicle models, weapons, clothing, paints and liveries, shop catalogs, properties, cheats |
| `game/entities.js` | Vehicle physics, traffic AI, pedestrians, police, damage, explosions, projectiles |
| `game/sim.js` | Player, input mapping, combat, wanted level, shops, garage, races, jobs, pickups, saves, the main `tick` |
| `game/audio.js` | WebAudio synth: engine, guns, explosions, siren, UI blips |
| `game/art.js` | Cached tile renderer plus sprites for cars, people, props and effects |
| `game/scene.js` | Camera, world draw, lighting pass, radar, atlas |
| `game/ui.js` | HUD, menus, shop previews, input binding, touch controls, game loop |
| `tests/sandbox.test.cjs` | Node tests: world invariants, routes, driving, shops, saves, races, wanted |

**Conventions for extending**
- New venue: add it to `places` in `world.js` with a stable `id` and `service`. Inventory goes in `data.js`. Saves key everything by `id`.
- New vehicle: add it to `Data.vehicles` with physical stats, then a body style in `Art.car`.
- New race: add it to `races` with via-nodes. A test checks that every route resolves on the road graph and that an AI driver can finish it.
- Keep `sim.js` and `entities.js` free of DOM access so tests can run them.
- The save is versioned (`v: 2`). Bump it and migrate when the shape changes.

---

## 6b. Reliability and debugging

- The frame loop schedules the next frame first and runs tick, draw, HUD and audio each inside a guard, so one error can't freeze the game. Errors go to the log and show a toast at most every 15 s.
- `game/log.js` keeps the last 400 lines in localStorage: session start (version, device), deaths with their cause, respawns, shops, purchases, mall visits, races, wanted changes, mode changes, notices, a state snapshot every 30 s, and every error with its stack. Pause → Bug report shows it with Copy/Share. Nothing leaves the device unless the player shares it.
- On WASTED/BUSTED a **Respawn now** button appears (auto-respawn after 3.4 s). A watchdog forces a respawn if you've been dead for 9 s.

## 7. Status

v2 is implemented as described above. All 11 Node tests pass. They cover world invariants, routes, driving, traffic flow, shops and saves, wanted level and respawn, two full races, stunt jumps, cheats, carjacking and taxi jobs.

Traffic tuning notes: lanes keep to the driver's side through junctions. Deadlocks are broken by nudging past cross-traffic and swerving around wrecks. Cars stuck for more than 14 s are removed when off-screen.

## 8. Roadmap

1. Swimming, boats and cars that sink in water.
2. Interiors: walk into shops and the safehouse.
3. Gang territories with turf wars in East Foundry and the West End.
4. A flyable plane at the airfield.
5. More side jobs: paramedic, firefighter, vigilante, ambulance and fire trucks.
6. A radio with procedural stations.
7. Weather: rain in the city and forest, sandstorms in the desert.
