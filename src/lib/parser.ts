/**
 * Transforma o texto de uma mensagem de promoção em dados estruturados.
 *
 * Funciona com os formatos mais comuns dos canais brasileiros:
 *   "R$ 1259", "R$1.069,99", "R$ 2.663 no PIX com cupom: XYZ",
 *   "De R$ 999 por R$ 799", "Oferta a partir de R$249,99" / "Ou Parcelado R$279,99".
 */
import banlist from "../../db/banlist-hardware.json";
import { arred, linhas, semAcento, unicos, urlparse } from "./texto";

export type Forma = "pix" | "avista" | "parcelado" | null;

export interface DadosOferta {
  titulo: string;
  preco: number | null;
  preco_antigo: number | null;
  preco_parcelado: number | null;
  parcelas: number | null;
  forma_pagamento: Forma;
  cupom: string | null;
  loja: string | null;
  categoria: string;
  link: string | null;
  chave: string;
  anuncio: boolean;
}

// limites de palavra que entendem acento (o \b do JS só conhece ASCII)
const L = "[\\p{L}\\p{N}_]";
const NL = "[^\\p{L}\\p{N}_]";
const B0 = `(?<!${L})`; // início de palavra
const B1 = `(?!${L})`; // fim de palavra

// ---------------------------------------------------------------- preço
const NUM =
  "(\\d{1,3}(?:,\\d{3})+(?:\\.\\d{1,2})?(?!\\d)" + // formato americano: 2,239.99 ou 4,537
  "|\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d+(?:,\\d{1,2})?|\\d+\\.\\d{1,2})";
const RE_PRECO_SRC = "R\\$\\s*" + NUM;
const rePreco = (g = "") => new RegExp(RE_PRECO_SRC, "iu" + g);
// "De: R$ 1.799 \n Por: R$ 1.169"
const RE_DE_POR = new RegExp(
  `${B0}de${NL}{0,3}R\\$\\s*${NUM}[\\s\\S]{0,25}?${B0}por${B1}${NL}{0,8}R\\$\\s*${NUM}`,
  "iu",
);

export function num(s: string): number {
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) return parseFloat(s.replace(/,/g, "")); // 2,239.99
  if (s.includes(",")) return parseFloat(s.replace(/\./g, "").replace(",", ".")); // 1.069,99 ou 249,99
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return parseFloat(s.replace(/\./g, "")); // 2.663
  return parseFloat(s); // 1259 ou 1259.90
}

function forma(linha: string): Forma {
  const l = linha.toLowerCase();
  if (l.includes("pix")) return "pix";
  if (l.includes("parcelado") || l.includes("sem juros")) return "parcelado";
  if (l.includes("vista")) return "avista";
  return null;
}

/** [preco, preco_antigo, forma] */
export function extrairPreco(texto: string): [number | null, number | null, Forma] {
  const m = RE_DE_POR.exec(texto);
  if (m) {
    const antigo = num(m[1]);
    const atual = num(m[2]);
    const fim = m.index + m[0].length;
    const nl = texto.indexOf("\n", fim);
    const linha = texto.slice(m.index, nl >= 0 ? nl : texto.length);
    return [atual, antigo, forma(linha)];
  }
  const candidatos: [number, number, Forma][] = [];
  for (const linha of linhas(texto)) {
    for (const p of linha.matchAll(rePreco("g"))) {
      const l = linha.toLowerCase();
      let peso = 0;
      if (l.includes("parcelado") || /\d+\s*x\s*(de|sem)/.test(l)) peso = 2; // parcelado: só se não houver outro
      candidatos.push([peso, num(p[1]), forma(linha)]);
    }
  }
  if (!candidatos.length) return [null, null, null];
  candidatos.sort((a, b) => a[0] - b[0]);
  return [candidatos[0][1], null, candidatos[0][2]];
}

const RE_EM_X = new RegExp("R\\$\\s*" + NUM + "\\s*em\\s*(?:at[eé]\\s*)?(\\d{1,2})\\s*x", "iu"); // R$ 3830 em 10x
const RE_X_DE = new RegExp(B0 + "(\\d{1,2})[ \\t]*x[ \\t]*(?:de[ \\t]*)?R\\$[ \\t]*" + NUM, "iu"); // 12x de R$ 67,65

