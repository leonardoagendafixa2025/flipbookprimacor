import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { PageFlip } from 'page-flip';
import { ChevronLeft, ChevronRight, Book, Ruler, X } from 'lucide-react';
import { useFlipbookStore, useTabPages } from '../store/useFlipbookStore';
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
 * Capa e Miolo têm dimensões diferentes (ex: Capa com orelha 284×297 + Miolo 202×297).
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

  // Reconhece medidas independentes de CAPA e MIOLO (e lâmina inteira aberta na aba Capa)
  const currentPage = pages[currentPageIndex] || pages[0];
  const currentPageSize = currentPage ? getEffectivePageSizeMm(currentPage) : { width: 210, height: 297 };
  const coverSizeMm = pages.find((p) => p.section === 'cover')
    ? getEffectivePageSizeMm(pages.find((p) => p.section === 'cover')!)
    : coverPages[0]
    ? getEffectivePageSizeMm(coverPages[0])
    : currentPageSize;
  const interiorSizeMm = pages.find((p) => p.section === 'interior')
    ? getEffectivePageSizeMm(pages.find((p) => p.section === 'interior')!)
    : interiorPages[0]
    ? getEffectivePageSizeMm(interiorPages[0])
    : currentPageSize;

  // Quando está na aba Capa e a capa é uma lâmina inteira única, usa largura total aberta
  const isSingleFullSheetCover = activeTab === 'cover' && pages.length === 1;
  const isShowingCover = currentPage?.section === 'cover' || currentPageIndex === 0 || (pages.length > 1 && currentPageIndex === pages.length - 1);
  const stageMeasureMm =
    activeTab === 'full'
      ? isShowingCover
        ? coverSizeMm
        : interiorSizeMm
      : currentPageSize;

  // Calcula o maior envelope físico (mm) entre Capa e Miolo para preservar o tamanho original de cada um
  const maxBookMm = useMemo(() => {
    if (pages.length === 0) return { width: 210, height: 297 };
    let mw = 0;
    let mh = 0;
    for (const p of pages) {
      const sz = getEffectivePageSizeMm(p);
      if (sz.width > mw) mw = sz.width;
      if (sz.height > mh) mh = sz.height;
    }
    return { width: mw || 210, height: mh || 297 };
  }, [pages]);

  const baseSize = activeTab === 'cover' ? currentPageSize : maxBookMm;
  const aspectRatio = baseSize.width / Math.max(1, baseSize.height);
  const pageHeightPx = isSingleFullSheetCover ? 430 : 540;
  const pageWidthPx = isSingleFullSheetCover
    ? Math.min(760, Math.round(pageHeightPx * aspectRatio))
    : Math.min(540, Math.round(pageHeightPx * aspectRatio));

  const whitePlaceholder = useMemo(
    () => createWhitePlaceholder(pageWidthPx, pageHeightPx),
    [pageWidthPx, pageHeightPx]
  );

  // Renderização progressiva: renderiza páginas visíveis e adjacentes
  useEffect(() => {
    let cancelled = false;
    const indicesToRender = new Set<number>();
    for (let offset = -3; offset <= 5; offset++) {
      const idx = currentPageIndex + offset;
      if (idx >= 0 && idx < pages.length) indicesToRender.add(idx);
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
              const pSize = getEffectivePageSizeMm(page);
              // Na imposição showCover:true: idx 0 (capa) e ímpares (2,4...) ficam à direita (lombada à esquerda); pares (1,3...) ficam à esquerda (lombada à direita)
              const spineAlign: 'left' | 'right' =
                idx === 0 || idx % 2 === 0 ? 'left' : 'right';
              const finalUrl = isSingleFullSheetCover
                ? rawUrl
                : await fitPageToStageSize(
                    rawUrl,
                    pSize.width,
                    pSize.height,
                    baseSize.width,
                    baseSize.height,
                    pageWidthPx,
                    pageHeightPx,
                    spineAlign
                  );
              if (!cancelled) {
                updates[page.id] = finalUrl;
              }
            }
          } catch {
            // Ignora erro pontual de renderização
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
  }, [pages, currentPageIndex, assets, isSingleFullSheetCover, baseSize.width, baseSize.height, pageWidthPx, pageHeightPx]);

  // Inicializa StPageFlip em modo Canvas nativo (exceto quando é 1 lâmina inteira única na aba Capa)
  useEffect(() => {
    const root = bookElRef.current;
    if (!root || pages.length === 0 || isSingleFullSheetCover) return;

    if (pageFlipRef.current) {
      pageFlipRef.current.destroy();
      pageFlipRef.current = null;
    }
    root.innerHTML = '';

    // Cria um elemento filho descartável porque pf.destroy() chama block.remove()
    const host = document.createElement('div');
    root.appendChild(host);

    const pf = new PageFlip(host, {
      width: pageWidthPx,
      height: pageHeightPx,
      size: 'fixed',
      minWidth: 260,
      maxWidth: 1000,
      minHeight: 340,
      maxHeight: 1200,
      maxShadowOpacity: settings.flipIntensity,
      showCover: true, // Sempre inicia fechado na capa e fecha na contracapa
      mobileScrollSupport: false,
      flippingTime: settings.flipDuration,
      usePortrait: false, // Desktop sempre abre em 2 páginas lado a lado
      startPage: 0,
      drawShadow: true,
      autoSize: true,
      showPageCorners: true,
    });

    const initialImages = pages.map((p) => renderedUrls[p.id] || whitePlaceholder);
    pf.loadFromImages(initialImages);

    pf.on('flip', (e: { data: number }) => {
      setCurrentPageIndex(e.data);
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
  }, [pages, pageWidthPx, pageHeightPx, settings.flipDuration, settings.flipIntensity, whitePlaceholder, isSingleFullSheetCover]);

  // Atualiza imagens no Canvas do StPageFlip conforme terminam de renderizar
  useEffect(() => {
    const pf = pageFlipRef.current;
    if (!pf || pages.length === 0) return;
    const updatedImages = pages.map((p) => renderedUrls[p.id] || whitePlaceholder);
    pf.updateFromImages(updatedImages);
  }, [renderedUrls, pages, whitePlaceholder]);

  // Sincroniza navegação externa (ex: clique em miniatura ou botão "Fechar livro")
  useEffect(() => {
    const pf = pageFlipRef.current;
    if (!pf) return;
    const current = pf.getCurrentPageIndex();
    if (current !== currentPageIndex && currentPageIndex >= 0 && currentPageIndex < pages.length) {
      pf.turnToPage(currentPageIndex);
    }
  }, [currentPageIndex, pages.length]);

  // Atalhos de teclado (setas)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key === 'ArrowRight') {
        pageFlipRef.current?.flipNext('top');
      } else if (e.key === 'ArrowLeft') {
        pageFlipRef.current?.flipPrev('top');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.1 : -0.1;
        setZoom(zoom + delta);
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

  const isClosedFront = currentPageIndex === 0 || isSingleFullSheetCover;
  const isClosedBack = !isSingleFullSheetCover && pages.length > 1 && currentPageIndex === pages.length - 1;
  const coverFullSheetOriginal =
    coverPages[0] ? getEffectivePageSizeMm(coverPages[0]) : null;
  const hasSeparateMeasures =
    activeTab === 'full' &&
    coverPages.length > 0 &&
    interiorPages.length > 0 &&
    (Math.abs(coverSizeMm.width - interiorSizeMm.width) > 1 ||
      Math.abs(coverSizeMm.height - interiorSizeMm.height) > 1);

  const interiorSheets = Math.ceil(interiorPages.length / 2);
  const spineMm = Math.round(interiorSheets * settings.paperThicknessMm * 100) / 100;

  let measuredDistanceMm: number | null = null;
  if (measurePoints.length === 2) {
    const dx = measurePoints[1].x - measurePoints[0].x;
    const dy = measurePoints[1].y - measurePoints[0].y;
    const distPx = Math.sqrt(dx * dx + dy * dy);
    const mmPerPx = baseSize.height / (pageHeightPx * zoom);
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
      {/* Botão Fechar Livro (quando aberto) */}
      {!isClosedFront && (
        <button
          onClick={() => pageFlipRef.current?.turnToPage(0)}
          className="absolute top-4 left-4 z-20 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1e202b]/90 hover:bg-[#282b3a] text-slate-200 text-xs font-medium border border-slate-700/80 shadow-lg backdrop-blur transition cursor-pointer"
          title="Voltar para a capa fechada"
        >
          <Book className="w-3.5 h-3.5 text-blue-400" />
          Fechar livro
        </button>
      )}

      {/* Seta Esquerda Grande */}
      <button
        onClick={() => pageFlipRef.current?.flipPrev('top')}
        disabled={isClosedFront}
        className={`absolute left-4 z-20 w-11 h-11 rounded-full flex items-center justify-center border transition ${
          isClosedFront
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
        {/* Overlay de Medidas com 1 clique (reconhece Capa e Miolo separados) */}
        {settings.showMeasures && (
          <div className="absolute -inset-8 pointer-events-none z-30">
            <div className="absolute top-0 left-8 right-8 h-5 border-b border-blue-400/70 flex items-center justify-center">
              <span className="bg-[#121318] px-2 text-[11px] font-mono text-blue-300 whitespace-nowrap">
                {activeTab === 'full' && coverPages.length > 0 && interiorPages.length > 0
                  ? isShowingCover
                    ? `CAPA: ${formatDimension(stageMeasureMm.width, settings.unit)}`
                    : `MIOLO: ${formatDimension(stageMeasureMm.width, settings.unit)}`
                  : formatDimension(stageMeasureMm.width, settings.unit)}
                {!isClosedFront && !isClosedBack
                  ? ` (aberto: ${formatDimension(stageMeasureMm.width * 2, settings.unit)})`
                  : ''}
              </span>
            </div>
            <div className="absolute top-8 bottom-8 left-0 w-6 border-r border-blue-400/70 flex items-center justify-center">
              <span className="bg-[#121318] py-1 text-[11px] font-mono text-blue-300 -rotate-90 whitespace-nowrap">
                {formatDimension(stageMeasureMm.height, settings.unit)}
              </span>
            </div>
            {assemblyMode === 'both' && interiorPages.length > 0 && (
              <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 bg-purple-950/90 border border-purple-500/50 px-3 py-0.5 rounded-full text-[11px] text-purple-200 whitespace-nowrap shadow flex items-center gap-2">
                <span>
                  Lombada est.: <strong>{spineMm} mm</strong> ({interiorSheets} fls)
                </span>
                {hasSeparateMeasures && (
                  <span className="text-blue-200 border-l border-purple-500/40 pl-2">
                    Capa {coverSizeMm.width}×{coverSizeMm.height} | Miolo {interiorSizeMm.width}×{interiorSizeMm.height}
                  </span>
                )}
                {coverFullSheetOriginal && coverFullSheetOriginal.width >= interiorSizeMm.width * 1.65 && (
                  <span className="text-cyan-200 border-l border-purple-500/40 pl-2">
                    Lâmina capa: {coverFullSheetOriginal.width}×{coverFullSheetOriginal.height} mm
                  </span>
                )}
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

        {/* Lâmina inteira aberta na aba Capa OU Container do StPageFlip */}
        {isSingleFullSheetCover ? (
          <div
            style={{ width: `${pageWidthPx}px`, height: `${pageHeightPx}px` }}
            className="bg-white book-closed-shadow overflow-hidden flex items-center justify-center relative"
          >
            {renderedUrls[pages[0].id] ? (
              <img
                src={renderedUrls[pages[0].id]}
                alt={pages[0].label || 'Capa inteira'}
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
              transform: isClosedFront
                ? `translateX(-${pageWidthPx / 2}px)`
                : isClosedBack
                ? `translateX(${pageWidthPx / 2}px)`
                : 'translateX(0px)',
              clipPath:
                !isFlipping && isClosedFront
                  ? 'inset(0 0 0 50%)'
                  : !isFlipping && isClosedBack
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
        onClick={() => pageFlipRef.current?.flipNext('top')}
        disabled={isClosedBack}
        className={`absolute right-4 z-20 w-11 h-11 rounded-full flex items-center justify-center border transition ${
          isClosedBack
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
