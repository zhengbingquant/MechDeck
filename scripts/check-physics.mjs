import assert from 'node:assert/strict';
import { Euler, Quaternion, Vector3 } from 'three';
import {
  PHYSICS,
  GROUND_HEIGHT,
  createVehicleState,
  integrateVehicle,
  aerodynamicForces,
  aeroCoefficients,
  atmosphere,
  supportHeight,
} from '../app/flightPhysics.ts';
import {
  createGameState,
  advanceGame,
  idleInput,
} from '../app/gameSimulation.ts';
const input = idleInput();
const run = (s, seconds, controls = input, hz = 120) => {
  for (let i = 0; i < seconds * hz; i++) integrateVehicle(s, controls, 1 / hz);
};
function deployed(mass = PHYSICS.mass) {
  const s = createVehicleState();
  s.position.set(0, 100, 0);
  s.velocity.set(0, 0, 0);
  s.attitude.identity();
  s.pitch = 0;
  s.form = 1;
  s.engineSpool = 0;
  s.mass = mass;
  return s;
}
assert(Math.abs(atmosphere(0).density - 1.225) < 0.001);
assert(atmosphere(11000).density < atmosphere(5000).density);
const fall = deployed(),
  heavyFall = deployed(PHYSICS.mass * 2);
fall.engineAvailable = heavyFall.engineAvailable = false;
run(fall, 0.1);
run(heavyFall, 0.1);
assert(
  Math.abs(fall.velocity.y + PHYSICS.gravity * 0.1) < 0.002,
  'Unpowered fall uses Earth gravity',
);
assert(
  Math.abs(fall.velocity.y - heavyFall.velocity.y) < 0.001,
  'Gravity acceleration is mass independent',
);
const thrust = createVehicleState(),
  heavyThrust = createVehicleState();
for (const s of [thrust, heavyThrust]) {
  s.velocity.set(0, 0, 0);
  s.attitude.identity();
  s.pitch = 0;
  s.engineSpool = s.throttle = 1;
}
heavyThrust.mass *= 2;
run(thrust, 1 / 120);
run(heavyThrust, 1 / 120);
assert(
  Math.abs(thrust.velocity.z / heavyThrust.velocity.z - 2) < 1e-6,
  'F=ma, same thrust and twice the mass',
);
const velocity = new Vector3(12, -8, -120);
const forces = aerodynamicForces(
  velocity,
  new Quaternion(),
  500,
  0,
  createVehicleState().surfaces,
);
assert(
  Math.abs(forces.lift.dot(velocity)) < 1e-6,
  'Lift is perpendicular to airflow',
);
assert(
  forces.drag.dot(velocity) < 0 && forces.side.dot(velocity) <= 0,
  'Drag and sideslip dissipate energy',
);
assert(
  aeroCoefficients(0.55).cl < aeroCoefficients(0.26).cl,
  'Separation reduces lift beyond stall',
);
assert(
  aeroCoefficients(0.55).cd > aeroCoefficients(0.26).cd,
  'Stall increases drag',
);
const brakeForces = aerodynamicForces(velocity, new Quaternion(), 500, 0, {
  ...createVehicleState().surfaces,
  airbrake: 1,
});
assert(
  brakeForces.drag.length() > forces.drag.length() * 1.5,
  'Dorsal airbrake adds aerodynamic drag',
);
assert(
  supportHeight(0) < supportHeight(0.5),
  'Fighter contact envelope does not float at Battroid leg height',
);
assert(
  supportHeight(0, new Quaternion().setFromEuler(new Euler(0, 0, 0.5))) >
    supportHeight(0),
  'Banked wing tips affect ground contact',
);
const glide = createVehicleState();
glide.position.y = 5000;
glide.engineAvailable = false;
glide.engineSpool = 0;
const energy = (s) =>
  s.mass * (PHYSICS.gravity * s.position.y + 0.5 * s.velocity.lengthSq());
let previousEnergy = energy(glide);
for (let i = 0; i < 1200; i++) {
  integrateVehicle(glide, input, 1 / 120);
  assert(
    energy(glide) <= previousEnergy + 1,
    'Unpowered flight does not manufacture mechanical energy',
  );
  previousEnergy = energy(glide);
}
const hover = deployed(),
  overloaded = deployed(40000);
