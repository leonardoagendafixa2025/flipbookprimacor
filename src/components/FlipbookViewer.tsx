import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { PageFlip } from 'page-flip';
import { ChevronLeft, ChevronRight, Book, Ruler, X } from 'lucide-react';
import { isCoverFullSpread, useFlipbookStore, useTabPages } from '../store/useFlipbookStore';
import { renderPageToDataUrl } from '../services/pdfService';
import { formatDimension, getEffectivePageSizeMm } from '../utils/units';
import { WireOCalendarViewer } from './WireOCalendarViewer';

function createWhitePlaceholder(width: number, height: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(10, Math.round(width));
  canvas.height = Math.max(10, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return canvas.toDataURL('image/jpeg', 0.5);
}

/**
 * Mantém a proporção e o tamanho físico original (em mm) de cada página quando
 * Capa e Miolo têm dimensões diferentes.
 */
async function fitPageToStageSize(
  srcUrl: string,
  pageW: number,
  pageH: number,
  maxW: number,
  maxH: number,
  stagePxW: number,
  stagePxH: number,
  alignSpineSide: 'left' | 'right' | 'center',
  bgColor = '#121318'
): Promise<string> {
  if (Math.abs(pageW - maxW) < 0.8 && Math.abs(pageH - maxH) < 0.8) {
    return srcUrl;
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = srcUrl;
  });

  const scale = 1.5;
  const cw = Math.round(stagePxW * scale);
  const ch = Math.round(stagePxH * scale);
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, cw, ch);

  const drawW = Math.round((pageW / maxW) * cw);
  const drawH = Math.round((pageH / maxH) * ch);
  const drawY = Math.round((ch - drawH) / 2);
  const drawX =
    alignSpineSide === 'left'
      ? 0
      : alignSpineSide === 'right'
      ? cw - drawW
      : Math.round((cw - drawW) / 2);

  ctx.drawImage(img, drawX, drawY, drawW, drawH);
  return canvas.toDataURL('image/jpeg', 0.9);
}

function playPaperFlipSound() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const bufferSize = ctx.sampleRate * 0.14;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.04));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400;
    filter.Q.value = 0.8;

    const gain = ctx.createGain();
    gain.gain.value = 0.12;

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  } catch {
    // Ignora se bloqueado pelo navegador
  }
}

export const FlipbookViewer: React.FC = () => {
  const bindingMode = useFlipbookStore((s) => s.settings.bindingMode);
  if (bindingMode === 'desk-calendar' || bindingMode === 'top-pad') {
    return <WireOCalendarViewer />;
  }
  return <BookFlipbookViewer />;
};

