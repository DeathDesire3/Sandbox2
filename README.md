# Sundown County

An original top-down open-world sandbox in the spirit of the classic crime-sandbox games. There's no story: steal cars, race, shop, get chased, buy property and explore a county with a big city, a forest and a desert. Everything is generated in code, so there's nothing to download and no build step.

## Play on your phone (no installs)

The game is plain HTML and JavaScript. There's no `npm`/`pnpm install` and no build step, so it just needs to be hosted.

1. In a phone browser, open the repo on github.com and go to **Settings → Pages**.
2. Set **Source** to *Deploy from a branch*, choose your branch (for example `main`) and **/ (root)**, then tap **Save**.
3. About a minute later, play at **https://deathdesire3.github.io/Sandbox2/**
4. Optional: in Chrome's ⋮ menu, tap **Add to Home screen** (or **Install app**). It then opens fullscreen like a normal app and works offline.

Phone controls:
- Put your left thumb anywhere on the left side and a joystick appears.
- **FIRE** auto-aims when tapped. Hold it and drag in any direction to aim.
- In a car, push the stick in the direction you want to go and the car drives that way (point behind you to reverse). The **GAS / BRAKE / DRIFT** pedals still work too.
- The pause menu has fullscreen, vibration, camera zoom, a box for typing cheats, and **Bug report**: if something weird happens, open it, tap **Copy log** and paste it to the developer.
- Graphics quality adjusts itself if the phone struggles.

## Play on a computer

Open **index.html** in a modern browser. For a stable save location, or to play on your phone over Wi-Fi, serve the folder:

```sh
python -m http.server 8000
```

Then open **http://localhost:8000**. From a phone on the same Wi-Fi, use your computer's LAN IP with port 8000. Progress autosaves in the browser. Safehouses and properties also have a **Save game** button.

### Controls

| Keyboard & mouse | Touch | Action |
| --- | --- | --- |
| WASD / arrows | Left stick | Walk, or drive: the car goes the way you press on screen (press the opposite way to reverse) |
| Shift | RUN | Sprint |
| Space | DRIFT | Handbrake |
| F | CAR | Get in or out of a car, carjack |
| E | USE | Shops, safehouses, skip race intro, taxi duty |
| Mouse + click, or J | FIRE (auto-aim) | Shoot (drive-by with pistol or SMG) |
| Q / wheel / 1–7 | WPN | Switch weapon |
| G | — | Throw a grenade |
| H | HORN | Horn, or siren in a police car |
| T | USE (in a cab) | Taxi duty |
| M | Map button / radar | County map with GPS routes and fast travel |
| C | Pause → Camera | Camera zoom |
| Esc / P | Pause button | Pause |

## What's in the county

- **Huge map.** 448 × 210 blocks (143 × 67 km of game units), laid out in a map file (`game/mapdata.js`). East of the desert rise the **Redrock Range** mountains, then **the Strait**, then the open **Marina Plain**. The 6-lane **Sundown–Marina Expressway** gets you there: off the Beltway, through the lit **Redrock Tunnel** and straight onto the cable-stayed **Strait Bridge**. The scenic **Coast Road** and the low **Strait Causeway** make a loop back, and the **Strait Run** race takes in the lot. Across the bridge is **Marina City**, a second city inspired by Singapore's centre: Orchard Road's malls, the Civic District's colonial buildings, the shophouse terraces of Chinatown, Bugis and Little India, the towers of Raffles Place and Tanjong Pagar, HDB blocks in Tiong Bahru, the Keppel port, Marina Bay and the River, with each district's streets on their own angle, traffic lights, a fountain roundabout, Nicoll Highway over the Kallang Basin and an expressway tunnel under the bay mouth. Its landmarks: City Hall and the Padang, the Esplanade's spiky domes, Bayfront Sands with its sky park, Supertree Gardens (lit up at night), the Bay Flyer wheel, Clarke Quay and Boat Quay, Fort Canning Hill, the Botanic Gardens, Raffles Place's towers, a temple, a mosque, Bugis Street market, a hawker centre that serves food, and the Helix footbridge across the bay. It has its own services too: Marina General Hospital and the Central Police Division (so you respawn there), the Orchard Gate mall (walk in), Raffles Armoury, Kallang Customs (respray), Marina Motors, a 24/7, a kopitiam, a clothes shop on Haji Lane, flats for sale in Tiong Bahru and on Marina Boulevard, the **FBI Field Office**, and the casino at Bayfront Sands. Palm City alone is 120 × 128 blocks, with uneven block sizes, downtown towers, a river with bridges, and a beach with a pier. The 6-lane **Sundown Beltway** rings the city, with Y-shaped exits and entrance ramps at each interchange. Streets mix grid blocks with traffic lights, T-junctions and roundabouts, six curvy suburbs with cul-de-sacs, a star-shaped "circus" plaza with a fountain, the crooked lanes of Old Harbor and Marina Quarter, and Tannery Works, a tilted-grid industrial estate with a canal. **Boon Lay Way**, a long 6-lane road with a tree-lined median and traffic lights, curves right across the city. Routes 1 and 9 and winding country roads link it to the towns. Out in the county are the Pinecrest and Dustwater towns, Mirror Lake, mesas and Redrock Airfield.
- **Living streets.** Traffic follows lanes, stops at red lights and honks at you. Pedestrians walk the sidewalks, cross at crosswalks, jump out of the way of your car (most of them), panic at gunfire, and some swing back.
- **Cars.** 16 models: compacts, muscle, sports, super and hyper cars, SUVs, pickups, a dune buggy, vans, trucks, a bus, police, an ambulance and a motorbike. They drift, take damage, smoke, catch fire and explode. Ramps launch you for stunt bonuses.
- **Combat.** Fists, pistol, SMG, shotgun, rifle, RPG and grenades, plus body armor.
- **Police.** Up to 5 stars. Running someone over only counts if the police see it. At 1 star patrol cars tail you; from 2 stars they ram. Officers arrest or open fire, a helicopter joins at 4 stars, and at 5 stars the FBI turns up in black SUVs, with agents in suits carrying rifles. Break line of sight to lose them, or drive into a spray shop. Getting caught means **BUSTED**; running out of health means **WASTED**.
- **Shops.**
  - Two clothing stores with a fitting-room preview (hats, glasses, tops, pants, shoes, extras).
  - Three gun stores. Tin Can Arms also has a target range.
  - Four spray shops with a drive-in cutscene: colours, two-tone, stripes, flames, checker, race numbers and neon underglow.
  - Three car dealers with a 12-car garage.
  - Five buyable properties.
  - Three shopping malls (Boon Lay Point, Galleria Downtown, Marina Square) you can walk into and around: four floors joined by escalators, with shoppers, shopfronts and a fountain atrium. Walk up to a cashier to buy (fashion, designer boutique, bubble tea, kopitiam, pharmacy, outdoor gear). The basement food court has hawker stalls and a supermarket.
  - Food heals you. Every food place has its own menu, and the hawker centres and food courts serve local dishes like chicken rice, nasi lemak, laksa and satay.
  - Hospitals, and marts and food stands you can rob.
