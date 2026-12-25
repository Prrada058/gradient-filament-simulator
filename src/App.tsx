import { useCallback, useEffect, useRef, useState } from 'react';
import { UploadCloud } from 'lucide-react';
import type {
  GradientPreset,
  GradientSettings,
  ParsedModelResult,
  ViewportBgMode,
  WorkerResponse,
} from './types';
import {
  loadPresets,
  loadSettings,
  savePresets,
  saveSettings,
} from './utils/storage';
import { ControlPanel } from './components/ControlPanel';
import { GcodeViewport } from './components/GcodeViewport';
import { GradientBar } from './components/GradientBar';

export default function App() {
  const [settings, setSettings] = useState<GradientSettings>(() => loadSettings());
  const [presets, setPresets] = useState<GradientPreset[]>(() => loadPresets());
  const [model, setModel] = useState<ParsedModelResult | null>(null);
  const [selectedPlatePath, setSelectedPlatePath] = useState<string | null>(null);

  const [loading, setLoading] = useState<{ stage: string; percent: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const currentFileRef = useRef<File | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const dragDepthRef = useRef(0);

  // Persist settings & presets in localStorage
  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    savePresets(presets);
  }, [presets]);

  // Spawn worker cleanly
  const parseFileInWorker = useCallback(async (file: File, platePath?: string) => {
    setErrorMsg(null);
    setLoading({ stage: '正在读取文件...', percent: 5 });

    // Terminate previous worker if still running
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }

    const worker = new Worker(new URL('./workers/parseWorker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const msg = e.data;
      if (msg.type === 'progress') {
        setLoading({ stage: msg.stage, percent: msg.percent });
      } else if (msg.type === 'result') {
        setModel(msg.payload);
        setSelectedPlatePath(
          platePath ?? msg.payload.plates[0]?.path ?? null
        );
        setLoading(null);
        worker.terminate();
        workerRef.current = null;
      } else if (msg.type === 'error') {
        setErrorMsg(msg.message);
        setLoading(null);
        worker.terminate();
        workerRef.current = null;
      }
    };

    worker.onerror = (ev) => {
      setErrorMsg(`后台解析出错：${ev.message || '未知错误'}`);
      setLoading(null);
      worker.terminate();
      workerRef.current = null;
    };

    try {
      const buffer = await file.arrayBuffer();
      worker.postMessage(
        {
          type: 'loadFile',
          fileName: file.name,
          buffer,
          platePath,
        },
        [buffer]
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '无法读取所选文件');
      setLoading(null);
    }
  }, []);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
    };
  }, []);

  const handleFileSelected = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      const lower = file.name.toLowerCase();
      if (
        !lower.endsWith('.3mf') &&
        !lower.endsWith('.gcode') &&
        !lower.endsWith('.gco') &&
        !lower.endsWith('.g')
      ) {
        setErrorMsg('仅支持 .gcode.3mf、.gcode、.gco、.g 格式文件');
        return;
      }
      currentFileRef.current = file;
      parseFileInWorker(file);
    },
    [parseFileInWorker]
  );

  const handleSelectPlate = useCallback(
    (platePath: string) => {
      setSelectedPlatePath(platePath);
      if (currentFileRef.current) {
        parseFileInWorker(currentFileRef.current, platePath);
      }
    },
    [parseFileInWorker]
  );

  const handleChangeSettings = useCallback((patch: Partial<GradientSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSwapColors = useCallback(() => {
    setSettings((prev) => ({ ...prev, colorA: prev.colorB, colorB: prev.colorA }));
  }, []);

  const handleApplyPreset = useCallback((preset: GradientPreset) => {
    setSettings((prev) => ({
      ...prev,
      colorA: preset.colorA,
      colorB: preset.colorB,
      cycleMeters: preset.cycleMeters,
      offsetMeters: Math.min(prev.offsetMeters, preset.cycleMeters),
    }));
  }, []);

  const handleSavePreset = useCallback(
    (name: string) => {
      const next: GradientPreset = {
        id: `preset-${Date.now()}`,
        name,
        colorA: settings.colorA,
        colorB: settings.colorB,
        cycleMeters: settings.cycleMeters,
      };
      setPresets((prev) => [next, ...prev]);
    },
    [settings.colorA, settings.colorB, settings.cycleMeters]
  );

  const handleDeletePreset = useCallback((id: string) => {
    setPresets((prev) => prev.filter((p) => p.id !== id));
  }, []);

  // Whole-window drag & drop handlers
  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current++;
    setIsDragging(true);
  };
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };
  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    handleFileSelected(file);
  };

  return (
    <div
      className="app-shell"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".3mf,.gcode,.gco,.g"
        className="hidden-input"
        onChange={(e) => {
          handleFileSelected(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <ControlPanel
        settings={settings}
        presets={presets}
        model={model}
        selectedPlatePath={selectedPlatePath}
        onChangeSettings={handleChangeSettings}
        onSwapColors={handleSwapColors}
        onApplyPreset={handleApplyPreset}
        onSavePreset={handleSavePreset}
        onDeletePreset={handleDeletePreset}
        onPickFile={() => fileInputRef.current?.click()}
        onSelectPlate={handleSelectPlate}
      />

      <main className="workspace-main">
        <div className={`viewport-wrapper viewport-${settings.bgMode}`}>
          <GcodeViewport model={model} settings={settings} />

          <div className="bg-mode-switcher" role="group" aria-label="切换场景背景">
            {(
              [
                { id: 'bambu', label: '拓竹灰' },
                { id: 'dark', label: '深色' },
                { id: 'light', label: '白色' },
              ] as { id: ViewportBgMode; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                className={`bg-mode-btn ${settings.bgMode === item.id ? 'active' : ''}`}
                onClick={() => handleChangeSettings({ bgMode: item.id })}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Empty state */}
          {!model && !loading && (
            <div
              className="empty-overlay"
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
              }}
            >
              <div className="empty-card">
                <UploadCloud size={44} strokeWidth={1.6} />
                <h2>拖入切片文件开始模拟</h2>
                <p>直接支持 Bambu Studio 的 .gcode.3mf 及标准 .gcode 文件</p>
                <span className="empty-hint">纯浏览器本地解析 · 左键旋转 · 中键/右键平移 · 滚轮缩放</span>
              </div>
            </div>
          )}

          {/* Loading overlay */}
          {loading && (
            <div className="loading-overlay">
              <div className="loading-card">
                <div className="loading-stage">{loading.stage}</div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${loading.percent}%`,
                      background: `linear-gradient(90deg, ${settings.colorA}, ${settings.colorB})`,
                    }}
                  />
                </div>
                <div className="loading-pct">{loading.percent}%</div>
              </div>
            </div>
          )}

          {/* Error banner */}
          {errorMsg && (
            <div className="error-toast">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg(null)}>
                ×
              </button>
            </div>
          )}

          {/* Subtle viewport controls hint when model loaded */}
          {model && !loading && (
            <div className="viewport-hint">
              左键旋转 · 中键/右键平移 · 滚轮缩放 · 可直接拖入新文件替换
            </div>
          )}
        </div>

        <GradientBar
          totalMeters={model ? model.stats.totalLengthMm / 1000 : 0}
          settings={settings}
        />
      </main>

      {/* Fullscreen drag overlay */}
      {isDragging && (
        <div className="drag-overlay">
          <div className="drag-box">
            <UploadCloud size={48} />
            <div>松开鼠标加载切片文件</div>
          </div>
        </div>
      )}
    </div>
  );
}
