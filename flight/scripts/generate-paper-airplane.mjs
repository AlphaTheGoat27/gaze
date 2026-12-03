// Generates public/models/paper-airplane.glb: a low-poly paper dart (two wing panels and a keel fold).
// Run with: pnpm --filter @gaze/flight generate:model
// Axes follow glTF: +Y up, the nose points along +Z, the wings span X. One unit is roughly one metre.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const NOSE = [0, 0, 1.4];
const FOLD = [0, -0.2, -0.9];
const LEFT = [-0.75, 0.12, -0.9];
const RIGHT = [0.75, 0.12, -0.9];
const KEEL = [0, -0.5, -0.6];

// Each triangle is listed counter-clockwise when seen from above (or from the side for the keel).
const triangles = [
  [NOSE, LEFT, FOLD],
  [NOSE, FOLD, RIGHT],
  [NOSE, FOLD, KEEL],
];

function normal(a, b, c) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const len = Math.hypot(...n) || 1;
  return n.map((x) => x / len);
}

const positions = [];
const normals = [];
for (const [a, b, c] of triangles) {
  const n = normal(a, b, c);
  for (const p of [a, b, c]) {
    positions.push(...p);
    normals.push(...n);
  }
}

const posBuf = Buffer.from(new Float32Array(positions).buffer);
const nrmBuf = Buffer.from(new Float32Array(normals).buffer);
const bin = Buffer.concat([posBuf, nrmBuf]);

const min = [Infinity, Infinity, Infinity];
const max = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < positions.length; i += 3) {
  for (let k = 0; k < 3; k++) {
    min[k] = Math.min(min[k], positions[i + k]);
    max[k] = Math.max(max[k], positions[i + k]);
  }
}

const gltf = {
  asset: { version: "2.0", generator: "gaze flight generate-paper-airplane.mjs" },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0, name: "PaperAirplane" }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, material: 0 }] }],
  materials: [
    {
      name: "Paper",
      doubleSided: true,
      pbrMetallicRoughness: { baseColorFactor: [0.96, 0.95, 0.9, 1], metallicFactor: 0, roughnessFactor: 0.95 },
    },
  ],
  accessors: [
    { bufferView: 0, componentType: 5126, count: positions.length / 3, type: "VEC3", min, max },
    { bufferView: 1, componentType: 5126, count: normals.length / 3, type: "VEC3" },
  ],
  bufferViews: [
    { buffer: 0, byteOffset: 0, byteLength: posBuf.length, target: 34962 },
    { buffer: 0, byteOffset: posBuf.length, byteLength: nrmBuf.length, target: 34962 },
  ],
  buffers: [{ byteLength: bin.length }],
};

const pad = (buf, byte) => {
  const extra = (4 - (buf.length % 4)) % 4;
  return extra ? Buffer.concat([buf, Buffer.alloc(extra, byte)]) : buf;
};
const json = pad(Buffer.from(JSON.stringify(gltf), "utf8"), 0x20);
const binPadded = pad(bin, 0);
const total = 12 + 8 + json.length + 8 + binPadded.length;

const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0); // "glTF"
header.writeUInt32LE(2, 4);
header.writeUInt32LE(total, 8);
const jsonHead = Buffer.alloc(8);
jsonHead.writeUInt32LE(json.length, 0);
jsonHead.writeUInt32LE(0x4e4f534a, 4); // "JSON"
const binHead = Buffer.alloc(8);
binHead.writeUInt32LE(binPadded.length, 0);
binHead.writeUInt32LE(0x004e4942, 4); // "BIN\0"

const out = path.join(process.cwd(), "public", "models", "paper-airplane.glb");
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, Buffer.concat([header, jsonHead, json, binHead, binPadded]));
console.log(`Wrote ${out} (${total} bytes)`);
