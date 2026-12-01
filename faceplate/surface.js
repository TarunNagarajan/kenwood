import { BufferGeometry, CanvasTexture, Float32BufferAttribute, RepeatWrapping } from './vendor/renderer.js';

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

// A single-channel profile measured in millimetres. Long polishing marks belong
// to the metal, while the cast and molded parts have a much smaller isotropic grain.
export function finishMap(type) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(canvas.width, canvas.height);
  let seed = type === 'satin' ? 0x37291 : 0x30f65;
  const random = () => {
    seed = (Math.imul(1664525,seed)+1013904223)>>>0;
    return seed/4294967296;
  };
  for (let y=0; y<canvas.height; y++) {
    const striation=(random()-.5)*.07;
    for (let x=0; x<canvas.width; x++) {
      const grain=(random()-.5)*.12;
      const orangePeel=.024*(Math.sin(x*.151+y*.244)+Math.cos(x*.18-y*.142));
      const polish=type === 'satin' ? .04*Math.cos(x*.003+y*.081)+striation : 0;
      const value=Math.floor((.77+grain+orangePeel+polish)*255);
      const i=(y*canvas.width+x)*4;
      image.data[i]=image.data[i+1]=image.data[i+2]=value;
      image.data[i+3]=255;
    }
  }
  ctx.putImageData(image,0,0);
  const texture=new CanvasTexture(canvas);
  texture.wrapS=texture.wrapT=RepeatWrapping;
  texture.repeat.set(type === 'satin' ? 1/24 : 1/13,1/10);
  return texture;
}
