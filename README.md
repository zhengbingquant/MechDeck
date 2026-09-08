# Variable Fighter Anatomy

A single-page React + Three.js / React Three Fiber app. All mecha geometry is built from parametric primitives in `app/mecha.ts`; there are no external models, API keys, remote fonts, or runtime services.

The user-requested VF-1J label is used for this original procedural study. The geometry is illustrative, not an official replica or an engineering specification.

## Run

Requires Node.js 22.13+ (Node 24 recommended).

```sh
npm install
npm run dev
```

## Build and deploy

```sh
npm run build
npm run start
```

Deploy `dist/` to any static host. Vercel configuration is included; select Vite, build with `npm run build`, and serve `dist`. No environment variables are required.

## Explore

- Drag to orbit, scroll/pinch to zoom, and right-drag/two-finger drag to pan.
- Choose Fighter, GERWALK, or Battroid, or scrub the transformation slider.
- Toggle Anatomy view and independently show/hide eight internal systems.
- Click a part to inspect it. Search its name to select it and focus the camera. Selecting an internal component reveals its system automatically.
- Front view, top view, and reset-camera controls sit above the model.
- Mobile controls occupy their own section below the 3D viewport. System and inspection panels expand below them instead of covering the model.

## Implementation

- `app/mecha.ts`: persistent `THREE.Bone` hierarchy; one mesh assembly for all configurations, staged head-hatch opening, nose and wrist slides, knee piston travel, wing folding, attached gun cradle, and grounded foot placement.
- `app/Scene.tsx`: Three.js lighting, orbit controls, camera focus, selection outlines, raycast visibility filtering, and animated rig playback.
- `app/App.tsx`: search, modes, systems, and inspection interface.
- `app/globals.css`: responsive layout and technical-manual theme.

The standard Sites starter's installed UI components are retained and reused. The delivered app uses the static Vite entry point `index.html`.

## Validation

```sh
npm run test:rig
node scripts/check-render.mjs
npm run build
```

The rig checks verify unique searchable components, all eight system visibility filters, finite and continuous transforms, constant geometry/parent identities through 201 intermediate poses, grounded feet, mirrored tail fins, backpack placement, and camera-focus bounds. These checks do not replace browser/device interaction testing. A WebGL-capable browser is required.
