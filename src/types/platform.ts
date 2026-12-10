export type PlatformRole = 'admin' | 'client';

export type PlatformArea = 'studio' | 'admin' | 'client';

export type MaterialSegment = 'editorial' | 'promocional';

export type MaterialType =
  | 'Revista'
  | 'Livro'
  | 'Catálogo'
  | 'Jornal'
  | 'Apostila'
  | 'Calendário'
  | 'Folder'
  | 'Cartaz / Banner'
  | 'Embalagem / PDV'
  | 'Papelaria';

export type ProjectStatus =
  | 'briefing'
  | 'prepress'
  | 'awaiting_approval'
  | 'changes_requested'
  | 'approved_production'
  | 'printing'
  | 'finishing'
  | 'delivered';

export type ApprovalLevelStatus = 'pending' | 'approved' | 'rejected';

export interface PreflightReport {
  pageCount: number;
  widthMm: number;
  heightMm: number;
  hasMixedSizes: boolean;
  bleedWarning: boolean;
  summary: string;
  checkedAt: string;
}

export interface FileVersion {
  id: string;
  versionNumber: number; // 1, 2, 3...
  fileName: string;
  fileSizeKb: number;
  sha256Short: string;
  /** AssetId no IndexedDB/Store quando enviado localmente, ou URL pública */
  assetId?: string;
  publicUrl?: string;
  uploadedBy: string;
  uploadedAt: string;
  notes: string;
  preflight?: PreflightReport;
  approvals: {
    content: { status: ApprovalLevelStatus; by?: string; at?: string; note?: string };
    visual: { status: ApprovalLevelStatus; by?: string; at?: string; note?: string };
    production: { status: ApprovalLevelStatus; by?: string; at?: string; note?: string };
  };
}

export interface PageAnnotation {
  id: string;
  versionId: string;
  pageNumber: number; // 1-based
  xPct: number; // 0..100
  yPct: number; // 0..100
  authorName: string;
  authorRole: PlatformRole;
  comment: string;
  createdAt: string;
  status: 'open' | 'resolved';
}

export interface ProjectMessage {
  id: string;
  authorName: string;
  authorRole: PlatformRole;
  text: string;
  createdAt: string;
}

export interface ScheduleEvent {
  id: string;
  projectId: string;
  title: string;
  stage:
    | 'content_delivery'
    | 'prepress_close'
    | 'proof_review'
    | 'client_approval'
    | 'printing'
    | 'finishing'
    | 'delivery';
  date: string; // YYYY-MM-DD
  done: boolean;
}

export interface GraphicClient {
  id: string;
  name: string;
  contactName: string;
  email: string;
  segment: string;
}

export interface GraphicProject {
  id: string;
  code: string;
  title: string;
  clientId: string;
  segment: MaterialSegment;
  materialType: MaterialType;
  status: ProjectStatus;
  responsible: string;
  deadline: string; // YYYY-MM-DD
  specs: {
    formatMm: string;
    paper: string;
    finishing: string;
    quantity: number;
  };
  versions: FileVersion[];
  annotations: PageAnnotation[];
  messages: ProjectMessage[];
  createdAt: string;
}

export interface BriefingRequest {
  id: string;
  clientId: string;
  title: string;
  segment: MaterialSegment;
  materialType: MaterialType;
  quantity: number;
  desiredDeadline: string;
  notes: string;
  createdAt: string;
  status: 'new' | 'quoted' | 'converted';
}
