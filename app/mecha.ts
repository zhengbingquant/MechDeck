import * as THREE from 'three';
import {
  resolveFlightControls,
  type FlightSurfaces,
} from './flightControls.ts';

export const SYSTEMS = [
  {
    id: 'engines',
    name: 'Engines & turbine cores',
    color: '#d89737',
    code: 'PROP',
  },
  {
    id: 'nozzles',
    name: 'Thrust-vectoring nozzles',
    color: '#ca684c',
    code: 'VECT',
  },
  {
    id: 'avionics',
    name: 'Avionics & sensors',
    color: '#47a8ac',
    code: 'AVNX',
  },
  { id: 'cockpit', name: 'Cockpit capsule', color: '#5d9f76', code: 'CREW' },
  {
    id: 'actuators',
    name: 'Hydraulics & actuators',
    color: '#c27d46',
    code: 'HYDR',
  },
  { id: 'power', name: 'Main power core', color: '#ae8ad3', code: 'PWR' },
  {
    id: 'frame',
    name: 'Structural spine & frame',
    color: '#748ca7',
    code: 'STRC',
  },
  {
    id: 'weapons',
    name: 'Weapon bay & ammo feed',
    color: '#bc7687',
    code: 'ARMS',
  },
] as const;
export type SystemId = (typeof SYSTEMS)[number]['id'];
export interface PartInfo {
  id: string;
  name: string;
  description: string;
  system: SystemId | 'armor';
  location: string;
  material: string;
}
export type MechaRig = ReturnType<typeof createMecha>;
const C = {
  white: '#e7e9e5',
  red: '#b92332',
  dark: '#28343e',
  navy: '#192b40',
  green: '#3e9c82',
  silver: '#92a0a6',
  black: '#101c25',
};
const smooth = (x: number) => {
  const v = THREE.MathUtils.clamp(x, 0, 1);
  return v * v * (3 - 2 * v);
};
const xyz = (v: THREE.Vector3 | THREE.Euler, a: number[]) =>
  v.set(a[0], a[1], a[2]);

