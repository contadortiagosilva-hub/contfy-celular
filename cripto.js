// Contfy Financeiro - criptografia (igual à do Contfy no computador: PBKDF2-SHA256 + AES-256-GCM).
// Usa só a Web Crypto do navegador. A senha nunca sai do aparelho e não é gravada.
const FORMATO = "contfy-financeiro";
const VOLTAS = 310000;

const b64 = {
  de(texto) { return Uint8Array.from(atob(texto), (c) => c.charCodeAt(0)); },
  para(bytes) { let s = ""; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b); return btoa(s); },
};

async function chave(senha, sal, voltas, usos) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(senha), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: voltas }, base,
    { name: "AES-GCM", length: 256 }, false, usos);
}

export async function decifrar(envelope, senha) {
  if (!envelope || envelope.formato !== FORMATO || envelope.kdf !== "PBKDF2-SHA256") {
    throw new Error("Arquivo em formato desconhecido.");
  }
  const voltas = Number(envelope.voltas);
  if (!(voltas >= 100000 && voltas <= 5000000)) throw new Error("Arquivo com parâmetros inválidos.");
  const k = await chave(senha, b64.de(envelope.sal), voltas, ["decrypt"]);
  let texto;
  try {
    texto = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64.de(envelope.iv) }, k, b64.de(envelope.dados));
  } catch {
    throw new Error("Senha errada ou arquivo alterado.");
  }
  return JSON.parse(new TextDecoder().decode(texto));
}

export async function cifrar(dados, senha, voltas = VOLTAS) {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await chave(senha, sal, voltas, ["encrypt"]);
  const texto = new TextEncoder().encode(JSON.stringify(dados));
  const cifrado = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, texto);
  return { formato: FORMATO, versao: 1, kdf: "PBKDF2-SHA256", voltas, sal: b64.para(sal), iv: b64.para(iv),
           dados: b64.para(cifrado) };
}
