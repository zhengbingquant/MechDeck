import * as THREE from 'three';
export function orbitStep(
  position: THREE.Vector3,
  target: THREE.Vector3,
  destination: THREE.Vector3,
  radius: number,
  factor: number,
) {
  const from = position.clone().sub(target).normalize();
  const to = destination.clone().sub(target).normalize();
  const turn = new THREE.Quaternion().setFromUnitVectors(from, to);
  const step = new THREE.Quaternion().slerp(turn, factor);
  return from.applyQuaternion(step).multiplyScalar(radius).add(target);
}
export function frameBounds(
  bounds: THREE.Box3,
  direction: THREE.Vector3,
  aspect: number,
  fov: number,
) {
  const center = bounds.getCenter(new THREE.Vector3());
  const forward = direction.clone().normalize();
  const right = new THREE.Vector3()
    .crossVectors(new THREE.Vector3(0, 1, 0), forward)
    .normalize();
  if (right.lengthSq() < 0.01) right.set(1, 0, 0);
  const up = new THREE.Vector3().crossVectors(forward, right).normalize();
  const tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  let distance = 3;
  for (const x of [bounds.min.x, bounds.max.x])
    for (const y of [bounds.min.y, bounds.max.y])
      for (const z of [bounds.min.z, bounds.max.z]) {
        const point = new THREE.Vector3(x, y, z).sub(center);
        distance = Math.max(
          distance,
          point.dot(forward) +
            Math.max(
              Math.abs(point.dot(right)) / (tan * aspect * 0.85),
              Math.abs(point.dot(up)) / (tan * 0.82),
            ),
        );
      }
  return {
    position: center.clone().addScaledVector(forward, distance),
    target: center,
  };
}
