# Prompt para otra sesión de Claude Code: endurecimiento de seguridad

> Copiá todo lo que está debajo de la línea y pegalo como primer mensaje de la nueva sesión.

---

Sos mi asistente para endurecer la seguridad de **Departamentos Dimo** (repo en `C:\Users\nicol\Documents\DepartamentosDimo`). Hablame en español rioplatense, corto y directo.

## Reglas de trabajo (obligatorias)

1. **Un paso por vez, con mi aprobación.** Antes de cada paso me explicás qué vas a hacer y esperás mi "dale". No encadenes pasos. Al terminar cada paso me decís qué quedó hecho y cómo lo verifiqué.
2. **Nada irreversible sin preguntar:** no hagas commit, push, deploy, ni cambios en producción (Supabase, Vercel, variables de entorno, firewall) sin mi OK explícito para ese cambio puntual.
3. **Flujo de git:** una rama por tema (`feature/...` o `fix/...`) desde `main`, y PR. Hay un hook `pre-commit` que escanea secretos (`tools/buscar-secretos.mjs`): no lo saltees.
4. **Secretos:** jamás imprimas, loguees ni commitees valores de claves. Si necesitás una credencial, pedímela. El archivo `.env` de la raíz tiene dos tokens (Vercel y Supabase Management API) que yo autorizo a leer **solo** para las consultas de este plan; leelos sin mostrarlos y no los copies a ningún otro archivo. El token de Vercel vence el 2026-12-18. **No borres esas dos líneas del `.env` de la raíz**: las vamos a seguir usando durante todo el plan.
5. **Verificá contra producción real**, no solo leyendo código: probá los endpoints con `curl` desde afuera. Tampoco hagas pruebas que escriban datos falsos en producción sin avisarme (las pruebas de bloqueo de login las hacemos con cuidado, porque si me bloqueo a mí mismo no entro al panel).
6. Si algo del plan choca con lo que encuentres en el código, frená y preguntame.
7. Seguí las convenciones del repo: código y comentarios en español, SQL nuevo en `sql/` (un archivo por cambio, idempotente con `IF NOT EXISTS`), y documentá cada cambio en `docs/SEGURIDAD.md` (sección nueva, mismo estilo que las partes A–E).

## Contexto del proyecto

Monorepo con tres apps en Vercel, JS plano más funciones serverless en `api/`, sin framework:

| App | Carpeta | Proyecto Vercel | Dominio |
| --- | --- | --- | --- |
| Sitio | `apps/sitio` | `departamentosdimoweb` | departamentosdimo.com.ar |
| Checkout | `apps/pago` | `departamentosdimopagoweb` | pago.departamentosdimo.com.ar |
| Panel | `apps/dashboard` | `dashboarddepartamentosdimo` | dash.departamentosdimo.com.ar |

- Equipo Vercel: `team_bXLQdqmJx2rOKJFmgrDYia5I` (`departamentos-dimo`).
- Supabase: proyecto `aiytevmxalwwbxxbgtwe` (us-west-2). Las apps hablan con la REST API usando `SUPABASE_SERVICE_ROLE_KEY` (helper `apps/*/api/_lib/supabase.js`). Todas las tablas tienen RLS activo sin políticas (solo entra `service_role`), y un event trigger `ensure_rls` activa RLS en tablas nuevas. Podés correr SQL por la Management API (`POST https://api.supabase.com/v1/projects/aiytevmxalwwbxxbgtwe/database/query`) con el token del `.env`, **solo con mi aprobación** y mostrándome el SQL antes.
- Panel: login actual en `apps/dashboard/api/login.js` y `apps/dashboard/api/_lib/sesion.js`. Código fijo de 6 dígitos en la variable `PANEL_CODIGO` (Vercel, sensitive), cookie `panel_sesion` firmada con HMAC (`PANEL_SESION_SECRET`), 12 h de duración (`HORAS_DE_SESION` en `_lib/env.js`), contador de intentos **en memoria** (se pierde entre instancias serverless). Las rutas protegidas llaman `exigirSesion(req)` como primera línea. Desde el panel se pueden hacer **devoluciones de plata** por MercadoPago, por eso es la pieza crítica.
- Hay auditorías previas documentadas en `docs/SEGURIDAD.md`. Leelo antes de empezar.

