import assert from 'node:assert/strict';
import { Box3, Euler, Group, Vector3 } from 'three';
import {
  createGameState,
  advanceGame,
  idleInput,
  setForm,
  segmentHitsSphere,
  PointerActions,
  direction,
  aimDirection,
} from '../app/gameSimulation.ts';
import { createMecha } from '../app/mecha.ts';
import { posePlayer } from '../app/gameRig.ts';
import { GROUND_HEIGHT, PHYSICS } from '../app/flightPhysics.ts';

const simulate = (s, input, seconds) => {
  for (let i = 0; i < Math.round(seconds * 120); i++)
    advanceGame(s, input, 1 / 120);
};
const quiet = () => {
  const s = createGameState();
  for (const t of s.targets) t.cooldown = 10000;
  return s;
};
const paused = quiet();
paused.phase = 'paused';
const before = JSON.stringify(paused);
advanceGame(paused, { ...idleInput(), fire: true, forward: 1, lookX: 1 }, 10);
assert.equal(
  JSON.stringify(paused),
  before,
  'Pause freezes every simulation field',
);
const moving = quiet();
simulate(moving, idleInput(), 1);
assert(moving.position.z < 350, 'Fighter cruises forward');
setForm(moving, 1);
const previous = moving.position.clone();
for (let i = 0; i < 420; i++) {
  if (i === 100) setForm(moving, 0);
  if (i === 160) setForm(moving, 1);
  advanceGame(moving, { ...idleInput(), forward: 1, turn: 0.2 }, 1 / 120);
  assert(moving.position.toArray().every(Number.isFinite));
  assert(moving.form >= 0 && moving.form <= 1);
  assert(
    moving.position.distanceTo(previous) < 2,
    'Transform preserves continuous world movement',
  );
  previous.copy(moving.position);
}
assert.equal(moving.form, 1, 'Reversed transform eventually reaches Battroid');
const straight = quiet(),
  diagonal = quiet();
for (const s of [straight, diagonal]) {
  s.form = s.targetForm = 1;
  s.position.set(0, GROUND_HEIGHT, 0);
  s.velocity.set(0, 0, 0);
  s.attitude.identity();
  s.pitch = 0;
  s.engineSpool = 0;
}
simulate(straight, { ...idleInput(), forward: 1 }, 2);
simulate(diagonal, { ...idleInput(), forward: 1, strafe: 1 }, 2);
assert(
  Math.abs(straight.velocity.length() - diagonal.velocity.length()) < 0.2,
  'Diagonal running is normalized',
);
assert(
  straight.position.distanceTo(new Vector3(0, GROUND_HEIGHT, 0)) > 12,
  'Battroid runs',
);
simulate(straight, { ...idleInput(), lift: 1 }, 4);
assert(straight.position.y > 10, 'Jump jets ascend');
simulate(straight, idleInput(), 8);
assert(
  Math.abs(straight.position.y - GROUND_HEIGHT) < 1e-6,
  'Battroid lands without sinking',
);
const boosted = quiet();
simulate(boosted, { ...idleInput(), boost: true }, 1);
assert(boosted.velocity.length() > moving.velocity.length());
assert(boosted.energy < 100);
simulate(boosted, idleInput(), 2);
assert.equal(boosted.energy, 100, 'Boost recharges');
assert(
  segmentHitsSphere(
    new Vector3(-20, 0, 0),
    new Vector3(20, 0, 0),
    new Vector3(),
    1,
  ),
  'Swept projectiles hit between endpoints',
);
assert(
  !segmentHitsSphere(
    new Vector3(-20, 3, 0),
    new Vector3(20, 3, 0),
    new Vector3(),
    1,
  ),
);
const shooting = quiet();
shooting.form = shooting.targetForm = 0.5;
shooting.position.set(0, 12, 0);
shooting.velocity.set(0, 0, 0);
shooting.attitude.identity();
shooting.pitch = 0;
shooting.thrustDirection.set(0, 1, 0);
shooting.engineSpool = 0.806;
shooting.targets = [
  {
    id: 900,
    ground: true,
    base: new Vector3(0, 12, -32),
    position: new Vector3(0, 12, -32),
    health: 50,
    cooldown: 1000,
  },
];
simulate(shooting, { ...idleInput(), fire: true }, 1);
assert.equal(shooting.kills, 1, 'Gunfire destroys a target');
assert.equal(shooting.score, 150, 'Destroyed target awards score only once');
assert(shooting.nextId < 30, 'Sustained fire respects cooldown');
const missile = quiet();
missile.form = missile.targetForm = 0.5;
missile.position.set(0, 12, 0);
missile.velocity.set(0, 0, 0);
missile.attitude.identity();
missile.pitch = 0;
missile.thrustDirection.set(0, 1, 0);
missile.engineSpool = 0.806;
missile.targets = [
  {
    id: 901,
    ground: true,
    base: new Vector3(0, 12, -32),
    position: new Vector3(0, 12, -32),
    health: 50,
    cooldown: 1000,
  },
];
simulate(missile, { ...idleInput(), missile: true }, 1);
assert.equal(missile.kills, 1, 'Locked missile reaches target');
assert(missile.missileCooldown > 1, 'Missiles reload');
const strike = quiet();
strike.form = strike.targetForm = 1;
strike.position.set(0, GROUND_HEIGHT, 0);
strike.velocity.set(0, 0, 0);
strike.attitude.identity();
strike.pitch = 0;
strike.engineSpool = 0;
strike.targets = [-5, 5].map((z, i) => ({
  id: 902 + i,
  ground: true,
  base: new Vector3(0, GROUND_HEIGHT, z),
  position: new Vector3(0, GROUND_HEIGHT, z),
  health: 50,
  cooldown: 1000,
}));
simulate(strike, { ...idleInput(), melee: true }, 0.3);
assert.equal(strike.kills, 1, 'Strike only damages targets ahead within reach');
assert.equal(strike.targets[0].id, 903);
const damage = quiet();
damage.health = 6;
damage.shots = [
  {
    id: 999,
    position: damage.position.clone().add(new Vector3(0, 0, -2)),
    velocity: new Vector3(0, 0, 32),
    life: 2,
    enemy: true,
    missile: false,
    target: null,
  },
];
simulate(damage, idleInput(), 0.1);
assert.equal(damage.phase, 'defeat', 'Enemy fire can end a sortie');
const waves = quiet();
waves.targets = [];
simulate(waves, idleInput(), 2.6);
assert.equal(waves.wave, 2);
assert.equal(waves.targets.length, 6);
waves.wave = 3;
waves.targets = [];
waves.waveDelay = 0;
simulate(waves, idleInput(), 2.6);
assert.equal(waves.phase, 'complete', 'All waves have a completion state');
const expiry = quiet();
expiry.shots = [
  {
    id: 999,
    position: new Vector3(100, 90, 100),
    velocity: new Vector3(1, 0, 0),
    life: 0.1,
    enemy: false,
    missile: false,
    target: null,
  },
];
simulate(expiry, idleInput(), 0.2);
assert.equal(expiry.shots.length, 0, 'Missed projectiles expire');
const pointers = new PointerActions();
pointers.press(1, 'fire');
pointers.press(2, 'boost');
pointers.release(1);
assert(!pointers.has('fire'));
assert(pointers.has('boost'));
pointers.release(2);
assert(!pointers.has('boost'));
pointers.press(4, 'fire');
pointers.clear();
assert.equal(pointers.held.size, 0, 'Cancel/blur clear pointer ownership');
// Exercise the exact production rig adapter under displaced world transforms.
const rig = createMecha(),
  wrapper = new Group();
