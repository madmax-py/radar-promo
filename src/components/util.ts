/** Formatação e tipos usados pela interface. */
import type { Usuario } from "@/lib/auth";
import type { Nivel, Resultado } from "@/lib/compat";
import type { ResumoCategoria } from "@/lib/ofertas";

export type { Nivel, Resultado };

export interface Oferta {
  canal: string;
  msg_id: number;
  data: string;
  titulo: string;
  preco: number;
  preco_antigo: number | null;
  preco_parcelado: number | null;
  parcelado_estimado: boolean;
  parcelas: number | null;
  forma_pagamento: "pix" | "avista" | "parcelado" | null;
  cupom: string | null;
  loja: string | null;
  categoria: string;
  link: string | null;
  link_direto: string | null;
  imagem: string | null;
  chave: string;
  menor_historico?: number;
  vezes?: number;
  specs?: string[];
  compat?: "erro" | "aviso" | "ok" | null;
  preco_avista?: number;
  quantidade?: number;
}

/** Peça guardada no Meu PC (fica no Postgres, por conta). */
export interface ItemPC {
  titulo: string;
  preco: number;
  preco_parcelado: number | null;
  parcelado_estimado: boolean;
  parcelas: number | null;
  categoria: string;
  link: string | null;
  loja: string | null;
  cupom: string | null;
  imagem: string | null;
  data: string;
}

export interface Alertas {
  ativo: boolean;
  cats: Record<string, { on: boolean; max: string }>;
  palavras: string;
}

export interface Prefs {
  aba?: "hardware" | "tudo" | "cupons";
  montador?: { orcamento: string; dias: string; gpu: boolean; parcelado: boolean };
  troca?: { dias: string; compat: boolean };
}

export const HW_PADRAO = ["Placa de vídeo", "Processador", "Kit CPU + placa", "Placa-mãe", "Memória RAM", "SSD / HD",
  "Fonte", "Gabinete", "Cooler"];
export const PC_CATS = ["Processador", "Kit CPU + placa", "Placa-mãe", "Memória RAM", "Placa de vídeo", "SSD / HD", "Fonte",
  "Gabinete", "Cooler", "Monitor"];
export const FORMA = { pix: "no PIX", avista: "à vista", parcelado: "parcelado" } as const;
export const DICA_EST =
  "Estimado: o post não diz o valor no cartão. Na KaBuM, Pichau e Terabyte o cartão costuma ser o Pix ÷ 0,85; nas outras lojas, o mesmo preço.";

export const brl = (v: number | null | undefined) =>
  v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: v % 1 ? 2 : 0 });

/** Ofertas que vêm da Creators API da Amazon, e não de um canal do Telegram (CANAL_AMAZON em lib/amazon.ts). */
export const ehAmazonApi = (canal: string) => canal === "amazon-api";

/** "@canal", ou "API da Amazon" para o que veio direto da Amazon. */
export const nomeCanal = (canal: string) => (ehAmazonApi(canal) ? "API da Amazon" : `@${canal}`);

/** Link direto da loja quando o coletor já resolveu; senão, o do canal. */
export const lk = (o: { link_direto?: string | null; link: string | null }) => o.link_direto || o.link || "";

export function quando(iso: string) {
  const min = (Date.now() - new Date(iso).getTime()) / 60000;
  if (min < 60) return `há ${Math.max(1, Math.round(min))} min`;
  if (min < 1440) return `há ${Math.round(min / 60)} h`;
  const d = new Date(iso);
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) + " " +
    d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export const itemPC = (x: Oferta): ItemPC => ({
  titulo: x.titulo, preco: x.preco_avista ?? x.preco, preco_parcelado: x.preco_parcelado,
  parcelado_estimado: x.parcelado_estimado, parcelas: x.parcelas, categoria: x.categoria, link: lk(x), loja: x.loja,
  cupom: x.cupom, imagem: x.imagem, data: x.data,
});

export const paraCompat = (l: { titulo: string; categoria: string }[]) => l.map((x) => ({ titulo: x.titulo, categoria: x.categoria }));

export class NaoLogado extends Error {}

