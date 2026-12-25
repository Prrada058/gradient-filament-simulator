export type ViewportBgMode = 'bambu' | 'dark' | 'light';

export interface GradientSettings {
  colorA: string;
  colorB: string;
  cycleMeters: number;
  offsetMeters: number;
  showSupport: boolean;
  bgMode: ViewportBgMode;
}

export interface GradientPreset {
  id: string;
  name: string;
  colorA: string;
  colorB: string;
  cycleMeters: number;
}

export interface MeshBufferData {
  positions: Float32Array;
  normals: Float32Array;
  cumulativeE: Float32Array;
  indices: Uint32Array;
}

export interface BoundingBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface GcodeStats {
  totalLengthMm: number;
  headerLengthMm: number | null;
  weightGrams: number | null;
  layerCount: number;
  bounds: BoundingBox;
  modelSegments: number;
  supportSegments: number;
  hasFeatureTags: boolean;
  slicer: string | null;
}

export interface PlateInfo {
  name: string;
  path: string;
  size: number;
}

export interface ParsedModelResult {
  fileName: string;
  plateName: string | null;
  plates: PlateInfo[];
  stats: GcodeStats;
  modelMesh: MeshBufferData;
  supportMesh: MeshBufferData;
}

export type WorkerRequest =
  | {
      type: 'loadFile';
      fileName: string;
      buffer: ArrayBuffer;
      platePath?: string;
    };

export type WorkerResponse =
  | {
      type: 'progress';
      stage: string;
      percent: number;
    }
  | {
      type: 'result';
      payload: ParsedModelResult;
    }
  | {
      type: 'error';
      message: string;
    };
