import React, { useRef, useState } from 'react';
import {
  BookOpen,
  FileUp,
  Layers,
  CheckCircle2,
  Sparkles,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { useFlipbookStore } from '../store/useFlipbookStore';
import type { AssemblyMode, BindingMode, CoverInterpretation } from '../types/flipbook';
import { ParticlesBackground } from './ParticlesBackground';

interface HomeScreenProps {
  onOpenProjectJson?: (file: File) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = () => {
  const {
    coverPages,
    interiorPages,
    assemblyMode,
    coverInterpretation,
    settings,
    isLoading,
    errorMessage,
    setAssemblyMode,
    setCoverInterpretation,
    updateSettings,
    importPdfSection,
    buildFlipbook,
    clearError,
  } = useFlipbookStore();

  const coverInputRef = useRef<HTMLInputElement>(null);
  const interiorInputRef = useRef<HTMLInputElement>(null);

  const [dragCover, setDragCover] = useState(false);
  const [dragInterior, setDragInterior] = useState(false);

  const hasCover = coverPages.length > 0;
  const hasInterior = interiorPages.length > 0;
  const canBuild =
    (assemblyMode === 'cover-only' && hasCover) ||
    (assemblyMode === 'interior-only' && hasInterior) ||
    (assemblyMode === 'both' && (hasCover || hasInterior));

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
    <div className="relative min-h-screen w-full bg-[#14151b] text-slate-100 flex flex-col overflow-hidden">
      <ParticlesBackground density={50} />
      {/* Top Header */}
      <header className="relative z-10 h-16 border-b border-slate-800/80 bg-[#181922]/90 backdrop-blur px-6 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center shadow-lg shadow-blue-500/20">
            <BookOpen className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold tracking-wider text-sm text-white">PRIMACOR GRÁFICA</span>
              <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-400 border border-blue-500/30">
                FLIPBOOK PRO
              </span>
            </div>
            <p className="text-xs text-slate-400">Editor e visualizador editorial 100% no navegador</p>
          </div>
        </div>

        <div className="flex items-center gap-3" />
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center p-6 max-w-5xl mx-auto w-full">
        <div className="text-center mb-8 flex flex-col items-center">
          <img
            src="/logo-primacor.png"
            alt="PRIMACOR Gráfica"
            className="h-24 md:h-28 w-auto object-contain mb-4 drop-shadow-2xl"
          />
          <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight mb-2">
            Monte seu Flipbook Editorial
          </h1>
          <p className="text-sm text-slate-400 max-w-xl mx-auto">
            Importe a <span className="text-blue-400 font-medium">CAPA</span> e/ou o{' '}
            <span className="text-purple-400 font-medium">MIOLO</span> em PDF, ajuste cortes em milímetros,
            gire ou espelhe páginas e exporte um único arquivo HTML para seu cliente.
          </p>
        </div>

        {errorMessage && (
          <div className="mb-6 w-full max-w-3xl bg-red-500/10 border border-red-500/40 text-red-200 px-4 py-3 rounded-xl flex items-center justify-between gap-3">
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
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full max-w-4xl mb-8">
          {/* CAPA (AZUL) */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragCover(true);
            }}
            onDragLeave={() => setDragCover(false)}
            onDrop={(e) => handleDrop(e, 'cover')}
            onClick={() => coverInputRef.current?.click()}
            className={`relative group rounded-2xl border-2 border-dashed p-7 flex flex-col items-center justify-center text-center transition-all cursor-pointer min-h-[250px] ${
              dragCover
                ? 'border-blue-400 bg-blue-500/15 scale-[1.01]'
                : hasCover
                ? 'border-blue-500/60 bg-[#1a2030]'
                : 'border-slate-700/80 bg-[#1a1c25] hover:border-blue-500/50 hover:bg-[#1d212e]'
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

            <div className="w-14 h-14 rounded-2xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center mb-4 group-hover:scale-105 transition">
              {hasCover ? (
                <CheckCircle2 className="w-7 h-7 text-blue-400" />
              ) : (
                <FileUp className="w-7 h-7 text-blue-400" />
              )}
            </div>

            <span className="text-xs font-bold uppercase tracking-widest text-blue-400 mb-1">
              CAPA DO LIVRO
            </span>
            <h2 className="text-lg font-semibold text-white mb-1">
              {hasCover ? 'Capa carregada' : 'Arraste o PDF da Capa'}
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              {hasCover
                ? `${coverPages.length} página(s) • ${coverPages[0].originalWidthMm} × ${coverPages[0].originalHeightMm} mm`
                : 'Aceita PDF de 2 páginas (capa + contracapa) ou 4 páginas (com 2ª e 3ª capas)'}
            </p>

            <span className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-blue-600/20 text-blue-300 border border-blue-500/30">
              {hasCover ? 'Clique para substituir PDF' : 'Selecionar arquivo PDF'}
            </span>
          </div>

          {/* MIOLO (ROXO) */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragInterior(true);
            }}
            onDragLeave={() => setDragInterior(false)}
            onDrop={(e) => handleDrop(e, 'interior')}
            onClick={() => interiorInputRef.current?.click()}
            className={`relative group rounded-2xl border-2 border-dashed p-7 flex flex-col items-center justify-center text-center transition-all cursor-pointer min-h-[250px] ${
              dragInterior
                ? 'border-purple-400 bg-purple-500/15 scale-[1.01]'
                : hasInterior
                ? 'border-purple-500/60 bg-[#211c2e]'
                : 'border-slate-700/80 bg-[#1a1c25] hover:border-purple-500/50 hover:bg-[#201d2b]'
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

            <div className="w-14 h-14 rounded-2xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center mb-4 group-hover:scale-105 transition">
              {hasInterior ? (
                <CheckCircle2 className="w-7 h-7 text-purple-400" />
              ) : (
                <Layers className="w-7 h-7 text-purple-400" />
              )}
            </div>

            <span className="text-xs font-bold uppercase tracking-widest text-purple-400 mb-1">
              MIOLO DO LIVRO
            </span>
            <h2 className="text-lg font-semibold text-white mb-1">
              {hasInterior ? 'Miolo carregado' : 'Arraste o PDF do Miolo'}
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              {hasInterior
                ? `${interiorPages.length} página(s) • ${interiorPages[0].originalWidthMm} × ${interiorPages[0].originalHeightMm} mm`
                : 'Suporta catálogos, revistas e livros com 300+ páginas'}
            </p>

            <span className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-purple-600/20 text-purple-300 border border-purple-500/30">
              {hasInterior ? 'Clique para substituir PDF' : 'Selecionar arquivo PDF'}
            </span>
          </div>
        </div>

        {/* Cover Interpretation Selector (when cover is loaded) */}
        {hasCover && (
          <div className="w-full max-w-4xl bg-[#1a1c25] border border-slate-800 rounded-xl p-4 mb-6 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-left">
              <p className="text-xs font-semibold text-blue-400 uppercase tracking-wider">
                Interpretação da Capa ({coverPages.length} páginas detectadas)
              </p>
              <p className="text-xs text-slate-400">
                Ordem no livro: Capa → 2ª Capa (se houver) → Miolo → 3ª Capa (se houver) → Contracapa
              </p>
            </div>
            <div className="flex items-center gap-1.5 bg-[#14151b] p-1 rounded-lg border border-slate-800">
              {(
                [
                  { id: 'auto', label: 'Automático' },
                  { id: '2-pages', label: '2 págs (Capa + Contracapa)' },
                  { id: '4-pages', label: '4 págs (c/ 2ª e 3ª)' },
                ] as Array<{ id: CoverInterpretation; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => setCoverInterpretation(opt.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition cursor-pointer ${
                    coverInterpretation === opt.id
                      ? 'bg-blue-600 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Seletor de Modo de Encadernação */}
        <div className="w-full max-w-4xl bg-[#1a1c25] border border-slate-800 rounded-xl p-4 mb-5">
          <p className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2.5 text-left">
            Modo de Encadernação
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              [
                { id: 'book', label: 'Livro / Revista', desc: 'Lombada lateral, págs duplas' },
                { id: 'desk-calendar', label: 'Calendário de Mesa', desc: 'Wire-o no topo + cavalete' },
                { id: 'top-pad', label: 'Bloco / Caderno Topo', desc: 'Wire-o no topo, sem base' },
                { id: 'side-wire', label: 'Wire-o Lateral', desc: 'Espiral à esquerda' },
              ] as Array<{ id: BindingMode; label: string; desc: string }>
            ).map((b) => (
              <button
                key={b.id}
                onClick={() => updateSettings({ bindingMode: b.id })}
                className={`p-2.5 rounded-lg border text-left transition cursor-pointer ${
                  settings.bindingMode === b.id
                    ? 'bg-blue-600/20 border-blue-500 text-white shadow'
                    : 'bg-[#14151b] border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <div className="text-xs font-semibold">{b.label}</div>
                <div className="text-[10px] opacity-75 mt-0.5">{b.desc}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Assembly Mode & Build Button */}
        <div className="flex flex-col sm:flex-row items-center gap-4">
          <div className="flex items-center gap-1 bg-[#1a1c25] p-1.5 rounded-xl border border-slate-800">
            {(
              [
                { id: 'cover-only', label: 'Só capa' },
                { id: 'interior-only', label: 'Só miolo' },
                { id: 'both', label: 'Capa + miolo juntos' },
              ] as Array<{ id: AssemblyMode; label: string }>
            ).map((mode) => (
              <button
                key={mode.id}
                onClick={() => setAssemblyMode(mode.id)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  assemblyMode === mode.id
                    ? 'bg-slate-700 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <button
            disabled={!canBuild || isLoading}
            onClick={buildFlipbook}
            className={`flex items-center gap-2.5 px-7 py-3 rounded-xl font-semibold text-sm transition shadow-lg ${
              canBuild && !isLoading
                ? 'bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white shadow-blue-600/25 cursor-pointer'
                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
            }`}
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Processando PDF...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Montar flipbook
              </>
            )}
          </button>
        </div>
      </main>
    </div>
  );
};