wrapper.add(rig.root);
const state = quiet();
state.targets = [];
state.form = state.targetForm = 1;
state.position.set(30, 40, -20);
state.yaw = 0.8;
state.pitch = state.aimPitch = 0.25;
state.attitude.setFromEuler(new Euler(state.pitch, state.yaw, 0, 'YXZ'));
posePlayer(rig, wrapper, state);
const first = rig.meshes.map((m) => m.getWorldPosition(new Vector3()));
state.position.y += 25;
posePlayer(rig, wrapper, state);
rig.meshes.forEach((m, i) =>
  assert(
    m
      .getWorldPosition(new Vector3())
      .sub(first[i])
      .distanceTo(new Vector3(0, 25, 0)) < 1e-6,
    'Rig grounding never cancels player altitude',
  ),
);
const axis = new Vector3(0, -1, 0).transformDirection(
  rig.objects.get('gun-pod').matrixWorld,
);
assert(
  axis.dot(direction(state.yaw, state.pitch)) > 0.99,
  'Deployed gun points along the aiming direction',
);
state.targets = [];
for (const [form, pitch, roll, aimPitch] of [
  [0.5, 0, 0.8, 0.65],
  [0.5, 0.6, 0.8, -0.65],
  [1, -0.4, -0.7, 0.4],
]) {
  state.form = state.targetForm = form;
  state.pitch = pitch;
  state.roll = roll;
  state.aimPitch = aimPitch;
  state.attitude.setFromEuler(new Euler(pitch, state.yaw, roll, 'YXZ'));
  posePlayer(rig, wrapper, state);
  const barrel = new Vector3(0, -1, 0).transformDirection(
    rig.objects.get('gun-pod').matrixWorld,
  );
  assert(
    barrel.dot(aimDirection(state)) > 0.99999,
    'Gun cradle compensates bank, pitch and yaw in deployed modes',
  );
}
state.form = state.targetForm = 1;
state.position.set(0, GROUND_HEIGHT, 0);
state.yaw = 0;
state.pitch = state.aimPitch = 0;
state.attitude.identity();
state.grounded = true;
state.velocity.set(0, 0, -10);
for (let i = 0; i < 40; i++) {
  state.time = i / 40;
  state.distanceTravelled = i / 4;
  posePlayer(rig, wrapper, state);
  const floor = Math.min(
    ...['port-foot', 'starboard-foot'].map(
      (id) => new Box3().setFromObject(rig.objects.get(id), true).min.y,
    ),
  );
  assert(
    Math.abs(floor - PHYSICS.deckClearance) < 0.001,
    'Running feet stay above deck',
  );
}
rig.dispose();
const muzzleRuns = [10, 120].map((hz) => {
  const s = quiet();
  s.targets = [];
  const offset = new Vector3(4, -1, -2);
  for (let i = 0; i < hz * 0.4; i++) {
    const muzzle = offset.clone().applyQuaternion(s.attitude).add(s.position);
    advanceGame(s, { ...idleInput(), fire: true }, 1 / hz, muzzle);
  }
  return s;
});
assert.equal(muzzleRuns[0].shots.length, muzzleRuns[1].shots.length);
muzzleRuns[0].shots.forEach((shot, i) =>
  assert(
    shot.position.distanceTo(muzzleRuns[1].shots[i].position) < 1e-6,
    'Moving muzzle is evaluated per substep; no low-frame-rate projectile origin lag',
  ),
);
console.log(
  'PASS: flight, transform reversal, running, jump jets, boost, swept shots, homing missiles, strike, damage, waves, pause, pointer cleanup, rig altitude and gun alignment.',
);