- **Gangs.** Four gangs hold turf: JH Gang, Bloody Skullz, Young Bloods, and the Giorno Family (the mafia).
  - They mug, carjack, shoot bystanders and fight over territory.
  - Kill their members and they declare war and hunt you down.
  - Named bosses carry police bounties.
  - The Giorno Family has the cops on its payroll, a Godfather nobody can find, disguised hitmen and car bombs. It runs the **Giorno Grand Casino** (slots, roulette, blackjack) and collects protection money from the shops in its turf, which you can watch happen (or interrupt).
  - Pause → **Gang file** for the police intel; the map's **Gangs** tab and **Turfs** button show the territory.
- **Operation High Roller.** The Family washes its casino take through Bayfront Sands in Marina City, not knowing the FBI runs it. At the FBI Field Office you can work as an informant:
  - **Tail the bagman** from Chinatown to the Sands without getting close or losing him.
  - **Wire the private salon** at the Sands, on foot, while the Family's money men look the other way.
  - When the evidence reaches 100%, join **the raid** on the Giorno Grand Casino with the task force. It arrests the Family's lieutenants, takes a big bite out of its turf and strength, shuts the casino for a while and keeps its bought cops quiet.
- **Landmarks.** Five mosques around the city, plus the stadium, botanical gardens, drive-in, Sundown Tower and the pier.
- **Races.** Eleven race circles. Stop in one to trigger a letterbox flyover cutscene and a 3-2-1 countdown, then race three AI rivals for cash. Routes run through the city, across the bridges, along Ocean Drive, around the Beltway, through the forest and desert, down the airfield drag strip, and on a cross-county Grand Tour.
- **Side jobs.** Taxi fares, freight runs from County Dispatch, 50 hidden packages, 8 unique stunt jumps, and weapon and health pickups.
- **Cheats.** Type them during play. The list is in the Field guide.
- **Day and night.** Street lamps, headlights, sirens and neon light up the dark. Engine, gun, explosion and siren sounds are synthesized, so there are no audio files.

## Develop

Read [DESIGN.md](DESIGN.md) for the design, the world layout and how to extend it. The simulation runs headless, so the tests drive the real game in Node 22+:

```sh
node --test tests/sandbox.test.cjs
```

| File | Responsibility |
| --- | --- |
| game/mapdata.js | The county map as data: size, coast, water, mountains, regions, towns, country roads, labels |
| game/world.js | Reads the map file; Palm City's street generator, regions, water, road graph, lots and buildings, venues, races, A* routing |
| game/data.js | Vehicles, weapons, clothes, paints, liveries, neon, dealers, food menus, cheats |
| index.html | Page, HUD and touch controls. The version number (`#ver` and the start screen) lives here: bump it with each release |
| game/log.js | Debug log: recent events and every error, kept on the device. Pause → **Bug report** to copy or share it |
| game/gangs.js | Gangs: turf, heat and war, notables and bounties, the police Gang Unit file, off-screen wars and hits |
| game/interior.js | Walkable mall interiors: floors, shops, escalators, food court, shoppers |
| game/entities.js | Vehicle physics, traffic/police/racer AI, pedestrians, bullets, explosions |
| game/sim.js | Player, wanted level, shops, garage, races, jobs, stunts, pickups, saves |
| game/art.js | Cached tile renderer and sprites (cars, people, props, pickups, paper doll) |
| game/scene.js | Camera, world draw, day/night lighting, radar, county atlas |
| game/audio.js | WebAudio synth |
| game/ui.js | HUD, menus, keyboard/mouse/touch input, main loop |
