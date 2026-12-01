import assert from 'node:assert/strict';
import { advancePlayback } from '../app/playback.ts';
import { frameBounds, orbitStep } from '../app/camera.ts';
import * as THREE from 'three';
const start = 0.314159;
assert.equal(
  advancePlayback(start, 1, 100, 0.5, true),
  start,
  'Pause preserves exact pose',
);
assert(
  advancePlayback(start, 0, 0.1, 1, false) < start,
  'Reversal starts directly from current pose',
);
const slow = advancePlayback(start, 1, 0.1, 1, false) - start;
const fast = advancePlayback(start, 1, 0.1, 2, false) - start;
assert(
  Math.abs(fast - slow * 2) < 1e-12,
  'Speed changes only advancement rate',
);
assert.equal(advancePlayback(0.999, 1, 1, 3, false), 1, 'Cannot overshoot');
let current = 0;
for (let i = 0; i < 480; i++)
  current = advancePlayback(current, 1, 1 / 60, 1, false);
assert(
  Math.abs(current - 1) < 1e-12,
  '1x completes a full transform in eight seconds',
);
for (const aspect of [390 / 530, 1366 / 520, 1920 / 760]) {
  const bounds = new THREE.Box3(
    new THREE.Vector3(-4.4, -3.34, -3.5),
    new THREE.Vector3(4.4, 4.1, 4),
  );
  const result = frameBounds(
    bounds,
    new THREE.Vector3(1, 0.63, -1.4),
    aspect,
    38,
  );
  const camera = new THREE.PerspectiveCamera(38, aspect, 0.1, 120);
  camera.position.copy(result.position);
  camera.lookAt(result.target);
  camera.updateMatrixWorld(true);
  for (const x of [bounds.min.x, bounds.max.x])
    for (const y of [bounds.min.y, bounds.max.y])
      for (const z of [bounds.min.z, bounds.max.z]) {
        const p = new THREE.Vector3(x, y, z).project(camera);
        assert(
          Math.abs(p.x) <= 0.851 && Math.abs(p.y) <= 0.821,
          'Entire transformation envelope stays in frame',
        );
      }
}
const target = new THREE.Vector3(3, 2, -4);
let position = target.clone().add(new THREE.Vector3(5, 3, 7));
const radius = position.distanceTo(target);
const destination = target
  .clone()
  .add(new THREE.Vector3(-1, 0, 0).multiplyScalar(radius));
for (let i = 0; i < 100; i++) {
  position = orbitStep(position, target, destination, radius, 0.15);
  assert(
    Math.abs(position.distanceTo(target) - radius) < 1e-10,
    'View cube preserves zoom around a panned target',
  );
}
assert(
  position.distanceTo(destination) < 0.001,
  'View cube reaches requested orientation',
);
const opposite = target.clone().sub(position.clone().sub(target));
assert(
  Math.abs(
    orbitStep(position, target, opposite, radius, 0.2).distanceTo(target) -
      radius,
  ) < 1e-10,
  'Opposite faces do not pass through the model',
);
console.log(
  'PASS: exact pause, reversal, speed ratios, endpoint timing, framing at portrait and desktop aspects.',
);
