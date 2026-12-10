import { PDFDocument, degrees, rgb } from 'pdf-lib';
import pageFlipBrowserJs from 'page-flip/dist/js/page-flip.browser.js?raw';
import type {
  AssemblyMode,
  AssetRecord,
  CoverInterpretation,
  ExportHtmlOptions,
  FlipbookSettings,
  PageItem,
} from '../types/flipbook';
import { mmToPt, getEffectivePageSizeMm } from '../utils/units';
import { renderPageToDataUrl } from './pdfService';

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportPdfDocument(
  pages: PageItem[],
  assets: Record<string, AssetRecord>,
  filename: string
) {
  const outDoc = await PDFDocument.create();
  const loadedSrcDocs = new Map<string, PDFDocument>();

  for (const page of pages) {
    if (page.sourceType === 'blank') {
      const size = getEffectivePageSizeMm(page);
      const p = outDoc.addPage([mmToPt(size.width), mmToPt(size.height)]);
      p.drawRectangle({
        x: 0,
        y: 0,
        width: mmToPt(size.width),
        height: mmToPt(size.height),
        color: rgb(1, 1, 1),
      });
      continue;
    }

    if (page.sourceType === 'image' && page.assetId && assets[page.assetId]) {
      const asset = assets[page.assetId];
      const size = getEffectivePageSizeMm(page);
      const p = outDoc.addPage([mmToPt(size.width), mmToPt(size.height)]);
      const img =
        asset.mimeType.includes('png')
          ? await outDoc.embedPng(asset.data)
          : await outDoc.embedJpg(asset.data);
      p.drawImage(img, {
        x: 0,
        y: 0,
        width: mmToPt(size.width),
        height: mmToPt(size.height),
      });
      if (page.rotation !== 0) {
        p.setRotation(degrees(page.rotation));
      }
      continue;
    }

    if (
      page.sourceType === 'pdf' &&
      page.assetId &&
      assets[page.assetId] &&
      page.sourcePageIndex !== undefined
    ) {
      let srcDoc = loadedSrcDocs.get(page.assetId);
      if (!srcDoc) {
        srcDoc = await PDFDocument.load(assets[page.assetId].data.slice(0));
        loadedSrcDocs.set(page.assetId, srcDoc);
      }

      const [copied] = await outDoc.copyPages(srcDoc, [page.sourcePageIndex]);
      const mediaBox = copied.getMediaBox();

      // Aplica corte não-destrutivo em pontos
      const cropL = mmToPt(page.crop.left);
      const cropR = mmToPt(page.crop.right);
      const cropT = mmToPt(page.crop.top);
      const cropB = mmToPt(page.crop.bottom);

      if (cropL > 0 || cropR > 0 || cropT > 0 || cropB > 0) {
        const newX = mediaBox.x + cropL;
        const newY = mediaBox.y + cropB;
        const newW = Math.max(20, mediaBox.width - cropL - cropR);
        const newH = Math.max(20, mediaBox.height - cropT - cropB);
        copied.setCropBox(newX, newY, newW, newH);
        copied.setMediaBox(newX, newY, newW, newH);
      }

      if (page.rotation !== 0) {
        const currentRot = copied.getRotation().angle;
        copied.setRotation(degrees((currentRot + page.rotation) % 360));
      }

      outDoc.addPage(copied);
    }
  }

  const pdfBytes = await outDoc.save();
  const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
  downloadBlob(blob, filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

async function fitExportPageToMaxFrame(
  srcUrl: string,
  pageW: number,
  pageH: number,
  maxW: number,
  maxH: number,
  spineAlign: 'left' | 'right',
  bgColor: string,
  mime: 'image/jpeg' | 'image/webp',
  quality: number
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
  const baseH = 1100;
  const ch = baseH;
  const cw = Math.round(baseH * (maxW / Math.max(1, maxH)));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, cw, ch);

  const drawW = Math.round((pageW / maxW) * cw);
  const drawH = Math.round((pageH / maxH) * ch);
  const drawY = Math.round((ch - drawH) / 2);
  const drawX = spineAlign === 'left' ? 0 : cw - drawW;
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
  return canvas.toDataURL(mime, quality);
}

export async function buildStandaloneHtmlString(
  pages: PageItem[],
  assets: Record<string, AssetRecord>,
  options: ExportHtmlOptions,
  flipSettings: FlipbookSettings,
  onProgress?: (current: number, total: number) => void
): Promise<string> {
  const scaleMap = { low: 1.0, medium: 1.45, high: 2.0 };
  const qualityMap = { low: 0.65, medium: 0.82, high: 0.92 };
  const scale = scaleMap[options.quality];
  const quality = qualityMap[options.quality];
  const mime = options.format === 'webp' ? 'image/webp' : 'image/jpeg';

  const isTopWire =
    flipSettings.bindingMode === 'desk-calendar' || flipSettings.bindingMode === 'top-pad';

  const coverPagesList = pages.filter((p) => p.section === 'cover');
  const intPagesList = pages.filter((p) => p.section === 'interior');
  const firstCoverSz = coverPagesList[0] ? getEffectivePageSizeMm(coverPagesList[0]) : null;
  const firstIntSz = intPagesList[0] ? getEffectivePageSizeMm(intPagesList[0]) : null;
  const hasFullSpreadCover =
    !isTopWire &&
    coverPagesList.length > 0 &&
    coverPagesList.length <= 2 &&
    firstCoverSz !== null &&
    (firstIntSz !== null
      ? firstCoverSz.width >= firstIntSz.width * 1.65
      : coverPagesList.length === 1 && firstCoverSz.width / Math.max(1, firstCoverSz.height) >= 1.25);

  const flipTargetPages = hasFullSpreadCover && intPagesList.length > 0 ? intPagesList : pages;
  let maxW = 0;
  let maxH = 0;
  for (const p of flipTargetPages) {
    const sz = getEffectivePageSizeMm(p);
    if (sz.width > maxW) maxW = sz.width;
    if (sz.height > maxH) maxH = sz.height;
  }
  if (!maxW) maxW = 210;
  if (!maxH) maxH = 297;

  const coverOffsetCount = hasFullSpreadCover ? coverPagesList.length : 0;

  const renderedPages: Array<{ src: string; w: number; h: number; section: 'cover' | 'interior' }> = [];
  for (let i = 0; i < pages.length; i++) {
    onProgress?.(i + 1, pages.length);
    const page = pages[i];
    const assetData = page.assetId ? assets[page.assetId]?.data : undefined;
    const rawSrc = await renderPageToDataUrl(page, assetData, {
      scale,
      format: mime,
      quality,
    });
    const size = getEffectivePageSizeMm(page);
    const flipIdx = i - coverOffsetCount;
    const spineAlign: 'left' | 'right' = flipIdx <= 0 || flipIdx % 2 === 0 ? 'left' : 'right';
    const keepRaw = isTopWire || (hasFullSpreadCover && page.section === 'cover');
    const src = keepRaw
      ? rawSrc
      : await fitExportPageToMaxFrame(
          rawSrc,
          size.width,
          size.height,
          maxW,
          maxH,
          spineAlign,
          options.backgroundColor,
          mime,
          quality
        );
    renderedPages.push({ src, w: size.width, h: size.height, section: page.section });
  }

  const payloadJson = JSON.stringify({
    title: options.title,
    pages: renderedPages,
    hasFullSpreadCover,
    coverOffset: coverOffsetCount,
    bg: options.backgroundColor,
    logo: options.clientLogoDataUrl || '',
    allowMeasures: options.allowMeasures,
    allowThumbnails: options.allowThumbnails,
    allowPrint: options.allowPrint,
    allowShare: options.allowShare,
    watermark: options.watermarkText || '',
    password: options.password || '',
    flipDuration: flipSettings.flipDuration,
    flipIntensity: flipSettings.flipIntensity,
    bindingMode: flipSettings.bindingMode,
    wireColor: options.wireColor || flipSettings.wireO.color,
    showBase: options.showBase ?? flipSettings.wireO.showBase,
    holeMarginMm: flipSettings.wireO.holeMarginMm,
    expiresAt: options.expiresAt || 0,
  }).replace(/<\//g, '<\\/');

  const safePageFlipJs = pageFlipBrowserJs.replace(/<\/script>/gi, '<\\/script>');
  const expiresMeta = options.expiresAt
    ? `<meta name="primacor-expires" content="${options.expiresAt}" />`
    : '';

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
${expiresMeta}
<title>${options.title.replace(/</g, '&lt;')}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: ${options.backgroundColor};
    color: #f1f5f9;
    font-family: system-ui, -apple-system, sans-serif;
    height: 100vh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    user-select: none;
  }
  header {
    height: 54px;
    background: rgba(20, 21, 27, 0.92);
    border-bottom: 1px solid rgba(255,255,255,0.08);
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 16px;
    z-index: 20;
  }
  .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 14px; }
  .brand img { height: 28px; object-fit: contain; }
  .controls { display: flex; align-items: center; gap: 8px; }
  button {
    background: #232634;
    color: #e2e8f0;
    border: 1px solid rgba(255,255,255,0.1);
    padding: 6px 11px;
    border-radius: 8px;
    font-size: 12px;
    cursor: pointer;
    transition: background 0.15s;
  }
  button:hover { background: #313548; }
  button.active { background: #2563eb; color: #fff; border-color: #3b82f6; }
  main {
    flex: 1;
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }
  .book-stage {
    display: flex;
    align-items: center;
    justify-content: center;
    transition: transform 0.2s ease;
    position: relative;
  }
  .stf__parent {
    position: relative;
    display: block;
    box-sizing: border-box;
    transform: translateZ(0);
    touch-action: pan-y;
  }
  .stf__wrapper {
    position: relative;
    width: 100%;
    min-height: 100%;
    box-sizing: border-box;
  }
  .stf__parent canvas {
    position: absolute;
    width: 100%;
    height: 100%;
    left: 0;
    top: 0;
  }
  .cal-page {
    position: absolute;
    inset: 0;
    background: #fff;
    border-radius: 3px;
    overflow: hidden;
    box-shadow: 0 14px 30px rgba(0,0,0,0.45);
  }
  .cal-page img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
  }
  .nav-btn {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    width: 44px;
    height: 44px;
    border-radius: 50%;
    font-size: 20px;
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 15;
    background: rgba(24, 25, 34, 0.85);
  }
  .nav-prev { left: 16px; }
  .nav-next { right: 16px; }
  .measure-badge {
    position: absolute;
    top: -28px;
    left: 50%;
    transform: translateX(-50%);
    background: #1e293b;
    color: #93c5fd;
    padding: 2px 10px;
    border-radius: 999px;
    font-size: 11px;
    font-family: monospace;
    white-space: nowrap;
    display: none;
    z-index: 30;
  }
  .watermark {
    position: fixed;
    inset: 0;
    pointer-events: none;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 40px;
    font-weight: 800;
    color: rgba(150, 150, 150, 0.14);
    transform: rotate(-28deg);
    z-index: 25;
  }
  #pwd-overlay {
    position: fixed;
    inset: 0;
    background: #0f1015;
    z-index: 100;
    display: none;
    align-items: center;
    justify-content: center;
  }
  .pwd-box {
    background: #1a1c26;
    padding: 28px;
    border-radius: 16px;
    border: 1px solid #2e3244;
    text-align: center;
    width: 320px;
  }
  .pwd-box input {
    width: 100%;
    padding: 10px;
    margin: 14px 0;
    border-radius: 8px;
    border: 1px solid #334155;
    background: #0f1015;
    color: #fff;
  }
</style>
</head>
<body>
<div id="pwd-overlay">
  <div class="pwd-box">
    <h3>Acesso Protegido</h3>
    <p style="font-size:12px;color:#94a3b8;margin-top:6px;">Digite a senha para visualizar este flipbook.</p>
    <input type="password" id="pwd-input" placeholder="Senha..." />
    <button onclick="checkPwd()" style="width:100%;background:#2563eb;color:#fff;padding:10px;">Entrar</button>
    <p id="pwd-err" style="color:#f87171;font-size:12px;margin-top:8px;display:none;">Senha incorreta</p>
  </div>
</div>

<header>
  <div class="brand">
    <span id="brand-logo"></span>
    <span id="book-title"></span>
  </div>
  <div class="controls">
    <button id="btn-close-book" onclick="goToPage(0)" style="display:none;">Fechar livro</button>
    <span id="page-counter" style="font-size:12px;color:#94a3b8;font-family:monospace;padding:0 6px;">1 / 1</span>
    <button onclick="setZoom(zoom - 0.15)">-</button>
    <button onclick="setZoom(1)">100%</button>
    <button onclick="setZoom(zoom + 0.15)">+</button>
    <button id="btn-measures" onclick="toggleMeasures()" style="display:none;">Medidas</button>
    <button id="btn-print" onclick="window.print()" style="display:none;">Imprimir</button>
    <button onclick="toggleFullscreen()">Tela cheia</button>
  </div>
</header>

<main>
  <button class="nav-btn nav-prev" onclick="prev()">&#10094;</button>
  <div class="book-stage" id="stage">
    <div class="measure-badge" id="measure-badge"></div>
    <div id="book-container"></div>
  </div>
  <button class="nav-btn nav-next" onclick="next()">&#10095;</button>
  <div id="watermark-layer" class="watermark" style="display:none;"></div>
</main>

<script>${safePageFlipJs}</script>
<script>
const DATA = ${payloadJson};
if (DATA.expiresAt && Date.now() > DATA.expiresAt) {
  document.body.innerHTML = '<div style="height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;color:#f1f5f9;font-family:system-ui,sans-serif;"><h2 style="font-size:20px;margin-bottom:8px;">Link Expirado</h2><p style="font-size:13px;color:#94a3b8;">Este flipbook tinha validade de 24 horas e foi removido automaticamente.</p></div>';
  throw new Error('Link expirado');
}
let current = 0; // Sempre inicia fechado na capa
let zoom = 1;
let showMeasures = false;
let pf = null;
let isFlipping = false;
let calAnimating = false;

document.getElementById('book-title').textContent = DATA.title;
if (DATA.logo) {
  const img = document.createElement('img');
  img.src = DATA.logo;
  document.getElementById('brand-logo').appendChild(img);
}
if (DATA.allowMeasures) document.getElementById('btn-measures').style.display = 'inline-block';
if (DATA.allowPrint) document.getElementById('btn-print').style.display = 'inline-block';
if (DATA.watermark) {
  const wm = document.getElementById('watermark-layer');
  wm.textContent = DATA.watermark;
  wm.style.display = 'flex';
}
if (DATA.password) {
  document.getElementById('pwd-overlay').style.display = 'flex';
}
function checkPwd() {
  const val = document.getElementById('pwd-input').value;
  if (val === DATA.password) {
    document.getElementById('pwd-overlay').style.display = 'none';
  } else {
    document.getElementById('pwd-err').style.display = 'block';
  }
}

function isMobile() { return window.innerWidth < 768; }
const isTopWire = DATA.bindingMode === 'desk-calendar' || DATA.bindingMode === 'top-pad';

function updateStatus() {
  const total = DATA.pages.length;
  const curPage = DATA.pages[current] || DATA.pages[0];
  const isFullCoverNow = DATA.hasFullSpreadCover && current < DATA.coverOffset;
  const flipCur = Math.max(0, current - (DATA.coverOffset || 0));
  const flipTotal = Math.max(1, total - (DATA.coverOffset || 0));
  const isClosedFront = flipCur === 0;
  const isClosedBack = flipTotal > 1 && flipCur >= flipTotal - 1;
  document.getElementById('btn-close-book').style.display = current === 0 ? 'none' : 'inline-block';
  document.getElementById('page-counter').textContent = (current + 1) + ' / ' + total;
  const badge = document.getElementById('measure-badge');
  badge.style.display = showMeasures ? 'block' : 'none';
  const labelPrefix = curPage.section === 'cover' ? (isFullCoverNow ? 'CAPA ABERTA: ' : 'CAPA: ') : 'MIOLO: ';
  badge.textContent = labelPrefix + curPage.w + ' × ' + curPage.h + ' mm' + (!isTopWire && !isFullCoverNow && !isClosedFront && !isClosedBack && !isMobile() ? ' (aberto: ' + (curPage.w * 2) + ' × ' + curPage.h + ' mm)' : '');

  if (!isTopWire && !isMobile() && !isFullCoverNow) {
    const flipPages = DATA.pages.slice(DATA.coverOffset || 0);
    let maxW = 0, maxH = 0;
    for (const pg of flipPages) {
      if (pg.w > maxW) maxW = pg.w;
      if (pg.h > maxH) maxH = pg.h;
    }
    const container = document.getElementById('book-container');
    const baseH = Math.min(window.innerHeight - 130, 560);
    const baseW = Math.round(baseH * ((maxW || 210) / (maxH || 297)));
    container.style.transform = isClosedFront ? 'translateX(-' + (baseW / 2) + 'px)' : isClosedBack ? 'translateX(' + (baseW / 2) + 'px)' : 'translateX(0px)';
    container.style.clipPath = !isFlipping && isClosedFront ? 'inset(0 0 0 50%)' : !isFlipping && isClosedBack ? 'inset(0 50% 0 0)' : 'none';
  }
}

function initBook() {
  const container = document.getElementById('book-container');
  container.innerHTML = '';
  container.style.transform = 'none';
  container.style.clipPath = 'none';
  if (pf) { try { pf.destroy(); } catch {} pf = null; }
  const total = DATA.pages.length;
  if (total === 0) return;

  if (!isTopWire && DATA.hasFullSpreadCover && current < DATA.coverOffset) {
    const pg = DATA.pages[current];
    const baseH = Math.min(window.innerHeight - 130, 430);
    const baseW = Math.min(window.innerWidth - 120, Math.round(baseH * (pg.w / pg.h)));
    container.style.width = baseW + 'px';
    container.style.height = baseH + 'px';
    const box = document.createElement('div');
    box.style.cssText = 'width:100%;height:100%;background:#fff;box-shadow:0 24px 50px rgba(0,0,0,0.8);cursor:pointer;overflow:hidden;';
    box.onclick = () => next();
    const img = document.createElement('img');
    img.src = pg.src;
    img.style.cssText = 'width:100%;height:100%;object-fit:contain;display:block;';
    box.appendChild(img);
    container.appendChild(box);
    updateStatus();
    return;
  }

  const flipPages = DATA.hasFullSpreadCover ? DATA.pages.slice(DATA.coverOffset || 0) : DATA.pages;
  let maxW = 0, maxH = 0;
  for (const pg of flipPages) {
    if (pg.w > maxW) maxW = pg.w;
    if (pg.h > maxH) maxH = pg.h;
  }
  const p0 = { w: maxW || flipPages[0].w, h: maxH || flipPages[0].h };
  const baseH = Math.min(window.innerHeight - 130, isTopWire ? 430 : 560);
  const baseW = Math.round(baseH * (p0.w / p0.h));

  if (isTopWire) {
    container.style.perspective = '1500px';
    container.style.width = baseW + 'px';
    container.style.height = baseH + 'px';
    container.style.position = 'relative';
    renderCalendar(0);
    return;
  }

  const mobile = isMobile();
  container.style.width = (mobile ? baseW : baseW * 2) + 'px';
  container.style.height = baseH + 'px';
  container.style.transition = 'transform 0.35s ease';
  const host = document.createElement('div');
  host.style.width = '100%';
  host.style.height = '100%';
  container.appendChild(host);

  pf = new window.St.PageFlip(host, {
    width: baseW,
    height: baseH,
    size: 'fixed',
    minWidth: 220,
    maxWidth: 1000,
    minHeight: 300,
    maxHeight: 1200,
    maxShadowOpacity: DATA.flipIntensity || 0.75,
    showCover: true,
    mobileScrollSupport: false,
    flippingTime: DATA.flipDuration || 650,
    usePortrait: mobile,
    startPage: Math.max(0, current - (DATA.coverOffset || 0)),
    drawShadow: true,
    autoSize: true,
    showPageCorners: true,
  });

  pf.loadFromImages(flipPages.map(p => p.src));
  pf.on('flip', (e) => {
    current = e.data + (DATA.coverOffset || 0);
    isFlipping = false;
    updateStatus();
  });
  pf.on('changeState', (e) => {
    isFlipping = (e.data === 'flipping' || e.data === 'user_fold' || e.data === 'fold_corner');
    updateStatus();
  });
  updateStatus();
}

function renderCalendar(flipDir) {
  const container = document.getElementById('book-container');
  container.innerHTML = '';
  const total = DATA.pages.length;
  const p0 = DATA.pages[0];
  const baseH = Math.min(window.innerHeight - 130, 430);
  const baseW = Math.round(baseH * (p0.w / p0.h));

  if (DATA.bindingMode === 'desk-calendar' && DATA.showBase) {
    const baseEl = document.createElement('div');
    baseEl.style.cssText = 'position:absolute;inset:-4px -7px -8px -7px;background:linear-gradient(#e2e8f0,#cbd5e1);border-radius:6px;box-shadow:0 24px 48px rgba(0,0,0,0.7);';
    container.appendChild(baseEl);
  }

  const underIdx = flipDir === 1 ? Math.min(total - 1, current + 1) : current;
  const flipIdx = flipDir === -1 ? Math.max(0, current - 1) : current;

  // Folha de baixo
  const underSlot = document.createElement('div');
  underSlot.className = 'cal-page';
  const underImg = document.createElement('img');
  underImg.src = DATA.pages[underIdx].src;
  underSlot.appendChild(underImg);
  const underShadow = document.createElement('div');
  underShadow.style.cssText = 'position:absolute;inset:0;background:linear-gradient(to bottom,rgba(0,0,0,0.55),transparent);opacity:0;pointer-events:none;transition:opacity ' + (DATA.flipDuration || 600) + 'ms ease;';
  underSlot.appendChild(underShadow);
  container.appendChild(underSlot);

  // Folha girando 3D (frente + verso)
  const flipper = document.createElement('div');
  flipper.style.cssText = 'position:absolute;inset:0;transform-origin:top center;transform-style:preserve-3d;z-index:5;cursor:pointer;';
  flipper.onclick = () => next();

  const frontFace = document.createElement('div');
  frontFace.className = 'cal-page';
  frontFace.style.backfaceVisibility = 'hidden';
  const img = document.createElement('img');
  img.src = DATA.pages[flipIdx].src;
  frontFace.appendChild(img);

  const backFace = document.createElement('div');
  backFace.className = 'cal-page';
  backFace.style.backfaceVisibility = 'hidden';
  backFace.style.transform = 'rotateX(180deg)';
  backFace.style.background = 'linear-gradient(to bottom,#f1f5f9,#ffffff,#e2e8f0)';

  flipper.appendChild(frontFace);
  flipper.appendChild(backFace);
  container.appendChild(flipper);

  const rings = document.createElement('div');
  rings.style.cssText = 'position:absolute;top:-10px;left:14px;right:14px;display:flex;justify-content:space-between;pointer-events:none;z-index:15;';
  const count = Math.max(6, Math.floor(p0.w / 10));
  for (let i = 0; i < count; i++) {
    const r = document.createElement('div');
    r.style.cssText = 'width:5px;height:22px;border-radius:99px;background:linear-gradient(90deg,#475569,#f8fafc,#94a3b8);box-shadow:0 2px 4px rgba(0,0,0,0.5);';
    rings.appendChild(r);
  }
  container.appendChild(rings);

  const dur = Math.max(300, DATA.flipDuration || 600);
  if (flipDir === 1) {
    calAnimating = true;
    underShadow.style.opacity = '0.6';
    flipper.style.transition = 'transform ' + dur + 'ms cubic-bezier(0.22,1,0.36,1)';
    requestAnimationFrame(() => {
      flipper.style.transform = 'rotateX(180deg) scaleY(0.96)';
      underShadow.style.opacity = '0';
    });
    setTimeout(() => {
      current = Math.min(current + 1, total - 1);
      calAnimating = false;
      renderCalendar(0);
    }, dur);
  } else if (flipDir === -1) {
    calAnimating = true;
    flipper.style.transform = 'rotateX(180deg) scaleY(0.96)';
    flipper.style.transition = 'transform ' + dur + 'ms cubic-bezier(0.22,1,0.36,1)';
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        flipper.style.transform = 'rotateX(0deg) scaleY(1)';
        underShadow.style.opacity = '0.5';
      });
    });
    setTimeout(() => {
      current = Math.max(0, current - 1);
      calAnimating = false;
      renderCalendar(0);
    }, dur);
  }
  updateStatus();
}

