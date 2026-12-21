-- Team Calanova · Registro Varadero — esquema de la versión operativa
-- Ejecutar una vez en Supabase > SQL Editor.
-- Datos ficticios. Acceso sin login (perfiles «¿Quién eres?»), por eso las políticas permiten
-- leer y escribir con la clave pública. Limitación conocida y documentada en la entrega.

create table if not exists public.trabajos (
  id          text primary key,
  barco       text not null,
  tarea       text not null,
  operario    text not null,
  dia         date not null,
  hora        text not null default '08:00',
  estado      text not null default 'pendiente',   -- pendiente | en curso | enviado | corregir
  inicio_real integer,                              -- minuto del día en que pulsó «Empezar»
  parte       jsonb,                                -- {ini, fin, mats:[{id|otro,n,u,q}], sinMat, aviso}
  validacion  text,                                 -- pend | ok | admin
  devolucion  jsonb,                                -- {motivo, txt}
  actualizado timestamptz not null default now()
);

create table if not exists public.resumenes (
  dia        date primary key,
  texto      jsonb not null,          -- {puntos:[...], atencion:[...]}
  modelo     text,
  generado   timestamptz not null default now()
);

create or replace function public.tocar() returns trigger language plpgsql as $$
begin new.actualizado = now(); return new; end $$;
drop trigger if exists trabajos_tocar on public.trabajos;
create trigger trabajos_tocar before update on public.trabajos for each row execute function public.tocar();

-- Exponer las tablas a la API (por si el proyecto se creó sin el acceso automático)
grant select, insert, update, delete on public.trabajos to anon, authenticated;
grant select on public.resumenes to anon, authenticated;
grant all on public.trabajos, public.resumenes to service_role;

alter table public.trabajos  enable row level security;
alter table public.resumenes enable row level security;

drop policy if exists "demo lectura"   on public.trabajos;
drop policy if exists "demo escritura" on public.trabajos;
create policy "demo lectura"   on public.trabajos for select to anon using (true);
create policy "demo escritura" on public.trabajos for all    to anon using (true) with check (true);

drop policy if exists "demo lectura" on public.resumenes;
create policy "demo lectura" on public.resumenes for select to anon using (true);
-- Los resúmenes solo los escribe la función de IA (clave de servicio), no el navegador.

-- Avisar a los móviles abiertos cuando cambie un trabajo (tiempo real)
do $$ begin
  alter publication supabase_realtime add table public.trabajos;
exception when duplicate_object then null; end $$;
