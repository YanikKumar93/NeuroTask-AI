create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1))
  )
  on conflict (id) do update set email = excluded.email, updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert or update on auth.users
  for each row execute procedure public.handle_new_user();

create table if not exists public.projects (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create table if not exists public.categories (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create table if not exists public.goals (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  target_date date,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create table if not exists public.goal_milestones (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  goal_id text not null,
  title text not null,
  due_date date,
  completed_at timestamptz,
  payload jsonb not null,
  foreign key (user_id, goal_id) references public.goals(user_id, id) on delete cascade,
  unique (user_id, id)
);

create table if not exists public.tasks (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  status text not null,
  priority text not null,
  category_id text,
  project_id text,
  goal_id text,
  start_date date,
  planned_date date,
  deadline_date date,
  estimated_duration_minutes integer,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, category_id) references public.categories(user_id, id) on delete set null (category_id),
  foreign key (user_id, project_id) references public.projects(user_id, id) on delete set null (project_id),
  foreign key (user_id, goal_id) references public.goals(user_id, id) on delete set null (goal_id),
  unique (user_id, id),
  check (estimated_duration_minutes is null or estimated_duration_minutes >= 0)
);

create table if not exists public.task_dependencies (
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id text not null,
  depends_on_task_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, task_id, depends_on_task_id),
  foreign key (user_id, task_id) references public.tasks(user_id, id) on delete cascade,
  foreign key (user_id, depends_on_task_id) references public.tasks(user_id, id) on delete cascade,
  check (task_id <> depends_on_task_id)
);

create table if not exists public.schedules (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  schedule_date date not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  unique (user_id, schedule_date),
  unique (user_id, id)
);

create table if not exists public.schedule_sessions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  schedule_id text not null,
  task_id text not null,
  scheduled_date date not null,
  payload jsonb not null,
  foreign key (user_id, schedule_id) references public.schedules(user_id, id) on delete cascade,
  foreign key (user_id, task_id) references public.tasks(user_id, id) on delete cascade,
  unique (user_id, id)
);

create table if not exists public.daily_productivity_records (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  record_date date not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  unique (user_id, record_date),
  unique (user_id, id)
);

create table if not exists public.focus_sessions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id text,
  project_id text,
  started_at timestamptz not null,
  completed_at timestamptz not null,
  duration_minutes integer not null check (duration_minutes > 0),
  payload jsonb not null,
  foreign key (user_id, task_id) references public.tasks(user_id, id) on delete set null (task_id),
  foreign key (user_id, project_id) references public.projects(user_id, id) on delete set null (project_id),
  unique (user_id, id)
);

create table if not exists public.user_preferences (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.notifications (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id text,
  dedupe_key text,
  notification_type text,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  unique (user_id, id)
);

create table if not exists public.history_events (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  entity_type text not null,
  entity_id text not null,
  event_type text not null,
  occurred_at timestamptz not null,
  payload jsonb not null,
  unique (user_id, id)
);

create table if not exists public.ai_interactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  model text,
  input_summary text,
  result jsonb,
  created_at timestamptz not null default now()
);

create index if not exists tasks_user_deadline_idx on public.tasks(user_id, deadline_date);
create index if not exists tasks_user_planned_idx on public.tasks(user_id, planned_date);
create index if not exists tasks_user_status_idx on public.tasks(user_id, status);
create index if not exists focus_sessions_user_completed_idx on public.focus_sessions(user_id, completed_at desc);
create index if not exists history_events_user_occurred_idx on public.history_events(user_id, occurred_at desc);
create index if not exists notifications_user_created_idx on public.notifications(user_id, created_at desc);
create index if not exists ai_interactions_user_created_idx on public.ai_interactions(user_id, created_at desc);

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'profiles', 'projects', 'categories', 'goals', 'goal_milestones', 'tasks',
    'task_dependencies', 'schedules', 'schedule_sessions', 'daily_productivity_records',
    'focus_sessions', 'user_preferences', 'notifications', 'history_events', 'ai_interactions'
  ]
  loop
    execute format('alter table public.%I enable row level security', table_name);
    if table_name = 'profiles' then
      execute 'drop policy if exists "users manage own profile" on public.profiles';
      execute 'create policy "users manage own profile" on public.profiles for all using (id = auth.uid()) with check (id = auth.uid())';
    else
      execute format('drop policy if exists "users manage own rows" on public.%I', table_name);
      execute format('create policy "users manage own rows" on public.%I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', table_name);
    end if;
  end loop;
end;
$$;

grant select, insert, update, delete on all tables in schema public to authenticated;
