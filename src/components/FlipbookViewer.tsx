import React, { useEffect, useRef, useState, useCallback } from 'react';
import { PageFlip } from 'page-flip';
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

  const containerRef = useRef<HTMLDivElement>(null);
  const bookElRef = useRef<HTMLDivElement>(null);
  const pageFlipRef = useRef<PageFlip | null>(null);
  const imgMapRef = useRef<Map<string, { img: HTMLImageElement; loader: HTMLDivElement }>>(new Map());

  const [renderedUrls, setRenderedUrls] = useState<Record<string, string>>({});
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef({ x: 0, y: 0 });

  // Régua de medição por 2 cliques
  const [measurePoints, setMeasurePoints] = useState<Array<{ x: number; y: number }>>([]);
  const viewerStageRef = useRef<HTMLDivElement>(null);

  // Calcula proporção da página base
  const baseSize = pages[0] ? getEffectivePageSizeMm(pages[0]) : { width: 210, height: 297 };
  const aspectRatio = baseSize.width / baseSize.height;
  const pageHeightPx = 560;
  const pageWidthPx = Math.round(pageHeightPx * aspectRatio);

  // Renderização progressiva: renderiza páginas visíveis e adjacentes em alta resolução
  useEffect(() => {
    let cancelled = false;
    const indicesToRender = new Set<number>();
    for (let offset = -2; offset <= 3; offset++) {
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

  // Atualiza src das imagens já montadas no StPageFlip sem recriar o livro
  useEffect(() => {
    for (const [pageId, url] of Object.entries(renderedUrls)) {
      const entry = imgMapRef.current.get(pageId);
      if (entry && url) {
        if (entry.img.src !== url) {
          entry.img.src = url;
        }
        entry.loader.style.display = 'none';
      }
    }
  }, [renderedUrls]);

  // Inicializa StPageFlip criando os nós DOM fora da reconciliação do React
  useEffect(() => {
    const root = bookElRef.current;
    if (!root || pages.length === 0) return;

    if (pageFlipRef.current) {
      pageFlipRef.current.destroy();
      pageFlipRef.current = null;
    }
    root.innerHTML = '';
    imgMapRef.current.clear();

    const pageElements: HTMLElement[] = pages.map((page, idx) => {
      const item = document.createElement('div');
      item.className = 'flip-page-item bg-white overflow-hidden relative';
      item.dataset.density = idx === 0 || idx === pages.length - 1 ? 'hard' : 'soft';
      item.style.width = `${pageWidthPx}px`;
      item.style.height = `${pageHeightPx}px`;
      item.style.backgroundColor = '#ffffff';

      const img = document.createElement('img');
      img.alt = page.label || `Página ${idx + 1}`;
      img.draggable = false;
      img.style.width = '100%';
      img.style.height = '100%';
      img.style.objectFit = 'contain';
      img.style.display = 'block';
      img.style.backgroundColor = '#ffffff';
      img.style.pointerEvents = 'none';

      const existingUrl = renderedUrls[page.id];
      if (existingUrl) {
        img.src = existingUrl;
      }

      const loader = document.createElement('div');
      loader.className =
        'absolute inset-0 flex flex-col items-center justify-center bg-slate-100 text-slate-400 text-xs pointer-events-none';
      loader.innerHTML = `<div class="w-6 h-6 border-2 border-slate-300 border-t-blue-500 rounded-full animate-spin mb-2"></div>Carregando pág. ${idx + 1}...`;
      if (existingUrl) {
        loader.style.display = 'none';
      }

      item.appendChild(img);
      item.appendChild(loader);
      root.appendChild(item);

      imgMapRef.current.set(page.id, { img, loader });
      return item;
    });

    const pf = new PageFlip(root, {
      width: pageWidthPx,
      height: pageHeightPx,
      size: 'fixed',
      minWidth: 280,
      maxWidth: 1000,
      minHeight: 360,
      maxHeight: 1200,
      maxShadowOpacity: settings.flipIntensity,
      showCover: true, // REGRA OBRIGATÓRIA: começa fechado na capa e fecha na contracapa
      mobileScrollSupport: false,
      flippingTime: settings.flipDuration,
      usePortrait: true,
      startPage: 0, // Sempre inicia fechado
      drawShadow: true,
    });

    pf.loadFromHTML(pageElements);

    pf.on('flip', (e: { data: number }) => {
      setCurrentPageIndex(e.data);
      if (useFlipbookStore.getState().settings.soundEnabled) {
        playPaperFlipSound();
      }
    });

    pageFlipRef.current = pf;

    return () => {
      pf.destroy();
      pageFlipRef.current = null;
      if (root) root.innerHTML = '';
      imgMapRef.current.clear();
    };
  }, [pages, pageWidthPx, pageHeightPx, settings.flipDuration, settings.flipIntensity]);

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
        pageFlipRef.current?.flipNext();
      } else if (e.key === 'ArrowLeft') {
        pageFlipRef.current?.flipPrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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

  // Pan ao dar zoom
  const handleMouseDown = (e: React.MouseEvent) => {
    if (settings.showMeasures) {
      // Modo régua de medição por 2 cliques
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

  // Reset pan quando zoom volta a 1
  useEffect(() => {
    if (zoom <= 1) setPan({ x: 0, y: 0 });
  }, [zoom]);

  const isClosedFront = currentPageIndex === 0;
  const isClosedBack = pages.length > 1 && currentPageIndex === pages.length - 1;

  // Cálculo da lombada estimada
  const interiorSheets = Math.ceil(interiorPages.length / 2);
  const spineMm = Math.round(interiorSheets * settings.paperThicknessMm * 100) / 100;

  // Distância medida entre 2 cliques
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
      ref={containerRef}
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
        onClick={() => pageFlipRef.current?.flipPrev()}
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
        {/* Overlay de Medidas com 1 clique */}
        {settings.showMeasures && (
          <div className="absolute -inset-8 pointer-events-none z-30">
            {/* Cotas superior e lateral */}
            <div className="absolute top-0 left-8 right-8 h-5 border-b border-blue-400/70 flex items-center justify-center">
              <span className="bg-[#121318] px-2 text-[11px] font-mono text-blue-300">
                {formatDimension(baseSize.width, settings.unit)}
                {!isClosedFront && !isClosedBack ? ` (aberto: ${formatDimension(baseSize.width * 2, settings.unit)})` : ''}
              </span>
            </div>
            <div className="absolute top-8 bottom-8 left-0 w-6 border-r border-blue-400/70 flex items-center justify-center">
              <span className="bg-[#121318] py-1 text-[11px] font-mono text-blue-300 -rotate-90 whitespace-nowrap">
                {formatDimension(baseSize.height, settings.unit)}
              </span>
            </div>

            {/* Lombada estimada */}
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

        {/* Container do StPageFlip */}
        <div
          className={`transition-shadow duration-300 ${
            isClosedFront || isClosedBack ? 'book-closed-shadow' : 'book-open-shadow'
          }`}
        >
          <div ref={bookElRef} className="flip-book-root" />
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
        onClick={() => pageFlipRef.current?.flipNext()}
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
