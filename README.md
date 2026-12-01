# VF-1J Anatomy Explorer

A local-first React + Three.js / React Three Fiber single-page app. The airframe is constructed in code from shaped panels, chamfered lofts, cylinders, and articulated joints. No downloaded meshes, API keys, remote fonts, or runtime services are required.

This is an unofficial procedural visual study of the VF-1J. The silhouette and folding sequence are informed by reference photographs and a transformation manual; geometry, interior systems, and clearance mechanisms remain illustrative. It is not dimensionally certified CAD or a claim of 100% replica accuracy.

## Run locally

Requires Node.js 22.13+; Node 24 is recommended.

```sh
npm install
npm run dev
```

Open **http://localhost:5173/**. The server binds to this computer only. Keep the terminal running; press Ctrl+C to stop it. If port 5173 is occupied by this app, use the existing server.

## Controls

- Drag to orbit, scroll/pinch to zoom, right-drag/two-finger drag to pan.
- Choose Fighter, GERWALK, or Battroid. Switching destination during playback reverses or continues directly from the current pose, without resetting the camera.
- Scrub the transformation timeline; set playback speed from **0.1× to 3×**; pause to examine a joint. A complete Fighter-to-Battroid transformation takes eight seconds at 1×. Orbit remains available during playback.
- Click a face, edge, or corner of the **view cube** to change orientation. It preserves the current orbit center and zoom. Dragging interrupts a camera animation. The home button fits the complete transformation envelope.
- Use the fullscreen button for an immersive viewer. The canvas remains mounted. Browsers without native fullscreen receive the same expanded layout inside the page.
- Choose **System, Light, or Dark**. The choice is saved locally; System responds to OS appearance changes.
- Enable Anatomy and independently toggle eight systems: engines, nozzles, avionics, cockpit, actuators, power core, structural frame, and weapon feed. Adjust armor opacity or enable joint-axis guides.
- Use **Control surface check** in the mechanisms panel to exercise the separate flaps, ailerons, rudders, slats and dorsal airbrake; Neutral centers them. They retract before the backpack folds.
- Click a structure to inspect it, or search by name to select and focus it. Searching for an internal component enables its system automatically.
- Systems and inspection panels occupy a separate column on desktop and a separate row on mobile. Playback controls stay below the model.

## Playable sortie

Click **Play** in the explorer header to fly into a third-person training arena. Clear three waves of air drones and ground sentries. Targets return fire; armor, boost energy, score, target lock, contact radar, and weapon cooldowns appear on the HUD. Pause, resume, restart after a result, or return to the explorer at any time. Sound effects are generated locally and are off until enabled.

| Control            | Action                                                     |
| ------------------ | ---------------------------------------------------------- |
| W / S              | Throttle in Fighter; move forward / reverse in other forms |
| A / D              | Bank in Fighter; turn when deployed                        |
| Q / E              | Rudder in Fighter; strafe when deployed                    |
| R / F or Up / Down | Pitch in Fighter; hover altitude / Battroid jump jets      |
| Drag               | Aim; left mouse also fires                                 |
| B                  | Hold dorsal airbrake open                                  |
| Space              | Fire gun pod                                               |
| X                  | Launch a homing missile; shared green target lock          |
| V                  | Close-range strike in Battroid                             |
| Shift              | Flight boost or ground sprint                              |
| 1 / 2 / 3 or T     | Select or cycle transformation                             |
| P / Escape         | Pause / resume                                             |

Touch controls include separate movement and aim sticks, altitude buttons, and held airbrake/fire/missile/strike/boost buttons. Mouse, keyboard, and individual touch pointers have separate ownership; releasing one finger does not cancel another. Losing browser focus pauses the sortie and clears held input.

Transformation preserves world position, heading, and momentum. The playable rig adds a running gait, jump jets, a forward aiming arm pose, and strikes while retaining the existing articulated assembly. Flight now integrates lift, drag, gravity, engine thrust and body torques in SI units. Banking turns the trajectory through tilted lift; stalls reduce lift and control authority. GERWALK has thrust-limited hover, and Battroid uses contact-limited traction. Throttle persists, engines spool, surfaces move at limited rates, and hard landings cause damage. The old invisible +/-220 movement wall is removed.

The HUD shows actual km/h, ground clearance, throttle, Mach, angle of attack, load factor and vertical speed. Flight assistance can be disabled in the controls menu. Holding jump jets requires engine spool-up before lift-off. **[PHYSICS.md](PHYSICS.md)** records verified Bandai reference dimensions/thrust, estimated coefficients and loaded mass, tests, and limitations. High-altitude canon performance is not claimed as validated.

