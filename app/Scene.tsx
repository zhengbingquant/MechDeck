/* oxlint-disable react/react-compiler -- Three.js scene objects are intentionally mutated by the R3F render loop. */
import { useEffect, useMemo, useRef } from 'react';
import {
  Canvas,
  useFrame,
  useThree,
  type ThreeEvent,
} from '@react-three/fiber';
import { OrbitControls, GizmoHelper, GizmoViewcube } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import type { MechaRig, SystemId } from './mecha';
import { advancePlayback } from './playback';
import { frameBounds, orbitStep } from './camera';
export interface ViewCommand {
  id: number;
  type: 'reset' | 'top' | 'front' | 'focus';
  part?: string;
}
interface Props {
  rig: MechaRig;
  progress: number;
  speed: number;
  paused: boolean;
  dark: boolean;
  joints: boolean;
  surfaceTest: number;
  anatomy: boolean;
  systems: Set<SystemId>;
  selected: string | null;
  opacity: number;
  command: ViewCommand;
  onSelect: (id: string) => void;
  onProgress: (p: number) => void;
}
function AxisLabel({
  label,
  color,
  position,
}: {
  label: string;
  color: string;
  position: [number, number, number];
}) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.font = 'bold 40px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(label, 32, 32);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, [label, color]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <sprite position={position} scale={[16, 16, 16]}>
      <spriteMaterial map={texture} transparent depthTest={false} />
    </sprite>
  );
}
function World({
  rig,
  progress,
  speed,
  paused,
  dark,
  joints,
  surfaceTest,
  anatomy,
  systems,
  selected,
  opacity,
  command,
  onSelect,
  onProgress,
}: Props) {
  'use no memo'; // Three.js objects are intentionally mutable in the R3F frame loop.
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera, size } = useThree();
  const current = useRef(0),
    lastReported = useRef(-1),
    lastCommand = useRef(-1);
  const flight = useRef<{
    position: THREE.Vector3;
    target: THREE.Vector3;
    radius?: number;
  } | null>(null);
  const box = useMemo(() => new THREE.Box3(), []);
  const selection = useMemo(
    () => new THREE.Box3Helper(new THREE.Box3(), new THREE.Color('#e87555')),
    [],
  );
  const envelope = useMemo(() => {
    const bounds = new THREE.Box3(),
      partial = new THREE.Box3();
    for (const t of [0, 0.2, 0.35, 0.5, 0.65, 0.8, 1]) {
      rig.pose(t);
      for (const part of rig.parts)
        if (part.system === 'armor')
          bounds.union(partial.setFromObject(rig.objects.get(part.id)!, true));
    }
    rig.pose(0);
    return bounds;
  }, [rig]);
  useEffect(() => {
    rig.style(anatomy, systems, selected, opacity, joints);
  }, [rig, anatomy, systems, selected, opacity, joints]);
  useEffect(
    () => () => {
      selection.geometry.dispose();
      (selection.material as THREE.Material).dispose();
    },
    [selection],
  );
  useEffect(() => {
    if (
      !controls.current ||
      !size.width ||
      !size.height ||
      lastCommand.current === command.id
    )
      return;
    const initial = lastCommand.current < 0;
    lastCommand.current = command.id;
    const direction = new THREE.Vector3(1, 0.63, -1.4);
    let bounds = envelope;
    if (command.type === 'top') direction.set(0.001, 1, 0.001);
    if (command.type === 'front') direction.set(0.001, 0.05, -1);
    if (command.type === 'focus' && command.part) {
      const obj = rig.objects.get(command.part);
      if (obj) {
        bounds = box.setFromObject(obj, true).clone().expandByScalar(0.3);
        direction.copy(camera.position).sub(controls.current.target);
      }
    }
    const framing = frameBounds(
      bounds,
      direction,
      size.width / size.height,
      (camera as THREE.PerspectiveCamera).fov,
    );
    if (initial) {
      camera.position.copy(framing.position);
      controls.current.target.copy(framing.target);
      controls.current.update();
    } else flight.current = framing;
  }, [command, size.width, size.height, camera, rig, box, envelope]);
  useFrame((_, delta) => {
    const next = advancePlayback(
      current.current,
      progress,
      Math.min(delta, 0.08),
      speed,
      paused,
    );
    current.current = next;
    rig.pose(next);
    const deflection = surfaceTest / 100;
    rig.flightControls(
      {
        elevator: deflection,
        aileron: deflection,
        rudder: deflection,
        flap: Math.max(0, deflection),
        slat: Math.max(0, deflection),
        airbrake: Math.max(0, deflection),
      },
      next,
    );
    if (Math.abs(next - lastReported.current) > 0.00001) {
      lastReported.current = next;
      onProgress(next);
    }
    selection.visible = Boolean(selected);
    if (selected) {
      const obj = rig.objects.get(selected);
      if (obj) {
        selection.box.setFromObject(obj, true);
        selection.box.expandByScalar(0.06);
        selection.updateMatrixWorld(true);
      }
    }
    if (flight.current && controls.current) {
      const factor = 1 - Math.exp(-8 * Math.min(delta, 0.08));
      if (flight.current.radius) {
        camera.position.copy(
          orbitStep(
            camera.position,
            flight.current.target,
            flight.current.position,
            flight.current.radius,
            factor,
          ),
        );
      } else camera.position.lerp(flight.current.position, factor);
      controls.current.target.lerp(flight.current.target, factor);
      controls.current.update();
      if (camera.position.distanceTo(flight.current.position) < 0.01)
        flight.current = null;
    }
  });
  function pick(event: ThreeEvent<MouseEvent>) {
    if (event.delta > 6) return;
    const hits = event.intersections.filter((hit) => {
      let o: THREE.Object3D | null = hit.object;
      if (!o.userData.partId) return false;
      while (o) {
        if (!o.visible) return false;
        o = o.parent;
      }
      return true;
    });
    const hit = anatomy
      ? (hits.find((h) => h.object.userData.system !== 'armor') ?? hits[0])
      : hits[0];
    if (hit) {
      event.stopPropagation();
      onSelect(hit.object.userData.partId);
    }
  }
  function orientCube(event: ThreeEvent<MouseEvent>) {
    event.stopPropagation();
    if (!controls.current) return null;
    const direction =
      event.object.position.lengthSq() > 0
        ? event.object.position.clone()
        : event.face?.normal.clone();
    if (!direction) return null;
    if (Math.abs(direction.y) > 0 && direction.x === 0 && direction.z === 0)
      direction.z = 0.0001;
    const target = controls.current.target.clone();
    const radius = camera.position.distanceTo(target);
    flight.current = {
      target,
      radius,
      position: direction.normalize().multiplyScalar(radius).add(target),
    };
    return null;
  }
  const bg = dark ? '#111921' : '#eef1f3';
  return (
    <>
      <color attach="background" args={[bg]} />
      <fog attach="fog" args={[bg, 24, 58]} />
      <ambientLight intensity={dark ? 0.65 : 0.8} />
      <hemisphereLight args={['#e8f4ff', dark ? '#25323e' : '#83949e', 1.9]} />
      <directionalLight
        position={[5, 10, -6]}
        intensity={3.1}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
        shadow-normalBias={0.035}
      />
      <directionalLight
        position={[-5, 4, 6]}
        intensity={dark ? 2.4 : 1.3}
        color="#c5dcf6"
      />
      <primitive
        object={rig.root}
        onClick={pick}
        onPointerOver={(e: ThreeEvent<PointerEvent>) => {
          if (e.object.userData.partId) document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
      />
      <primitive object={selection} />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -3.35, 0]}
        receiveShadow
      >
        <planeGeometry args={[100, 100]} />
        <shadowMaterial transparent opacity={dark ? 0.26 : 0.13} />
      </mesh>
      <gridHelper
        args={[
          30,
          30,
          dark ? '#344957' : '#bac8d0',
          dark ? '#20323e' : '#dce3e7',
        ]}
        position={[0, -3.36, 0]}
      />
      <OrbitControls
        ref={controls}
        makeDefault
        enableDamping
        dampingFactor={0.1}
        minDistance={2}
        maxDistance={45}
        maxPolarAngle={Math.PI}
        onStart={() => {
          flight.current = null;
        }}
      />
      <GizmoHelper
        alignment="bottom-right"
        margin={size.width < 760 ? [62, 69] : [76, 83]}
      >
        <group scale={0.86}>
          <GizmoViewcube
            onClick={orientCube}
            faces={['RIGHT', 'LEFT', 'TOP', 'BOTTOM', 'BACK', 'FRONT']}
            color={dark ? '#334653' : '#f4f6f8'}
            hoverColor={dark ? '#b4745b' : '#e7b6a4'}
            textColor={dark ? '#dce9f2' : '#334450'}
            strokeColor={dark ? '#8b9ca8' : '#73818b'}
            font="600 19px Arial"
          />
          <group>
            <axesHelper args={[54]} />
            <AxisLabel label="X" color="#ee665a" position={[63, 0, 0]} />
            <AxisLabel label="Y" color="#60bc91" position={[0, 63, 0]} />
            <AxisLabel label="Z" color="#6c9cf0" position={[0, 0, 63]} />
          </group>
        </group>
      </GizmoHelper>
    </>
  );
}
export default function Scene(props: Props) {
  return (
    <Canvas
      shadows={{ type: THREE.PCFShadowMap }}
      dpr={[1, 1.65]}
      camera={{ position: [8, 6, -11], fov: 38, near: 0.1, far: 120 }}
      gl={{
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      }}
      fallback={
        <div className="canvas-fallback">
          This device could not start WebGL. Enable hardware acceleration and
          reload.
        </div>
      }
      aria-label="Interactive variable fighter. Drag to orbit, pinch to zoom, and use the view cube to change orientation."
    >
      <World {...props} />
    </Canvas>
  );
}
