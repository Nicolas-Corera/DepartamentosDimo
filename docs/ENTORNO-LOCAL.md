# Entorno local: cómo reconstruir los `.env`

Cada app lee **su propio** `apps/<app>/.env` (`npm run dev` usa `node --env-file=.env`). Los `.env` están en el `.gitignore`: si se pierden, no hay copia en el repo y hay que rearmarlos con esta guía.

La raíz tiene un `.env` aparte con dos tokens de gestión (Vercel y Supabase Management API). Sirven solo para armar los de las apps; no los lee ninguna app.

## Pasos

1. Copiar la plantilla en cada app:
   ```powershell
   Copy-Item apps\sitio\.env.example apps\sitio\.env
   Copy-Item apps\pago\.env.example apps\pago\.env
   Copy-Item apps\dashboard\.env.example apps\dashboard\.env
   ```
2. Completar cada variable según su origen:

| Variable | Apps | Origen |
| --- | --- | --- |
| `SUPABASE_URL` | las 3 | `https://aiytevmxalwwbxxbgtwe.supabase.co` |
| `SUPABASE_ANON_KEY` | sitio | Supabase → Project Settings → API (o Management API `GET /v1/projects/{id}/api-keys`). Es pública. |
| `SUPABASE_SERVICE_ROLE_KEY` | las 3 | Misma fuente. **Secreta: saltea RLS y apunta a la base real.** |
| `WHATSAPP_CONTACTO`, `MAIL_DE_CONTACTO`, `DUENOS_EMAILS` | las 3 | Variables `plain` de cada proyecto en Vercel |
| `MP_STATEMENT_DESCRIPTOR`, `CONFIRMAR_RESERVA_AL_APROBAR` | pago | Variables de Vercel (`encrypted`, legibles con el token) |
| `SITIO_URL`, `PAGO_URL`, `PANEL_URL` | las 3 | En local: `http://localhost:8000`, `:3000`, `:3100` |
| `PANEL_SESION_SECRET`, `PANEL_CODIGO` | dashboard | **Valores nuevos, distintos a producción** (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |
| `MP_PUBLIC_KEY`, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` | pago, dashboard | Credenciales de **PRUEBA** (`TEST-…`) del panel de MercadoPago. Nunca las de producción. |
| `RESEND_API_KEY` | las 3 | Vacía = mails desactivados. O una key nueva de solo envío. |

No hay que cargar `PRECIO_*`, `PORCENTAJE_A_COBRAR`, `MP_MAX_CUOTAS` ni `TASA_LIMPIEZA_ARS`: el código ya no las lee (viven en tablas de Supabase).

3. Instalar dependencias de `pago` (las otras dos apps no tienen):
   ```powershell
   cd apps\pago; npm ci
   ```
4. Verificar:
   ```powershell
   npm --prefix apps/sitio run env:check
   npm --prefix apps/dashboard run env:check
   npm --prefix apps/pago run env:check
   ```
   Después `npm run dev`, `npm run dev:pago` y `npm run dev:dashboard` desde la raíz.

## Qué no anda sin credenciales

- **`pago` sin `MP_PUBLIC_KEY` / `MP_ACCESS_TOKEN`:** `leerConfig()` falla, así que ninguna ruta responde (`/api/reserva` da `500` con `codigo: config`). Hacen falta las `TEST-…`.
- **`dashboard` sin `MP_ACCESS_TOKEN`:** todo anda salvo las devoluciones.
- **Sin `RESEND_API_KEY`:** todo anda, no se mandan mails (queda en el log).

## Cuidado

Los `.env` locales usan la `service_role` de **producción**: cualquier escritura desde local pega en la base real. Las credenciales de MercadoPago, en cambio, tienen que ser de prueba.
