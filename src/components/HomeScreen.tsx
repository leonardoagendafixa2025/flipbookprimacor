import React, { useRef, useState } from 'react';
import {
  BookOpen,
  FileText,
  Upload,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Trash2,
} from 'lucide-react';
import { isCoverFullSpread, useFlipbookStore } from '../store/useFlipbookStore';
import type { BindingMode, CoverInterpretation } from '../types/flipbook';
import { ParticlesBackground } from './ParticlesBackground';

interface HomeScreenProps {
  onOpenProjectJson?: (file: File) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = () => {
  const {
    coverPages,
    interiorPages,
    coverInterpretation,
    settings,
    isLoading,
    errorMessage,
    setCoverInterpretation,
    updateSettings,
    importPdfSection,
    clearSection,
    resetProject,
    buildFlipbook,
    clearError,
  } = useFlipbookStore();

  const coverInputRef = useRef<HTMLInputElement>(null);
  const interiorInputRef = useRef<HTMLInputElement>(null);

  const [dragCover, setDragCover] = useState(false);
  const [dragInterior, setDragInterior] = useState(false);

  const hasCover = coverPages.length > 0;
  const hasInterior = interiorPages.length > 0;
  const canBuild = hasCover || hasInterior;
  const isCalendarMode =
    settings.bindingMode === 'desk-calendar' || settings.bindingMode === 'top-pad';
  const coverDetectedAsSpread = isCoverFullSpread(
    coverPages,
    interiorPages,
    coverInterpretation
  );

  const handleDrop = async (e: React.DragEvent, section: 'cover' | 'interior') => {
    e.preventDefault();
    setDragCover(false);
    setDragInterior(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type === 'application/pdf') {
      await importPdfSection(section, file);
    }
  };

  return (
    <div className="relative min-h-screen w-full bg-[#13151b] text-slate-100 flex flex-col items-center justify-center overflow-hidden px-4 py-8">
      <ParticlesBackground density={55} />

      <main className="relative z-10 w-full max-w-3xl flex flex-col items-center">
        {/* Logo */}
        <div className="flex flex-col items-center text-center mb-9">
          <div className="relative mb-2">
            <div className="absolute inset-0 bg-blue-500/15 blur-2xl rounded-full scale-125 pointer-events-none" />
            <img
              src="/logo-primacor.png"
              alt="PRIMACOR Gráfica"
              className="relative h-28 md:h-36 w-auto object-contain drop-shadow-2xl"
            />
          </div>

          <p className="text-sm text-slate-400 mt-3">
            Importe seus PDFs e crie um flipbook interativo
          </p>
        </div>

        {errorMessage && (
          <div className="mb-5 w-full bg-red-500/10 border border-red-500/40 text-red-200 px-4 py-3 rounded-xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm">
              <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button onClick={clearError} className="text-xs underline text-red-300 hover:text-white cursor-pointer">
              Fechar
            </button>
          </div>
        )}

        {/* Two Dropzones Side by Side */}
        {isCalendarMode ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full mb-5">
            {/* FOLHAS DO CALENDÁRIO (PDF único com todas as folhas) */}
            <div className="flex flex-col">
              <div className="flex items-center justify-between mb-2.5 px-1">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-md bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
                    <FileText className="w-3.5 h-3.5 text-cyan-400" />
                  </span>
                  <span className="text-xs font-bold tracking-widest uppercase text-cyan-400">
                    FOLHAS DO {settings.bindingMode === 'desk-calendar' ? 'CALENDÁRIO' : 'BLOCO'}
                  </span>
                </div>
                {hasInterior && (
                  <button
                    onClick={() => clearSection('interior')}
                    className="text-[11px] text-slate-400 hover:text-red-400 flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Limpar
                  </button>
                )}
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragInterior(true);
                }}
                onDragLeave={() => setDragInterior(false)}
                onDrop={(e) => handleDrop(e, 'interior')}
                onClick={() => interiorInputRef.current?.click()}
                className={`group rounded-2xl border border-dashed p-8 flex flex-col items-center justify-center text-center transition-all cursor-pointer min-h-[195px] backdrop-blur-sm ${
                  dragInterior
                    ? 'border-cyan-400 bg-cyan-500/15 scale-[1.01]'
                    : hasInterior
                    ? 'border-cyan-500/60 bg-[#16222c]/85'
                    : 'border-slate-700/80 bg-[#1b1d26]/75 hover:border-cyan-500/50 hover:bg-[#19232c]/85'
                }`}
              >
                <input
                  ref={interiorInputRef}
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) importPdfSection('interior', f);
                    e.target.value = '';
                  }}
                />

                <div className="w-12 h-12 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center mb-4 group-hover:scale-105 transition">
                  {hasInterior ? (
                    <CheckCircle2 className="w-6 h-6 text-cyan-400" />
                  ) : (
                    <Upload className="w-5 h-5 text-slate-400 group-hover:text-cyan-400 transition" />
                  )}
                </div>

                <h2 className="text-sm font-semibold text-white mb-1">
                  {hasInterior ? `${interiorPages.length} folhas carregadas` : 'PDF único (Capa + Meses)'}
                </h2>
                <p className="text-xs text-slate-400">
                  {hasInterior
                    ? `${interiorPages[0].originalWidthMm} × ${interiorPages[0].originalHeightMm} mm • Clique para trocar`
                    : 'Arraste o PDF completo em sequência ou clique'}
                </p>
              </div>
            </div>

            {/* CAPA / BASE OPCIONAL SEPARADA */}
            <div className="flex flex-col">
              <div className="flex items-center justify-between mb-2.5 px-1">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-md bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                    <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
                  </span>
                  <span className="text-xs font-bold tracking-widest uppercase text-emerald-400">
                    CAPA / BASE (OPCIONAL)
                  </span>
                </div>
                {hasCover && (
                  <button
                    onClick={() => clearSection('cover')}
                    className="text-[11px] text-slate-400 hover:text-red-400 flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Limpar
                  </button>
                )}
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragCover(true);
                }}
                onDragLeave={() => setDragCover(false)}
                onDrop={(e) => handleDrop(e, 'cover')}
                onClick={() => coverInputRef.current?.click()}
                className={`group rounded-2xl border border-dashed p-8 flex flex-col items-center justify-center text-center transition-all cursor-pointer min-h-[195px] backdrop-blur-sm ${
                  dragCover
                    ? 'border-emerald-400 bg-emerald-500/15 scale-[1.01]'
                    : hasCover
                    ? 'border-emerald-500/60 bg-[#172622]/85'
                    : 'border-slate-700/80 bg-[#1b1d26]/75 hover:border-emerald-500/50 hover:bg-[#192422]/85'
                }`}
              >
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) importPdfSection('cover', f);
                    e.target.value = '';
                  }}
                />

                <div className="w-12 h-12 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center mb-4 group-hover:scale-105 transition">
                  {hasCover ? (
                    <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                  ) : (
                    <Upload className="w-5 h-5 text-slate-400 group-hover:text-emerald-400 transition" />
                  )}
                </div>

                <h2 className="text-sm font-semibold text-white mb-1">
                  {hasCover ? `Capa/Base (${coverPages.length} págs)` : 'PDF da Capa / Base'}
                </h2>
                <p className="text-xs text-slate-400">
                  {hasCover
                    ? `${coverPages[0].originalWidthMm} × ${coverPages[0].originalHeightMm} mm • Clique para trocar`
                    : 'Use apenas se a capa/base estiver em outro PDF'}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full mb-5">
            {/* CAPA */}
            <div className="flex flex-col">
              <div className="flex items-center justify-between mb-2.5 px-1">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-md bg-blue-500/15 border border-blue-500/30 flex items-center justify-center">
                    <BookOpen className="w-3.5 h-3.5 text-blue-400" />
                  </span>
                  <span className="text-xs font-bold tracking-widest uppercase text-blue-400">
                    CAPA
                  </span>
                </div>
                {hasCover && (
                  <button
                    onClick={() => clearSection('cover')}
                    className="text-[11px] text-slate-400 hover:text-red-400 flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Limpar
                  </button>
                )}
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragCover(true);
                }}
                onDragLeave={() => setDragCover(false)}
                onDrop={(e) => handleDrop(e, 'cover')}
                onClick={() => coverInputRef.current?.click()}
                className={`group rounded-2xl border border-dashed p-8 flex flex-col items-center justify-center text-center transition-all cursor-pointer min-h-[195px] backdrop-blur-sm ${
                  dragCover
                    ? 'border-blue-400 bg-blue-500/15 scale-[1.01]'
                    : hasCover
                    ? 'border-blue-500/60 bg-[#1a1f2d]/85'
                    : 'border-slate-700/80 bg-[#1b1d26]/75 hover:border-blue-500/50 hover:bg-[#1e2230]/85'
                }`}
              >
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) importPdfSection('cover', f);
                    e.target.value = '';
                  }}
                />

                <div className="w-12 h-12 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center mb-4 group-hover:scale-105 transition">
                  {hasCover ? (
                    <CheckCircle2 className="w-6 h-6 text-blue-400" />
                  ) : (
                    <Upload className="w-5 h-5 text-slate-400 group-hover:text-blue-400 transition" />
                  )}
                </div>

                <h2 className="text-sm font-semibold text-white mb-1">
                  {hasCover ? `Capa (${coverPages.length} págs)` : 'PDF da capa'}
                </h2>
                <p className="text-xs text-slate-400">
                  {hasCover
                    ? `${coverPages[0].originalWidthMm} × ${coverPages[0].originalHeightMm} mm • Clique para trocar`
                    : 'Arraste o PDF ou clique para selecionar'}
                </p>
              </div>
            </div>

            {/* MIOLO */}
            <div className="flex flex-col">
              <div className="flex items-center justify-between mb-2.5 px-1">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-md bg-purple-500/15 border border-purple-500/30 flex items-center justify-center">
                    <FileText className="w-3.5 h-3.5 text-purple-400" />
                  </span>
                  <span className="text-xs font-bold tracking-widest uppercase text-purple-400">
                    MIOLO
                  </span>
                </div>
                {hasInterior && (
                  <button
                    onClick={() => clearSection('interior')}
                    className="text-[11px] text-slate-400 hover:text-red-400 flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Limpar
                  </button>
                )}
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragInterior(true);
                }}
                onDragLeave={() => setDragInterior(false)}
                onDrop={(e) => handleDrop(e, 'interior')}
                onClick={() => interiorInputRef.current?.click()}
                className={`group rounded-2xl border border-dashed p-8 flex flex-col items-center justify-center text-center transition-all cursor-pointer min-h-[195px] backdrop-blur-sm ${
                  dragInterior
                    ? 'border-purple-400 bg-purple-500/15 scale-[1.01]'
                    : hasInterior
                    ? 'border-purple-500/60 bg-[#201b2d]/85'
                    : 'border-slate-700/80 bg-[#1b1d26]/75 hover:border-purple-500/50 hover:bg-[#211d2e]/85'
                }`}
              >
                <input
                  ref={interiorInputRef}
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) importPdfSection('interior', f);
                    e.target.value = '';
                  }}
                />

                <div className="w-12 h-12 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center mb-4 group-hover:scale-105 transition">
                  {hasInterior ? (
                    <CheckCircle2 className="w-6 h-6 text-purple-400" />
                  ) : (
                    <Upload className="w-5 h-5 text-slate-400 group-hover:text-purple-400 transition" />
                  )}
                </div>

                <h2 className="text-sm font-semibold text-white mb-1">
                  {hasInterior ? `Miolo (${interiorPages.length} págs)` : 'PDF do miolo'}
                </h2>
                <p className="text-xs text-slate-400">
                  {hasInterior
                    ? `${interiorPages[0].originalWidthMm} × ${interiorPages[0].originalHeightMm} mm • Clique para trocar`
                    : 'Arraste o PDF ou clique para selecionar'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Cover Interpretation (aparece discretamente só quando capa é carregada) */}
        {hasCover && (
          <div className="w-full bg-[#1a1c25]/85 border border-slate-800 rounded-xl px-4 py-2.5 mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-blue-300 font-medium">
                Capa ({coverPages.length} págs):
              </span>
              {coverDetectedAsSpread && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/20 border border-blue-500/40 text-blue-300 font-medium">
                  Lâmina aberta detectada
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'spread-1', label: 'Lâmina aberta' },
                  { id: '2-pages', label: '2 págs' },
                  { id: '4-pages', label: '4 págs' },
                ] as Array<{ id: CoverInterpretation; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => setCoverInterpretation(opt.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                    coverInterpretation === opt.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-center gap-3 mb-4">
          <p className="text-xs text-slate-400">
            Você pode carregar apenas um ou os dois arquivos
          </p>
          {canBuild && (
            <button
              onClick={() => resetProject()}
              className="flex items-center gap-1 text-xs text-red-400 hover:text-red-300 underline cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              Zerar tudo
            </button>
          )}
        </div>

        {/* Seletor discreto de encadernação */}
        <div className="flex flex-wrap items-center justify-center gap-1.5 mb-4">
          {(
            [
              { id: 'book', label: 'Livro / Revista' },
              { id: 'desk-calendar', label: 'Calendário de Mesa' },
              { id: 'top-pad', label: 'Bloco Wire-o Topo' },
              { id: 'side-wire', label: 'Wire-o Lateral' },
            ] as Array<{ id: BindingMode; label: string }>
          ).map((b) => (
            <button
              key={b.id}
              onClick={() => updateSettings({ bindingMode: b.id })}
              className={`px-3 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                settings.bindingMode === b.id
                  ? 'bg-blue-600/20 border-blue-500/60 text-blue-300'
                  : 'bg-[#1a1c25]/70 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>

        {/* Botão Largo Montar Flipbook */}
        <button
          disabled={!canBuild || isLoading}
          onClick={buildFlipbook}
          className={`w-full py-3.5 rounded-xl font-semibold text-sm transition flex items-center justify-center gap-2 ${
            canBuild && !isLoading
              ? 'bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white shadow-lg shadow-blue-600/25 cursor-pointer'
              : 'bg-[#1c1e27]/90 border border-slate-800 text-slate-400 cursor-not-allowed'
          }`}
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Processando PDF...
            </>
          ) : isCalendarMode ? (
            'Montar calendário'
          ) : (
            'Montar flipbook'
          )}
        </button>
      </main>
    </div>
  );
};