## Resultado de la auditoría que origina este plan

Riesgo alto: login del panel débil (6 dígitos, rate limit en memoria, sesión sin revocación, sin segundo factor). Riesgos medios: formularios públicos sin freno real, Firewall de Vercel sin reglas, `unsafe-inline` en la CSP del checkout, scripts de CDN sin SRI, `/api/reserva` devuelve el email completo.

## Decisiones ya tomadas (no las re-discutas)

- Segundo factor del panel: **TOTP con Google Authenticator**.
- **No** se usa Cloudflare Turnstile ni ningún captcha.
- Los formularios se protegen con **honeypot** y **tope por IP persistente en Supabase**.
- Se hace el Firewall de Vercel, la CSP del checkout, el SRI y el enmascarado de email.
- **Fuera de alcance** (no lo toques salvo que yo lo pida): separar Preview/Producción, backups de Supabase, claves nuevas de Supabase, `REVOKE` de permisos en `reviews`, MFA de la cuenta de Vercel, CORS.

## Plan, en este orden

### Paso 0 — Reconstruir los `.env` locales (perdí archivos y no puedo levantar los servidores)

Cada app lee **su propio** `apps/<app>/.env` (`npm run dev` usa `node --env-file=.env`), y hoy no los tengo. En la raíz solo existe `.env` con los dos tokens de gestión (Vercel y Supabase): ese **se queda como está**, no lo toques ni lo borres. Cada app tiene su `.env.example` con la lista completa y explicada: usalo como plantilla.

Para `apps/sitio`, `apps/pago` y `apps/dashboard`:

