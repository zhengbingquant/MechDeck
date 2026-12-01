import { Euler, MathUtils, Quaternion, Vector3 } from 'three';
import {
  resolveFlightControls,
  type FlightSurfaces,
} from './flightControls.ts';
export type { FlightSurfaces } from './flightControls.ts';

/** SI units throughout. Coefficients/inertias are estimates, not measured VF-1 data.
 * Sources and limitations: PHYSICS.md. No velocity or position steering in flight. */
export const PHYSICS = Object.freeze({
  mass: 18500,
  gravity: 9.80665,
  area: 60,
  span: 14.78,
  militaryThrust: 2 * 11500 * 9.80665,
  boostThrust: 320000,
  friction: 0.8,
  modelScale: 1.882,
  deckClearance: 0.04,
});
export const GROUND_HEIGHT = 3.34 * PHYSICS.modelScale + PHYSICS.deckClearance;
/** Conservative orientation-dependent contact envelope, matching the rig's leg deployment. */
export function supportHeight(form: number, attitude = new Quaternion()) {
  const legProgress = MathUtils.smoothstep(form, 0.1, 0.43);
  const standing = MathUtils.smoothstep(form, 0.55, 0.95);
  const lower =
    Math.max(0.7755, 0.66 + 2.68 * legProgress) * PHYSICS.modelScale;
  const upper = MathUtils.lerp(2.4, 6.4, standing);
  const up = new Vector3(0, 1, 0).applyQuaternion(attitude);
  const right = new Vector3(1, 0, 0).applyQuaternion(attitude);
  const forward = new Vector3(0, 0, -1).applyQuaternion(attitude);
  return (
    Math.max(lower * up.y, -upper * up.y) +
    MathUtils.lerp(7.39, 3.2, standing) * Math.abs(right.y) +
    MathUtils.lerp(7.12, 1.7, standing) * Math.abs(forward.y) +
    PHYSICS.deckClearance
  );
}
export interface PilotInput {
  forward: number;
  turn: number;
  strafe: number;
  lift: number;
  lookX: number;
  lookY: number;
  boost: boolean;
  brake: boolean;
}
export interface VehicleState {
  position: Vector3;
  velocity: Vector3;
  attitude: Quaternion;
  angularVelocity: Vector3;
  inertia: Vector3;
  thrustDirection: Vector3;
  yaw: number;
  pitch: number;
  roll: number;
  aimPitch: number;
  form: number;
  energy: number;
  mass: number;
  throttle: number;
  engineSpool: number;
  engineAvailable: boolean;
  flightAssist: boolean;
  surfaces: FlightSurfaces;
  grounded: boolean;
  distanceTravelled: number;
  telemetry: {
    alpha: number;
    beta: number;
    density: number;
    lift: number;
    drag: number;
    thrust: number;
    gLoad: number;
    stalled: boolean;
    verticalSpeed: number;
    touchdownSpeed: number;
    mach: number;
  };
}
const clamp = MathUtils.clamp,
  smooth = MathUtils.smoothstep;
const UP = new Vector3(0, 1, 0);
const FORWARD = new Vector3(0, 0, -1);
const RIGHT = new Vector3(1, 0, 0);
const slew = (a: number, b: number, rate: number, dt: number) =>
  a + clamp(b - a, -rate * dt, rate * dt);

