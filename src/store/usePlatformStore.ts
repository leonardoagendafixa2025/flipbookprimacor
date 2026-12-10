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

const INITIAL_CLIENTS: GraphicClient[] = [];

const INITIAL_PROJECTS: GraphicProject[] = [];

const INITIAL_SCHEDULE: ScheduleEvent[] = [];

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
      activeClientId: '',
      selectedProjectId: null,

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

      addBriefingRequest: (req) => {
        const id = uid('brf');
        set((s) => ({
          briefings: [
            {
              ...req,
              id,
              createdAt: new Date().toLocaleString('pt-BR'),
              status: 'new',
            },
            ...s.briefings,
          ],
        }));
        sbUpsert('briefing_requests', {
          id,
          client_id: req.clientId,
          title: req.title,
          segment: req.segment,
          material_type: req.materialType,
          quantity: req.quantity,
          desired_deadline: req.desiredDeadline,
          notes: req.notes,
          status: 'new',
        });
      },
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
      name: 'primacor-platform-store-v2',
      onRehydrateStorage: () => () => {
        try {
          localStorage.removeItem('primacor-platform-store-v1');
        } catch {
          // Ignora
        }
      },
    }
  )
);
