import type { PageItem, UnitType } from '../types/flipbook';

const PT_TO_MM = 25.4 / 72;
const MM_TO_PT = 72 / 25.4;

export function ptToMm(pt: number): number {
  return Math.round(pt * PT_TO_MM * 10) / 10;
}

export function mmToPt(mm: number): number {
  return mm * MM_TO_PT;
}

export function mmToUnit(mm: number, unit: UnitType): number {
  if (unit === 'cm') return Math.round((mm / 10) * 100) / 100;
  if (unit === 'in') return Math.round((mm / 25.4) * 1000) / 1000;
  return Math.round(mm * 10) / 10;
}

export function unitToMm(val: number, unit: UnitType): number {
  if (unit === 'cm') return Math.round(val * 10 * 10) / 10;
  if (unit === 'in') return Math.round(val * 25.4 * 10) / 10;
  return Math.round(val * 10) / 10;
}

export function formatDimension(mm: number, unit: UnitType = 'mm'): string {
  const val = mmToUnit(mm, unit);
  if (unit === 'mm') return `${val.toFixed(1).replace(/\.0$/, '')} mm`;
  if (unit === 'cm') return `${val.toFixed(2).replace(/\.00$/, '')} cm`;
  return `${val.toFixed(2)} pol`;
}

export function getEffectivePageSizeMm(page: PageItem): { width: number; height: number } {
  const croppedW = Math.max(10, page.originalWidthMm - page.crop.left - page.crop.right);
  const croppedH = Math.max(10, page.originalHeightMm - page.crop.top - page.crop.bottom);

  if (page.rotation === 90 || page.rotation === 270) {
    return {
      width: Math.round(croppedH * 10) / 10,
      height: Math.round(croppedW * 10) / 10,
    };
  }
  return {
    width: Math.round(croppedW * 10) / 10,
    height: Math.round(croppedH * 10) / 10,
  };
}

export const PAPER_PRESETS = [
  { name: 'A4 (210 × 297 mm)', width: 210, height: 297 },
  { name: 'A5 (148 × 210 mm)', width: 148, height: 210 },
  { name: 'Revista 21 × 28 cm', width: 210, height: 280 },
  { name: 'Livro 15 × 21 cm', width: 150, height: 210 },
  { name: 'Livro 14 × 21 cm', width: 140, height: 210 },
  { name: 'Livro 16 × 23 cm', width: 160, height: 230 },
  { name: 'Carta (215,9 × 279,4 mm)', width: 215.9, height: 279.4 },
  { name: 'Quadrado 20 × 20 cm', width: 200, height: 200 },
];
