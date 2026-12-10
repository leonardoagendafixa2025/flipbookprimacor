import type {
  BriefingRequest,
  FileVersion,
  GraphicClient,
  GraphicProject,
  PageAnnotation,
  ProjectMessage,
  ScheduleEvent,
} from '../types/platform';

const SB_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://ykyqcntkvffenkyncbka.supabase.co';
const SB_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_vX5k38wS27f6lgWgLO4QAQ_sevyLgYH';
const SB_BUCKET = import.meta.env.VITE_SUPABASE_BUCKET || 'flipbooks';

function headers(extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: SB_KEY,
    'Content-Type': 'application/json',
    ...extra,
  };
}

export async function uploadProofPdfToSupabase(
  fileName: string,
  buffer: ArrayBuffer
): Promise<string | null> {
  try {
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '-');
    const path = `proofs/${Date.now()}-${safeName}`;
    const res = await fetch(`${SB_URL}/storage/v1/object/${SB_BUCKET}/${path}`, {
      method: 'POST',
      headers: {
        apikey: SB_KEY,
        'Content-Type': 'application/pdf',
        'x-upsert': 'true',
      },
      body: new Blob([buffer], { type: 'application/pdf' }),
    });
    if (!res.ok) return null;
    return `${SB_URL}/storage/v1/object/public/${SB_BUCKET}/${path}`;
  } catch {
    return null;
  }
}

export async function sbUpsert(table: string, row: Record<string, unknown>): Promise<void> {
  try {
    await fetch(`${SB_URL}/rest/v1/${table}`, {
      method: 'POST',
      headers: headers({ Prefer: 'resolution=merge-duplicates' }),
      body: JSON.stringify(row),
    });
  } catch {
    // Silencioso se offline ou tabela ainda não criada
  }
}

