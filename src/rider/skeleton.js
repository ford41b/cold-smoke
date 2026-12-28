// Rest pose of the rider, in board space: +z nose, +y up, +x the rider's left.
// Regular stance: chest faces -x (the toe side), left foot forward.
export const BONES = ['pelvis', 'chest', 'head', 'uarmF', 'farmF', 'handF', 'uarmR', 'farmR', 'handR', 'thighF', 'shinF', 'footF', 'thighR', 'shinR', 'footR'];
export const J = {
  pelvis: [0.02, 0.90, 0], chest: [0.015, 1.10, 0], neck: [-0.005, 1.445, 0], head: [-0.02, 1.52, 0], crown: [-0.02, 1.78, 0],
  shF: [0.01, 1.375, 0.185], elF: [0.02, 1.135, 0.355], wrF: [-0.05, 0.915, 0.475], tipF: [-0.085, 0.80, 0.525],
  shR: [0.01, 1.375, -0.185], elR: [0.02, 1.135, -0.355], wrR: [-0.05, 0.915, -0.475], tipR: [-0.085, 0.80, -0.525],
  hipF: [0.015, 0.875, 0.10], knF: [-0.10, 0.50, 0.215], anF: [0.005, 0.115, 0.255], toF: [-0.15, 0.06, 0.275],
  hipR: [0.015, 0.875, -0.10], knR: [-0.10, 0.50, -0.215], anR: [0.005, 0.115, -0.255], toR: [-0.15, 0.06, -0.275],
};
export const SEGS = { pelvis: ['pelvis', 'chest'], chest: ['chest', 'neck'], head: ['head', 'crown'], uarmF: ['shF', 'elF'], farmF: ['elF', 'wrF'], handF: ['wrF', 'tipF'], uarmR: ['shR', 'elR'], farmR: ['elR', 'wrR'], handR: ['wrR', 'tipR'], thighF: ['hipF', 'knF'], shinF: ['knF', 'anF'], footF: ['anF', 'toF'], thighR: ['hipR', 'knR'], shinR: ['knR', 'anR'], footR: ['anR', 'toR'] };
export const len = (a, b) => Math.hypot(J[a][0] - J[b][0], J[a][1] - J[b][1], J[a][2] - J[b][2]);
