import { MathUtils, Quaternion, Vector3 } from 'three';
import {
  createVehicleState,
  integrateVehicle,
  PHYSICS,
  type VehicleState,
} from './flightPhysics.ts';

export interface GameInput {
  forward: number;
  turn: number;
  strafe: number;
  lift: number;
  lookX: number;
  lookY: number;
  fire: boolean;
  missile: boolean;
  melee: boolean;
  boost: boolean;
  brake: boolean;
}
export const idleInput = (): GameInput => ({
  forward: 0,
  turn: 0,
  strafe: 0,
  lift: 0,
  lookX: 0,
  lookY: 0,
  fire: false,
  missile: false,
  melee: false,
  boost: false,
  brake: false,
});
export interface Target {
  id: number;
  ground: boolean;
  base: Vector3;
  position: Vector3;
  health: number;
  cooldown: number;
}
export interface Shot {
  id: number;
  position: Vector3;
  velocity: Vector3;
  life: number;
  enemy: boolean;
  missile: boolean;
  target: number | null;
}
export interface Burst {
  id: number;
  position: Vector3;
  life: number;
  hit: boolean;
}
export interface GameState extends VehicleState {
  phase: 'running' | 'paused' | 'defeat' | 'complete';
  position: Vector3;
  velocity: Vector3;
  yaw: number;
  pitch: number;
  roll: number;
  form: number;
  targetForm: number;
  health: number;
  energy: number;
  time: number;
  score: number;
  kills: number;
  wave: number;
  waveDelay: number;
  fireCooldown: number;
  missileCooldown: number;
  meleeCooldown: number;
  attackPulse: number;
  hitFlash: number;
  hitMarker: number;
  muzzleFlash: number;
  targets: Target[];
  shots: Shot[];
  bursts: Burst[];
  nextId: number;
}
export const FORM_NAMES = ['Fighter', 'GERWALK', 'Battroid'] as const;
export function direction(yaw: number, pitch = 0) {
  return new Vector3(
    -Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    -Math.cos(yaw) * Math.cos(pitch),
  );
}
export function aimDirection(state: GameState) {
  return state.form < 0.45
    ? new Vector3(0, 0, -1).applyQuaternion(state.attitude)
    : direction(state.yaw, state.aimPitch);
}
export function createGameState(): GameState {
  const state: GameState = {
    ...createVehicleState(),
    phase: 'running',
    targetForm: 0,
    health: 100,
    energy: 100,
    time: 0,
    score: 0,
    kills: 0,
    wave: 1,
    waveDelay: 0,
    fireCooldown: 0,
    missileCooldown: 0,
    meleeCooldown: 0,
    attackPulse: 0,
    hitFlash: 0,
    hitMarker: 0,
    muzzleFlash: 0,
    targets: [],
    shots: [],
    bursts: [],
    nextId: 1,
  };
  spawnWave(state);
  return state;
}
export function spawnWave(state: GameState) {
  const ahead = direction(state.yaw);
  const right = new Vector3(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
  for (let i = 0; i < 6; i++) {
    const ground = i >= 4;
    const base = state.position
      .clone()
      .addScaledVector(ahead, 350 + (i % 3) * 120)
      .addScaledVector(right, (i % 2 ? 1 : -1) * (65 + (i % 3) * 40));
    base.y = ground
      ? 4.2
      : MathUtils.clamp(state.position.y + (i % 2 ? 20 : -20), 20, 5000);
    state.targets.push({
      id: state.nextId++,
      ground,
      base,
      position: base.clone(),
      health: 50,
      cooldown: 3 + i * 0.55,
    });
  }
}
export function setForm(state: GameState, form: number) {
  if (state.phase === 'running') state.targetForm = MathUtils.clamp(form, 0, 1);
}
/** Swept collision: fast shots cannot tunnel through small targets. */
export function segmentHitsSphere(
  from: Vector3,
  to: Vector3,
  center: Vector3,
  radius: number,
) {
  const path = to.clone().sub(from);
  const u = MathUtils.clamp(
    center.clone().sub(from).dot(path) / Math.max(path.lengthSq(), 1e-12),
    0,
    1,
  );
  return (
    from.clone().addScaledVector(path, u).distanceToSquared(center) <=
    radius * radius
  );
}
export function findLock(state: GameState, cone = 0.965) {
  const forward = aimDirection(state);
  let best: Target | null = null,
    rank = -Infinity;
  for (const target of state.targets) {
    if (target.health <= 0) continue;
    const offset = target.position.clone().sub(state.position);
    const distance = offset.length();
    const alignment = offset.normalize().dot(forward);
    const score = alignment - distance * 0.00002;
    if (distance < 1200 && alignment > cone && score > rank) {
      best = target;
      rank = score;
    }
  }
  return best;
}
function burst(state: GameState, position: Vector3, hit = false) {
  state.bursts.push({
    id: state.nextId++,
    position: position.clone(),
    life: hit ? 0.22 : 0.65,
    hit,
  });
}
function damageTarget(state: GameState, target: Target, damage: number) {
  if (target.health <= 0) return;
  target.health -= damage;
  state.hitMarker = 0.18;
  burst(state, target.position, target.health > 0);
  if (target.health <= 0) {
    state.kills++;
    state.score += target.ground ? 150 : 100;
  }
}
function fire(state: GameState, missile: boolean, muzzle?: Vector3) {
  const locked = findLock(state);
  const position =
    muzzle?.clone() ??
    state.position
      .clone()
      .addScaledVector(direction(state.yaw), 2)
      .add(
        new Vector3(
          Math.cos(state.yaw) * 1.3,
          -0.25,
          -Math.sin(state.yaw) * 1.3,
        ),
      );
  const aim = locked
    ? locked.position.clone().sub(position).normalize()
    : aimDirection(state);
  state.shots.push({
    id: state.nextId++,
    position,
    velocity: aim.multiplyScalar(missile ? 110 : 900).add(state.velocity),
    life: missile ? 10 : 2.5,
    enemy: false,
    missile,
    target: locked?.id ?? null,
  });
  state.muzzleFlash = 0.09;
}
function step(
  state: GameState,
  input: GameInput,
  dt: number,
  muzzleLocal?: Vector3,
) {
  state.time += dt;
  state.form = MathUtils.lerp(
    state.form,
    state.targetForm,
    Math.min(
      1,
      (dt * 0.4) / Math.max(Math.abs(state.targetForm - state.form), 1e-9),
    ),
  );
  if (Math.abs(state.form - state.targetForm) < 0.00001)
    state.form = state.targetForm;
  const wasGrounded = state.grounded;
  integrateVehicle(state, input, dt);
  if (!wasGrounded && state.grounded && state.telemetry.touchdownSpeed > 6) {
    state.health = Math.max(
      0,
      state.health - (state.telemetry.touchdownSpeed - 6) ** 2 * 0.7,
    );
    state.hitFlash = 0.4;
    if (state.health <= 0) state.phase = 'defeat';
  }
  if (state.grounded && state.form < 0.2 && state.velocity.length() > 25) {
    state.health = Math.max(
      0,
      state.health - state.velocity.lengthSq() * 0.003 * dt,
    );
    state.hitFlash = 0.15;
    if (state.health <= 0) state.phase = 'defeat';
  }
  const flatForward = direction(state.yaw);
  const muzzle = muzzleLocal
    ?.clone()
    .applyQuaternion(state.attitude)
    .add(state.position);
  for (const key of [
    'fireCooldown',
    'missileCooldown',
    'meleeCooldown',
    'attackPulse',
    'hitFlash',
    'hitMarker',
    'muzzleFlash',
  ] as const)
    state[key] = Math.max(0, state[key] - dt);
  if (input.fire && state.fireCooldown <= 0) {
    fire(state, false, muzzle);
    state.fireCooldown = 0.105;
  }
  if (input.missile && state.missileCooldown <= 0) {
    fire(state, true, muzzle);
    state.missileCooldown = 2.6;
  }
  if (input.melee && state.form > 0.9 && state.meleeCooldown <= 0) {
    state.meleeCooldown = 1.1;
    state.attackPulse = 0.4;
    for (const target of state.targets) {
      const offset = target.position.clone().sub(state.position);
      if (offset.length() < 10 && offset.normalize().dot(flatForward) > 0.3)
        damageTarget(state, target, 80);
    }
  }
  for (const target of state.targets) {
    if (target.health <= 0) continue;
    if (!target.ground)
      target.position
        .copy(target.base)
        .add(
          new Vector3(
            Math.sin(state.time * 0.5 + target.id) * 5,
            Math.sin(state.time * 0.7 + target.id) * 2,
            Math.cos(state.time * 0.4 + target.id) * 3,
          ),
        );
    target.cooldown -= dt;
    if (
      target.cooldown <= 0 &&
      target.position.distanceTo(state.position) < 900
    ) {
      const aim = state.position
        .clone()
        .addScaledVector(state.velocity, 0.2)
        .sub(target.position)
        .normalize();
      state.shots.push({
        id: state.nextId++,
        position: target.position.clone(),
        velocity: aim.multiplyScalar(300),
        life: 5,
        enemy: true,
        missile: false,
        target: null,
      });
      target.cooldown = 3.7 - state.wave * 0.4 + (target.id % 3) * 0.35;
    }
  }
  for (const shot of state.shots) {
    const old = shot.position.clone();
    if (shot.missile) {
      const target = state.targets.find(
        (t) => t.id === shot.target && t.health > 0,
      );
      const speed = shot.velocity.length();
      const forward = shot.velocity.clone().normalize();
      if (target) {
        const desired = target.position.clone().sub(shot.position).normalize();
        const turn = new Quaternion().setFromUnitVectors(forward, desired);
        const angle = turn.angleTo(new Quaternion());
        // 20 g lateral acceleration limit; propulsion does not depend on lock.
        forward.applyQuaternion(
          new Quaternion().slerp(
            turn,
            Math.min(
              1,
              (((20 * PHYSICS.gravity) / Math.max(speed, 1)) * dt) /
                Math.max(angle, 1e-6),
            ),
          ),
        );
      }
      shot.velocity
        .copy(forward)
        .multiplyScalar(Math.min(650, speed + (shot.life > 6 ? 90 : -8) * dt));
    }
    shot.velocity.y -= PHYSICS.gravity * dt;
    shot.position.addScaledVector(shot.velocity, dt);
    shot.life -= dt;
    if (shot.enemy) {
      if (segmentHitsSphere(old, shot.position, state.position, 4.2)) {
        state.health = Math.max(0, state.health - 6);
        state.hitFlash = 0.25;
        shot.life = 0;
        if (state.health <= 0) state.phase = 'defeat';
      }
    } else {
      for (const target of state.targets)
        if (
          target.health > 0 &&
          segmentHitsSphere(
            old,
            shot.position,
            target.position,
            target.ground ? 5 : 4.3,
          )
        ) {
          damageTarget(state, target, shot.missile ? 75 : 14);
          shot.life = 0;
          break;
        }
    }
    if (shot.position.y < 0.1) shot.life = 0;
  }
  state.shots = state.shots.filter((shot) => shot.life > 0).slice(-180);
  state.targets = state.targets.filter((target) => target.health > 0);
  for (const fx of state.bursts) fx.life -= dt;
  state.bursts = state.bursts.filter((fx) => fx.life > 0).slice(-32);
  if (state.targets.length === 0 && state.phase === 'running') {
    state.waveDelay += dt;
    if (state.waveDelay > 2.5) {
      if (state.wave >= 3) state.phase = 'complete';
      else {
        state.wave++;
        state.waveDelay = 0;
        state.health = Math.min(100, state.health + 20);
        spawnWave(state);
      }
    }
  }
}
/** Bounded fixed substeps keep collision and input behavior stable at low frame rates. */
export function advanceGame(
  state: GameState,
  input: GameInput,
  delta: number,
  muzzle?: Vector3,
) {
  if (state.phase !== 'running') return;
  const muzzleLocal = muzzle
    ?.clone()
    .sub(state.position)
    .applyQuaternion(state.attitude.clone().invert());
  // Pointer deltas become bounded rate commands, applied once across all substeps.
  const duration = Math.min(Math.max(delta, 0), 0.1);
  const controls = {
    ...input,
    lookX: MathUtils.clamp(input.lookX / Math.max(duration, 1e-6), -2, 2),
    lookY: MathUtils.clamp(input.lookY / Math.max(duration, 1e-6), -2, 2),
  };
  let remaining = Math.min(Math.max(delta, 0), 0.1);
  while (remaining > 1e-9 && state.phase === 'running') {
    const dt = Math.min(remaining, 1 / 120);
    step(state, controls, dt, muzzleLocal);
    remaining -= dt;
  }
}

/** Pointer ownership is independent from keyboard ownership and other fingers. */
export class PointerActions {
  held = new Map<number, string>();
  press(id: number, action: string) {
    this.held.set(id, action);
  }
  release(id: number) {
    this.held.delete(id);
  }
  has(action: string) {
    return [...this.held.values()].includes(action);
  }
  clear() {
    this.held.clear();
  }
}
