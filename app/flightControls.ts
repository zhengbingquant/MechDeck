import { MathUtils } from 'three';

/** Normalized actuator requests. Positive elevator/aileron/rudder command
 * positive body-axis pitch/roll/yaw torque, not a particular hinge sign. */
export interface FlightSurfaces {
  elevator: number;
  aileron: number;
  rudder: number;
  flap: number;
  slat: number;
  sweep: number;
  airbrake: number;
}
const clamp = MathUtils.clamp;

/** The single mechanical control mixer shared by geometry and force calculations.
 * Angles are radians. Positive flap/aileron angle means trailing edge down.
 * Hinge stops and transformation interlocks apply before forces are calculated. */
export function resolveFlightControls(
  request: Partial<FlightSurfaces>,
  form = 0,
) {
  const available = 1 - MathUtils.smoothstep(form, 0.48, 0.52);
  const flap = clamp(request.flap ?? 0, 0, 1);
  const elevator = clamp(request.elevator ?? 0, -1, 1);
  const aileron = clamp(request.aileron ?? 0, -1, 1);
  const inboard = clamp(flap * 0.48 - elevator * 0.24, -0.42, 0.55) * available;
  const portAileron =
    clamp(flap * 0.28 - elevator * 0.3 - aileron * 0.35, -0.48, 0.48) *
    available;
  const starboardAileron =
    clamp(flap * 0.28 - elevator * 0.3 + aileron * 0.35, -0.48, 0.48) *
    available;
  const meanAileron = (portAileron + starboardAileron) / 2;
  // Positive body yaw is nose-left; its rudder trailing edge must move left.
  const rudder = -clamp(request.rudder ?? 0, -1, 1) * 0.4 * available;
  const slat = clamp(request.slat ?? 0, 0, 1) * available;
  const sweep =
    clamp(request.sweep ?? 0, 0, 1) *
    (1 - MathUtils.smoothstep(form, 0.5, 0.63));
  const airbrake =
    clamp(request.airbrake ?? 0, 0, 1) *
    (1 - MathUtils.smoothstep(form, 0.1, 0.3));
  const wingPitch = 0.55 * MathUtils.smoothstep(form, 0.74, 0.9);
  const wingFold = 0.9 * MathUtils.smoothstep(form, 0.76, 0.92);
  const wingSweep =
    0.6 * MathUtils.smoothstep(form, 0.65, 0.79) + sweep * 0.847;
  // Average of the mirrored wing normals after Rx(pitch) Ry(±sweep) Rz(±fold).
  const normalY =
    Math.cos(wingFold) * Math.cos(wingPitch) -
    Math.sin(wingFold) * Math.sin(wingSweep) * Math.sin(wingPitch);
  const normalZ =
    Math.cos(wingFold) * Math.sin(wingPitch) +
    Math.sin(wingFold) * Math.sin(wingSweep) * Math.cos(wingPitch);
  const normalLength = Math.hypot(normalY, normalZ);
  return {
    port: { flap: inboard, aileron: portAileron },
    starboard: { flap: inboard, aileron: starboardAileron },
    rudder,
    slat,
    sweep,
    airbrake,
    wingPitch,
    wingFold,
    wingSweep,
    wingNormal: [0, normalY / normalLength, normalZ / normalLength] as const,
    // Invert the flap/elevator mixer using actual panel angles only. This
    // preserves the estimated moment balance of pure flap deployment, and
    // identical geometry produces identical moments even after saturation.
    elevator: (0.28 * inboard - 0.48 * meanAileron) / 0.0768,
    aileron: (starboardAileron - portAileron) / 0.7,
    yaw: -rudder / 0.4,
    camber: (0.6 * inboard + 0.4 * meanAileron) / 0.4,
  };
}
