# Sundown County

## Game direction

Build an original top-down, single-player browser sandbox. The player starts on a downtown sidewalk beside a free coupe with cash in their pocket. Walking, taking a car, buying clothes, racing and exploring are all available from the start. No storyline or mandatory mission chain. Use original names, graphics and routes.

## World contract

The county is 192 × 144 blocks. At 320 world units per block it extends 61,440 × 46,080 units. Central urban streets occupy a continuous rectangle 110 blocks wide and 84 blocks deep. The northwest and western hinterland is forest; the east and southeast open into desert. Paved corridors connect all three regions. At a coupe's target top speed of about 400 units per second, crossing the entire county takes over two and a half minutes even on a straight road. A world map with named destinations makes that distance optional.

Generate blocks deterministically from their coordinates. Stream only the camera neighborhood. Derive roads, building collisions and the atlas from the same world definitions. Vary roof plans, sidewalks, parking, trees, scrub and district colors. Give the downtown starting block a recognizable motor court and visible car.

## Playable systems

- Walk, sprint, enter or leave nearby cars and drive with arcade steering, braking, reverse and handbrake. Include street traffic and pedestrians.
- Show HP, cash, a local minimap, current district and contextual controls. Crashes can cost HP. Recover at a clinic after a knockout.
- Let the player enter marked circles to trigger optional checkpoint time trials. Preview the route with a short camera sequence, count down, guide the driver to the next gate and pay out on a successful finish. Provide a loaner when starting on foot.
- Place a clothing and accessory shop, an arcade gun store with a target activity, a respray bay and a car dealer in the world. Preview or choose products, charge only on successful purchases, and show changes on the character or vehicle.
- Make the map navigable. Mark venues and race starts, support setting a waypoint, and let the player travel directly to named places when free roaming.
- Save money, outfit, equipment, personal vehicle, position and race records locally. Treat browser storage failures as recoverable.

## Presentation and controls

Use a directly playable canvas view, sun-faded concrete, warm sand, turquoise glass, roadside lettering and crisp shadows. The interface should feel like a county road atlas with rust-red accents, readable signs and a live district map. Support desktop keyboard controls and touch. Use generated geometry so the game runs without an asset download or build step.

## Implementation order

1. Commit this design to the repository before writing game code.
2. Build the shared world model, named destinations, race routes and road-facing services.
3. Implement rendering, traversal, vehicle interactions, shops, progression, races and saves.
4. Test a fresh start, world scale and connectivity, race transitions, purchases and save reloads. Document launch commands, controls and the next extension points.

## Future work

Expand vehicle handling classes, add more authored landmarks between towns, optional delivery jobs, rival racers and garages for multiple owned cars. Keep activities independent so players can ignore any of them.
