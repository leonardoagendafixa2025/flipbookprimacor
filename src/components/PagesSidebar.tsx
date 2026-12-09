import React, { useEffect, useRef, useState } from 'react';
import {
  CheckSquare,
  Copy,
  FlipHorizontal,
  FlipVertical,
  RotateCcw,
  RotateCw,
  Scissors,
  Trash2,
  GripVertical,
} from 'lucide-react';
import { useFlipbookStore, useTabPages } from '../store/useFlipbookStore';
import type { PageItem } from '../types/flipbook';
import { renderPageToDataUrl } from '../services/pdfService';
import { getEffectivePageSizeMm } from '../utils/units';

interface ThumbnailItemProps {
  page: PageItem;
  index: number;
  isSelected: boolean;
  isCurrent: boolean;
  onSelect: (e: React.MouseEvent) => void;
  onDragStart: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: () => void;
}

const ThumbnailItem: React.FC<ThumbnailItemProps> = ({
  page,
  index,
  isSelected,
  isCurrent,
  onSelect,
  onDragStart,
  onDragOver,
  onDrop,
}) => {
  const assets = useFlipbookStore((s) => s.assets);
  const [thumbUrl, setThumbUrl] = useState<string>('');
  const [isVisible, setIsVisible] = useState(index < 12);
  const elRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isVisible) return;
    const el = elRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '150px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isVisible) return;
    let cancelled = false;
    const assetData = page.assetId ? assets[page.assetId]?.data : undefined;
    renderPageToDataUrl(page, assetData, {
      scale: 0.3,
      format: 'image/jpeg',
      quality: 0.7,
    })
      .then((url) => {
        if (!cancelled && url) setThumbUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [
    isVisible,
    page,
    page.rotation,
    page.flipX,
    page.flipY,
    page.crop.top,
    page.crop.bottom,
    page.crop.left,
    page.crop.right,
    assets,
  ]);

  const size = getEffectivePageSizeMm(page);
  const isCover = page.section === 'cover';

  return (
    <div
      ref={elRef}
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onClick={onSelect}
      className={`group relative rounded-xl p-2 border transition cursor-pointer select-none ${
        isSelected
          ? 'bg-blue-500/15 border-blue-500 shadow-md shadow-blue-500/10'
          : isCurrent
          ? 'bg-[#222533] border-slate-600'
          : 'bg-[#191b24] border-slate-800/80 hover:border-slate-700'
      }`}
    >
      <div className="flex items-center justify-between mb-1.5 px-0.5">
        <div className="flex items-center gap-1.5">
          <GripVertical className="w-3.5 h-3.5 text-slate-600 group-hover:text-slate-400 cursor-grab" />
          <span
            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
              isCover ? 'bg-blue-500/20 text-blue-300' : 'bg-purple-500/20 text-purple-300'
            }`}
          >
            {index + 1}
          </span>
          <span className="text-[10px] text-slate-400 font-mono">
            {size.width}×{size.height}
          </span>
        </div>
        {(page.crop.top > 0 || page.crop.bottom > 0 || page.crop.left > 0 || page.crop.right > 0) && (
          <span title="Página cortada">
            <Scissors className="w-3 h-3 text-amber-400" />
          </span>
        )}
      </div>

      <div className="w-full aspect-[3/4] bg-[#111218] rounded-lg overflow-hidden flex items-center justify-center border border-slate-800/60">
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={`Página ${index + 1}`}
            className="max-w-full max-h-full object-contain"
            draggable={false}
          />
        ) : (
          <div className="text-[10px] text-slate-600">...</div>
        )}
      </div>
    </div>
  );
};

interface PagesSidebarProps {
  onOpenCropModal: () => void;
}

export const PagesSidebar: React.FC<PagesSidebarProps> = ({ onOpenCropModal }) => {
  const pages = useTabPages();
  const {
    selectedPageIds,
    currentPageIndex,
    selectPage,
    selectAllPages,
    setCurrentPageIndex,
    rotatePages,
    mirrorPages,
    deletePages,
    duplicatePages,
    reorderPage,
    showThumbnails,
  } = useFlipbookStore();

  const [dragIndex, setDragIndex] = useState<number | null>(null);

  if (!showThumbnails) return null;

  const targetIds = selectedPageIds.length > 0 ? selectedPageIds : pages[currentPageIndex] ? [pages[currentPageIndex].id] : [];

  const handleDelete = () => {
    if (targetIds.length === 0) return;
    if (window.confirm(`Excluir ${targetIds.length} página(s) selecionada(s)? (Você pode desfazer com Ctrl+Z)`)) {
      deletePages(targetIds);
    }
  };

  return (
    <aside className="w-64 bg-[#171821] border-r border-slate-800/90 flex flex-col shrink-0 h-full">
      {/* Header do Painel */}
      <div className="p-3 border-b border-slate-800/80 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold tracking-wider uppercase text-slate-300">PÁGINAS</span>
          <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-slate-800 text-slate-300 font-mono">
            {pages.length}
          </span>
        </div>
        <button
          onClick={selectAllPages}
          className="flex items-center gap-1 text-[11px] text-blue-400 hover:text-blue-300 cursor-pointer"
          title="Selecionar todas as páginas"
        >
          <CheckSquare className="w-3.5 h-3.5" />
          Todas
        </button>
      </div>

      {/* Barra de ações rápidas na seleção */}
      <div className="px-2.5 py-2 border-b border-slate-800/80 bg-[#14151c] flex items-center justify-between gap-1">
        <button
          onClick={() => rotatePages(targetIds, -90)}
          disabled={targetIds.length === 0}
          className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 disabled:opacity-30 cursor-pointer"
          title="Girar 90° anti-horário"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => rotatePages(targetIds, 90)}
          disabled={targetIds.length === 0}
          className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 disabled:opacity-30 cursor-pointer"
          title="Girar 90° horário"
        >
          <RotateCw className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => mirrorPages(targetIds, 'x')}
          disabled={targetIds.length === 0}
          className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 disabled:opacity-30 cursor-pointer"
          title="Espelhar horizontal"
        >
          <FlipHorizontal className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => mirrorPages(targetIds, 'y')}
          disabled={targetIds.length === 0}
          className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 disabled:opacity-30 cursor-pointer"
          title="Espelhar vertical"
        >
          <FlipVertical className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={onOpenCropModal}
          disabled={targetIds.length === 0}
          className="p-1.5 rounded-lg hover:bg-slate-800 text-amber-400 disabled:opacity-30 cursor-pointer"
          title="Cortar em mm"
        >
          <Scissors className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => duplicatePages(targetIds)}
          disabled={targetIds.length === 0}
          className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 disabled:opacity-30 cursor-pointer"
          title="Duplicar selecionadas"
        >
          <Copy className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={handleDelete}
          disabled={targetIds.length === 0}
          className="p-1.5 rounded-lg hover:bg-red-500/20 text-red-400 disabled:opacity-30 cursor-pointer"
          title="Excluir selecionadas"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Lista de Miniaturas */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
        {pages.map((page, idx) => (
          <ThumbnailItem
            key={page.id}
            page={page}
            index={idx}
            isSelected={selectedPageIds.includes(page.id)}
            isCurrent={currentPageIndex === idx}
            onSelect={(e) => {
              if (e.ctrlKey || e.metaKey) selectPage(page.id, 'toggle');
              else if (e.shiftKey) selectPage(page.id, 'range');
              else {
                selectPage(page.id, 'single');
                setCurrentPageIndex(idx);
              }
            }}
            onDragStart={() => setDragIndex(idx)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragIndex !== null && dragIndex !== idx) {
                reorderPage(dragIndex, idx);
              }
              setDragIndex(null);
            }}
          />
        ))}
      </div>
    </aside>
  );
};
