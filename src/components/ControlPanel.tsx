import { useEffect, useState } from 'react';
import { ArrowLeftRight, BookmarkPlus, FolderOpen, Layers, Trash2 } from 'lucide-react';
import type { GradientPreset, GradientSettings, ParsedModelResult } from '../types';

function HexColorInput({
  value,
  ariaLabel,
  onChange,
}: {
  value: string;
  ariaLabel: string;
  onChange: (hex: string) => void;
}) {
  const [draft, setDraft] = useState(value.toUpperCase());

  useEffect(() => {
    setDraft(value.toUpperCase());
  }, [value]);

  return (
    <input
      type="text"
      className="hex-input"
      value={draft}
      aria-label={ariaLabel}
      maxLength={7}
      onChange={(e) => {
        const raw = e.target.value.toUpperCase();
        setDraft(raw);
        const normalized = raw.startsWith('#') ? raw : `#${raw}`;
        if (/^#[0-9A-F]{6}$/.test(normalized)) {
          onChange(normalized.toLowerCase());
        }
      }}
      onBlur={() => setDraft(value.toUpperCase())}
    />
  );
}

interface ControlPanelProps {
  settings: GradientSettings;
  presets: GradientPreset[];
  model: ParsedModelResult | null;
  selectedPlatePath: string | null;
  onChangeSettings: (patch: Partial<GradientSettings>) => void;
  onSwapColors: () => void;
  onApplyPreset: (preset: GradientPreset) => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
  onPickFile: () => void;
  onSelectPlate: (platePath: string) => void;
}

