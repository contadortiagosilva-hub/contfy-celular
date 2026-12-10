// Contfy Financeiro (celular): mostra o arquivo criptografado que o Contfy grava no OneDrive e envia baixas.
import { cifrar, decifrar } from "./cripto.js";
import * as od from "./onedrive.js";

const ARQUIVO = "financeiro.contfy";
const $ = (id) => document.getElementById(id);
const telas = ["tela-config", "tela-senha", "tela-dados", "tela-titulo"];
let senha = null;
let dados = null;
let visao = "hoje";

const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBr = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const hojeIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const pasta = () => localStorage.getItem("pasta") || "";

function mostrar(tela) {
  for (const t of telas) $(t).hidden = t !== tela;
  $("bt-atualizar").hidden = !["tela-dados", "tela-titulo"].includes(tela);
  $("bt-sair").hidden = !od.conectado();
  $("bt-trocar").hidden = tela === "tela-config";
}

function avisar(texto, erro = false) {
  const m = $("mensagem");
  m.textContent = texto;
  m.className = erro ? "erro" : "";
  m.hidden = !texto;
  m.onclick = () => { m.hidden = true; };                                    // toque fecha o aviso
  if (texto) setTimeout(() => { if (m.textContent === texto) m.hidden = true; }, erro ? 10000 : 5000);
}

function el(tag, attrs = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const f of filhos) if (f !== null && f !== undefined) e.append(f);
  return e;
}

// ---- baixas enviadas que o computador ainda não lançou (só ids e valores, sem dados do cliente)
const pendentes = {
  ler() { return JSON.parse(localStorage.getItem("pendentes") || "{}"); },
  gravar(p) { localStorage.setItem("pendentes", JSON.stringify(p)); },
  limpar() {
    if (!dados) return;
    const p = this.ler();
    const abertos = new Map(dados.abertos.map((t) => [String(t.id), t]));
    for (const [id, info] of Object.entries(p)) {
      const t = abertos.get(id);
      if (!t || dados.gerado_em > info.em || t.saldo < info.saldo - 0.005) delete p[id];
    }
    this.gravar(p);
  },
};

async function carregar() {
  avisar("Buscando no OneDrive...");
  let envelope;
  try {
    envelope = await od.baixar(pasta(), ARQUIVO);
    localStorage.setItem("copia", JSON.stringify(envelope));      // continua criptografado
  } catch (e) {
    envelope = JSON.parse(localStorage.getItem("copia") || "null");
    const texto = e.message === "ENTRAR" ? "Entre de novo na conta Microsoft (Trocar pasta) para atualizar."
      : `Sem conexão com o OneDrive (${e.message}).`;
    if (!envelope) { avisar(texto, true); mostrar("tela-config"); return; }
    avisar(`${texto} Mostrando a última cópia.`, true);
  }
  if (!senha) { mostrar("tela-senha"); $("senha").focus(); return; }
  try {
    dados = await decifrar(envelope, senha);
  } catch (e) {
    senha = null;
    mostrar("tela-senha");
    avisar(e.message, true);
    return;
  }
  pendentes.limpar();
  if (!$("mensagem").classList.contains("erro")) avisar("");
  desenhar();
  mostrar("tela-dados");
}

function desenhar() {
  const r = dados.resumo;
  const cartao = (t, v, cls = "") => el("div", { class: `cartao ${cls}` }, el("small", {}, t), el("b", {}, v));
  $("cartoes").replaceChildren(
    cartao("Em atraso", `${brl(r.atrasado)} (${r.clientes_atrasados})`, r.atrasado ? "vermelho" : ""),
    cartao("Vence hoje", brl(r.vence_hoje), r.vence_hoje ? "amarelo" : ""),
    cartao("A receber no mês", brl(r.a_receber_mes)),
    cartao("Recebido no mês", brl(r.recebido_no_mes), "verde"));
  for (const b of document.querySelectorAll("#visoes button")) b.classList.toggle("ativo", b.dataset.visao === visao);
  const busca = $("busca").value.trim().toLowerCase();
  const filtro = (x) => !busca || x.cliente.toLowerCase().includes(busca) || x.descricao.toLowerCase().includes(busca);
  const p = pendentes.ler();
  let itens;
  if (visao === "recebidos") {
    itens = dados.recebidos.filter(filtro).map((b) => el("li", {},
      el("div", {}, el("b", {}, b.cliente), el("small", {}, `${b.descricao} · ${dataBr(b.data)} · ${b.forma}`)),
      el("span", { class: "valor verde" }, brl(b.valor))));
  } else {
    const lista = dados.abertos.filter((t) => visao === "abertos" || ["atrasado", "vence_hoje"].includes(t.status));
    itens = lista.filter(filtro).map((t) => el("li", { class: `toque ${t.status}`, onclick: () => abrir(t) },
      el("div", {}, el("b", {}, t.cliente),
        el("small", {}, `${t.descricao} · vence ${dataBr(t.vencimento)}`),
        el("small", { class: "situacao" }, p[t.id] ? "Baixa enviada, aguardando o computador"
          : t.status_texto + (t.dias_atraso ? ` (${t.dias_atraso} dias)` : ""))),
      el("span", { class: "valor" }, brl(t.saldo))));
  }
  $("lista").replaceChildren(...(itens.length ? itens : [el("li", { class: "vazio" }, "Nada por aqui.")]));
  $("rodape").textContent = `${dados.escritorio || "Contfy"} · atualizado pelo computador em ` +
    `${dataBr(dados.gerado_em)} ${dados.gerado_em.slice(11, 16)}`;
}

