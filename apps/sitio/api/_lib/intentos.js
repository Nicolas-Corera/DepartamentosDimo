import crypto from "node:crypto";
import { ErrorDeConfig } from "./env.js";
import { ErrorVisible } from "./http.js";
import { seleccionar, insertar, llamarRpc } from "./supabase.js";

const PROBABILIDAD_DE_LIMPIEZA = 0.02;

export function ipDe(req) {
  const reenviada = String(req.headers?.["x-forwarded-for"] || "").split(",")[0].trim();
  return reenviada || req.socket?.remoteAddress || "desconocida";
}

export function hashDeIp(req) {
  const secreto = (process.env.IP_HASH_SECRET || "").trim();
  const entorno = process.env.VERCEL_ENV || "development";

  if (!secreto && entorno !== "development") {
    throw new ErrorDeConfig(
      "Falta la variable de entorno IP_HASH_SECRET.",
      "Con esto se hashea la IP antes de guardarla en la tabla `intentos`. " +
        "Generala con: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"",
    );
  }

  return crypto
    .createHmac("sha256", secreto || "desarrollo-local")
    .update(ipDe(req))
    .digest("hex");
}

// Para los logs: nunca tira, aunque falte la configuración.
export function ipHashCorto(req) {
  try {
    return hashDeIp(req).slice(0, 12);
  } catch {
    return "sin-hash";
  }
}

function claveDe(req, accion) {
  return `${accion}:${hashDeIp(req)}`;
}

export async function contarIntentos(req, accion, ventanaMs, tope = 1000) {
  const desde = new Date(Date.now() - ventanaMs).toISOString();
  const filas = await seleccionar(
    "intentos",
    `select=id&clave=eq.${encodeURIComponent(claveDe(req, accion))}` +
      `&creado_en=gte.${encodeURIComponent(desde)}&limit=${tope}`,
  );
  return filas?.length || 0;
}

export async function registrarIntento(req, accion) {
  await insertar("intentos", { clave: claveDe(req, accion), accion });

  if (Math.random() < PROBABILIDAD_DE_LIMPIEZA) {
    llamarRpc("limpiar_intentos").catch((error) =>
      console.warn("[intentos] no se pudo limpiar:", error.message),
    );
  }
}

export async function exigirCupo(req, accion, { max, ventanaMs, mensaje, codigo = "demasiados_intentos" }) {
  const usados = await contarIntentos(req, accion, ventanaMs, max);
  if (usados >= max) throw new ErrorVisible(429, mensaje, codigo);
  await registrarIntento(req, accion);
}
