import { BufferGeometry, Float32BufferAttribute } from './vendor/renderer.js';

// Sample a horizontally convex silhouette as rows of vertices. This lets narrow ribs
// and the optical cover carry smooth surface normals without a flat triangulated cap.
export function formedSurface(contour, height, { columns = 48, rows = 36 } = {}) {
  const ys = contour.map((point) => point.y);
  const y0 = Math.min(...ys), y1 = Math.max(...ys);
  const xyz = [], uv = [], tris = [];
  for (let row = 0; row <= rows; row++) {
    const v = row / rows;
    const y = y0 + .012 + (y1 - y0 - .024) * v;
    const crossings = [];
    for (let n = 0; n < contour.length; n++) {
      const a = contour[n], b = contour[(n + 1) % contour.length];
      if ((a.y > y) === (b.y > y)) continue;
      crossings.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
    }
    const left = Math.min(...crossings), right = Math.max(...crossings);
    for (let col = 0; col <= columns; col++) {
      const u = col / columns;
      const x = left + (right - left) * u;
      xyz.push(x, y, height(x, y, u, v));
      uv.push(u, v);
      if (row === rows || col === columns) continue;
      const i = row * (columns + 1) + col;
      tris.push(i, i + 1, i + columns + 1, i + 1, i + columns + 2, i + columns + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setIndex(tris);
  geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}
