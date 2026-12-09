import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ChevronLeft, ChevronRight, Book, Ruler, X } from 'lucide-react';
import { useFlipbookStore, selectTabPages } from '../store/useFlipbookStore';
import { renderPageToDataUrl } from '../services/pdfService';
import { formatDimension, getEffectivePageSizeMm } from '../utils/units';
import { WireOCalendarViewer } from './WireOCalendarViewer';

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

interface SpreadState {
  leftIdx: number | null;
  rightIdx: number | null;
  isClosedFront: boolean;
  isClosedBack: boolean;
}

function getSpreadForPage(pageIndex: number, total: number): SpreadState {
  if (total <= 0) {
    return { leftIdx: null, rightIdx: null, isClosedFront: true, isClosedBack: false };
  }
  if (pageIndex <= 0) {
    return { leftIdx: null, rightIdx: 0, isClosedFront: true, isClosedBack: false };
  }
  if (total > 1 && pageIndex >= total - 1) {
    return { leftIdx: total - 1, rightIdx: null, isClosedFront: false, isClosedBack: true };
  }
  // Páginas internas abertas em dupla: (1,2), (3,4), (5,6)...
  const leftIdx = pageIndex % 2 === 1 ? pageIndex : pageIndex - 1;
  const rightIdx = leftIdx + 1 < total - 1 ? leftIdx + 1 : leftIdx + 1 === total - 1 && total % 2 === 0 ? null : leftIdx + 1;
  if (rightIdx !== null && rightIdx >= total) {
    return { leftIdx, rightIdx: null, isClosedFront: false, isClosedBack: false };
  }
  return { leftIdx, rightIdx, isClosedFront: false, isClosedBack: false };
}

