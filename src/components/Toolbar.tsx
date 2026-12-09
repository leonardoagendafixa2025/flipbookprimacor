import React from 'react';
import {
  BookOpen,
  Download,
  FilePlus2,
  FolderOpen,
  Maximize,
  PanelLeft,
  Redo2,
  Ruler,
  Scissors,
  Settings,
  Share2,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
  RotateCw,
  FlipHorizontal,
} from 'lucide-react';
import { useFlipbookStore, useTabPages } from '../store/useFlipbookStore';
import type { ActiveTab, BindingMode } from '../types/flipbook';

interface ToolbarProps {
  onOpenCropModal: () => void;
  onOpenInsertModal: () => void;
  onOpenExportModal: () => void;
  onOpenShortcutsModal: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  onOpenCropModal,
  onOpenInsertModal,
  onOpenExportModal,
  onOpenShortcutsModal,
}) => {
  const pages = useTabPages();
  const {
    projectName,
    activeTab,
    setActiveTab,
    showThumbnails,
    setShowThumbnails,
    currentPageIndex,
    zoom,
    setZoom,
    undoStack,
    redoStack,
    undo,
    redo,
    selectedPageIds,
    deletePages,
    rotatePages,
    mirrorPages,
    settings,
    updateSettings,
    setViewMode,
    resetProject,
  } = useFlipbookStore();

  const targetIds =
    selectedPageIds.length > 0
      ? selectedPageIds
      : pages[currentPageIndex]
      ? [pages[currentPageIndex].id]
      : [];

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const handleShare = () => {
    onOpenExportModal();
  };

  return (
    <header className="h-14 bg-[#181922] border-b border-slate-800/90 px-2.5 flex items-center justify-between gap-1.5 shrink-0 overflow-x-auto">
      {/* Esquerda: Logo + Nome + Abas Capa/Miolo/Livro Completo */}
      <div className="flex items-center gap-2 shrink-0">
        <div
          onClick={() => setViewMode('home')}
          className="flex items-center gap-2 cursor-pointer group"
          title="Voltar para tela inicial"
        >
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
            <BookOpen className="w-4 h-4 text-white" />
          </div>
          <div className="hidden xl:block">
            <div className="text-xs font-bold text-white leading-tight">PRIMACOR</div>
            <div className="text-[10px] text-slate-400 leading-tight truncate max-w-[120px]">
              {projectName}
            </div>
          </div>
        </div>

        {/* Seletor de Encadernação */}
        <select
          value={settings.bindingMode}
          onChange={(e) => {
            updateSettings({ bindingMode: e.target.value as BindingMode });
            useFlipbookStore.getState().setCurrentPageIndex(0);
          }}
          className="bg-[#12131a] border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer"
          title="Modo de encadernação"
        >
          <option value="book">📖 Livro / Revista</option>
          <option value="desk-calendar">📅 Calendário de Mesa</option>
          <option value="top-pad">🗒️ Bloco Wire-o Topo</option>
          <option value="side-wire">📒 Wire-o Lateral</option>
        </select>

        {/* Abas Capa | Miolo | Livro completo (adaptadas ao modo) */}
        <div className="flex items-center bg-[#12131a] p-1 rounded-lg border border-slate-800">
          {(
            settings.bindingMode === 'desk-calendar' || settings.bindingMode === 'top-pad'
              ? [
                  { id: 'cover', label: 'Capa/Base', activeClass: 'bg-emerald-600 text-white' },
                  { id: 'interior', label: 'Folhas', activeClass: 'bg-cyan-600 text-white' },
                  { id: 'full', label: 'Calendário', activeClass: 'bg-slate-700 text-white' },
                ]
              : [
                  { id: 'cover', label: 'Capa', activeClass: 'bg-blue-600 text-white' },
                  { id: 'interior', label: 'Miolo', activeClass: 'bg-purple-600 text-white' },
                  { id: 'full', label: 'Livro completo', activeClass: 'bg-slate-700 text-white' },
                ]
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as ActiveTab)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                activeTab === tab.id ? tab.activeClass : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Centro: Miniaturas, Contador, Zoom, Edição */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          onClick={() => setShowThumbnails(!showThumbnails)}
          className={`p-1.5 rounded-lg border text-xs cursor-pointer ${
            showThumbnails
              ? 'bg-slate-700/70 border-slate-600 text-white'
              : 'border-transparent text-slate-400 hover:bg-slate-800'
          }`}
          title="Mostrar/ocultar miniaturas"
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        <span className="px-2 text-xs font-mono text-slate-300">
          {pages.length > 0 ? `${currentPageIndex + 1} / ${pages.length}` : '0 / 0'}
        </span>

        <div className="h-4 w-px bg-slate-800 mx-1" />

        <button
          onClick={() => setZoom(zoom - 0.15)}
          className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 cursor-pointer"
          title="Diminuir zoom"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          onClick={() => setZoom(1)}
          className="px-2 py-1 rounded-lg hover:bg-slate-800 text-xs font-mono text-slate-300 cursor-pointer"
          title="Ajustar à tela (100%)"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          onClick={() => setZoom(zoom + 0.15)}
          className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 cursor-pointer"
          title="Aumentar zoom"
        >
          <ZoomIn className="w-4 h-4" />
        </button>

        <div className="h-4 w-px bg-slate-800 mx-1" />

        <button
          onClick={onOpenCropModal}
          disabled={pages.length === 0}
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-slate-800 text-amber-400 text-xs font-medium disabled:opacity-30 cursor-pointer"
          title="Cortar em mm"
        >
          <Scissors className="w-4 h-4" />
          <span className="hidden lg:inline">Cortar</span>
        </button>

        <button
          onClick={() => rotatePages(targetIds, 90)}
          disabled={targetIds.length === 0}
          className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 disabled:opacity-30 cursor-pointer"
          title="Girar 90°"
        >
          <RotateCw className="w-4 h-4" />
        </button>

        <button
          onClick={() => mirrorPages(targetIds, 'x')}
          disabled={targetIds.length === 0}
          className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 disabled:opacity-30 cursor-pointer"
          title="Espelhar horizontal"
        >
          <FlipHorizontal className="w-4 h-4" />
        </button>

        <button
          onClick={undo}
          disabled={undoStack.length === 0}
          className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 disabled:opacity-30 cursor-pointer"
          title="Desfazer (Ctrl+Z)"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          onClick={redo}
          disabled={redoStack.length === 0}
          className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 disabled:opacity-30 cursor-pointer"
          title="Refazer (Ctrl+Y)"
        >
          <Redo2 className="w-4 h-4" />
        </button>

        <button
          onClick={onOpenInsertModal}
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-slate-800 text-slate-200 text-xs cursor-pointer"
          title="Incluir página"
        >
          <FilePlus2 className="w-4 h-4 text-emerald-400" />
          <span className="hidden xl:inline">Incluir</span>
        </button>

        <button
          onClick={() => {
            if (targetIds.length > 0 && window.confirm(`Excluir ${targetIds.length} página(s)?`)) {
              deletePages(targetIds);
            }
          }}
          disabled={targetIds.length === 0}
          className="p-1.5 rounded-lg hover:bg-red-500/20 text-red-400 disabled:opacity-30 cursor-pointer"
          title="Excluir página(s)"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Direita: Medidas (1 clique), Tela cheia, Baixar, Compartilhar, Config, Abrir PDF (azul) */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          onClick={() => updateSettings({ showMeasures: !settings.showMeasures })}
          className={`flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
            settings.showMeasures
              ? 'bg-blue-600 border-blue-500 text-white shadow'
              : 'bg-[#222430] border-slate-700 text-slate-300 hover:text-white'
          }`}
          title="Mostrar/ocultar medidas em mm"
        >
          <Ruler className="w-3.5 h-3.5" />
          <span className="hidden 2xl:inline">Medidas</span>
        </button>

        <button
          onClick={handleToggleFullscreen}
          className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 cursor-pointer"
          title="Tela cheia"
        >
          <Maximize className="w-4 h-4" />
        </button>

        <button
          onClick={onOpenExportModal}
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#222430] hover:bg-[#2c3040] border border-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
          title="Exportar HTML / PDF / Projeto"
        >
          <Download className="w-3.5 h-3.5 text-emerald-400" />
          <span className="hidden xl:inline">Exportar</span>
        </button>

        <button
          onClick={handleShare}
          className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 cursor-pointer"
          title="Compartilhar / Exportar HTML"
        >
          <Share2 className="w-4 h-4" />
        </button>

        <button
          onClick={onOpenShortcutsModal}
          className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 cursor-pointer"
          title="Configurações e Atalhos"
        >
          <Settings className="w-4 h-4" />
        </button>

        <button
          onClick={() => resetProject()}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow cursor-pointer"
          title="Zerar projeto atual e abrir novos PDFs"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          Abrir PDF
        </button>
      </div>
    </header>
  );
};
