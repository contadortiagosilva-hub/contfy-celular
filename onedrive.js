// Contfy Financeiro - login Microsoft (OAuth 2.0 com PKCE, sem biblioteca de fora) e acesso ao OneDrive (Graph).
// Só conversa com login.microsoftonline.com e graph.microsoft.com (o download pode ser redirecionado ao servidor de
// arquivos da própria Microsoft). Nenhum outro servidor.
import { CONFIG } from "./config.js";

const AUTORIDADE = "https://login.microsoftonline.com/consumers/oauth2/v2.0";   // contas pessoais (Hotmail/Outlook)
const GRAPH = "https://graph.microsoft.com/v1.0";
const ESCOPOS = "Files.ReadWrite offline_access";
const redirecionar = () => location.origin + location.pathname;

function aleatorio(n) {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function desafio(verificador) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verificador));
  return btoa(String.fromCharCode(...new Uint8Array(h))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function entrar() {
  const verificador = aleatorio(48);
  const estado = aleatorio(16);
  sessionStorage.setItem("pkce", JSON.stringify({ verificador, estado }));
  const p = new URLSearchParams({
    client_id: CONFIG.clientId, response_type: "code", redirect_uri: redirecionar(), scope: ESCOPOS,
    code_challenge: await desafio(verificador), code_challenge_method: "S256", state: estado, prompt: "select_account",
  });
  location.assign(`${AUTORIDADE}/authorize?${p}`);
}

async function token(parametros) {
  const r = await fetch(`${AUTORIDADE}/token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CONFIG.clientId, scope: ESCOPOS, ...parametros }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error_description || "Não foi possível entrar na conta Microsoft.");
  sessionStorage.setItem("acesso", JSON.stringify({ token: j.access_token, ate: Date.now() + (j.expires_in - 60) * 1000 }));
  if (j.refresh_token) localStorage.setItem("renovar", j.refresh_token);
  return j.access_token;
}

/** Chamado ao abrir: conclui o login se a Microsoft acabou de devolver o código. */
export async function concluirLogin() {
  const q = new URLSearchParams(location.search);
  if (!q.get("code") && !q.get("error")) return false;
  history.replaceState(null, "", redirecionar());
  if (q.get("error")) throw new Error(q.get("error_description") || "Login cancelado.");
  const pkce = JSON.parse(sessionStorage.getItem("pkce") || "{}");
  sessionStorage.removeItem("pkce");
  if (!pkce.estado || pkce.estado !== q.get("state")) throw new Error("Login inválido. Tente de novo.");
  await token({ grant_type: "authorization_code", code: q.get("code"), redirect_uri: redirecionar(),
                code_verifier: pkce.verificador });
  return true;
}

export function conectado() {
  return Boolean(sessionStorage.getItem("acesso") || localStorage.getItem("renovar"));
}

export function sair() {
  sessionStorage.removeItem("acesso");
  localStorage.removeItem("renovar");
}

async function acesso() {
  const a = JSON.parse(sessionStorage.getItem("acesso") || "null");
  if (a && a.ate > Date.now()) return a.token;
  const renovar = localStorage.getItem("renovar");
  if (!renovar) throw new Error("ENTRAR");
  try {
    return await token({ grant_type: "refresh_token", refresh_token: renovar });
  } catch {
    sair();
    throw new Error("ENTRAR");
  }
}

function item(pasta, nome) {
  const partes = `${pasta}/${nome}`.split("/").filter(Boolean).map(encodeURIComponent);
  return `${GRAPH}/me/drive/root:/${partes.join("/")}`;
}
const caminho = (pasta, nome) => `${item(pasta, nome)}:/content`;

async function buscar(url, opcoes, etapa) {
  try {
    return await fetch(url, opcoes);
  } catch {
    throw new Error(`sem resposta do OneDrive ${etapa}`);
  }
}

export async function baixar(pasta, nome) {
  // 1) pede ao Graph o link de download do arquivo; 2) baixa pelo link (sem o token).
  // Baixar direto por ".../content" não funciona no navegador: a resposta é um redirecionamento sem permissão (CORS).
  const r = await buscar(item(pasta, nome), { headers: { Authorization: `Bearer ${await acesso()}` } },
    "ao procurar o arquivo");
  if (r.status === 404) throw new Error(`Não achei "${nome}" na pasta "${pasta}" do OneDrive.`);
  if (r.status === 401) { sair(); throw new Error("ENTRAR"); }
  if (!r.ok) throw new Error(`OneDrive respondeu ${r.status}.`);
  const link = (await r.json())["@microsoft.graph.downloadUrl"];
  if (!link) throw new Error("O OneDrive não deu o link do arquivo.");
  const d = await buscar(link, {}, "ao baixar o arquivo");
  if (!d.ok) throw new Error(`OneDrive respondeu ${d.status} ao baixar o arquivo.`);
  return JSON.parse(await d.text());
}

export async function enviar(pasta, nome, conteudo) {
  const r = await buscar(caminho(pasta, nome), {
    method: "PUT", body: JSON.stringify(conteudo),
    headers: { Authorization: `Bearer ${await acesso()}`, "Content-Type": "text/plain" },
  }, "ao gravar a baixa");
  if (r.status === 401) { sair(); throw new Error("ENTRAR"); }
  if (!r.ok) throw new Error(`OneDrive respondeu ${r.status} ao gravar a baixa.`);
}
