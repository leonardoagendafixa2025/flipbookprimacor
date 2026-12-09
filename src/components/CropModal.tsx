import React, { useEffect, useState } from 'react';
import { Link2, Link2Off, RotateCcw, Scissors, X } from 'lucide-react';
import { useFlipbookStore, selectTabPages } from '../store/useFlipbookStore';
import { renderPageToDataUrl } from '../services/pdfService';
import type { CropMargins, UnitType } from '../types/flipbook';
import { mmToUnit, PAPER_PRESETS, unitToMm } from '../utils/units';

interface CropModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CropModal: React.FC<CropModalProps> = ({ isOpen, onClose }) => {
  const pages = useFlipbookStore(selectTabPages);
  const {
    selectedPageIds,
    currentPageIndex,
    assets,
    settings,
    updateSettings,
    applyCrop,
    resetCrop,
  } = useFlipbookStore();

  const activePage =
    pages.find((p) => p.id === selectedPageIds[0]) || pages[currentPageIndex] || pages[0];

  const [crop, setCrop] = useState<CropMargins>({ top: 0, bottom: 0, left: 0, right: 0 });
  const [linked, setLinked] = useState(false);
  const [scope, setScope] = useState<'current' | 'selected' | 'all'>(
    selectedPageIds.length > 1 ? 'selected' : 'current'
  );
  const [previewUrl, setPreviewUrl] = useState<string>('');

  useEffect(() => {
    if (!isOpen || !activePage) return;
    setCrop({ ...activePage.crop });
    const assetData = activePage.assetId ? assets[activePage.assetId]?.data : undefined;
    renderPageToDataUrl(activePage, assetData, {
      scale: 0.9,
      format: 'image/jpeg',
      quality: 0.8,
      ignoreTransform: true,
    }).then(setPreviewUrl);
  }, [isOpen, activePage, assets]);

  if (!isOpen || !activePage) return null;

  const unit: UnitType = settings.unit;
  const origW = activePage.originalWidthMm;
  const origH = activePage.originalHeightMm;
  const finalW = Math.max(10, Math.round((origW - crop.left - crop.right) * 10) / 10);
  const finalH = Math.max(10, Math.round((origH - crop.top - crop.bottom) * 10) / 10);

  const handleMarginChange = (side: keyof CropMargins, displayValue: string) => {
    const num = parseFloat(displayValue);
    const mmVal = isNaN(num) ? 0 : Math.max(0, unitToMm(num, unit));
    if (linked) {
      setCrop({ top: mmVal, bottom: mmVal, left: mmVal, right: mmVal });
    } else {
      setCrop((prev) => ({ ...prev, [side]: mmVal }));
    }
  };

  const applyPresetSize = (targetW: number, targetH: number) => {
    const diffW = Math.max(0, origW - targetW);
    const diffH = Math.max(0, origH - targetH);
    setCrop({
      left: Math.round((diffW / 2) * 10) / 10,
      right: Math.round((diffW / 2) * 10) / 10,
      top: Math.round((diffH / 2) * 10) / 10,
      bottom: Math.round((diffH / 2) * 10) / 10,
    });
  };

  const getTargetIds = () => {
    if (scope === 'all') return pages.map((p) => p.id);
    if (scope === 'selected' && selectedPageIds.length > 0) return selectedPageIds;
    return [activePage.id];
  };

  const handleApply = () => {
    applyCrop(getTargetIds(), crop);
    onClose();
  };

  const handleReset = () => {
    resetCrop(getTargetIds());
    setCrop({ top: 0, bottom: 0, left: 0, right: 0 });
  };

