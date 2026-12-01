/* oxlint-disable react/react-compiler -- The simulation and Three.js objects are mutable inside the render loop. */
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { createMecha, SYSTEMS } from './mecha';
import { posePlayer } from './gameRig';
import { supportHeight, PHYSICS } from './flightPhysics';
import {
  advanceGame,
  direction,
  aimDirection,
  findLock,
  type GameInput,
  type GameState,
} from './gameSimulation';

export interface GameSnapshot {
  contacts: { id: number; x: number; y: number; ground: boolean }[];
  aimX: number;
  aimY: number;
  phase: GameState['phase'];
  health: number;
  energy: number;
  speed: number;
  throttle: number;
  alpha: number;
  gLoad: number;
  mach: number;
  verticalSpeed: number;
  stalled: boolean;
  assist: boolean;
  altitude: number;
  form: number;
  targetForm: number;
  wave: number;
  score: number;
  kills: number;
  remaining: number;
  missileReady: boolean;
  strikeReady: boolean;
  locked: boolean;
  hit: boolean;
  damaged: boolean;
  boundary: boolean;
  clearing: boolean;
}
export const snapshot = (s: GameState): GameSnapshot => ({
  contacts: s.targets.map((t) => {
    const offset = t.position.clone().sub(s.position);
    const x =
      offset.dot(new THREE.Vector3(Math.cos(s.yaw), 0, -Math.sin(s.yaw))) /
      1200;
    const y = -offset.dot(direction(s.yaw)) / 1200;
    const scale = Math.max(1, Math.hypot(x, y));
    return {
      id: t.id,
      x: 50 + (x / scale) * 42,
      y: 50 + (y / scale) * 42,
      ground: t.ground,
    };
  }),
  aimX: 50,
  aimY: 50,
  phase: s.phase,
  health: s.health,
  energy: s.energy,
  speed: s.velocity.length(),
  throttle: s.engineSpool,
  alpha: s.telemetry.alpha,
  gLoad: s.telemetry.gLoad,
  mach: s.telemetry.mach,
  verticalSpeed: s.velocity.y,
  stalled: s.telemetry.stalled,
  assist: s.flightAssist,
  altitude: Math.max(0, s.position.y - supportHeight(s.form, s.attitude)),
  form: s.form,
  targetForm: s.targetForm,
  wave: s.wave,
  score: s.score,
  kills: s.kills,
  remaining: s.targets.length,
  missileReady: s.missileCooldown === 0,
  strikeReady: s.meleeCooldown === 0 && s.form > 0.9,
  locked: Boolean(findLock(s)),
  hit: s.hitMarker > 0,
  damaged: s.hitFlash > 0,
  boundary:
    s.targets.length > 0 &&
    s.targets.every((t) => t.position.distanceTo(s.position) > 2200),
  clearing: s.waveDelay > 0,
});
interface Props {
  simulation: RefObject<GameState>;
  readInput: (dt: number) => GameInput;
  onSnapshot: (value: GameSnapshot) => void;
  dark: boolean;
}
function World({ simulation, readInput, onSnapshot, dark }: Props) {
  const rig = useMemo(() => createMecha(), []);
  const player = useRef<THREE.Group>(null);
  const drones = useRef<(THREE.Group | null)[]>([]);
  const shotMesh = useRef<THREE.InstancedMesh>(null),
    effects = useRef<THREE.InstancedMesh>(null);
  const lockRing = useRef<THREE.Mesh>(null),
    strike = useRef<THREE.Mesh>(null),
    muzzleLight = useRef<THREE.Mesh>(null);
  const thrusters = useRef<(THREE.Mesh | null)[]>([]);
  const terrain = useRef<THREE.Group>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  const sunTarget = useMemo(() => new THREE.Object3D(), []);
  const { camera, size } = useThree();
  const tools = useMemo(
    () => ({
      dummy: new THREE.Object3D(),
      muzzle: new THREE.Vector3(),
      lastPosition: new THREE.Vector3(),
      look: new THREE.Vector3(),
      cameraPosition: new THREE.Vector3(),
      color: new THREE.Color(),
      up: new THREE.Vector3(0, 1, 0),
      first: true,
      report: 0,
    }),
    [],
  );
  useEffect(() => {
    rig.style(false, new Set(SYSTEMS.map((s) => s.id)), null, 0.2);
    return () => rig.dispose();
  }, [rig]);
  useFrame((_, elapsed) => {
    if (!player.current) return;
    const dt = Math.min(elapsed, 0.1),
      state = simulation.current;
    const input = readInput(dt);
    if (terrain.current)
      terrain.current.position.set(
        Math.floor(state.position.x / 50) * 50,
        0,
        Math.floor(state.position.z / 50) * 50,
      );
    if (sun.current) {
      sun.current.position
        .copy(state.position)
        .add(new THREE.Vector3(80, 180, -100));
      sunTarget.position.copy(state.position);
      sunTarget.updateMatrixWorld();
    }

    const wasRunning = state.phase === 'running';
    advanceGame(state, input, dt, tools.first ? undefined : tools.muzzle);
    const wrapper = player.current;
    posePlayer(rig, wrapper, state);
    tools.muzzle
      .set(0, -1.477, 0)
      .applyMatrix4(rig.objects.get('gun-pod')!.matrixWorld);
    if (muzzleLight.current) {
      muzzleLight.current.position.copy(tools.muzzle);
      muzzleLight.current.visible = state.muzzleFlash > 0;
    }
    thrusters.current.forEach((exhaust, index) => {
      if (!exhaust) return;
      const side = index === 0 ? 'port' : 'starboard';
      const length = (1 + state.engineSpool * 3) * PHYSICS.modelScale;
      exhaust.position
        .set(0, -0.27, 0)
        .applyMatrix4(rig.bones[`${side}-nozzle`].matrixWorld)
        .addScaledVector(state.thrustDirection, -length / 2);
      exhaust.quaternion.setFromUnitVectors(
        tools.up,
        state.thrustDirection.clone().negate(),
      );
      exhaust.visible = state.telemetry.thrust > 5000 && !state.grounded;
      exhaust.scale.set(
        0.35 * PHYSICS.modelScale,
        length,
        0.35 * PHYSICS.modelScale,
      );
    });
    const cameraDistance = size.width < size.height ? 60 : 44;
    tools.cameraPosition
      .copy(state.position)
      .addScaledVector(
        direction(state.yaw, state.pitch * 0.4),
        -cameraDistance,
      );
    tools.cameraPosition.y += state.form > 0.6 ? 15 : 12;
    tools.cameraPosition.y = Math.max(9, tools.cameraPosition.y);
    tools.look.copy(state.position).addScaledVector(aimDirection(state), 80);
    if (tools.first || tools.lastPosition.distanceTo(state.position) > 300)
      camera.position.copy(tools.cameraPosition);
    else if (wasRunning)
      camera.position.lerp(tools.cameraPosition, 1 - Math.exp(-dt * 5));
    camera.lookAt(tools.look);
    tools.lastPosition.copy(state.position);
    tools.first = false;
    drones.current.forEach((group, i) => {
      if (!group) return;
      const target = state.targets[i];
      group.visible = Boolean(target);
      if (!target) return;
      group.position.copy(target.position);
      group.scale.setScalar(2);
      group.rotation.y = target.ground
        ? -Math.atan2(
            state.position.x - target.position.x,
            -(state.position.z - target.position.z),
          )
        : state.time * 0.6;
      group.getObjectByName('wings')!.visible = !target.ground;
      group.getObjectByName('legs')!.visible = target.ground;
    });
    if (shotMesh.current) {
      shotMesh.current.count = state.shots.length;
      state.shots.forEach((shot, i) => {
        tools.dummy.position.copy(shot.position);
        tools.dummy.quaternion.setFromUnitVectors(
          tools.up,
          shot.velocity.clone().normalize(),
        );
        tools.dummy.scale.set(
          shot.missile ? 0.2 : 0.065,
          shot.missile ? 2.5 : 5,
          shot.missile ? 0.2 : 0.065,
        );
        tools.dummy.updateMatrix();
        shotMesh.current!.setMatrixAt(i, tools.dummy.matrix);
        shotMesh.current!.setColorAt(
          i,
          tools.color.set(
            shot.enemy ? '#ff624c' : shot.missile ? '#ffd17b' : '#78f6ff',
          ),
        );
      });
      shotMesh.current.instanceMatrix.needsUpdate = true;
      if (shotMesh.current.instanceColor)
        shotMesh.current.instanceColor.needsUpdate = true;
    }
    if (effects.current) {
      effects.current.count = state.bursts.length;
      state.bursts.forEach((fx, i) => {
        tools.dummy.position.copy(fx.position);
        tools.dummy.quaternion.identity();
        tools.dummy.scale.setScalar(
          fx.hit
            ? (1 - fx.life / 0.22) * 0.7 + 0.1
            : (1 - fx.life / 0.65) * 4 + 0.3,
        );
        tools.dummy.updateMatrix();
        effects.current!.setMatrixAt(i, tools.dummy.matrix);
        effects.current!.setColorAt(
          i,
          tools.color.set(fx.hit ? '#c6ffff' : '#ff9855'),
        );
      });
      effects.current.instanceMatrix.needsUpdate = true;
      if (effects.current.instanceColor)
        effects.current.instanceColor.needsUpdate = true;
    }
    const target = findLock(state);
    if (lockRing.current) {
      lockRing.current.visible = Boolean(target);
      if (target) {
        lockRing.current.position.copy(target.position);
        lockRing.current.quaternion.copy(camera.quaternion);
      }
    }
    if (strike.current) {
      strike.current.visible = state.attackPulse > 0;
      strike.current.position
        .copy(state.position)
        .addScaledVector(direction(state.yaw), 4);
      strike.current.position.y = Math.max(0.3, state.position.y - 1.8);
      strike.current.scale.setScalar((1 - state.attackPulse / 0.4) * 8 + 0.1);
    }
    tools.report += dt;
    if (tools.report > 0.08) {
      const barrelDirection = new THREE.Vector3(0, -1, 0).transformDirection(
        rig.objects.get('gun-pod')!.matrixWorld,
      );
      const aimPoint = tools.muzzle
        .clone()
        .addScaledVector(barrelDirection, 800)
        .project(camera);
      onSnapshot({
        ...snapshot(state),
        aimX: THREE.MathUtils.clamp((aimPoint.x + 1) * 50, 8, 92),
        aimY: THREE.MathUtils.clamp((1 - aimPoint.y) * 50, 10, 85),
      });
      tools.report = 0;
    }
  });
  return (
    <>
      <color attach="background" args={[dark ? '#102239' : '#a4c9df']} />
      <fog attach="fog" args={[dark ? '#102239' : '#a4c9df', 1800, 6500]} />
      <hemisphereLight args={['#e8f5ff', '#567383', dark ? 1.7 : 2.3]} />
      <primitive object={sunTarget} />
      <directionalLight
        ref={sun}
        target={sunTarget}
        position={[40, 75, -45]}
        intensity={dark ? 1.7 : 3}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-65}
        shadow-camera-right={65}
        shadow-camera-top={65}
        shadow-camera-bottom={-65}
        shadow-normalBias={0.05}
      />
      <group ref={terrain}>
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, -0.01, 0]}
          receiveShadow
        >
          <planeGeometry args={[30000, 30000]} />
          <meshStandardMaterial
            color={dark ? '#243742' : '#778e97'}
            roughness={0.94}
          />
        </mesh>
        <gridHelper
          args={[
            12000,
            240,
            dark ? '#52707c' : '#aec5ca',
            dark ? '#314e5c' : '#8fa8b0',
          ]}
          position={[0, 0.006, 0]}
        />
      </group>
      {Array.from({ length: 17 }, (_, i) => (
        <mesh key={i} position={[0, 0.01, i * 100 - 800]}>
          <boxGeometry args={[2, 0.025, 40]} />
          <meshBasicMaterial color="#dce9d8" />
        </mesh>
      ))}
      {Array.from({ length: 12 }, (_, i) => {
        const angle = (i / 12) * Math.PI * 2;
        return (
          <group
            key={i}
            position={[Math.sin(angle) * 1800, 0, Math.cos(angle) * 1800]}
          >
            <mesh position={[0, 3, 0]}>
              <boxGeometry args={[2, 6, 2]} />
              <meshStandardMaterial color="#273d4d" />
            </mesh>
            <mesh position={[0, 6.3, 0]}>
              <boxGeometry args={[2.3, 0.4, 2.3]} />
              <meshBasicMaterial color="#efbd65" />
            </mesh>
          </group>
        );
      })}
      <group ref={player}>
        <primitive object={rig.root} />
      </group>
      {[0, 1].map((index) => (
        <mesh
          key={index}
          ref={(m) => {
            thrusters.current[index] = m;
          }}
        >
          <coneGeometry args={[1, 1, 8]} />
          <meshBasicMaterial color="#70dbff" transparent opacity={0.55} />
        </mesh>
      ))}
      <mesh ref={muzzleLight}>
        <sphereGeometry args={[0.24, 8, 6]} />
        <meshBasicMaterial color="#dcffff" />
      </mesh>
      {Array.from({ length: 6 }, (_, i) => (
        <group
          key={i}
          ref={(g) => {
            drones.current[i] = g;
          }}
        >
          <mesh castShadow>
            <icosahedronGeometry args={[1.65, 0]} />
            <meshStandardMaterial
              color="#293d4a"
              metalness={0.55}
              roughness={0.4}
            />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[1.65, 0.13, 6, 16]} />
            <meshBasicMaterial color="#ff8f63" />
          </mesh>
          <mesh position={[0, 0.2, -1.42]}>
            <boxGeometry args={[1.25, 0.24, 0.2]} />
            <meshBasicMaterial color="#ff624c" />
          </mesh>
          <group name="wings">
            {[-1, 1].map((s) => (
              <mesh
                key={s}
                position={[s * 2, 0, 0.4]}
                rotation={[0, 0, s * -0.15]}
              >
                <boxGeometry args={[2, 0.2, 1.2]} />
                <meshStandardMaterial color="#435e70" />
              </mesh>
            ))}
          </group>
          <group name="legs">
            {[-1, 1].map((s) => (
              <mesh key={s} position={[s * 1.15, -1.2, 0]}>
                <boxGeometry args={[0.6, 1.8, 2.8]} />
                <meshStandardMaterial color="#354c5c" />
              </mesh>
            ))}
          </group>
        </group>
      ))}
      <instancedMesh
        ref={shotMesh}
        args={[undefined, undefined, 180]}
        frustumCulled={false}
      >
        <cylinderGeometry args={[1, 1, 1, 6]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh
        ref={effects}
        args={[undefined, undefined, 32]}
        frustumCulled={false}
      >
        <icosahedronGeometry args={[1, 1]} />
        <meshBasicMaterial
          transparent
          opacity={0.55}
          wireframe
          toneMapped={false}
        />
      </instancedMesh>
      <mesh ref={lockRing}>
        <ringGeometry args={[5.4, 5.56, 4]} />
        <meshBasicMaterial color="#a5ffe4" side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={strike} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.92, 1, 40]} />
        <meshBasicMaterial
          color="#b7f8ff"
          side={THREE.DoubleSide}
          transparent
          opacity={0.7}
        />
      </mesh>
    </>
  );
}
export default function GameScene(props: Props) {
  return (
    <Canvas
      shadows={{ type: THREE.PCFShadowMap }}
      dpr={[1, 1.5]}
      camera={{ fov: 58, near: 0.1, far: 15000 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      fallback={
        <div className="canvas-fallback">
          This game needs WebGL. Enable hardware acceleration and reload.
        </div>
      }
      aria-label="Playable VF-1J training arena"
    >
      <World {...props} />
    </Canvas>
  );
}
