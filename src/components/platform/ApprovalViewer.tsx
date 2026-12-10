import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Columns2,
  ExternalLink,
  FileCheck2,
  MessageSquare,
  Pin,
  Send,
  ShieldCheck,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { usePlatformStore } from '../../store/usePlatformStore';
import { useFlipbookStore } from '../../store/useFlipbookStore';
import { renderPageToDataUrl } from '../../services/pdfService';
import type { ApprovalLevelStatus, GraphicProject } from '../../types/platform';

interface ApprovalViewerProps {
  project: GraphicProject;
  role: 'admin' | 'client';
  authorName: string;
}

const STATUS_BADGE: Record<ApprovalLevelStatus, { label: string; cls: string }> = {
  pending: { label: 'Pendente', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  approved: { label: 'Aprovado', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  rejected: { label: 'Reprovado', cls: 'bg-red-500/15 text-red-300 border-red-500/30' },
};

export const ApprovalViewer: React.FC<ApprovalViewerProps> = ({ project, role, authorName }) => {
  const { setApprovalLevel, addAnnotation, toggleAnnotationStatus, addProjectMessage } =
    usePlatformStore();

  const [selectedVersionId, setSelectedVersionId] = useState<string>(
    project.versions[project.versions.length - 1]?.id || ''
  );
  const [pageNumber, setPageNumber] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [compareMode, setCompareMode] = useState(false);
  const [renderedPageUrl, setRenderedPageUrl] = useState<string>('');
  const [comparePrevUrl, setComparePrevUrl] = useState<string>('');
  const [pinMode, setPinMode] = useState(false);
  const [pendingPin, setPendingPin] = useState<{ x: number; y: number } | null>(null);
  const [pinComment, setPinComment] = useState('');
  const [msgText, setMsgText] = useState('');
  const [rejectNote, setRejectNote] = useState('');

  const assets = useFlipbookStore((s) => s.assets);

  const activeVersion =
    project.versions.find((v) => v.id === selectedVersionId) ||
    project.versions[project.versions.length - 1];

  const activeIdx = project.versions.findIndex((v) => v.id === activeVersion?.id);
  const prevVersion = activeIdx > 0 ? project.versions[activeIdx - 1] : null;

  useEffect(() => {
    let cancelled = false;
    setRenderedPageUrl('');
    setComparePrevUrl('');

    const renderVersionPage = async (ver: typeof activeVersion, setter: (u: string) => void) => {
      if (!ver) return;
      let assetData = ver.assetId ? assets[ver.assetId]?.data : undefined;
      let assetId = ver.assetId || ver.id;

      // Se não estiver em memória local mas tiver PDF na nuvem, baixa automaticamente
      if (!assetData && ver.publicUrl && ver.publicUrl.toLowerCase().endsWith('.pdf')) {
        try {
          const res = await fetch(ver.publicUrl);
          if (res.ok) {
            assetData = await res.arrayBuffer();
            useFlipbookStore.setState((s) => ({
              assets: {
                ...s.assets,
                [assetId]: {
                  id: assetId,
                  name: ver.fileName,
                  type: 'pdf',
                  data: assetData!,
                  mimeType: 'application/pdf',
                },
              },
            }));
          }
        } catch {
          return;
        }
      }

      if (!assetData) return;
      const wMm = ver.preflight?.widthMm || 210;
      const hMm = ver.preflight?.heightMm || 297;
      try {
        const url = await renderPageToDataUrl(
          {
            id: `${ver.id}-p${pageNumber}`,
            section: 'interior',
            role: 'interior',
            sourceType: 'pdf',
            assetId,
            sourcePageIndex: pageNumber - 1,
            originalWidthMm: wMm,
            originalHeightMm: hMm,
            rotation: 0,
            flipX: false,
            flipY: false,
            crop: { top: 0, bottom: 0, left: 0, right: 0 },
          },
          assetData,
          { scale: 1.4, format: 'image/jpeg', quality: 0.9 }
        );
        if (!cancelled && url) setter(url);
      } catch {
        // Ignora
      }
    };

    renderVersionPage(activeVersion, setRenderedPageUrl);
    if (compareMode && prevVersion) {
      renderVersionPage(prevVersion, setComparePrevUrl);
    }
    return () => {
      cancelled = true;
    };
  }, [activeVersion, prevVersion, pageNumber, compareMode, assets]);

  const versionAnnotations = project.annotations.filter(
    (a) => !activeVersion || a.versionId === activeVersion.id
  );

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!pinMode || !activeVersion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    setPendingPin({ x, y });
  };

  const handleSavePin = () => {
    if (!pendingPin || !pinComment.trim() || !activeVersion) return;
    addAnnotation(project.id, {
      versionId: activeVersion.id,
      pageNumber,
      xPct: pendingPin.x,
      yPct: pendingPin.y,
      authorName,
      authorRole: role,
      comment: pinComment.trim(),
    });
    setPendingPin(null);
    setPinComment('');
    setPinMode(false);
  };

  const handleSendMessage = () => {
    if (!msgText.trim()) return;
    addProjectMessage(project.id, authorName, role, msgText.trim());
    setMsgText('');
  };

  if (!activeVersion) {
    return (
      <div className="p-8 text-center text-sm text-slate-400 bg-[#181a24] rounded-2xl border border-slate-800">
        Nenhuma versão de prova enviada para este projeto ainda.
      </div>
    );
  }

  const totalPages = activeVersion.preflight?.pageCount || 1;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      {/* Esquerda: Área de Prova + Pins de Marcação */}
      <div className="lg:col-span-2 space-y-4">
        {/* Seletor de Versão Imutável + Preflight */}
        <div className="bg-[#181a24] border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <FileCheck2 className="w-5 h-5 text-blue-400" />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white">{activeVersion.fileName}</span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                  v{activeVersion.versionNumber} • #{activeVersion.sha256Short}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Enviado por {activeVersion.uploadedBy} em {activeVersion.uploadedAt}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={activeVersion.id}
              onChange={(e) => setSelectedVersionId(e.target.value)}
              className="bg-[#12131a] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
            >
              {project.versions.map((v) => (
                <option key={v.id} value={v.id}>
                  Versão v{v.versionNumber} ({v.uploadedAt})
                </option>
              ))}
            </select>

            {activeVersion.publicUrl && (
              <a
                href={activeVersion.publicUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Abrir Flipbook
              </a>
            )}
          </div>
        </div>

        {/* Relatório de Preflight */}
        {activeVersion.preflight && (
          <div
            className={`rounded-xl px-4 py-2.5 border text-xs flex items-center justify-between ${
              activeVersion.preflight.hasMixedSizes || activeVersion.preflight.bleedWarning
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {activeVersion.preflight.hasMixedSizes ? (
                <AlertTriangle className="w-4 h-4 text-amber-400" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
              )}
              <span>
                <strong>Preflight:</strong> {activeVersion.preflight.summary}
              </span>
            </div>
            <span className="font-mono text-[11px] opacity-80">
              {activeVersion.preflight.widthMm} × {activeVersion.preflight.heightMm} mm
            </span>
          </div>
        )}

        {/* Palco da Prova com Marcações (Pins) */}
        <div className="bg-[#12131a] border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                disabled={pageNumber <= 1}
                className="px-2.5 py-1 rounded bg-slate-800 text-xs text-slate-200 disabled:opacity-40 cursor-pointer"
              >
                Anterior
              </button>
              <span className="text-xs font-mono text-slate-300">
                Página {pageNumber} / {totalPages}
              </span>
              <button
                onClick={() => setPageNumber((p) => Math.min(totalPages, p + 1))}
                disabled={pageNumber >= totalPages}
                className="px-2.5 py-1 rounded bg-slate-800 text-xs text-slate-200 disabled:opacity-40 cursor-pointer"
              >
                Próxima
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setZoom((z) => Math.max(0.6, z - 0.2))}
                className="p-1.5 rounded bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer"
                title="Diminuir zoom"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs font-mono text-slate-300 w-10 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                onClick={() => setZoom((z) => Math.min(2.5, z + 0.2))}
                className="p-1.5 rounded bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer"
                title="Aumentar zoom"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>

              {prevVersion && (
                <button
                  onClick={() => setCompareMode(!compareMode)}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    compareMode
                      ? 'bg-purple-600 border-purple-500 text-white'
                      : 'bg-[#1a1c26] border-slate-700 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5" />
                  Comparar v{prevVersion.versionNumber} vs v{activeVersion.versionNumber}
                </button>
              )}

              <button
                onClick={() => {
                  setPinMode(!pinMode);
                  setPendingPin(null);
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                  pinMode
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-[#1a1c26] border-slate-700 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <Pin className="w-3.5 h-3.5" />
                {pinMode ? 'Clique na arte para marcar' : 'Marcar alteração'}
              </button>
            </div>
          </div>

          <div className={compareMode && prevVersion ? 'grid grid-cols-2 gap-3' : ''}>
            {compareMode && prevVersion && (
              <div className="relative w-full aspect-[4/3] bg-[#0e1017] rounded-xl border border-slate-800 flex flex-col items-center justify-center overflow-hidden">
                <span className="absolute top-2 left-2 z-10 text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800/90 text-slate-300">
                  Anterior: v{prevVersion.versionNumber}
                </span>
                {comparePrevUrl ? (
                  <img
                    src={comparePrevUrl}
                    alt={`Versão v${prevVersion.versionNumber}`}
                    style={{ transform: `scale(${zoom})` }}
                    className="max-w-full max-h-full object-contain transition-transform"
                  />
                ) : (
                  <div className="text-xs text-slate-500">
                    v{prevVersion.versionNumber} ({prevVersion.fileName})
                  </div>
                )}
              </div>
            )}

            <div
              onClick={handleStageClick}
              className={`relative w-full aspect-[4/3] bg-gradient-to-br from-slate-900 to-[#191c28] rounded-xl border border-slate-800 flex flex-col items-center justify-center overflow-hidden ${
                pinMode ? 'cursor-crosshair ring-2 ring-amber-500/50' : ''
              }`}
            >
              {renderedPageUrl ? (
                <img
                  src={renderedPageUrl}
                  alt={`Prova v${activeVersion.versionNumber} pág ${pageNumber}`}
                  style={{ transform: `scale(${zoom})` }}
                  className="max-w-full max-h-full object-contain pointer-events-none transition-transform"
                  draggable={false}
                />
              ) : (
                <div className="text-center px-6 pointer-events-none">
                  <div className="text-xs uppercase tracking-widest text-blue-400 font-bold mb-1">
                    {project.code} • {project.materialType}
                  </div>
                  <div className="text-lg font-bold text-white mb-1">{project.title}</div>
                  <div className="text-xs text-slate-400">
                    Prova v{activeVersion.versionNumber} — Página {pageNumber} ({project.specs.formatMm})
                  </div>
                </div>
              )}

              {/* Pins existentes na página */}
              {versionAnnotations
                .filter((a) => a.pageNumber === pageNumber)
                .map((ann, idx) => (
                  <div
                    key={ann.id}
                    style={{ left: `${ann.xPct}%`, top: `${ann.yPct}%` }}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleAnnotationStatus(project.id, ann.id);
                    }}
                    title={`${ann.authorName}: ${ann.comment} (clique para resolver/reabrir)`}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shadow-lg cursor-pointer border-2 ${
                      ann.status === 'resolved'
                        ? 'bg-emerald-500 border-white text-white'
                        : 'bg-amber-500 border-white text-slate-950'
                    }`}
                  >
                    {idx + 1}
                  </div>
                ))}

              {pendingPin && (
                <div
                  style={{ left: `${pendingPin.x}%`, top: `${pendingPin.y}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-blue-500 border-2 border-white animate-pulse"
                />
              )}
            </div>
          </div>

          {pendingPin && (
            <div className="flex items-center gap-2 bg-[#181a24] p-3 rounded-xl border border-blue-500/40">
              <input
                type="text"
                value={pinComment}
                onChange={(e) => setPinComment(e.target.value)}
                placeholder="Descreva a alteração solicitada neste ponto..."
                className="flex-1 bg-[#12131a] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
              />
              <button
                onClick={handleSavePin}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
              >
                Salvar marcação
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Direita: Aprovação em 3 Níveis + Marcações + Chat */}
      <div className="space-y-4">
        {/* Aprovação em 3 níveis vinculada à versão */}
        <div className="bg-[#181a24] border border-slate-800 rounded-2xl p-4 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Aprovação da Versão v{activeVersion.versionNumber}
          </h3>
          <p className="text-[11px] text-slate-400">
            Vinculada ao arquivo <span className="font-mono">#{activeVersion.sha256Short}</span>.
            Novas versões invalidam aprovações anteriores.
          </p>

          {(
            [
              { key: 'content', label: '1. Conteúdo / Textos' },
              { key: 'visual', label: '2. Visual / Layout' },
              { key: 'production', label: '3. Liberação p/ Produção' },
            ] as const
          ).map((lvl) => {
            const info = activeVersion.approvals[lvl.key];
            const badge = STATUS_BADGE[info.status];
            return (
              <div
                key={lvl.key}
                className="bg-[#12131a] border border-slate-800 rounded-xl p-3 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">{lvl.label}</span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full border ${badge.cls}`}>
                    {badge.label}
                  </span>
                </div>
                {info.by && (
                  <p className="text-[10px] text-slate-400">
                    Por {info.by} em {info.at}
                  </p>
                )}
                {info.note && <p className="text-[11px] text-red-300">Motivo: {info.note}</p>}

                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    onClick={() =>
                      setApprovalLevel(project.id, activeVersion.id, lvl.key, 'approved', authorName)
                    }
                    className="flex-1 flex items-center justify-center gap-1 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/30 text-[11px] font-medium cursor-pointer transition"
                  >
                    <CheckCircle2 className="w-3 h-3" /> Aprovar
                  </button>
                  <button
                    onClick={() =>
                      setApprovalLevel(
                        project.id,
                        activeVersion.id,
                        lvl.key,
                        'rejected',
                        authorName,
                        rejectNote || 'Solicitada correção'
                      )
                    }
                    className="flex-1 flex items-center justify-center gap-1 py-1 rounded-lg bg-red-600/20 hover:bg-red-600 text-red-300 hover:text-white border border-red-500/30 text-[11px] font-medium cursor-pointer transition"
                  >
                    <XCircle className="w-3 h-3" /> Reprovar
                  </button>
                </div>
              </div>
            );
          })}

          <input
            type="text"
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
            placeholder="Observação/justificativa (opcional ao reprovar)..."
            className="w-full bg-[#12131a] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
          />
        </div>

        {/* Lista de Marcações */}
        <div className="bg-[#181a24] border border-slate-800 rounded-2xl p-4 space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-400" />
            Marcações na Arte ({versionAnnotations.length})
          </h3>
          {versionAnnotations.length === 0 ? (
            <p className="text-xs text-slate-500">Nenhuma marcação nesta versão.</p>
          ) : (
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {versionAnnotations.map((a, idx) => (
                <div
                  key={a.id}
                  onClick={() => setPageNumber(a.pageNumber)}
                  className="bg-[#12131a] border border-slate-800 rounded-lg p-2.5 text-xs cursor-pointer hover:border-slate-700"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-semibold text-amber-300">
                      #{idx + 1} • Pág. {a.pageNumber}
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleAnnotationStatus(project.id, a.id);
                      }}
                      className={`text-[10px] px-1.5 py-0.5 rounded cursor-pointer ${
                        a.status === 'resolved'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {a.status === 'resolved' ? 'Resolvido' : 'Aberto'}
                    </button>
                  </div>
                  <p className="text-slate-200">{a.comment}</p>
                  <span className="text-[10px] text-slate-500">{a.authorName}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Comunicação Contextualizada do Projeto */}
        <div className="bg-[#181a24] border border-slate-800 rounded-2xl p-4 space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5 text-blue-400" />
            Mensagens do Projeto
          </h3>
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {project.messages.map((m) => (
              <div key={m.id} className="bg-[#12131a] border border-slate-800 rounded-lg p-2.5 text-xs">
                <div className="flex justify-between text-[10px] text-slate-400 mb-1">
                  <span className="font-semibold text-blue-300">{m.authorName}</span>
                  <span>{m.createdAt}</span>
                </div>
                <p className="text-slate-200">{m.text}</p>
              </div>
            ))}
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={msgText}
              onChange={(e) => setMsgText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
              placeholder="Escrever mensagem sobre este projeto..."
              className="flex-1 bg-[#12131a] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
            />
            <button
              onClick={handleSendMessage}
              className="p-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
