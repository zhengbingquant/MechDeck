import * as THREE from 'three';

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
const blend = (a: number, b: number, c: number, t: number) =>
  t <= 0.5
    ? THREE.MathUtils.lerp(a, b, smooth(t * 2))
    : THREE.MathUtils.lerp(b, c, smooth((t - 0.5) * 2));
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
  ) {
    const shape = new THREE.Shape();
    shape.moveTo(points[0][0], points[0][1]);
    points.slice(1).forEach((q) => shape.lineTo(q[0], q[1]));
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelSize: 0.025,
      bevelThickness: 0.025,
      bevelSegments: 1,
      steps: 1,
    });
    geo.rotateX(Math.PI / 2);
    geo.translate(0, thickness / 2, 0);
    return mesh(p, geo, color, pos);
  }
  const hip = bone('hip', root);
  const torso = bone('torso', hip, [0, 0.25, -0.3]);
  const hull = part(
    'fuselage',
    'Central fuselage armor',
    'A load-bearing monocoque pivots around the hip trunnion. Its dorsal surface becomes the Battroid chest.',
    torso,
  );
  panel(
    hull,
    [
      [-0.72, -1.6],
      [0.72, -1.6],
      [1.06, -0.6],
      [0.9, 1.2],
      [-0.9, 1.2],
      [-1.06, -0.6],
    ],
    0.66,
    C.white,
  );
  box(hull, [1.75, 0.16, 1.8], [0, -0.39, 0.1], C.navy);
  box(hull, [1.87, 0.07, 0.39], [0, 0.39, -0.55], C.red);
  box(hull, [0.48, 0.08, 0.5], [0, 0.4, 0.45], C.navy);
  for (const s of [-1, 1]) {
    box(hull, [0.055, 0.018, 1.35], [s * 0.58, 0.385, 0.35], C.dark);
    for (let i = 0; i < 4; i++)
      box(hull, [0.24, 0.028, 0.055], [s * 0.8, 0.37, 0.15 + i * 0.15], C.dark);
  }
  const spine = part(
    'spine',
    'Internal structural spine',
    'A titanium keel links the cockpit, hip, and wing-fold mounts. Flexible service trunks follow the transforming frame.',
    torso,
    'frame',
  );
  box(spine, [0.2, 0.3, 2.8], [0, 0, -0.15], '#748ca7');
  for (const z of [-1, -0.3, 0.4, 1])
    box(spine, [1.25, 0.12, 0.12], [0, 0, z], '#9eb0bd');
  const power = part(
    'power-core',
    'Main power core',
    'An insulated energy core supplies avionics, joint motors, and the weapon feed. Two cooling loops run through the spine.',
    torso,
    'power',
  );
  cyl(power, 0.39, 0.72, [0, 0.05, 0.28], '#806099', [Math.PI / 2, 0, 0]);
  for (const z of [-0.02, 0.2, 0.42, 0.64])
    torus(power, 0.4, 0.037, [0, 0.05, z], '#d0aaf1');
  const nose = bone('nose-slide', torso, [0, 0, -1.2]);
  const noseArmor = part(
    'nose',
    'Telescoping nose fairing',
    'The forward fairing slides along internal rails before the fuselage pivots. Nested panels form the Battroid abdominal guard.',
    nose,
  );
  panel(
    noseArmor,
    [
      [-0.68, 0.2],
      [0.68, 0.2],
      [0.53, -1.25],
      [0.1, -2.65],
      [-0.1, -2.65],
      [-0.53, -1.25],
    ],
    0.4,
    C.white,
  );
  panel(
    noseArmor,
    [
      [-0.11, -1],
      [0.11, -1],
      [0.075, -2.52],
      [-0.075, -2.52],
    ],
    0.028,
    C.red,
    [0, 0.225, 0],
  );
  box(noseArmor, [0.55, 0.1, 0.75], [0, -0.25, -0.6], C.navy);
  const canopy = part(
    'canopy',
    'Green-tinted cockpit canopy',
    'A slim armored canopy covers the single-seat capsule. Its frame remains attached as the cockpit retracts into the chest housing.',
    nose,
  );
  const glass = mesh(
    canopy,
    new THREE.SphereGeometry(1, 12, 8),
    C.green,
    [0, 0.37, -0.63],
    [0, 0, 0],
    false,
  );
  glass.scale.set(0.4, 0.31, 0.93);
  (glass.material as THREE.MeshStandardMaterial).metalness = 0.48;
  (glass.material as THREE.MeshStandardMaterial).roughness = 0.23;
  for (const z of [-0.08, -0.95]) {
    const arch = torus(canopy, 0.37, 0.025, [0, 0.34, z], C.navy);
    arch.scale.y = 0.73;
  }
  const cockpit = part(
    'cockpit-capsule',
    'Single-seat cockpit capsule',
    'A pressure-sealed safety cell with an ejection seat, instrument console, and independent life-support reserve.',
    nose,
    'cockpit',
    'Forward cockpit',
  );
  box(cockpit, [0.45, 0.28, 0.95], [0, 0.07, -0.55], '#699c7a');
  box(cockpit, [0.34, 0.39, 0.13], [0, 0.22, -0.15], C.navy);
  box(cockpit, [0.35, 0.14, 0.24], [0, 0.2, -1.04], '#58bda0');
  const avionics = part(
    'avionics-bay',
    'Forward avionics bay',
    'Radar processing and inertial guidance sit ahead of the cockpit capsule. Shielded cables connect this bay to the sensor turret.',
    nose,
    'avionics',
    'Nose bay',
  );
  box(avionics, [0.3, 0.2, 0.62], [0, 0, -1.7], '#43a8ae');
  for (let i = 0; i < 3; i++)
    box(avionics, [0.32, 0.025, 0.055], [0, 0.13, -1.9 + i * 0.2], '#a7e1d2');
  const head = bone('head-lift', torso, [0, -0.39, 0.98]);
  head.scale.setScalar(0.75);
  const headShell = part(
    'head',
    'Retractable sensor head',
    'A compact optical turret rises after the chest rotates and its dorsal hatch clears. Paired antenna blades protect the rangefinder.',
    head,
    'armor',
    'Upper torso',
  );
  box(headShell, [0.67, 0.58, 0.61], [0, 0.15, 0], C.white);
  box(headShell, [0.75, 0.16, 0.13], [0, 0.19, -0.34], C.navy);
  box(headShell, [0.45, 0.085, 0.035], [0, 0.19, -0.42], C.green);
  for (const s of [-1, 1]) {
    cyl(headShell, 0.065, 0.77, [s * 0.42, 0.55, 0.05], C.navy);
    box(headShell, [0.1, 0.2, 0.15], [s * 0.37, 0.05, 0], C.red);
  }
  const sensors = part(
    'sensor-array',
    'Multispectral sensor array',
    'Twin optical receivers combine terrain ranging and target tracking. The turret stays stowed in Fighter and GERWALK configurations.',
    head,
    'avionics',
    'Sensor head',
  );
  box(sensors, [0.46, 0.26, 0.35], [0, 0.15, 0], '#43a8ae');
  const collar = part(
    'sensor-collar',
    'Sensor lift collar',
    'A reinforced guide sleeve links the rising sensor unit to the chest frame. Its telescoping carrier is locked by the dorsal hatch in flight.',
    torso,
    'armor',
    'Upper torso',
  );
  box(collar, [0.32, 0.28, 0.6], [0, 0.05, 1.31], C.navy);
  const hatch = bone('head-hatch', torso, [0, 0.34, 0.72]);
  const hatchPart = part(
    'dorsal-hatch',
    'Sliding sensor-bay hatch',
    'Overlapping dorsal panels slide aft to clear the sensor turret during the final transformation phase.',
    hatch,
  );
  box(hatchPart, [0.87, 0.08, 0.65], [0, 0.03, 0], C.white);
  box(hatchPart, [0.47, 0.025, 0.1], [0, 0.084, 0], C.red);

  for (const s of [-1, 1]) {
    const side = s === 1 ? 'starboard' : 'port';
    const title = s === 1 ? 'Starboard' : 'Port';
    const location = `${title} assembly`;
    const wing = bone(`${side}-wing`, torso, [s * 0.84, 0.12, 0.13]);
    const wingArmor = part(
      `${side}-wing`,
      `${title} swept wing`,
      'A swept lifting surface with a crimson leading edge. Its two-axis hinge folds the wing into a backpack for Battroid mode.',
      wing,
      'armor',
      location,
    );
    wingArmor.scale.x = 0.75;
    panel(
      wingArmor,
      [
        [0, -0.9],
        [s * 1.25, -0.7],
        [s * 4.2, 1.55],
        [s * 4.05, 2.2],
        [s * 1.1, 1.5],
        [0, 1.15],
      ],
      0.13,
      C.white,
    );
    panel(
      wingArmor,
      [
        [s * 0.25, -0.87],
        [s * 1.27, -0.7],
        [s * 4.2, 1.55],
        [s * 4.16, 1.79],
        [s * 1.16, -0.43],
      ],
      0.025,
      C.red,
      [0, 0.104, 0],
    );
    panel(
      wingArmor,
      [
        [s * 1.18, 0.6],
        [s * 3.79, 1.73],
        [s * 3.77, 1.96],
        [s * 1.2, 1.28],
      ],
      0.015,
      '#c8cdcc',
      [0, 0.097, 0],
    );
    box(wingArmor, [0.035, 0.018, 0.7], [s * 1.42, 0.13, 0.86], C.dark, [
      0,
      s * -0.45,
      0,
    ]);
    box(wingArmor, [0.38, 0.022, 0.32], [s * 2.55, 0.12, 1.17], C.navy, [
      0,
      s * -0.4,
      0,
    ]);
    box(wingArmor, [0.07, 0.027, 0.42], [s * 2.55, 0.135, 1.17], C.white, [
      0,
      s * -0.4,
      0,
    ]);
    const hinge = part(
      `${side}-wing-actuator`,
      `${title} wing-fold actuator`,
      'A concentric rotary drive sweeps and folds the wing. A locking collar carries aerodynamic load in each configuration.',
      wing,
      'actuators',
      location,
    );
    cyl(hinge, 0.24, 0.5, [0, 0, 0.3], '#c27d46', [0, 0, Math.PI / 2]);
    const shoulder = bone(`${side}-shoulder`, torso, [s * 1.1, -0.23, -0.65]);
    const shoulderArmor = part(
      `${side}-shoulder`,
      `${title} shoulder armor`,
      'Boxy shoulder plates nest against the wing root in flight. The carriage slides outward before the arm pivots down.',
      shoulder,
      'armor',
      location,
    );
    box(shoulderArmor, [0.78, 0.72, 0.88], [0, -0.17, 0], C.white);
    box(shoulderArmor, [0.8, 0.15, 0.78], [0, 0.23, 0], C.red);
    box(shoulderArmor, [0.51, 0.15, 0.06], [0, -0.04, -0.48], C.navy);
    const shoulderJoint = part(
      `${side}-shoulder-joint`,
      `${title} shoulder trunnion`,
      'A reinforced rotary bearing supports the arm throughout flight stowage and ground deployment.',
      shoulder,
      'actuators',
      location,
    );
    cyl(shoulderJoint, 0.25, 0.71, [0, -0.15, 0], '#c27d46', [
      0,
      0,
      Math.PI / 2,
    ]);
    const upper = part(
      `${side}-upper-arm`,
      `${title} upper arm`,
      'A telescoping structural member nests inside the upper-arm shell. The recessed elbow folds beside the engine intake.',
      shoulder,
      'armor',
      location,
    );
    box(upper, [0.51, 1.02, 0.55], [0, -0.85, 0], C.white);
    box(upper, [0.53, 0.13, 0.58], [0, -1.18, 0], C.navy);
    const armFrame = part(
      `${side}-arm-frame`,
      `${title} arm structural member`,
      'A titanium spar joins the shoulder and elbow bearings, enclosing power and control lines.',
      shoulder,
      'frame',
      location,
    );
    box(armFrame, [0.17, 1.3, 0.2], [0, -0.65, 0], '#748ca7');
    const elbow = bone(`${side}-elbow`, shoulder, [0, -1.42, 0]);
    const elbowJoint = part(
      `${side}-elbow-joint`,
      `${title} elbow hydraulic joint`,
      'A double-acting hydraulic joint controls forearm folding, with a mechanical stop at full extension.',
      elbow,
      'actuators',
      location,
    );
    cyl(elbowJoint, 0.22, 0.59, [0, 0, 0], '#c27d46', [0, 0, Math.PI / 2]);
    const forearm = part(
      `${side}-forearm`,
      `${title} forearm armor`,
      'Angular panels enclose the wrist drive and weapon hardpoint. The armor stays attached to the arm in every configuration.',
      elbow,
      'armor',
      location,
    );
    box(forearm, [0.65, 0.93, 0.67], [0, -0.58, 0], C.white);
    box(forearm, [0.67, 0.14, 0.7], [0, -0.34, 0], C.red);
    const wrist = bone(`${side}-wrist`, elbow, [0, -1.14, 0]);
    const hand = part(
      `${side}-hand`,
      `${title} hand / weapon mount`,
      'The compact manipulator retracts into its forearm sleeve during flight. The wrist incorporates an equipment mount.',
      wrist,
      'armor',
      location,
    );
    box(hand, [0.47, 0.43, 0.45], [0, -0.16, 0], C.navy);
    for (let i = 0; i < 3; i++)
      box(hand, [0.12, 0.26, 0.06], [-0.15 + i * 0.15, -0.22, -0.26], C.silver);
    if (s === 1) {
      const gunBone = bone('gun-extension', elbow, [0.48, -0.36, 0]);
      const gun = part(
        'gun-pod',
        'Retractable forearm gun pod',
        'This permanently attached pod follows the forearm in all three modes. A sliding cradle extends the barrel assembly without disconnecting the ammunition feed.',
        gunBone,
        'armor',
        'Starboard forearm',
      );
      box(gun, [0.39, 1.42, 0.42], [0, -0.22, 0], C.navy);
      cyl(gun, 0.12, 0.78, [0, -1.3, 0], C.dark);
      cyl(gun, 0.155, 0.18, [0, -1.72, 0], C.black);
      box(gun, [0.025, 0.35, 0.3], [0.21, 0.01, 0], C.red);
      const ammo = part(
        'ammo-feed',
        'Weapon bay & ammunition feed',
        'A magazine and guided feed bridge the forearm mount. A flexible conduit preserves the connection as the elbow articulates.',
        gunBone,
        'weapons',
        'Starboard forearm',
      );
      box(ammo, [0.27, 0.63, 0.3], [0, 0.11, 0], '#bc7687');
      for (let i = 0; i < 6; i++)
        cyl(ammo, 0.055, 0.24, [0, -0.08 + i * 0.1, 0], '#e4b985', [
          0,
          0,
          Math.PI / 2,
        ]);
      box(ammo, [0.42, 0.16, 0.14], [-0.2, 0.32, 0], '#bc7687');
    }
    const leg = bone(`${side}-hip`, hip, [s * 0.77, -0.16, 0.15]);
    const thigh = part(
      `${side}-thigh`,
      `${title} intake / thigh armor`,
      'Ventral intake fairings become upper-leg armor. They pivot down and forward for GERWALK while the turbine remains in the shin nacelle.',
      leg,
      'armor',
      location,
    );
    box(thigh, [0.94, 1.43, 0.87], [0, -0.77, 0], C.white);
    box(thigh, [0.78, 0.25, 0.98], [0, -0.12, 0], C.navy);
    box(thigh, [0.68, 0.32, 0.055], [0, -0.42, -0.472], C.black);
    for (let i = 0; i < 3; i++)
      box(
        thigh,
        [0.62, 0.034, 0.034],
        [0, -0.33 - i * 0.085, -0.511],
        C.silver,
      );
    box(thigh, [0.12, 0.85, 0.03], [s * 0.38, -0.92, -0.46], C.red);
    const thighFrame = part(
      `${side}-leg-frame`,
      `${title} leg structural spar`,
      'An internal load path joins hip, knee, and turbine casing. Cross-members brace the intake for ground loading.',
      leg,
      'frame',
      location,
    );
    box(thighFrame, [0.22, 1.48, 0.22], [0, -0.7, 0], '#748ca7');
    const knee = bone(`${side}-knee`, leg, [0, -1.51, 0]);
    const kneeActuator = part(
      `${side}-knee-actuator`,
      `${title} hydraulic knee actuator`,
      'Twin hydraulic rams bend the knee into its GERWALK crouch. The knee hinge carries ground loads through its reinforced trunnion.',
      knee,
      'actuators',
      location,
    );
    cyl(kneeActuator, 0.28, 1.01, [0, 0, 0], '#c27d46', [0, 0, Math.PI / 2]);
    const piston = bone(`${side}-knee-piston`, kneeActuator);
    for (const k of [-1, 1]) {
      cyl(kneeActuator, 0.09, 0.62, [k * 0.32, -0.32, -0.25], '#d09c68');
      cyl(piston, 0.043, 0.43, [k * 0.32, -0.58, -0.25], C.silver);
    }
    const shin = part(
      `${side}-shin`,
      `${title} engine nacelle / shin armor`,
      'The navy engine nacelle forms a broad armored shin. Crimson forward plates protect the turbine and exhaust linkage.',
      knee,
      'armor',
      location,
    );
    box(shin, [1.03, 1.55, 1.07], [0, -0.93, 0], C.navy);
    box(shin, [0.77, 1.34, 0.14], [0, -0.88, -0.56], C.white);
    box(shin, [0.72, 0.55, 0.045], [0, -0.74, -0.655], C.red);
    for (const k of [-1, 1]) {
      box(shin, [0.1, 1.36, 0.94], [k * 0.52, -0.94, 0], C.white);
      for (let i = 0; i < 3; i++)
        box(
          shin,
          [0.026, 0.07, 0.47],
          [k * 0.585, -1.18 + i * 0.16, 0.02],
          C.dark,
        );
    }
    const turbine = part(
      `${side}-turbine`,
      `${title} turbine core`,
      'A multi-stage axial-flow turbine sits inside the lower-leg engine nacelle. Compressor rings and central shaft stay aligned with the exhaust.',
      knee,
      'engines',
      location,
    );
    cyl(turbine, 0.35, 1.21, [0, -0.83, 0], '#92704a');
    cyl(turbine, 0.13, 1.55, [0, -0.85, 0], C.silver);
    for (let i = 0; i < 6; i++)
      torus(turbine, 0.34, 0.055, [0, -0.28 - i * 0.23, 0], '#dbab56', [
        Math.PI / 2,
        0,
        0,
      ]);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      box(
        turbine,
        [0.05, 1.1, 0.055],
        [Math.cos(a) * 0.34, -0.84, Math.sin(a) * 0.34],
        '#e1ba75',
      );
    }
    const ankle = bone(`${side}-ankle`, knee, [0, -1.79, 0]);
    const foot = part(
      `${side}-foot`,
      `${title} stabilizing foot`,
      'A forward toe rotates out of the nacelle to create a stable ground-contact footprint. Flight locks hold it retracted when airborne.',
      ankle,
      'armor',
      location,
    );
    box(foot, [1.04, 0.37, 1.33], [0, -0.21, -0.23], C.white);
    box(foot, [1.08, 0.12, 1.42], [0, -0.44, -0.26], C.navy);
    box(foot, [0.84, 0.16, 0.22], [0, -0.18, -0.94], C.red);
    const nozzleBone = bone(`${side}-nozzle`, knee, [0, -1.72, 0.13]);
    const nozzle = part(
      `${side}-nozzle`,
      `${title} thrust-vectoring nozzle`,
      'Overlapping exhaust petals redirect thrust. The gimbal tips clear of the heel as the legs unfold.',
      nozzleBone,
      'nozzles',
      location,
    );
    cyl(nozzle, 0.36, 0.39, [0, -0.17, 0], '#ca684c', [0, 0, 0], 0.43);
    cyl(nozzle, 0.29, 0.035, [0, -0.38, 0], C.black);
    torus(nozzle, 0.33, 0.055, [0, -0.4, 0], '#e9ad65', [Math.PI / 2, 0, 0]);
    const fin = bone(`${side}-tail-fin`, knee, [s * 0.46, -1.22, 0.34]);
    const finArmor = part(
      `${side}-tail-fin`,
      `${title} canted tail fin`,
      'A canted stabilizer sits on the aft engine nacelle in flight. Its root hinge folds it against the calf during leg deployment.',
      fin,
      'armor',
      location,
    );
    const finMesh = panel(
      finArmor,
      [
        [0, -0.3],
        [0.91, 0],
        [1.17, 0.95],
        [0, 0.73],
      ],
      0.08,
      C.white,
    );
    finMesh.rotation.z = -Math.PI / 2;
    const stripe = panel(
      finArmor,
      [
        [0.78, -0.03],
        [0.92, 0],
        [1.17, 0.95],
        [1.01, 0.91],
      ],
      0.025,
      C.red,
      [s * 0.061, 0, 0],
    );
    stripe.rotation.z = -Math.PI / 2;
  }
  const footBounds = new THREE.Box3();
  function pose(t: number) {
    root.position.y = 0;
    t = THREE.MathUtils.clamp(t, 0, 1);
    hip.position.y = blend(0, 0.65, 0.64, t);
    torso.position.y = blend(0.25, 0.4, 1.2, t);
    torso.rotation.x = blend(0, -0.12, -Math.PI / 2, t);
    bones['nose-slide'].position.z = blend(-1.2, -1.12, 0.14, t);
    const headDeploy = smooth((t - 0.72) / 0.24);
    bones['head-lift'].position.set(
      0,
      THREE.MathUtils.lerp(-0.39, 0.08, headDeploy),
      THREE.MathUtils.lerp(0.98, 1.7, headDeploy),
    );
    bones['head-lift'].rotation.x = -torso.rotation.x;
    bones['head-hatch'].position.z = 0.88 + 1.05 * smooth((t - 0.55) / 0.2);
    bones['gun-extension'].position.y = blend(-0.03, -0.26, -0.4, t);
    bones['gun-extension'].rotation.x = blend(Math.PI, 0, 0, t);
    for (const s of [-1, 1]) {
      const side = s === 1 ? 'starboard' : 'port';
      const shoulder = bones[`${side}-shoulder`];
      shoulder.position.x = s * blend(1.15, 1.69, 1.5, t);
      shoulder.position.z = blend(-0.65, -0.55, 0.46, t);
      shoulder.rotation.set(
        blend(-Math.PI / 2, -0.75, Math.PI / 2 + 0.1, t),
        0,
        s * blend(0, 0.2, 0.16, t),
      );
      bones[`${side}-elbow`].rotation.x = blend(0, 2.1, -0.28, t);
      bones[`${side}-wrist`].position.y = blend(-0.89, -1.11, -1.14, t);
      const wing = bones[`${side}-wing`];
      wing.rotation.set(
        -torso.rotation.x + blend(0, 0, 0.55, t),
        s * blend(0, 0.03, -0.6, t),
        s * blend(0, 0, -0.9, t),
      );
      wing.position.y = blend(0.12, 0.13, -1.03, t);
      bones[`${side}-hip`].position.x = s * blend(0.77, 0.9, 0.82, t);
      bones[`${side}-hip`].rotation.set(
        blend(-Math.PI / 2, 0.92, -0.05, t),
        0,
        s * blend(0, 0.08, 0.075, t),
      );
      bones[`${side}-knee`].rotation.x = blend(0, -1.66, 0.13, t);
      bones[`${side}-ankle`].rotation.x = blend(Math.PI / 2, 0.74, -0.08, t);
      bones[`${side}-knee-piston`].position.y = blend(0, -0.26, -0.02, t);
      bones[`${side}-tail-fin`].rotation.set(
        blend(0, 0.4, Math.PI / 2, t),
        s * blend(0.18, 0, 0, t),
        0,
      );
      bones[`${side}-nozzle`].rotation.x = blend(0, -0.18, -0.3, t);
    }
    root.updateMatrixWorld(true);
    // Flight hovers above the technical grid; deployed feet settle onto it.
    const lowestFoot = Math.min(
      footBounds.setFromObject(objects.get('port-foot')!).min.y,
      footBounds.setFromObject(objects.get('starboard-foot')!).min.y,
    );
    root.position.y =
      THREE.MathUtils.lerp(-0.66, -3.34, smooth(t * 2)) - lowestFoot;
    root.updateMatrixWorld(true);
  }
  function style(
    anatomy: boolean,
    systems: Set<SystemId>,
    selected: string | null,
    opacity: number,
  ) {
    for (const g of objects.values())
      g.visible =
        g.userData.system === 'armor' ||
        (anatomy && systems.has(g.userData.system));
    for (const m of meshes) {
      const mat = m.material as THREE.MeshStandardMaterial;
      const armor = m.userData.system === 'armor';
      const chosen = m.userData.partId === selected;
      mat.transparent = anatomy && armor;
      mat.opacity = anatomy && armor ? opacity : 1;
      mat.depthWrite = !(anatomy && armor);
      mat.emissive.set(chosen ? '#eb593d' : '#000000');
      mat.emissiveIntensity = chosen ? 0.32 : 0;
      for (const edge of m.children)
        if (edge.userData.outline) {
          const lm = (edge as THREE.LineSegments)
            .material as THREE.LineBasicMaterial;
          lm.color.set(chosen ? '#e63e31' : '#25333e');
          lm.opacity = chosen ? 0.9 : anatomy && armor ? 0.14 : 0.34;
        }
    }
  }
  pose(0);
  return {
    root,
    bones,
    parts,
    objects,
    meshes,
    pose,
    style,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