1. Copiá `.env.example` a `.env` en cada carpeta (verificá que `.env` siga en `.gitignore`, y que `git status` no los muestre).
2. Completá por categoría, **mostrándome primero qué vas a completar y de dónde sale cada valor**:
   - **No secretas, se leen de Vercel** (variables `plain`/`encrypted` del proyecto correspondiente, con el token del `.env` raíz): `WHATSAPP_CONTACTO`, `MAIL_DE_CONTACTO`, `DUENOS_EMAILS`, `SITIO_URL`, `PAGO_URL`, `PANEL_URL`, `PRECIO_*`, `CONFIRMAR_RESERVA_AL_APROBAR`, `MP_MAX_CUOTAS`, `MP_STATEMENT_DESCRIPTOR`, `PORCENTAJE_A_COBRAR`, `TASA_LIMPIEZA_ARS`. Para el entorno local, cambiá las URLs a las de `localhost` si el dev-server lo necesita.
   - **`SUPABASE_URL`**: es `https://aiytevmxalwwbxxbgtwe.supabase.co` (en Vercel está como `sensitive`, no se puede leer de ahí, pero se deduce del id del proyecto).
   - **`SUPABASE_ANON_KEY` / publishable key** (solo sitio): es pública. Se puede obtener con la Management API de Supabase (`/v1/projects/{id}/api-keys`).
   - **`SUPABASE_SERVICE_ROLE_KEY`**: es un secreto de producción y **saltea RLS**. Los `.env` locales apuntarían a la base real, así que **preguntame antes** cómo lo resolvemos: (a) traerla con la Management API y ponerla solo en los `.env` locales, o (b) que la pegue yo a mano. No la imprimas en pantalla en ningún caso.
   - **MercadoPago** (`MP_PUBLIC_KEY`, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`): Vercel no deja leerlas (son `sensitive`). Para local lo correcto es usar **credenciales de PRUEBA (`TEST-...`)**, que las saco yo del panel de MercadoPago y te las paso. No uses las de producción en local. Mientras tanto dejalas vacías y decime qué parte del checkout no va a andar.
   - **`RESEND_API_KEY`**: tampoco se puede leer. Dejala vacía (los mails quedan deshabilitados, y el código lo soporta) o pasame una key nueva de solo envío. Decime cuál preferís que haga yo.
   - **Panel** (`PANEL_SESION_SECRET`, `PANEL_CODIGO`/contraseña, TOTP): generá valores **nuevos y distintos a los de producción** (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). Los valores de producción nunca se copian a local.
3. Verificá que cada servidor levante: `npm run dev`, `npm run dev:pago` y `npm run dev:dashboard` desde la raíz. Mostrame el arranque (el dev-server imprime qué variables cargó, sin valores) y probá con `curl` una ruta de cada app. Decime qué quedó sin funcionar y por qué (por ejemplo, pagos sin credenciales de prueba).
4. Dejá actualizado cada `.env.example` si falta alguna variable que el código sí usa (comparalo con `apps/*/api/_lib/env.js`), y anotá en `docs/` cómo se reconstruyen los `.env`, para que no vuelva a pasar si se pierden de nuevo.

### Paso 1 — Tabla de intentos persistente (base de todo)

- SQL nuevo `sql/rate-limit-persistente.sql`: tabla `intentos` con `clave` (texto: acción + hash de IP), `accion` (`login`, `consulta`, `resena`, `totp`), `creado_en timestamptz default now()`, índice por `(clave, creado_en)`. RLS activo sin políticas, sin `GRANT` a `anon`/`authenticated`. Guardá **hash** de la IP (sha256 con un secreto), no la IP en claro.
- Función de limpieza de filas con más de 24 h (puede ser un `DELETE` que corre de oportunidad dentro de la función, sin cron).
- Helper compartido (una versión por app, como ya hace el repo con `_lib/`) con `registrarIntento(req, accion)`, `contarIntentos(req, accion, ventanaMs)` y `exigirCupo(req, accion, {max, ventanaMs})`. La IP sale del header `x-forwarded-for` (primer valor), como hoy.
- Mostrame el SQL y esperá mi OK antes de aplicarlo.

### Paso 2 — Login del panel: tope persistente + contraseña + TOTP + sesiones revocables

Implementar en `apps/dashboard`, en una rama aparte:

1. **Tope persistente** en `/api/login`: 5 fallos en 15 min por IP bloquean esa IP; 20 fallos globales en 1 h bloquean el login para todos por 15 min (con mensaje claro). Reemplaza el `Map` en memoria de `_lib/sesion.js`.
2. **Primer factor:** reemplazar el código de 6 dígitos por una **contraseña larga** (mínimo 12 caracteres) en una variable nueva (por ejemplo `PANEL_PASSWORD`, sensitive). Compará en tiempo constante, como hoy. Actualizá el formulario de `login_panel.html` / `login.js` (hoy tiene 6 casilleros numéricos).
3. **Segundo factor TOTP (RFC 6238)** implementado con `node:crypto`, **sin dependencias nuevas**: SHA-1, 6 dígitos, paso de 30 s, ventana de ±1 paso. El secreto va en `PANEL_TOTP_SECRET` (sensitive, base32). Guardá el último paso usado para impedir reutilizar el mismo código (anti-replay). Los intentos fallidos de TOTP cuentan para el tope.
4. **Alta del TOTP:** un script local (`tools/generar-totp.mjs`) que genere el secreto y muestre la URI `otpauth://` para escanear con Google Authenticator. Yo cargo el secreto en Vercel a mano; vos nunca lo guardás en un archivo del repo.
5. **Sesiones revocables:** tabla `panel_sesiones` (`id uuid`, `creada_en`, `vence_en`, `revocada boolean`, `ip_hash`). La cookie lleva el id de sesión firmado. `exigirSesion` verifica firma, vencimiento **y** que la fila exista y no esté revocada. `DELETE /api/sesion` (cerrar sesión) marca la fila como revocada. Bajá `HORAS_DE_SESION` de 12 a **6**.
6. Mantené el comportamiento actual: 500 ms de demora al fallar, cookie `HttpOnly; SameSite=Strict; Secure`, mensajes de error genéricos.
7. **Antes de deployar**, coordiná conmigo: yo tengo que crear las variables nuevas en Vercel y escanear el QR. Dejá un plan de vuelta atrás (la rama anterior sigue funcionando con `PANEL_CODIGO`) para no quedarme afuera del panel. Probá con una cookie falsa, una expirada, una revocada, un TOTP repetido y un TOTP vencido.

### Paso 3 — Formularios públicos (`apps/sitio`)

- **Honeypot** en los formularios de consulta y de reseña: un campo oculto (fuera de pantalla con CSS, `tabindex="-1"`, `autocomplete="off"`, nombre poco sospechoso). Si llega con valor, la API responde `200` con el mismo cuerpo de éxito pero **no escribe en la base ni manda mail**. Registrá el evento en el log.
- Reemplazar el tope por IP en memoria de `apps/sitio/api/_lib/limite.js` por el helper persistente del paso 1. Mantené los topes actuales (5 consultas y 3 reseñas por hora por IP; global 20 y 15) y revisá si el global conviene subirlo, proponiéndome un valor.
- Mantené el comportamiento actual si Supabase falla al contar: que no bloquee a un cliente legítimo (fail-open), pero logueándolo.

### Paso 4 — Firewall de Vercel (los tres proyectos)

Con la API de Vercel o la web, **proponiéndome primero cada regla**:

- Rate limit en `/api/*`: 60 pedidos por minuto por IP.
- Rate limit estricto: `/api/login` (10 por minuto), `/api/consulta` y `/api/resena` (5 por minuto).
- Activar bot protection y OWASP si mi plan lo permite (verificá y decime si no).
- Probá cada regla desde afuera sin pasarte de los límites contra producción.

### Paso 5 — CSP del checkout sin `unsafe-inline` (`apps/pago`)

- Inventariá los `<script>` y `style` en línea de `apps/pago/index.html` y lo que inyecta el SDK de MercadoPago.
- Mové los scripts propios a archivos `.js`. Quitá `'unsafe-inline'` de `script-src` en `apps/pago/vercel.json`. Si el SDK exige algo en línea, usá hash o nonce, no lo vuelvas a abrir.
- **Hacelo en una rama y probalo en un deploy de Preview** con un pago de prueba antes de pasar a producción: si la CSP bloquea algo legítimo, el cobro se rompe. Revisá la consola del navegador en busca de violaciones de CSP.

### Paso 6 — SRI y dependencias externas

- Scripts propios de terceros que sí se pueden fijar: `gsap` (cdnjs, `apps/dashboard/index.html`, `login_panel.html`, `apps/pago/index.html`) y `@supabase/supabase-js@2` (jsdelivr, `apps/sitio/index.html`; fijá una versión exacta). Revisá también Leaflet en `unpkg` si se usa.
- Para cada uno: versión exacta + `integrity="sha384-..."` + `crossorigin="anonymous"`. Calculá el hash tú mismo descargando el archivo, no copiándolo de una página. Considerá, y proponeme, **servirlos desde el propio repo** como alternativa más robusta.
- El SDK de MercadoPago (`sdk.mercadopago.com/js/v2`) **no admite SRI**: dejalo como está.

### Paso 7 — Enmascarar datos en `/api/reserva` (`apps/pago`)

- En `apps/pago/api/reserva.js`, devolver el email enmascarado (por ejemplo `ni****@gmail.com`) en lugar del completo, igual que se hace con el DNI.
- Revisá que el front (`pago.js`) no dependa del email completo. El pago sigue usando el email de la reserva del lado del servidor. Sacá de la respuesta cualquier campo que la pantalla no use.

### Paso 8 — Cierre

- Documentar todo en `docs/SEGURIDAD.md` (Parte F: endurecimiento), con qué se probó y qué resultado dio cada prueba, en el mismo estilo de las partes anteriores.
- Releer los cambios completos y decirme si queda algo sin cubrir.
- Recordarme revocar el token de Vercel ("Claude token manual", vence 2026-12-18) y el de Supabase (Account → Access Tokens), y que **cuando termine todo el plan** decida si quiere sacar esas dos líneas del `.env` raíz (mientras dure el plan se quedan).

Empezá por el **Paso 0** (así puedo levantar los servidores). Antes, leé `docs/SEGURIDAD.md`, `apps/dashboard/api/login.js`, `apps/dashboard/api/_lib/sesion.js` y `apps/sitio/api/_lib/limite.js`. Después proponeme el detalle del Paso 0 y esperá mi aprobación.
