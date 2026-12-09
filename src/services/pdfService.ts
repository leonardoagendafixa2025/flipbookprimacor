import * as pdfjsLib from 'pdfjs-dist';
import type { PageItem, PdfBoxesMm } from '../types/flipbook';
import { ptToMm } from '../utils/units';

// Configura o worker do pdf.js para rodar fora da thread principal
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

const docCache = new Map<string, pdfjsLib.PDFDocumentProxy>();
const renderCache = new Map<string, string>();
const MAX_RENDER_CACHE = 180; // Limite LRU para 300+ páginas sem estourar memória

export interface LoadedPdfInfo {
  numPages: number;
  pagesMeta: Array<{
    widthMm: number;
    heightMm: number;
    boxesMm: PdfBoxesMm;
  }>;
}

function boxArrayToMm(box: number[] | undefined): { width: number; height: number; x: number; y: number } | undefined {
  if (!box || box.length < 4) return undefined;
  const [x1, y1, x2, y2] = box;
  return {
    x: ptToMm(Math.min(x1, x2)),
    y: ptToMm(Math.min(y1, y2)),
    width: ptToMm(Math.abs(x2 - x1)),
    height: ptToMm(Math.abs(y2 - y1)),
  };
}

export async function getPdfDocument(assetId: string, data: ArrayBuffer): Promise<pdfjsLib.PDFDocumentProxy> {
  const existing = docCache.get(assetId);
  if (existing) return existing;

  try {
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(data.slice(0)),
      cMapPacked: true,
    });
    const doc = await loadingTask.promise;
    docCache.set(assetId, doc);
    return doc;
  } catch (err: unknown) {
    const error = err as { name?: string; message?: string };
    if (error?.name === 'PasswordException') {
      throw new Error('PDF protegido por senha. Remova a senha antes de importar.');
    }
    throw new Error(`Não foi possível abrir o PDF: ${error?.message || 'arquivo corrompido ou inválido.'}`);
  }
}

export async function inspectPdf(assetId: string, data: ArrayBuffer): Promise<LoadedPdfInfo> {
  const doc = await getPdfDocument(assetId, data);
  const numPages = doc.numPages;
  const pagesMeta: LoadedPdfInfo['pagesMeta'] = [];

  for (let i = 1; i <= numPages; i++) {
    const page = await doc.getPage(i);
    // pdf.js expõe view (CropBox ou MediaBox) e _pageInfo se disponível, além de getViewport
    const viewport = page.getViewport({ scale: 1 });
    const rawView = page.view; // [x1, y1, x2, y2] em pt

    const mediaBox = boxArrayToMm(rawView) || {
      x: 0,
      y: 0,
      width: ptToMm(viewport.width),
      height: ptToMm(viewport.height),
    };

    const boxesMm: PdfBoxesMm = {
      mediaBox,
      cropBox: mediaBox,
    };

    pagesMeta.push({
      widthMm: mediaBox.width,
      heightMm: mediaBox.height,
      boxesMm,
    });
  }

  return { numPages, pagesMeta };
}

export function clearRenderCacheForAsset(assetId?: string) {
  if (!assetId) {
    renderCache.clear();
    return;
  }
  for (const key of renderCache.keys()) {
    if (key.startsWith(`${assetId}:`)) {
      renderCache.delete(key);
    }
  }
}

export function releasePdfDocument(assetId: string) {
  const doc = docCache.get(assetId);
  if (doc) {
    doc.cleanup();
    docCache.delete(assetId);
  }
  clearRenderCacheForAsset(assetId);
}

function setCacheWithLRU(key: string, dataUrl: string) {
  if (renderCache.has(key)) {
    renderCache.delete(key);
  } else if (renderCache.size >= MAX_RENDER_CACHE) {
    const firstKey = renderCache.keys().next().value;
    if (firstKey) renderCache.delete(firstKey);
  }
  renderCache.set(key, dataUrl);
}

export interface RenderOptions {
  scale?: number;       // 0.35 para miniatura, 1.5 para leitura, 2.2 para zoom/export
  format?: 'image/jpeg' | 'image/webp' | 'image/png';
  quality?: number;     // 0.1 a 1.0
  ignoreTransform?: boolean; // útil para preview de corte
}

