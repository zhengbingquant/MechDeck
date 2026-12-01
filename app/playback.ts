export function advancePlayback(
  current: number,
  target: number,
  delta: number,
  speed: number,
  paused: boolean,
) {
  if (paused) return current;
  const difference = target - current;
  const step = Math.min(
    Math.abs(difference),
    (Math.max(0, delta) * Math.max(0, speed)) / 8,
  );
  return Math.max(0, Math.min(1, current + Math.sign(difference) * step));
}

export const TRANSFORMATION_STAGES = [
  { end: 0.065, label: 'Unlock fairings & extend shoulder carriages' },
  { end: 0.25, label: 'Swing hip trunnions & extend intake struts' },
  { end: 0.49, label: 'Bend knees, level nozzles & deploy arms' },
  { end: 0.62, label: 'Release dorsal locks & fold tail fins' },
  { end: 0.8, label: 'Lift chest pivot & sweep wings aft' },
  { end: 0.91, label: 'Close chest fairings & lock backpack' },
  { end: 1, label: 'Raise sensor turret & engage joint locks' },
];

export function transformationStage(progress: number) {
  return (
    TRANSFORMATION_STAGES.find((stage) => progress <= stage.end)?.label ??
    TRANSFORMATION_STAGES.at(-1)!.label
  );
}
