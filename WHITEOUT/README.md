# WHITEOUT

A single-player Three.js snowboarding game set at the fictional Kestrel Peak in the Swiss Alps.

## Play

Open **index.html** in a current browser with WebGL 2 and hardware acceleration. The game, fonts, Three.js, and procedural art and audio are packed into this one file. A keyboard is recommended. Touch devices show on-screen buttons.

Choose a mode with the mouse, or use the arrow keys and Enter. Hold W to build speed. As you approach the first ramp, hold Space to crouch. Release Space at the lip, then release W and hold A or D to spin. Cyan map triangles show ramps, gold bars show rails, and orange bars show race gates.

| Mode | Goal |
| --- | --- |
| Freeride | Explore either side of the marked trail or ride into neighboring valleys. There is no clock or life limit. |
| Downhill Race | Cross the 1,500 m finish as fast as possible. Missed gates add three seconds each. |
| Trick Attack | Earn the highest score in two minutes of game time. |
| Endless Descent | Ride as far as possible on three lives. Each wipeout costs one life. |

## Controls

| Input | On snow | In the air |
| --- | --- | --- |
| W | Lean forward and gain speed | Frontflip |
| S | Carve on the last edge used | Backflip |
| A / D | Turn left / right | Spin left / right |
| X | Brake to a stop | — |
| Shift | Tuck for speed | — |
| Space | Hold to crouch, release to jump or exit a grind | — |
| F | — | Hold an Indy grab |
| C | Cycle chase, wide and first-person cameras | Same |
| R | Recover on the marked trail | Same |
| Escape | Pause or close a menu | Same |

**Steering.** A and D change your direction. Release to follow that line across the slope, or press the opposite key to turn back. Hold S to dig into a deeper carve. A and D switch edges. Your line carries through takeoff and landing.

**Jumping.** Tap Space for a quick hop. Hold it to crouch and build more lift. The meter fills in about 0.62 seconds and stays full as long as you hold on the snow. Release near the lip to launch, or ride off the edge to use the stored jump automatically. Touch players can hold and release the Jump button.

**Tricks.** Tap a direction in the air for one 180 or flip. Hold to keep rotating when there is room. Combine a spin, a flip and a grab. A quick tap of Space with a direction can start a trick immediately. When you charge a jump or ride off a ramp, directions you held on the snow stay neutral until you release and press again. Just before touchdown you can hold your next turn early.

Approach a rail at speed near its center to start a boardslide. Land a spin straight or switch. A late rotation can cause a wipeout. A perfect landing multiplies points by 1.5. Combine tricks within six seconds on the snow to raise the multiplier up to ×8.

## Locker

Select **Rider** to combine seven jacket colors, six pants choices, five helmets or beanies, five goggle lenses, and four bag options including no bag. Drag the rider to rotate the preview. The shuffle button changes unlocked clothing and leaves board handling alone. Clothing saves as you select it. A locked item is previewed only.

Select **Snowboard** to change how the board handles. Summit is balanced, Vector reduces drag, and Pulse carves and rotates faster. Open Challenges to see unlock goals.

## Graphics and saves

Automatic graphics adapts to the device. High enables real-time shadows and more detailed terrain. Performance lowers the rendering resolution and uses simpler geometry. Software-only WebGL can be slow. Use the settings panel to change the time of day, weather, sound levels, slow motion, camera, tips and map.

Records, settings, unlocked challenges, and equipped items use localStorage under the key whiteout.profile.v1. Saves belong to the browser profile and site. File URL storage varies between browsers. For consistent saves, play on a stable website or localhost. The game still runs if storage is disabled, with session-only progress.

## GitHub Pages

Put the supplied **index.html** at the root of the published branch or in its configured Pages folder. Set GitHub Pages to deploy from that location. No build command, server code, API key, or CDN is needed to play.

## Development

Node.js 20 or newer is recommended for rebuilding the self-contained file. The source uses ES modules. Run the commands from this folder.

```sh
npm ci
npm test
npm run build
```

Edit shell.html, style.css and the modules in src. The build replaces index.html. To serve locally, run `python3 -m http.server 3000` and visit http://localhost:3000.

- **main.js** manages input, game states, pause and the fixed-step loop.
- **sim.js** runs the physics, tricks, scoring and mode rules at 120 Hz.
- **terrain.js** samples the terrain and places terrain parks. **world.js**, **forest.js** and **lift.js** build the chunked environment.
- **ride.js** coordinates the camera and lighting. **sky.js**, **effects.js**, **rider.js** and **title.js** generate scenery, particles, the character rig and the animated opening.
- **hud.js**, **icons.js**, **panels.js** and **progress.js** implement instruments, menus and saves.
- **style-kit.js** supplies the swatches and materials for customizable clothing.
- **sound.js** synthesizes ambience, surface sounds and events with Web Audio.

The licenses folder contains the notices for Three.js and the Barlow fonts. The same notices are included in the standalone build.
