import { ErrorVisible } from "./http.js";
import { contarDesde } from "./supabase.js";
import { exigirCupo } from "./intentos.js";

const VENTANA_MS = 60 * 60 * 1000;

const TOPES = {
  consulta: {
    tabla: "booking_requests",
    porIp: 5,
    global: 20,
    mensaje:
      "Recibimos varias consultas seguidas desde tu conexión. " +
      "Esperá un rato y volvé a probar, o escribinos por WhatsApp y te contestamos al toque.",
    mensajeGlobal:
      "Estamos recibiendo muchas consultas en este momento. " +
      "Probá de nuevo más tarde, o escribinos por WhatsApp y te contestamos al toque.",
  },
  resena: {
    tabla: "reviews",
    porIp: 3,
    global: 15,
    mensaje:
      "Ya dejaste varias reseñas seguidas. Esperá un rato antes de mandar otra.",
    mensajeGlobal:
      "Estamos recibiendo muchas reseñas en este momento. Probá de nuevo más tarde.",
  },
};

// El tope por IP vive en la tabla `intentos` (persistente, compartido entre instancias).
// Si Supabase falla al contar, deja pasar: un hipo de la base no puede costar una
// reserva. Queda en el log para enterarse.
export async function exigirCupoDeIp(req, accion) {
  const tope = TOPES[accion];
  if (!tope) return;

  try {
    await exigirCupo(req, accion, {
      max: tope.porIp,
      ventanaMs: VENTANA_MS,
      mensaje: tope.mensaje,
    });
  } catch (error) {
    if (error instanceof ErrorVisible) throw error;
    console.error(
      `[limite] no se pudo aplicar el tope por IP de "${accion}", dejo pasar: ${error.message}`,
    );
  }
}

export async function exigirCupoGlobal(accion) {
  const tope = TOPES[accion];
  if (!tope) return;

  const desde = new Date(Date.now() - VENTANA_MS).toISOString();

  let recientes;
  try {
    recientes = await contarDesde(tope.tabla, desde, tope.global);
  } catch {
    return;
  }

  if (recientes >= tope.global) {
    throw new ErrorVisible(429, tope.mensajeGlobal, "demasiados_intentos");
  }
}