export async function sbUpdate(
  table: string,
  id: string,
  patch: Record<string, unknown>
): Promise<void> {
  try {
    await fetch(`${SB_URL}/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: headers(),
      body: JSON.stringify(patch),
    });
  } catch {
    // Silencioso
  }
}

export async function fetchPlatformFromSupabase(): Promise<{
  clients: GraphicClient[];
  projects: GraphicProject[];
  schedule: ScheduleEvent[];
  briefings: BriefingRequest[];
} | null> {
  try {
    const [cRes, pRes, vRes, aRes, mRes, sRes, bRes] = await Promise.all([
      fetch(`${SB_URL}/rest/v1/clients?select=*`, { headers: headers() }),
      fetch(`${SB_URL}/rest/v1/projects?select=*&order=created_at.desc`, { headers: headers() }),
      fetch(`${SB_URL}/rest/v1/project_versions?select=*&order=version_number.asc`, { headers: headers() }),
      fetch(`${SB_URL}/rest/v1/page_annotations?select=*&order=created_at.asc`, { headers: headers() }),
      fetch(`${SB_URL}/rest/v1/project_messages?select=*&order=created_at.asc`, { headers: headers() }),
      fetch(`${SB_URL}/rest/v1/schedule_events?select=*&order=date.asc`, { headers: headers() }),
      fetch(`${SB_URL}/rest/v1/briefing_requests?select=*&order=created_at.desc`, { headers: headers() }),
    ]);

    if (!cRes.ok || !pRes.ok) return null;

    const rawClients = (await cRes.json()) as Array<Record<string, unknown>>;
    const rawProjects = (await pRes.json()) as Array<Record<string, unknown>>;
    if (rawClients.length === 0 && rawProjects.length === 0) return null;

    const rawVersions = vRes.ok ? ((await vRes.json()) as Array<Record<string, unknown>>) : [];
    const rawAnnotations = aRes.ok ? ((await aRes.json()) as Array<Record<string, unknown>>) : [];
    const rawMessages = mRes.ok ? ((await mRes.json()) as Array<Record<string, unknown>>) : [];
    const rawSchedule = sRes.ok ? ((await sRes.json()) as Array<Record<string, unknown>>) : [];
    const rawBriefings = bRes.ok ? ((await bRes.json()) as Array<Record<string, unknown>>) : [];

    const clients: GraphicClient[] = rawClients.map((c) => ({
      id: String(c.id),
      name: String(c.name),
      contactName: String(c.contact_name || ''),
      email: String(c.email || ''),
      segment: String(c.segment || ''),
    }));

    const projects: GraphicProject[] = rawProjects.map((p) => {
      const pid = String(p.id);
      const versions: FileVersion[] = rawVersions
        .filter((v) => String(v.project_id) === pid)
        .map((v) => ({
          id: String(v.id),
          versionNumber: Number(v.version_number),
          fileName: String(v.file_name),
          fileSizeKb: Number(v.file_size_kb || 0),
          sha256Short: String(v.sha256_short || ''),
          publicUrl: v.public_url ? String(v.public_url) : undefined,
          uploadedBy: String(v.uploaded_by || ''),
          uploadedAt: String(v.created_at || ''),
          notes: String(v.notes || ''),
          preflight: (v.preflight as FileVersion['preflight']) || undefined,
          approvals: (v.approvals as FileVersion['approvals']) || {
            content: { status: 'pending' },
            visual: { status: 'pending' },
            production: { status: 'pending' },
          },
        }));

      const annotations: PageAnnotation[] = rawAnnotations
        .filter((a) => String(a.project_id) === pid)
        .map((a) => ({
          id: String(a.id),
          versionId: String(a.version_id),
          pageNumber: Number(a.page_number),
          xPct: Number(a.x_pct),
          yPct: Number(a.y_pct),
          authorName: String(a.author_name),
          authorRole: (a.author_role as 'admin' | 'client') || 'client',
          comment: String(a.comment),
          createdAt: String(a.created_at || ''),
          status: (a.status as 'open' | 'resolved') || 'open',
        }));

      const messages: ProjectMessage[] = rawMessages
        .filter((m) => String(m.project_id) === pid)
        .map((m) => ({
          id: String(m.id),
          authorName: String(m.author_name),
          authorRole: (m.author_role as 'admin' | 'client') || 'client',
          text: String(m.text),
          createdAt: String(m.created_at || ''),
        }));

      return {
        id: pid,
        code: String(p.code),
        title: String(p.title),
        clientId: String(p.client_id),
        segment: (p.segment as 'editorial' | 'promocional') || 'editorial',
        materialType: (p.material_type as GraphicProject['materialType']) || 'Catálogo',
        status: (p.status as GraphicProject['status']) || 'prepress',
        responsible: String(p.responsible || ''),
        deadline: String(p.deadline || ''),
        specs: (p.specs as GraphicProject['specs']) || {
          formatMm: '',
          paper: '',
          finishing: '',
          quantity: 0,
        },
        versions,
        annotations,
        messages,
        createdAt: String(p.created_at || ''),
      };
    });

    const schedule: ScheduleEvent[] = rawSchedule.map((ev) => ({
      id: String(ev.id),
      projectId: String(ev.project_id),
      title: String(ev.title),
      stage: ev.stage as ScheduleEvent['stage'],
      date: String(ev.date),
      done: Boolean(ev.done),
    }));

    const briefings: BriefingRequest[] = rawBriefings.map((b) => ({
      id: String(b.id),
      clientId: String(b.client_id),
      title: String(b.title),
      segment: (b.segment as 'editorial' | 'promocional') || 'promocional',
      materialType: (b.material_type as BriefingRequest['materialType']) || 'Folder',
      quantity: Number(b.quantity || 0),
      desiredDeadline: String(b.desired_deadline || ''),
      notes: String(b.notes || ''),
      createdAt: String(b.created_at || ''),
      status: (b.status as BriefingRequest['status']) || 'new',
    }));

    return { clients, projects, schedule, briefings };
  } catch {
    return null;
  }
}
