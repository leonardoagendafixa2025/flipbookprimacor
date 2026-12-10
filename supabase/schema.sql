-- Schema completo da Plataforma PRIMACOR GRÁFICA (Supabase Postgres)
-- Execute no SQL Editor do seu projeto Supabase para ativar persistência multi-usuário na nuvem.

create table if not exists public.clients (
  id text primary key,
  name text not null,
  contact_name text not null,
  email text not null,
  segment text,
  created_at timestamptz default now()
);

create table if not exists public.projects (
  id text primary key,
  code text not null,
  title text not null,
  client_id text references public.clients(id) on delete cascade,
  segment text not null check (segment in ('editorial', 'promocional')),
  material_type text not null,
  status text not null,
  responsible text not null,
  deadline date,
  specs jsonb not null default '{}'::jsonb,
  created_at timestamptz default now()
);

create table if not exists public.project_versions (
  id text primary key,
  project_id text references public.projects(id) on delete cascade,
  version_number integer not null,
  file_name text not null,
  file_size_kb integer not null,
  sha256_short text not null,
  public_url text,
  uploaded_by text not null,
  notes text,
  preflight jsonb,
  approvals jsonb not null default '{}'::jsonb,
  created_at timestamptz default now()
);

create table if not exists public.page_annotations (
  id text primary key,
  project_id text references public.projects(id) on delete cascade,
  version_id text references public.project_versions(id) on delete cascade,
  page_number integer not null,
  x_pct numeric not null,
  y_pct numeric not null,
  author_name text not null,
  author_role text not null check (author_role in ('admin', 'client')),
  comment text not null,
  status text not null default 'open',
  created_at timestamptz default now()
);

create table if not exists public.project_messages (
  id text primary key,
  project_id text references public.projects(id) on delete cascade,
  author_name text not null,
  author_role text not null check (author_role in ('admin', 'client')),
  text text not null,
  created_at timestamptz default now()
);

create table if not exists public.schedule_events (
  id text primary key,
  project_id text references public.projects(id) on delete cascade,
  title text not null,
  stage text not null,
  date date not null,
  done boolean not null default false
);

create table if not exists public.briefing_requests (
  id text primary key,
  client_id text references public.clients(id) on delete cascade,
  title text not null,
  segment text not null,
  material_type text not null,
  quantity integer not null,
  desired_deadline date,
  notes text,
  status text not null default 'new',
  created_at timestamptz default now()
);

-- Libera acesso via API (RLS) para a plataforma funcionar com a chave pública
alter table public.clients enable row level security;
alter table public.projects enable row level security;
alter table public.project_versions enable row level security;
alter table public.page_annotations enable row level security;
alter table public.project_messages enable row level security;
alter table public.schedule_events enable row level security;
alter table public.briefing_requests enable row level security;

create policy "all_clients" on public.clients for all to public using (true) with check (true);
create policy "all_projects" on public.projects for all to public using (true) with check (true);
create policy "all_versions" on public.project_versions for all to public using (true) with check (true);
create policy "all_annotations" on public.page_annotations for all to public using (true) with check (true);
create policy "all_messages" on public.project_messages for all to public using (true) with check (true);
create policy "all_schedule" on public.schedule_events for all to public using (true) with check (true);
create policy "all_briefings" on public.briefing_requests for all to public using (true) with check (true);
