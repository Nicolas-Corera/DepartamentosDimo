-- Intentos persistentes para los topes por IP (login del panel, TOTP, consulta, reseña).
-- Reemplaza los Map en memoria de dashboard/_lib/sesion.js y sitio/_lib/limite.js, que
-- en serverless se pierden entre instancias. Idempotente: se puede correr más de una vez.
--
-- La clave es "<accion>:<HMAC-SHA256 de la IP con IP_HASH_SECRET>": la IP en claro no se guarda.

create table if not exists public.intentos (
  id         uuid primary key default gen_random_uuid(),
  clave      text not null,
  accion     text not null check (accion in ('login', 'totp', 'consulta', 'resena')),
  creado_en  timestamptz not null default now()
);

create index if not exists intentos_clave_creado_idx on public.intentos (clave, creado_en);
create index if not exists intentos_creado_idx on public.intentos (creado_en);

-- RLS activo y sin políticas: solo entra service_role. Sin GRANT para el navegador.
alter table public.intentos enable row level security;
revoke all on table public.intentos from public, anon, authenticated;

-- Limpieza de filas viejas. La llama el helper de vez en cuando (sin cron).
create or replace function public.limpiar_intentos()
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  borradas integer;
begin
  delete from public.intentos where creado_en < now() - interval '24 hours';
  get diagnostics borradas = row_count;
  return borradas;
end;
$$;

comment on table public.intentos is
  'Intentos por IP hasheada para los topes de login, consulta y reseña. Solo service_role.';

revoke all on function public.limpiar_intentos() from public, anon, authenticated;
grant execute on function public.limpiar_intentos() to service_role;
