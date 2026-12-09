export const config = {
  runtime: 'edge',
};

export default async function handler(req: Request) {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl =
    process.env.VITE_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    'https://ykyqcntkvffenkyncbka.supabase.co';
  const bucket = process.env.VITE_SUPABASE_BUCKET || 'flipbooks';

  if (!secretKey) {
    return new Response(
      JSON.stringify({ error: 'SUPABASE_SECRET_KEY não configurada na Vercel.' }),
      { status: 501, headers: { 'Content-Type': 'application/json' } }
    );
  }

  try {
    const body = (await req.json()) as { slug?: string; html?: string };
    const rawSlug = body.slug || `flipbook-${Date.now()}`;
    const cleanSlug =
      rawSlug
        .trim()
        .toLowerCase()
        .replace(/\.html$/i, '')
        .replace(/[^a-z0-9-_]/g, '-')
        .replace(/-+/g, '-') || `flipbook-${Date.now()}`;
    const objectName = `${cleanSlug}.html`;

    const endpoint = `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/${bucket}/${objectName}`;
    const headers: Record<string, string> = {
      apikey: secretKey,
      'Content-Type': 'text/html; charset=utf-8',
      'x-upsert': 'true',
    };
    if (secretKey.startsWith('eyJ')) {
      headers.Authorization = `Bearer ${secretKey}`;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: body.html || '',
    });

    if (!res.ok) {
      const txt = await res.text();
      return new Response(JSON.stringify({ error: txt }), {
        status: res.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ slug: objectName }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro interno ao publicar';
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