/** ISA troposphere, isothermal lower stratosphere above 11 km. */
export function atmosphere(altitude: number) {
  const h = Math.max(0, altitude),
    temperature = 288.15 - 0.0065 * Math.min(h, 11000);
  const pressure =
    h <= 11000
      ? 101325 * (temperature / 288.15) ** 5.25588
      : 22632 * Math.exp(-(h - 11000) / 6341.62);
  return {
    density: pressure / (287.05 * temperature),
    soundSpeed: Math.sqrt(1.4 * 287.05 * temperature),
  };
}
export function aeroCoefficients(
  alpha: number,
  beta = 0,
  flap = 0,
  slat = 0,
  sweepAngle = 0,
  foldAngle = 0,
) {
  const stallAngle = 0.26 + slat * 0.06;
  const attached = clamp(
    0.15 + flap * 0.35 + 4.8 * Math.cos(sweepAngle) * alpha,
    -1.45,
    Math.max(1.1, 1.45 + flap * 0.3),
  );
  const separated = smooth(Math.abs(alpha), stallAngle, stallAngle + 0.32);
  const cl = MathUtils.lerp(attached, 1.1 * Math.sin(2 * alpha), separated);
  const span =
    2 *
    PHYSICS.modelScale *
    (0.98 +
      2.945 * Math.cos(foldAngle) * Math.cos(sweepAngle) -
      0.99 * Math.sin(sweepAngle));
  const aspectRatio = span ** 2 / PHYSICS.area;
  const cd =
    0.035 +
    Math.abs(flap) * 0.055 +
    slat * 0.012 +
    (cl * cl) / (Math.PI * 0.78 * aspectRatio) +
    1.1 * Math.sin(alpha) ** 2 +
    0.8 * Math.sin(beta) ** 2;
  return { cl, cd, span, stalled: Math.abs(alpha) > stallAngle };
}
export function aerodynamicForces(
  velocity: Vector3,
  attitude: Quaternion,
  altitude: number,
  form: number,
  surfaces: FlightSurfaces,
) {
  const speed = velocity.length(),
    air = atmosphere(altitude);
  const controls = resolveFlightControls(surfaces, form);
  const forward = FORWARD.clone().applyQuaternion(attitude),
    up = UP.clone().applyQuaternion(attitude),
    right = RIGHT.clone().applyQuaternion(attitude);
  const wingUp = new Vector3(...controls.wingNormal).applyQuaternion(attitude);
  const wingForward = new Vector3().crossVectors(wingUp, right).normalize();
  const flow =
    speed > 1e-6 ? velocity.clone().divideScalar(speed) : forward.clone();
  const alpha =
    speed > 1
      ? Math.atan2(-velocity.dot(wingUp), velocity.dot(wingForward))
      : 0;
  const beta = Math.asin(clamp(flow.dot(right), -1, 1));
  const area = PHYSICS.area * (1 - smooth(form, 0.55, 0.95));
  const dynamicPressure = 0.5 * air.density * speed * speed;
  const qS = dynamicPressure * area;
  // Exposed legs and torso resist airflow even after the wings are stowed.
  // These drag areas are estimates; folded wings do not create wing lift.
  const bodyDragArea =
    14 * smooth(form, 0.08, 0.5) + 11 * smooth(form, 0.55, 0.95);
  const c = aeroCoefficients(
    alpha,
    beta,
    controls.camber,
    controls.slat,
    controls.wingSweep,
    controls.wingFold,
  );
  const lift = wingUp
    .clone()
    .addScaledVector(flow, -wingUp.dot(flow))
    .normalize()
    .multiplyScalar(qS * c.cl * Math.cos(beta) ** 2);
  const waveDrag = 0.14 * smooth(speed / air.soundSpeed, 0.78, 1.2);
  const drag = flow
    .clone()
    .multiplyScalar(
      -(
        qS * (c.cd + waveDrag + controls.airbrake * 0.12) +
        dynamicPressure * bodyDragArea * 1.05
      ),
    );
  // Cross-flow resistance dissipates sideslip energy; it cannot propel the craft.
  const side = right.clone().multiplyScalar(-qS * 0.6 * beta);
  return {
    lift,
    drag,
    side,
    alpha,
    beta,
    qS,
    speed,
    forward,
    right,
    up,
    controls,
    span: c.span,
    ...air,
    stalled: c.stalled,
  };
}
export function createVehicleState(): VehicleState {
  const alpha = 0.059;
  return {
    position: new Vector3(0, 180, 450),
    velocity: new Vector3(0, 0, -110),
    attitude: new Quaternion().setFromEuler(new Euler(alpha, 0, 0, 'YXZ')),
    angularVelocity: new Vector3(),
    inertia: new Vector3(260000, 300000, 110000),
    thrustDirection: new Vector3(0, 0, -1),
    yaw: 0,
    pitch: alpha,
    roll: 0,
    aimPitch: 0,
    form: 0,
    energy: 100,
    mass: PHYSICS.mass,
    throttle: 0.118,
    engineSpool: 0.118,
    engineAvailable: true,
    flightAssist: true,
    grounded: false,
    distanceTravelled: 0,
    surfaces: {
      elevator: 0.1,
      aileron: 0,
      rudder: 0,
      flap: 0,
      slat: 0,
      sweep: 0,
      airbrake: 0,
    },
    telemetry: {
      alpha,
      beta: 0,
      density: 1.2,
      lift: 0,
      drag: 0,
      thrust: 0,
      gLoad: 1,
      stalled: false,
      verticalSpeed: 0,
      touchdownSpeed: 0,
      mach: 0.32,
    },
  };
}

