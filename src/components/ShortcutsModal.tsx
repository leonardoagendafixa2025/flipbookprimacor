import React from 'react';
import { Keyboard, Sliders, X } from 'lucide-react';
import { useFlipbookStore } from '../store/useFlipbookStore';

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ isOpen, onClose }) => {
  const { settings, updateSettings } = useFlipbookStore();

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#181a24] border border-slate-700/80 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders className="w-5 h-5 text-blue-400" />
            <h2 className="text-base font-bold text-white">Configurações e Atalhos</h2>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Configurações de Paginação e Papel */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-blue-400">
              Efeito de Paginação & Lombada
            </h3>

            <label className="block">
              <div className="flex justify-between text-xs text-slate-300 mb-1">
                <span>Duração da virada de página</span>
                <span className="font-mono text-slate-400">{settings.flipDuration} ms</span>
              </div>
              <input
                type="range"
                min={250}
                max={1400}
                step={50}
                value={settings.flipDuration}
                onChange={(e) => updateSettings({ flipDuration: Number(e.target.value) })}
                className="w-full accent-blue-500"
              />
            </label>

            <label className="block">
              <div className="flex justify-between text-xs text-slate-300 mb-1">
                <span>Intensidade da sombra</span>
                <span className="font-mono text-slate-400">{Math.round(settings.flipIntensity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.05}
                value={settings.flipIntensity}
                onChange={(e) => updateSettings({ flipIntensity: Number(e.target.value) })}
                className="w-full accent-blue-500"
              />
            </label>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <label className="block">
                <span className="text-xs text-slate-400">Espessura da folha (mm)</span>
                <input
                  type="number"
                  step={0.01}
                  min={0.04}
                  max={0.5}
                  value={settings.paperThicknessMm}
                  onChange={(e) => updateSettings({ paperThicknessMm: Number(e.target.value) || 0.1 })}
                  className="mt-1 w-full bg-[#12131a] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono"
                />
              </label>

              <label className="flex items-center gap-2 text-xs text-slate-300 pt-5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.soundEnabled}
                  onChange={(e) => updateSettings({ soundEnabled: e.target.checked })}
                  className="rounded border-slate-600"
                />
                Som de papel ao virar
              </label>
            </div>
          </div>

          {/* Atalhos */}
          <div className="space-y-2 border-t border-slate-800 pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-purple-400 flex items-center gap-1.5">
              <Keyboard className="w-3.5 h-3.5" />
              Atalhos de Teclado
            </h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                ['Seta Direita / Esquerda', 'Virar página'],
                ['Ctrl + Z', 'Desfazer'],
                ['Ctrl + Y', 'Refazer'],
                ['Ctrl + Clique', 'Seleção múltipla'],
                ['Shift + Clique', 'Selecionar intervalo'],
                ['Ctrl + Scroll', 'Zoom no livro'],
              ].map(([key, desc]) => (
                <div key={key} className="flex items-center justify-between bg-[#12131a] px-2.5 py-1.5 rounded-lg border border-slate-800">
                  <span className="font-mono text-slate-200">{key}</span>
                  <span className="text-slate-400">{desc}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