/** Valor total parcelado no cartão escrito no post: [total, parcelas] ou [null, null]. */
export function extrairParcelado(texto: string): [number | null, number | null] {
  let m = RE_EM_X.exec(texto);
  if (m) return [num(m[1]), parseInt(m[2], 10)];
  m = RE_X_DE.exec(texto);
  if (m && parseInt(m[1], 10) > 1) {
    const n = parseInt(m[1], 10);
    return [arred(n * num(m[2]), 2), n];
  }
  for (const linha of linhas(texto)) {
    if (linha.toLowerCase().includes("parcelado")) {
      const p = rePreco().exec(linha);
      if (p) return [num(p[1]), null];
    }
  }
  return [null, null];
}

// Desconto do Pix nas lojas que anunciam o preço do Pix. Conferido nos sites em nov/2026:
// cartão = Pix / 0,85 na KaBuM, Pichau e Terabyte (em até 10–12x sem juros).
export const DESCONTO_PIX: Record<string, number> = { KaBuM: 0.15, Pichau: 0.15, Terabyte: 0.15 };

/** [valor parcelado, estimado?]. Usa o valor do post quando existe; senão estima pela loja. */
export function estimarParcelado(
  preco: number | null,
  formaPg: string | null,
  loja: string | null,
  parceladoPost: number | null = null,
): [number | null, boolean] {
  if (preco == null) return [null, true];
  if (parceladoPost) return [parceladoPost, false];
  if (formaPg === "parcelado") return [preco, false];
  const desconto = loja ? DESCONTO_PIX[loja] : undefined;
  if (desconto) return [arred(preco / (1 - desconto), 2), true];
  return [preco, true];
}

// ---------------------------------------------------------------- cupom
const RE_CUPOM = /cupo(?:m|ns)\s*[:：]?\s*`?([A-Z0-9][A-Z0-9_-]{3,})`?/giu;
const NAO_CUPOM = new Set(["desta", "dessa", "aqui", "para", "resgate", "pagina", "página"]);
const ehMaiuscula = (s: string) => s === s.toUpperCase() && s !== s.toLowerCase();

export function extrairCupom(texto: string): string | null {
  for (const m of texto.matchAll(RE_CUPOM)) {
    const c = m[1];
    if (NAO_CUPOM.has(c.toLowerCase())) continue;
    if (ehMaiuscula(c) || /\d/.test(c)) return c;
  }
  return null;
}

// ---------------------------------------------------------------- loja
const DOMINIOS: [string, string][] = [
  ["shopee", "Shopee"], ["kabum", "KaBuM"], ["pichau", "Pichau"], ["pruuu.me", "Pichau"],
  ["terabyte", "Terabyte"], ["amazon", "Amazon"], ["amzn", "Amazon"],
  ["mercadolivre", "Mercado Livre"], ["mercadolibre", "Mercado Livre"], ["meli.la", "Mercado Livre"],
  ["aliexpress", "AliExpress"], ["magazineluiza", "Magalu"], ["magalu", "Magalu"],
  ["casasbahia", "Casas Bahia"], ["americanas", "Americanas"], ["carrefour", "Carrefour"],
  ["girafa", "Girafa"], ["fastshop", "Fast Shop"], ["inpower", "Inpower"],
];

/** Lojas que o parser reconhece (para o "loja padrão" de um canal). */
export const LOJAS = [...new Set(DOMINIOS.map(([, nome]) => nome))];

export function detectarLoja(links: string[], lojaPadrao: string | null = null): string | null {
  for (const url of links) {
    const u = url.toLowerCase();
    // aoferta.net/xxxx-Kabum, -Terabyte etc.: a loja vem no fim do link curto
    if (u.includes("aoferta.net")) {
      const sufixo = u.slice(u.lastIndexOf("-") + 1);
      for (const [chave, nome] of DOMINIOS) if (sufixo.includes(chave)) return nome;
    }
    const p = urlparse(u);
    const host = p.netloc + p.path.slice(0, 20);
    for (const [chave, nome] of DOMINIOS) if (host.includes(chave)) return nome;
  }
  return lojaPadrao;
}

