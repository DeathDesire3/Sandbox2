# Sundown County

An original top-down driving sandbox. You start outside Palm Motel with $1,250 and a coral Comet GT parked at the curb. The city spans **110 × 84 blocks**. Highways continue into Pinewood Forest and Redrock Desert across a **192 × 144-block county**.

## Play

Download or clone the repository and open **index.html** in a modern browser. All artwork, scripts and styles are local. For a consistent browser save location or to play from a phone on the same Wi-Fi, serve the checkout with Python.

```sh
python -m http.server 8000
```

Open **http://localhost:8000** on the computer, or use the computer's LAN address and port 8000 on your phone. Progress saves in the current browser under the current origin.

| Control | Action |
| --- | --- |
| WASD or arrows | Walk, accelerate, brake, reverse and steer |
| Shift / Space | Sprint on foot / handbrake while driving |
| F | Enter a nearby vehicle or exit at low speed |
| E | Use a venue or interact with a nearby car |
| M | County map, destinations and waypoints |
| Click / J | Aim and fire / fire in the current direction with an equipped sidearm |
| Esc | Pause, resume or close a menu |

Touch controls appear on devices with a coarse pointer. On the county map, drag to pan, select a venue or tap a point to mark it, and use **County** to see the whole region.

## Things to do

- **Race.** Head east from Palm Motel to the checkered circle on Palm Boulevard. Walk or drive in to trigger a camera intro and countdown. Follow the gold arrow through four gates on a closed course with a ghost pace car. Beat the clock for cash and a personal best. Pinewood Run and Redrock Rally each have a longer rural course. Starting on foot grants a temporary loaner.
- **Run freight.** County Dispatch pays for short dealer trips, city deliveries, and cross-county hauls to the sawmill and desert fuel station. Drive to the marked stop and slow down to unload. An active delivery survives a reload.
- **Customize.** Buy clothes and accessories at Thread Supply, repaint your current car at Sunset Customs, and choose from three handling classes at Vista Motors. The dealer replaces your current vehicle.
- **Visit the gun store.** Tin Can Arms sells an arcade sidearm and runs a timed target challenge that pays per hit. Firing in town or taking moving traffic draws a patrol.
- **Explore.** Drive through five city districts, visit the drive-in, steelworks, stadium and gardens, or head out on a rural highway. The county map offers direct travel to named locations during free roam.
- **Recover.** Traffic and hard impacts cost HP. Palm Clinic sells treatment and handles knockouts. Parking, stepping out and walking away are always options in free roam.

## Continue development

Read [DESIGN.md](DESIGN.md) for the design, implemented milestone and next steps. The simulation and world model run independently of the interface. Run the regression suite with Node.js 22 or newer.

```sh
node --test tests/sandbox.test.cjs
```

| File | Responsibility |
| --- | --- |
| game/world.js | World dimensions, roads, block generation, districts, destinations, race gates and vehicle specifications |
| game/art.js | Cached terrain and architecture tiles, landmarks, people and vehicles |
| game/sim.js | Movement, traffic, patrols, race phases, deliveries, shops and local saves |
| game/scene.js | Camera, world rendering, radar and county atlas |
| game/ui.js | Controls, shop and map screens, feedback and the animation loop |
| game/style.css | HUD, overlays, desktop and touch layouts |
