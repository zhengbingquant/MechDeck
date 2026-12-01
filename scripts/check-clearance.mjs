import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { createMecha } from '../app/mecha.ts';
const rig = createMecha();
const cache = new Map();
const primary = (id) =>
  rig.objects
    .get(id)
    .children.filter((o) => o.isMesh)
    .slice(0, 1);
const gun = rig.objects
  .get('gun-pod')
  .children.filter((o) => o.isMesh)
  .slice(0, 7);
function shape(mesh) {
  if (!cache.has(mesh)) {
    const geometry = mesh.geometry.clone();
    cache.set(mesh, {
      geometry,
      bvh: new MeshBVH(geometry),
      box: new THREE.Box3(),
    });
  }
  return cache.get(mesh);
}
const rayDirection = new THREE.Vector3(0.718, 0.313, 0.621).normalize();
function inside(point, solid) {
  const nearest = {
    point: new THREE.Vector3(),
    distance: Infinity,
    faceIndex: -1,
  };
  solid.bvh.closestPointToPoint(point, nearest);
  if (nearest.distance < 1e-5) return false;
  const distances = solid.bvh
    .raycast(new THREE.Ray(point, rayDirection), THREE.DoubleSide)
    .map((hit) => hit.distance)
    .filter((d) => d > 1e-6)
    .sort((a, b) => a - b);
  return (
    distances.filter((d, i) => i === 0 || d - distances[i - 1] > 1e-5).length %
      2 ===
    1
  );
}
function intersects(a, b) {
  const sa = shape(a),
    sb = shape(b);
  sa.box.setFromObject(a, true);
  sb.box.setFromObject(b, true);
  if (!sa.box.intersectsBox(sb.box)) return false;
  const bToA = new THREE.Matrix4()
    .copy(a.matrixWorld)
    .invert()
    .multiply(b.matrixWorld);
  if (sa.bvh.intersectsGeometry(sb.geometry, bToA)) return true;
  const aToB = bToA.clone().invert();
  const pointA = new THREE.Vector3()
    .fromBufferAttribute(sa.geometry.getAttribute('position'), 0)
    .applyMatrix4(aToB);
  const pointB = new THREE.Vector3()
    .fromBufferAttribute(sb.geometry.getAttribute('position'), 0)
    .applyMatrix4(bToA);
  return inside(pointA, sb) || inside(pointB, sa);
}
const pairs = [];
for (const side of ['port', 'starboard']) {
  for (const part of [
    'shoulder',
    'upper-arm',
    'forearm',
    'thigh',
    'shin',
    'tail-fin',
  ])
    pairs.push([`${side}-wing`, `${side}-${part}`]);
  pairs.push([`${side}-wing`, 'tail-deck']);
  for (const arm of ['upper-arm', 'forearm'])
    for (const leg of ['thigh', 'shin'])
      pairs.push([`${side}-${arm}`, `${side}-${leg}`]);
  for (const arm of ['upper-arm', 'forearm'])
    pairs.push([`${side}-${arm}`, 'nose']);
}
pairs.push(['gun-pod', 'starboard-thigh'], ['gun-pod', 'starboard-shin']);
pairs.push(['port-tail-fin', 'starboard-tail-fin']);
for (const side of ['port', 'starboard'])
  pairs.push(['nose', `${side}-thigh`], ['nose', `${side}-shin`]);
for (const side of ['port', 'starboard']) {
  for (const surface of ['flap', 'aileron', 'slat']) {
    for (const neighbor of [
      'wing',
      'shoulder',
      'upper-arm',
      'forearm',
      'thigh',
      'shin',
      'tail-fin',
      'rudder',
    ])
      pairs.push([`${side}-${surface}`, `${side}-${neighbor}`]);
    pairs.push([`${side}-${surface}`, 'tail-deck']);
  }
  pairs.push(
    [`${side}-flap`, `${side}-aileron`],
    [`${side}-rudder`, `${side}-tail-fin`],
    [`${side}-rudder`, 'tail-deck'],
  );
}
pairs.push(
  ['port-rudder', 'starboard-rudder'],
  ['port-rudder', 'starboard-tail-fin'],
  ['starboard-rudder', 'port-tail-fin'],
);
const collisions = new Map();
const steps = Number(process.env.CLEARANCE_STEPS || 200);
for (let i = 0; i <= steps; i++) {
  const t = i / steps;
  rig.pose(t);
  for (const [a, b] of pairs) {
    if (
      (a === 'gun-pod' ? gun : primary(a)).some((ma) =>
        primary(b).some((mb) => intersects(ma, mb)),
      )
    ) {
      const key = `${a} / ${b}`;
      const previous = collisions.get(key);
      collisions.set(key, {
        first: previous?.first ?? t,
        last: t,
        count: (previous?.count ?? 0) + 1,
      });
    }
  }
  if (t >= 0.975)
    for (const side of ['port', 'starboard'])
      if (
        primary('head').some((a) =>
          primary(`${side}-chest`).some((b) => intersects(a, b)),
        )
      )
        collisions.set(`head / ${side}-chest`, { first: t, last: t });
  if (
    t >= 0.91 &&
    primary('head').some((a) =>
      primary('dorsal-hatch').some((b) => intersects(a, b)),
    )
  )
    collisions.set('head / dorsal-hatch', { first: t, last: t });
}
// Surface travel must clear adjacent armor; hinge barrels are deliberately excluded.
for (const deflection of [-1, 1])
  for (const form of [0, 0.25, 0.45, 0.5, 0.6, 1]) {
    rig.pose(form);
    rig.flightControls(
      {
        aileron: deflection,
        elevator: deflection,
        rudder: deflection,
        flap: Math.max(0, deflection),
        slat: Math.max(0, deflection),
        airbrake: Math.max(0, deflection),
        sweep: Math.max(0, deflection),
      },
      form,
    );
    for (const [a, b] of pairs) {
      if (
        (a === 'gun-pod' ? gun : primary(a)).some((ma) =>
          primary(b).some((mb) => intersects(ma, mb)),
        )
      )
        collisions.set(`surface ${deflection}, form ${form}: ${a} / ${b}`, {
          first: form,
          last: form,
        });
    }
  }
for (const [key, result] of collisions)
  console.log(key, JSON.stringify(result));
for (const value of cache.values()) value.geometry.dispose();
rig.dispose();
assert.equal(
  collisions.size,
  0,
  'Unrelated moving armor assemblies must clear each other',
);
console.log(
  `PASS: ${pairs.length} unrelated armor pairs across ${steps + 1} poses, exact triangle intersections plus containment; late sensor/chest clearance.`,
);