/** A single persistent rig. All rigid panels and internal systems share Bone parents. */
export function createMecha() {
  const root = new THREE.Group();
  root.name = 'VF-1J';
  const bones: Record<string, THREE.Bone> = {};
  const parts: PartInfo[] = [],
    objects = new Map<string, THREE.Group>(),
    meshes: THREE.Mesh[] = [];
  const geometries = new Set<THREE.BufferGeometry>(),
    materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const bone = (name: string, parent: THREE.Object3D, pos = [0, 0, 0]) => {
    const b = new THREE.Bone();
    b.name = name;
    xyz(b.position, pos);
    parent.add(b);
    bones[name] = b;
    return b;
  };
  const part = (
    id: string,
    name: string,
    description: string,
    parent: THREE.Object3D,
    system: SystemId | 'armor' = 'armor',
    location = 'Central fuselage',
  ) => {
    const g = new THREE.Group();
    g.name = name;
    g.userData = { partId: id, system };
    parent.add(g);
    objects.set(id, g);
    parts.push({
      id,
      name,
      description,
      system,
      location,
      material:
        system === 'armor'
          ? 'Ceramic composite / titanium'
          : 'Titanium alloy / composite',
    });
    return g;
  };
  function mesh(
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    color: string,
    pos = [0, 0, 0],
    rot = [0, 0, 0],
    outline = true,
  ) {
    geometries.add(geometry);
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.64,
      metalness: 0.25,
    });
    materials.add(m);
    const o = new THREE.Mesh(geometry, m);
    xyz(o.position, pos);
    xyz(o.rotation, rot);
    o.castShadow = true;
    o.receiveShadow = true;
    let p: THREE.Object3D | null = parent;
    while (p && !p.userData.partId) p = p.parent;
    o.userData = {
      partId: p?.userData.partId,
      system: p?.userData.system,
      baseColor: color,
    };
    parent.add(o);
    meshes.push(o);
    if (outline) {
      const geo = new THREE.EdgesGeometry(geometry, 28);
      geometries.add(geo);
      const mat = new THREE.LineBasicMaterial({
        color: '#25333e',
        transparent: true,
        opacity: 0.34,
      });
      materials.add(mat);
      const edges = new THREE.LineSegments(geo, mat);
      edges.userData.outline = true;
      edges.raycast = () => {};
      o.add(edges);
    }
    return o;
  }
  const box = (
    p: THREE.Object3D,
    size: number[],
    pos = [0, 0, 0],
    color: string = C.white,
    rot = [0, 0, 0],
  ) =>
    mesh(
      p,
      new THREE.BoxGeometry(...(size as [number, number, number])),
      color,
      pos,
      rot,
    );
  const cyl = (
    p: THREE.Object3D,
    r: number,
    length: number,
    pos = [0, 0, 0],
    color: string = C.dark,
    rot = [0, 0, 0],
    r2 = r,
  ) => mesh(p, new THREE.CylinderGeometry(r, r2, length, 12), color, pos, rot);
  const torus = (
    p: THREE.Object3D,
    r: number,
    tube: number,
    pos: number[],
    color: string,
    rot = [0, 0, 0],
  ) => mesh(p, new THREE.TorusGeometry(r, tube, 6, 20), color, pos, rot, false);
  function panel(
    p: THREE.Object3D,
    points: number[][],
    thickness: number,
    color: string,
    pos = [0, 0, 0],
    bevel = 0.025,
  ) {
    const shape = new THREE.Shape();
    shape.moveTo(points[0][0], points[0][1]);
    points.slice(1).forEach((q) => shape.lineTo(q[0], q[1]));
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 1,
      steps: 1,
    });
    geo.rotateX(Math.PI / 2);
    geo.translate(0, thickness / 2, 0);
    return mesh(p, geo, color, pos);
  }
  const phase = (t: number, start: number, end: number) =>
    smooth((t - start) / (end - start));
  const mix = THREE.MathUtils.lerp;
  // Chamfered cross sections give hard-surface armor a shaped silhouette.
  function loft(
    p: THREE.Object3D,
    sections: number[][],
    color: string,
    axis: 'y' | 'z' = 'z',
    pos = [0, 0, 0],
  ) {
    const vertices: number[] = [],
      indices: number[] = [];
    const ring = [
      [-0.72, -1],
      [0.72, -1],
      [1, -0.65],
      [1, 0.65],
      [0.72, 1],
      [-0.72, 1],
      [-1, 0.65],
      [-1, -0.65],
    ];
    for (const [distance, width, height, offset = 0] of sections)
      for (const [a, b] of ring) {
        if (axis === 'z')
          vertices.push(a * width, b * height + offset, distance);
        else vertices.push(a * width, distance, b * height + offset);
      }
    for (let j = 0; j < sections.length - 1; j++)
      for (let i = 0; i < 8; i++) {
        const a = j * 8 + i,
          b = j * 8 + ((i + 1) % 8),
          c = (j + 1) * 8 + i,
          d = (j + 1) * 8 + ((i + 1) % 8);
        indices.push(a, c, b, b, c, d);
      }
    for (let i = 1; i < 7; i++) {
      indices.push(0, i, i + 1);
      const end = (sections.length - 1) * 8;
      indices.push(end, end + i + 1, end + i);
    }
    let geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geo.setIndex(indices);
    geo = geo.toNonIndexed();
    geo.computeVertexNormals();
    // Normalize winding for either axis and either direction of section order.
    const attr = geo.getAttribute('position');
    let volume = 0;
    const va = new THREE.Vector3(),
      vb = new THREE.Vector3(),
      vc = new THREE.Vector3();
    for (let i = 0; i < attr.count; i += 3) {
      va.fromBufferAttribute(attr, i);
      vb.fromBufferAttribute(attr, i + 1);
      vc.fromBufferAttribute(attr, i + 2);
      volume += va.dot(vb.cross(vc));
    }
    if (volume < 0) {
      for (let i = 0; i < attr.count; i += 3) {
        vb.fromBufferAttribute(attr, i + 1);
        vc.fromBufferAttribute(attr, i + 2);
        attr.setXYZ(i + 1, vc.x, vc.y, vc.z);
        attr.setXYZ(i + 2, vb.x, vb.y, vb.z);
      }
      geo.computeVertexNormals();
    }
    return mesh(p, geo, color, pos);
  }
  const guideRoot = new THREE.Group();
  guideRoot.name = 'Joint guides';
  root.add(guideRoot);
  const guides: { bone: THREE.Bone; ring: THREE.Group }[] = [];
  function bearing(
    id: string,
    parent: THREE.Bone,
    radius = 0.2,
    length = 0.75,
  ) {
    const p = part(
      id,
      id.replaceAll('-', ' ') + ' bearing',
      'An exposed rotary trunnion connects the adjoining links. The concentric sleeve carries load while the inner axle rotates.',
      parent,
      'armor',
      'Articulated joint',
    );
    cyl(p, radius, length, [0, 0, 0], C.dark, [0, 0, Math.PI / 2]);
    for (const s of [-1, 1]) {
      cyl(p, radius * 0.73, 0.05, [s * (length / 2 + 0.02), 0, 0], C.silver, [
        0,
        0,
        Math.PI / 2,
      ]);
      cyl(p, radius * 0.28, 0.065, [s * (length / 2 + 0.06), 0, 0], C.dark, [
        0,
        0,
        Math.PI / 2,
      ]);
    }
    const g = new THREE.Group();
    guideRoot.add(g);
    const material = new THREE.MeshBasicMaterial({
      color: '#f2ad57',
      transparent: true,
      opacity: 0.8,
      depthTest: false,
    });
    materials.add(material);
    const geometry = new THREE.TorusGeometry(radius + 0.15, 0.015, 5, 36);
    geometries.add(geometry);
    const ring = new THREE.Mesh(geometry, material);
    ring.rotation.y = Math.PI / 2;
    g.add(ring);
    guides.push({ bone: parent, ring: g });
    return p;
  }
  const hip = bone('hip', root);
  const pelvis = part(
    'hip-cradle',
    'Hip transformation cradle',
    'A transverse bridge carries two engine-leg trunnions. The intake assemblies lower and separate before either leg rotates.',
    hip,
    'armor',
    'Central hip bridge',
  );
  loft(
    pelvis,
    [
      [-0.28, 0.76, 0.27],
      [0.28, 0.8, 0.29],
    ],
    C.navy,
    'z',
    [0, -0.12, 0.1],
  );
  cyl(pelvis, 0.16, 1.9, [0, -0.08, 0.15], C.silver, [0, 0, Math.PI / 2]);
  const torso = bone('torso', hip, [0, 0.22, -0.15]);
  const hull = part(
    'fuselage',
    'Central fuselage / chest frame',
    'The short, broad center body rotates on a separate chest trunnion. Its side fairings close in front of the cockpit after the nose has cleared the intakes.',
    torso,
  );
  loft(
    hull,
    [
      [-0.7, 0.63, 0.26],
      [-0.4, 1.09, 0.35],
      [0.65, 1.08, 0.32],
      [0.86, 0.74, 0.22],
    ],
    C.white,
  );
  box(hull, [1.65, 0.12, 1.22], [0, -0.35, 0.05], C.navy);
  const spine = part(
    'spine',
    'Internal structural spine',
    'A titanium keel ties the cockpit rails, chest hinge, wing mounts, and rear deck together.',
    torso,
    'frame',
  );
  box(spine, [0.19, 0.24, 1.75], [0, 0, 0.05], '#7896ad');
  for (const z of [-0.55, 0, 0.55])
    box(spine, [1.8, 0.12, 0.11], [0, 0, z], '#7896ad');
  const chestPivot = bone('chest-trunnion', hip, [0, 0.2, 0.1]);
  bearing('chest-pivot', chestPivot, 0.24, 1.3);
  const power = part(
    'power-core',
    'Main power core',
    'An insulated energy core sits between the chest spars. Flexible service loops supply the transforming extremities.',
    torso,
    'power',
  );
  cyl(power, 0.28, 0.56, [0, 0, 0.26], '#8967a3', [Math.PI / 2, 0, 0]);
  for (const z of [0, 0.18, 0.36, 0.54])
    torus(power, 0.28, 0.035, [0, 0, z], '#d5a8f0');
  const nose = bone('nose-slide', torso, [0, 0, -0.65]);
  const noseArmor = part(
    'nose',
    'Tapered nose / abdominal fairing',
    'An oval-section nose retracts along a visible carriage before pitching down through the center channel. It becomes the pointed abdominal fairing in Battroid.',
    nose,
  );
  loft(
    noseArmor,
    [
      [0.12, 0.46, 0.26],
      [-0.5, 0.46, 0.29],
      [-1.1, 0.35, 0.24],
      [-1.6, 0.3, 0.19],
      [-2.13, 0.17, 0.13],
      [-2.52, 0.025, 0.04],
    ],
    C.white,
  );
  for (const s of [-1, 1])
    box(noseArmor, [0.028, 0.065, 1.15], [s * 0.425, 0.08, -0.38], C.red);
  const rail = part(
    'cockpit-rails',
    'Cockpit sliding rails',
    'Parallel guide rails hold the nose carriage away from the intake armor as the fuselage pivots upright.',
    torso,
    'actuators',
  );
  for (const s of [-1, 1])
    cyl(rail, 0.047, 1.8, [s * 0.38, -0.09, -0.2], '#c19a60', [
      Math.PI / 2,
      0,
      0,
    ]);
  const canopy = part(
    'canopy',
    'Smoked green cockpit canopy',
    'A low, framed canopy follows the oval cockpit capsule. The broad chest fairings slide over it in Battroid, leaving the nose below.',
    nose,
  );
  const glass = mesh(
    canopy,
    new THREE.SphereGeometry(1, 16, 10),
    '#326d6b',
    [0, 0.29, -0.5],
    [0, 0, 0],
    false,
  );
  glass.scale.set(0.315, 0.19, 0.61);
  (glass.material as THREE.MeshStandardMaterial).roughness = 0.19;
  (glass.material as THREE.MeshStandardMaterial).metalness = 0.45;
  for (const z of [-0.03, -0.97]) {
    const arch = torus(canopy, 0.3, 0.018, [0, 0.28, z], C.navy);
    arch.scale.y = 0.58;
  }
  const cockpit = part(
    'cockpit-capsule',
    'Single-seat cockpit capsule',
    'A single-seat pressure capsule sits inside the nose carriage, with a reclined ejection seat, instrument panel, and life-support reserve.',
    nose,
    'cockpit',
    'Cockpit carriage',
  );
  box(cockpit, [0.37, 0.21, 0.76], [0, 0.01, -0.42], '#68a383');
  box(cockpit, [0.29, 0.28, 0.12], [0, 0.15, -0.14], C.navy);
  box(cockpit, [0.28, 0.12, 0.2], [0, 0.12, -0.91], '#70bf9c');
  const avionics = part(
    'avionics-bay',
    'Forward avionics bay',
    'Radar processing and inertial navigation boards occupy the slender bay in front of the cockpit.',
    nose,
    'avionics',
    'Nose',
  );
  box(avionics, [0.31, 0.22, 0.5], [0, 0, -1.36], '#48aeb8');
  for (let i = 0; i < 4; i++)
    box(avionics, [0.32, 0.025, 0.04], [0, 0.12, -1.55 + i * 0.13], '#a4dadb');
  for (const s of [-1, 1]) {
    const side = s === 1 ? 'starboard' : 'port';
    const title = s === 1 ? 'Starboard' : 'Port';
    const cover = bone(`${side}-chest-cover`, torso, [s * 0.6, 0.39, -0.02]);
    const armor = part(
      `${side}-chest`,
      `${title} folding chest fairing`,
      'A tapered chest cheek rises off its guide, then slides inward above the canopy. The cover closes only after the cockpit has entered its clearance channel.',
      cover,
    );
    panel(
      armor,
      [
        [-0.48, -0.7],
        [0.38, -0.6],
        [0.6, 0.37],
        [0.28, 0.71],
        [-0.48, 0.69],
      ].map(([x, z]) => [s * x, z]),
      0.16,
      C.white,
    );
    panel(
      armor,
      [
        [0.18, 0.62],
        [0.36, 0.62],
        [0.36, -0.08],
        [-0.39, -0.36],
        [-0.39, -0.19],
        [0.18, 0.03],
      ].map(([x, z]) => [s * x, z]),
      0.02,
      C.red,
      [0, 0.113, 0],
    );
    box(armor, [0.46, 0.025, 0.15], [0, 0.113, -0.47], C.black);
    for (let i = 0; i < 3; i++)
      box(
        armor,
        [0.25, 0.024, 0.045],
        [-s * 0.23, 0.11, 0.26 + i * 0.12],
        C.dark,
      );
  }
  const head = bone('head-lift', hip, [0, -0.35, 0.9]);
  head.scale.setScalar(0.84);
  const headShell = part(
    'head',
    'VF-1J twin-cannon sensor head',
    'An angular compact turret with a single green visor and paired side cannons. Its lift only begins after the chest cheeks and rear hatch have cleared.',
    head,
    'armor',
    'Sensor turret',
  );
  loft(
    headShell,
    [
      [-0.12, 0.28, 0.24],
      [0.24, 0.37, 0.3],
      [0.46, 0.28, 0.24],
    ],
    C.white,
    'y',
  );
  box(headShell, [0.15, 0.04, 0.45], [0, 0.48, 0], C.red);
  const visor = panel(
    headShell,
    [
      [-0.27, -0.11],
      [0.27, -0.11],
      [0.31, 0.06],
      [0.17, 0.14],
      [-0.2, 0.14],
    ],
    0.028,
    C.navy,
    [0, 0.17, -0.3],
  );
  visor.rotation.x = Math.PI / 2;
  const lens = panel(
    headShell,
    [
      [-0.22, -0.05],
      [0.22, -0.05],
      [0.24, 0.045],
      [0.13, 0.085],
      [-0.17, 0.085],
    ],
    0.018,
    '#56c29b',
    [0, 0.17, -0.327],
  );
  lens.rotation.x = Math.PI / 2;
  loft(
    headShell,
    [
      [-0.23, 0.12, 0.15],
      [0.1, 0.2, 0.19],
    ],
    C.white,
    'y',
    [0, 0, -0.18],
  );
  for (const s of [-1, 1]) {
    cyl(headShell, 0.09, 0.15, [s * 0.35, 0.22, 0], C.dark, [
      0,
      0,
      Math.PI / 2,
    ]);
    cyl(headShell, 0.042, 0.62, [s * 0.39, 0.61, 0.02], C.navy, [
      0,
      0,
      -s * 0.13,
    ]);
    cyl(headShell, 0.067, 0.24, [s * 0.36, 0.28, 0.02], C.silver, [
      0,
      0,
      -s * 0.13,
    ]);
  }
  const sensor = part(
    'sensor-array',
    'Multispectral sensor array',
    'Optical receivers and ranging electronics sit behind the protected visor.',
    head,
    'avionics',
    'Sensor turret',
  );
  box(sensor, [0.38, 0.24, 0.25], [0, 0.18, -0.07], '#48aeb8');
  const neck = part(
    'sensor-collar',
    'Telescoping sensor collar',
    'A guided neck sleeve connects the sensor turret to the central frame without exposing the head during flight.',
    head,
  );
  cyl(neck, 0.14, 0.3, [0, -0.2, 0], C.dark);
  const hatch = bone('head-hatch', torso, [0, 0.36, 0.5]);
  const airbrake = bone('airbrake-hinge', hatch, [0, 0, -0.32]);
  const hatchArmor = part(
    'dorsal-hatch',
    'Dorsal airbrake / sliding sensor hatch',
    'The dorsal panel hinges upward for aerodynamic braking, then closes and slides aft before the sensor head rises. VF-1 references show a dorsal airbrake; integrating it with this sensor hatch is a procedural mechanism approximation.',
    airbrake,
  );
  box(hatchArmor, [0.75, 0.08, 0.64], [0, 0.02, 0.32], C.white);
  box(hatchArmor, [0.34, 0.014, 0.1], [0, 0.066, 0.32], C.red);
  cyl(hatchArmor, 0.025, 0.65, [0, 0.015, 0], C.silver, [0, 0, Math.PI / 2]);
  const brakeActuator = part(
    'airbrake-servo',
    'Dorsal airbrake actuator',
    'A rotary drive opens the speed brake gradually. The panel retracts before transformation clearance moves begin.',
    hatch,
    'actuators',
  );
  cyl(brakeActuator, 0.065, 0.22, [0, -0.04, -0.32], '#c19a60', [
    0,
    0,
    Math.PI / 2,
  ]);
  const tailDeck = bone('tail-deck', torso, [0, 0.12, 1.22]);
  const deckArmor = part(
    'tail-deck',
    'Rear fuselage / backpack deck',
    'A separate rear deck carries both dorsal stabilizers. It clears the chest, retracts, and rises behind the sensor head while the wings fold down independently.',
    tailDeck,
  );
  loft(
    deckArmor,
    [
      [0, 0.75, 0.13],
      [0.95, 0.64, 0.11],
      [1.2, 0.45, 0.1],
    ],
    C.white,
  );
  box(deckArmor, [0.55, 0.018, 0.65], [0, 0.147, 0.52], C.navy);
  for (const s of [-1, 1]) {
    const side = s === 1 ? 'starboard' : 'port',
      title = s === 1 ? 'Starboard' : 'Port',
      location = `${title} assembly`;
    const tail = bone(`${side}-tail-fin`, tailDeck, [s * 0.52, 0.12, 0.38]);
    const tailArmor = part(
      `${side}-tail-fin`,
      `${title} dorsal tail fin`,
      'This tall aft-swept stabilizer belongs to the rear fuselage. The paired fins fold inward on staggered hinges before the deck rises into the backpack.',
      tail,
      'armor',
      'Rear fuselage',
    );
    // Fin and rudder have disjoint outlines and a real, inclined hinge axis.
    const fin = panel(
      tailArmor,
      [
        [0, -0.16],
        [0.84, 0.28],
        [0.9, 0.52],
        [0, 0.84],
      ],
      0.055,
      C.white,
      [0, 0, 0],
      0.004,
    );
    fin.rotation.z = Math.PI / 2;
    const rudderFrame = bone(`${side}-rudder-frame`, tail, [0, 0, 0.85]);
    const rudderAxis = new THREE.Vector3(0, 0.9, -0.32).normalize();
    rudderFrame.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      rudderAxis,
    );
    const rudder = bone(`${side}-rudder-hinge`, rudderFrame);
    const rudderArmor = part(
      `${side}-rudder`,
      `${title} directional rudder`,
      'A separate trailing-edge surface rotates about its inclined spar. Both rudders respond to yaw commands; the entire fin uses a different hinge for transformation. Control mixing is an engineering interpretation.',
      rudder,
      'armor',
      'Rear fuselage',
    );
    const rudderPanel = panel(
      rudderArmor,
      [
        [0, 0.014],
        [0.947, 0.014],
        [0.873, 0.19],
        [0, 0.18],
      ],
      0.052,
      C.white,
      [0, 0, 0],
      0.004,
    );
    rudderPanel.rotation.z = Math.PI / 2;
    const tip = panel(
      tailArmor,
      [
        [0.76, 0.246],
        [0.84, 0.28],
        [0.9, 0.52],
        [0.817, 0.55],
      ],
      0.009,
      C.red,
      [s * 0.033, 0, 0],
    );
    tip.rotation.z = Math.PI / 2;
    cyl(tailArmor, 0.055, 0.64, [0, 0, 0.34], C.dark, [Math.PI / 2, 0, 0]);
    const wing = bone(`${side}-wing`, torso, [s * 0.98, 0.17, 0.02]);
    const sweep = bone(`${side}-wing-sweep`, wing);
    const fold = bone(`${side}-wing-fold`, sweep);
    const wingArmor = part(
      `${side}-wing`,
      `${title} variable-sweep wing`,
      'The tapered wing has a swept leading edge, separate trailing-edge flaps and ailerons, and a leading-edge slat. Sweep and backpack folding use independent bearings; the clearance carriage retracts before folding.',
      fold,
      'armor',
      location,
    );
    // The trailing edge stops at the hinge line, rather than extending under a fake flap.
    panel(
      wingArmor,
      [
        [0, -0.54],
        [s * 0.72, -0.49],
        [s * 2.94, 1.05],
        [s * 2.92, 1.225],
        [s * 0.67, 0.715],
        [0, 0.75],
      ],
      0.09,
      C.white,
      [0, 0, 0],
      0.004,
    );
    panel(
      wingArmor,
      [
        [s * 0.1, -0.52],
        [s * 0.72, -0.465],
        [s * 2.89, 1.065],
        [s * 2.86, 1.175],
        [s * 0.7, -0.27],
      ],
      0.01,
      C.red,
      [0, 0.052, 0],
    );
    const edgeZ = (x: number) => 0.715 + (x - 0.67) * (0.51 / 2.25);
    const trailingZ = (x: number) => 1.02 + (x - 0.61) * (0.49 / 2.31);
    for (const [name, start, end] of [
      ['flap', 0.69, 1.67],
      ['aileron', 1.695, 2.9],
    ] as const) {
      const frame = bone(`${side}-${name}-frame`, fold, [
        s * start,
        0,
        edgeZ(start),
      ]);
      const axis = new THREE.Vector3(
        s * (end - start),
        0,
        edgeZ(end) - edgeZ(start),
      ).normalize();
      frame.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), axis);
      const hinge = bone(`${side}-${name}-hinge`, frame);
      const surface = part(
        `${side}-${name}`,
        `${title} ${name === 'flap' ? 'inboard flap' : 'outboard aileron / flaperon'}`,
        name === 'flap'
          ? 'A hinged high-lift surface extends the wing camber at low speed. The visible hinge gap, spar and actuator move together. Movable main-wing flaps are documented by Bandai; the aerodynamic schedule is an estimate.'
          : 'Differential trailing-edge deflection controls roll. Symmetric deflection mixes pitch and high-lift commands in the simulator. This control allocation is an engineering interpretation, not a published VF-1 flight-control law.',
        hinge,
        'armor',
        location,
      );
      const inverse = frame.quaternion.clone().invert();
      const points = [
        [start, edgeZ(start) + 0.05],
        [end, edgeZ(end) + 0.05],
        [end, trailingZ(end)],
        [
          start + (name === 'flap' ? 0.3 : 0),
          trailingZ(start + (name === 'flap' ? 0.3 : 0)),
        ],
      ].map(([x, z]) => {
        const v = new THREE.Vector3(
          s * (x - start),
          0,
          z - edgeZ(start),
        ).applyQuaternion(inverse);
        return [v.x, v.z];
      });
      panel(surface, points, 0.074, C.white, [0, 0, 0], 0.004);
      const length = Math.hypot(end - start, edgeZ(end) - edgeZ(start));
      cyl(surface, 0.026, length, [length / 2, 0, 0], C.dark, [
        0,
        0,
        Math.PI / 2,
      ]);
      for (let i = 1; i <= 3; i++)
        box(
          surface,
          [0.035, 0.085, 0.065],
          [(length * i) / 4, 0, s * 0.027],
          C.silver,
        );
      const actuator = part(
        `${side}-${name}-servo`,
        `${title} ${name} servo`,
        'A rotary hydraulic actuator drives the surface spar. Rate limits prevent an instantaneous full deflection.',
        frame,
        'actuators',
        location,
      );
      cyl(actuator, 0.065, 0.16, [length * 0.4, 0, 0], '#c19a60', [
        0,
        0,
        Math.PI / 2,
      ]);
    }
    // Narrow deployable nose strip; mounted just ahead of the fixed leading edge.
    const slat = bone(`${side}-slat-hinge`, fold, [s * 0.78, 0, -0.47]);
    const slatArmor = part(
      `${side}-slat`,
      `${title} leading-edge slat`,
      'A narrow leading-edge strip droops and moves forward at low speed or high angle of attack. This high-lift mechanism is a simulator interpretation; it is not confirmed by the available VF-1 documentation.',
      slat,
      'armor',
      location,
    );
    panel(
      slatArmor,
      [
        [0, -0.035],
        [s * 2.13, 1.43],
        [s * 2.13, 1.46],
        [0, -0.005],
      ],
      0.04,
      C.white,
      [0, 0, 0],
      0.003,
    );
    for (const x of [0.65, 1.45])
      box(slatArmor, [0.025, 0.025, 0.12], [s * x, -0.02, x * 0.715], C.dark);
    box(wingArmor, [0.29, 0.019, 0.25], [s * 2.12, 0.066, 0.78], C.navy, [
      0,
      -s * 0.4,
      0,
    ]);
    box(wingArmor, [0.06, 0.022, 0.31], [s * 2.12, 0.081, 0.78], C.white, [
      0,
      -s * 0.4,
      0,
    ]);
    bearing(`${side}-wing-pivot`, wing, 0.16, 0.47);
    const wingAct = part(
      `${side}-wing-actuator`,
      `${title} wing-fold actuator`,
      'A rotary drive and locking collar actuate two independent wing axes. A short rail stroke creates clearance before rotation.',
      wing,
      'actuators',
      location,
    );
    cyl(wingAct, 0.15, 0.49, [0, 0, 0], '#c19a60', [0, 0, Math.PI / 2]);
    const shoulder = bone(`${side}-shoulder`, hip, [s * 1.67, -0.22, -0.75]);
    const shoulderArmor = part(
      `${side}-shoulder`,
      `${title} shoulder armor`,
      'A chamfered shoulder shell travels outboard on a carriage before the arm unfolds. Its open underside exposes the rotary joint.',
      shoulder,
      'armor',
      location,
    );
    loft(
      shoulderArmor,
      [
        [0.26, 0.34, 0.35],
        [-0.21, 0.43, 0.4],
        [-0.56, 0.34, 0.32],
      ],
      C.white,
      'y',
    );
    box(shoulderArmor, [0.52, 0.25, 0.035], [0, -0.16, -0.408], C.navy);
    box(shoulderArmor, [0.09, 0.56, 0.02], [-s * 0.3, -0.13, -0.39], C.red);
    bearing(`${side}-shoulder-joint`, shoulder, 0.2, 0.76);
    const upper = part(
      `${side}-upper-arm`,
      `${title} upper arm`,
      'A narrow upper-arm shell leaves a visible elbow gap. The inner spar carries power and ammunition control lines.',
      shoulder,
      'armor',
      location,
    );
    loft(
      upper,
      [
        [-0.59, 0.24, 0.24],
        [-1.11, 0.21, 0.23],
      ],
      C.white,
      'y',
    );
    const armFrame = part(
      `${side}-arm-frame`,
      `${title} arm structural member`,
      'A central titanium spar joins shoulder and elbow bearings.',
      shoulder,
      'frame',
      location,
    );
    box(armFrame, [0.17, 1.3, 0.18], [0, -0.65, 0], '#7896ad');
    const elbow = bone(`${side}-elbow`, shoulder, [0, -1.32, 0]);
    bearing(`${side}-elbow-bearing`, elbow, 0.19, 0.53);
    const elbowAct = part(
      `${side}-elbow-joint`,
      `${title} elbow hydraulic joint`,
      'An offset hydraulic ram controls elbow flexion. Its exposed shaft retracts as the arm returns to flight stowage.',
      elbow,
      'actuators',
      location,
    );
    cyl(elbowAct, 0.13, 0.44, [0, 0, 0], '#c19a60', [0, 0, Math.PI / 2]);
    const forearm = part(
      `${side}-forearm`,
      `${title} forearm armor`,
      'Faceted forearm panels widen around the wrist drive and permanent weapon cradle.',
      elbow,
      'armor',
      location,
    );
    loft(
      forearm,
      [
        [-0.22, 0.25, 0.26],
        [-0.6, 0.34, 0.34],
        [-1.14, 0.28, 0.28],
      ],
      C.white,
      'y',
    );
    box(forearm, [0.48, 0.1, 0.022], [0, -0.46, -0.348], C.red);
    box(forearm, [0.13, 0.18, 0.025], [0, -0.84, -0.305], C.navy);
    const wrist = bone(`${side}-wrist`, elbow, [0, -1.31, 0]);
    const hand = part(
      `${side}-hand`,
      `${title} articulated hand`,
      'A compact manipulator retracts into the wrist sleeve for flight. Segmented fingers surround the equipment mount.',
      wrist,
      'armor',
      location,
    );
    loft(
      hand,
      [
        [0, 0.21, 0.2],
        [-0.27, 0.2, 0.21],
      ],
      C.dark,
      'y',
    );
    for (let finger = 0; finger < 3; finger++) {
      box(
        hand,
        [0.105, 0.21, 0.14],
        [-0.13 + finger * 0.13, -0.28, -0.16],
        C.silver,
      );
      box(
        hand,
        [0.104, 0.12, 0.13],
        [-0.13 + finger * 0.13, -0.39, -0.16],
        C.dark,
      );
    }
    box(hand, [0.12, 0.25, 0.15], [s * 0.25, -0.17, -0.03], C.silver, [
      0,
      0,
      s * 0.35,
    ]);
    if (s === 1) {
      const gunBone = bone('gun-extension', elbow, [0.5, -0.43, 0.12]);
      const gun = part(
        'gun-pod',
        'Retractable forearm gun pod',
        'A cylindrical gun pod stays on its forearm cradle through every mode. The cradle rotates only after the arm clears the engine nacelle.',
        gunBone,
        'armor',
        'Starboard forearm',
      );
      cyl(gun, 0.2, 1.2, [0, -0.2, 0], C.navy);
      loft(
        gun,
        [
          [0.3, 0.22, 0.23],
          [-0.68, 0.17, 0.18],
        ],
        C.navy,
        'y',
      );
      box(gun, [0.33, 0.15, 0.23], [-0.2, 0.09, 0], C.dark);
      cyl(gun, 0.13, 0.66, [0, -1.02, 0], C.dark);
      cyl(gun, 0.18, 0.15, [0, -1.39, 0], C.navy);
      cyl(gun, 0.115, 0.017, [0, -1.477, 0], C.black);
      box(gun, [0.025, 0.24, 0.22], [0.225, 0.03, 0], C.red);
      const ammo = part(
        'ammo-feed',
        'Weapon bay & ammunition feed',
        'A guided magazine and flexible feed bridge remain connected to the forearm cradle as it swivels.',
        gunBone,
        'weapons',
        'Starboard forearm',
      );
      box(ammo, [0.22, 0.54, 0.23], [0, 0.03, 0], '#b87691');
      for (let i = 0; i < 5; i++)
        cyl(ammo, 0.05, 0.23, [0, -0.13 + i * 0.095, 0], '#d9b06f', [
          0,
          0,
          Math.PI / 2,
        ]);
    }
    const carriage = bone(`${side}-hip-carriage`, hip, [s * 0.9, -0.12, 0.05]);
    const leg = bone(`${side}-hip`, carriage);
    bearing(`${side}-hip-bearing`, leg, 0.21, 0.83);
    const carriagePart = part(
      `${side}-hip-actuator`,
      `${title} hip deployment actuator`,
      'An offset sliding trunnion first lowers the intake and then swings the thigh. Its exposed guide pins maintain separation from the fuselage.',
      carriage,
      'actuators',
      location,
    );
    cyl(carriagePart, 0.09, 0.48, [0, 0.14, 0], '#c19a60');
    const thigh = part(
      `${side}-thigh`,
      `${title} intake / thigh armor`,
      'An angular ventral intake caps the slender upper leg. Its recessed black inlet remains distinct from the knee opening.',
      leg,
      'armor',
      location,
    );
    loft(
      thigh,
      [
        [-0.14, 0.39, 0.37],
        [-0.68, 0.4, 0.35],
        [-1.28, 0.26, 0.24],
      ],
      C.white,
      'y',
    );
    box(thigh, [0.65, 0.34, 0.06], [0, -0.4, -0.372], C.black);
    for (let i = 0; i < 4; i++)
      box(thigh, [0.56, 0.026, 0.025], [0, -0.26 - i * 0.086, -0.413], C.dark);
    box(thigh, [0.055, 0.58, 0.028], [s * 0.3, -0.77, -0.27], C.red);
    const legFrame = part(
      `${side}-leg-frame`,
      `${title} leg structural spar`,
      'An internal spar connects the hip trunnion to the knee axle and braces the intake shell.',
      leg,
      'frame',
      location,
    );
    box(legFrame, [0.2, 1.5, 0.19], [0, -0.7, 0], '#7896ad');
    const knee = bone(`${side}-knee`, leg, [0, -1.57, 0]);
    bearing(`${side}-knee-bearing`, knee, 0.23, 0.92);
    const hydraulic = part(
      `${side}-knee-actuator`,
      `${title} hydraulic knee actuator`,
      'A paired telescoping ram drives the knee through the reverse-jointed GERWALK stance. The circular knee bearing stays visible between separate armor shells.',
      knee,
      'actuators',
      location,
    );
    const piston = bone(`${side}-knee-piston`, hydraulic);
    for (const k of [-1, 1]) {
      cyl(hydraulic, 0.075, 0.55, [k * 0.27, -0.35, -0.21], '#c19a60');
      cyl(piston, 0.035, 0.52, [k * 0.27, -0.56, -0.21], C.silver);
    }
    const shin = part(
      `${side}-shin`,
      `${title} engine nacelle / shin armor`,
      'A long white chamfered nacelle narrows at the ankle and opens around the knee. A thin crimson band and service windows sit above the turbine casing.',
      knee,
      'armor',
      location,
    );
    loft(
      shin,
      [
        [-0.3, 0.35, 0.33],
        [-0.62, 0.5, 0.46],
        [-1.5, 0.49, 0.43],
        [-2.03, 0.33, 0.31],
      ],
      C.white,
      'y',
    );
    loft(
      shin,
      [
        [-0.76, 0.502, 0.462],
        [-0.88, 0.507, 0.464],
      ],
      C.red,
      'y',
    );
    box(shin, [0.4, 0.38, 0.04], [0, -0.4, -0.35], C.navy);
    const kneecap = bone(`${side}-kneecap`, knee, [0, -0.21, -0.37]);
    const cap = part(
      `${side}-kneecap`,
      `${title} floating knee cover`,
      'A short link lifts the kneecap off the hinge before the knee bends, leaving the axle and hydraulic linkage visible.',
      kneecap,
      'armor',
      location,
    );
    loft(
      cap,
      [
        [0, 0.25, 0.1],
        [-0.36, 0.32, 0.12],
      ],
      C.white,
      'y',
    );
    box(
      shin,
      [0.16, 0.18, 0.025],
      [0, -1.08, -0.444],
      s === 1 ? '#bd3d3a' : '#2d93ad',
    );
    box(shin, [0.065, 0.075, 0.029], [0, -1.08, -0.46], C.dark);
    for (const k of [-1, 1]) {
      box(shin, [0.018, 0.73, 0.025], [k * 0.465, -1.35, -0.25], C.dark);
      for (let i = 0; i < 3; i++)
        box(
          shin,
          [0.015, 0.035, 0.2],
          [k * 0.503, -1.25 - i * 0.12, 0],
          C.dark,
        );
    }
    const ventral = part(
      `${side}-ventral-fin`,
      `${title} ventral stabilizer`,
      'A small red-and-white nacelle stabilizer remains on the calf. The tall dorsal fins are carried separately on the rear deck.',
      knee,
      'armor',
      location,
    );
    const tab = panel(
      ventral,
      [
        [0, 0],
        [0.35, 0.15],
        [0.43, 0.62],
        [0, 0.46],
      ],
      0.035,
      C.red,
      [s * 0.47, -1.18, 0.11],
    );
    tab.rotation.set(Math.PI / 2, 0, (-s * Math.PI) / 2);
    const turbine = part(
      `${side}-turbine`,
      `${title} turbine core`,
      'Compressor stages, turbine shaft, and combustion liner occupy the long lower-leg nacelle. The engine stays attached to the knee frame during transformation.',
      knee,
      'engines',
      location,
    );
    cyl(turbine, 0.3, 1.4, [0, -1.03, 0], '#96784c');
    cyl(turbine, 0.1, 1.65, [0, -1.06, 0], C.silver);
    for (let i = 0; i < 7; i++)
      torus(turbine, 0.3, 0.046, [0, -0.43 - i * 0.21, 0], '#d5ad62', [
        Math.PI / 2,
        0,
        0,
      ]);
    const ankle = bone(`${side}-ankle`, knee, [0, -2.15, 0]);
    bearing(`${side}-ankle-bearing`, ankle, 0.15, 0.62);
    const foot = part(
      `${side}-foot`,
      `${title} split exhaust foot`,
      'Separate dark exhaust petals form a forward toe and heel around the nozzle cavity. Their gimbal levels the sole as the leg deploys.',
      ankle,
      'armor',
      location,
    );
    loft(
      foot,
      [
        [-0.08, 0.34, 0.15],
        [-0.5, 0.4, 0.13],
        [-0.93, 0.27, 0.08],
      ],
      C.dark,
      'z',
      [0, -0.22, 0],
    );
    box(foot, [0.64, 0.22, 0.44], [0, -0.22, 0.25], C.navy);
    box(foot, [0.68, 0.06, 0.9], [0, -0.38, -0.27], C.black);
    box(foot, [0.023, 0.018, 0.56], [0, -0.076, -0.4], C.silver);
    const nozzleBone = bone(`${side}-nozzle`, knee, [0, -2.02, 0.03]);
    const petals = part(
      `${side}-nozzle-petals`,
      `${title} exhaust petals`,
      'An overlapping ring of heat-resistant petals surrounds the thrust-vectoring gimbal.',
      nozzleBone,
      'armor',
      location,
    );
    cyl(petals, 0.28, 0.25, [0, -0.13, 0], C.dark, [0, 0, 0], 0.34);
    torus(petals, 0.3, 0.047, [0, -0.26, 0], C.silver, [Math.PI / 2, 0, 0]);
    const nozzle = part(
      `${side}-nozzle`,
      `${title} thrust-vectoring nozzle`,
      'The internal gimbal rotates the exhaust throat clear of the foot as the hip and knee deploy.',
      nozzleBone,
      'nozzles',
      location,
    );
    cyl(nozzle, 0.23, 0.21, [0, -0.14, 0], '#cb8251');
    torus(nozzle, 0.225, 0.045, [0, -0.27, 0], '#f0b673', [Math.PI / 2, 0, 0]);
  }
  function marking(
    parent: THREE.Object3D,
    text: string,
    width: number,
    height: number,
    position: number[],
    rotation: number[],
    color = '#243640',
  ) {
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.font = '600 78px Arial';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = color;
    context.fillText(text, 256, 66, 495);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    textures.add(texture);
    const label = mesh(
      parent,
      new THREE.PlaneGeometry(width, height),
      '#ffffff',
      position,
      rotation,
      false,
    );
    const material = label.material as THREE.MeshStandardMaterial;
    material.map = texture;
    material.alphaTest = 0.4;
    material.roughness = 0.9;
    material.metalness = 0;
  }
  for (const s of [-1, 1]) {
    const side = s === 1 ? 'starboard' : 'port';
    marking(
      objects.get(`${side}-wing`)!,
      '101',
      0.38,
      0.14,
      [s * 2.08, 0.077, 1.12],
      [-Math.PI / 2, 0, 0],
    );
    marking(
      objects.get(`${side}-shoulder`)!,
      '101',
      0.37,
      0.13,
      [s * 0.434, -0.18, 0.01],
      [0, (s * Math.PI) / 2, 0],
    );
    marking(
      objects.get(`${side}-chest`)!,
      'VF-1J',
      0.24,
      0.075,
      [-s * 0.18, 0.117, 0.53],
      [-Math.PI / 2, 0, 0],
    );
    marking(
      objects.get(`${side}-shin`)!,
      'CAUTION',
      0.27,
      0.065,
      [s * 0.507, -1.52, 0.08],
      [0, (s * Math.PI) / 2, 0],
    );
  }
  marking(
    objects.get('gun-pod')!,
    'U.N. SPACY',
    1.06,
    0.15,
    [0.225, -0.16, 0],
    [0, Math.PI / 2, Math.PI / 2],
    '#cbd5db',
  );
  const linkages: {
    a: THREE.Object3D;
    b: THREE.Object3D;
    anchorA: THREE.Vector3;
    anchorB: THREE.Vector3;
    pivot: THREE.Bone;
    middle: THREE.Mesh;
    shaft: THREE.Mesh;
    end: THREE.Mesh;
    segment: number;
  }[] = [];
  function linkage(
    id: string,
    name: string,
    a: THREE.Object3D,
    anchorA: number[],
    b: THREE.Object3D,
    anchorB: number[],
    segment = 0.62,
  ) {
    const shell = part(
      id,
      name,
      'A three-stage telescoping carriage links both pivot centers continuously. Nested sleeves slide without changing length; end bearings follow the adjoining assemblies.',
      root,
      'armor',
      'Transformation linkage',
    );
    const pivot = bone(`${id}-axis`, shell);
    cyl(pivot, 0.105, segment, [0, segment / 2, 0], C.navy);
    const middle = cyl(pivot, 0.079, segment, [0, 0, 0], C.dark);
    const shaft = cyl(pivot, 0.046, segment, [0, 0, 0], C.silver);
    mesh(pivot, new THREE.SphereGeometry(0.13, 10, 6), C.dark, [0, 0, 0]);
    const end = mesh(
      pivot,
      new THREE.SphereGeometry(0.12, 10, 6),
      C.silver,
      [0, 0, 0],
    );
    linkages.push({
      a,
      b,
      anchorA: new THREE.Vector3(...(anchorA as [number, number, number])),
      anchorB: new THREE.Vector3(...(anchorB as [number, number, number])),
      pivot,
      middle,
      shaft,
      end,
      segment,
    });
  }
  for (const s of [-1, 1]) {
    const side = s === 1 ? 'starboard' : 'port',
      title = s === 1 ? 'Starboard' : 'Port';
    linkage(
      `${side}-shoulder-carriage`,
      `${title} shoulder carriage`,
      torso,
      [s * 0.98, -0.1, -0.1],
      bones[`${side}-shoulder`],
      [-s * 0.12, 0, 0],
    );
    linkage(
      `${side}-wing-carriage`,
      `${title} wing clearance carriage`,
      torso,
      [s * 0.65, -0.13, 0.1],
      bones[`${side}-wing`],
      [0, -0.07, 0.2],
    );
    linkage(
      `${side}-chest-link`,
      `${title} chest cover linkage`,
      torso,
      [s * 0.64, 0.27, 0.1],
      bones[`${side}-chest-cover`],
      [0, 0, 0.1],
      0.21,
    );
    linkage(
      `${side}-deck-link`,
      `${title} rear deck linkage`,
      torso,
      [s * 0.4, -0.13, 0.6],
      tailDeck,
      [s * 0.4, -0.02, 0.1],
      0.52,
    );
    linkage(
      `${side}-knee-cover-link`,
      `${title} kneecap support linkage`,
      bones[`${side}-knee`],
      [0, -0.18, -0.18],
      bones[`${side}-kneecap`],
      [0, -0.12, 0],
      0.16,
    );
  }
  const footBounds = new THREE.Box3();
  const linkA = new THREE.Vector3(),
    linkB = new THREE.Vector3(),
    linkDirection = new THREE.Vector3(),
    upAxis = new THREE.Vector3(0, 1, 0);
  function pose(t: number) {
    t = THREE.MathUtils.clamp(t, 0, 1);
    const neutralControls = resolveFlightControls({}, t);
    root.position.y = 0;
    flightControls({}, 1);
    const legs = phase(t, 0.1, 0.43),
      arms = phase(t, 0.24, 0.44),
      upright = phase(t, 0.63, 0.84),
      settle = phase(t, 0.79, 0.98);
    const spread = phase(t, 0.015, 0.09),
      close = phase(t, 0.35, 0.49),
      release = phase(t, 0.52, 0.61),
      lock = phase(t, 0.89, 1);
    hip.position.y = mix(0, 0.58, legs);
    torso.position.y = 0.22 + 0.13 * legs + 0.37 * upright;
    torso.rotation.x = -0.07 * legs - (Math.PI / 2 - 0.07) * upright;
    bones['chest-trunnion'].position.y = torso.position.y;
    bones['nose-slide'].position.z = -0.65 + 1.1 * phase(t, 0.66, 0.82);
    bones['nose-slide'].position.y = -0.1 * release + 0.1 * lock;
    bones['head-hatch'].position.z =
      0.5 + 0.8 * phase(t, 0.83, 0.91) - 0.6 * phase(t, 0.97, 1);
    bones['head-hatch'].position.y = 0.36 - 1.1 * phase(t, 0.85, 0.91);
    const headUp = phase(t, 0.91, 0.995);
    bones['head-lift'].position.set(
      0,
      mix(-0.35, 1.66, headUp),
      mix(0.9, -0.05, headUp),
    );
    bones['tail-deck'].position.set(
      0,
      0.12 - 0.92 * phase(t, 0.57, 0.75),
      1.22 - 0.84 * phase(t, 0.67, 0.87) - 0.55 * phase(t, 0.87, 0.98),
    );
    bones['gun-extension'].rotation.x = Math.PI * (1 - phase(t, 0.33, 0.47));
    bones['gun-extension'].position.y = -0.32 - 0.14 * arms;
    for (const s of [-1, 1]) {
      const side = s === 1 ? 'starboard' : 'port';
      bones[`${side}-chest-cover`].position.set(
        s * (0.64 - 0.12 * phase(t, 0.83, 0.92)),
        0.39 + 0.35 * phase(t, 0.6, 0.69),
        -0.02,
      );
      bones[`${side}-tail-fin`].rotation.z =
        s *
        mix(
          -0.16,
          Math.PI / 2,
          s === -1 ? phase(t, 0.53, 0.572) : phase(t, 0.577, 0.62),
        );
      bones[`${side}-tail-fin`].position.y =
        0.12 + (0.15 + s * 0.065) * phase(t, 0.515, 0.53);
      const shoulder = bones[`${side}-shoulder`];
      shoulder.position.set(
        s * (1.67 + 0.3 * spread - 0.2 * close + 0.25 * release - 0.45 * lock),
        -0.22 + 0.32 * arms + 0.99 * phase(t, 0.68, 0.88),
        -0.75 + 0.55 * arms + 0.15 * upright,
      );
      shoulder.rotation.set(
        -Math.PI / 2 + (Math.PI / 2 + 0.16) * arms - 0.08 * settle,
        0,
        s * (0.1 * arms + 0.08 * release - 0.08 * lock),
      );
      bones[`${side}-elbow`].rotation.x =
        1.28 * phase(t, 0.3, 0.46) - 1.1 * settle;
      bones[`${side}-wrist`].position.y = -1.14 - 0.17 * arms;
      // Retract aft before lowering past the shoulder, then seat the backpack rail.
      const wing = bones[`${side}-wing`];
      wing.position.set(
        s * 0.98,
        0.17 - 1.25 * phase(t, 0.59, 0.71),
        0.02 + 0.3 * release + 0.6 * release * (1 - phase(t, 0.75, 0.92)),
      );
      wing.rotation.x = -torso.rotation.x + neutralControls.wingPitch;
      bones[`${side}-wing-sweep`].rotation.y = -s * neutralControls.wingSweep;
      bones[`${side}-wing-fold`].rotation.z = -s * neutralControls.wingFold;
      const carriage = bones[`${side}-hip-carriage`];
      carriage.position.set(
        s * (0.9 + 0.16 * spread - 0.1 * settle),
        -0.12 - 0.2 * spread + 0.16 * settle,
        0.05,
      );
      bones[`${side}-hip`].rotation.set(
        -Math.PI / 2 + (Math.PI / 2 + 0.94) * legs - 0.98 * settle,
        0,
        s * (0.06 * legs + 0.01 * settle),
      );
      bones[`${side}-knee`].rotation.x =
        -1.62 * phase(t, 0.16, 0.45) + 1.7 * settle;
      bones[`${side}-ankle`].rotation.x = -(
        bones[`${side}-hip`].rotation.x + bones[`${side}-knee`].rotation.x
      );
      bones[`${side}-kneecap`].position.z =
        -0.37 - 0.15 * phase(t, 0.13, 0.23) + 0.1 * settle;
      bones[`${side}-knee-piston`].position.y = -0.27 * legs + 0.22 * settle;
      bones[`${side}-nozzle`].rotation.x = -0.17 * legs - 0.1 * settle;
    }
    root.updateMatrixWorld(true);
    const lowest = Math.min(
      footBounds.setFromObject(objects.get('port-foot')!, true).min.y,
      footBounds.setFromObject(objects.get('starboard-foot')!, true).min.y,
    );
    root.position.y = mix(-0.66, -3.34, legs) - lowest;
    syncMechanisms();
  }
  function flightControls(controls: Partial<FlightSurfaces>, form = 0) {
    const actual = resolveFlightControls(controls, form);
    bones['airbrake-hinge'].rotation.x = -actual.airbrake * 0.9;
    for (const s of [-1, 1]) {
      const side = s === 1 ? 'starboard' : 'port';
      bones[`${side}-flap-hinge`].rotation.x = s * actual[side].flap;
      bones[`${side}-aileron-hinge`].rotation.x = s * actual[side].aileron;
      bones[`${side}-rudder-hinge`].rotation.y = actual.rudder;
      bones[`${side}-slat-hinge`].position.z = -0.47 - actual.slat * 0.1;
      bones[`${side}-slat-hinge`].position.y = -actual.slat * 0.03;
      bones[`${side}-slat-hinge`].quaternion.setFromAxisAngle(
        new THREE.Vector3(s * 2.13, 0, 1.49).normalize(),
        -s * actual.slat * 0.12,
      );
      bones[`${side}-wing-sweep`].rotation.y = -s * actual.wingSweep;
    }
    root.updateMatrixWorld(true);
  }
  function syncMechanisms() {
    root.updateMatrixWorld(true);
    for (const link of linkages) {
      linkA.copy(link.anchorA).applyMatrix4(link.a.matrixWorld);
      linkB.copy(link.anchorB).applyMatrix4(link.b.matrixWorld);
      linkDirection.subVectors(linkB, linkA);
      const length = linkDirection.length();
      link.pivot.position.copy(root.worldToLocal(linkA));
      link.pivot.quaternion.setFromUnitVectors(
        upAxis,
        linkDirection.normalize(),
      );
      link.middle.position.y = length / 2;
      link.shaft.position.y = length - link.segment / 2;
      link.end.position.y = length;
      link.pivot.userData.extension = length;
      link.pivot.userData.maximumExtension = link.segment * 3;
    }
    for (const guide of guides) {
      guide.bone.getWorldPosition(guide.ring.position);
      root.worldToLocal(guide.ring.position);
      guide.bone.getWorldQuaternion(guide.ring.quaternion);
    }
    root.updateMatrixWorld(true);
  }
  function style(
    anatomy: boolean,
    systems: Set<SystemId>,
    selected: string | null,
    opacity: number,
    showJoints = false,
  ) {
    guideRoot.visible = showJoints;
    for (const g of objects.values())
      g.visible =
        g.userData.system === 'armor' ||
        (anatomy && systems.has(g.userData.system));
    for (const m of meshes) {
      const material = m.material as THREE.MeshStandardMaterial;
      const armor = m.userData.system === 'armor',
        chosen = m.userData.partId === selected;
      material.transparent = anatomy && armor;
      material.opacity = anatomy && armor ? opacity : 1;
      material.depthWrite = !(anatomy && armor);
      material.emissive.set(chosen ? '#df633c' : '#000000');
      material.emissiveIntensity = chosen ? 0.3 : 0;
      for (const edge of m.children)
        if (edge.userData.outline) {
          const line = (edge as THREE.LineSegments)
            .material as THREE.LineBasicMaterial;
          line.color.set(chosen ? '#ef824f' : '#263841');
          line.opacity = chosen ? 0.9 : anatomy && armor ? 0.11 : 0.3;
        }
    }
  }
  pose(0);
  guideRoot.visible = false;
  return {
    root,
    bones,
    parts,
    objects,
    meshes,
    pose,
    syncMechanisms,
    flightControls,
    style,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((texture) => texture.dispose());
    },
  };
}
