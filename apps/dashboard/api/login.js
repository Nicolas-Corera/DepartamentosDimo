import { exigirMetodo, json, leerBody, manejarError, ErrorVisible } from "./_lib/http.js";
import {
  passwordEsCorrecta,
  pasoTotpValido,
  consumirPasoTotp,
  abrirSesion,
  estaBloqueado,
  registrarIntentoFallido,
  avisarSiHayOleadaDeFallos,
} from "./_lib/sesion.js";

export default async function handler(req, res) {
  if (!exigirMetodo(req, res, "POST")) return;

  try {
    if (await estaBloqueado(req)) {
      throw new ErrorVisible(
        429,
        "Demasiados intentos fallidos. Esperá unos minutos y volvé a probar.",
        "bloqueado",
      );
    }

    const { password, codigo } = leerBody(req);

    // Se evalúan siempre los dos factores, para no revelar cuál falló ni por el tiempo.
    const passwordOk = passwordEsCorrecta(String(password ?? "").slice(0, 200));
    const paso = pasoTotpValido(codigo);

    let ok = passwordOk && paso !== null;
    if (ok) ok = await consumirPasoTotp(paso);

    if (!ok) {
      await registrarIntentoFallido(req);
      avisarSiHayOleadaDeFallos();

      await new Promise((r) => setTimeout(r, 500));
      throw new ErrorVisible(401, "Los datos no son correctos.", "credenciales_invalidas");
    }

    const vence = await abrirSesion(req, res);

    console.log("[login] sesión abierta");
    json(res, 200, { ok: true, vence });
  } catch (error) {
    manejarError(res, "login", error);
  }
}