function next() {
  if (isTopWire) {
    if (!calAnimating && current < DATA.pages.length - 1) renderCalendar(1);
    return;
  }
  if (DATA.hasFullSpreadCover && current < DATA.coverOffset) {
    current = Math.min(DATA.pages.length - 1, current + 1);
    initBook();
    return;
  }
  if (pf) {
    pf.flipNext('top');
  }
}
function prev() {
  if (isTopWire) {
    if (!calAnimating && current > 0) renderCalendar(-1);
    return;
  }
  if (DATA.hasFullSpreadCover && current <= DATA.coverOffset) {
    if (current > 0) {
      current = current - 1;
      initBook();
    }
    return;
  }
  if (pf) {
    pf.flipPrev('top');
  }
}
function goToPage(i) {
  const wasFullCover = DATA.hasFullSpreadCover && current < DATA.coverOffset;
  current = i;
  const willBeFullCover = DATA.hasFullSpreadCover && current < DATA.coverOffset;
  if (isTopWire) {
    renderCalendar(0);
  } else if (wasFullCover !== willBeFullCover || willBeFullCover) {
    initBook();
  } else if (pf) {
    pf.turnToPage(Math.max(0, i - (DATA.coverOffset || 0)));
    updateStatus();
  }
}
function setZoom(z) {
  zoom = Math.min(2.5, Math.max(0.5, z));
  document.getElementById('stage').style.transform = 'scale(' + zoom + ')';
}
function toggleMeasures() {
  showMeasures = !showMeasures;
  document.getElementById('btn-measures').classList.toggle('active', showMeasures);
  updateStatus();
}
function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen();
  else document.exitFullscreen();
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next();
  if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') prev();
});
initBook();
</script>
</body>
</html>`;

  return html;
}

export async function exportStandaloneHtml(
  pages: PageItem[],
  assets: Record<string, AssetRecord>,
  options: ExportHtmlOptions,
  flipSettings: FlipbookSettings,
  onProgress?: (current: number, total: number) => void
) {
  const html = await buildStandaloneHtmlString(pages, assets, options, flipSettings, onProgress);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const safeName = options.title.replace(/[^a-z0-9-_]/gi, '_').toLowerCase() || 'flipbook';
  downloadBlob(blob, `${safeName}.html`);
}

export async function cleanupExpiredSupabaseFiles(
  supabaseUrl: string,
  supabaseAnonKey: string,
  bucket = 'flipbooks',
  maxAgeMs = 24 * 60 * 60 * 1000
): Promise<number> {
  try {
    const cleanUrl = supabaseUrl.trim().replace(/\/$/, '');
    const cleanKey = supabaseAnonKey.trim();
    const listRes = await fetch(`${cleanUrl}/storage/v1/object/list/${bucket}`, {
      method: 'POST',
      headers: {
        apikey: cleanKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prefix: '', limit: 500 }),
    });
    if (!listRes.ok) return 0;
    const files = (await listRes.json()) as Array<{ name: string; updated_at?: string; created_at?: string }>;
    const cutoff = Date.now() - maxAgeMs;
    const expiredNames = files
      .filter((f) => {
        const ts = Date.parse(f.updated_at || f.created_at || '');
        return !isNaN(ts) && ts < cutoff;
      })
      .map((f) => f.name);

    if (expiredNames.length === 0) return 0;

    const delRes = await fetch(`${cleanUrl}/storage/v1/object/${bucket}`, {
      method: 'DELETE',
      headers: {
        apikey: cleanKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prefixes: expiredNames }),
    });
    return delRes.ok ? expiredNames.length : 0;
  } catch {
    return 0;
  }
}

export async function publishToSupabaseStorage(params: {
  html: string;
  slug: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  bucket?: string;
}): Promise<{ publicUrl: string; slug: string; cleanedCount: number }> {
  const cleanUrl = params.supabaseUrl.trim().replace(/\/$/, '');
  const cleanKey = params.supabaseAnonKey.trim();
  const bucket = (params.bucket || 'flipbooks').trim();
  const cleanSlug =
    params.slug
      .trim()
      .toLowerCase()
      .replace(/\.html$/i, '')
      .replace(/[^a-z0-9-_]/g, '-')
      .replace(/-+/g, '-') || `flipbook-${Date.now()}`;

  // Faxina automática de arquivos com mais de 24 horas antes de publicar o novo
  const cleanedCount = await cleanupExpiredSupabaseFiles(cleanUrl, cleanKey, bucket);

  const objectName = `${cleanSlug}.html`;
  const origin = window.location.origin;

  // Upload direto para o Supabase Storage (suporta arquivos grandes > 4.5 MB sem limite de Serverless Function)
  const endpoint = `${cleanUrl}/storage/v1/object/${bucket}/${objectName}`;

  const headers: Record<string, string> = {
    apikey: cleanKey,
    'Content-Type': 'text/html; charset=utf-8',
    'x-upsert': 'true',
  };
  if (cleanKey.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${cleanKey}`;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: new Blob([params.html], { type: 'text/html;charset=utf-8' }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Falha ao publicar no Supabase (${res.status}): ${errText}`);
  }

  const publicUrl = `${origin}/v/${objectName}`;
  return { publicUrl, slug: objectName, cleanedCount };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function exportProjectJson(payload: {
  projectName: string;
  assemblyMode: AssemblyMode;
  coverInterpretation: CoverInterpretation;
  coverPages: PageItem[];
  interiorPages: PageItem[];
  settings: FlipbookSettings;
  assets: Record<string, AssetRecord>;
}) {
  const serializedAssets: Record<string, Omit<AssetRecord, 'data'> & { dataBase64: string }> = {};
  for (const [id, asset] of Object.entries(payload.assets)) {
    serializedAssets[id] = {
      id: asset.id,
      name: asset.name,
      type: asset.type,
      mimeType: asset.mimeType,
      pageCount: asset.pageCount,
      dataBase64: arrayBufferToBase64(asset.data),
    };
  }

  const json = JSON.stringify({
    version: 1,
    projectName: payload.projectName,
    assemblyMode: payload.assemblyMode,
    coverInterpretation: payload.coverInterpretation,
    coverPages: payload.coverPages,
    interiorPages: payload.interiorPages,
    settings: payload.settings,
    assets: serializedAssets,
  });

  const blob = new Blob([json], { type: 'application/json' });
  downloadBlob(blob, `${payload.projectName.replace(/[^a-z0-9-_]/gi, '_')}.primacor.json`);
}

export async function importProjectJson(file: File) {
  const text = await file.text();
  const parsed = JSON.parse(text);
  const assets: Record<string, AssetRecord> = {};
  for (const [id, a] of Object.entries(parsed.assets || {})) {
    const item = a as Omit<AssetRecord, 'data'> & { dataBase64: string };
    assets[id] = {
      id: item.id,
      name: item.name,
      type: item.type,
      mimeType: item.mimeType,
      pageCount: item.pageCount,
      data: base64ToArrayBuffer(item.dataBase64),
    };
  }
  return {
    projectName: parsed.projectName || 'Projeto Restaurado',
    assemblyMode: parsed.assemblyMode || 'both',
    coverInterpretation: parsed.coverInterpretation || 'auto',
    coverPages: parsed.coverPages || [],
    interiorPages: parsed.interiorPages || [],
    settings: parsed.settings,
    assets,
  };
}
