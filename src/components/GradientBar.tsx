import { useEffect, useRef } from 'react';
import type { GradientSettings } from '../types';
import { buildGradientLut, sampleCycleColor } from '../utils/color';

interface GradientBarProps {
  totalMeters: number;
  settings: GradientSettings;
}

export function GradientBar({ totalMeters, settings }: GradientBarProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const safeCycle = Math.max(0.05, settings.cycleMeters);
  const hasModel = totalMeters > 0.001;
  const displayMaxMeters = hasModel ? totalMeters : safeCycle * 2;
  const totalCycles = hasModel ? totalMeters / safeCycle : 0;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.floor(rect.width * dpr));
    const height = Math.max(1, Math.floor(rect.height * dpr));

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const lut = buildGradientLut(settings.colorA, settings.colorB, 256);
    const img = ctx.createImageData(width, height);
    const data = img.data;

    for (let x = 0; x < width; x++) {
      const m = (x / Math.max(1, width - 1)) * displayMaxMeters;
      const [r, g, b] = sampleCycleColor(lut, m, safeCycle, settings.offsetMeters);
      for (let y = 0; y < height; y++) {
        const idx = (y * width + x) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [displayMaxMeters, safeCycle, settings.colorA, settings.colorB, settings.offsetMeters]);

  // Compute clean cycle tick markers (1圈, 2圈, ...)
  const maxFullCycles = Math.floor(displayMaxMeters / safeCycle);
  const labelStep = maxFullCycles > 10 ? Math.ceil(maxFullCycles / 8) : 1;
  const ticks: { cycle: number; meters: number; pct: number }[] = [];
  for (let c = 1; c <= maxFullCycles; c++) {
    const m = c * safeCycle;
    const pct = (m / displayMaxMeters) * 100;
    if (pct > 3 && pct < 97) {
      ticks.push({ cycle: c, meters: m, pct });
    }
  }

  return (
    <div className="gradient-bar-panel">
      <div className="gradient-bar-header">
        <div className="gradient-bar-title">
          <span>渐变循环色带</span>
          {hasModel ? (
            <span className={`cycle-badge ${totalCycles < 1 ? 'cycle-badge-warn' : ''}`}>
              {totalCycles < 1
                ? `共 ${totalCycles.toFixed(2)} 圈（未满 1 轮）`
                : `共 ${totalCycles.toFixed(2)} 圈`}
            </span>
          ) : (
            <span className="cycle-badge">示例（2 圈预览）</span>
          )}
        </div>
        <div className="gradient-bar-range">
          <span>0 m</span>
          <span className="muted">→</span>
          <span>{displayMaxMeters.toFixed(2)} m</span>
        </div>
      </div>

      <div className="gradient-bar-track-wrap">
        <canvas ref={canvasRef} className="gradient-bar-canvas" />
        {ticks.map((t) => (
          <div
            key={t.cycle}
            className="gradient-bar-tick"
            style={{ left: `${t.pct}%` }}
          >
            <div className="gradient-bar-tick-line" />
            {t.cycle % labelStep === 0 && (
              <div className="gradient-bar-tick-label">
                {t.cycle}圈 ({t.meters % 1 === 0 ? t.meters : t.meters.toFixed(1)}m)
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
