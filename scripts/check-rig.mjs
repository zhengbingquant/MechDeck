import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createMecha, SYSTEMS } from '../app/mecha.ts';
import { PHYSICS } from '../app/flightPhysics.ts';

const rig = createMecha();
rig.pose(0);
const dimensions = new THREE.Box3();
for (const p of rig.parts)
  if (p.system === 'armor')
    dimensions.union(
      new THREE.Box3().setFromObject(rig.objects.get(p.id), true),
    );
const size = dimensions
  .getSize(new THREE.Vector3())
  .multiplyScalar(PHYSICS.modelScale);
for (const [axis, reference] of [
  ['x', 14.78],
  ['y', 3.84],
  ['z', 14.23],
])
  assert(
    Math.abs(size[axis] / reference - 1) < 0.012,
    'Fighter envelope stays within 1.2% of published dimensions',
  );
rig.flightControls(
  { aileron: 1, rudder: 1, flap: 1, airbrake: 1, sweep: 1 },
  0,
);
assert(
  rig.bones['starboard-aileron-hinge'].rotation.x !==
    rig.bones['port-aileron-hinge'].rotation.x,
);
assert(rig.bones['airbrake-hinge'].rotation.x < -0.8);
assert(rig.bones['starboard-rudder-hinge'].rotation.y < -0.3);
const swept = new THREE.Box3();
for (const side of ['port', 'starboard'])
  for (const name of ['wing', 'slat', 'flap', 'aileron'])
    swept.union(
      new THREE.Box3().setFromObject(rig.objects.get(`${side}-${name}`), true),
    );
assert(
  Math.abs(swept.getSize(new THREE.Vector3()).x * PHYSICS.modelScale - 8.25) <
    0.08,
  'Swept wings match the published span',
);
rig.pose(0);
assert(
  Math.abs(rig.bones['airbrake-hinge'].rotation.x) < 1e-9,
  'Studio reset neutralizes control surfaces',
);
const all = new Set(SYSTEMS.map((s) => s.id));
assert.equal(all.size, 8);
assert.equal(
  new Set(rig.parts.map((p) => p.id)).size,
  rig.parts.length,
  'Unique inspectable part IDs',
);
for (const p of rig.parts) {
  assert(p.name && p.description);
  assert(rig.objects.has(p.id));
}
const original = rig.meshes.map((m) => ({
  mesh: m,
  geometry: m.geometry,
  parent: m.parent,
  scale: m.scale.clone(),
}));
let previous = null;
let largestStep = 0;
const footBounds = new THREE.Box3();
for (let i = 0; i <= 200; i++) {
  rig.pose(i / 200);
  const positions = rig.meshes.map((m) =>
    m.getWorldPosition(new THREE.Vector3()),
  );
  positions.forEach((v, j) => {
    assert(v.toArray().every(Number.isFinite));
    if (previous)
      largestStep = Math.max(largestStep, v.distanceTo(previous[j]));
  });
  previous = positions;
  for (const item of original) {
    assert.equal(item.mesh.geometry, item.geometry);
    assert.equal(item.mesh.parent, item.parent);
    assert(item.mesh.scale.equals(item.scale), 'No animated mesh scaling');
  }
  for (const bone of Object.values(rig.bones)) {
    if (bone.userData.maximumExtension)
      assert(
        bone.userData.extension <= bone.userData.maximumExtension,
        `${bone.name}: telescoping sleeves must remain engaged`,
      );
  }
  if (i >= 100) {
    const floor = Math.min(
      ...['port-foot', 'starboard-foot'].map(
        (id) => footBounds.setFromObject(rig.objects.get(id)).min.y,
      ),
    );
    assert(
      Math.abs(floor + 3.34) < 0.001,
      'Ground configurations must contact the floor',
    );
  }
}
assert(largestStep < 0.4, `Continuity: largest mesh step ${largestStep}`);
rig.style(false, all, null, 0.18);
for (const p of rig.parts)
  assert.equal(rig.objects.get(p.id).visible, p.system === 'armor');
for (const sys of SYSTEMS) {
  rig.style(true, new Set([sys.id]), null, 0.18);
  for (const p of rig.parts)
    assert.equal(
      rig.objects.get(p.id).visible,
      p.system === 'armor' || p.system === sys.id,
    );
}
rig.style(true, all, 'starboard-turbine', 0.15);
for (const mesh of rig.meshes) {
  if (mesh.userData.system === 'armor') {
    assert.equal(mesh.material.opacity, 0.15);
    assert.equal(mesh.material.depthWrite, false);
  }
  if (mesh.userData.partId === 'starboard-turbine')
    assert(mesh.material.emissiveIntensity > 0);
}
rig.style(false, all, null, 0.18);
assert(
  rig.meshes.every((m) => m.material.opacity === 1 && m.material.depthWrite),
);
rig.pose(0);
const left = new THREE.Box3().setFromObject(rig.objects.get('port-tail-fin'));
const right = new THREE.Box3().setFromObject(
  rig.objects.get('starboard-tail-fin'),
);
assert(
  Math.abs(left.min.z - right.min.z) < 0.1 &&
    Math.abs(left.max.z - right.max.z) < 0.1,
  'Tail fins share fore/aft bounds',
);
rig.pose(1);
for (const side of ['port', 'starboard']) {
  const bounds = new THREE.Box3().setFromObject(
    rig.objects.get(`${side}-wing`),
    true,
  );
  assert(bounds.min.z > -0.2, 'Backpack stays behind the chest');
  assert(bounds.min.y > -3.34, 'Wings clear the floor');
}
for (const p of rig.parts) {
  const bounds = new THREE.Box3().setFromObject(rig.objects.get(p.id));
  assert(!bounds.isEmpty());
  assert(
    bounds.getCenter(new THREE.Vector3()).toArray().every(Number.isFinite),
  );
}
const gun = rig.objects.get('gun-pod');
assert.equal(gun.parent, rig.bones['gun-extension']);
assert.equal(gun.parent.parent, rig.bones['starboard-elbow']);
console.log(
  `PASS: ${rig.parts.length} inspectable parts, ${Object.keys(rig.bones).length} bones, ${rig.meshes.length} meshes, 8 independent systems, 201 continuous poses. Maximum pose step ${largestStep.toFixed(3)} units.`,
);
rig.dispose();