export function ControlPanel({
  settings,
  presets,
  model,
  selectedPlatePath,
  onChangeSettings,
  onSwapColors,
  onApplyPreset,
  onSavePreset,
  onDeletePreset,
  onPickFile,
  onSelectPlate,
}: ControlPanelProps) {
  const [presetName, setPresetName] = useState('');
  const [addingPreset, setAddingPreset] = useState(false);

  const totalMeters = model ? model.stats.totalLengthMm / 1000 : 0;
  const totalCycles = totalMeters > 0 ? totalMeters / Math.max(0.05, settings.cycleMeters) : 0;
  const offsetPct = Math.round(
    (settings.offsetMeters / Math.max(0.05, settings.cycleMeters)) * 100
  );

  const handleCycleChange = (rawVal: number) => {
    const nextCycle = Number.isFinite(rawVal) ? Math.max(0.1, Math.min(500, rawVal)) : 10;
    const nextOffset = Math.min(settings.offsetMeters, nextCycle);
    onChangeSettings({ cycleMeters: nextCycle, offsetMeters: nextOffset });
  };

  const handleSavePresetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const label = presetName.trim() || `自定义 ${settings.cycleMeters}m`;
    onSavePreset(label);
    setPresetName('');
    setAddingPreset(false);
  };

  const sizeX = model ? Math.round(model.stats.bounds.maxX - model.stats.bounds.minX) : 0;
  const sizeY = model ? Math.round(model.stats.bounds.maxY - model.stats.bounds.minY) : 0;
  const sizeZ = model ? Math.round(model.stats.bounds.maxZ - model.stats.bounds.minZ) : 0;

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <div className="brand-dot" style={{ background: `linear-gradient(135deg, ${settings.colorA}, ${settings.colorB})` }} />
        <div>
          <h1>渐变耗材模拟器</h1>
          <p>G-code / Bambu 3MF 颜色循环预览</p>
        </div>
      </div>

      {/* File action */}
      <section className="panel-section">
        <button type="button" className="btn-primary" onClick={onPickFile}>
          <FolderOpen size={16} />
          <span>{model ? '更换切片文件' : '选择或拖入切片文件'}</span>
        </button>
        {model && (
          <div className="file-meta">
            <div className="file-name" title={model.fileName}>
              {model.fileName}
            </div>
            {model.plates.length > 1 && (
              <div className="plate-select-row">
                <Layers size={14} />
                <select
                  value={selectedPlatePath ?? model.plates[0].path}
                  onChange={(e) => onSelectPlate(e.target.value)}
                >
                  {model.plates.map((p) => (
                    <option key={p.path} value={p.path}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Dual color settings */}
      <section className="panel-section">
        <div className="section-title">双色渐变参数</div>

        <div className="color-pair-row">
          <label className="color-field">
            <span>颜色 A</span>
            <div className="color-input-box">
              <input
                type="color"
                value={settings.colorA}
                onChange={(e) => onChangeSettings({ colorA: e.target.value })}
              />
              <HexColorInput
                value={settings.colorA}
                ariaLabel="颜色 A HEX"
                onChange={(hex) => onChangeSettings({ colorA: hex })}
              />
            </div>
          </label>

          <button
            type="button"
            className="btn-icon-swap"
            onClick={onSwapColors}
            title="互换颜色 A 和颜色 B"
            aria-label="互换颜色"
          >
            <ArrowLeftRight size={15} />
          </button>

          <label className="color-field">
            <span>颜色 B</span>
            <div className="color-input-box">
              <input
                type="color"
                value={settings.colorB}
                onChange={(e) => onChangeSettings({ colorB: e.target.value })}
              />
              <HexColorInput
                value={settings.colorB}
                ariaLabel="颜色 B HEX"
                onChange={(hex) => onChangeSettings({ colorB: hex })}
              />
            </div>
          </label>
        </div>

        {/* Cycle length */}
        <div className="slider-field">
          <div className="slider-header">
            <span>循环米数（A→B→A）</span>
            <div className="num-input-unit">
              <input
                type="number"
                min={0.1}
                max={500}
                step={0.5}
                value={settings.cycleMeters}
                onChange={(e) => handleCycleChange(parseFloat(e.target.value))}
              />
              <span>m</span>
            </div>
          </div>
          <input
            type="range"
            min={0.5}
            max={50}
            step={0.5}
            value={Math.min(50, settings.cycleMeters)}
            onChange={(e) => handleCycleChange(parseFloat(e.target.value))}
          />
          <div className="quick-chips">
            {[5, 10, 15, 20, 30].map((m) => (
              <button
                key={m}
                type="button"
                className={`chip ${settings.cycleMeters === m ? 'chip-active' : ''}`}
                onClick={() => handleCycleChange(m)}
              >
                {m}m
              </button>
            ))}
          </div>
        </div>

        {/* Start offset */}
        <div className="slider-field">
          <div className="slider-header">
            <span>起始颜色偏移</span>
            <span className="slider-value">
              {settings.offsetMeters.toFixed(1)} m ({offsetPct}%)
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={settings.cycleMeters}
            step={Math.max(0.05, Number((settings.cycleMeters / 200).toFixed(2)))}
            value={settings.offsetMeters}
            onChange={(e) =>
              onChangeSettings({ offsetMeters: parseFloat(e.target.value) || 0 })
            }
          />
        </div>
      </section>

      {/* Local presets */}
      <section className="panel-section">
        <div className="section-title-row">
          <span className="section-title">常用配方</span>
          <button
            type="button"
            className="btn-link"
            onClick={() => setAddingPreset((v) => !v)}
          >
            <BookmarkPlus size={14} />
            <span>保存当前</span>
          </button>
        </div>

        {addingPreset && (
          <form className="preset-form" onSubmit={handleSavePresetSubmit}>
            <input
              type="text"
              placeholder={`例如：粉蓝 ${settings.cycleMeters}m`}
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              autoFocus
            />
            <button type="submit">保存</button>
          </form>
        )}

        <div className="preset-list">
          {presets.map((p) => (
            <div key={p.id} className="preset-item">
              <button
                type="button"
                className="preset-apply"
                onClick={() => onApplyPreset(p)}
              >
                <span
                  className="preset-swatch"
                  style={{
                    background: `linear-gradient(90deg, ${p.colorA}, ${p.colorB}, ${p.colorA})`,
                  }}
                />
                <span className="preset-name">{p.name}</span>
              </button>
              <button
                type="button"
                className="preset-del"
                onClick={() => onDeletePreset(p.id)}
                title="删除配方"
                aria-label="删除配方"
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Visibility toggle */}
      <section className="panel-section">
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={settings.showSupport}
            onChange={(e) => onChangeSettings({ showSupport: e.target.checked })}
          />
          <span>显示支撑与裙边</span>
        </label>
        <p className="field-hint">
          默认隐藏支撑/裙边以清晰查看模型本体，但消耗的耗材始终计入颜色进度。
        </p>
      </section>

      {/* Stats */}
      <section className="panel-section stats-section">
        <div className="section-title">切片统计</div>
        {model ? (
          <div className="stats-grid">
            <div className="stat-card">
              <span className="stat-label">总耗材长度</span>
              <span className="stat-val">{totalMeters.toFixed(2)} m</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">预计渐变循环</span>
              <span className="stat-val accent">{totalCycles.toFixed(2)} 次</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">耗材重量</span>
              <span className="stat-val">
                {model.stats.weightGrams !== null
                  ? `${model.stats.weightGrams.toFixed(1)} g`
                  : '-'}
              </span>
            </div>
            <div className="stat-card">
              <span className="stat-label">层数 / 尺寸</span>
              <span className="stat-val stat-val-sm">
                {model.stats.layerCount} 层 · {sizeX}×{sizeY}×{sizeZ}mm
              </span>
            </div>
          </div>
        ) : (
          <div className="stats-empty">导入切片文件后显示统计信息</div>
        )}
      </section>
    </aside>
  );
}
