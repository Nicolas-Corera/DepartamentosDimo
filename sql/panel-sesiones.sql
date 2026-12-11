-- Sesiones revocables del panel y estado del anti-replay del TOTP.
-- Idempotente: se puede correr más de una vez. Aditivo: el login viejo (PANEL_CODIGO) lo ignora.

-- Una fila por sesión abierta. La cookie lleva el id firmado; si la fila no existe, está
-- revocada o venció, la sesión no sirve aunque la firma sea válida.
create table if not exists public.panel_sesiones (
  id         uuid primary key default gen_random_uuid(),
  creada_en  timestamptz not null default now(),
  vence_en   timestamptz not null,
  revocada   boolean not null default false,
  ip_hash    text
);

create index if not exists panel_sesiones_vence_idx on public.panel_sesiones (vence_en);

-- Una sola fila: el último paso TOTP (ventana de 30 s) ya usado. Un código solo sirve si
-- su paso es mayor; el UPDATE condicional es atómico, así que dos pedidos con el mismo
-- código no pasan los dos.
create table if not exists public.panel_totp_estado (
  id           smallint primary key check (id = 1),
  ultimo_paso  bigint not null default 0
);

insert into public.panel_totp_estado (id, ultimo_paso) values (1, 0)
on conflict (id) do nothing;

-- RLS activo y sin políticas: solo service_role. Sin GRANT para el navegador.
alter table public.panel_sesiones enable row level security;
alter table public.panel_totp_estado enable row level security;

revoke all on table public.panel_sesiones from public, anon, authenticated;
revoke all on table public.panel_totp_estado from public, anon, authenticated;

comment on table public.panel_sesiones is
  'Sesiones del panel de administración. Revocables. Solo service_role.';
comment on table public.panel_totp_estado is
  'Último paso TOTP usado (anti-replay). Una sola fila. Solo service_role.';
