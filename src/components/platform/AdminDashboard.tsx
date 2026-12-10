import React, { useRef, useState } from 'react';
import {
  Building2,
  Calendar,
  FileUp,
  FolderKanban,
  Layers,
  Plus,
  Sparkles,
  Users,
} from 'lucide-react';
import { usePlatformStore } from '../../store/usePlatformStore';
import { useFlipbookStore } from '../../store/useFlipbookStore';
import { inspectPdf } from '../../services/pdfService';
import { uploadProofPdfToSupabase } from '../../services/supabasePlatformService';
import { ApprovalViewer } from './ApprovalViewer';
import { EditorialCalendar } from './EditorialCalendar';
import type { MaterialSegment, MaterialType, ProjectStatus } from '../../types/platform';

const STATUS_MAP: Record<ProjectStatus, { label: string; cls: string }> = {
  briefing: { label: 'Briefing', cls: 'bg-slate-700/50 text-slate-300' },
  prepress: { label: 'Pré-impressão', cls: 'bg-blue-500/20 text-blue-300' },
  awaiting_approval: { label: 'Aguardando Aprovação', cls: 'bg-amber-500/20 text-amber-300' },
  changes_requested: { label: 'Correções Solicitadas', cls: 'bg-red-500/20 text-red-300' },
  approved_production: { label: 'Liberado p/ Produção', cls: 'bg-emerald-500/20 text-emerald-300' },
  printing: { label: 'Em Impressão', cls: 'bg-cyan-500/20 text-cyan-300' },
  finishing: { label: 'Acabamento', cls: 'bg-purple-500/20 text-purple-300' },
  delivered: { label: 'Entregue', cls: 'bg-emerald-600/30 text-emerald-200' },
};

