export type BindingMode = 'book' | 'desk-calendar' | 'top-pad' | 'side-wire';

export type WireColor = 'silver' | 'black' | 'gold' | 'blue' | 'white' | 'copper';

export type WirePitch = '3:1' | '2:1';

export interface WireOSettings {
  color: WireColor;
  pitch: WirePitch; // 3:1 (8.47mm) ou 2:1 (12.7mm)
  holeMarginMm: number; // distância do centro do furo à borda superior (ex: 6mm)
  holeDiameterMm: number; // diâmetro do furo (ex: 4mm)
  wireDiameterMm: number; // diâmetro do fio/argola (ex: 1.2mm)
  baseAngleDeg: number; // inclinação do cavalete (5° a 15°)
  perspectiveMode: 'front' | '3/4';
  showBase: boolean;
  deskSurface: 'table' | 'neutral';
}

export type AssemblyMode = 'cover-only' | 'interior-only' | 'both';

export type CoverInterpretation = 'auto' | '2-pages' | '4-pages' | 'spread-1' | 'spread-2';

export type ActiveTab = 'cover' | 'interior' | 'full';

export type PageSourceType = 'pdf' | 'image' | 'blank';

export type PageRole = 'cover-front' | 'cover-inner-front' | 'interior' | 'cover-inner-back' | 'cover-back';

export type UnitType = 'mm' | 'cm' | 'in';

export interface CropMargins {
  top: number;    // mm
  bottom: number; // mm
  left: number;   // mm
  right: number;  // mm
}

export interface PdfBoxesMm {
  mediaBox: { width: number; height: number; x: number; y: number };
  cropBox?: { width: number; height: number; x: number; y: number };
  trimBox?: { width: number; height: number; x: number; y: number };
  bleedBox?: { width: number; height: number; x: number; y: number };
}

export interface PageItem {
  id: string;
  section: 'cover' | 'interior';
  role: PageRole;
  sourceType: PageSourceType;
  /** ID do documento fonte no registro de assets */
  assetId?: string;
  /** Índice 0-based da página dentro do PDF fonte */
  sourcePageIndex?: number;
  /** Dimensões originais em mm (baseado em TrimBox > CropBox > MediaBox) */
  originalWidthMm: number;
  originalHeightMm: number;
  /** Boxes originais do PDF em mm para corte automático de sangria */
  boxesMm?: PdfBoxesMm;
  /** Rotação em graus: 0, 90, 180, 270 */
  rotation: 0 | 90 | 180 | 270;
  /** Espelhamento horizontal */
  flipX: boolean;
  /** Espelhamento vertical */
  flipY: boolean;
  /** Corte não destrutivo em mm a partir das bordas originais (antes da rotação ou após, tratado consistentemente) */
  crop: CropMargins;
  /** Cor de fundo se for página em branco */
  blankColor?: string;
  /** Nome amigável da página */
  label?: string;
}

export interface AssetRecord {
  id: string;
  name: string;
  type: 'pdf' | 'image';
  /** Dados binários armazenados em memória / IndexedDB */
  data: ArrayBuffer;
  mimeType: string;
  pageCount?: number;
}

export interface FlipbookSettings {
  bindingMode: BindingMode;
  wireO: WireOSettings;
  flipDuration: number;      // ms (ex: 600)
  flipIntensity: number;     // 0.2 a 1.0 (sombra/curvatura)
  soundEnabled: boolean;     // false por padrão
  showMeasures: boolean;     // false por padrão
  paperThicknessMm: number;  // ex: 0.10 mm por folha (90g/115g)
  paperWeightGsm: number;    // ex: 115 g/m²
  unit: UnitType;
}

export interface ExportHtmlOptions {
  title: string;
  clientLogoDataUrl?: string;
  backgroundColor: string;
  allowMeasures: boolean;
  allowDownloadPdf: boolean;
  allowPrint: boolean;
  allowShare: boolean;
  allowThumbnails: boolean;
  allowSound: boolean;
  quality: 'low' | 'medium' | 'high';
  format: 'jpeg' | 'webp';
  watermarkText?: string;
  password?: string;
  wireColor?: WireColor;
  showBase?: boolean;
  expiresAt?: number; // Timestamp em ms (expiração de 24h para links online)
}

export interface HistorySnapshot {
  coverPages: PageItem[];
  interiorPages: PageItem[];
  assemblyMode: AssemblyMode;
  coverInterpretation: CoverInterpretation;
}