`app/flightPhysics.ts` handles forces, torques, contact and atmosphere. `app/flightControls.ts` shares actual hinge limits, retraction interlocks and wing orientation between the rig and physics. `app/gameSimulation.ts` handles swept projectile collisions, target waves, damage, and cooldowns. `app/gameRig.ts` applies local articulation before world movement. `app/GameScene.tsx` renders the arena; `app/PlayMode.tsx` and `app/game.css` provide the controls and HUD. The game adds no runtime dependency or network service.

## Model and implementation details

The rig contains **94 named components and 63 bones**. One persistent airframe transforms through all modes: no replacement models or cross-fades. The procedural assembly has 360 meshes, plus nine locally generated marking planes in a browser.

- `app/mecha.ts`: rig, shaped armor, panel details, internal systems, staged clearance paths, inward-folding tail fins, retracting backpack, cockpit covers, sensor lift, and telescoping carriage links. Rigid parts retain their geometry and scale during motion.
- `app/Scene.tsx`: WebGL rendering, selection, visibility-aware raycasting, lighting, orbit controls, and view cube.
- `app/playback.ts`: reversible transformation timing and stage descriptions.
- `app/camera.ts`: bounds-based framing and orbit interpolation that preserves radius around a displaced target.
- `app/App.tsx`, `app/useTheme.ts`, `app/globals.css`: search, responsive controls, fullscreen, and saved appearance preferences.

The standard Sites starter's installed UI components are reused. The app runs through Vite's static `index.html` entry point.

## Validation

```sh
npm test
npx oxlint app scripts
npm run build
```

The checks cover:

- 201 continuous rig poses with fixed mesh/geometry/parent identities, finite transforms, engaged telescoping sleeves, grounded feet, backpack clearance, searchable IDs, and eight independent system filters.
- Triangle-level intersection and containment checks for 96 unrelated major armor pairs and control-surface travel, plus sensor/chest and sensor/hatch clearance. Shared hinge contacts, surface markings, and intentional armor/interior enclosure are not treated as collisions. This is sampled validation, not a complete physical collision solver.
- Pause precision, mid-motion reversal, speed ratios, endpoint timing, portrait/desktop framing, and view-cube radius preservation after panning.
- Server rendering and the presence of the requested interface controls.
- SI gravity/mass response, aerodynamic energy loss, stalls, thrust-limited hover, ground traction, sustained bank turns, momentum preservation, airbrake drag, the W boundary regression, and 30/60/120 FPS agreement.
- Fighter dimensions within 1.2% of the Bandai manual, swept wing span, and independently hinged flight controls.
- Matching aerodynamic and rendered wing orientation through 201 poses, correct rudder direction, reduced control authority at hinge stops, and no residual forces from retracted surfaces or wing lift from the stowed backpack.
- Playable flight, transformation reversal while moving, normalized running, jump jets and landing, boost recovery, guns, homing missiles, forward-only strikes, enemy damage, wave completion, projectile expiry, pause, independent pointer cleanup, rig altitude, and weapon direction.

For a denser 1,001-pose clearance pass in PowerShell:

```powershell
$env:CLEARANCE_STEPS = '1000'
node scripts/check-clearance.mjs
Remove-Item Env:CLEARANCE_STEPS
```

The automated and offline geometry checks do not replace live browser/device testing. A WebGL-capable browser with hardware acceleration is required. Browser automation was unavailable in the build environment, so touch operation, final WebGL appearance, and an error-free browser console have not been certified across devices.

## Build for static hosting

```sh
npm run build
npm run start
```

The production output is `dist/`. Vercel configuration is included; use the Vite preset, `npm run build`, and `dist`. No environment variables are needed. The current workflow remains local; no new hosted deployment is required.

## Visual references

- [Bandai VF-1J original manual and specification table](https://anymoon.com/blog/wp-content/uploads/2020/01/Bandai-DX-VF-1-Instructions.pdf#page=2)
- [Official Macross VF-1J artwork in all three modes](https://macross.jp/pages/series?title=macross)
- [Hachette VF-1S common-airframe control-surface reference](https://hcj.jp/vf1/home.html)

- [Tamashii Nations VF-1J product photographs](https://tamashiiweb.com/item/15096/)
- [Official VF-1J transformation manual](https://tamashiiweb.com/images/item/item_0000015096_StkjfnYa_300.pdf), including the inward tail-fin fold and lowered backpack shown on PDF pages 14–15.
- [Hasegawa GERWALK model reference](https://www.hasegawa-model.co.jp/hsite/wp-content/uploads/2014/09/nr1411_12.pdf)

Reference images are used for study; the application does not fetch or distribute them as model assets.