export const AdminDashboard: React.FC = () => {
  const {
    clients,
    projects,
    briefings,
    selectedProjectId,
    setSelectedProjectId,
    addClient,
    addProject,
    addVersionToProject,
    updateProjectStatus,
  } = usePlatformStore();

  const [subTab, setSubTab] = useState<'projects' | 'clients' | 'calendar' | 'briefings'>('projects');
  const [newProjOpen, setNewProjOpen] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [newClientContact, setNewClientContact] = useState('');
  const [newClientEmail, setNewClientEmail] = useState('');

  // Form novo projeto
  const [pTitle, setPTitle] = useState('');
  const [pCode, setPCode] = useState(`OS-${Math.floor(74000 + Math.random() * 999)}`);
  const [pClientId, setPClientId] = useState(clients[0]?.id || '');
  const [pSegment, setPSegment] = useState<MaterialSegment>('editorial');
  const [pType, setPType] = useState<MaterialType>('Catálogo');
  const [pFormat, setPFormat] = useState('210 × 297 mm');
  const [pPaper, setPPaper] = useState('Couchê 115g');
  const [pFinishing, setPFinishing] = useState('Lombada Canoa');
  const [pQty, setPQty] = useState(1000);
  const [pDeadline, setPDeadline] = useState('2026-12-20');

  const versionFileRef = useRef<HTMLInputElement>(null);
  const activeProject = projects.find((p) => p.id === selectedProjectId) || projects[0];

  const handleUploadNewVersion = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeProject) return;
    e.target.value = '';

    try {
      const buffer = await file.arrayBuffer();
      const assetId = `proof-${Date.now()}`;
      const info = await inspectPdf(assetId, buffer);
      const first = info.pagesMeta[0];
      const hasMixed = info.pagesMeta.some(
        (m) =>
          Math.abs(m.widthMm - first.widthMm) > 2 || Math.abs(m.heightMm - first.heightMm) > 2
      );

      // Registra o PDF na store de assets para renderização real no ApprovalViewer
      useFlipbookStore.setState((s) => ({
        assets: {
          ...s.assets,
          [assetId]: {
            id: assetId,
            name: file.name,
            type: 'pdf',
            data: buffer,
            mimeType: 'application/pdf',
            pageCount: info.numPages,
          },
        },
      }));

      const publicUrl = await uploadProofPdfToSupabase(file.name, buffer);

      addVersionToProject(activeProject.id, {
        fileName: file.name,
        fileSizeKb: Math.round(file.size / 1024),
        assetId,
        publicUrl: publicUrl || undefined,
        uploadedBy: activeProject.responsible || 'Pré-impressão Primacor',
        notes: 'Nova versão enviada pela pré-impressão com conferência técnica.',
        preflight: {
          pageCount: info.numPages,
          widthMm: first.widthMm,
          heightMm: first.heightMm,
          hasMixedSizes: hasMixed,
          bleedWarning: false,
          summary: hasMixed
            ? `${info.numPages} págs com tamanhos variados (pág 1: ${first.widthMm}×${first.heightMm} mm).`
            : `${info.numPages} págs uniformes (${first.widthMm} × ${first.heightMm} mm). Apto para prova.`,
          checkedAt: new Date().toLocaleString('pt-BR'),
        },
      });
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Erro ao analisar PDF.');
    }
  };

  const effectiveClientId = pClientId || clients[0]?.id || '';

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pTitle.trim() || !effectiveClientId) return;
    addProject({
      code: pCode,
      title: pTitle.trim(),
      clientId: effectiveClientId,
      segment: pSegment,
      materialType: pType,
      status: 'prepress',
      responsible: 'Pré-impressão Primacor',
      deadline: pDeadline,
      specs: {
        formatMm: pFormat,
        paper: pPaper,
        finishing: pFinishing,
        quantity: pQty,
      },
    });
    setPTitle('');
    setNewProjOpen(false);
  };

  const handleCreateClient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClientName.trim()) return;
    addClient({
      name: newClientName.trim(),
      contactName: newClientContact.trim() || 'Contato Principal',
      email: newClientEmail.trim() || 'cliente@empresa.com.br',
      segment: 'Editorial / Promocional',
    });
    setNewClientName('');
    setNewClientContact('');
    setNewClientEmail('');
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#13151b] p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header Admin */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-white flex items-center gap-2">
              <Building2 className="w-5 h-5 text-blue-400" />
              Painel da Gráfica (Administração &amp; Pré-Impressão)
            </h1>
            <p className="text-xs text-slate-400">
              Gerencie clientes, ordens de serviço, provas digitais, preflight e cronograma de produção.
            </p>
          </div>

          <div className="flex items-center gap-1.5 bg-[#1a1c25] p-1 rounded-xl border border-slate-800">
            {(
              [
                { id: 'projects', label: 'Projetos & Provas', icon: FolderKanban },
                { id: 'calendar', label: 'Calendário Operacional', icon: Calendar },
                { id: 'clients', label: 'Clientes', icon: Users },
                { id: 'briefings', label: `Solicitações (${briefings.length})`, icon: Sparkles },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                onClick={() => setSubTab(t.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
                  subTab === t.id ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <t.icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {subTab === 'projects' && (
          <div className="space-y-5">
            {/* Lista de Projetos + Botão Novo Projeto */}
            <div className="flex items-center justify-between">
              <div className="flex flex-wrap gap-2">
                {projects.map((p) => {
                  const st = STATUS_MAP[p.status];
                  const cli = clients.find((c) => c.id === p.clientId);
                  const isSel = activeProject?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      onClick={() => setSelectedProjectId(p.id)}
                      className={`text-left px-3.5 py-2.5 rounded-xl border transition cursor-pointer ${
                        isSel
                          ? 'bg-blue-600/15 border-blue-500 text-white shadow'
                          : 'bg-[#181a24] border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-[11px] font-mono text-blue-400">{p.code}</span>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full ${st.cls}`}>
                          {st.label}
                        </span>
                      </div>
                      <div className="text-xs font-semibold">{p.title}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {cli?.name} • {p.materialType}
                      </div>
                    </button>
                  );
                })}
              </div>

              <button
                onClick={() => setNewProjOpen(!newProjOpen)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Novo Projeto
              </button>
            </div>

            {newProjOpen && (
              <form
                onSubmit={handleCreateProject}
                className="bg-[#181a24] border border-blue-500/30 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3"
              >
                <input
                  type="text"
                  placeholder="Título do projeto..."
                  value={pTitle}
                  onChange={(e) => setPTitle(e.target.value)}
                  className="sm:col-span-2 bg-[#12131a] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                  required
                />
                <input
                  type="text"
                  placeholder="OS-00000"
                  value={pCode}
                  onChange={(e) => setPCode(e.target.value)}
                  className="bg-[#12131a] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono"
                />
                <select
                  value={effectiveClientId}
                  onChange={(e) => setPClientId(e.target.value)}
                  className="bg-[#12131a] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                >
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={pSegment}
                  onChange={(e) => setPSegment(e.target.value as MaterialSegment)}
                  className="bg-[#12131a] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="editorial">Editorial</option>
                  <option value="promocional">Promocional</option>
                </select>
                <select
                  value={pType}
                  onChange={(e) => setPType(e.target.value as MaterialType)}
                  className="bg-[#12131a] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="Catálogo">Catálogo</option>
                  <option value="Revista">Revista</option>
                  <option value="Livro">Livro</option>
                  <option value="Calendário">Calendário</option>
                  <option value="Folder">Folder</option>
                  <option value="Cartaz / Banner">Cartaz / Banner</option>
                  <option value="Embalagem / PDV">Embalagem / PDV</option>
                </select>
                <input
                  type="text"
                  value={pFormat}
                  onChange={(e) => setPFormat(e.target.value)}
                  placeholder="Formato (mm)"
                  className="bg-[#12131a] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                />
                <input
                  type="date"
                  value={pDeadline}
                  onChange={(e) => setPDeadline(e.target.value)}
                  className="bg-[#12131a] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                />
                <input
                  type="text"
                  value={pPaper}
                  onChange={(e) => setPPaper(e.target.value)}
                  placeholder="Papel"
                  className="bg-[#12131a] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                />
                <input
                  type="text"
                  value={pFinishing}
                  onChange={(e) => setPFinishing(e.target.value)}
                  placeholder="Acabamento"
                  className="bg-[#12131a] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                />
                <input
                  type="number"
                  value={pQty}
                  onChange={(e) => setPQty(Number(e.target.value))}
                  placeholder="Tiragem"
                  className="bg-[#12131a] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                />
                <button
                  type="submit"
                  className="bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold py-1.5 cursor-pointer"
                >
                  Criar Projeto
                </button>
              </form>
            )}

            {/* Barra de Ações do Projeto Selecionado ou Estado Vazio */}
            {projects.length === 0 && !newProjOpen && (
              <div className="bg-[#181a24] border border-slate-800 rounded-2xl p-10 text-center space-y-2">
                <p className="text-sm font-semibold text-white">Nenhum projeto cadastrado ainda</p>
                <p className="text-xs text-slate-400">
                  Cadastre um cliente na aba &quot;Clientes&quot; e clique em &quot;Novo Projeto&quot; para enviar a primeira prova.
                </p>
              </div>
            )}
            {activeProject && (
              <>
                <div className="bg-[#181a24] border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-purple-400" />
                      <span className="text-sm font-bold text-white">{activeProject.title}</span>
                      <span className="text-xs font-mono text-slate-400">
                        • {activeProject.specs.formatMm} • {activeProject.specs.paper} •{' '}
                        {activeProject.specs.finishing}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      Tiragem: {activeProject.specs.quantity.toLocaleString('pt-BR')} un. • Prazo:{' '}
                      {activeProject.deadline}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={activeProject.status}
                      onChange={(e) =>
                        updateProjectStatus(activeProject.id, e.target.value as ProjectStatus)
                      }
                      className="bg-[#12131a] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    >
                      {Object.entries(STATUS_MAP).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.label}
                        </option>
                      ))}
                    </select>

                    <input
                      ref={versionFileRef}
                      type="file"
                      accept="application/pdf"
                      className="hidden"
                      onChange={handleUploadNewVersion}
                    />
                    <button
                      onClick={() => versionFileRef.current?.click()}
                      className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      <FileUp className="w-3.5 h-3.5" />
                      {activeProject.versions.length === 0
                        ? 'Enviar Prova (PDF)'
                        : `Enviar Nova Versão (v${activeProject.versions.length + 1})`}
                    </button>
                  </div>
                </div>

                <ApprovalViewer
                  project={activeProject}
                  role="admin"
                  authorName={activeProject.responsible}
                />
              </>
            )}
          </div>
        )}

        {subTab === 'calendar' && <EditorialCalendar />}

        {subTab === 'clients' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <form
              onSubmit={handleCreateClient}
              className="bg-[#181a24] border border-slate-800 rounded-2xl p-4 space-y-3 h-fit"
            >
              <h3 className="text-xs font-bold uppercase tracking-wider text-blue-400">
                Cadastrar Novo Cliente
              </h3>
              <input
                type="text"
                placeholder="Nome da empresa / cliente"
                value={newClientName}
                onChange={(e) => setNewClientName(e.target.value)}
                className="w-full bg-[#12131a] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                required
              />
              <input
                type="text"
                placeholder="Responsável"
                value={newClientContact}
                onChange={(e) => setNewClientContact(e.target.value)}
                className="w-full bg-[#12131a] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
              />
              <input
                type="email"
                placeholder="E-mail"
                value={newClientEmail}
                onChange={(e) => setNewClientEmail(e.target.value)}
                className="w-full bg-[#12131a] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
              >
                Adicionar Cliente
              </button>
            </form>

            <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {clients.map((c) => (
                <div
                  key={c.id}
                  className="bg-[#181a24] border border-slate-800 rounded-2xl p-4 space-y-1"
                >
                  <div className="text-sm font-bold text-white">{c.name}</div>
                  <div className="text-xs text-slate-300">{c.contactName}</div>
                  <div className="text-xs text-slate-400">{c.email}</div>
                  <div className="text-[11px] text-blue-400 pt-1">
                    {projects.filter((p) => p.clientId === c.id).length} projeto(s) ativo(s)
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {subTab === 'briefings' && (
          <div className="bg-[#181a24] border border-slate-800 rounded-2xl p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Solicitações de Novos Trabalhos (enviadas pelo Portal do Cliente)
            </h3>
            {briefings.length === 0 ? (
              <p className="text-xs text-slate-500">Nenhuma solicitação recebida ainda.</p>
            ) : (
              briefings.map((b) => {
                const cli = clients.find((c) => c.id === b.clientId);
                return (
                  <div
                    key={b.id}
                    className="bg-[#12131a] border border-slate-800 rounded-xl p-3.5 flex items-center justify-between"
                  >
                    <div>
                      <div className="text-sm font-bold text-white">{b.title}</div>
                      <div className="text-xs text-slate-400">
                        {cli?.name} • {b.segment} ({b.materialType}) • {b.quantity} un. • Prazo:{' '}
                        {b.desiredDeadline}
                      </div>
                      {b.notes && <p className="text-xs text-slate-300 mt-1">{b.notes}</p>}
                    </div>
                    <span className="text-[11px] px-2.5 py-1 rounded-full bg-blue-500/20 text-blue-300">
                      Novo Briefing
                    </span>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};
