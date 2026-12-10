import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  fetchPlatformFromSupabase,
  sbUpdate,
  sbUpsert,
} from '../services/supabasePlatformService';
import type {
  ApprovalLevelStatus,
  BriefingRequest,
  FileVersion,
  GraphicClient,
  GraphicProject,
  PageAnnotation,
  PlatformArea,
  PlatformRole,
  PreflightReport,
  ProjectStatus,
  ScheduleEvent,
} from '../types/platform';

function uid(prefix = 'id'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}-${Date.now().toString(36)}`;
}

const INITIAL_CLIENTS: GraphicClient[] = [
  {
    id: 'cli-1',
    name: 'IMA EPIs Brasil',
    contactName: 'Ricardo Almeida',
    email: 'ricardo@imaepi.com.br',
    segment: 'Industrial / Segurança',
  },
  {
    id: 'cli-2',
    name: 'Editora Horizonte',
    contactName: 'Mariana Costa',
    email: 'mariana@editorahorizonte.com.br',
    segment: 'Editorial / Revistas',
  },
];

const INITIAL_PROJECTS: GraphicProject[] = [
  {
    id: 'proj-1',
    code: 'OS-73864',
    title: 'Calendário de Mesa 2027 — IMA EPIs',
    clientId: 'cli-1',
    segment: 'editorial',
    materialType: 'Calendário',
    status: 'awaiting_approval',
    responsible: 'Carlos (Pré-impressão)',
    deadline: '2026-12-18',
    specs: {
      formatMm: '210 × 148 mm',
      paper: 'Couchê Fosco 170g + Base Triplex 350g',
      finishing: 'Wire-o Prata 3:1 no topo + Cavalete',
      quantity: 2500,
    },
    versions: [
      {
        id: 'ver-1',
        versionNumber: 1,
        fileName: '73864_IMA_EPI_CALENDARIO_v1.pdf',
        fileSizeKb: 3420,
        sha256Short: 'a94f81c2',
        publicUrl: 'https://flipbookprimacor.vercel.app/v/73864.html',
        uploadedBy: 'Carlos (Pré-impressão)',
        uploadedAt: '2026-12-09 14:20',
        notes: 'Prova digital inicial com marcação de furos wire-o.',
        preflight: {
          pageCount: 28,
          widthMm: 210,
          heightMm: 148,
          hasMixedSizes: false,
          bleedWarning: false,
          summary: '28 páginas uniformes (210 × 148 mm). Apto para prova.',
          checkedAt: '2026-12-09 14:20',
        },
        approvals: {
          content: { status: 'approved', by: 'Ricardo Almeida', at: '2026-12-09 16:05' },
          visual: { status: 'pending' },
          production: { status: 'pending' },
        },
      },
    ],
    annotations: [
      {
        id: 'ann-1',
        versionId: 'ver-1',
        pageNumber: 1,
        xPct: 52,
        yPct: 18,
        authorName: 'Ricardo Almeida',
        authorRole: 'client',
        comment: 'Conferir se o logo não fica muito próximo dos furos do wire-o.',
        createdAt: '2026-12-09 16:10',
        status: 'open',
      },
    ],
    messages: [
      {
        id: 'msg-1',
        authorName: 'Carlos (Pré-impressão)',
        authorRole: 'admin',
        text: 'Prova v1 enviada! Já deixamos 6,5 mm de margem superior para o wire-o.',
        createdAt: '2026-12-09 14:22',
      },
    ],
    createdAt: '2026-12-08',
  },
  {
    id: 'proj-2',
    code: 'OS-74102',
    title: 'Revista Arquitetura & Forma — Ed. 42',
    clientId: 'cli-2',
    segment: 'editorial',
    materialType: 'Revista',
    status: 'changes_requested',
    responsible: 'Fernanda (Arte-final)',
    deadline: '2026-12-15',
    specs: {
      formatMm: '210 × 280 mm',
      paper: 'Capa Couchê 250g / Miolo Couchê 115g',
      finishing: 'Lombada Quadrada PUR + Laminação Fosca',
      quantity: 5000,
    },
    versions: [
      {
        id: 'ver-2',
        versionNumber: 1,
        fileName: 'Revista_Arq_Ed42_v1.pdf',
        fileSizeKb: 8900,
        sha256Short: '7b3e19d0',
        uploadedBy: 'Fernanda (Arte-final)',
        uploadedAt: '2026-12-08 10:00',
        notes: 'Primeira prova completa (capa com orelha + miolo).',
        approvals: {
          content: { status: 'rejected', by: 'Mariana Costa', at: '2026-12-09 11:30', note: 'Corrigir crédito do fotógrafo na pág. 4.' },
          visual: { status: 'approved', by: 'Mariana Costa', at: '2026-12-09 11:30' },
          production: { status: 'pending' },
        },
      },
    ],
    annotations: [],
    messages: [
      {
        id: 'msg-2',
        authorName: 'Mariana Costa',
        authorRole: 'client',
        text: 'Solicitamos ajuste de texto na página 4 antes de liberar para impressão.',
        createdAt: '2026-12-09 11:32',
      },
    ],
    createdAt: '2026-12-07',
  },
  {
    id: 'proj-3',
    code: 'OS-74210',
    title: 'Folder Promocional Linha Industrial',
    clientId: 'cli-1',
    segment: 'promocional',
    materialType: 'Folder',
    status: 'approved_production',
    responsible: 'Carlos (Pré-impressão)',
    deadline: '2026-12-12',
    specs: {
      formatMm: '297 × 210 mm (3 dobras)',
      paper: 'Couchê Brilho 150g',
      finishing: '2 vincos + dobra sanfona',
      quantity: 10000,
    },
    versions: [
      {
        id: 'ver-3',
        versionNumber: 1,
        fileName: 'Folder_Industrial_v1.pdf',
        fileSizeKb: 2150,
        sha256Short: 'c41d08e5',
        uploadedBy: 'Carlos (Pré-impressão)',
        uploadedAt: '2026-12-06 09:15',
        notes: 'Arquivo fechado com 3mm de sangria.',
        approvals: {
          content: { status: 'approved', by: 'Ricardo Almeida', at: '2026-12-07 15:00' },
          visual: { status: 'approved', by: 'Ricardo Almeida', at: '2026-12-07 15:00' },
          production: { status: 'approved', by: 'Ricardo Almeida', at: '2026-12-07 15:01' },
        },
      },
    ],
    annotations: [],
    messages: [],
    createdAt: '2026-12-05',
  },
];

const INITIAL_SCHEDULE: ScheduleEvent[] = [
  { id: 'sch-1', projectId: 'proj-1', title: 'Aprovação do Cliente — Calendário IMA', stage: 'client_approval', date: '2026-12-11', done: false },
  { id: 'sch-2', projectId: 'proj-1', title: 'Impressão Offset + Wire-o', stage: 'printing', date: '2026-12-14', done: false },
  { id: 'sch-3', projectId: 'proj-2', title: 'Fechamento de Arquivo — Revista Ed. 42', stage: 'prepress_close', date: '2026-12-12', done: false },
  { id: 'sch-4', projectId: 'proj-3', title: 'Entrega Final — Folder Industrial', stage: 'delivery', date: '2026-12-12', done: false },
];

interface PlatformState {
  activeArea: PlatformArea;
  currentRole: PlatformRole;
  activeClientId: string;
  selectedProjectId: string | null;

  clients: GraphicClient[];
  projects: GraphicProject[];
  schedule: ScheduleEvent[];
  briefings: BriefingRequest[];

  setActiveArea: (area: PlatformArea) => void;
  setActiveClientId: (clientId: string) => void;
  setSelectedProjectId: (projectId: string | null) => void;

  addClient: (client: Omit<GraphicClient, 'id'>) => void;
  addProject: (project: Omit<GraphicProject, 'id' | 'versions' | 'annotations' | 'messages' | 'createdAt'>) => string;
  updateProjectStatus: (projectId: string, status: ProjectStatus) => void;

  addVersionToProject: (
    projectId: string,
    payload: {
      fileName: string;
      fileSizeKb: number;
      assetId?: string;
      publicUrl?: string;
      uploadedBy: string;
      notes: string;
      preflight?: PreflightReport;
    }
  ) => void;

  setApprovalLevel: (
    projectId: string,
    versionId: string,
    level: 'content' | 'visual' | 'production',
    status: ApprovalLevelStatus,
    by: string,
    note?: string
  ) => void;

  addAnnotation: (
    projectId: string,
    ann: Omit<PageAnnotation, 'id' | 'createdAt' | 'status'>
  ) => void;
  toggleAnnotationStatus: (projectId: string, annId: string) => void;

  addProjectMessage: (
    projectId: string,
    authorName: string,
    authorRole: PlatformRole,
    text: string
  ) => void;

  addScheduleEvent: (ev: Omit<ScheduleEvent, 'id'>) => void;
  toggleScheduleEvent: (id: string) => void;

  addBriefingRequest: (req: Omit<BriefingRequest, 'id' | 'createdAt' | 'status'>) => void;
  syncFromSupabase: () => Promise<void>;
}

export const usePlatformStore = create<PlatformState>()(
  persist(
    (set) => ({
      activeArea: 'studio',
      currentRole: 'admin',
      activeClientId: 'cli-1',
      selectedProjectId: 'proj-1',

      clients: INITIAL_CLIENTS,
      projects: INITIAL_PROJECTS,
      schedule: INITIAL_SCHEDULE,
      briefings: [],

      setActiveArea: (activeArea) =>
        set({
          activeArea,
          currentRole: activeArea === 'client' ? 'client' : 'admin',
        }),
      setActiveClientId: (activeClientId) => set({ activeClientId }),
      setSelectedProjectId: (selectedProjectId) => set({ selectedProjectId }),

      addClient: (client) => {
        const id = uid('cli');
        set((s) => ({
          clients: [...s.clients, { ...client, id }],
        }));
        sbUpsert('clients', {
          id,
          name: client.name,
          contact_name: client.contactName,
          email: client.email,
          segment: client.segment,
        });
      },

      addProject: (project) => {
        const id = uid('proj');
        set((s) => ({
          projects: [
            {
              ...project,
              id,
              versions: [],
              annotations: [],
              messages: [],
              createdAt: new Date().toISOString().slice(0, 10),
            },
            ...s.projects,
          ],
          selectedProjectId: id,
        }));
        sbUpsert('projects', {
          id,
          code: project.code,
          title: project.title,
          client_id: project.clientId,
          segment: project.segment,
          material_type: project.materialType,
          status: project.status,
          responsible: project.responsible,
          deadline: project.deadline,
          specs: project.specs,
        });
        return id;
      },

      updateProjectStatus: (projectId, status) => {
        set((s) => ({
          projects: s.projects.map((p) => (p.id === projectId ? { ...p, status } : p)),
        }));
        sbUpdate('projects', projectId, { status });
      },

      addVersionToProject: (projectId, payload) =>
        set((s) => ({
          projects: s.projects.map((p) => {
            if (p.id !== projectId) return p;
            const nextNum = p.versions.length + 1;
            const newVersion: FileVersion = {
              id: uid('ver'),
              versionNumber: nextNum,
              fileName: payload.fileName,
              fileSizeKb: payload.fileSizeKb,
              sha256Short: Math.random().toString(16).slice(2, 10),
              assetId: payload.assetId,
              publicUrl: payload.publicUrl,
              uploadedBy: payload.uploadedBy,
              uploadedAt: new Date().toLocaleString('pt-BR'),
              notes: payload.notes,
              preflight: payload.preflight,
              // REGRA CRÍTICA: nova versão invalida aprovações anteriores e nasce pendente
              approvals: {
                content: { status: 'pending' },
                visual: { status: 'pending' },
                production: { status: 'pending' },
              },
            };
            return {
              ...p,
              status: 'awaiting_approval',
              versions: [...p.versions, newVersion],
            };
          }),
        })),

      setApprovalLevel: (projectId, versionId, level, status, by, note) =>
        set((s) => ({
          projects: s.projects.map((p) => {
            if (p.id !== projectId) return p;
            const now = new Date().toLocaleString('pt-BR');
            const updatedVersions = p.versions.map((v) => {
              if (v.id !== versionId) return v;
              return {
                ...v,
                approvals: {
                  ...v.approvals,
                  [level]: { status, by, at: now, note },
                },
              };
            });

            // Atualiza status geral do projeto com base na última versão
            const latest = updatedVersions[updatedVersions.length - 1];
            let nextStatus: ProjectStatus = p.status;
            if (latest) {
              const { content, visual, production } = latest.approvals;
              if (
                content.status === 'rejected' ||
                visual.status === 'rejected' ||
                production.status === 'rejected'
              ) {
                nextStatus = 'changes_requested';
              } else if (
                content.status === 'approved' &&
                visual.status === 'approved' &&
                production.status === 'approved'
              ) {
                nextStatus = 'approved_production';
              } else {
                nextStatus = 'awaiting_approval';
              }
            }

            return { ...p, status: nextStatus, versions: updatedVersions };
          }),
        })),

      addAnnotation: (projectId, ann) =>
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  annotations: [
                    ...p.annotations,
                    {
                      ...ann,
                      id: uid('ann'),
                      createdAt: new Date().toLocaleString('pt-BR'),
                      status: 'open',
                    },
                  ],
                }
              : p
          ),
        })),

      toggleAnnotationStatus: (projectId, annId) =>
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  annotations: p.annotations.map((a) =>
                    a.id === annId
                      ? { ...a, status: a.status === 'open' ? 'resolved' : 'open' }
                      : a
                  ),
                }
              : p
          ),
        })),

      addProjectMessage: (projectId, authorName, authorRole, text) =>
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  messages: [
                    ...p.messages,
                    {
                      id: uid('msg'),
                      authorName,
                      authorRole,
                      text,
                      createdAt: new Date().toLocaleString('pt-BR'),
                    },
                  ],
                }
              : p
          ),
        })),

      addScheduleEvent: (ev) =>
        set((s) => ({
          schedule: [...s.schedule, { ...ev, id: uid('sch') }],
        })),

      toggleScheduleEvent: (id) =>
        set((s) => ({
          schedule: s.schedule.map((ev) => (ev.id === id ? { ...ev, done: !ev.done } : ev)),
        })),

      addBriefingRequest: (req) =>
        set((s) => ({
          briefings: [
            {
              ...req,
              id: uid('brf'),
              createdAt: new Date().toLocaleString('pt-BR'),
              status: 'new',
            },
            ...s.briefings,
          ],
        })),
      syncFromSupabase: async () => {
        const remote = await fetchPlatformFromSupabase();
        if (!remote) return;
        set((s) => ({
          clients: remote.clients.length > 0 ? remote.clients : s.clients,
          projects: remote.projects.length > 0 ? remote.projects : s.projects,
          schedule: remote.schedule.length > 0 ? remote.schedule : s.schedule,
          briefings: remote.briefings.length > 0 ? remote.briefings : s.briefings,
        }));
      },
    }),
    {
      name: 'primacor-platform-store-v1',
    }
  )
);
