import { Box3, Group, MathUtils, Quaternion, Vector3 } from 'three';
import type { MechaRig } from './mecha';
import { aimDirection, findLock, type GameState } from './gameSimulation.ts';
import { PHYSICS } from './flightPhysics.ts';
const footBounds = new Box3();
/** Articulate in rig space before applying the vehicle's position and heading. */
export function posePlayer(rig: MechaRig, wrapper: Group, state: GameState) {
  wrapper.position.set(0, 0, 0);
  wrapper.quaternion.identity();
  wrapper.scale.setScalar(1);
  wrapper.updateMatrixWorld(true);
  rig.pose(state.form);
  const gait =
    state.form > 0.97 && state.grounded
      ? Math.min(1, Math.hypot(state.velocity.x, state.velocity.z) / 9)
      : 0;
  for (const side of ['port', 'starboard']) {
    const phase =
      state.distanceTravelled * 1.1 + (side === 'port' ? Math.PI : 0);
    rig.bones[`${side}-hip`].rotation.x += Math.sin(phase) * 0.34 * gait;
    rig.bones[`${side}-knee`].rotation.x -=
      Math.max(0, Math.cos(phase)) * 0.38 * gait;
    rig.bones[`${side}-ankle`].rotation.x = -(
      rig.bones[`${side}-hip`].rotation.x + rig.bones[`${side}-knee`].rotation.x
    );
  }
  const deployed = MathUtils.smoothstep(state.form, 0.42, 0.5);
  rig.bones['starboard-elbow'].rotation.x = MathUtils.lerp(
    rig.bones['starboard-elbow'].rotation.x,
    Math.PI / 2 -
      rig.bones['starboard-shoulder'].rotation.x +
      state.aimPitch -
      state.pitch,
    deployed,
  );
  rig.bones['port-shoulder'].rotation.x +=
    state.attackPulse > 0
      ? Math.sin((state.attackPulse / 0.4) * Math.PI) * 1.2 * deployed
      : Math.sin(state.distanceTravelled * 1.1) * 0.25 * gait;
  if (gait > 0) {
    rig.root.updateMatrixWorld(true);
    const lowest = Math.min(
      ...['port-foot', 'starboard-foot'].map(
        (id) => footBounds.setFromObject(rig.objects.get(id)!, true).min.y,
      ),
    );
    rig.root.position.y += -3.34 - lowest;
  }
  rig.flightControls(state.surfaces, state.form);
  rig.syncMechanisms();
  wrapper.position.copy(state.position);
  wrapper.quaternion.copy(state.attitude);
  wrapper.scale.setScalar(PHYSICS.modelScale);
  wrapper.updateMatrixWorld(true);
  // The articulated gun cradle compensates bank and yaw as well as pitch.
  // Point from the barrel pivot: pivot, muzzle and target are then collinear.
  const gun = rig.bones['gun-extension'];
  const locked = findLock(state);
  const worldAim = locked
    ? locked.position
        .clone()
        .sub(gun.getWorldPosition(new Vector3()))
        .normalize()
    : aimDirection(state);
  const localAim = worldAim.applyQuaternion(
    gun.parent!.getWorldQuaternion(new Quaternion()).invert(),
  );
  const gunTarget = new Quaternion().setFromUnitVectors(
    new Vector3(0, -1, 0),
    localAim,
  );
  gun.quaternion.slerp(gunTarget, MathUtils.smoothstep(state.form, 0.42, 0.5));
  wrapper.updateMatrixWorld(true);
  // Exhaust gimbals follow the same force direction used by the simulation.
  for (const side of ['port', 'starboard']) {
    const nozzle = rig.bones[`${side}-nozzle`];
    const inverseParent = nozzle
      .parent!.getWorldQuaternion(new Quaternion())
      .invert();
    const localThrust = state.thrustDirection
      .clone()
      .applyQuaternion(inverseParent);
    nozzle.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), localThrust);
  }
  wrapper.updateMatrixWorld(true);
}