let atual = null;
function abrir(t) {
  atual = t;
  const contato = dados.contatos.find((c) => c.id === t.cliente_id) || {};
  const linhas = [
    el("h2", {}, t.cliente), el("p", {}, t.descricao),
    el("p", {}, `Vencimento ${dataBr(t.vencimento)} · ${t.status_texto}`),
    el("p", {}, `Valor ${brl(t.valor)}`, t.recebido ? ` · já recebido ${brl(t.recebido)}` : "",
      el("br"), el("b", {}, `Saldo ${brl(t.saldo)}`)),
  ];
  if (t.multa || t.juros) linhas.push(el("p", { class: "fraco" }, `Multa ${brl(t.multa)} e juros ${brl(t.juros)} até hoje.`));
  for (const email of contato.emails || []) linhas.push(el("a", { href: `mailto:${email}`, class: "contato" }, email));
  if (contato.telefone) {
    const tel = contato.telefone.replace(/\D/g, "");
    linhas.push(el("a", { href: `tel:${tel}`, class: "contato" }, contato.telefone));
    linhas.push(el("a", { href: `https://wa.me/55${tel}`, class: "contato", rel: "noreferrer" }, "WhatsApp"));
  }
  $("detalhe").replaceChildren(...linhas);
  $("bx-data").value = hojeIso();
  $("bx-data").max = hojeIso();
  $("bx-valor").value = (t.saldo + (t.multa || 0) + (t.juros || 0)).toFixed(2).replace(".", ",");
  $("bx-forma").value = ["PIX", "Boleto"].includes(t.forma) ? t.forma : "PIX";
  $("bx-obs").value = "";
  mostrar("tela-titulo");
  scrollTo(0, 0);
}

async function enviarBaixa(ev) {
  ev.preventDefault();
  const valor = Number($("bx-valor").value.replace(/\./g, "").replace(",", "."));
  if (!(valor > 0)) { avisar("Informe o valor recebido.", true); return; }
  const t = atual;
  const pedido = { tipo: "baixa", pedido_id: crypto.randomUUID(), titulo_id: t.id, data: $("bx-data").value,
                   valor, forma: $("bx-forma").value, obs: $("bx-obs").value.trim(), saldo_visto: t.saldo,
                   criado_em: new Date().toISOString() };
  if (!confirm(`Enviar a baixa de ${brl(valor)} de ${t.cliente} (${t.descricao})?`)) return;
  try {
    avisar("Enviando...");
    await od.enviar(pasta(), `baixas/${pedido.pedido_id}.contfy`, await cifrar(pedido, senha));
  } catch (e) {
    avisar(e.message === "ENTRAR" ? "Entre de novo na conta Microsoft." : e.message, true);
    return;
  }
  const p = pendentes.ler();
  p[t.id] = { em: new Date().toISOString().slice(0, 19), saldo: t.saldo };
  pendentes.gravar(p);
  avisar("Baixa enviada. O Contfy lança na próxima sincronização.");
  desenhar();
  mostrar("tela-dados");
}

async function iniciar() {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  $("cfg-pasta").value = pasta();
  $("bt-entrar").onclick = () => {
    const p = $("cfg-pasta").value.trim().replace(/^\/+|\/+$/g, "");
    if (!p) { avisar("Informe a pasta do OneDrive.", true); return; }
    localStorage.setItem("pasta", p);
    od.entrar();
  };
  $("form-senha").onsubmit = (ev) => { ev.preventDefault(); senha = $("senha").value; $("senha").value = ""; carregar(); };
  $("bt-atualizar").onclick = carregar;
  $("bt-voltar").onclick = () => mostrar("tela-dados");
  $("form-baixa").onsubmit = enviarBaixa;
  $("busca").oninput = desenhar;
  for (const b of document.querySelectorAll("#visoes button")) b.onclick = () => { visao = b.dataset.visao; desenhar(); };
  $("bt-sair").onclick = () => { od.sair(); senha = null; dados = null; localStorage.removeItem("copia"); mostrar("tela-config"); };
  $("bt-trocar").onclick = () => mostrar("tela-config");
  try {
    await od.concluirLogin();
  } catch (e) {
    avisar(e.message, true);
  }
  if (!pasta() || (!od.conectado() && !localStorage.getItem("copia"))) { mostrar("tela-config"); return; }
  mostrar("tela-senha");
  $("senha").focus();
}

iniciar();
