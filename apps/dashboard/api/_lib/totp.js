import crypto from "node:crypto";

export const PASO_SEGUNDOS = 30;
const DIGITOS = 6;
const ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function decodificarBase32(texto) {
  const limpio = String(texto || "").replace(/[\s=-]/g, "").toUpperCase();
  let bits = 0;
  let acumulado = 0;
  const bytes = [];

  for (const caracter of limpio) {
    const valor = ALFABETO.indexOf(caracter);
    if (valor === -1) throw new Error("Secreto base32 inválido.");
    acumulado = (acumulado << 5) | valor;
    bits += 5;
    if (bits >= 8) {
      bytes.push((acumulado >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

export function codificarBase32(buffer) {
  let bits = 0;
  let acumulado = 0;
  let salida = "";

  for (const byte of buffer) {
    acumulado = (acumulado << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      salida += ALFABETO[(acumulado >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) salida += ALFABETO[(acumulado << (5 - bits)) & 31];

  return salida;
}

export function generarSecretoBase32(bytes = 20) {
  return codificarBase32(crypto.randomBytes(bytes));
}

export function pasoDe(ahoraMs = Date.now()) {
  return Math.floor(ahoraMs / 1000 / PASO_SEGUNDOS);
}

export function codigoDelPaso(secretoBase32, paso) {
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(paso));

  const hmac = crypto
    .createHmac("sha1", decodificarBase32(secretoBase32))
    .update(contador)
    .digest();

  const desplazamiento = hmac[hmac.length - 1] & 0x0f;
  const numero =
    ((hmac[desplazamiento] & 0x7f) << 24) |
    (hmac[desplazamiento + 1] << 16) |
    (hmac[desplazamiento + 2] << 8) |
    hmac[desplazamiento + 3];

  return String(numero % 10 ** DIGITOS).padStart(DIGITOS, "0");
}

// Devuelve el paso al que corresponde el código (actual, anterior o siguiente) o null.
// Recorre siempre los tres pasos y compara en tiempo constante.
export function verificarTotp(secretoBase32, codigoRecibido, ahoraMs = Date.now()) {
  const crudo = String(codigoRecibido ?? "").replace(/\s/g, "");
  const formatoValido = /^\d{6}$/.test(crudo);
  const recibido = Buffer.from(formatoValido ? crudo : "000000");

  const actual = pasoDe(ahoraMs);
  let coincidencia = null;

  for (const paso of [actual - 1, actual, actual + 1]) {
    const esperado = Buffer.from(codigoDelPaso(secretoBase32, paso));
    if (crypto.timingSafeEqual(recibido, esperado) && formatoValido) coincidencia = paso;
  }

  return coincidencia;
}

export function uriOtpauth(secretoBase32, cuenta, emisor) {
  const etiqueta = encodeURIComponent(`${emisor}:${cuenta}`);
  return (
    `otpauth://totp/${etiqueta}?secret=${secretoBase32}` +
    `&issuer=${encodeURIComponent(emisor)}&algorithm=SHA1&digits=${DIGITOS}&period=${PASO_SEGUNDOS}`
  );
}
