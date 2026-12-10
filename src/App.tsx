import { useEffect, useState } from 'react';
import { AlertTriangle, BookOpen, Building2, UserCheck } from 'lucide-react';
import { useFlipbookStore } from './store/useFlipbookStore';
import { usePlatformStore } from './store/usePlatformStore';
import { HomeScreen } from './components/HomeScreen';
import { Toolbar } from './components/Toolbar';
import { PagesSidebar } from './components/PagesSidebar';
import { FlipbookViewer } from './components/FlipbookViewer';
import { CropModal } from './components/CropModal';
import { InsertPageModal } from './components/InsertPageModal';
import { ExportHtmlModal } from './components/ExportHtmlModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { AdminDashboard } from './components/platform/AdminDashboard';
import { ClientPortal } from './components/platform/ClientPortal';
import { importProjectJson } from './services/exportService';

export function App() {
  const {
    viewMode,
    undo,
    redo,
    loadProjectFromJson,
    sizeMismatchWarning,
    standardizePageSizes,
    dismissSizeMismatch,
  } = useFlipbookStore();

  const { activeArea, setActiveArea, syncFromSupabase } = usePlatformStore();

  useEffect(() => {
    syncFromSupabase();
  }, [syncFromSupabase]);

  const [cropOpen, setCropOpen] = useState(false);
  const [insertOpen, setInsertOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  // Atalhos globais Ctrl+Z / Ctrl+Y
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo]);

  const handleOpenProjectJson = async (file: File) => {
    try {
      const data = await importProjectJson(file);
      loadProjectFromJson(data);
    } catch {
      alert('Não foi possível abrir o arquivo de projeto.');
    }
  };

  const renderPlatformSwitcher = () => (
    <div className="fixed bottom-4 right-4 z-50 flex items-center gap-1 bg-[#181a24]/95 backdrop-blur border border-slate-700/80 p-1 rounded-full shadow-2xl">
      <button
        onClick={() => setActiveArea('studio')}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
          activeArea === 'studio'
            ? 'bg-blue-600 text-white shadow'
            : 'text-slate-300 hover:text-white'
        }`}
      >
        <BookOpen className="w-3.5 h-3.5" />
        Estúdio Flipbook
      </button>
      <button
        onClick={() => setActiveArea('admin')}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
          activeArea === 'admin'
            ? 'bg-purple-600 text-white shadow'
            : 'text-slate-300 hover:text-white'
        }`}
      >
        <Building2 className="w-3.5 h-3.5" />
        Painel Gráfica
      </button>
      <button
        onClick={() => setActiveArea('client')}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
          activeArea === 'client'
            ? 'bg-emerald-600 text-white shadow'
            : 'text-slate-300 hover:text-white'
        }`}
      >
        <UserCheck className="w-3.5 h-3.5" />
        Portal Cliente
      </button>
    </div>
  );

  if (activeArea === 'admin') {
    return (
      <div className="h-screen w-screen flex flex-col bg-[#13151b] text-slate-100 overflow-hidden">
        <AdminDashboard />
        {renderPlatformSwitcher()}
      </div>
    );
  }

  if (activeArea === 'client') {
    return (
      <div className="h-screen w-screen flex flex-col bg-[#13151b] text-slate-100 overflow-hidden">
        <ClientPortal />
        {renderPlatformSwitcher()}
      </div>
    );
  }

  if (viewMode === 'home') {
    return (
      <>
        <HomeScreen onOpenProjectJson={handleOpenProjectJson} />
        {renderPlatformSwitcher()}
      </>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-[#14151b] text-slate-100 overflow-hidden">
      <Toolbar
        onOpenCropModal={() => setCropOpen(true)}
        onOpenInsertModal={() => setInsertOpen(true)}
        onOpenExportModal={() => setExportOpen(true)}
        onOpenShortcutsModal={() => setShortcutsOpen(true)}
      />

      {sizeMismatchWarning && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 flex items-center justify-between text-xs text-amber-200 shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Algumas páginas possuem tamanhos diferentes. Deseja padronizar todas para o formato da primeira página?
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={standardizePageSizes}
              className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold cursor-pointer"
            >
              Padronizar tamanhos
            </button>
            <button
              onClick={dismissSizeMismatch}
              className="px-2 py-1 text-amber-300 hover:text-white cursor-pointer"
            >
              Ignorar
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 flex overflow-hidden">
        <PagesSidebar onOpenCropModal={() => setCropOpen(true)} />
        <FlipbookViewer />
      </div>

      <CropModal isOpen={cropOpen} onClose={() => setCropOpen(false)} />
      <InsertPageModal isOpen={insertOpen} onClose={() => setInsertOpen(false)} />
      <ExportHtmlModal isOpen={exportOpen} onClose={() => setExportOpen(false)} />
      <ShortcutsModal isOpen={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      {renderPlatformSwitcher()}
    </div>
  );
}

export default App;