const BookFlipbookViewer: React.FC = () => {
  const pages = useTabPages();
  const {
    assets,
    activeTab,
    currentPageIndex,
    setCurrentPageIndex,
    zoom,
    setZoom,
    settings,
    coverPages,
    interiorPages,
    assemblyMode,
    coverInterpretation,
  } = useFlipbookStore();

  const bookElRef = useRef<HTMLDivElement>(null);
  const pageFlipRef = useRef<PageFlip | null>(null);
  const viewerStageRef = useRef<HTMLDivElement>(null);
  const [isFlipping, setIsFlipping] = useState(false);

  const [renderedUrls, setRenderedUrls] = useState<Record<string, string>>({});
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef({ x: 0, y: 0 });
  const [measurePoints, setMeasurePoints] = useState<Array<{ x: number; y: number }>>([]);

  // Detecta se a capa veio como lâmina inteira aberta (ex: Orelha + Contracapa + Lombada + Capa + Orelha)
  const hasFullSpreadCover = useMemo(() => {
    if (activeTab === 'cover') {
      return isCoverFullSpread(coverPages, interiorPages, coverInterpretation);
    }
    if (activeTab === 'full' && assemblyMode !== 'interior-only') {
      return isCoverFullSpread(coverPages, interiorPages, coverInterpretation);
    }
    return false;
  }, [activeTab, assemblyMode, coverPages, interiorPages, coverInterpretation]);

  const currentPage = pages[currentPageIndex] || pages[0];
  const isShowingFullCoverSlide = Boolean(
    hasFullSpreadCover &&
      currentPage &&
      currentPage.section === 'cover'
  );

  // Páginas que vão para o StPageFlip:
  // - Se tem lâmina inteira de capa e estamos no modo Montado: o StPageFlip exibe o MIOLO (com capa do miolo fechada -> páginas duplas), enquanto os slides de capa inteira são mostrados inteiros antes de entrar no miolo!
  const flipPages = useMemo(() => {
    if (hasFullSpreadCover && activeTab === 'full') {
      return pages.filter((p) => p.section === 'interior');
    }
    return pages;
  }, [hasFullSpreadCover, activeTab, pages]);

  const coverOffset = hasFullSpreadCover && activeTab === 'full' ? pages.filter((p) => p.section === 'cover').length : 0;

  const currentPageSize = currentPage ? getEffectivePageSizeMm(currentPage) : { width: 210, height: 297 };
  const coverSizeMm = coverPages[0] ? getEffectivePageSizeMm(coverPages[0]) : currentPageSize;
  const interiorSizeMm = interiorPages[0] ? getEffectivePageSizeMm(interiorPages[0]) : currentPageSize;

  // Envelope do StPageFlip
  const flipEnvelopeMm = useMemo(() => {
    if (flipPages.length === 0) return { width: 210, height: 297 };
    let mw = 0;
    let mh = 0;
    for (const p of flipPages) {
      const sz = getEffectivePageSizeMm(p);
      if (sz.width > mw) mw = sz.width;
      if (sz.height > mh) mh = sz.height;
    }
    return { width: mw || 210, height: mh || 297 };
  }, [flipPages]);

  const stageMeasureMm =
    isShowingFullCoverSlide
      ? currentPageSize
      : activeTab === 'full'
      ? currentPage?.section === 'cover'
        ? coverSizeMm
        : interiorSizeMm
      : currentPageSize;

  // Dimensões do palco em px
  const fullCoverAspect = currentPageSize.width / Math.max(1, currentPageSize.height);
  const fullCoverHeightPx = 430;
  const fullCoverWidthPx = Math.min(820, Math.round(fullCoverHeightPx * fullCoverAspect));

  const flipAspect = flipEnvelopeMm.width / Math.max(1, flipEnvelopeMm.height);
  const pageHeightPx = 540;
  const pageWidthPx = Math.min(540, Math.round(pageHeightPx * flipAspect));

  const whitePlaceholder = useMemo(
    () => createWhitePlaceholder(pageWidthPx, pageHeightPx),
    [pageWidthPx, pageHeightPx]
  );

  // Renderização progressiva
  useEffect(() => {
    let cancelled = false;
    const indicesToRender = new Set<number>();
    for (let offset = -3; offset <= 5; offset++) {
      const idx = currentPageIndex + offset;
      if (idx >= 0 && idx < pages.length) indicesToRender.add(idx);
    }
    // Também pré-renderiza início do miolo quando está na capa inteira
    if (isShowingFullCoverSlide && coverOffset < pages.length) {
      indicesToRender.add(coverOffset);
      if (coverOffset + 1 < pages.length) indicesToRender.add(coverOffset + 1);
    }

    const loadVisible = async () => {
      const updates: Record<string, string> = {};
      await Promise.all(
        Array.from(indicesToRender).map(async (idx) => {
          const page = pages[idx];
          if (!page) return;
          const assetData = page.assetId ? assets[page.assetId]?.data : undefined;
          try {
            const rawUrl = await renderPageToDataUrl(page, assetData, {
              scale: 1.5,
              format: 'image/jpeg',
              quality: 0.9,
            });
            if (!cancelled && rawUrl) {
              if (hasFullSpreadCover && page.section === 'cover') {
                updates[page.id] = rawUrl;
              } else {
                const flipIdx = idx - coverOffset;
                const pSize = getEffectivePageSizeMm(page);
                const spineAlign: 'left' | 'right' =
                  flipIdx <= 0 || flipIdx % 2 === 0 ? 'left' : 'right';
                const finalUrl = await fitPageToStageSize(
                  rawUrl,
                  pSize.width,
                  pSize.height,
                  flipEnvelopeMm.width,
                  flipEnvelopeMm.height,
                  pageWidthPx,
                  pageHeightPx,
                  spineAlign
                );
                if (!cancelled) updates[page.id] = finalUrl;
              }
            }
          } catch {
            // Ignora
          }
        })
      );
      if (!cancelled && Object.keys(updates).length > 0) {
        setRenderedUrls((prev) => ({ ...prev, ...updates }));
      }
    };

    loadVisible();
    return () => {
      cancelled = true;
    };
  }, [
    pages,
    currentPageIndex,
    assets,
    hasFullSpreadCover,
    isShowingFullCoverSlide,
    coverOffset,
    flipEnvelopeMm.width,
    flipEnvelopeMm.height,
    pageWidthPx,
    pageHeightPx,
  ]);

  // Inicializa StPageFlip quando NÃO está no slide da capa inteira aberta
  useEffect(() => {
    const root = bookElRef.current;
    if (!root || flipPages.length === 0 || isShowingFullCoverSlide) return;

    if (pageFlipRef.current) {
      pageFlipRef.current.destroy();
      pageFlipRef.current = null;
    }
    root.innerHTML = '';

    const host = document.createElement('div');
    root.appendChild(host);

    const startInFlip = Math.max(0, currentPageIndex - coverOffset);

    const pf = new PageFlip(host, {
      width: pageWidthPx,
      height: pageHeightPx,
      size: 'fixed',
      minWidth: 260,
      maxWidth: 1000,
      minHeight: 340,
      maxHeight: 1200,
      maxShadowOpacity: settings.flipIntensity,
      showCover: true,
      mobileScrollSupport: false,
      flippingTime: settings.flipDuration,
      usePortrait: false,
      startPage: startInFlip,
      drawShadow: true,
      autoSize: true,
      showPageCorners: true,
    });

    const initialImages = flipPages.map((p) => renderedUrls[p.id] || whitePlaceholder);
    pf.loadFromImages(initialImages);

    pf.on('flip', (e: { data: number }) => {
      setCurrentPageIndex(e.data + coverOffset);
      setIsFlipping(false);
      if (useFlipbookStore.getState().settings.soundEnabled) {
        playPaperFlipSound();
      }
    });

    pf.on('changeState', (e: { data: string }) => {
      setIsFlipping(e.data === 'flipping' || e.data === 'user_fold' || e.data === 'fold_corner');
    });

    pageFlipRef.current = pf;

    return () => {
      pf.destroy();
      pageFlipRef.current = null;
      if (root) root.innerHTML = '';
    };
  }, [
    flipPages,
    isShowingFullCoverSlide,
    coverOffset,
    pageWidthPx,
    pageHeightPx,
    settings.flipDuration,
    settings.flipIntensity,
    whitePlaceholder,
  ]);

  // Atualiza imagens do StPageFlip
  useEffect(() => {
    const pf = pageFlipRef.current;
    if (!pf || flipPages.length === 0 || isShowingFullCoverSlide) return;
    const updatedImages = flipPages.map((p) => renderedUrls[p.id] || whitePlaceholder);
    pf.updateFromImages(updatedImages);
  }, [renderedUrls, flipPages, whitePlaceholder, isShowingFullCoverSlide]);

  // Sincroniza mudança externa de página
  useEffect(() => {
    const pf = pageFlipRef.current;
    if (!pf || isShowingFullCoverSlide) return;
    const target = Math.max(0, currentPageIndex - coverOffset);
    const current = pf.getCurrentPageIndex();
    if (current !== target && target >= 0 && target < flipPages.length) {
      pf.turnToPage(target);
    }
  }, [currentPageIndex, coverOffset, flipPages.length, isShowingFullCoverSlide]);

  const handlePrev = useCallback(() => {
    if (currentPageIndex <= 0) return;
    if (isShowingFullCoverSlide) {
      setCurrentPageIndex(currentPageIndex - 1);
      return;
    }
    if (hasFullSpreadCover && activeTab === 'full' && currentPageIndex <= coverOffset) {
      setCurrentPageIndex(coverOffset - 1);
      return;
    }
    pageFlipRef.current?.flipPrev('top');
  }, [currentPageIndex, isShowingFullCoverSlide, hasFullSpreadCover, activeTab, coverOffset, setCurrentPageIndex]);

  const handleNext = useCallback(() => {
    if (currentPageIndex >= pages.length - 1) return;
    if (isShowingFullCoverSlide) {
      setCurrentPageIndex(currentPageIndex + 1);
      return;
    }
    pageFlipRef.current?.flipNext('top');
  }, [currentPageIndex, pages.length, isShowingFullCoverSlide, setCurrentPageIndex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key === 'ArrowRight') handleNext();
      else if (e.key === 'ArrowLeft') handlePrev();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNext, handlePrev]);

  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        setZoom(zoom + (e.deltaY < 0 ? 0.1 : -0.1));
      }
    },
    [zoom, setZoom]
  );

  const handleMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (settings.showMeasures) {
      const rect = viewerStageRef.current?.getBoundingClientRect();
      if (rect) {
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        setMeasurePoints((prev) => (prev.length >= 2 ? [{ x, y }] : [...prev, { x, y }]));
      }
      return;
    }
    if (zoom <= 1) return;
    setIsPanning(true);
    panStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isPanning) return;
    setPan({
      x: e.clientX - panStartRef.current.x,
      y: e.clientY - panStartRef.current.y,
    });
  };

  const handleMouseUp = () => setIsPanning(false);

  useEffect(() => {
    if (zoom <= 1) setPan({ x: 0, y: 0 });
  }, [zoom]);

  const flipCurrent = Math.max(0, currentPageIndex - coverOffset);
  const isFlipClosedFront = flipCurrent === 0;
  const isFlipClosedBack = flipPages.length > 1 && flipCurrent === flipPages.length - 1;
  const isAtStart = currentPageIndex === 0;
  const isAtEnd = pages.length > 1 && currentPageIndex === pages.length - 1;

  const interiorSheets = Math.ceil(interiorPages.length / 2);
  const spineMm = Math.round(interiorSheets * settings.paperThicknessMm * 100) / 100;

  const activeHeightPx = isShowingFullCoverSlide ? fullCoverHeightPx : pageHeightPx;
  let measuredDistanceMm: number | null = null;
  if (measurePoints.length === 2) {
    const dx = measurePoints[1].x - measurePoints[0].x;
    const dy = measurePoints[1].y - measurePoints[0].y;
    const distPx = Math.sqrt(dx * dx + dy * dy);
    const mmPerPx = stageMeasureMm.height / (activeHeightPx * zoom);
    measuredDistanceMm = Math.round(distPx * mmPerPx * 10) / 10;
  }

  if (pages.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center text-slate-500 text-sm">
        Nenhuma página nesta aba. Importe um PDF ou inclua uma página.
      </div>
    );
  }

  return (
    <div
      onWheel={handleWheel}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      className={`relative flex-1 flex items-center justify-center overflow-hidden bg-[#121318] select-none ${
        settings.showMeasures ? 'cursor-crosshair' : zoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''
      }`}
    >
      {/* Botão Fechar Livro (quando não está na primeira página) */}
      {!isAtStart && (
        <button
          onClick={() => setCurrentPageIndex(0)}
          className="absolute top-4 left-4 z-20 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1e202b]/90 hover:bg-[#282b3a] text-slate-200 text-xs font-medium border border-slate-700/80 shadow-lg backdrop-blur transition cursor-pointer"
          title="Voltar para a capa"
        >
          <Book className="w-3.5 h-3.5 text-blue-400" />
          Fechar livro
        </button>
      )}

      {/* Seta Esquerda Grande */}
      <button
        onClick={handlePrev}
        disabled={isAtStart}
        className={`absolute left-4 z-20 w-11 h-11 rounded-full flex items-center justify-center border transition ${
          isAtStart
            ? 'opacity-20 cursor-not-allowed bg-slate-900 border-slate-800 text-slate-600'
            : 'bg-[#1d1f2a]/90 hover:bg-blue-600 border-slate-700 text-white shadow-xl cursor-pointer'
        }`}
        title="Página anterior (Seta Esquerda)"
      >
        <ChevronLeft className="w-6 h-6" />
      </button>

      {/* Palco do Livro com Zoom e Pan */}
      <div
        ref={viewerStageRef}
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transition: isPanning ? 'none' : 'transform 0.15s ease-out',
        }}
        className="relative flex items-center justify-center"
      >
        {/* Overlay de Medidas com 1 clique */}
        {settings.showMeasures && (
          <div
            style={
              !isShowingFullCoverSlide && (isFlipClosedFront || isFlipClosedBack)
                ? {
                    width: `${pageWidthPx}px`,
                    height: `${pageHeightPx}px`,
                    left: '50%',
                    top: '50%',
                    transform: 'translate(-50%, -50%)',
                  }
                : undefined
            }
            className={`pointer-events-none z-30 ${
              !isShowingFullCoverSlide && (isFlipClosedFront || isFlipClosedBack)
                ? 'absolute'
                : 'absolute inset-0'
            }`}
          >
            <div className="absolute -top-7 left-0 right-0 h-5 border-b border-blue-400/70 flex items-center justify-center">
              <span className="bg-[#121318] px-2 text-[11px] font-mono text-blue-300 whitespace-nowrap">
                {activeTab === 'full' && coverPages.length > 0 && interiorPages.length > 0
                  ? currentPage?.section === 'cover'
                    ? `CAPA ABERTA: ${formatDimension(stageMeasureMm.width, settings.unit)}`
                    : `MIOLO: ${formatDimension(stageMeasureMm.width, settings.unit)}`
                  : formatDimension(stageMeasureMm.width, settings.unit)}
                {!isShowingFullCoverSlide && !isFlipClosedFront && !isFlipClosedBack
                  ? ` (aberto: ${formatDimension(stageMeasureMm.width * 2, settings.unit)})`
                  : ''}
              </span>
            </div>
            <div className="absolute top-0 bottom-0 -left-7 w-6 border-r border-blue-400/70 flex items-center justify-center">
              <span className="bg-[#121318] py-1 text-[11px] font-mono text-blue-300 -rotate-90 whitespace-nowrap">
                {formatDimension(stageMeasureMm.height, settings.unit)}
              </span>
            </div>
            {assemblyMode === 'both' && interiorPages.length > 0 && (
              <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 bg-purple-950/90 border border-purple-500/50 px-3 py-0.5 rounded-full text-[11px] text-purple-200 whitespace-nowrap shadow flex items-center gap-2">
                <span>
                  Lombada est.: <strong>{spineMm} mm</strong> ({interiorSheets} fls)
                </span>
                <span className="text-blue-200 border-l border-purple-500/40 pl-2">
                  Capa {coverSizeMm.width}×{coverSizeMm.height} | Miolo {interiorSizeMm.width}×{interiorSizeMm.height}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Linha de medição entre 2 cliques */}
        {settings.showMeasures && measurePoints.length > 0 && (
          <svg className="absolute inset-0 w-full h-full pointer-events-none z-40 overflow-visible">
            {measurePoints.map((pt, i) => (
              <circle key={i} cx={pt.x} cy={pt.y} r={4} fill="#38bdf8" stroke="#0f172a" strokeWidth={1.5} />
            ))}
            {measurePoints.length === 2 && (
              <>
                <line
                  x1={measurePoints[0].x}
                  y1={measurePoints[0].y}
                  x2={measurePoints[1].x}
                  y2={measurePoints[1].y}
                  stroke="#38bdf8"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                />
                <text
                  x={(measurePoints[0].x + measurePoints[1].x) / 2}
                  y={(measurePoints[0].y + measurePoints[1].y) / 2 - 8}
                  fill="#bae6fd"
                  fontSize={12}
                  fontWeight="bold"
                  textAnchor="middle"
                >
                  {measuredDistanceMm} mm
                </text>
              </>
            )}
          </svg>
        )}

        {/* Capa inteira aberta (ORELHA + CONTRACAPA + LOMBADA + CAPA + ORELHA) OU StPageFlip */}
        {isShowingFullCoverSlide ? (
          <div
            onClick={handleNext}
            style={{ width: `${fullCoverWidthPx}px`, height: `${fullCoverHeightPx}px` }}
            className="bg-white book-closed-shadow overflow-hidden flex items-center justify-center relative cursor-pointer group"
            title={pages.length > 1 ? 'Clique para ir ao miolo' : 'Capa aberta'}
          >
            {renderedUrls[currentPage.id] ? (
              <img
                src={renderedUrls[currentPage.id]}
                alt={currentPage.label || 'Capa inteira'}
                className="w-full h-full object-contain pointer-events-none"
                draggable={false}
              />
            ) : (
              <div className="text-xs text-slate-400">Carregando lâmina da capa...</div>
            )}
          </div>
        ) : (
          <div
            style={{
              width: `${pageWidthPx * 2}px`,
              height: `${pageHeightPx}px`,
              transform: isFlipClosedFront
                ? `translateX(-${pageWidthPx / 2}px)`
                : isFlipClosedBack
                ? `translateX(${pageWidthPx / 2}px)`
                : 'translateX(0px)',
              clipPath:
                !isFlipping && isFlipClosedFront
                  ? 'inset(0 0 0 50%)'
                  : !isFlipping && isFlipClosedBack
                  ? 'inset(0 50% 0 0)'
                  : 'none',
              transition: 'transform 0.35s ease',
            }}
            className="flex items-center justify-center"
          >
            <div
              ref={bookElRef}
              style={{ width: `${pageWidthPx * 2}px`, height: `${pageHeightPx}px` }}
              className="flip-book-root"
            />
          </div>
        )}
      </div>

      {/* Indicador de Régua Ativa */}
      {settings.showMeasures && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 bg-[#1c1f2b]/95 border border-blue-500/40 px-3 py-1.5 rounded-full text-xs text-blue-200 shadow-lg">
          <Ruler className="w-3.5 h-3.5 text-blue-400" />
          <span>Clique em 2 pontos para medir distância em mm</span>
          {measurePoints.length > 0 && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                setMeasurePoints([]);
              }}
              className="ml-1 text-slate-400 hover:text-white cursor-pointer"
              title="Limpar medição"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Seta Direita Grande */}
      <button
        onClick={handleNext}
        disabled={isAtEnd}
        className={`absolute right-4 z-20 w-11 h-11 rounded-full flex items-center justify-center border transition ${
          isAtEnd
            ? 'opacity-20 cursor-not-allowed bg-slate-900 border-slate-800 text-slate-600'
            : 'bg-[#1d1f2a]/90 hover:bg-blue-600 border-slate-700 text-white shadow-xl cursor-pointer'
        }`}
        title="Próxima página (Seta Direita)"
      >
        <ChevronRight className="w-6 h-6" />
      </button>
    </div>
  );
};
