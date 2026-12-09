export const config = {
  runtime: 'edge',
};

export default async function handler(req: Request) {
  const url = new URL(req.url);
  let slug = url.searchParams.get('slug') || '';
  slug = slug.replace(/[^a-zA-Z0-9._-]/g, '');
  if (!slug) {
    return new Response('Flipbook não informado.', { status: 400 });
  }
  if (!slug.endsWith('.html')) {
    slug = `${slug}.html`;
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const bucket = process.env.VITE_SUPABASE_BUCKET || 'flipbooks';

  if (!supabaseUrl) {
    return new Response('SUPABASE_URL não configurado nas variáveis de ambiente da Vercel.', {
      status: 500,
    });
  }

  const targetUrl = `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/public/${bucket}/${slug}`;
  const res = await fetch(targetUrl);

  if (!res.ok) {
    return new Response('Flipbook não encontrado.', { status: 404 });
  }

  const html = await res.text();
  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=60, s-maxage=300',
    },
  });
}
