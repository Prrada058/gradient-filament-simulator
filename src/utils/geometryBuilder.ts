import type { MeshBufferData } from '../types';

// 6-sided flat-top rounded stadium/capsule profile (similar to Bambu Studio / OrcaSlicer)
// Clockwise around the ring when looking along +T:
// 0: Top-Right, 1: Mid-Right, 2: Bot-Right, 3: Bot-Left, 4: Mid-Left, 5: Top-Left
const RING_VERTS = 6;
const SEG_INDICES = RING_VERTS * 6; // 6 quads * 2 tris * 3 indices = 36

const PROFILE_R = [0.64, 1.0, 0.64, -0.64, -1.0, -0.64];
const PROFILE_U = [1.0, 0.0, -1.0, -1.0, 0.0, 1.0];
const NORMAL_R = [0.34, 1.0, 0.34, -0.34, -1.0, -0.34];
const NORMAL_U = [0.94, 0.0, -0.94, -0.94, 0.0, 0.94];

/**
 * Compact 6-sided Bambu-style stadium tube builder using flat growable typed arrays.
 * Converts G-code coordinates (X, Y, Z-up) into Three.js right-handed space (X, Z-up, -Y).
 * Shares cross-section rings along smooth polylines for high performance on 500k+ line files.
 */
export class ExtrusionMeshBuilder {
  private positions: Float32Array;
  private normals: Float32Array;
  private cumulativeE: Float32Array;
  private indices: Uint32Array;

  private vertexCount = 0;
  private indexCount = 0;
  public segmentCount = 0;

  // Previous ring continuity tracking
  private hasPrev = false;
  private prevEndX = 0;
  private prevEndY = 0;
  private prevEndZ = 0;
  private prevDirX = 0;
  private prevDirY = 0;
  private prevRingStart = 0;

  constructor(initialVertices = 24576, initialIndices = 98304) {
    this.positions = new Float32Array(initialVertices * 3);
    this.normals = new Float32Array(initialVertices * 3);
    this.cumulativeE = new Float32Array(initialVertices);
    this.indices = new Uint32Array(initialIndices);
  }

  public breakChain(): void {
    this.hasPrev = false;
  }

  private ensureVertexCapacity(additional: number): void {
    const needed = this.vertexCount + additional;
    if (needed <= this.cumulativeE.length) return;
    let newCap = this.cumulativeE.length;
    while (newCap < needed) newCap *= 2;

    const nextPos = new Float32Array(newCap * 3);
    nextPos.set(this.positions.subarray(0, this.vertexCount * 3));
    this.positions = nextPos;

    const nextNorm = new Float32Array(newCap * 3);
    nextNorm.set(this.normals.subarray(0, this.vertexCount * 3));
    this.normals = nextNorm;

    const nextE = new Float32Array(newCap);
    nextE.set(this.cumulativeE.subarray(0, this.vertexCount));
    this.cumulativeE = nextE;
  }

  private ensureIndexCapacity(additional: number): void {
    const needed = this.indexCount + additional;
    if (needed <= this.indices.length) return;
    let newCap = this.indices.length;
    while (newCap < needed) newCap *= 2;

    const nextIdx = new Uint32Array(newCap);
    nextIdx.set(this.indices.subarray(0, this.indexCount));
    this.indices = nextIdx;
  }

  private emitRing(
    gx: number,
    gy: number,
    gz: number,
    tx: number,
    ty: number,
    hw: number,
    hh: number,
    eMeters: number
  ): number {
    this.ensureVertexCapacity(RING_VERTS);
    const base = this.vertexCount;
    const p = this.positions;
    const n = this.normals;
    const ce = this.cumulativeE;

    // Three.js position: (gx, gz, -gy)
    // Forward tangent T = (tx, 0, -ty), Up U = (0, 1, 0), Right R = T x U = (ty, 0, tx)
    const px = gx;
    const py = gz;
    const pz = -gy;
    const rx = ty;
    const rz = tx;

    let o = base * 3;
    for (let i = 0; i < RING_VERTS; i++) {
      const pr = PROFILE_R[i] * hw;
      const pu = PROFILE_U[i] * hh;
      p[o] = px + rx * pr;
      p[o + 1] = py + pu;
      p[o + 2] = pz + rz * pr;

      const nr = NORMAL_R[i];
      n[o] = rx * nr;
      n[o + 1] = NORMAL_U[i];
      n[o + 2] = rz * nr;

      ce[base + i] = eMeters;
      o += 3;
    }

    this.vertexCount += RING_VERTS;
    return base;
  }

  public addSegment(
    x0: number,
    y0: number,
    z0: number,
    e0Meters: number,
    x1: number,
    y1: number,
    z1: number,
    e1Meters: number,
    lineWidth: number,
    layerHeight: number
  ): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 0.002) return;

    const tx = dx / len;
    const ty = dy / len;
    // Slightly oversized height to visually seal stacked layers while preserving crisp bead grooves
    const hw = lineWidth * 0.51;
    const hh = layerHeight * 0.53;

    let startRing: number;
    const connected =
      this.hasPrev &&
      Math.abs(x0 - this.prevEndX) < 0.02 &&
      Math.abs(y0 - this.prevEndY) < 0.02 &&
      Math.abs(z0 - this.prevEndZ) < 0.02 &&
      tx * this.prevDirX + ty * this.prevDirY > 0.55;

    if (connected) {
      startRing = this.prevRingStart;
    } else {
      startRing = this.emitRing(x0, y0, z0, tx, ty, hw, hh, e0Meters);
    }

    const endRing = this.emitRing(x1, y1, z1, tx, ty, hw, hh, e1Meters);

    this.ensureIndexCapacity(SEG_INDICES);
    const idx = this.indices;
    let k = this.indexCount;
    for (let i = 0; i < RING_VERTS; i++) {
      const j = i === RING_VERTS - 1 ? 0 : i + 1;
      const a0 = startRing + i;
      const a1 = startRing + j;
      const b0 = endRing + i;
      const b1 = endRing + j;
      // Outward CCW winding verified for (X, Z, -Y) right-handed space
      idx[k++] = a0;
      idx[k++] = a1;
      idx[k++] = b1;
      idx[k++] = a0;
      idx[k++] = b1;
      idx[k++] = b0;
    }
    this.indexCount = k;
    this.segmentCount++;

    this.hasPrev = true;
    this.prevEndX = x1;
    this.prevEndY = y1;
    this.prevEndZ = z1;
    this.prevDirX = tx;
    this.prevDirY = ty;
    this.prevRingStart = endRing;
  }

  public finalize(): MeshBufferData {
    return {
      positions: this.positions.slice(0, this.vertexCount * 3),
      normals: this.normals.slice(0, this.vertexCount * 3),
      cumulativeE: this.cumulativeE.slice(0, this.vertexCount),
      indices: this.indices.slice(0, this.indexCount),
    };
  }
}