// ---------------------------------------------------------------- categoria
const PLACA_MAE = "placa[\\s\\-]*m[ae]e|motherboard|\\b[abhxz]\\d{3}m?\\b|\\bx[79]9\\b";
const CPU = "processador|ryzen\\s*\\d\\s*\\d{4}|core\\s*i[3579]|core\\s*ultra|\\bi[3579][\\s\\-]\\d{4,5}|\\bxeon\\b";
const CATEGORIAS: [string, string][] = [
  // ordem importa: a primeira que bater vence
  ["Outros", "notebook|tablet|smartphone|celular|galaxy\\s*(a|s|z)\\d|iphone|smart\\s*tv|\\btv\\b|console|xbox\\s*ally|playstation\\s*5|ps5\\s*(slim|pro)?\\s*(console)?$"],
  ["PC pronto", "\\bpc\\s+(gamer|home)|computador|desktop\\s+completo"],
  ["Cooler", "^\\W*(air\\s*)?(cooler|water\\s*cooler|watercooler|kit\\s*fans?)\\b"],
  ["Kit CPU + placa", `kit\\s*upgrade|((${PLACA_MAE}).*(${CPU})|(${CPU}).*(${PLACA_MAE}))`],
  ["Placa de vídeo", "placa\\s*de\\s*v[i]deo|\\brtx\\s*\\d{4}|\\bgtx\\s*\\d{3,4}|radeon\\s*rx|\\brx\\s*\\d{4}|\\barc\\s*[ab]\\d{3}"],
  ["Placa-mãe", PLACA_MAE],
  ["Processador", CPU],
  ["Memória RAM", "mem[o]ria|\\bddr[345]\\b.*\\d+\\s*gb|\\d+\\s*gb.*\\bddr[345]\\b"],
  ["Monitor", "^\\W*monitor"],
  ["SSD / HD", "\\bssd\\b|\\bnvme\\b|\\bhd\\s+(externo|interno)|\\bhd\\b.*\\d+\\s*tb|\\bhdd\\b"],
  ["Fonte", "\\bfonte\\b|80\\s*plus"],
  ["Gabinete", "gabinete"],
  ["Cooler", "cooler|water\\s*cooler|watercooler|\\bfan\\b|ventoinha"],
  ["Monitor", "monitor"],
  ["Periféricos", "mouse|teclado|headset|fone|controle|webcam|microfone|mousepad|cadeira"],
];
// o texto já chega sem acento e em minúsculas, então o \b ASCII se comporta como no Python
const CATS = CATEGORIAS.map(([nome, rx]) => [nome, new RegExp(rx, "i")] as const);

/** Categorias que entram na seção "Hardware" do site (na ordem em que aparecem). */
export const HARDWARE = ["Placa de vídeo", "Processador", "Kit CPU + placa", "Placa-mãe", "Memória RAM",
  "SSD / HD", "Fonte", "Gabinete", "Cooler"];

// ---------------------------------------------------------------- banlist (db/banlist-hardware.json)
/** Termo da banlist → regex de palavra inteira; "*" vale qualquer sequência de letras/números. */
function termoRx(termo: string): string {
  const t = semAcento(termo).trim().replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  return `(?<![a-z0-9])${t.replace(/\*/g, "[a-z0-9]*").replace(/\s+/g, "\\s+")}(?![a-z0-9])`;
}
function rxDe(termos: unknown): RegExp | null {
  const lista = (Array.isArray(termos) ? termos : []).map(String).filter((s) => s.trim());
  return lista.length ? new RegExp(lista.map(termoRx).join("|"), "i") : null;
}
const BAN_TODAS = rxDe(banlist.todas);
const BAN_CAT = new Map(Object.entries(banlist.por_categoria).map(([cat, termos]) => [cat, rxDe(termos)] as const));

/** O termo da banlist que tira o título desta categoria de hardware (ou null). */
export function banidoDe(categoria: string, titulo: string): string | null {
  if (!HARDWARE.includes(categoria)) return null;
  const t = semAcento(titulo);
  return (BAN_TODAS?.exec(t) ?? BAN_CAT.get(categoria)?.exec(t))?.[0] ?? null;
}

