import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Book, ChevronDown, ChevronUp, Eye, Rotate3d, Ruler, X } from 'lucide-react';
import { useFlipbookStore, selectTabPages } from '../store/useFlipbookStore';
import { renderPageToDataUrl } from '../services/pdfService';
import { formatDimension, getEffectivePageSizeMm } from '../utils/units';
import type { WireColor } from '../types/flipbook';

const WIRE_COLORS: Record<WireColor, { main: string; highlight: string; shadow: string }> = {
  silver: { main: '#cbd5e1', highlight: '#f8fafc', shadow: '#475569' },
  black: { main: '#1e293b', highlight: '#475569', shadow: '#020617' },
  gold: { main: '#eab308', highlight: '#fef08a', shadow: '#854d0e' },
  blue: { main: '#2563eb', highlight: '#60a5fa', shadow: '#1e3a8a' },
  white: { main: '#f1f5f9', highlight: '#ffffff', shadow: '#94a3b8' },
  copper: { main: '#b45309', highlight: '#fdba74', shadow: '#451a03' },
};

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
    const gain = ctx.createGain();
    gain.gain.value = 0.12;
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  } catch {
    // Ignora
  }
}

export const WireOCalendarViewer: React.FC = () => {
  const pages = useFlipbookStore(selectTabPages);
  const {
    assets,
    currentPageIndex,
    setCurrentPageIndex,
    zoom,
    setZoom,
    settings,
    updateWireO,
    interiorPages,
  } = useFlipbookStore();

  const [renderedUrls, setRenderedUrls] = useState<Record<string, string>>({});
  // Ângulo atual da folha sendo virada: 0° (repouso na frente) até 180° (virada para cima/trás)
  const [dragAngle, setDragAngle] = useState<number | null>(null);
  const [animatingTo, setAnimatingTo] = useState<'next' | 'prev' | null>(null);
  const [hoverTilt, setHoverTilt] = useState({ x: 0, y: 0 });
  const [measurePoints, setMeasurePoints] = useState<Array<{ x: number; y: number }>>([]);

  const dragStartY = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const isDeskCalendar = settings.bindingMode === 'desk-calendar';
  const wire = settings.wireO;
  const wirePalette = WIRE_COLORS[wire.color];

  // Dimensões base da folha
  const baseSize = pages[0] ? getEffectivePageSizeMm(pages[0]) : { width: 210, height: 148 };
  const aspectRatio = baseSize.width / baseSize.height;
  const maxStageH = isDeskCalendar ? 400 : 480;
  const pageHeightPx = Math.round(Math.min(maxStageH, 520 / Math.max(0.7, aspectRatio)));
  const pageWidthPx = Math.round(pageHeightPx * aspectRatio);

  // Cálculo das argolas do wire-o em mm
  const pitchMm = wire.pitch === '3:1' ? 8.47 : 12.7;
  const usableWidthMm = Math.max(20, baseSize.width - 16);
  const ringCount = Math.max(4, Math.floor(usableWidthMm / pitchMm));
  const pxPerMm = pageWidthPx / baseSize.width;
  const holeTopPx = Math.max(6, Math.round(wire.holeMarginMm * pxPerMm));
  const holeSizePx = Math.max(5, Math.round(wire.holeDiameterMm * pxPerMm));

  // Renderização progressiva das páginas próximas
  useEffect(() => {
    let cancelled = false;
    const indices = [currentPageIndex - 1, currentPageIndex, currentPageIndex + 1, currentPageIndex + 2];
    const load = async () => {
      for (const idx of indices) {
        if (idx < 0 || idx >= pages.length) continue;
        const page = pages[idx];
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
          // Ignora
        }
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [pages, currentPageIndex, assets]);

  const flipNext = useCallback(() => {
    if (currentPageIndex >= pages.length - 1 || animatingTo) return;
    setAnimatingTo('next');
    if (settings.soundEnabled) playPaperFlipSound();
    setTimeout(() => {
      setCurrentPageIndex(currentPageIndex + 1);
      setAnimatingTo(null);
      setDragAngle(null);
    }, settings.flipDuration * 0.75);
  }, [currentPageIndex, pages.length, animatingTo, settings.soundEnabled, settings.flipDuration, setCurrentPageIndex]);

  const flipPrev = useCallback(() => {
    if (currentPageIndex <= 0 || animatingTo) return;
    setAnimatingTo('prev');
    if (settings.soundEnabled) playPaperFlipSound();
    setTimeout(() => {
      setCurrentPageIndex(currentPageIndex - 1);
      setAnimatingTo(null);
      setDragAngle(null);
    }, settings.flipDuration * 0.75);
  }, [currentPageIndex, animatingTo, settings.soundEnabled, settings.flipDuration, setCurrentPageIndex]);

  // Teclado (↑ ↓ ← →)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
        e.preventDefault();
        flipNext();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
        e.preventDefault();
        flipPrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [flipNext, flipPrev]);

  // Arrastar verticalmente (mouse/touch)
  const handlePointerDown = (e: React.PointerEvent) => {
    if (settings.showMeasures) {
      const rect = stageRef.current?.getBoundingClientRect();
      if (rect) {
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        setMeasurePoints((prev) => (prev.length >= 2 ? [{ x, y }] : [...prev, { x, y }]));
      }
      return;
    }
    dragStartY.current = e.clientY;
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (wire.perspectiveMode === '3/4' && stageRef.current && dragStartY.current === null) {
      const rect = stageRef.current.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      setHoverTilt({ x: -ny * 8, y: nx * 12 });
    }

    if (dragStartY.current === null) return;
    const dy = dragStartY.current - e.clientY; // positivo = arrastando para cima
    const ratio = Math.max(0, Math.min(1, dy / (pageHeightPx * 0.8)));
    if (dy > 5 && currentPageIndex < pages.length - 1) {
      setDragAngle(ratio * 180);
    }
  };

  const handlePointerUp = () => {
    if (dragStartY.current === null) return;
    dragStartY.current = null;
    if (dragAngle !== null) {
      if (dragAngle > 85) {
        flipNext();
      } else {
        setDragAngle(null);
      }
    }
  };

  if (pages.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center text-slate-500 text-sm">
        Nenhuma página carregada.
      </div>
    );
  }

  const currentPage = pages[currentPageIndex];
  const nextPage = pages[currentPageIndex + 1];
  const isClosedFront = currentPageIndex === 0;
  const isClosedBack = pages.length > 1 && currentPageIndex === pages.length - 1;

  // Ângulo efetivo da folha frontal
  const activeRotateX =
    animatingTo === 'next'
      ? 175
      : animatingTo === 'prev'
      ? 0
      : dragAngle !== null
      ? dragAngle
      : 0;

  // Perspectiva 3/4 ou frontal
  const baseSceneTransform =
    wire.perspectiveMode === '3/4'
      ? `rotateX(${5 + hoverTilt.x}deg) rotateY(${-14 + hoverTilt.y}deg)`
      : `rotateX(${isDeskCalendar ? wire.baseAngleDeg * 0.4 : 0}deg) rotateY(0deg)`;

  // Medidas
  const interiorSheets = Math.ceil(interiorPages.length / 2);
  const blockThicknessMm = Math.round(interiorSheets * settings.paperThicknessMm * 100) / 100;
  const standingHeightMm = isDeskCalendar
    ? Math.round(baseSize.height * Math.cos((wire.baseAngleDeg * Math.PI) / 180) * 10) / 10
    : baseSize.height;

  let measuredDistanceMm: number | null = null;
  if (measurePoints.length === 2) {
    const dx = measurePoints[1].x - measurePoints[0].x;
    const dy = measurePoints[1].y - measurePoints[0].y;
    const distPx = Math.sqrt(dx * dx + dy * dy);
    measuredDistanceMm = Math.round((distPx / (pxPerMm * zoom)) * 10) / 10;
  }

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onWheel={(e) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          setZoom(zoom + (e.deltaY < 0 ? 0.1 : -0.1));
        }
      }}
      className={`relative flex-1 flex flex-col items-center justify-center overflow-hidden select-none ${
        isDeskCalendar && wire.deskSurface === 'table'
          ? 'bg-gradient-to-b from-[#151720] via-[#1c202c] to-[#262a36]'
          : 'bg-[#121318]'
      }`}
    >
      {/* Controles flutuantes superiores */}
      <div className="absolute top-4 left-4 z-20 flex items-center gap-2">
        {!isClosedFront && (
          <button
            onClick={() => setCurrentPageIndex(0)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1e202b]/90 hover:bg-[#282b3a] text-slate-200 text-xs font-medium border border-slate-700/80 shadow-lg cursor-pointer"
          >
            <Book className="w-3.5 h-3.5 text-blue-400" />
            Voltar à capa
          </button>
        )}

        <button
          onClick={() =>
            updateWireO({ perspectiveMode: wire.perspectiveMode === 'front' ? '3/4' : 'front' })
          }
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border shadow-lg cursor-pointer ${
            wire.perspectiveMode === '3/4'
              ? 'bg-blue-600 border-blue-500 text-white'
              : 'bg-[#1e202b]/90 border-slate-700/80 text-slate-200 hover:bg-[#282b3a]'
          }`}
          title="Alternar visão frontal / perspectiva 3/4"
        >
          {wire.perspectiveMode === '3/4' ? (
            <Rotate3d className="w-3.5 h-3.5" />
          ) : (
            <Eye className="w-3.5 h-3.5" />
          )}
          {wire.perspectiveMode === '3/4' ? 'Visão 3/4' : 'Visão Frontal'}
        </button>
      </div>

      {/* Botões de navegação vertical */}
      <button
        onClick={flipPrev}
        disabled={isClosedFront}
        className={`absolute top-4 right-4 z-20 flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-medium transition ${
          isClosedFront
            ? 'opacity-30 cursor-not-allowed bg-slate-900 border-slate-800 text-slate-500'
            : 'bg-[#1e202b]/90 hover:bg-blue-600 border-slate-700 text-white shadow-lg cursor-pointer'
        }`}
        title="Folha anterior (Seta Baixo / Esquerda)"
      >
        <ChevronDown className="w-4 h-4" />
        Voltar folha
      </button>

      <button
        onClick={flipNext}
        disabled={isClosedBack}
        className={`absolute bottom-5 right-4 z-20 flex items-center gap-1 px-4 py-2 rounded-xl border text-xs font-semibold transition ${
          isClosedBack
            ? 'opacity-30 cursor-not-allowed bg-slate-900 border-slate-800 text-slate-500'
            : 'bg-blue-600 hover:bg-blue-500 border-blue-400/40 text-white shadow-xl cursor-pointer'
        }`}
        title="Virar folha para cima (Seta Cima / Direita)"
      >
        <ChevronUp className="w-4 h-4" />
        Virar para cima
      </button>

      {/* Palco 3D do Calendário / Bloco */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        style={{
          perspective: '1600px',
          transform: `scale(${zoom})`,
          transition: 'transform 0.15s ease-out',
        }}
        className={`relative flex flex-col items-center justify-center ${
          settings.showMeasures ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        <div
          style={{
            width: `${pageWidthPx}px`,
            height: `${pageHeightPx}px`,
            transformStyle: 'preserve-3d',
            transform: baseSceneTransform,
            transition: 'transform 0.35s ease-out',
          }}
          className="relative"
        >
          {/* Base / Cavalete Traseiro Rígido (somente modo calendário de mesa) */}
          {isDeskCalendar && wire.showBase && (
            <div
              style={{
                width: `${pageWidthPx + 14}px`,
                height: `${pageHeightPx + 14}px`,
                left: '-7px',
                top: '-4px',
                transform: 'translateZ(-18px)',
              }}
              className="absolute rounded-md bg-gradient-to-b from-slate-200 to-slate-300 border border-slate-400/60 shadow-2xl"
            />
          )}

          {/* Folha de Baixo (Próxima folha) */}
          {nextPage && (
            <div
              style={{ width: `${pageWidthPx}px`, height: `${pageHeightPx}px` }}
              className="absolute inset-0 bg-white rounded-sm overflow-hidden shadow-md border border-slate-300/60"
            >
              {renderedUrls[nextPage.id] && (
                <img
                  src={renderedUrls[nextPage.id]}
                  alt="Próxima folha"
                  className="w-full h-full object-contain pointer-events-none"
                  draggable={false}
                />
              )}
              {/* Furos na folha de baixo */}
              <div
                style={{ top: `${holeTopPx - holeSizePx / 2}px` }}
                className="absolute left-3 right-3 flex justify-between pointer-events-none"
              >
                {Array.from({ length: ringCount }).map((_, i) => (
                  <div
                    key={i}
                    style={{ width: `${holeSizePx}px`, height: `${holeSizePx}px` }}
                    className="rounded-full bg-[#1a1d26] shadow-inner border border-slate-400/70"
                  />
                ))}
              </div>
            </div>
          )}

          {/* Folha Atual (com giro 3D em torno do TOPO: rotateX) */}
          <div
            style={{
              width: `${pageWidthPx}px`,
              height: `${pageHeightPx}px`,
              transformOrigin: 'top center',
              transform: `rotateX(${activeRotateX}deg)`,
              transition:
                dragAngle !== null
                  ? 'none'
                  : `transform ${settings.flipDuration * 0.75}ms cubic-bezier(0.22, 1, 0.36, 1)`,
              backfaceVisibility: 'hidden',
            }}
            className="absolute inset-0 bg-white rounded-sm overflow-hidden shadow-xl border border-slate-200 z-10"
          >
            {renderedUrls[currentPage.id] ? (
              <img
                src={renderedUrls[currentPage.id]}
                alt={currentPage.label || `Folha ${currentPageIndex + 1}`}
                className="w-full h-full object-contain pointer-events-none"
                draggable={false}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs">
                Carregando folha...
              </div>
            )}

            {/* Brilho/Sombra dinâmica durante o giro */}
            {activeRotateX > 2 && (
              <div
                style={{ opacity: Math.min(0.45, (activeRotateX / 180) * settings.flipIntensity) }}
                className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-white/30 pointer-events-none"
              />
            )}

            {/* Furos alinhados no topo da folha atual */}
            <div
              style={{ top: `${holeTopPx - holeSizePx / 2}px` }}
              className="absolute left-3 right-3 flex justify-between pointer-events-none"
            >
              {Array.from({ length: ringCount }).map((_, i) => (
                <div
                  key={i}
                  style={{ width: `${holeSizePx}px`, height: `${holeSizePx}px` }}
                  className="rounded-full bg-[#1a1d26] shadow-inner border border-slate-400/80"
                />
              ))}
            </div>
          </div>

          {/* Espiral Wire-O no TOPO (camada frontal passando pelos furos) */}
          <div
            style={{ top: `-${Math.round(holeSizePx * 1.4)}px` }}
            className="absolute left-3 right-3 flex justify-between pointer-events-none z-20"
          >
            {Array.from({ length: ringCount }).map((_, i) => (
              <div key={i} className="flex gap-[2px]" style={{ width: `${holeSizePx}px` }}>
                {/* Argola dupla metálica */}
                <div
                  style={{
                    width: `${Math.max(2, Math.round(wire.wireDiameterMm * pxPerMm))}px`,
                    height: `${holeTopPx + Math.round(holeSizePx * 1.4)}px`,
                    background: `linear-gradient(90deg, ${wirePalette.shadow}, ${wirePalette.highlight}, ${wirePalette.main})`,
                  }}
                  className="rounded-full shadow-md"
                />
                <div
                  style={{
                    width: `${Math.max(2, Math.round(wire.wireDiameterMm * pxPerMm))}px`,
                    height: `${holeTopPx + Math.round(holeSizePx * 1.4)}px`,
                    background: `linear-gradient(90deg, ${wirePalette.shadow}, ${wirePalette.highlight}, ${wirePalette.main})`,
                  }}
                  className="rounded-full shadow-md"
                />
              </div>
            ))}
          </div>

          {/* Overlay de Medidas com 1 clique */}
          {settings.showMeasures && (
            <div className="absolute -inset-8 pointer-events-none z-30">
              <div className="absolute top-0 left-8 right-8 h-5 border-b border-blue-400/70 flex items-center justify-center">
                <span className="bg-[#121318] px-2 text-[11px] font-mono text-blue-300">
                  {formatDimension(baseSize.width, settings.unit)} • Furos a {wire.holeMarginMm} mm
                </span>
              </div>
              <div className="absolute top-8 bottom-8 left-0 w-6 border-r border-blue-400/70 flex items-center justify-center">
                <span className="bg-[#121318] py-1 text-[11px] font-mono text-blue-300 -rotate-90 whitespace-nowrap">
                  {formatDimension(baseSize.height, settings.unit)}
                </span>
              </div>
              <div className="absolute -bottom-7 left-1/2 -translate-x-1/2 bg-purple-950/90 border border-purple-500/50 px-3 py-0.5 rounded-full text-[11px] text-purple-200 whitespace-nowrap shadow">
                Altura em pé: <strong>{standingHeightMm} mm</strong> ({wire.baseAngleDeg}°) • Bloco: <strong>{blockThicknessMm} mm</strong>
              </div>
            </div>
          )}

          {/* Régua de 2 cliques */}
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
        </div>

        {/* Reflexo suave na mesa (modo calendário de mesa) */}
        {isDeskCalendar && wire.deskSurface === 'table' && (
          <div
            style={{ width: `${pageWidthPx + 20}px` }}
            className="h-10 mt-1 bg-gradient-to-b from-white/10 to-transparent blur-sm rounded-b-xl pointer-events-none"
          />
        )}
      </div>

      {/* Dica de gesto */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 bg-[#1c1f2b]/90 border border-slate-800 px-3 py-1 rounded-full text-[11px] text-slate-400">
        {settings.showMeasures ? (
          <>
            <Ruler className="w-3.5 h-3.5 text-blue-400" />
            <span>Clique em 2 pontos para medir em mm</span>
            {measurePoints.length > 0 && (
              <button
                onClick={() => setMeasurePoints([])}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </>
        ) : (
          <span>Arraste a folha para cima para virar • Setas ↑ ↓</span>
        )}
      </div>
    </div>
  );
};
