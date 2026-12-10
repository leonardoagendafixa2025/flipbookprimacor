import { useMemo } from 'react';
import { create } from 'zustand';
import type {
  ActiveTab,
  AssemblyMode,
  AssetRecord,
  CoverInterpretation,
  CropMargins,
  FlipbookSettings,
  HistorySnapshot,
  PageItem,
  WireOSettings,
} from '../types/flipbook';
import { clearRenderCacheForAsset, inspectPdf, releasePdfDocument } from '../services/pdfService';
import { getEffectivePageSizeMm } from '../utils/units';
import {
  clearProjectIndexedDB,
  loadProjectFromIndexedDB,
  saveProjectToIndexedDB,
} from '../services/storageService';

function uid(prefix = 'id'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}-${Date.now().toString(36)}`;
}

const DEFAULT_WIRE_O: WireOSettings = {
  color: 'silver',
  pitch: '3:1',
  holeMarginMm: 6.5,
  holeDiameterMm: 4.0,
  wireDiameterMm: 1.2,
  baseAngleDeg: 10,
  perspectiveMode: 'front',
  showBase: true,
  deskSurface: 'table',
};

const DEFAULT_SETTINGS: FlipbookSettings = {
  bindingMode: 'book',
  wireO: DEFAULT_WIRE_O,
  flipDuration: 650,
  flipIntensity: 0.75,
  soundEnabled: false,
  showMeasures: false,
  paperThicknessMm: 0.1,
  paperWeightGsm: 115,
  unit: 'mm',
};

interface FlipbookState {
  viewMode: 'home' | 'editor';
  projectName: string;
  assemblyMode: AssemblyMode;
  coverInterpretation: CoverInterpretation;
  activeTab: ActiveTab;

  coverPages: PageItem[];
  interiorPages: PageItem[];
  assets: Record<string, AssetRecord>;

  selectedPageIds: string[];
  lastSelectedId: string | null;
  currentPageIndex: number; // 0 = livro fechado na capa
  zoom: number;
  showThumbnails: boolean;

  settings: FlipbookSettings;
  undoStack: HistorySnapshot[];
  redoStack: HistorySnapshot[];

  isLoading: boolean;
  errorMessage: string | null;
  sizeMismatchWarning: boolean;

  // Actions
  setViewMode: (mode: 'home' | 'editor') => void;
  setProjectName: (name: string) => void;
  setAssemblyMode: (mode: AssemblyMode) => void;
  setCoverInterpretation: (interp: CoverInterpretation) => void;
  setActiveTab: (tab: ActiveTab) => void;
  setCurrentPageIndex: (index: number) => void;
  setZoom: (zoom: number) => void;
  setShowThumbnails: (show: boolean) => void;
  updateSettings: (partial: Partial<FlipbookSettings>) => void;
  updateWireO: (partial: Partial<WireOSettings>) => void;
  clearError: () => void;
  dismissSizeMismatch: () => void;

  // Importação
  importPdfSection: (section: 'cover' | 'interior', file: File) => Promise<void>;
  clearSection: (section: 'cover' | 'interior') => Promise<void>;
  buildFlipbook: () => void;

  // Seleção
  selectPage: (id: string, mode?: 'single' | 'toggle' | 'range') => void;
  selectAllPages: () => void;
  clearSelection: () => void;

  // Edição de páginas (com Undo/Redo)
  rotatePages: (ids: string[], deltaDeg: 90 | -90 | 180) => void;
  mirrorPages: (ids: string[], axis: 'x' | 'y') => void;
  applyCrop: (ids: string[], crop: CropMargins) => void;
  resetCrop: (ids: string[]) => void;
  deletePages: (ids: string[]) => void;
  duplicatePages: (ids: string[]) => void;
  reorderPage: (fromIndex: number, toIndex: number) => void;
  insertBlankPage: (position: 'before' | 'after' | 'end', targetId?: string, widthMm?: number, heightMm?: number) => void;
  insertImagePage: (file: File, position: 'before' | 'after' | 'end', targetId?: string) => Promise<void>;
  insertPdfPages: (file: File, position: 'before' | 'after' | 'end', targetId?: string) => Promise<void>;
  standardizePageSizes: () => void;

  // Undo / Redo
  undo: () => void;
  redo: () => void;

  // Persistência
  autosave: () => Promise<void>;
  restoreFromIndexedDB: () => Promise<boolean>;
  resetProject: () => Promise<void>;
  loadProjectFromJson: (data: {
    projectName: string;
    assemblyMode: AssemblyMode;
    coverInterpretation: CoverInterpretation;
    coverPages: PageItem[];
    interiorPages: PageItem[];
    settings: FlipbookSettings;
    assets: Record<string, AssetRecord>;
  }) => void;
}

export function isCoverFullSpread(
  coverPages: PageItem[],
  interiorPages: PageItem[],
  coverInterpretation: CoverInterpretation
): boolean {
  if (coverPages.length === 0) return false;
  if (coverInterpretation === 'spread-1' || coverInterpretation === 'spread-2') return true;
  if (coverInterpretation === '2-pages' || coverInterpretation === '4-pages') return false;

  // Detecção automática: capa em 1 ou 2 lâminas largas
  if (coverPages.length > 2) return false;
  const cSize = getEffectivePageSizeMm(coverPages[0]);
  if (interiorPages.length > 0) {
    const iSize = getEffectivePageSizeMm(interiorPages[0]);
    return cSize.width >= iSize.width * 1.65;
  }
  return coverPages.length === 1 && cSize.width / Math.max(1, cSize.height) >= 1.25;
}

function splitSpreadPage(
  page: PageItem,
  side: 'left' | 'right',
  spineMm: number,
  role: PageItem['role'],
  label: string
): PageItem {
  const eff = getEffectivePageSizeMm(page);
  const halfW = Math.max(10, Math.round(((eff.width - spineMm) / 2) * 10) / 10);
  const discardOtherHalf = eff.width - halfW;

  // Aplica corte adicional correspondente ao lado (respeitando rotação 0/180 ou 90/270)
  const crop = { ...page.crop };
  if (page.rotation === 0) {
    if (side === 'right') crop.left += discardOtherHalf;
    else crop.right += discardOtherHalf;
  } else if (page.rotation === 180) {
    if (side === 'right') crop.right += discardOtherHalf;
    else crop.left += discardOtherHalf;
  } else if (page.rotation === 90) {
    if (side === 'right') crop.bottom += discardOtherHalf;
    else crop.top += discardOtherHalf;
  } else {
    if (side === 'right') crop.top += discardOtherHalf;
    else crop.bottom += discardOtherHalf;
  }

  return {
    ...page,
    id: `${page.id}__${role}`,
    role,
    crop,
    label,
  };
}

function getVisiblePagesForTab(state: Pick<FlipbookState, 'activeTab' | 'assemblyMode' | 'coverInterpretation' | 'coverPages' | 'interiorPages'>): PageItem[] {
  if (state.activeTab === 'cover') return state.coverPages;
  if (state.activeTab === 'interior') return state.interiorPages;

  // 'full' -> Livro completo montado
  if (state.assemblyMode === 'cover-only') {
    if (isCoverFullSpread(state.coverPages, state.interiorPages, state.coverInterpretation)) {
      const c0 = state.coverPages[0];
      const front = splitSpreadPage(c0, 'right', 0, 'cover-front', '1ª Capa');
      const back = splitSpreadPage(c0, 'left', 0, 'cover-back', 'Contracapa');
      if (state.coverPages.length >= 2) {
        const c1 = state.coverPages[1];
        const innerFront = splitSpreadPage(c1, 'left', 0, 'cover-inner-front', '2ª Capa');
        const innerBack = splitSpreadPage(c1, 'right', 0, 'cover-inner-back', '3ª Capa');
        return [front, innerFront, innerBack, back];
      }
      return [front, back];
    }
    return state.coverPages;
  }
  if (state.assemblyMode === 'interior-only') return state.interiorPages;

  const cover = state.coverPages;
  const interior = state.interiorPages;
  if (cover.length === 0) return interior;
  if (interior.length === 0) return cover;

  // Se a capa veio como lâmina aberta inteira (Contracapa + Lombada + Capa), fatia automaticamente
  if (isCoverFullSpread(cover, interior, state.coverInterpretation)) {
    const c0 = cover[0];
    const cSize = getEffectivePageSizeMm(c0);
    const iSize = getEffectivePageSizeMm(interior[0]);
    const rawDiff = cSize.width - iSize.width * 2;
    const spineMm = rawDiff > 0.5 && rawDiff < cSize.width * 0.25 ? Math.round(rawDiff * 10) / 10 : 0;

    const front = splitSpreadPage(c0, 'right', spineMm, 'cover-front', '1ª Capa');
    const back = splitSpreadPage(c0, 'left', spineMm, 'cover-back', 'Contracapa');

    if (cover.length >= 2 && state.coverInterpretation !== 'spread-1') {
      const c1 = cover[1];
      const innerFront = splitSpreadPage(c1, 'left', spineMm, 'cover-inner-front', '2ª Capa');
      const innerBack = splitSpreadPage(c1, 'right', spineMm, 'cover-inner-back', '3ª Capa');
      return [front, innerFront, ...interior, innerBack, back];
    }
    return [front, ...interior, back];
  }

  // Interpretação da capa em páginas separadas: 2 páginas (capa + contracapa) ou 4 páginas (capa, 2ª capa, 3ª capa, contracapa)
  const is4Pages =
    state.coverInterpretation === '4-pages' ||
    (state.coverInterpretation === 'auto' && cover.length >= 4);

  if (is4Pages && cover.length >= 4) {
    const front = cover[0];
    const innerFront = cover[1];
    const innerBack = cover[cover.length - 2];
    const back = cover[cover.length - 1];
    return [front, innerFront, ...interior, innerBack, back];
  }

  // 2 páginas (ou fallback se tiver < 4): primeira é capa, última é contracapa
  if (cover.length >= 2) {
    const front = cover[0];
    const back = cover[cover.length - 1];
    return [front, ...interior, back];
  }

  return [...cover, ...interior];
}

export function useAssembledPages(): PageItem[] {
  const assemblyMode = useFlipbookStore((s) => s.assemblyMode);
  const coverInterpretation = useFlipbookStore((s) => s.coverInterpretation);
  const coverPages = useFlipbookStore((s) => s.coverPages);
  const interiorPages = useFlipbookStore((s) => s.interiorPages);

  return useMemo(
    () =>
      getVisiblePagesForTab({
        activeTab: 'full',
        assemblyMode,
        coverInterpretation,
        coverPages,
        interiorPages,
      }),
    [assemblyMode, coverInterpretation, coverPages, interiorPages]
  );
}

export function useTabPages(): PageItem[] {
  const activeTab = useFlipbookStore((s) => s.activeTab);
  const assemblyMode = useFlipbookStore((s) => s.assemblyMode);
  const coverInterpretation = useFlipbookStore((s) => s.coverInterpretation);
  const coverPages = useFlipbookStore((s) => s.coverPages);
  const interiorPages = useFlipbookStore((s) => s.interiorPages);

  return useMemo(
    () =>
      getVisiblePagesForTab({
        activeTab,
        assemblyMode,
        coverInterpretation,
        coverPages,
        interiorPages,
      }),
    [activeTab, assemblyMode, coverInterpretation, coverPages, interiorPages]
  );
}

function pushHistory(state: FlipbookState): Partial<FlipbookState> {
  const snapshot: HistorySnapshot = {
    coverPages: structuredClone(state.coverPages),
    interiorPages: structuredClone(state.interiorPages),
    assemblyMode: state.assemblyMode,
    coverInterpretation: state.coverInterpretation,
  };
  return {
    undoStack: [...state.undoStack, snapshot],
    redoStack: [],
  };
}

function checkSizeMismatch(pages: PageItem[]): boolean {
  if (pages.length <= 1) return false;
  const firstW = Math.round(pages[0].originalWidthMm);
  const firstH = Math.round(pages[0].originalHeightMm);
  return pages.some(
    (p) => Math.abs(Math.round(p.originalWidthMm) - firstW) > 2 || Math.abs(Math.round(p.originalHeightMm) - firstH) > 2
  );
}

export const useFlipbookStore = create<FlipbookState>((set, get) => ({
  viewMode: 'home',
  projectName: 'Catálogo Primacor',
  assemblyMode: 'both',
  coverInterpretation: 'auto',
  activeTab: 'full',

  coverPages: [],
  interiorPages: [],
  assets: {},

  selectedPageIds: [],
  lastSelectedId: null,
  currentPageIndex: 0,
  zoom: 1,
  showThumbnails: true,

  settings: DEFAULT_SETTINGS,
  undoStack: [],
  redoStack: [],

  isLoading: false,
  errorMessage: null,
  sizeMismatchWarning: false,

  setViewMode: (viewMode) => set({ viewMode, currentPageIndex: 0 }),
  setProjectName: (projectName) => set({ projectName }),
  setAssemblyMode: (assemblyMode) => set({ assemblyMode, currentPageIndex: 0 }),
  setCoverInterpretation: (coverInterpretation) => set({ coverInterpretation, currentPageIndex: 0 }),
  setActiveTab: (activeTab) => set({ activeTab, selectedPageIds: [], currentPageIndex: 0 }),
  setCurrentPageIndex: (currentPageIndex) => set({ currentPageIndex }),
  setZoom: (zoom) => set({ zoom: Math.min(3, Math.max(0.4, zoom)) }),
  setShowThumbnails: (showThumbnails) => set({ showThumbnails }),
  updateSettings: (partial) => set((s) => ({ settings: { ...s.settings, ...partial } })),
  updateWireO: (partial) =>
    set((s) => ({
      settings: {
        ...s.settings,
        wireO: { ...s.settings.wireO, ...partial },
      },
    })),
  clearError: () => set({ errorMessage: null }),
  dismissSizeMismatch: () => set({ sizeMismatchWarning: false }),

  importPdfSection: async (section, file) => {
    set({ isLoading: true, errorMessage: null });
    try {
      const buffer = await file.arrayBuffer();
      const assetId = uid('pdf');
      const info = await inspectPdf(assetId, buffer);

      const newAsset: AssetRecord = {
        id: assetId,
        name: file.name,
        type: 'pdf',
        data: buffer,
        mimeType: 'application/pdf',
        pageCount: info.numPages,
      };

      const newPages: PageItem[] = info.pagesMeta.map((meta, idx) => ({
        id: uid('pg'),
        section,
        role: section === 'cover' ? (idx === 0 ? 'cover-front' : 'cover-back') : 'interior',
        sourceType: 'pdf',
        assetId,
        sourcePageIndex: idx,
        originalWidthMm: meta.widthMm,
        originalHeightMm: meta.heightMm,
        boxesMm: meta.boxesMm,
        rotation: 0,
        flipX: false,
        flipY: false,
        crop: { top: 0, bottom: 0, left: 0, right: 0 },
        label: `${section === 'cover' ? 'Capa' : 'Miolo'} ${idx + 1}`,
      }));

      set((state) => {
        // Libera PDFs antigos da seção substituída para não acumular memória nem misturar
        const oldSectionPages = section === 'cover' ? state.coverPages : state.interiorPages;
        const otherSectionPages = section === 'cover' ? state.interiorPages : state.coverPages;
        const stillUsedAssetIds = new Set(otherSectionPages.map((p) => p.assetId).filter(Boolean));
        const nextAssets = { ...state.assets };
        oldSectionPages.forEach((p) => {
          if (p.assetId && !stillUsedAssetIds.has(p.assetId)) {
            releasePdfDocument(p.assetId);
            delete nextAssets[p.assetId];
          }
        });
        nextAssets[assetId] = newAsset;

        const nextCover = section === 'cover' ? newPages : state.coverPages;
        const nextInterior = section === 'interior' ? newPages : state.interiorPages;

        // Ajusta assemblyMode automaticamente se só um estiver preenchido
        let nextMode = state.assemblyMode;
        if (nextCover.length > 0 && nextInterior.length > 0) nextMode = 'both';
        else if (nextCover.length > 0) nextMode = 'cover-only';
        else if (nextInterior.length > 0) nextMode = 'interior-only';

        const all = [...nextCover, ...nextInterior];
        const isSpreadCover = isCoverFullSpread(nextCover, nextInterior, state.coverInterpretation);
        return {
          ...pushHistory(state),
          assets: nextAssets,
          coverPages: nextCover,
          interiorPages: nextInterior,
          assemblyMode: nextMode,
          projectName: file.name.replace(/\.pdf$/i, '') || state.projectName,
          isLoading: false,
          currentPageIndex: 0,
          sizeMismatchWarning: isSpreadCover ? false : checkSizeMismatch(all),
        };
      });

      await get().autosave();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao importar PDF.';
      set({ isLoading: false, errorMessage: msg });
    }
  },

  clearSection: async (section) => {
    set((state) => {
      const oldSectionPages = section === 'cover' ? state.coverPages : state.interiorPages;
      const otherSectionPages = section === 'cover' ? state.interiorPages : state.coverPages;
      const stillUsedAssetIds = new Set(otherSectionPages.map((p) => p.assetId).filter(Boolean));
      const nextAssets = { ...state.assets };
      oldSectionPages.forEach((p) => {
        if (p.assetId && !stillUsedAssetIds.has(p.assetId)) {
          releasePdfDocument(p.assetId);
          delete nextAssets[p.assetId];
        }
      });

      const nextCover = section === 'cover' ? [] : state.coverPages;
      const nextInterior = section === 'interior' ? [] : state.interiorPages;
      let nextMode: AssemblyMode = 'both';
      if (nextCover.length > 0 && nextInterior.length === 0) nextMode = 'cover-only';
      else if (nextInterior.length > 0 && nextCover.length === 0) nextMode = 'interior-only';

      return {
        assets: nextAssets,
        coverPages: nextCover,
        interiorPages: nextInterior,
        assemblyMode: nextMode,
        selectedPageIds: [],
        currentPageIndex: 0,
      };
    });
    const s = get();
    if (s.coverPages.length === 0 && s.interiorPages.length === 0) {
      await clearProjectIndexedDB();
    } else {
      await get().autosave();
    }
  },

  buildFlipbook: () => {
    set({
      viewMode: 'editor',
      activeTab: 'full',
      currentPageIndex: 0, // REGRA OBRIGATÓRIA: sempre começa fechado
      selectedPageIds: [],
    });
  },

  selectPage: (id, mode = 'single') => {
    const state = get();
    const pages = getVisiblePagesForTab(state);

    if (mode === 'single') {
      set({ selectedPageIds: [id], lastSelectedId: id });
      return;
    }

    if (mode === 'toggle') {
      const exists = state.selectedPageIds.includes(id);
      const next = exists
        ? state.selectedPageIds.filter((x) => x !== id)
        : [...state.selectedPageIds, id];
      set({ selectedPageIds: next, lastSelectedId: id });
      return;
    }

    if (mode === 'range' && state.lastSelectedId) {
      const startIdx = pages.findIndex((p) => p.id === state.lastSelectedId);
      const endIdx = pages.findIndex((p) => p.id === id);
      if (startIdx !== -1 && endIdx !== -1) {
        const [min, max] = [Math.min(startIdx, endIdx), Math.max(startIdx, endIdx)];
        const rangeIds = pages.slice(min, max + 1).map((p) => p.id);
        set({ selectedPageIds: Array.from(new Set([...state.selectedPageIds, ...rangeIds])) });
        return;
      }
    }
    set({ selectedPageIds: [id], lastSelectedId: id });
  },

  selectAllPages: () => {
    const pages = getVisiblePagesForTab(get());
    set({ selectedPageIds: pages.map((p) => p.id) });
  },

  clearSelection: () => set({ selectedPageIds: [], lastSelectedId: null }),

  rotatePages: (ids, deltaDeg) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const mapFn = (p: PageItem): PageItem => {
      if (!idSet.has(p.id)) return p;
      const nextRot = (((p.rotation + deltaDeg) % 360) + 360) % 360;
      return { ...p, rotation: nextRot as 0 | 90 | 180 | 270 };
    };
    set((s) => ({
      ...pushHistory(s),
      coverPages: s.coverPages.map(mapFn),
      interiorPages: s.interiorPages.map(mapFn),
    }));
    get().autosave();
  },

  mirrorPages: (ids, axis) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const mapFn = (p: PageItem): PageItem => {
      if (!idSet.has(p.id)) return p;
      return axis === 'x' ? { ...p, flipX: !p.flipX } : { ...p, flipY: !p.flipY };
    };
    set((s) => ({
      ...pushHistory(s),
      coverPages: s.coverPages.map(mapFn),
      interiorPages: s.interiorPages.map(mapFn),
    }));
    get().autosave();
  },

  applyCrop: (ids, crop) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const mapFn = (p: PageItem): PageItem => (idSet.has(p.id) ? { ...p, crop: { ...crop } } : p);
    set((s) => ({
      ...pushHistory(s),
      coverPages: s.coverPages.map(mapFn),
      interiorPages: s.interiorPages.map(mapFn),
    }));
    get().autosave();
  },

  resetCrop: (ids) => {
    get().applyCrop(ids, { top: 0, bottom: 0, left: 0, right: 0 });
  },

  deletePages: (ids) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    set((s) => ({
      ...pushHistory(s),
      coverPages: s.coverPages.filter((p) => !idSet.has(p.id)),
      interiorPages: s.interiorPages.filter((p) => !idSet.has(p.id)),
      selectedPageIds: s.selectedPageIds.filter((id) => !idSet.has(id)),
      currentPageIndex: 0,
    }));
    get().autosave();
  },

  duplicatePages: (ids) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const dup = (list: PageItem[]) => {
      const out: PageItem[] = [];
      for (const p of list) {
        out.push(p);
        if (idSet.has(p.id)) {
          out.push({ ...structuredClone(p), id: uid('pg'), label: `${p.label || 'Página'} (cópia)` });
        }
      }
      return out;
    };
    set((s) => ({
      ...pushHistory(s),
      coverPages: dup(s.coverPages),
      interiorPages: dup(s.interiorPages),
    }));
    get().autosave();
  },

  reorderPage: (fromIndex, toIndex) => {
    const state = get();
    if (fromIndex === toIndex) return;
    const tab = state.activeTab;

    const reorderList = (list: PageItem[]) => {
      const copy = [...list];
      const [moved] = copy.splice(fromIndex, 1);
      if (!moved) return list;
      copy.splice(toIndex, 0, moved);
      return copy;
    };

    if (tab === 'cover') {
      set((s) => ({ ...pushHistory(s), coverPages: reorderList(s.coverPages) }));
    } else if (tab === 'interior') {
      set((s) => ({ ...pushHistory(s), interiorPages: reorderList(s.interiorPages) }));
    } else {
      // No modo 'full', reordenamos dentro do miolo se ambos forem do miolo
      const full = getVisiblePagesForTab(state);
      const fromPage = full[fromIndex];
      const toPage = full[toIndex];
      if (!fromPage || !toPage) return;
      if (fromPage.section === 'interior' && toPage.section === 'interior') {
        const fIdx = state.interiorPages.findIndex((p) => p.id === fromPage.id);
        const tIdx = state.interiorPages.findIndex((p) => p.id === toPage.id);
        if (fIdx !== -1 && tIdx !== -1) {
          set((s) => ({ ...pushHistory(s), interiorPages: reorderList(s.interiorPages) }));
        }
      }
    }
    get().autosave();
  },

  insertBlankPage: (position, targetId, widthMm = 210, heightMm = 297) => {
    const state = get();
    const targetSection: 'cover' | 'interior' = state.activeTab === 'cover' ? 'cover' : 'interior';
    const newPage: PageItem = {
      id: uid('pg'),
      section: targetSection,
      role: targetSection === 'cover' ? 'cover-inner-front' : 'interior',
      sourceType: 'blank',
      originalWidthMm: widthMm,
      originalHeightMm: heightMm,
      rotation: 0,
      flipX: false,
      flipY: false,
      crop: { top: 0, bottom: 0, left: 0, right: 0 },
      blankColor: '#ffffff',
      label: 'Página em branco',
    };

    const insertInto = (list: PageItem[]) => {
      const copy = [...list];
      if (position === 'end' || !targetId) {
        copy.push(newPage);
        return copy;
      }
      const idx = copy.findIndex((p) => p.id === targetId);
      if (idx === -1) {
        copy.push(newPage);
        return copy;
      }
      copy.splice(position === 'before' ? idx : idx + 1, 0, newPage);
      return copy;
    };

    set((s) => ({
      ...pushHistory(s),
      coverPages: targetSection === 'cover' ? insertInto(s.coverPages) : s.coverPages,
      interiorPages: targetSection === 'interior' ? insertInto(s.interiorPages) : s.interiorPages,
    }));
    get().autosave();
  },

  insertImagePage: async (file, position, targetId) => {
    const buffer = await file.arrayBuffer();
    const assetId = uid('img');
    const blob = new Blob([buffer]);
    const url = URL.createObjectURL(blob);
    const dims = await new Promise<{ w: number; h: number }>((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
      img.src = url;
    });
    URL.revokeObjectURL(url);

    // Converte pixels assumindo 150 DPI para mm razoável ou mantém proporção em A4
    const widthMm = 210;
    const heightMm = Math.round((dims.h / dims.w) * 210 * 10) / 10;

    const state = get();
    const targetSection: 'cover' | 'interior' = state.activeTab === 'cover' ? 'cover' : 'interior';
    const newPage: PageItem = {
      id: uid('pg'),
      section: targetSection,
      role: targetSection === 'cover' ? 'cover-front' : 'interior',
      sourceType: 'image',
      assetId,
      originalWidthMm: widthMm,
      originalHeightMm: heightMm,
      rotation: 0,
      flipX: false,
      flipY: false,
      crop: { top: 0, bottom: 0, left: 0, right: 0 },
      label: file.name,
    };

    const newAsset: AssetRecord = {
      id: assetId,
      name: file.name,
      type: 'image',
      data: buffer,
      mimeType: file.type || 'image/png',
    };

    const insertInto = (list: PageItem[]) => {
      const copy = [...list];
      if (position === 'end' || !targetId) {
        copy.push(newPage);
        return copy;
      }
      const idx = copy.findIndex((p) => p.id === targetId);
      if (idx === -1) {
        copy.push(newPage);
        return copy;
      }
      copy.splice(position === 'before' ? idx : idx + 1, 0, newPage);
      return copy;
    };

    set((s) => ({
      ...pushHistory(s),
      assets: { ...s.assets, [assetId]: newAsset },
      coverPages: targetSection === 'cover' ? insertInto(s.coverPages) : s.coverPages,
      interiorPages: targetSection === 'interior' ? insertInto(s.interiorPages) : s.interiorPages,
    }));
    get().autosave();
  },

  insertPdfPages: async (file, position, targetId) => {
    set({ isLoading: true, errorMessage: null });
    try {
      const buffer = await file.arrayBuffer();
      const assetId = uid('pdf');
      const info = await inspectPdf(assetId, buffer);
      const state = get();
      const targetSection: 'cover' | 'interior' = state.activeTab === 'cover' ? 'cover' : 'interior';

      const newPages: PageItem[] = info.pagesMeta.map((meta, idx) => ({
        id: uid('pg'),
        section: targetSection,
        role: targetSection === 'cover' ? 'cover-inner-front' : 'interior',
        sourceType: 'pdf',
        assetId,
        sourcePageIndex: idx,
        originalWidthMm: meta.widthMm,
        originalHeightMm: meta.heightMm,
        boxesMm: meta.boxesMm,
        rotation: 0,
        flipX: false,
        flipY: false,
        crop: { top: 0, bottom: 0, left: 0, right: 0 },
        label: `${file.name} (${idx + 1})`,
      }));

      const newAsset: AssetRecord = {
        id: assetId,
        name: file.name,
        type: 'pdf',
        data: buffer,
        mimeType: 'application/pdf',
        pageCount: info.numPages,
      };

      const insertInto = (list: PageItem[]) => {
        const copy = [...list];
        if (position === 'end' || !targetId) {
          copy.push(...newPages);
          return copy;
        }
        const idx = copy.findIndex((p) => p.id === targetId);
        if (idx === -1) {
          copy.push(...newPages);
          return copy;
        }
        copy.splice(position === 'before' ? idx : idx + 1, 0, ...newPages);
        return copy;
      };

      set((s) => ({
        ...pushHistory(s),
        assets: { ...s.assets, [assetId]: newAsset },
        coverPages: targetSection === 'cover' ? insertInto(s.coverPages) : s.coverPages,
        interiorPages: targetSection === 'interior' ? insertInto(s.interiorPages) : s.interiorPages,
        isLoading: false,
      }));
      get().autosave();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao inserir PDF.';
      set({ isLoading: false, errorMessage: msg });
    }
  },

  standardizePageSizes: () => {
    const state = get();
    const all = [...state.coverPages, ...state.interiorPages];
    if (all.length === 0) return;
    const targetW = all[0].originalWidthMm;
    const targetH = all[0].originalHeightMm;

    const adjust = (p: PageItem): PageItem => {
      const diffW = Math.max(0, p.originalWidthMm - targetW);
      const diffH = Math.max(0, p.originalHeightMm - targetH);
      return {
        ...p,
        crop: {
          left: Math.round((diffW / 2) * 10) / 10,
          right: Math.round((diffW / 2) * 10) / 10,
          top: Math.round((diffH / 2) * 10) / 10,
          bottom: Math.round((diffH / 2) * 10) / 10,
        },
      };
    };

    set((s) => ({
      ...pushHistory(s),
      coverPages: s.coverPages.map(adjust),
      interiorPages: s.interiorPages.map(adjust),
      sizeMismatchWarning: false,
    }));
    get().autosave();
  },

  undo: () => {
    const state = get();
    if (state.undoStack.length === 0) return;
    const prev = state.undoStack[state.undoStack.length - 1];
    const currentSnapshot: HistorySnapshot = {
      coverPages: structuredClone(state.coverPages),
      interiorPages: structuredClone(state.interiorPages),
      assemblyMode: state.assemblyMode,
      coverInterpretation: state.coverInterpretation,
    };
    set({
      coverPages: prev.coverPages,
      interiorPages: prev.interiorPages,
      assemblyMode: prev.assemblyMode,
      coverInterpretation: prev.coverInterpretation,
      undoStack: state.undoStack.slice(0, -1),
      redoStack: [...state.redoStack, currentSnapshot],
    });
    get().autosave();
  },

  redo: () => {
    const state = get();
    if (state.redoStack.length === 0) return;
    const next = state.redoStack[state.redoStack.length - 1];
    const currentSnapshot: HistorySnapshot = {
      coverPages: structuredClone(state.coverPages),
      interiorPages: structuredClone(state.interiorPages),
      assemblyMode: state.assemblyMode,
      coverInterpretation: state.coverInterpretation,
    };
    set({
      coverPages: next.coverPages,
      interiorPages: next.interiorPages,
      assemblyMode: next.assemblyMode,
      coverInterpretation: next.coverInterpretation,
      redoStack: state.redoStack.slice(0, -1),
      undoStack: [...state.undoStack, currentSnapshot],
    });
    get().autosave();
  },

  autosave: async () => {
    const s = get();
    if (s.coverPages.length === 0 && s.interiorPages.length === 0) return;
    try {
      await saveProjectToIndexedDB({
        projectName: s.projectName,
        assemblyMode: s.assemblyMode,
        coverInterpretation: s.coverInterpretation,
        coverPages: s.coverPages,
        interiorPages: s.interiorPages,
        settings: s.settings,
        assets: s.assets,
      });
    } catch {
      // Silencioso em caso de quota excedida
    }
  },

  restoreFromIndexedDB: async () => {
    try {
      const saved = await loadProjectFromIndexedDB();
      if (!saved || (saved.coverPages.length === 0 && saved.interiorPages.length === 0)) {
        return false;
      }
      set({
        projectName: saved.projectName,
        assemblyMode: saved.assemblyMode,
        coverInterpretation: saved.coverInterpretation,
        coverPages: saved.coverPages,
        interiorPages: saved.interiorPages,
        settings: { ...DEFAULT_SETTINGS, ...saved.settings },
        assets: saved.assets,
        currentPageIndex: 0, // REGRA OBRIGATÓRIA: nunca iniciar aberto ao restaurar
        viewMode: 'editor',
      });
      return true;
    } catch {
      return false;
    }
  },

  resetProject: async () => {
    const s = get();
    Object.keys(s.assets).forEach((id) => releasePdfDocument(id));
    clearRenderCacheForAsset();
    await clearProjectIndexedDB();
    set({
      viewMode: 'home',
      projectName: 'Catálogo Primacor',
      assemblyMode: 'both',
      coverInterpretation: 'auto',
      activeTab: 'full',
      coverPages: [],
      interiorPages: [],
      assets: {},
      selectedPageIds: [],
      lastSelectedId: null,
      currentPageIndex: 0,
      undoStack: [],
      redoStack: [],
      sizeMismatchWarning: false,
    });
  },

  loadProjectFromJson: (data) => {
    set({
      projectName: data.projectName,
      assemblyMode: data.assemblyMode,
      coverInterpretation: data.coverInterpretation,
      coverPages: data.coverPages,
      interiorPages: data.interiorPages,
      settings: { ...DEFAULT_SETTINGS, ...data.settings },
      assets: data.assets,
      currentPageIndex: 0, // Sempre fechado
      viewMode: 'editor',
      undoStack: [],
      redoStack: [],
    });
  },
}));