export function categorizar(titulo: string): string {
  const t = semAcento(titulo);
  for (const [nome, rx] of CATS) if (rx.test(t) && !banidoDe(nome, t)) return nome; // banida: segue para a próxima
  return "Outros";
}

// ---------------------------------------------------------------- título e chave
const LIXO_TITULO = new RegExp(`^${NL}+`, "u"); // emojis e símbolos no começo
const BANNER = new RegExp(`^[^\\p{L}\\p{N}]+.*[^\\p{L}\\p{N}]+$`, "u");
const NAO_TITULO = ["http", "link", "resgate", "clique", "corre"];

// cabeçalho com o nome da loja antes do produto: "MERCADO LIVRE", "ALIEXPRESS  MAGALU", "BLACKDATERA", "CUPONS SHOPEE"
const CABECALHO = /^[\p{Lu}\s!.:-]{3,30}$/u;

export function extrairTitulo(texto: string): string {
  const ls = linhas(texto);
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i].trim();
    if (!l || rePreco().test(l) || NAO_TITULO.some((p) => l.toLowerCase().startsWith(p))) continue;
    if (BANNER.test(l) && l.toUpperCase() === l && [...l].length < 40) continue; // banner tipo "🎃 PRUUMO DA MADRUGADA 🎃"
    // só pula o cabeçalho se vier outra linha de texto antes do preço (senão o cabeçalho é o único título que tem)
    if (CABECALHO.test(l) && l.trim().split(/\s+/).length <= 4) {
      const proxima = ls.slice(i + 1).map((x) => x.trim()).find(Boolean);
      if (proxima && !rePreco().test(proxima) && !NAO_TITULO.some((p) => proxima.toLowerCase().startsWith(p))) continue;
    }
    return [...l.replace(LIXO_TITULO, "").trim()].slice(0, 200).join("");
  }
  return "";
}

const STOP = new Set(["de", "da", "do", "para", "com", "e", "o", "a", "gamer", "novo", "preto", "branco", "placa"]);

/** Chave para agrupar o mesmo produto ao longo do tempo (histórico de preço). */
export function chaveProduto(titulo: string): string {
  const t = semAcento(titulo).replace(/[^a-z0-9 ]+/g, " ");
  return t.split(/\s+/).filter((p) => p && !STOP.has(p)).slice(0, 7).join(" ");
}

// ---------------------------------------------------------------- tudo junto
const RE_URL = /https?:\/\/[^\s<>()"']+/g;

export function interpretar(texto: string, links: string[] = [], lojaPadrao: string | null = null): DadosOferta {
  const todos = unicos([...links, ...(texto.match(RE_URL) ?? [])]);
  const titulo = extrairTitulo(texto);
  const [preco, antigo, formaPg] = extrairPreco(texto);
  let [parcelado, parcelas] = extrairParcelado(texto);
  if (parcelado != null && preco != null && !(preco <= parcelado && parcelado <= preco * 1.5)) {
    [parcelado, parcelas] = [null, null]; // leitura errada (ex.: valor de uma parcela só); melhor não mostrar
  }
  // o "link do produto" costuma ser o último link; o primeiro às vezes é página de cupons
  let linkProduto: string | null = null;
  const ls = linhas(texto);
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i].toLowerCase();
    if (l.includes("link do produto") || l.includes("link pc")) {
      const depois = ls.slice(i, i + 3).join("\n").match(RE_URL);
      if (depois) {
        linkProduto = depois[0];
        break;
      }
    }
  }
  if (!linkProduto && todos.length) linkProduto = todos[todos.length - 1];
  const baixo = texto.toLowerCase();
  return {
    titulo,
    preco,
    preco_antigo: antigo,
    preco_parcelado: parcelado,
    parcelas,
    forma_pagamento: formaPg,
    cupom: extrairCupom(texto),
    loja: detectarLoja(linkProduto ? [linkProduto, ...todos] : todos, lojaPadrao),
    categoria: titulo ? categorizar(titulo) : "Outros",
    link: linkProduto,
    chave: chaveProduto(titulo),
    anuncio: baixo.includes("(anuncio)") || baixo.includes("(anúncio)"),
  };
}