/** fetch + JSON. 401 dispara o evento que leva de volta para a tela de login. */
export async function api<T = unknown>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...resto } = init ?? {};
  const r = await fetch(url, {
    ...resto,
    headers: json !== undefined ? { "Content-Type": "application/json", ...resto.headers } : resto.headers,
    body: json !== undefined ? JSON.stringify(json) : resto.body,
  });
  if (r.status === 401 && !url.startsWith("/api/auth/")) {
    window.dispatchEvent(new Event("radar:sair"));
    throw new NaoLogado();
  }
  const corpo = await r.json().catch(() => ({ ok: false, erro: `Erro ${r.status}` }));
  return corpo as T;
}

/**
 * Números de página para mostrar na navegação: a primeira, a última e as vizinhas da atual,
 * com "…" nos buracos. Ex.: atual 6 de 20 → 1 … 5 6 7 … 20.
 */
export function paginasVisiveis(atual: number, total: number): (number | "…")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const meio = [atual - 1, atual, atual + 1].filter((n) => n > 1 && n < total);
  // perto das pontas, mostra mais vizinhas para a lista não encolher
  if (atual <= 3) meio.push(2, 3, 4);
  if (atual >= total - 2) meio.push(total - 3, total - 2, total - 1);
  const nums = [...new Set([1, ...meio, total])].sort((a, b) => a - b);
  const saida: (number | "…")[] = [];
  for (const n of nums) {
    const anterior = saida[saida.length - 1];
    if (typeof anterior === "number" && n - anterior > 1) saida.push(n - anterior === 2 ? anterior + 1 : "…");
    saida.push(n);
  }
  return saida;
}

// ---------------------------------------------------------- busca de ofertas (a mesma no servidor e no navegador)
export const ABAS = ["hardware", "tudo", "cupons"] as const;
/** Cookie com a última aba do visitante: o servidor já abre a página nela (o resto do visitante fica no navegador). */
export const COOKIE_ABA = "radar_aba";

export interface Busca {
  aba: NonNullable<Prefs["aba"]>;
  categoria: string; q: string; loja: string; canal: string; min: string; max: string; dias: string; ordem: string;
  /** JSON de paraCompat(meu_pc) */
  pc: string;
  soCompat: boolean;
  pagina: number;
}
export const BUSCA_PADRAO: Omit<Busca, "aba" | "pc"> = {
  categoria: "", q: "", loja: "", canal: "", min: "", max: "", dias: "7", ordem: "", soCompat: false, pagina: 1,
};

/** Query string do /api/ofertas para uma busca (a página inicial usa a mesma para saber se já veio pronta). */
export function paramsOfertas(b: Busca): string {
  const p = new URLSearchParams({
    q: b.q, categoria: b.aba === "tudo" ? b.categoria : "", loja: b.loja, canal: b.canal, min: b.min, max: b.max, dias: b.dias, ordem: b.ordem,
  });
  if (b.aba === "hardware") {
    p.set("grupo", "hardware");
    p.set("limite", "500");
    p.set("resumo", "1"); // só as que aparecem de cada categoria, mais a contagem de todas
  }
  if (b.pc !== "[]") {
    p.set("pc", b.pc);
    if (b.soCompat) p.set("so_compat", "1");
  }
  for (const [k, v] of [...p]) if (!v) p.delete(k);
  // "Todas": a API devolve só a página pedida e o total, em vez de todas as ofertas de uma vez
  if (b.aba === "tudo") p.set("pagina", String(b.pagina));
  return p.toString();
}

export interface Filtros {
  hardware: string[];
  categoria: { v: string; n: number }[];
  loja: { v: string; n: number }[];
  canal: { v: string; n: number }[];
  ultima_oferta: string | null;
}
export type RespostaOfertas =
  | Oferta[]
  | { ofertas: Oferta[]; total: number; paginas: number }
  | { ofertas: Oferta[]; resumo: Record<string, ResumoCategoria> };

/** O que o servidor já buscou para a primeira tela (evita as idas à API depois que o JavaScript carrega). */
export interface Inicial {
  usuario: Usuario | null;
  /** dados da conta (só quando logado) */
  dados: { meu_pc: ItemPC[]; alertas: Alertas | null; prefs: Prefs; ultima_visita: string | null } | null;
  aba: NonNullable<Prefs["aba"]>;
  filtros: Filtros | null;
  /** a query string usada e a resposta (null na aba Cupons) */
  ofertas: { params: string; r: RespostaOfertas } | null;
}