for (const s of [hover, overloaded]) {
  s.form = 0.5;
  s.thrustDirection.set(0, 1, 0);
  s.engineSpool = 0.806;
}
run(hover, 10);
run(overloaded, 3);
assert(
  Math.abs(hover.position.y - 100) < 0.2,
  'Available thrust holds GERWALK hover',
);
assert(overloaded.position.y < 95, 'Insufficient thrust cannot hold hover');
const airborne = deployed(),
  commanded = deployed();
airborne.engineAvailable = commanded.engineAvailable = false;
run(airborne, 1);
run(commanded, 1, { ...input, forward: 1, strafe: 1 });
assert(
  airborne.position.distanceTo(commanded.position) < 1e-8,
  'No ground traction in midair',
);
const walker = deployed();
walker.position.y = GROUND_HEIGHT;
walker.grounded = true;
run(walker, 2, { ...input, forward: 1 });
assert(walker.position.z < -12, 'W moves Battroid forward using traction');
assert(walker.velocity.length() < 10.1, 'Finite running speed');
run(walker, 6);
assert(
  Math.abs(walker.velocity.z) < 0.01,
  'Contact friction stops movement without reversal',
);
assert(Math.abs(walker.position.y - GROUND_HEIGHT) < 1e-6);
assert(
  Math.abs(walker.telemetry.gLoad - 1) < 0.01,
  'Ground support registers 1 g',
);
const bank = createVehicleState();
bank.position.y = 1500;
bank.throttle = 0.2;
run(bank, 20, { ...input, turn: 0.7 });
assert(
  bank.position.y > 1000 && bank.velocity.y > -25,
  'Sustained assisted bank does not spiral from an axis conversion error',
);
assert(
  bank.position.x > 150 && bank.yaw < -0.3 && bank.roll < -0.6,
  'Banked lift curves the actual trajectory',
);
const momentum = createVehicleState();
momentum.position.y = 5000;
momentum.velocity.set(40, -5, -100);
const before = momentum.velocity.clone();
momentum.form = 0.5;
integrateVehicle(momentum, input, 1 / 120);
assert(
  momentum.velocity.distanceTo(before) < 1,
  'Transform does not reset momentum',
);
const edge = createGameState();
edge.form = edge.targetForm = 1;
edge.position.set(0, GROUND_HEIGHT, -220);
edge.velocity.set(0, 0, 0);
edge.attitude.identity();
edge.pitch = 0;
edge.engineSpool = 0;
edge.targets.forEach((t) => (t.cooldown = 10000));
for (let i = 0; i < 240; i++)
  advanceGame(edge, { ...input, forward: 1 }, 1 / 120);
assert(
  edge.position.z < -230,
  'Regression: W walks through former invisible arena boundary',
);
const rates = [30, 60, 120].map((hz) => {
  const s = createGameState();
  s.targets.forEach((t) => (t.cooldown = 10000));
  for (let i = 0; i < hz * 5; i++)
    advanceGame(s, { ...input, turn: 0.3 }, 1 / hz);
  return s;
});
assert(rates[0].position.distanceTo(rates[2].position) < 1e-6);
assert(
  rates[1].attitude.angleTo(rates[2].attitude) < 1e-6,
  'Fixed-step physics agrees at 30/60/120 fps',
);
// Genuinely uncontrolled orientation is integrated, never snapped back to level.
const rotation = deployed();
rotation.engineAvailable = false;
rotation.attitude.setFromEuler(new Euler(0.4, 0.2, 0.3, 'YXZ'));
rotation.angularVelocity.set(0, 0.2, 0);
const q = rotation.attitude.clone();
integrateVehicle(rotation, input, 1 / 120);
assert(rotation.attitude.angleTo(q) > 0 && rotation.attitude.angleTo(q) < 0.01);
const manualLook = createVehicleState();
manualLook.flightAssist = false;
run(manualLook, 1, { ...input, lookX: 1 });
assert(
  manualLook.roll < -0.1,
  'Mouse/touch horizontal input still banks with assistance disabled',
);
console.log(
  'PASS: SI gravity/mass, lift/drag energy, stall, thrust-limited hover, ground traction, banking, momentum, W boundary regression, and 30/60/120 fps agreement.',
);
