// Genera un secreto TOTP (RFC 6238) para el panel y lo muestra POR PANTALLA.
// No escribe nada en disco: copiá el secreto a PANEL_TOTP_SECRET en Vercel a mano.
//
//   node tools/generar-totp.mjs
//
// En Google Authenticator: "+" → "Ingresar clave de configuración" → pegá el secreto
// (cuenta: "Panel", tipo: "Basada en tiempo"). No hace falta ningún QR.

import {
  generarSecretoBase32,
  uriOtpauth,
  codigoDelPaso,
  pasoDe,
} from "../apps/dashboard/api/_lib/totp.js";

const secreto = generarSecretoBase32(20);
const enGrupos = secreto.match(/.{1,4}/g).join(" ");

console.log(`
  Secreto TOTP del panel (base32, 160 bits)
  -----------------------------------------
  ${secreto}

  Para tipear en Google Authenticator:  ${enGrupos}

  URI otpauth (por si usás otra app que la acepte):
  ${uriOtpauth(secreto, "Panel", "Departamentos Dimo")}

  Código de control de ahora mismo (tiene que coincidir con la app): ${codigoDelPaso(secreto, pasoDe())}

  1. Cargalo en Google Authenticator.
  2. Pegá el secreto en Vercel → proyecto del dashboard → PANEL_TOTP_SECRET (Sensitive).
  3. Cerrá esta terminal: el secreto no queda guardado en ningún lado.
`);
