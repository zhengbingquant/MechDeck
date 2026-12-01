# VF-1J simulation: references, assumptions and limits

The sortie now integrates forces and body torques in SI units. It does not set flight velocity from the heading, impose a minimum flying speed, or stop movement at an invisible arena wall. This is an engineering approximation of a fictional aircraft, not a validated VF-1 flight simulator or an exact CAD reconstruction.

## Verified design anchors

The original **Bandai DX VF-1J manual**, PDF page 2 / printed page 02, supplies these fictional specifications. The linked PDF is Bandai's document on a third-party mirror; its specification table was visually checked.

| Fighter specification | Published value                                        |
| --------------------- | ------------------------------------------------------ |
| Length                | 14.23 m                                                |
| Height                | 3.84 m                                                 |
| Span                  | 14.78 m extended; 8.25 m swept                         |
| Empty mass            | 13.25 tonnes                                           |
| Engines               | Two FF-2001 thermonuclear turbines                     |
| Thrust, as printed    | 11,500 kg × 2                                          |
| Listed maximum speed  | Mach 2.81 at 10,000 m; Mach 3.87 at 30,000 m or higher |

Source: [Bandai DX VF-1J manual, specification spread](https://anymoon.com/blog/wp-content/uploads/2020/01/Bandai-DX-VF-1-Instructions.pdf#page=2).

Interpreting the thrust unit as kilogram-force gives **225,552.95 N total**, which is the normal maximum used here. **18,500 kg loaded mass** is an explicit simulation assumption: the published empty mass plus 5,250 kg for the assumed operating load. The 320 kN boost ceiling is a training-model estimate, not a verified specification. The listed high-altitude maximum speeds are reference facts, **not performance this model has been calibrated or validated to reproduce**.

The geometry uses approximately **1.882 metres per modelling unit**. Its extended Fighter armor envelope measures about 14.23 m long, 14.77 m wide and 3.80 m high. This checks overall scale, not exact contour accuracy. The retained forearm-mounted gun carriage follows the original app request and differs from the reference's central Fighter gun mounting. Internal bays, linkage routing, load paths, and the dual-purpose airbrake/sensor hatch are procedural interpretations.

The [official Macross series artwork](https://macross.jp/pages/series?title=macross) anchors the three silhouettes. [Bandai's current transformation manual](https://tamashiiweb.com/storage/images/products/imported/item_0000015096_StkjfnYa_300.pdf) informs the movable wing flaps, inward fin folding, and backpack sequence. Hachette's [Kawamori-supervised VF-1S model](https://hcj.jp/vf1/home.html) independently documents variable sweep, main-wing flaps, rudders, dorsal airbrake, and moving nozzles in the related VF-1 airframe. It is **VF-1S** material; its head and markings are not treated as VF-1J references. The separate aileron/flaperon allocation and leading-edge slat mechanism are estimates, not confirmed VF-1J flight-control details.

## How the simulation works

- One world unit is one metre. Velocity is m/s; the HUD converts it to km/h with ×3.6. Density and speed of sound vary with altitude using a standard atmosphere approximation. Gravity is 9.80665 m/s².
- Translation uses `a = summed forces / mass`, followed by semi-implicit velocity and position integration. Fixed substeps are at most 1/120 second. Ground support uses an orientation-dependent envelope, not full triangle contact.
- Lift is `0.5 × density × airspeed² × wing area × CL`, perpendicular to airflow. Drag opposes airflow. Induced drag depends on lift coefficient and swept span; sideslip damping dissipates energy. A smooth separated-flow model reduces lift beyond stall. There is no artificial minimum airspeed.
- The estimated wing area is 60 m², zero-lift drag coefficient 0.035, lift slope 4.8/radian, and span-efficiency factor 0.78. Flaps and slats change the estimated lift/drag curve. An approximate wave-drag term adds transonic resistance. These are **not wind-tunnel or CFD data**.
- A shared control mixer applies hinge limits and transformation interlocks before either rendering or force calculation. Closed airbrakes and retracted flaps/slats contribute no extra aerodynamic force. Combined flap/elevator/aileron commands lose authority at their mechanical stops. Camber follows the resulting panel angles, including upward deflection.
- The aerodynamic wing normal follows the rendered sweep and backpack fold. Effective lifting area falls to zero with full wing stowage. Deployed-body drag is calculated separately using an estimated frontal area of 14 m² in GERWALK and 25 m² in Battroid, with drag coefficient 1.05. These body areas and the loss of effective wing area during folding are approximations.
- Body rotation integrates `I⁻¹(torque − angularVelocity × I·angularVelocity)` into a normalized quaternion. Estimated principal inertias change with deployment; angular momentum is rescaled when the inertia changes. Lift tilts with bank and curves the velocity trajectory.
- Flight assistance commands bounded, rate-limited surface deflections. It trims angle of attack and commands coordinated bank/yaw. It does not rotate the aircraft or replace velocity directly. Disabling assistance removes automatic trim and bank leveling; actuator rate control remains. Lower dynamic pressure reduces control authority.
- W/S changes retained throttle in Fighter; A/D banks; Q/E commands rudder; R/F commands pitch. B extends the dorsal airbrake. Engine spool changes by at most 55 percentage points/second, and thrust-vector direction slews at at most 1.3 radians/second. Actual surface deflections and nozzle direction drive the rendered rig.
- GERWALK requests hover and translation forces within the available engine thrust and a 30° upward vectoring cone. An overloaded craft cannot hover. Battroid receives horizontal traction only in contact with the ground, limited by friction coefficient 0.8 and available normal force. Jump jets must spool before liftoff; gravity acts after release.
- Transforming changes drag, wing availability, thrust direction and inertia without resetting position, velocity, or camera. The deployed attitude controller applies bounded attitude torque in the air and foot reaction torque on the ground. Airborne attitude torque is an abstracted reaction-control/thrust-couple model: it is not allocated to individual nozzles or reaction jets. Both rendered main nozzles currently follow the net thrust direction, with its slew limit measured in world space. Those controller and actuator parameters are estimates.
- Gun rounds inherit vehicle velocity, start at an estimated 900 m/s relative muzzle speed, fall under gravity, and use swept collision tests. Missile steering has an estimated 20 g lateral acceleration limit, finite motor acceleration and burnout. Guidance is independent of motor operation. Target health, boost recharge, damage, strikes and target AI remain game abstractions.

The governing relationships follow NASA's explanations of [lift](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/lift-equation/), [induced drag](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/induced-drag-coefficient/), [aircraft rotation](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/aircraft-rotations/), and [banking turns](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/banking-turns/). Those sources establish real aerodynamic principles, not VF-1-specific coefficients.

## What is tested, and what remains approximate

`npm test` checks gravity and mass response, dissipative aerodynamic forces, stalls, thrust-limited hover, ground traction, sustained bank control, retained transformation momentum, airbrake drag, and agreement at 30/60/120 FPS. Additional weapon checks cover bank/pitch compensation and moving-muzzle firing at 10 versus 120 FPS. It also reproduces the old W failure at z = −220 and verifies movement past it. Rig checks exercise persistent geometry, component visibility, surface hinges and sampled triangle-level transformation clearance.

Control regressions check the physical rudder direction, reduced roll authority at saturated hinges, absence of forces from retracted controls, and absence of wing lift in Battroid. Across 201 transformation poses, the aerodynamic wing normal and resolved hinge angles are compared directly against the rendered bone hierarchy.

This is a flat-ground atmospheric training range. It does not model flexible structures, detailed foot-ground contact, fuel consumption, reactor thermodynamics, turbulent weather, terrain impacts, inlet unstart, supersonic flow fields, or spacecraft/orbital flight. Armor-contact tests are sampled checks, not a general self-collision solver. The procedural surface-control allocation needs stronger reference evidence before being described as canon. No claim of 100% geometric or physical accuracy is warranted.
