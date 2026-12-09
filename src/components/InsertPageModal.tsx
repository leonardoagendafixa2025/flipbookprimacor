import React, { useRef, useState } from 'react';
import { FilePlus2, FileUp, ImagePlus, X } from 'lucide-react';
import { useFlipbookStore, selectTabPages } from '../store/useFlipbookStore';

interface InsertPageModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const InsertPageModal: React.FC<InsertPageModalProps> = ({ isOpen, onClose }) => {
  const pages = useFlipbookStore(selectTabPages);
  const { selectedPageIds, currentPageIndex, insertBlankPage, insertImagePage, insertPdfPages } =
    useFlipbookStore();

  const [position, setPosition] = useState<'before' | 'after' | 'end'>('after');
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const targetId = selectedPageIds[0] || pages[currentPageIndex]?.id;
  const refPage = pages.find((p) => p.id === targetId) || pages[0];

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#181a24] border border-slate-700/80 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-bold text-white">Incluir Página</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 block mb-2">
              Posição de inserção
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'before', label: 'Antes da atual' },
                  { id: 'after', label: 'Depois da atual' },
                  { id: 'end', label: 'No final' },
                ] as const
              ).map((pos) => (
                <button
                  key={pos.id}
                  onClick={() => setPosition(pos.id)}
                  className={`py-2 px-2 rounded-lg text-xs font-medium border cursor-pointer ${
                    position === pos.id
                      ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                      : 'bg-[#12131a] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {pos.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <button
              onClick={() => {
                insertBlankPage(
                  position,
                  targetId,
                  refPage?.originalWidthMm || 210,
                  refPage?.originalHeightMm || 297
                );
                onClose();
              }}
              className="w-full flex items-center gap-3 p-3.5 rounded-xl bg-[#202330] hover:bg-[#282c3d] border border-slate-700/70 text-left cursor-pointer transition"
            >
              <FilePlus2 className="w-5 h-5 text-slate-300" />
              <div>
                <div className="text-sm font-semibold text-white">Página em branco</div>
                <div className="text-xs text-slate-400">
                  Mesmo tamanho da página atual ({refPage?.originalWidthMm || 210} ×{' '}
                  {refPage?.originalHeightMm || 297} mm)
                </div>
              </div>
            </button>

            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) {
                  await insertPdfPages(f, position, targetId);
                  onClose();
                }
                e.target.value = '';
              }}
            />
            <button
              onClick={() => pdfInputRef.current?.click()}
              className="w-full flex items-center gap-3 p-3.5 rounded-xl bg-[#202330] hover:bg-[#282c3d] border border-slate-700/70 text-left cursor-pointer transition"
            >
              <FileUp className="w-5 h-5 text-blue-400" />
              <div>
                <div className="text-sm font-semibold text-white">Importar de outro PDF</div>
                <div className="text-xs text-slate-400">Adiciona todas as páginas do PDF escolhido</div>
              </div>
            </button>

            <input
              ref={imgInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) {
                  await insertImagePage(f, position, targetId);
                  onClose();
                }
                e.target.value = '';
              }}
            />
            <button
              onClick={() => imgInputRef.current?.click()}
              className="w-full flex items-center gap-3 p-3.5 rounded-xl bg-[#202330] hover:bg-[#282c3d] border border-slate-700/70 text-left cursor-pointer transition"
            >
              <ImagePlus className="w-5 h-5 text-purple-400" />
              <div>
                <div className="text-sm font-semibold text-white">Imagem (JPG / PNG)</div>
                <div className="text-xs text-slate-400">Converte a imagem em página do flipbook</div>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
