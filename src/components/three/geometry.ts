import * as THREE from "three";

// Procedural geometry for the headphones. Every curved part is a profile swept along a planar path,
// so proportions stay exact and faces/normals are consistent (outward-facing, smooth across seams).

/** Superellipse point: e = 2 is an ellipse, higher values tend to a rounded rectangle */
export function superellipse(phi: number, e: number): [number, number] {
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  const k = 2 / e;
  return [Math.sign(c) * Math.abs(c) ** k, Math.sign(s) * Math.abs(s) ** k];
}

type PlanarPath = (u: number) => THREE.Vector2;
/** Cross-section at path position u (0…1) and profile angle phi → offsets along N (in-plane) and B (+Z) */
type Section = (u: number, phi: number) => [number, number];

/**
 * Sweeps a closed profile along a path drawn in the XY plane.
 * Frame: T = path tangent, N = Z × T (in-plane), B = +Z. Paths must run so that N points "outward"
 * for the part (clockwise for rings and forks, right → left for the headband).
 */
export function sweepPlanar(opts: {
  path: PlanarPath;
  segments: number;
  profileSegments: number;
  closed?: boolean;
  section: Section;
}) {
  const { path, segments, profileSegments: m, closed = false, section } = opts;
  const n = segments;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const eps = 1e-4;
  let arc = 0;
  let prev = path(0);

  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const p = path(u);
    arc += p.distanceTo(prev);
    prev = p;
    const ua = closed ? (u - eps + 1) % 1 : Math.max(0, u - eps);
    const ub = closed ? (u + eps) % 1 : Math.min(1, u + eps);
    const t = path(ub).sub(path(ua)).normalize();
    const nx = -t.y; // N = Z × T
    const ny = t.x;
    for (let j = 0; j <= m; j++) {
      const phi = (j / m) * Math.PI * 2;
      const [on, ob] = section(u, phi);
      positions.push(p.x + nx * on, p.y + ny * on, ob);
      uvs.push(arc, j / m);
    }
  }

  const row = m + 1;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const a = i * row + j;
      const b = (i + 1) * row + j;
      const c = (i + 1) * row + j + 1;
      const d = i * row + j + 1;
      indices.push(a, d, b, b, d, c);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();

  // Seams are duplicated for UVs: average their normals so no crease shows.
  const normal = g.getAttribute("normal") as THREE.BufferAttribute;
  const avg = (a: number, b: number) => {
    const x = normal.getX(a) + normal.getX(b);
    const y = normal.getY(a) + normal.getY(b);
    const z = normal.getZ(a) + normal.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    normal.setXYZ(a, x / l, y / l, z / l);
    normal.setXYZ(b, x / l, y / l, z / l);
  };
  for (let i = 0; i <= n; i++) avg(i * row, i * row + m);
  if (closed) for (let j = 0; j <= m; j++) avg(j, n * row + j);
  normal.needsUpdate = true;
  return g;
}

/** Oval path (clockwise, so N points outward) */
export const ovalPath =
  (rx: number, ry: number, e = 2.2): PlanarPath =>
  (u) => {
    const [x, y] = superellipse(-u * Math.PI * 2, e);
    return new THREE.Vector2(x * rx, y * ry);
  };

/** Half oval over the top, from the back pivot to the front pivot (clockwise) */
export const forkPath =
  (rx: number, ry: number): PlanarPath =>
  (u) => {
    const a = Math.PI * (1 - u);
    return new THREE.Vector2(Math.cos(a) * rx, Math.sin(a) * ry);
  };

/** Shell of an oval cup: lathe profile [r (0…1), z] revolved, then scaled to the oval */
export function ovalLathe(profile: Array<[number, number]>, rx: number, ry: number, segments = 96) {
  const g = new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), segments);
  g.rotateX(Math.PI / 2); // lathe axis Y → cup axis Z
  g.scale(rx, ry, 1); // applyMatrix4 keeps normals correct under non-uniform scale
  return g;
}

/** Flat oval disc facing +Z */
export function ovalDisc(rx: number, ry: number, segments = 72) {
  const g = new THREE.CircleGeometry(1, segments);
  g.scale(rx, ry, 1);
  return g;
}

// ---------------------------------------------------------------------------------------------
// Headband: a flattened arch. Ends are vertical so the sliders enter them straight.

export const BAND = { halfSpan: 1.12, baseY: 0.5, rise: 1.16, exponent: 2.7 };

export const bandPath: PlanarPath = (u) => {
  const t = u * Math.PI;
  const [x, y] = superellipse(t, BAND.exponent);
  return new THREE.Vector2(x * BAND.halfSpan, BAND.baseY + Math.abs(y) * BAND.rise);
};

/** Smooth 0→1→0 taper for parts that close on themselves at their ends */
export const taper = (u: number, edge = 0.12) => {
  const a = THREE.MathUtils.smoothstep(u, 0, edge);
  const b = THREE.MathUtils.smoothstep(1 - u, 0, edge);
  return Math.sqrt(Math.min(a, b));
};
