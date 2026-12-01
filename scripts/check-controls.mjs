import assert from 'node:assert/strict';
import { Vector3, Quaternion } from 'three';
import { createMecha } from '../app/mecha.ts';
import { resolveFlightControls } from '../app/flightControls.ts';
import {
  createVehicleState,
  PHYSICS,
  aerodynamicForces,
  integrateVehicle,
} from '../app/flightPhysics.ts';
import { idleInput } from '../app/gameSimulation.ts';

const rig = createMecha();
for (const side of ['port', 'starboard']) {
  rig.pose(0);
  const hinge = rig.bones[`${side}-rudder-hinge`];
  const neutralEdge = new Vector3(0, 0.45, 0.16).applyMatrix4(
    hinge.matrixWorld,
  );
  rig.flightControls({ rudder: 1 }, 0);
  const leftEdge = new Vector3(0, 0.45, 0.16).applyMatrix4(hinge.matrixWorld);
  assert(
    leftEdge.x < neutralEdge.x - 0.03,
    'Nose-left yaw command moves both rudder trailing edges left',
  );
}

const mixed = resolveFlightControls({ flap: 1, elevator: -1, aileron: 1 });
const saturatedA = resolveFlightControls({ flap: 0.9, elevator: -1 });
const saturatedB = resolveFlightControls({ flap: 1, elevator: -1 });
assert.deepEqual(saturatedA.port, saturatedB.port);
assert.deepEqual(saturatedA.starboard, saturatedB.starboard);
assert.equal(
  saturatedA.elevator,
  saturatedB.elevator,
  'Identical saturated panel geometry produces identical pitch moments',
);
assert(
  mixed.aileron < 0.4,
  'At the flap stops, differential roll authority is reduced',
);
assert(
  mixed.elevator > -0.6,
  'Hinge stops also reduce combined pitch authority',
);
const rolling = [0, 1].map((flap) => {
  const s = createVehicleState();
  s.surfaces.flap = flap;
  s.surfaces.elevator = -1;
  s.surfaces.aileron = 1;
  integrateVehicle(s, { ...idleInput(), turn: -1 }, 1 / 120);
  return s.angularVelocity.z;
});
assert(
  rolling[1] > 0 && rolling[1] < rolling[0] * 0.7,
  'Clipped surfaces produce less roll acceleration in the actual integrator',
);

const velocity = new Vector3(0, -4, -100);
const neutral = createVehicleState().surfaces;
for (const form of [0.55, 0.7, 1]) {
  const closed = {
    ...neutral,
    elevator: 1,
    aileron: 1,
    rudder: 1,
    flap: 1,
    slat: 1,
    airbrake: 1,
  };
  const a = aerodynamicForces(velocity, new Quaternion(), 100, form, neutral);
  const b = aerodynamicForces(velocity, new Quaternion(), 100, form, closed);
  assert(
    a.lift.distanceTo(b.lift) < 1e-8 && a.drag.distanceTo(b.drag) < 1e-8,
    'Retracted surfaces cannot provide invisible lift or drag',
  );
}
const brakeClosed = aerodynamicForces(velocity, new Quaternion(), 100, 0.3, {
  ...neutral,
  airbrake: 1,
});
const noBrake = aerodynamicForces(
  velocity,
  new Quaternion(),
  100,
  0.3,
  neutral,
);
assert(
  brakeClosed.drag.distanceTo(noBrake.drag) < 1e-8,
  'Closed transformation airbrake has no residual brake drag',
);
const battroid = aerodynamicForces(velocity, new Quaternion(), 100, 1, neutral);
assert.equal(
  battroid.lift.length(),
  0,
  'Stowed wings do not generate wing lift',
);
assert(
  battroid.drag.dot(velocity) < 0,
  'Exposed Battroid body still experiences drag',
);

let previous = null;
for (let i = 0; i <= 200; i++) {
  const form = i / 200;
  const request = {
    elevator: -0.6,
    aileron: 0.8,
    rudder: 0.7,
    flap: 0.9,
    slat: 0.8,
    sweep: 0.9,
    airbrake: 0.7,
  };
  const mapped = resolveFlightControls(request, form);
  rig.pose(form);
  rig.flightControls(request, form);
  const normals = ['port', 'starboard'].map((side) =>
    new Vector3(0, 1, 0).transformDirection(
      rig.bones[`${side}-wing-fold`].matrixWorld,
    ),
  );
  const averageNormal = normals[0].add(normals[1]).normalize();
  assert(
    averageNormal.distanceTo(new Vector3(...mapped.wingNormal)) < 1e-6,
    'Lift reference follows the actual average orientation of the folding wings',
  );
  const forces = aerodynamicForces(
    velocity,
    new Quaternion(),
    100,
    form,
    request,
  );
  const physical = forces.controls;
  const tips = [-1, 1].map((sign) =>
    new Vector3(sign * 2.945, 0, 0.99).applyMatrix4(
      rig.bones[`${sign === -1 ? 'port' : 'starboard'}-wing-fold`].matrixWorld,
    ),
  );
  assert(
    Math.abs(forces.span - (tips[1].x - tips[0].x) * PHYSICS.modelScale) < 1e-6,
    'Aerodynamic reference span includes rendered transformation sweep and fold',
  );
  for (const [side, sign] of [
    ['port', -1],
    ['starboard', 1],
  ]) {
    assert(
      Math.abs(
        rig.bones[`${side}-flap-hinge`].rotation.x - sign * physical[side].flap,
      ) < 1e-9,
    );
    assert(
      Math.abs(
        rig.bones[`${side}-aileron-hinge`].rotation.x -
          sign * physical[side].aileron,
      ) < 1e-9,
    );
    assert(
      Math.abs(rig.bones[`${side}-rudder-hinge`].rotation.y - physical.rudder) <
        1e-9,
    );
  }
  const positions = rig.meshes.map((mesh) =>
    mesh.getWorldPosition(new Vector3()),
  );
  if (previous)
    positions.forEach((position, index) =>
      assert(
        position.distanceTo(previous[index]) < 0.4,
        'Control interlocks preserve continuous geometry during transformation',
      ),
    );
  previous = positions;
}
rig.dispose();
console.log(
  'PASS: physical rudder sign, saturated control authority, closed-surface force regression, folded-wing lift, and matching rendered/aerodynamic geometry through 201 poses.',
);
