import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, FileCode2, FileText, FolderDown, Globe, Loader2, X } from 'lucide-react';
import { useFlipbookStore, useAssembledPages } from '../store/useFlipbookStore';
import type { ExportHtmlOptions } from '../types/flipbook';
import {
  buildStandaloneHtmlString,
  exportPdfDocument,
  exportProjectJson,
  exportStandaloneHtml,
  publishToSupabaseStorage,
} from '../services/exportService';

interface ExportHtmlModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ExportHtmlModal: React.FC<ExportHtmlModalProps> = ({ isOpen, onClose }) => {
  const assembledPages = useAssembledPages();
  const {
    projectName,
    coverPages,
    interiorPages,
    assets,
    settings,
    assemblyMode,
    coverInterpretation,
  } = useFlipbookStore();

  const [options, setOptions] = useState<ExportHtmlOptions>({
    title: projectName || 'Catálogo Primacor',
    backgroundColor: '#14151b',
    allowMeasures: false,
    allowDownloadPdf: false,
    allowPrint: true,
    allowShare: true,
    allowThumbnails: true,
    allowSound: false,
    quality: 'medium',
    format: 'jpeg',
    watermarkText: '',
    password: '',
  });

  const [isExporting, setIsExporting] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [slug, setSlug] = useState(
    (projectName || 'catalogo-primacor')
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '-')
      .replace(/-+/g, '-')
  );
  const [supabaseUrl, setSupabaseUrl] = useState(
    () =>
      import.meta.env.VITE_SUPABASE_URL ||
      localStorage.getItem('primacor_sb_url') ||
      'https://ykyqcntkvffenkyncbka.supabase.co'
  );
  const [supabaseKey, setSupabaseKey] = useState(
    () =>
      import.meta.env.VITE_SUPABASE_ANON_KEY ||
      localStorage.getItem('primacor_sb_key') ||
      'sb_publishable_vX5k38wS27f6lgWgLO4QAQ_sevyLgYH'
  );
  const [bucketName, setBucketName] = useState(
    () => import.meta.env.VITE_SUPABASE_BUCKET || localStorage.getItem('primacor_sb_bucket') || 'flipbooks'
  );
  const [publishedUrl, setPublishedUrl] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const kbPerPage = options.quality === 'low' ? 65 : options.quality === 'medium' ? 140 : 280;
  const estSizeMb = ((assembledPages.length * kbPerPage) / 1024).toFixed(1);

  const handleExportHtml = async () => {
    setIsExporting(true);
    try {
      await exportStandaloneHtml(assembledPages, assets, options, settings, (current, total) => {
        setProgress({ current, total });
      });
      onClose();
    } finally {
      setIsExporting(false);
      setProgress(null);
    }
  };

  const handlePublishOnline = async () => {
    if (!supabaseUrl.trim() || !supabaseKey.trim()) {
      setPublishError('Informe a URL e a Anon Key do Supabase para publicar online.');
      return;
    }
    setPublishError(null);
    setPublishedUrl(null);
    setIsPublishing(true);
    localStorage.setItem('primacor_sb_url', supabaseUrl.trim());
    localStorage.setItem('primacor_sb_key', supabaseKey.trim());
    localStorage.setItem('primacor_sb_bucket', bucketName.trim() || 'flipbooks');

    try {
      const html = await buildStandaloneHtmlString(
        assembledPages,
        assets,
        options,
        settings,
        (current, total) => setProgress({ current, total })
      );
      const res = await publishToSupabaseStorage({
        html,
        slug,
        supabaseUrl,
        supabaseAnonKey: supabaseKey,
        bucket: bucketName,
      });
      setPublishedUrl(res.publicUrl);
    } catch (err: unknown) {
      setPublishError(err instanceof Error ? err.message : 'Erro ao publicar online.');
    } finally {
      setIsPublishing(false);
      setProgress(null);
    }
  };

  const handleCopyLink = async () => {
    if (!publishedUrl) return;
    await navigator.clipboard.writeText(publishedUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#181a24] border border-slate-700/80 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <FileCode2 className="w-5 h-5 text-blue-400" />
            <h2 className="text-base font-bold text-white">Exportar Flipbook e Arquivos</h2>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Exportação HTML */}
          <div className="bg-[#12131a] border border-slate-800 rounded-xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-blue-400">
                1. HTML Autossuficiente para o Cliente
              </h3>
              <span className="text-xs text-slate-400 font-mono">
                Estimativa: ~{estSizeMb} MB ({assembledPages.length} págs)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-slate-400">Título do Flipbook</span>
                <input
                  type="text"
                  value={options.title}
                  onChange={(e) => setOptions({ ...options, title: e.target.value })}
                  className="mt-1 w-full bg-[#181a24] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                />
              </label>
              <label className="block">
                <span className="text-xs text-slate-400">Cor de fundo</span>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    value={options.backgroundColor}
                    onChange={(e) => setOptions({ ...options, backgroundColor: e.target.value })}
                    className="h-8 w-12 rounded bg-transparent border border-slate-700 cursor-pointer"
                  />
                  <span className="text-xs font-mono text-slate-300">{options.backgroundColor}</span>
                </div>
              </label>

              <label className="block">
                <span className="text-xs text-slate-400">Qualidade das páginas</span>
                <select
                  value={options.quality}
                  onChange={(e) =>
                    setOptions({ ...options, quality: e.target.value as 'low' | 'medium' | 'high' })
                  }
                  className="mt-1 w-full bg-[#181a24] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                >
                  <option value="low">Baixa (Leve / WhatsApp)</option>
                  <option value="medium">Média (Recomendada)</option>
                  <option value="high">Alta (Detalhes nítidos)</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs text-slate-400">Formato de imagem</span>
                <select
                  value={options.format}
                  onChange={(e) => setOptions({ ...options, format: e.target.value as 'jpeg' | 'webp' })}
                  className="mt-1 w-full bg-[#181a24] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                >
                  <option value="jpeg">JPEG (Compatibilidade total)</option>
                  <option value="webp">WebP (Menor tamanho)</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs text-slate-400">Marca d&apos;água (opcional)</span>
                <input
                  type="text"
                  placeholder="Ex: PROVA GRÁFICA PRIMACOR"
                  value={options.watermarkText}
                  onChange={(e) => setOptions({ ...options, watermarkText: e.target.value })}
                  className="mt-1 w-full bg-[#181a24] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                />
              </label>

              <label className="block">
                <span className="text-xs text-slate-400">Senha de acesso (opcional)</span>
                <input
                  type="password"
                  placeholder="Deixe vazio para livre"
                  value={options.password}
                  onChange={(e) => setOptions({ ...options, password: e.target.value })}
                  className="mt-1 w-full bg-[#181a24] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.allowMeasures}
                  onChange={(e) => setOptions({ ...options, allowMeasures: e.target.checked })}
                  className="rounded border-slate-600"
                />
                Permitir medidas (mm)
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.allowPrint}
                  onChange={(e) => setOptions({ ...options, allowPrint: e.target.checked })}
                  className="rounded border-slate-600"
                />
                Permitir impressão
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.allowThumbnails}
                  onChange={(e) => setOptions({ ...options, allowThumbnails: e.target.checked })}
                  className="rounded border-slate-600"
                />
                Mostrar miniaturas
              </label>
            </div>

            <button
              disabled={isExporting || isPublishing || assembledPages.length === 0}
              onClick={handleExportHtml}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isExporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Gerando HTML ({progress?.current || 0}/{progress?.total || assembledPages.length})...
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  Baixar Arquivo HTML Único (.html)
                </>
              )}
            </button>
          </div>

          {/* 2. Publicar Online (Link /v/...html) */}
          <div className="bg-[#12131a] border border-emerald-500/30 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                <Globe className="w-4 h-4" />
                2. Publicar Online para o Cliente (/v/{slug || 'catalogo'}.html)
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block sm:col-span-2">
                <span className="text-xs text-slate-400">Nome do link (URL final)</span>
                <div className="mt-1 flex items-center bg-[#181a24] border border-slate-700 rounded-lg overflow-hidden">
                  <span className="px-2.5 text-xs text-slate-500 font-mono bg-[#14151c] py-1.5 border-r border-slate-700">
                    /v/
                  </span>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="catalogo-cliente"
                    className="flex-1 bg-transparent px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none"
                  />
                  <span className="px-2.5 text-xs text-slate-500 font-mono">.html</span>
                </div>
              </label>

              {!import.meta.env.VITE_SUPABASE_URL && (
                <>
                  <label className="block">
                    <span className="text-xs text-slate-400">Supabase Project URL</span>
                    <input
                      type="text"
                      value={supabaseUrl}
                      onChange={(e) => setSupabaseUrl(e.target.value)}
                      placeholder="https://xxxx.supabase.co"
                      className="mt-1 w-full bg-[#181a24] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-slate-400">Supabase Anon Key</span>
                    <input
                      type="password"
                      value={supabaseKey}
                      onChange={(e) => setSupabaseKey(e.target.value)}
                      placeholder="eyJhbGci..."
                      className="mt-1 w-full bg-[#181a24] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono"
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="text-xs text-slate-400">Nome do Bucket (público)</span>
                    <input
                      type="text"
                      value={bucketName}
                      onChange={(e) => setBucketName(e.target.value)}
                      placeholder="flipbooks"
                      className="mt-1 w-full bg-[#181a24] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono"
                    />
                  </label>
                </>
              )}
            </div>

            {publishError && (
              <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg p-2.5">
                {publishError}
              </p>
            )}

            {publishedUrl && (
              <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-xl p-3 space-y-2">
                <p className="text-xs font-semibold text-emerald-300">Link publicado com sucesso!</p>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={publishedUrl}
                    className="flex-1 bg-[#14151c] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono"
                  />
                  <button
                    onClick={handleCopyLink}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copiado!' : 'Copiar'}
                  </button>
                  <a
                    href={publishedUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Abrir
                  </a>
                </div>
              </div>
            )}

            <button
              disabled={isPublishing || isExporting || assembledPages.length === 0}
              onClick={handlePublishOnline}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isPublishing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Publicando online ({progress?.current || 0}/{progress?.total || assembledPages.length})...
                </>
              ) : (
                <>
                  <Globe className="w-4 h-4" />
                  Publicar Online e Gerar Link
                </>
              )}
            </button>
          </div>

          {/* Exportação PDF e Projeto */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              onClick={() => exportPdfDocument(assembledPages, assets, `${projectName}-final.pdf`)}
              disabled={assembledPages.length === 0}
              className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-[#222533] hover:bg-[#2b2f40] border border-slate-700 text-xs font-medium text-slate-200 cursor-pointer disabled:opacity-40"
            >
              <FileText className="w-4 h-4 text-emerald-400" />
              Exportar PDF Final (c/ cortes)
            </button>

            <button
              onClick={() =>
                exportProjectJson({
                  projectName,
                  assemblyMode,
                  coverInterpretation,
                  coverPages,
                  interiorPages,
                  settings,
                  assets,
                })
              }
              className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-[#222533] hover:bg-[#2b2f40] border border-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
            >
              <FolderDown className="w-4 h-4 text-amber-400" />
              Salvar Projeto (.primacor.json)
            </button>

            {coverPages.length > 0 && (
              <button
                onClick={() => exportPdfDocument(coverPages, assets, `${projectName}-capa.pdf`)}
                className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-[#191b24] hover:bg-[#222533] border border-blue-500/30 text-xs text-blue-300 cursor-pointer"
              >
                Exportar PDF só da Capa
              </button>
            )}

            {interiorPages.length > 0 && (
              <button
                onClick={() => exportPdfDocument(interiorPages, assets, `${projectName}-miolo.pdf`)}
                className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-[#191b24] hover:bg-[#222533] border border-purple-500/30 text-xs text-purple-300 cursor-pointer"
              >
                Exportar PDF só do Miolo
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
