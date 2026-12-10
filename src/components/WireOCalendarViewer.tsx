import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Book, ChevronDown, ChevronUp, Eye, Rotate3d, Ruler, X } from 'lucide-react';
import { useFlipbookStore, useTabPages } from '../store/useFlipbookStore';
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
  const pages = useTabPages();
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
  const [flipAnim, setFlipAnim] = useState<{
    dir: 'next' | 'prev';
    progress: number; // 0 -> 1
    fromIdx: number;
    toIdx: number;
  } | null>(null);
  const [dragProgress, setDragProgress] = useState<number | null>(null);
  const [hoverBottom, setHoverBottom] = useState(false);
  const [hoverTilt, setHoverTilt] = useState({ x: 0, y: 0 });
  const [measurePoints, setMeasurePoints] = useState<Array<{ x: number; y: number }>>([]);

  const dragStartY = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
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
      const updates: Record<string, string> = {};
      await Promise.all(
        indices.map(async (idx) => {
          if (idx < 0 || idx >= pages.length) return;
          const page = pages[idx];
          const assetData = page.assetId ? assets[page.assetId]?.data : undefined;
          try {
            const url = await renderPageToDataUrl(page, assetData, {
              scale: 1.5,
              format: 'image/jpeg',
              quality: 0.88,
            });
            if (!cancelled && url) updates[page.id] = url;
          } catch {
            // Ignora
          }
        })
      );
      if (!cancelled && Object.keys(updates).length > 0) {
        setRenderedUrls((prev) => ({ ...prev, ...updates }));
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [pages, currentPageIndex, assets]);

  const animateFlip = useCallback(
    (dir: 'next' | 'prev', fromIdx: number, toIdx: number, startProg = 0) => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (settings.soundEnabled) playPaperFlipSound();

      const duration = Math.max(280, settings.flipDuration) * (1 - startProg);
      const startTime = performance.now();

      const tick = (now: number) => {
        const elapsed = now - startTime;
        const raw = duration > 0 ? Math.min(1, elapsed / duration) : 1;
        const eased = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
        const progress = startProg + (1 - startProg) * eased;

        setFlipAnim({ dir, progress, fromIdx, toIdx });

        if (raw < 1) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          setCurrentPageIndex(toIdx);
          setFlipAnim(null);
          setDragProgress(null);
          rafRef.current = null;
        }
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [settings.flipDuration, settings.soundEnabled, setCurrentPageIndex]
  );

  const flipNext = useCallback(() => {
    if (currentPageIndex >= pages.length - 1 || flipAnim) return;
    animateFlip('next', currentPageIndex, currentPageIndex + 1, dragProgress ?? 0);
  }, [currentPageIndex, pages.length, flipAnim, dragProgress, animateFlip]);

  const flipPrev = useCallback(() => {
    if (currentPageIndex <= 0 || flipAnim) return;
    animateFlip('prev', currentPageIndex, currentPageIndex - 1, 0);
  }, [currentPageIndex, flipAnim, animateFlip]);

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
    if ((e.target as HTMLElement).closest('button')) return;
    if (settings.showMeasures) {
      const rect = stageRef.current?.getBoundingClientRect();
      if (rect) {
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        setMeasurePoints((prev) => (prev.length >= 2 ? [{ x, y }] : [...prev, { x, y }]));
      }
      return;
    }
    if (flipAnim) return;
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
    if (dy > 6 && currentPageIndex < pages.length - 1) {
      const ratio = Math.max(0, Math.min(1, dy / (pageHeightPx * 0.78)));
      setDragProgress(ratio);
    }
  };

  const handlePointerUp = () => {
    if (dragStartY.current === null) return;
    const hadDrag = dragProgress !== null;
    dragStartY.current = null;
    if (hadDrag && dragProgress !== null) {
      if (dragProgress > 0.45) {
        animateFlip('next', currentPageIndex, currentPageIndex + 1, dragProgress);
      } else {
        setDragProgress(null);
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

  const isClosedFront = currentPageIndex === 0;
  const isClosedBack = pages.length > 1 && currentPageIndex === pages.length - 1;

  // Define qual folha fica por baixo e qual folha gira com efeito 3D de papel dobrando
  const isAnimatingNext = flipAnim?.dir === 'next' || dragProgress !== null;
  const isAnimatingPrev = flipAnim?.dir === 'prev';
  const t = flipAnim ? flipAnim.progress : dragProgress ?? 0;

  // Página visível na pilha de baixo
  const underPageIdx = isAnimatingNext
    ? Math.min(pages.length - 1, currentPageIndex + 1)
    : isAnimatingPrev
    ? currentPageIndex
    : currentPageIndex;

  // Página da folha que está dobrando/girando em torno do wire-o no topo
  const flippingFrontIdx = isAnimatingNext
    ? currentPageIndex
    : isAnimatingPrev
    ? Math.max(0, currentPageIndex - 1)
    : currentPageIndex;

  // Ângulo 0° (repouso) -> 180° (virada por cima do wire-o)
  const effectiveAngle = isAnimatingNext
    ? t * 180
    : isAnimatingPrev
    ? (1 - t) * 180
    : hoverBottom && currentPageIndex < pages.length - 1
    ? 11
    : 0;

  const bend = Math.sin(((effectiveAngle % 180) / 180) * Math.PI);
  const shadowOnUnder = Math.max(0, Math.min(0.65, (1 - effectiveAngle / 180) * settings.flipIntensity * 0.6));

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

  const renderHoles = () => (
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
  );

  const underPage = pages[underPageIdx];
  const flippingPage = pages[flippingFrontIdx];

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
          {/* Base / Cavalete Traseiro Rígido */}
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

          {/* Folha de Baixo (revelada durante a virada) */}
          {underPage && (
            <div
              style={{ width: `${pageWidthPx}px`, height: `${pageHeightPx}px` }}
              className="absolute inset-0 bg-white rounded-sm overflow-hidden shadow-md border border-slate-300/60"
            >
              {renderedUrls[underPage.id] && (
                <img
                  src={renderedUrls[underPage.id]}
                  alt={underPage.label || 'Folha seguinte'}
                  className="w-full h-full object-contain pointer-events-none"
                  draggable={false}
                />
              )}
              {(isAnimatingNext || isAnimatingPrev || hoverBottom) && (
                <div
                  style={{ opacity: shadowOnUnder }}
                  className="absolute inset-0 bg-gradient-to-b from-black/75 via-black/30 to-transparent pointer-events-none"
                />
              )}
              {renderHoles()}
            </div>
          )}

          {/* Folha Girando com Efeito de Papel Dobrando (Frente + Verso + Curvatura + Brilho) */}
          {flippingPage && (
            <div
              onClick={() => {
                if (dragProgress === null && !flipAnim && currentPageIndex < pages.length - 1) {
                  flipNext();
                }
              }}
              onMouseMove={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                const nearBottom = e.clientY - r.top > r.height * 0.65;
                setHoverBottom(nearBottom);
              }}
              onMouseLeave={() => setHoverBottom(false)}
              style={{
                width: `${pageWidthPx}px`,
                height: `${pageHeightPx}px`,
                transformOrigin: 'top center',
                transformStyle: 'preserve-3d',
                transform: `rotateX(${effectiveAngle}deg) scaleY(${1 - bend * 0.045})`,
                transition:
                  flipAnim || dragProgress !== null
                    ? 'none'
                    : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              className="absolute inset-0 z-10 cursor-pointer"
            >
              {/* Frente da folha */}
              <div
                style={{ backfaceVisibility: 'hidden' }}
                className="absolute inset-0 bg-white rounded-sm overflow-hidden shadow-xl border border-slate-200"
              >
                {renderedUrls[flippingPage.id] ? (
                  <img
                    src={renderedUrls[flippingPage.id]}
                    alt={flippingPage.label || `Folha ${flippingFrontIdx + 1}`}
                    className="w-full h-full object-contain pointer-events-none"
                    draggable={false}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs">
                    Carregando folha...
                  </div>
                )}

                {/* Brilho e sombra de dobra do papel na frente */}
                {effectiveAngle > 1 && (
                  <div
                    style={{ opacity: Math.min(0.55, bend * settings.flipIntensity * 0.65 + 0.06) }}
                    className="absolute inset-0 bg-gradient-to-t from-black/50 via-white/25 to-black/20 pointer-events-none"
                  />
                )}
                {renderHoles()}
              </div>

              {/* Verso da folha (visível ao passar de 90°) */}
              <div
                style={{
                  backfaceVisibility: 'hidden',
                  transform: 'rotateX(180deg)',
                }}
                className="absolute inset-0 bg-gradient-to-b from-slate-100 via-white to-slate-200 rounded-sm overflow-hidden shadow-xl border border-slate-300"
              >
                <div
                  style={{ opacity: Math.min(0.45, bend * 0.45) }}
                  className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/20 pointer-events-none"
                />
                {renderHoles()}
              </div>
            </div>
          )}

          {/* Espiral Wire-O no TOPO (camada frontal passando pelos furos) */}
          <div
            style={{ top: `-${Math.round(holeSizePx * 1.4)}px` }}
            className="absolute left-3 right-3 flex justify-between pointer-events-none z-20"
          >
            {Array.from({ length: ringCount }).map((_, i) => (
              <div key={i} className="flex gap-[2px]" style={{ width: `${holeSizePx}px` }}>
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

        {/* Reflexo suave na mesa */}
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
          <span>Clique ou arraste a folha para cima para virar • Setas ↑ ↓</span>
        )}
      </div>
    </div>
  );
};
