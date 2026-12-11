import crypto from "node:crypto";
import { leerConfig, HORAS_DE_SESION } from "./env.js";
import { ErrorVisible } from "./http.js";
import { seleccionar, insertar, actualizar, borrar } from "./supabase.js";
import { verificarTotp } from "./totp.js";
import { contarIntentos, registrarIntento, hashDeIp } from "./intentos.js";

const COOKIE = "panel_sesion";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MAX_FALLOS_POR_IP = 5;
export const VENTANA_FALLOS_MS = 15 * 60 * 1000;
const ALERTA_FALLOS_GLOBALES = 20;
const DIAS_PARA_PURGAR_SESIONES = 7;

function firmar(datos, secreto) {
  return crypto.createHmac("sha256", secreto).update(datos).digest("base64url");
}

function igualesEnTiempoConstante(a, b) {
  const ha = crypto.createHash("sha256").update(String(a ?? "")).digest();
  const hb = crypto.createHash("sha256").update(String(b ?? "")).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function passwordEsCorrecta(recibida) {
  const { password } = leerConfig();
  return igualesEnTiempoConstante(recibida, password);
}

// Devuelve el paso TOTP al que corresponde el código, o null.
export function pasoTotpValido(codigo) {
  const { totpSecreto } = leerConfig();
  return verificarTotp(totpSecreto, codigo);
}

// Marca el paso como usado. El UPDATE condicional es atómico: si otro pedido ya usó este
// paso (o uno posterior), no actualiza ninguna fila y el código se rechaza.
export async function consumirPasoTotp(paso) {
  const filas = await actualizar("panel_totp_estado", `id=eq.1&ultimo_paso=lt.${paso}`, {
    ultimo_paso: paso,
  });
  return Array.isArray(filas) && filas.length > 0;
}

export async function abrirSesion(req, res) {
  const { secreto, entorno } = leerConfig();

  const vence = Date.now() + HORAS_DE_SESION * 60 * 60 * 1000;
  const filas = await insertar("panel_sesiones", {
    vence_en: new Date(vence).toISOString(),
    ip_hash: hashDeIp(req),
  });
  const sid = filas?.[0]?.id;
  if (!sid) throw new Error("No se pudo crear la sesión del panel en la base.");

  const payload = Buffer.from(JSON.stringify({ sid, exp: vence })).toString("base64url");
  const valor = `${payload}.${firmar(payload, secreto)}`;

  const partes = [
    `${COOKIE}=${valor}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${HORAS_DE_SESION * 60 * 60}`,
  ];
  if (entorno !== "development") partes.push("Secure");

  res.setHeader("Set-Cookie", partes.join("; "));

  purgarSesionesViejas();
  return vence;
}

function purgarSesionesViejas() {
  const limite = new Date(Date.now() - DIAS_PARA_PURGAR_SESIONES * 24 * 60 * 60 * 1000);
  borrar("panel_sesiones", `vence_en=lt.${encodeURIComponent(limite.toISOString())}`).catch(
    (error) => console.warn("[sesion] no se pudieron purgar sesiones viejas:", error.message),
  );
}

function leerCookie(req, nombre) {
  const crudo = req.headers?.cookie || "";
  for (const parte of crudo.split(";")) {
    const i = parte.indexOf("=");
    if (i === -1) continue;
    if (parte.slice(0, i).trim() === nombre) return parte.slice(i + 1).trim();
  }
  return null;
}

// Verifica firma y vencimiento de la cookie. No consulta la base.
function leerSesionFirmada(req) {
  const valor = leerCookie(req, COOKIE);
  if (!valor) return null;

  const punto = valor.lastIndexOf(".");
  if (punto === -1) return null;

  const payload = valor.slice(0, punto);
  const firma = valor.slice(punto + 1);

  const { secreto } = leerConfig();
  const a = Buffer.from(firma);
  const b = Buffer.from(firmar(payload, secreto));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const { sid, exp } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof exp !== "number" || Date.now() >= exp) return null;
    if (typeof sid !== "string" || !UUID.test(sid)) return null;
    return { sid, exp };
  } catch {
    return null;
  }
}

export async function haySesion(req) {
  const sesion = leerSesionFirmada(req);
  if (!sesion) return false;

  const ahora = encodeURIComponent(new Date().toISOString());
  const filas = await seleccionar(
    "panel_sesiones",
    `select=id&id=eq.${sesion.sid}&revocada=eq.false&vence_en=gt.${ahora}`,
  );
  return Array.isArray(filas) && filas.length === 1;
}

export async function exigirSesion(req) {
  if (!(await haySesion(req))) {
    throw new ErrorVisible(401, "Tu sesión venció. Volvé a entrar.", "sin_sesion");
  }
}

export async function cerrarSesion(req, res) {
  const sesion = leerSesionFirmada(req);
  if (sesion) {
    await actualizar("panel_sesiones", `id=eq.${sesion.sid}`, { revocada: true });
  }
  res.setHeader("Set-Cookie", `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`);
}

export async function estaBloqueado(req) {
  const fallos = await contarIntentos(req, "login", VENTANA_FALLOS_MS, MAX_FALLOS_POR_IP);
  return fallos >= MAX_FALLOS_POR_IP;
}

export function registrarIntentoFallido(req) {
  return registrarIntento(req, "login");
}

// Solo avisa en el log: bloquear a todos por una oleada dejaría afuera al dueño.
export async function avisarSiHayOleadaDeFallos() {
  try {
    const desde = encodeURIComponent(new Date(Date.now() - 60 * 60 * 1000).toISOString());
    const filas = await seleccionar(
      "intentos",
      `select=id&accion=eq.login&creado_en=gte.${desde}&limit=${ALERTA_FALLOS_GLOBALES}`,
    );
    if ((filas?.length || 0) >= ALERTA_FALLOS_GLOBALES) {
      console.warn(
        `[login] ALERTA: ${ALERTA_FALLOS_GLOBALES} o más intentos fallidos en la última hora (todas las IP).`,
      );
    }
  } catch (error) {
    console.warn("[login] no se pudo contar la oleada de fallos:", error.message);
  }
}