const BookFlipbookViewer: React.FC = () => {
  const pages = useFlipbookStore(selectTabPages);
  const {
    assets,
    currentPageIndex,
    setCurrentPageIndex,
    zoom,
    setZoom,
    settings,
    interiorPages,
    assemblyMode,
  } = useFlipbookStore();

  const [renderedUrls, setRenderedUrls] = useState<Record<string, string>>({});
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef({ x: 0, y: 0 });

  const [flipState, setFlipState] = useState<{
    dir: 'next' | 'prev';
    progress: number; // 0 -> 1
    fromSpread: SpreadState;
    toSpread: SpreadState;
  } | null>(null);
  const [hoverCorner, setHoverCorner] = useState<'left' | 'right' | null>(null);
  const [hoverCurl, setHoverCurl] = useState(0); // 0 -> 0.12 animado
  const animRafRef = useRef<number | null>(null);
  const hoverRafRef = useRef<number | null>(null);
  const dragRef = useRef<{ startX: number; dir: 'next' | 'prev' } | null>(null);

  // Régua de medição por 2 cliques
  const [measurePoints, setMeasurePoints] = useState<Array<{ x: number; y: number }>>([]);
  const viewerStageRef = useRef<HTMLDivElement>(null);

  // Calcula proporção da página base
  const baseSize = pages[0] ? getEffectivePageSizeMm(pages[0]) : { width: 210, height: 297 };
  const aspectRatio = baseSize.width / baseSize.height;
  const pageHeightPx = 540;
  const pageWidthPx = Math.round(pageHeightPx * aspectRatio);

  // Renderização progressiva: renderiza páginas visíveis e adjacentes
  useEffect(() => {
    let cancelled = false;
    const indicesToRender = new Set<number>();
    for (let offset = -3; offset <= 5; offset++) {
      const idx = currentPageIndex + offset;
      if (idx >= 0 && idx < pages.length) indicesToRender.add(idx);
    }

    const loadVisible = async () => {
      for (const idx of indicesToRender) {
        const page = pages[idx];
        if (!page) continue;
        const assetData = page.assetId ? assets[page.assetId]?.data : undefined;
        try {
          const url = await renderPageToDataUrl(page, assetData, {
            scale: 1.5,
            format: 'image/jpeg',
            quality: 0.88,
          });
          if (!cancelled && url) {
            setRenderedUrls((prev) => (prev[page.id] === url ? prev : { ...prev, [page.id]: url }));
          }
        } catch {
          // Ignora erro pontual de renderização
        }
      }
    };

    loadVisible();
    return () => {
      cancelled = true;
    };
  }, [pages, currentPageIndex, assets]);

  const currentSpread = getSpreadForPage(currentPageIndex, pages.length);

  const getNextPageIndex = useCallback(
    (fromIdx: number) => {
      if (pages.length <= 1) return 0;
      if (fromIdx <= 0) return 1;
      const sp = getSpreadForPage(fromIdx, pages.length);
      if (sp.isClosedBack) return pages.length - 1;
      const nextIdx = (sp.leftIdx ?? fromIdx) + 2;
      return Math.min(nextIdx, pages.length - 1);
    },
    [pages.length]
  );

  const getPrevPageIndex = useCallback(
    (fromIdx: number) => {
      if (fromIdx <= 0) return 0;
      if (fromIdx === 1 || fromIdx === 2) return 0;
      const sp = getSpreadForPage(fromIdx, pages.length);
      if (sp.isClosedBack) {
        // Volta para o último spread aberto antes da contracapa
        const lastOpen = pages.length - 2;
        return Math.max(1, lastOpen % 2 === 1 ? lastOpen : lastOpen - 1);
      }
      return Math.max(0, (sp.leftIdx ?? fromIdx) - 2);
    },
    [pages.length]
  );

  // Animação suave do hover na quina superior (dog-ear realista estilo Heyzine)
  useEffect(() => {
    if (hoverRafRef.current) cancelAnimationFrame(hoverRafRef.current);
    const target = hoverCorner ? 0.14 : 0;
    const step = () => {
      setHoverCurl((prev) => {
        const diff = target - prev;
        if (Math.abs(diff) < 0.005) return target;
        hoverRafRef.current = requestAnimationFrame(step);
        return prev + diff * 0.22;
      });
    };
    hoverRafRef.current = requestAnimationFrame(step);
    return () => {
      if (hoverRafRef.current) cancelAnimationFrame(hoverRafRef.current);
    };
  }, [hoverCorner]);

  const runFlipAnimation = useCallback(
    (dir: 'next' | 'prev', targetIdx: number, fromSpread: SpreadState, toSpread: SpreadState) => {
      if (animRafRef.current) cancelAnimationFrame(animRafRef.current);
      if (settings.soundEnabled) playPaperFlipSound();

      const duration = Math.max(280, settings.flipDuration);
      const startTime = performance.now();

      const step = (now: number) => {
        const elapsed = now - startTime;
        const raw = Math.min(1, elapsed / duration);
        // Easing suave tipo papel (easeInOutCubic)
        const eased = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;

        setFlipState({
          dir,
          progress: eased,
          fromSpread,
          toSpread,
        });

        if (raw < 1) {
          animRafRef.current = requestAnimationFrame(step);
        } else {
          setCurrentPageIndex(targetIdx);
          setFlipState(null);
          animRafRef.current = null;
        }
      };

      animRafRef.current = requestAnimationFrame(step);
    },
    [settings.flipDuration, settings.soundEnabled, setCurrentPageIndex]
  );

  const flipNext = useCallback(() => {
    if (flipState || currentSpread.isClosedBack || pages.length <= 1) return;
    const nextIdx = getNextPageIndex(currentPageIndex);
    if (nextIdx === currentPageIndex) return;
    const toSpread = getSpreadForPage(nextIdx, pages.length);
    runFlipAnimation('next', nextIdx, currentSpread, toSpread);
  }, [flipState, currentSpread, pages.length, getNextPageIndex, currentPageIndex, runFlipAnimation]);

  const flipPrev = useCallback(() => {
    if (flipState || currentSpread.isClosedFront) return;
    const prevIdx = getPrevPageIndex(currentPageIndex);
    if (prevIdx === currentPageIndex) return;
    const toSpread = getSpreadForPage(prevIdx, pages.length);
    runFlipAnimation('prev', prevIdx, currentSpread, toSpread);
  }, [flipState, currentSpread, getPrevPageIndex, currentPageIndex, pages.length, runFlipAnimation]);

  // Atalhos de teclado (setas)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key === 'ArrowRight') {
        flipNext();
      } else if (e.key === 'ArrowLeft') {
        flipPrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [flipNext, flipPrev]);

  // Zoom com roda do mouse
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

  // Pan ao dar zoom ou arrastar página
  const handleMouseDown = (e: React.MouseEvent) => {
    if (settings.showMeasures) {
      const rect = viewerStageRef.current?.getBoundingClientRect();
      if (rect) {
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        setMeasurePoints((prev) => (prev.length >= 2 ? [{ x, y }] : [...prev, { x, y }]));
      }
      return;
    }
    if (zoom > 1) {
      setIsPanning(true);
      panStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
      return;
    }

    // Inicia arrasto de virada de página
    const rect = viewerStageRef.current?.getBoundingClientRect();
    if (rect && !flipState) {
      const relX = e.clientX - rect.left;
      const isRightHalf = relX >= rect.width / 2;
      if (isRightHalf && !currentSpread.isClosedBack) {
        dragRef.current = { startX: e.clientX, dir: 'next' };
      } else if (!isRightHalf && !currentSpread.isClosedFront) {
        dragRef.current = { startX: e.clientX, dir: 'prev' };
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isPanning) {
      setPan({
        x: e.clientX - panStartRef.current.x,
        y: e.clientY - panStartRef.current.y,
      });
    }
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    setIsPanning(false);
    if (dragRef.current) {
      const dx = e.clientX - dragRef.current.startX;
      if (dragRef.current.dir === 'next' && dx < -30) {
        flipNext();
      } else if (dragRef.current.dir === 'prev' && dx > 30) {
        flipPrev();
      }
      dragRef.current = null;
    }
  };

  useEffect(() => {
    if (zoom <= 1) setPan({ x: 0, y: 0 });
  }, [zoom]);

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

  const renderPageSlot = (pageIdx: number | null, side: 'left' | 'right' | 'single') => {
    if (pageIdx === null || pageIdx < 0 || pageIdx >= pages.length) {
      return (
        <div
          style={{ width: `${pageWidthPx}px`, height: `${pageHeightPx}px` }}
          className="bg-slate-100 shrink-0"
        />
      );
    }
    const page = pages[pageIdx];
    const url = renderedUrls[page.id];
    return (
      <div
        style={{ width: `${pageWidthPx}px`, height: `${pageHeightPx}px` }}
        className="relative bg-white overflow-hidden shrink-0"
      >
        {url ? (
          <img
            src={url}
            alt={page.label || `Página ${pageIdx + 1}`}
            className="w-full h-full object-contain bg-white pointer-events-none block"
            draggable={false}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 text-slate-400 text-xs">
            <div className="w-6 h-6 border-2 border-slate-300 border-t-blue-500 rounded-full animate-spin mb-2" />
            Carregando pág. {pageIdx + 1}...
          </div>
        )}
        {/* Sombra realista na lombada central */}
        {side === 'left' && (
          <div className="absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-black/20 to-transparent pointer-events-none" />
        )}
        {side === 'right' && (
          <div className="absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-black/20 to-transparent pointer-events-none" />
        )}
      </div>
    );
  };

  // Define o spread base estático e a folha animada em 3D
  const isClosed = currentSpread.isClosedFront || currentSpread.isClosedBack;
  const bookTotalWidth = isClosed && !flipState ? pageWidthPx : pageWidthPx * 2;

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
      {!currentSpread.isClosedFront && (
        <button
          onClick={() => setCurrentPageIndex(0)}
          className="absolute top-4 left-4 z-20 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1e202b]/90 hover:bg-[#282b3a] text-slate-200 text-xs font-medium border border-slate-700/80 shadow-lg backdrop-blur transition cursor-pointer"
          title="Voltar para a capa fechada"
        >
          <Book className="w-3.5 h-3.5 text-blue-400" />
          Fechar livro
        </button>
      )}

      {/* Seta Esquerda Grande */}
      <button
        onClick={flipPrev}
        disabled={currentSpread.isClosedFront}
        className={`absolute left-4 z-20 w-11 h-11 rounded-full flex items-center justify-center border transition ${
          currentSpread.isClosedFront
            ? 'opacity-20 cursor-not-allowed bg-slate-900 border-slate-800 text-slate-600'
            : 'bg-[#1d1f2a]/90 hover:bg-blue-600 border-slate-700 text-white shadow-xl cursor-pointer'
        }`}
        title="Página anterior (Seta Esquerda)"
      >
        <ChevronLeft className="w-6 h-6" />
      </button>

      {/* Palco do Livro com Perspectiva 3D, Zoom e Pan */}
      <div
        ref={viewerStageRef}
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transition: isPanning ? 'none' : 'transform 0.15s ease-out',
          perspective: '2400px',
        }}
        className="relative flex items-center justify-center"
      >
        {/* Overlay de Medidas com 1 clique */}
        {settings.showMeasures && (
          <div className="absolute -inset-8 pointer-events-none z-30">
            <div className="absolute top-0 left-8 right-8 h-5 border-b border-blue-400/70 flex items-center justify-center">
              <span className="bg-[#121318] px-2 text-[11px] font-mono text-blue-300">
                {formatDimension(baseSize.width, settings.unit)}
                {!isClosed ? ` (aberto: ${formatDimension(baseSize.width * 2, settings.unit)})` : ''}
              </span>
            </div>
            <div className="absolute top-8 bottom-8 left-0 w-6 border-r border-blue-400/70 flex items-center justify-center">
              <span className="bg-[#121318] py-1 text-[11px] font-mono text-blue-300 -rotate-90 whitespace-nowrap">
                {formatDimension(baseSize.height, settings.unit)}
              </span>
            </div>
            {assemblyMode === 'both' && interiorPages.length > 0 && (
              <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 bg-purple-950/90 border border-purple-500/50 px-3 py-0.5 rounded-full text-[11px] text-purple-200 whitespace-nowrap shadow">
                Lombada est.: <strong>{spineMm} mm</strong> ({interiorSheets} fls × {settings.paperThicknessMm} mm)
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

        {/* LIVRO FÍSICO COM DOBRA DIAGONAL REAL (ESTILO HEYZINE) */}
        <div
          style={{
            width: `${bookTotalWidth}px`,
            height: `${pageHeightPx}px`,
            transformStyle: 'preserve-3d',
          }}
          className={`relative flex transition-all duration-300 ${
            isClosed && !flipState ? 'book-closed-shadow' : 'book-open-shadow'
          }`}
        >
          {/* Caso 1: Livro fechado na capa (sem animação) */}
          {!flipState && currentSpread.isClosedFront && (
            <div
              onClick={flipNext}
              onMouseMove={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                const nearTopRight = e.clientX - r.left > r.width * 0.65 && e.clientY - r.top < r.height * 0.4;
                setHoverCorner(nearTopRight ? 'right' : null);
              }}
              onMouseLeave={() => setHoverCorner(null)}
              className="relative cursor-pointer overflow-hidden"
              style={{ width: `${pageWidthPx}px`, height: `${pageHeightPx}px` }}
              title="Clique na quina superior ou na página para abrir"
            >
              {/* Próxima página por baixo para aparecer na dobra do hover */}
              {pages.length > 1 && (
                <div className="absolute inset-0">
                  {renderPageSlot(1, 'right')}
                </div>
              )}
              {/* Capa por cima com recorte diagonal no hover */}
              <div
                className="absolute inset-0"
                style={{
                  clipPath:
                    hoverCurl > 0.005
                      ? `polygon(0 0, ${(1 - hoverCurl) * 100}% 0, 100% ${hoverCurl * 130}%, 100% 100%, 0 100%)`
                      : undefined,
                }}
              >
                {renderPageSlot(0, 'single')}
              </div>
              {/* Aba dobrada da quina superior direita */}
              {hoverCurl > 0.005 && pages.length > 1 && (
                <div
                  className="absolute top-0 right-0 pointer-events-none"
                  style={{
                    width: `${hoverCurl * pageWidthPx}px`,
                    height: `${hoverCurl * 1.3 * pageHeightPx}px`,
                    background:
                      'linear-gradient(225deg, transparent 48%, rgba(0,0,0,0.22) 49%, #f8fafc 52%, #e2e8f0 78%, #cbd5e1 100%)',
                    boxShadow: '-4px 6px 14px rgba(0,0,0,0.32)',
                    borderBottomLeftRadius: '4px',
                  }}
                />
              )}
            </div>
          )}

          {/* Caso 2: Livro fechado na contracapa (sem animação) */}
          {!flipState && currentSpread.isClosedBack && (
            <div
              onClick={flipPrev}
              onMouseMove={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                const nearTopLeft = e.clientX - r.left < r.width * 0.35 && e.clientY - r.top < r.height * 0.4;
                setHoverCorner(nearTopLeft ? 'left' : null);
              }}
              onMouseLeave={() => setHoverCorner(null)}
              className="relative cursor-pointer overflow-hidden"
              style={{ width: `${pageWidthPx}px`, height: `${pageHeightPx}px` }}
              title="Clique para voltar"
            >
              {pages.length > 1 && (
                <div className="absolute inset-0">
                  {renderPageSlot(Math.max(0, pages.length - 2), 'left')}
                </div>
              )}
              <div
                className="absolute inset-0"
                style={{
                  clipPath:
                    hoverCurl > 0.005
                      ? `polygon(${hoverCurl * 100}% 0, 100% 0, 100% 100%, 0 100%, 0 ${hoverCurl * 130}%)`
                      : undefined,
                }}
              >
                {renderPageSlot(currentSpread.leftIdx, 'single')}
              </div>
              {hoverCurl > 0.005 && (
                <div
                  className="absolute top-0 left-0 pointer-events-none"
                  style={{
                    width: `${hoverCurl * pageWidthPx}px`,
                    height: `${hoverCurl * 1.3 * pageHeightPx}px`,
                    background:
                      'linear-gradient(135deg, transparent 48%, rgba(0,0,0,0.22) 49%, #f8fafc 52%, #e2e8f0 78%, #cbd5e1 100%)',
                    boxShadow: '4px 6px 14px rgba(0,0,0,0.32)',
                    borderBottomRightRadius: '4px',
                  }}
                />
              )}
            </div>
          )}

          {/* Caso 3: Livro aberto em 2 páginas (sem animação) */}
          {!flipState && !isClosed && (
            <>
              <div
                onClick={flipPrev}
                onMouseMove={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  const nearTopLeft = e.clientX - r.left < r.width * 0.35 && e.clientY - r.top < r.height * 0.4;
                  setHoverCorner(nearTopLeft ? 'left' : null);
                }}
                onMouseLeave={() => setHoverCorner(null)}
                className="relative cursor-pointer overflow-hidden"
                style={{ width: `${pageWidthPx}px`, height: `${pageHeightPx}px` }}
                title="Página anterior"
              >
                <div className="absolute inset-0">
                  {renderPageSlot(Math.max(0, (currentSpread.leftIdx ?? 1) - 2), 'left')}
                </div>
                <div
                  className="absolute inset-0"
                  style={{
                    clipPath:
                      hoverCorner === 'left' && hoverCurl > 0.005
                        ? `polygon(${hoverCurl * 100}% 0, 100% 0, 100% 100%, 0 100%, 0 ${hoverCurl * 130}%)`
                        : undefined,
                  }}
                >
                  {renderPageSlot(currentSpread.leftIdx, 'left')}
                </div>
                {hoverCorner === 'left' && hoverCurl > 0.005 && (
                  <div
                    className="absolute top-0 left-0 pointer-events-none"
                    style={{
                      width: `${hoverCurl * pageWidthPx}px`,
                      height: `${hoverCurl * 1.3 * pageHeightPx}px`,
                      background:
                        'linear-gradient(135deg, transparent 48%, rgba(0,0,0,0.22) 49%, #f8fafc 52%, #e2e8f0 78%, #cbd5e1 100%)',
                      boxShadow: '4px 6px 14px rgba(0,0,0,0.32)',
                    }}
                  />
                )}
              </div>

              <div
                onClick={flipNext}
                onMouseMove={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  const nearTopRight = e.clientX - r.left > r.width * 0.65 && e.clientY - r.top < r.height * 0.4;
                  setHoverCorner(nearTopRight ? 'right' : null);
                }}
                onMouseLeave={() => setHoverCorner(null)}
                className="relative cursor-pointer overflow-hidden"
                style={{ width: `${pageWidthPx}px`, height: `${pageHeightPx}px` }}
                title="Próxima página"
              >
                <div className="absolute inset-0">
                  {renderPageSlot(Math.min(pages.length - 1, (currentSpread.rightIdx ?? 0) + 2), 'right')}
                </div>
                <div
                  className="absolute inset-0"
                  style={{
                    clipPath:
                      hoverCorner === 'right' && hoverCurl > 0.005
                        ? `polygon(0 0, ${(1 - hoverCurl) * 100}% 0, 100% ${hoverCurl * 130}%, 100% 100%, 0 100%)`
                        : undefined,
                  }}
                >
                  {renderPageSlot(currentSpread.rightIdx, 'right')}
                </div>
                {hoverCorner === 'right' && hoverCurl > 0.005 && (
                  <div
                    className="absolute top-0 right-0 pointer-events-none"
                    style={{
                      width: `${hoverCurl * pageWidthPx}px`,
                      height: `${hoverCurl * 1.3 * pageHeightPx}px`,
                      background:
                        'linear-gradient(225deg, transparent 48%, rgba(0,0,0,0.22) 49%, #f8fafc 52%, #e2e8f0 78%, #cbd5e1 100%)',
                      boxShadow: '-4px 6px 14px rgba(0,0,0,0.32)',
                    }}
                  />
                )}
              </div>
            </>
          )}

          {/* Caso 4: Animação de Dobra Diagonal Real (Page Curl) */}
          {flipState &&
            (() => {
              const t = flipState.progress;
              const isNext = flipState.dir === 'next';

              // Linha de dobra diagonal avançando de 0% -> 100%
              const cutX = Math.min(100, t * 145);
              const cutY = Math.min(100, t * 185);
              const foldWidthPx = Math.sin(t * Math.PI) * pageWidthPx * 0.42;

              return (
                <>
                  {/* Lado esquerdo */}
                  <div
                    className="relative overflow-hidden"
                    style={{ width: `${pageWidthPx}px`, height: `${pageHeightPx}px` }}
                  >
                    {isNext ? (
                      <>
                        {flipState.fromSpread.isClosedFront ? (
                          <div className="w-full h-full bg-transparent" />
                        ) : (
                          renderPageSlot(flipState.fromSpread.leftIdx, 'left')
                        )}
                        {t > 0.45 && (
                          <div
                            style={{ opacity: Math.min(1, (t - 0.45) / 0.55) }}
                            className="absolute inset-0 shadow-lg"
                          >
                            {renderPageSlot(flipState.toSpread.leftIdx, 'left')}
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        {flipState.toSpread.isClosedFront ? (
                          <div className="w-full h-full bg-transparent" />
                        ) : (
                          renderPageSlot(flipState.toSpread.leftIdx, 'left')
                        )}
                        <div
                          className="absolute inset-0"
                          style={{
                            clipPath: `polygon(${cutX}% 0, 100% 0, 100% 100%, 0 100%, 0 ${cutY}%)`,
                          }}
                        >
                          {renderPageSlot(flipState.fromSpread.leftIdx, 'left')}
                        </div>
                        {/* Dobra diagonal realista no lado esquerdo */}
                        <div
                          className="absolute top-0 pointer-events-none"
                          style={{
                            left: `${Math.max(0, cutX - 18)}%`,
                            width: `${foldWidthPx}px`,
                            height: `${pageHeightPx}px`,
                            background:
                              'linear-gradient(105deg, rgba(0,0,0,0.35) 0%, #ffffff 35%, #e2e8f0 75%, rgba(0,0,0,0.28) 100%)',
                            boxShadow: '8px 0 24px rgba(0,0,0,0.4)',
                            transform: `skewY(${Math.sin(t * Math.PI) * 8}deg)`,
                          }}
                        />
                      </>
                    )}
                  </div>

                  {/* Lado direito */}
                  <div
                    className="relative overflow-hidden"
                    style={{ width: `${pageWidthPx}px`, height: `${pageHeightPx}px` }}
                  >
                    {isNext ? (
                      <>
                        {flipState.toSpread.isClosedBack ? (
                          <div className="w-full h-full bg-transparent" />
                        ) : (
                          renderPageSlot(flipState.toSpread.rightIdx, 'right')
                        )}
                        <div
                          className="absolute inset-0"
                          style={{
                            clipPath: `polygon(0 0, ${100 - cutX}% 0, 100% ${cutY}%, 100% 100%, 0 100%)`,
                          }}
                        >
                          {renderPageSlot(flipState.fromSpread.rightIdx, 'right')}
                        </div>
                        {/* Dobra diagonal realista com brilho e sombra */}
                        <div
                          className="absolute top-0 pointer-events-none"
                          style={{
                            right: `${Math.max(0, cutX - 18)}%`,
                            width: `${foldWidthPx}px`,
                            height: `${pageHeightPx}px`,
                            background:
                              'linear-gradient(75deg, rgba(0,0,0,0.28) 0%, #e2e8f0 25%, #ffffff 65%, rgba(0,0,0,0.35) 100%)',
                            boxShadow: '-8px 0 24px rgba(0,0,0,0.4)',
                            transform: `skewY(${Math.sin(t * Math.PI) * -8}deg)`,
                          }}
                        />
                      </>
                    ) : (
                      <>
                        {flipState.fromSpread.isClosedBack ? (
                          <div className="w-full h-full bg-transparent" />
                        ) : (
                          renderPageSlot(flipState.fromSpread.rightIdx, 'right')
                        )}
                        {t > 0.45 && (
                          <div
                            style={{ opacity: Math.min(1, (t - 0.45) / 0.55) }}
                            className="absolute inset-0 shadow-lg"
                          >
                            {renderPageSlot(flipState.toSpread.rightIdx, 'right')}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </>
              );
            })()}
        </div>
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
        onClick={flipNext}
        disabled={currentSpread.isClosedBack}
        className={`absolute right-4 z-20 w-11 h-11 rounded-full flex items-center justify-center border transition ${
          currentSpread.isClosedBack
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