export async function renderPageToDataUrl(
  page: PageItem,
  assetData: ArrayBuffer | undefined,
  options: RenderOptions = {}
): Promise<string> {
  const {
    scale = 1.2,
    format = 'image/jpeg',
    quality = 0.85,
    ignoreTransform = false,
  } = options;

  const cacheKey = `${page.id}:${scale}:${format}:${quality}:${page.rotation}:${page.flipX}:${page.flipY}:${page.crop.top}:${page.crop.bottom}:${page.crop.left}:${page.crop.right}:${ignoreTransform}`;
  const cached = renderCache.get(cacheKey);
  if (cached) return cached;

  // 1. Página em branco
  if (page.sourceType === 'blank') {
    const wMm = ignoreTransform ? page.originalWidthMm : Math.max(10, page.originalWidthMm - page.crop.left - page.crop.right);
    const hMm = ignoreTransform ? page.originalHeightMm : Math.max(10, page.originalHeightMm - page.crop.top - page.crop.bottom);
    const rot90 = !ignoreTransform && (page.rotation === 90 || page.rotation === 270);
    const pxPerMm = (72 / 25.4) * scale;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((rot90 ? hMm : wMm) * pxPerMm));
    canvas.height = Math.max(1, Math.round((rot90 ? wMm : hMm) * pxPerMm));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = page.blankColor || '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL(format, quality);
    setCacheWithLRU(cacheKey, url);
    return url;
  }

  // 2. Imagem importada (JPG/PNG)
  if (page.sourceType === 'image' && assetData) {
    const blob = new Blob([assetData]);
    const imgUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = imgUrl;
      });

      const srcCanvas = document.createElement('canvas');
      srcCanvas.width = img.naturalWidth;
      srcCanvas.height = img.naturalHeight;
      const sctx = srcCanvas.getContext('2d')!;
      sctx.drawImage(img, 0, 0);

      const outUrl = applyTransformAndCrop(srcCanvas, page, format, quality, ignoreTransform);
      setCacheWithLRU(cacheKey, outUrl);
      return outUrl;
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  }

  // 3. Página de PDF
  if (page.sourceType === 'pdf' && page.assetId && assetData && page.sourcePageIndex !== undefined) {
    const doc = await getPdfDocument(page.assetId, assetData);
    const pdfPage = await doc.getPage(page.sourcePageIndex + 1);
    const viewport = pdfPage.getViewport({ scale });

    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = Math.max(1, Math.floor(viewport.width));
    srcCanvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = srcCanvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, srcCanvas.width, srcCanvas.height);

    await pdfPage.render({
      canvasContext: ctx,
      canvas: srcCanvas,
      viewport,
    }).promise;

    const outUrl = applyTransformAndCrop(srcCanvas, page, format, quality, ignoreTransform);
    setCacheWithLRU(cacheKey, outUrl);
    return outUrl;
  }

  return '';
}

function applyTransformAndCrop(
  srcCanvas: HTMLCanvasElement,
  page: PageItem,
  format: 'image/jpeg' | 'image/webp' | 'image/png',
  quality: number,
  ignoreTransform: boolean
): string {
  if (ignoreTransform) {
    return srcCanvas.toDataURL(format, quality);
  }

  const pxPerMmX = srcCanvas.width / page.originalWidthMm;
  const pxPerMmY = srcCanvas.height / page.originalHeightMm;

  const cropLeftPx = Math.round(page.crop.left * pxPerMmX);
  const cropTopPx = Math.round(page.crop.top * pxPerMmY);
  const cropRightPx = Math.round(page.crop.right * pxPerMmX);
  const cropBottomPx = Math.round(page.crop.bottom * pxPerMmY);

  const cw = Math.max(1, srcCanvas.width - cropLeftPx - cropRightPx);
  const ch = Math.max(1, srcCanvas.height - cropTopPx - cropBottomPx);

  const rot = page.rotation;
  const isRotated90 = rot === 90 || rot === 270;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = isRotated90 ? ch : cw;
  outCanvas.height = isRotated90 ? cw : ch;

  const ctx = outCanvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);

  ctx.save();
  ctx.translate(outCanvas.width / 2, outCanvas.height / 2);
  if (rot !== 0) {
    ctx.rotate((rot * Math.PI) / 180);
  }
  ctx.scale(page.flipX ? -1 : 1, page.flipY ? -1 : 1);

  ctx.drawImage(
    srcCanvas,
    cropLeftPx,
    cropTopPx,
    cw,
    ch,
    -cw / 2,
    -ch / 2,
    cw,
    ch
  );
  ctx.restore();

  return outCanvas.toDataURL(format, quality);
}
