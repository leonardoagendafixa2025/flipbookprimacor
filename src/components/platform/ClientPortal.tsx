import React, { useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  FolderKanban,
  PlusCircle,
  UserCheck,
} from 'lucide-react';
import { usePlatformStore } from '../../store/usePlatformStore';
import { ApprovalViewer } from './ApprovalViewer';
import { EditorialCalendar } from './EditorialCalendar';
import type { MaterialSegment, MaterialType } from '../../types/platform';

export const ClientPortal: React.FC = () => {
  const {
    clients,
    projects,
    activeClientId,
    setActiveClientId,
    addBriefingRequest,
  } = usePlatformStore();

  const currentClient = clients.find((c) => c.id === activeClientId) || clients[0];
  const clientProjects = projects.filter((p) => p.clientId === currentClient?.id);

  const [selectedId, setSelectedId] = useState<string>(clientProjects[0]?.id || '');
  const [subTab, setSubTab] = useState<'projects' | 'calendar' | 'new-job'>('projects');

  // Briefing form
  const [bTitle, setBTitle] = useState('');
  const [bSegment, setBSegment] = useState<MaterialSegment>('promocional');
  const [bType, setBType] = useState<MaterialType>('Folder');
  const [bQty, setBQty] = useState(2000);
  const [bDate, setBDate] = useState('2026-12-22');
  const [bNotes, setBNotes] = useState('');
  const [briefingSent, setBriefingSent] = useState(false);

  const activeProject =
    clientProjects.find((p) => p.id === selectedId) || clientProjects[0];

  const awaitingCount = clientProjects.filter((p) => p.status === 'awaiting_approval').length;
  const changesCount = clientProjects.filter((p) => p.status === 'changes_requested').length;
  const approvedCount = clientProjects.filter(
    (p) => p.status === 'approved_production' || p.status === 'delivered'
  ).length;

  const handleSendBriefing = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bTitle.trim() || !currentClient) return;
    addBriefingRequest({
      clientId: currentClient.id,
      title: bTitle.trim(),
      segment: bSegment,
      materialType: bType,
      quantity: bQty,
      desiredDeadline: bDate,
      notes: bNotes.trim(),
    });
    setBTitle('');
    setBNotes('');
    setBriefingSent(true);
    setTimeout(() => setBriefingSent(false), 3000);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#13151b] p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header do Portal do Cliente */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-emerald-400" />
              <h1 className="text-xl font-bold text-white">Portal do Cliente</h1>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                {currentClient?.name}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Acompanhe seus projetos gráficos, aprove provas digitais e solicite novos materiais.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <select
              value={currentClient?.id}
              onChange={(e) => {
                setActiveClientId(e.target.value);
                setSelectedId('');
              }}
              className="bg-[#1a1c25] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200"
              title="Alternar conta do cliente (isolamento de dados)"
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  Conta: {c.name}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 bg-[#1a1c25] p-1 rounded-xl border border-slate-800">
              <button
                onClick={() => setSubTab('projects')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  subTab === 'projects' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <FolderKanban className="w-3.5 h-3.5" /> Meus Projetos
              </button>
              <button
                onClick={() => setSubTab('calendar')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  subTab === 'calendar' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" /> Prazos
              </button>
              <button
                onClick={() => setSubTab('new-job')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  subTab === 'new-job' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <PlusCircle className="w-3.5 h-3.5" /> Solicitar Trabalho
              </button>
            </div>
          </div>
        </div>

        {/* Cards Resumo do Dashboard */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-[#181a24] border border-amber-500/30 rounded-2xl p-4 flex items-center gap-3">
            <Clock className="w-8 h-8 text-amber-400" />
            <div>
              <div className="text-2xl font-bold text-white">{awaitingCount}</div>
              <div className="text-xs text-slate-400">Aguardando sua aprovação</div>
            </div>
          </div>
          <div className="bg-[#181a24] border border-red-500/30 rounded-2xl p-4 flex items-center gap-3">
            <AlertCircle className="w-8 h-8 text-red-400" />
            <div>
              <div className="text-2xl font-bold text-white">{changesCount}</div>
              <div className="text-xs text-slate-400">Com correções em andamento</div>
            </div>
          </div>
          <div className="bg-[#181a24] border border-emerald-500/30 rounded-2xl p-4 flex items-center gap-3">
            <CheckCircle2 className="w-8 h-8 text-emerald-400" />
            <div>
              <div className="text-2xl font-bold text-white">{approvedCount}</div>
              <div className="text-xs text-slate-400">Aprovados / Em produção</div>
            </div>
          </div>
        </div>

        {subTab === 'projects' && (
          <div className="space-y-5">
            {clientProjects.length === 0 ? (
              <div className="bg-[#181a24] border border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-400">
                Nenhum projeto cadastrado para esta conta ainda.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {clientProjects.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setSelectedId(p.id)}
                      className={`px-4 py-2.5 rounded-xl border text-left cursor-pointer transition ${
                        activeProject?.id === p.id
                          ? 'bg-emerald-600/15 border-emerald-500 text-white'
                          : 'bg-[#181a24] border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-[11px] font-mono text-emerald-400">{p.code}</div>
                      <div className="text-xs font-semibold">{p.title}</div>
                      <div className="text-[10px] text-slate-400">
                        {p.materialType} • Prazo: {p.deadline}
                      </div>
                    </button>
                  ))}
                </div>

                {activeProject && (
                  <ApprovalViewer
                    project={activeProject}
                    role="client"
                    authorName={currentClient?.contactName || 'Cliente'}
                  />
                )}
              </>
            )}
          </div>
        )}

        {subTab === 'calendar' && (
          <EditorialCalendar clientIdFilter={currentClient?.id} readOnly />
        )}

        {subTab === 'new-job' && (
          <form
            onSubmit={handleSendBriefing}
            className="bg-[#181a24] border border-slate-800 rounded-2xl p-6 max-w-2xl space-y-4"
          >
            <h2 className="text-base font-bold text-white">Solicitar Novo Trabalho / Orçamento</h2>
            {briefingSent && (
              <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 px-4 py-2.5 rounded-xl text-xs">
                Solicitação enviada com sucesso para a equipe da Primacor Gráfica!
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block sm:col-span-2">
                <span className="text-xs text-slate-400">Nome do material / campanha</span>
                <input
                  type="text"
                  required
                  value={bTitle}
                  onChange={(e) => setBTitle(e.target.value)}
                  placeholder="Ex: Catálogo Linha Verão 2027"
                  className="mt-1 w-full bg-[#12131a] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="block">
                <span className="text-xs text-slate-400">Segmento</span>
                <select
                  value={bSegment}
                  onChange={(e) => setBSegment(e.target.value as MaterialSegment)}
                  className="mt-1 w-full bg-[#12131a] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                >
                  <option value="editorial">Editorial</option>
                  <option value="promocional">Promocional</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs text-slate-400">Tipo de material</span>
                <select
                  value={bType}
                  onChange={(e) => setBType(e.target.value as MaterialType)}
                  className="mt-1 w-full bg-[#12131a] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                >
                  <option value="Catálogo">Catálogo</option>
                  <option value="Revista">Revista</option>
                  <option value="Livro">Livro</option>
                  <option value="Calendário">Calendário</option>
                  <option value="Folder">Folder</option>
                  <option value="Cartaz / Banner">Cartaz / Banner</option>
                  <option value="Embalagem / PDV">Embalagem / PDV</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs text-slate-400">Tiragem estimada</span>
                <input
                  type="number"
                  value={bQty}
                  onChange={(e) => setBQty(Number(e.target.value))}
                  className="mt-1 w-full bg-[#12131a] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="block">
                <span className="text-xs text-slate-400">Prazo desejado</span>
                <input
                  type="date"
                  value={bDate}
                  onChange={(e) => setBDate(e.target.value)}
                  className="mt-1 w-full bg-[#12131a] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-xs text-slate-400">Especificações / Observações</span>
                <textarea
                  rows={3}
                  value={bNotes}
                  onChange={(e) => setBNotes(e.target.value)}
                  placeholder="Formato, papel, acabamento, dobras, entrega..."
                  className="mt-1 w-full bg-[#12131a] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                />
              </label>
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
            >
              Enviar Solicitação à Gráfica
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