  // Percentuais para overlay ao vivo
  const leftPct = Math.min(45, (crop.left / origW) * 100);
  const rightPct = Math.min(45, (crop.right / origW) * 100);
  const topPct = Math.min(45, (crop.top / origH) * 100);
  const bottomPct = Math.min(45, (crop.bottom / origH) * 100);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#181a24] border border-slate-700/80 rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Scissors className="w-5 h-5 text-amber-400" />
            <h2 className="text-base font-bold text-white">Cortar Página em Milímetros</h2>
          </div>
          <div className="flex items-center gap-3">
            <select
              value={unit}
              onChange={(e) => updateSettings({ unit: e.target.value as UnitType })}
              className="bg-[#12131a] border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-200"
            >
              <option value="mm">Milímetros (mm)</option>
              <option value="cm">Centímetros (cm)</option>
              <option value="in">Polegadas (pol)</option>
            </select>
            <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Preview ao vivo */}
          <div className="bg-[#101117] rounded-xl border border-slate-800 p-4 flex flex-col items-center justify-center">
            <div className="relative inline-block max-h-[380px] overflow-hidden shadow-lg">
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt="Preview de corte"
                  className="max-h-[380px] w-auto object-contain block"
                />
              )}
              {/* Máscaras escurecidas da área descartada */}
              <div
                className="absolute top-0 left-0 right-0 bg-black/65 border-b border-dashed border-amber-400"
                style={{ height: `${topPct}%` }}
              />
              <div
                className="absolute bottom-0 left-0 right-0 bg-black/65 border-t border-dashed border-amber-400"
                style={{ height: `${bottomPct}%` }}
              />
              <div
                className="absolute left-0 bg-black/65 border-r border-dashed border-amber-400"
                style={{ top: `${topPct}%`, bottom: `${bottomPct}%`, width: `${leftPct}%` }}
              />
              <div
                className="absolute right-0 bg-black/65 border-l border-dashed border-amber-400"
                style={{ top: `${topPct}%`, bottom: `${bottomPct}%`, width: `${rightPct}%` }}
              />
              {/* Guia dos furos do Wire-O no topo */}
              {(settings.bindingMode === 'desk-calendar' || settings.bindingMode === 'top-pad') && (
                <div
                  style={{
                    top: `${topPct + (settings.wireO.holeMarginMm / origH) * 100}%`,
                    left: `${leftPct + 3}%`,
                    right: `${rightPct + 3}%`,
                  }}
                  className="absolute h-2 border-y border-dashed border-cyan-400/80 bg-cyan-400/15 pointer-events-none flex items-center justify-center"
                >
                  <span className="text-[9px] text-cyan-300 font-mono bg-black/60 px-1 rounded">
                    Área dos furos Wire-O
                  </span>
                </div>
              )}
            </div>

            <div className="mt-3 text-xs text-slate-400 font-mono">
              Original: {mmToUnit(origW, unit)} × {mmToUnit(origH, unit)} {unit} →{' '}
              <span className="text-amber-300 font-bold">
                Final: {mmToUnit(finalW, unit)} × {mmToUnit(finalH, unit)} {unit}
              </span>
            </div>
          </div>

          {/* Controles */}
          <div className="space-y-5">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Margens de Corte ({unit})
                </span>
                <button
                  onClick={() => setLinked(!linked)}
                  className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md border cursor-pointer ${
                    linked
                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                >
                  {linked ? <Link2 className="w-3.5 h-3.5" /> : <Link2Off className="w-3.5 h-3.5" />}
                  {linked ? 'Vinculado' : 'Vincular'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    { key: 'top', label: 'Superior' },
                    { key: 'bottom', label: 'Inferior' },
                    { key: 'left', label: 'Esquerda' },
                    { key: 'right', label: 'Direita' },
                  ] as Array<{ key: keyof CropMargins; label: string }>
                ).map((item) => (
                  <label key={item.key} className="block">
                    <span className="text-xs text-slate-400">{item.label}</span>
                    <input
                      type="number"
                      step={unit === 'mm' ? 0.5 : 0.1}
                      min={0}
                      value={mmToUnit(crop[item.key], unit)}
                      onChange={(e) => handleMarginChange(item.key, e.target.value)}
                      className="mt-1 w-full bg-[#12131a] border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white font-mono focus:outline-none focus:border-amber-500"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Presets de tamanho */}
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300 block mb-2">
                Atalhos de Formato Final
              </span>
              <div className="flex flex-wrap gap-1.5">
                {PAPER_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    onClick={() => applyPresetSize(preset.width, preset.height)}
                    className="px-2.5 py-1 rounded-md bg-[#222532] hover:bg-[#2c3042] border border-slate-700 text-[11px] text-slate-200 cursor-pointer"
                  >
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Escopo */}
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300 block mb-2">
                Aplicar em
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'current', label: 'Esta página' },
                    { id: 'selected', label: `Selecionadas (${selectedPageIds.length})` },
                    { id: 'all', label: `Todas (${pages.length})` },
                  ] as const
                ).map((sc) => (
                  <button
                    key={sc.id}
                    onClick={() => setScope(sc.id)}
                    className={`py-2 px-2 rounded-lg text-xs font-medium border cursor-pointer ${
                      scope === sc.id
                        ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                        : 'bg-[#12131a] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {sc.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-slate-800 bg-[#14151c] flex items-center justify-between">
          <button
            onClick={handleReset}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restaurar original
          </button>
          <div className="flex items-center gap-2.5">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium cursor-pointer"
            >
              Cancelar
            </button>
            <button
              onClick={handleApply}
              className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer"
            >
              Aplicar Corte
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
