import { unzipSync, strFromU8 } from 'fflate';
import type { PlateInfo, WorkerRequest, WorkerResponse } from '../types';
import { parseGcodeText } from '../utils/gcodeParser';

const ctx: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope;

function post(msg: WorkerResponse, transfer?: Transferable[]) {
  if (transfer) {
    ctx.postMessage(msg, transfer);
  } else {
    ctx.postMessage(msg);
  }
}

function isZipBuffer(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

function formatPlateLabel(path: string): string {
  const m = path.match(/plate_(\d+)\.gcode$/i);
  if (m) return `第 ${m[1]} 盘 (${path.split('/').pop()})`;
  return path.split('/').pop() ?? path;
}

ctx.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  if (req.type !== 'loadFile') return;

  try {
    const bytes = new Uint8Array(req.buffer);
    let gcodeText = '';
    let plates: PlateInfo[] = [];
    let selectedPlateName: string | null = null;

    if (req.fileName.toLowerCase().endsWith('.3mf') || isZipBuffer(bytes)) {
      post({ type: 'progress', stage: '正在解压 .gcode.3mf 文件...', percent: 10 });
      const entries = unzipSync(bytes, {
        filter: (file) => file.name.toLowerCase().endsWith('.gcode'),
      });

      const paths = Object.keys(entries).sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      );

      if (paths.length === 0) {
        post({
          type: 'error',
          message:
            '该 3MF 文件中未找到切片 G-code（Metadata/plate_*.gcode）。请在 Bambu Studio 中先切片并导出为 .gcode.3mf 文件。',
        });
        return;
      }

      plates = paths.map((p) => ({
        name: formatPlateLabel(p),
        path: p,
        size: entries[p].byteLength,
      }));

      const targetPath =
        req.platePath && entries[req.platePath] ? req.platePath : paths[0];
      selectedPlateName = formatPlateLabel(targetPath);

      post({ type: 'progress', stage: '正在解码 G-code 文本...', percent: 20 });
      gcodeText = strFromU8(entries[targetPath]);
    } else {
      post({ type: 'progress', stage: '正在读取 G-code 文件...', percent: 15 });
      gcodeText = strFromU8(bytes);
    }

    post({ type: 'progress', stage: '正在解析路径并生成 3D 实体...', percent: 25 });
    const parsed = parseGcodeText(gcodeText, (pct) => {
      post({
        type: 'progress',
        stage: '正在解析路径并生成 3D 实体...',
        percent: 25 + Math.round(pct * 0.72),
      });
    });

    const transfer: Transferable[] = [
      parsed.modelMesh.positions.buffer,
      parsed.modelMesh.normals.buffer,
      parsed.modelMesh.cumulativeE.buffer,
      parsed.modelMesh.indices.buffer,
      parsed.supportMesh.positions.buffer,
      parsed.supportMesh.normals.buffer,
      parsed.supportMesh.cumulativeE.buffer,
      parsed.supportMesh.indices.buffer,
    ];

    post(
      {
        type: 'result',
        payload: {
          fileName: req.fileName,
          plateName: selectedPlateName,
          plates,
          stats: parsed.stats,
          modelMesh: parsed.modelMesh,
          supportMesh: parsed.supportMesh,
        },
      },
      transfer
    );
  } catch (err) {
    post({
      type: 'error',
      message: err instanceof Error ? `解析失败：${err.message}` : '文件解析失败，请确认格式是否正确。',
    });
  }
};
