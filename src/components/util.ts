/** Formatação e tipos usados pela interface. */
import type { Nivel, Resultado } from "@/lib/compat";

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
