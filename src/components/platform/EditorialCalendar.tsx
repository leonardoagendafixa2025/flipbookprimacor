import React, { useState } from 'react';
import { Calendar as CalendarIcon, CheckCircle2, Circle, Plus } from 'lucide-react';
import { usePlatformStore } from '../../store/usePlatformStore';
import type { ScheduleEvent } from '../../types/platform';

const STAGE_LABELS: Record<ScheduleEvent['stage'], { label: string; color: string }> = {
  content_delivery: { label: 'Entrega de Conteúdo', color: 'text-slate-300 bg-slate-700/40' },
  prepress_close: { label: 'Fechamento Pré-impressão', color: 'text-blue-300 bg-blue-500/20' },
  proof_review: { label: 'Revisão de Prova', color: 'text-purple-300 bg-purple-500/20' },
  client_approval: { label: 'Aprovação do Cliente', color: 'text-amber-300 bg-amber-500/20' },
  printing: { label: 'Impressão', color: 'text-cyan-300 bg-cyan-500/20' },
  finishing: { label: 'Acabamento', color: 'text-pink-300 bg-pink-500/20' },
  delivery: { label: 'Entrega / Expedição', color: 'text-emerald-300 bg-emerald-500/20' },
};

interface EditorialCalendarProps {
  clientIdFilter?: string;
  readOnly?: boolean;
}

export const EditorialCalendar: React.FC<EditorialCalendarProps> = ({
  clientIdFilter,
  readOnly = false,
}) => {
  const { schedule, projects, addScheduleEvent, toggleScheduleEvent } = usePlatformStore();
  const [title, setTitle] = useState('');
  const [projectId, setProjectId] = useState(projects[0]?.id || '');
  const [stage, setStage] = useState<ScheduleEvent['stage']>('client_approval');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  const visibleProjects = clientIdFilter
    ? projects.filter((p) => p.clientId === clientIdFilter)
    : projects;
  const visibleProjectIds = new Set(visibleProjects.map((p) => p.id));

  const events = schedule
    .filter((ev) => visibleProjectIds.has(ev.projectId))
    .sort((a, b) => a.date.localeCompare(b.date));

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !projectId) return;
    addScheduleEvent({ projectId, title: title.trim(), stage, date, done: false });
    setTitle('');
  };

  return (
    <div className="space-y-4">
      {!readOnly && (
        <form
          onSubmit={handleAdd}
          className="bg-[#181a24] border border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
        >
          <label className="block sm:col-span-2">
            <span className="text-xs text-slate-400">Descrição da etapa</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Fechamento de arquivo — Catálogo"
              className="mt-1 w-full bg-[#12131a] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
            />
          </label>
          <label className="block">
            <span className="text-xs text-slate-400">Projeto</span>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="mt-1 w-full bg-[#12131a] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
            >
              {visibleProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.title}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-slate-400">Etapa / Data</span>
            <div className="mt-1 flex gap-1.5">
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value as ScheduleEvent['stage'])}
                className="w-1/2 bg-[#12131a] border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white"
              >
                {Object.entries(STAGE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-1/2 bg-[#12131a] border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white"
              />
            </div>
          </label>
          <button
            type="submit"
            className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Agendar
          </button>
        </form>
      )}

      <div className="bg-[#181a24] border border-slate-800 rounded-2xl divide-y divide-slate-800/80">
        {events.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Nenhum evento no cronograma.
          </div>
        ) : (
          events.map((ev) => {
            const proj = projects.find((p) => p.id === ev.projectId);
            const st = STAGE_LABELS[ev.stage];
            return (
              <div
                key={ev.id}
                className="p-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.02]"
              >
                <div className="flex items-center gap-3">
                  <button
                    disabled={readOnly}
                    onClick={() => toggleScheduleEvent(ev.id)}
                    className="text-slate-400 hover:text-emerald-400 disabled:cursor-default cursor-pointer"
                  >
                    {ev.done ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                    ) : (
                      <Circle className="w-5 h-5" />
                    )}
                  </button>
                  <div>
                    <div
                      className={`text-sm font-medium ${
                        ev.done ? 'line-through text-slate-500' : 'text-white'
                      }`}
                    >
                      {ev.title}
                    </div>
                    <div className="text-xs text-slate-400">
                      {proj?.code} • {proj?.title}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-medium ${st.color}`}>
                    {st.label}
                  </span>
                  <span className="flex items-center gap-1 text-xs font-mono text-slate-300 bg-[#12131a] px-2.5 py-1 rounded-lg border border-slate-800">
                    <CalendarIcon className="w-3.5 h-3.5 text-slate-400" />
                    {ev.date}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
