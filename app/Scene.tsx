import { useEffect, useMemo, useRef } from 'react';
import {
  Canvas,
  useFrame,
  useThree,
  type ThreeEvent,
} from '@react-three/fiber';
import { OrbitControls, GizmoHelper, GizmoViewport } from '@react-three/drei';
import { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import type { MechaRig, SystemId } from './mecha';

export interface ViewCommand {
  id: number;
  type: 'reset' | 'top' | 'front' | 'focus';
  part?: string;
}
interface Props {
  rig: MechaRig;
  progress: number;
  anatomy: boolean;
  systems: Set<SystemId>;
  selected: string | null;
  opacity: number;
  command: ViewCommand;
  onSelect: (id: string) => void;
  onProgress: (p: number) => void;
}

function World({
  rig,
  progress,
  anatomy,
  systems,
  selected,
  opacity,
  command,
  onSelect,
  onProgress,
}: Props) {
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera, size } = useThree();
  const current = useRef(0),
    lastReported = useRef(-1);
  const flight = useRef<{
    position: THREE.Vector3;
    target: THREE.Vector3;
  } | null>(null);
  const box = useMemo(() => new THREE.Box3(), []);
  const target = useMemo(() => new THREE.Vector3(), []);
  const selection = useMemo(
    () => new THREE.Box3Helper(new THREE.Box3(), new THREE.Color('#d64b39')),
    [],
  );
  const reducedMotion = useMemo(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );
  useEffect(() => {
    rig.style(anatomy, systems, selected, opacity);
  }, [rig, anatomy, systems, selected, opacity]);
  useEffect(
    () => () => {
      selection.geometry.dispose();
      (selection.material as THREE.Material).dispose();
    },
    [selection],
  );
  useEffect(() => {
    if (!controls.current) return;
    let center = new THREE.Vector3(0, 0.2, 0);
    const aspect = size.width / size.height;
    const distance = Math.max(16.7, 14 / Math.max(0.55, aspect));
    let direction = new THREE.Vector3(1, 0.72, -1.25).normalize();
    let viewDistance = distance;
    if (command.type === 'top') direction.set(0.001, 1, 0.001).normalize();
    if (command.type === 'front') direction.set(0.001, 0.12, -1).normalize();
    if (command.type === 'focus' && command.part) {
      const obj = rig.objects.get(command.part);
      if (obj) {
        box.setFromObject(obj);
        box.getCenter(center);
        const extent = box.getSize(new THREE.Vector3()).length();
        viewDistance = Math.max(3.8, extent * 2);
        direction
          .copy(camera.position)
          .sub(controls.current.target)
          .normalize();
      }
    }
    flight.current = {
      position: center.clone().addScaledVector(direction, viewDistance),
      target: center,
    };
  }, [command, size.width, size.height, camera, rig, box]);
  useFrame((_, delta) => {
    const d = Math.min(delta, 0.05);
    const difference = progress - current.current;
    current.current =
      Math.abs(difference) < 0.0006
        ? progress
        : current.current +
          Math.sign(difference) *
            Math.min(Math.abs(difference), d * (reducedMotion ? 2.5 : 0.28));
    rig.pose(current.current);
    const rounded = Math.round(current.current * 100);
    if (rounded !== lastReported.current) {
      lastReported.current = rounded;
      onProgress(rounded);
    }
    selection.visible = Boolean(selected);
    if (selected) {
      const obj = rig.objects.get(selected);
      if (obj) {
        selection.box.setFromObject(obj);
        selection.box.expandByScalar(0.08);
        selection.updateMatrixWorld(true);
      }
    }
    if (flight.current && controls.current) {
      const factor = reducedMotion ? 1 : 1 - Math.exp(-7 * d);
      camera.position.lerp(flight.current.position, factor);
      controls.current.target.lerp(flight.current.target, factor);
      controls.current.update();
      if (camera.position.distanceTo(flight.current.position) < 0.015)
        flight.current = null;
    }
    if (
      selected &&
      command.type === 'focus' &&
      Math.abs(difference) > 0.001 &&
      controls.current &&
      !flight.current
    ) {
      const obj = rig.objects.get(selected);
      if (obj) {
        box.setFromObject(obj);
        box.getCenter(target);
        const offset = target.clone().sub(controls.current.target);
        camera.position.add(offset);
        controls.current.target.copy(target);
      }
    }
  });
  function pick(event: ThreeEvent<MouseEvent>) {
    if (event.delta > 6) return;
    const candidates = event.intersections.filter((hit) => {
      let obj: THREE.Object3D | null = hit.object;
      if (!obj.userData.partId) return false;
      while (obj) {
        if (!obj.visible) return false;
        obj = obj.parent;
      }
      return true;
    });
    const hit = anatomy
      ? (candidates.find((h) => h.object.userData.system !== 'armor') ??
        candidates[0])
      : candidates[0];
    if (hit) {
      event.stopPropagation();
      onSelect(hit.object.userData.partId);
    }
  }
  return (
    <>
      <color attach="background" args={['#edf0ef']} />
      <fog attach="fog" args={['#edf0ef', 26, 55]} />
      <ambientLight intensity={1.1} />
      <hemisphereLight args={['#ffffff', '#8d9ba4', 2.1]} />
      <directionalLight
        position={[5, 10, -6]}
        intensity={3.2}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
        shadow-normalBias={0.04}
      />
      <directionalLight position={[-6, 3, 5]} intensity={1.6} color="#d9e5f3" />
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
        <planeGeometry args={[200, 200]} />
        <shadowMaterial transparent opacity={0.14} />
      </mesh>
      <gridHelper
        args={[40, 40, '#bac6c7', '#d6dedd']}
        position={[0, -3.36, 0]}
      />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -3.35, 0]}>
        <ringGeometry args={[5.9, 5.915, 96]} />
        <meshBasicMaterial color="#aebebe" transparent opacity={0.5} />
      </mesh>
      <OrbitControls
        ref={controls}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        minDistance={2.2}
        maxDistance={37}
        maxPolarAngle={Math.PI * 0.92}
        target={[0, 0.2, 0]}
        onStart={() => {
          flight.current = null;
        }}
      />
      <GizmoHelper alignment="bottom-right" margin={[42, 48]}>
        <GizmoViewport
          axisColors={['#b84c43', '#698777', '#68849e']}
          labelColor="#fff"
          hideNegativeAxes
          scale={0.72}
        />
      </GizmoHelper>
    </>
  );
}

export default function Scene(props: Props) {
  return (
    <Canvas
      shadows
      dpr={[1, 1.65]}
      camera={{ position: [11, 8, -14], fov: 39, near: 0.1, far: 120 }}
      gl={{
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      }}
      fallback={
        <div className="canvas-fallback">
          This device could not start WebGL. Enable hardware acceleration and
          reload to explore the 3D model.
        </div>
      }
      aria-label="Interactive three-dimensional variable fighter. Drag to orbit, scroll or pinch to zoom, and click a part to inspect it."
    >
      <World {...props} />
    </Canvas>
  );
}
