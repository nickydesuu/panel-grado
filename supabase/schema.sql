-- Panel Grado · base de datos común en Supabase (se aplica con scripts/supabase-setup.cjs).
--
-- Cada fila lleva "userId" = el usuario de Supabase Auth dueño de esa fila, y la seguridad a nivel
-- de fila (RLS) hace que cada usuario SOLO pueda ver y cambiar lo suyo, aunque la clave pública
-- (anon) vaya dentro de la app.
--
-- "updatedAt" lo pone la app (para decidir qué cambio gana) y "syncedAt" lo pone el servidor en
-- cada escritura: la app pide "lo que ha cambiado desde la última vez" con syncedAt.
-- Los borrados se apuntan en "Deleted" para que los demás PC también borren.

create or replace function public.panel_touch_synced() returns trigger language plpgsql as $$
begin
  new."syncedAt" := clock_timestamp();
  return new;
end $$;

-- ---------------------------------------------------------------- tablas
create table if not exists public."User" (
  "id" uuid primary key references auth.users (id) on delete cascade,
  "displayName" text not null default '',
  "course" text not null default '',
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now(),
  "syncedAt" timestamptz not null default now()
);

create table if not exists public."UserSettings" (
  "userId" uuid primary key references auth.users (id) on delete cascade,
  "setupDone" boolean not null default false,
  "calendarUrl" text, "moodleUrl" text, "moodleUser" text,
  "moodlePassEnc" text,            -- siempre null: la contraseña de Moodle no sale de cada PC
  "moodleMode" text not null default 'auto',
  "syncEveryMin" integer not null default 60,
  "createFrom" timestamptz,
  "vaultPath" text,                -- siempre null: la carpeta de Obsidian es de cada PC
  "theme" text, "language" text not null default 'es', "timetable" text,
  "updatedAt" timestamptz not null default now(),
  "syncedAt" timestamptz not null default now()
);

create table if not exists public."Subject" (
  "id" text primary key,
  "userId" uuid not null references auth.users (id) on delete cascade,
  "code" text not null, "name" text not null, "teachers" text, "color" text not null,
  "hoursPerWeek" integer not null default 0, "moodleCourseId" integer,
  "active" boolean not null default true, "keywords" text not null default '',
  "vaultModule" text, "gradesVisible" boolean,
  "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now(),
  "syncedAt" timestamptz not null default now()
);

create table if not exists public."TaskType" (
  "id" text primary key,
  "userId" uuid not null references auth.users (id) on delete cascade,
  "name" text not null,
  "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now(),
  "syncedAt" timestamptz not null default now()
);

create table if not exists public."Task" (
  "id" text primary key,
  "userId" uuid not null references auth.users (id) on delete cascade,
  "title" text not null, "description" text,
  "type" text not null default 'assign', "status" text not null default 'PENDING',
  "progress" integer not null default 0, "attachment" text, "dueAt" timestamptz, "url" text,
  "source" text not null default 'MANUAL', "icalUid" text, "moodleId" text,
  "userEdited" boolean not null default false, "hidden" boolean not null default false,
  "manualStatus" boolean not null default false, "completedAt" timestamptz, "subjectId" text,
  "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now(),
  "syncedAt" timestamptz not null default now()
);

create table if not exists public."Note" (
  "id" text primary key,
  "userId" uuid not null references auth.users (id) on delete cascade,
  "title" text not null default '', "content" text not null default '',
  "pinned" boolean not null default false, "vaultPath" text, "subjectId" text,
  "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now(),
  "syncedAt" timestamptz not null default now()
);

create table if not exists public."Grade" (
  "id" text primary key,
  "userId" uuid not null references auth.users (id) on delete cascade,
  "subjectId" text, "courseId" integer not null, "itemId" integer not null,
  "module" text not null, "instance" integer not null, "cmid" integer, "name" text not null,
  "grade" text, "raw" double precision, "max" double precision, "min" double precision,
  "outOf10" double precision, "passed" boolean, "submitted" boolean not null default false,
  "submittedAt" timestamptz, "gradedAt" timestamptz, "feedback" text, "url" text,
  "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now(),
  "syncedAt" timestamptz not null default now()
);

create table if not exists public."Notification" (
  "id" text primary key,
  "userId" uuid not null references auth.users (id) on delete cascade,
  "source" text not null, "moodleId" integer, "kind" text not null, "title" text not null,
  "body" text, "url" text, "read" boolean not null default false,
  "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now(),
  "syncedAt" timestamptz not null default now()
);

create table if not exists public."ClassNote" (
  "id" text primary key,
  "userId" uuid not null references auth.users (id) on delete cascade,
  "text" text not null, "date" text,
  "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now(),
  "syncedAt" timestamptz not null default now()
);

create table if not exists public."UserFile" (
  "userId" uuid not null references auth.users (id) on delete cascade,
  "kind" text not null, "type" text not null, "data" bytea not null,
  "updatedAt" timestamptz not null default now(),
  "syncedAt" timestamptz not null default now(),
  primary key ("userId", "kind")
);

create table if not exists public."Deleted" (
  "userId" uuid not null references auth.users (id) on delete cascade,
  "tbl" text not null, "rowKey" text not null,
  "deletedAt" timestamptz not null default now(),
  "syncedAt" timestamptz not null default now(),
  primary key ("userId", "tbl", "rowKey")
);

-- ---------------------------------------------------------------- syncedAt + índices + RLS
do $$
declare t text;
begin
  foreach t in array array['User','UserSettings','Subject','TaskType','Task','Note','Grade','Notification','ClassNote','UserFile','Deleted'] loop
    execute format('drop trigger if exists panel_synced on public.%I', t);
    execute format('create trigger panel_synced before insert or update on public.%I for each row execute function public.panel_touch_synced()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists panel_own on public.%I', t);
    if t = 'User' then
      execute format('create policy panel_own on public.%I for all to authenticated using ("id" = auth.uid()) with check ("id" = auth.uid())', t);
      execute format('create index if not exists %I on public.%I ("syncedAt")', t || '_synced_idx', t);
    else
      execute format('create policy panel_own on public.%I for all to authenticated using ("userId" = auth.uid()) with check ("userId" = auth.uid())', t);
      execute format('create index if not exists %I on public.%I ("userId", "syncedAt")', t || '_user_synced_idx', t);
    end if;
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