/** Full force + body-torque integration, called at <= 1/120 s. */
export function integrateVehicle(
  s: VehicleState,
  input: PilotInput,
  dt: number,
) {
  const flight = 1 - smooth(s.form, 0.08, 0.48),
    gerwalk = 1 - smooth(s.form, 0.62, 0.95);
  const boost = input.boost && s.energy > 1 && s.engineAvailable;
  s.energy = clamp(s.energy + (boost ? -24 : 15) * dt, 0, 100);
  const airspeed = s.velocity.length(),
    deployed = 1 - flight;
  s.surfaces.airbrake = slew(
    s.surfaces.airbrake,
    input.brake ? flight : 0,
    0.8,
    dt,
  );
  const desiredSweep = smooth(airspeed, 160, 280) * flight;
  const desiredFlap =
    (1 - smooth(airspeed, 62, 110)) * (1 - smooth(s.form, 0.5, 0.65));
  s.surfaces.sweep = slew(s.surfaces.sweep, desiredSweep, 0.8, dt);
  s.surfaces.flap = slew(s.surfaces.flap, desiredFlap, 0.4, dt);
  s.surfaces.slat = slew(
    s.surfaces.slat,
    Math.max(desiredFlap, smooth(Math.abs(s.telemetry.alpha), 0.12, 0.25)) *
      (1 - smooth(s.form, 0.5, 0.65)),
    0.7,
    dt,
  );
  const aero = aerodynamicForces(
    s.velocity,
    s.attitude,
    s.position.y,
    s.form,
    s.surfaces,
  );
  const flatForward = new Vector3(-Math.sin(s.yaw), 0, -Math.cos(s.yaw));
  const flatRight = new Vector3(Math.cos(s.yaw), 0, -Math.sin(s.yaw));
  const command = flatForward
    .clone()
    .multiplyScalar(input.forward)
    .addScaledVector(flatRight, input.strafe);
  if (command.lengthSq() > 1) command.normalize();
  const targetSpeed = (gerwalk > 0.5 ? 18 : 10) * (boost ? 1.6 : 1);
  const groundHeight = supportHeight(s.form, s.attitude);
  const contact = s.position.y <= groundHeight + 0.002 && s.velocity.y <= 0.05;
  const normal = contact ? s.mass * PHYSICS.gravity : 0;
  const thrustLimit = s.engineAvailable
    ? boost
      ? PHYSICS.boostThrust
      : PHYSICS.militaryThrust
    : 0;
  s.throttle = clamp(s.throttle + input.forward * flight * dt * 0.24, 0, 1);
  const hoverRequest = command
    .clone()
    .multiplyScalar(targetSpeed)
    .sub(s.velocity)
    .multiplyScalar(s.mass / 1.2);
  hoverRequest.y =
    s.mass * (PHYSICS.gravity + (input.lift * 8 - s.velocity.y) / 0.9);
  // Upward vectoring cone: the engines cannot instantaneously thrust backwards.
  hoverRequest.y = Math.max(0, hoverRequest.y);
  const horizontal = Math.hypot(hoverRequest.x, hoverRequest.z),
    coneLimit = hoverRequest.y * Math.tan(Math.PI / 6);
  if (horizontal > coneLimit && horizontal > 0) {
    hoverRequest.x *= coneLimit / horizontal;
    hoverRequest.z *= coneLimit / horizontal;
  }
  const hoverFraction = Math.min(
    1,
    hoverRequest.length() / Math.max(thrustLimit, 1),
  );
  const jumpFraction = input.lift > 0 ? 1 : 0;
  const vectoredFraction =
    gerwalk * hoverFraction + (1 - gerwalk) * jumpFraction;
  const requestedFraction = MathUtils.lerp(
    boost ? 1 : s.throttle,
    vectoredFraction,
    deployed,
  );
  s.engineSpool = slew(
    s.engineSpool,
    s.engineAvailable ? requestedFraction : 0,
    0.55,
    dt,
  );
  const vectoredDirection =
    hoverRequest.lengthSq() > 1 ? hoverRequest.normalize() : UP.clone();
  vectoredDirection.lerp(UP, 1 - gerwalk).normalize();
  const requestedDirection = aero.forward
    .clone()
    .lerp(vectoredDirection, deployed)
    .normalize();
  const nozzleRotation = new Quaternion().setFromUnitVectors(
    s.thrustDirection,
    requestedDirection,
  );
  const allowedRotation = Math.min(
    1,
    (dt * 1.3) / Math.max(nozzleRotation.angleTo(new Quaternion()), 1e-6),
  );
  s.thrustDirection
    .applyQuaternion(new Quaternion().slerp(nozzleRotation, allowedRotation))
    .normalize();
  const thrust = s.thrustDirection
    .clone()
    .multiplyScalar(s.engineSpool * thrustLimit);
  const force = aero.lift.clone().add(aero.drag).add(aero.side).add(thrust);
  const groundTraction = command
    .clone()
    .multiplyScalar(targetSpeed)
    .sub(new Vector3(s.velocity.x, 0, s.velocity.z))
    .multiplyScalar(s.mass / 0.65);
  const availableNormal = Math.max(
    0,
    normal - Math.max(0, thrust.y) - Math.max(0, aero.lift.y),
  );
  groundTraction.clampLength(0, PHYSICS.friction * availableNormal * deployed);
  force.add(groundTraction);
  const skid = new Vector3(-s.velocity.x, 0, -s.velocity.z);
  const skidSpeed = skid.length();
  if (skidSpeed > 1e-6)
    force.add(
      skid.multiplyScalar(
        Math.min(0.45 * availableNormal * flight, (s.mass * skidSpeed) / dt) /
          skidSpeed,
      ),
    );
  s.telemetry.gLoad = force.length() / (s.mass * PHYSICS.gravity);
  force.y -= s.mass * PHYSICS.gravity;
  s.velocity.addScaledVector(force, dt / s.mass);
  s.position.addScaledVector(s.velocity, dt);
  s.distanceTravelled += Math.hypot(s.velocity.x, s.velocity.z) * dt;
  const previouslyGrounded = s.grounded;
  s.grounded = false;
  if (s.position.y < groundHeight) {
    if (!previouslyGrounded)
      s.telemetry.touchdownSpeed = Math.max(0, -s.velocity.y);
    s.telemetry.gLoad =
      Math.hypot(
        force.x,
        force.z,
        Math.max(0, force.y + s.mass * PHYSICS.gravity) + Math.max(0, -force.y),
      ) /
      (s.mass * PHYSICS.gravity);
    s.position.y = groundHeight;
    s.velocity.y = Math.max(0, s.velocity.y);
    s.grounded = s.velocity.y < 0.05;
  }

  // Articulation changes estimated inertia. Conserve body angular momentum first.
  const nextInertia = new Vector3(260000, 300000, 110000).lerp(
    new Vector3(290000, 95000, 280000),
    smooth(s.form, 0.5, 1),
  );
  s.angularVelocity.multiply(s.inertia).divide(nextInertia);
  s.inertia.copy(nextInertia);
  const omega = s.angularVelocity,
    chord = PHYSICS.area / PHYSICS.span,
    v = Math.max(10, aero.speed);
  const lever = new Vector3(
    aero.qS * chord,
    aero.qS * PHYSICS.span,
    aero.qS * PHYSICS.span,
  );
  const passive = new Vector3(
    lever.x * (-0.55 * aero.alpha - (8 * omega.x * chord) / (2 * v)),
    lever.y * (-0.12 * aero.beta - (0.14 * omega.y * PHYSICS.span) / (2 * v)),
    lever.z * ((-0.45 * omega.z * PHYSICS.span) / (2 * v)),
  );
  const gain = lever.clone().multiply(new Vector3(0.3, 0.035, 0.065));
  const trimAlpha = clamp(
    ((s.mass * PHYSICS.gravity) /
      Math.max(1, aero.qS * Math.max(0.35, Math.cos(s.roll))) -
      0.15 -
      aero.controls.camber * 0.35) /
      (4.8 * Math.cos(aero.controls.wingSweep)),
    -0.18,
    0.24,
  );
  const rollTarget = -clamp(input.turn + input.lookX * 0.6, -1, 1) * 1.13;
  const desiredRates = new Vector3(
    clamp(
      input.lift * 0.45 -
        input.lookY * 0.6 +
        (s.flightAssist ? (trimAlpha - aero.alpha) * 1.8 : 0),
      -0.7,
      0.7,
    ),
    -input.strafe * 0.22 +
      (s.flightAssist
        ? (PHYSICS.gravity * Math.tan(clamp(s.roll, -1.1, 1.1))) / v
        : 0),
    s.flightAssist
      ? clamp((rollTarget - s.roll) * 2, -1.4, 1.4)
      : -clamp(input.turn + input.lookX * 0.6, -1, 1) * 1.4,
  );
  // Commands above are Euler rates; the inertia equations require BODY rates.
  const thetaDot = desiredRates.x,
    psiDot = desiredRates.y,
    phiDot = desiredRates.z;
  desiredRates.set(
    Math.cos(s.roll) * thetaDot + Math.sin(s.roll) * Math.cos(s.pitch) * psiDot,
    -Math.sin(s.roll) * thetaDot +
      Math.cos(s.roll) * Math.cos(s.pitch) * psiDot,
    phiDot - Math.sin(s.pitch) * psiDot,
  );
  const gyro = omega.clone().cross(omega.clone().multiply(s.inertia));
  const wanted = desiredRates
    .sub(omega)
    .multiply(s.inertia)
    .divide(new Vector3(0.4, 0.6, 0.3))
    .add(gyro);
  const surfaces = ['elevator', 'rudder', 'aileron'] as const;
  const axes = ['x', 'y', 'z'] as const;
  const torque = passive.clone();
  axes.forEach((axis, i) => {
    const deflection =
      clamp((wanted[axis] - passive[axis]) / Math.max(1, gain[axis]), -1, 1) *
      flight;
    s.surfaces[surfaces[i]] = slew(
      s.surfaces[surfaces[i]],
      deflection,
      2.2,
      dt,
    );
  });
  const actualControls = resolveFlightControls(s.surfaces, s.form);
  torque.x += gain.x * actualControls.elevator;
  torque.y += gain.y * actualControls.yaw;
  torque.z += gain.z * actualControls.aileron;
  // Deployed attitude controller: bounded vector-thrust couples in air; feet on ground.
  const uprightRates = new Vector3(
    -s.pitch * 2,
    -input.turn * 0.85 - input.lookX * 0.6,
    -s.roll * 2,
  );
  const upPitch = uprightRates.x,
    upYaw = uprightRates.y,
    upRoll = uprightRates.z;
  uprightRates.set(
    Math.cos(s.roll) * upPitch + Math.sin(s.roll) * Math.cos(s.pitch) * upYaw,
    -Math.sin(s.roll) * upPitch + Math.cos(s.roll) * Math.cos(s.pitch) * upYaw,
    upRoll - Math.sin(s.pitch) * upYaw,
  );
  const controlTorque = uprightRates
    .sub(omega)
    .multiply(s.inertia)
    .multiplyScalar(2);
  const authority = contact ? 360000 : thrust.length() * 1.4;
  controlTorque.clampLength(0, authority);
  torque.addScaledVector(controlTorque, deployed);
  omega.addScaledVector(torque.sub(gyro).divide(s.inertia), dt);
  const rate = omega.length();
  if (rate > 1e-8)
    s.attitude
      .multiply(
        new Quaternion().setFromAxisAngle(
          omega.clone().divideScalar(rate),
          rate * dt,
        ),
      )
      .normalize();
  const angles = new Euler().setFromQuaternion(s.attitude, 'YXZ');
  s.pitch = angles.x;
  s.yaw = angles.y;
  s.roll = angles.z;
  s.aimPitch = clamp(s.aimPitch - input.lookY * deployed * dt, -0.65, 0.65);
  Object.assign(s.telemetry, {
    alpha: aero.alpha,
    beta: aero.beta,
    density: aero.density,
    lift: aero.lift.length(),
    drag: aero.drag.length(),
    thrust: thrust.length(),
    stalled: aero.stalled && flight > 0.5,
    verticalSpeed: s.velocity.y,
    mach: aero.speed / aero.soundSpeed,
  });
}
