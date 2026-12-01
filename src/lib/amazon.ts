/**
 * Ofertas direto da Amazon pela Creators API (a sucessora da PA-API 5, que foi desligada em 2026).
 *
 * Docs: https://affiliate-program.amazon.com/creatorsapi/docs/en-us/get-started
 *  - token OAuth (client credentials) em api.amazon.com, válido por 1 hora: guardamos e reaproveitamos
 *  - SearchItems em creatorsapi.amazon, com o desconto mínimo (minSavingPercent) e o preço do OffersV2
 *  - limite inicial: 1 chamada por segundo e 8.640 por dia. Sem vendas pela API em 30 dias, o acesso é cortado
 *
 * As ofertas entram na tabela "ofertas" como se fossem posts de um canal "amazon-api" (o hífen não existe em
 * nome de canal do Telegram, então não colide). Cada produto ganha uma linha nova só quando o preço muda,
 * igual a um canal que posta a mesma oferta de novo: o histórico de preço e os alertas funcionam sem mudança.
 */
import { categorizar, chaveProduto, type DadosOferta } from "./parser";

export const CANAL_AMAZON = "amazon-api";
const MARKETPLACE = "www.amazon.com.br";
const URL_TOKEN = "https://api.amazon.com/auth/o2/token"; // região NA (Brasil), credencial versão 3.1
const URL_API = "https://creatorsapi.amazon/catalog/v1";

const RECURSOS = [
  "itemInfo.title",
  "images.primary.large",
  "offersV2.listings.price",
  "offersV2.listings.availability",
  "offersV2.listings.condition",
  "offersV2.listings.merchantInfo",
  "offersV2.listings.dealDetails",
];

/** Buscas padrão: "Índice:termos". Troque com AMAZON_BUSCAS (separadas por ponto e vírgula). */
const BUSCAS_PADRAO = [
  "Computers:placa de vídeo", "Computers:processador", "Computers:placa mãe", "Computers:memória ram ddr5",
  "Computers:memória ram ddr4", "Computers:ssd nvme", "Computers:fonte atx", "Computers:gabinete gamer",
  "Computers:water cooler", "Computers:monitor gamer", "Computers:notebook gamer", "VideoGames:console",
];

export interface ConfigAmazon {
  clientId: string;
  clientSecret: string;
  partnerTag: string;
  buscas: { indice: string; termos: string }[];
  descontoMinimo: number; // %
  paginas: number; // páginas de 10 itens por busca
}

export function configAmazon(env: Record<string, string | undefined> = process.env): ConfigAmazon | null {
  const clientId = env.AMAZON_CLIENT_ID?.trim();
  const clientSecret = env.AMAZON_CLIENT_SECRET?.trim();
  const partnerTag = env.AMAZON_PARTNER_TAG?.trim();
  if (!clientId || !clientSecret || !partnerTag) return null;
  const brutas = env.AMAZON_BUSCAS?.trim() ? env.AMAZON_BUSCAS.split(";") : BUSCAS_PADRAO;
  const buscas = brutas.map((b) => b.trim()).filter(Boolean).map((b) => {
    const i = b.indexOf(":");
    return i > 0 ? { indice: b.slice(0, i).trim(), termos: b.slice(i + 1).trim() } : { indice: "All", termos: b };
  }).filter((b) => b.termos);
  const n = (v: string | undefined, padrao: number, min: number, max: number) => {
    const x = parseInt(v ?? "", 10);
    return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : padrao;
  };
  return {
    clientId, clientSecret, partnerTag, buscas,
    descontoMinimo: n(env.AMAZON_DESCONTO_MINIMO, 10, 1, 99),
    paginas: n(env.AMAZON_PAGINAS, 1, 1, 10),
  };
}

/** Erro devolvido pela API ({ type, message, reason }). */
export class ErroAmazon extends Error {
  constructor(public status: number, public tipo: string, public motivo: string | null, mensagem: string) {
    super(`Amazon ${status} ${tipo}${motivo ? `/${motivo}` : ""}: ${mensagem}`);
  }
}

type Fetch = typeof fetch;

// ------------------------------------------------------------ token (cache por processo)
const gt = globalThis as unknown as { __radarAmazonToken?: { valor: string; expira: number; id: string } };

async function token(cfg: ConfigAmazon, f: Fetch, renovar = false): Promise<string> {
  const t = gt.__radarAmazonToken;
  if (!renovar && t && t.id === cfg.clientId && t.expira > Date.now() + 60_000) return t.valor;
  const r = await f(URL_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "client_credentials", client_id: cfg.clientId, client_secret: cfg.clientSecret, scope: "creatorsapi::default",
    }),
    signal: AbortSignal.timeout(15000),
  });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!r.ok || !j.access_token) {
    throw new ErroAmazon(r.status, j.error ?? "TokenError", null, j.error_description ?? "não foi possível obter o token");
  }
  gt.__radarAmazonToken = { valor: j.access_token, expira: Date.now() + (j.expires_in ?? 3600) * 1000, id: cfg.clientId };
  return j.access_token;
}

/** Chama uma operação (searchItems, getItems...). Token vencido: renova e tenta uma vez mais. */
async function chamar<T>(cfg: ConfigAmazon, operacao: string, corpo: object, f: Fetch, tentativa = 0): Promise<T> {
  const r = await f(`${URL_API}/${operacao}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${await token(cfg, f, tentativa > 0)}`,
      "x-marketplace": MARKETPLACE,
    },
    body: JSON.stringify({ partnerTag: cfg.partnerTag, marketplace: MARKETPLACE, ...corpo }),
    signal: AbortSignal.timeout(20000),
  });
  const j = (await r.json().catch(() => ({}))) as T & { type?: string; message?: string; reason?: string };
  if (r.ok) return j;
  if (r.status === 401 && tentativa === 0) return chamar(cfg, operacao, corpo, f, 1);
  throw new ErroAmazon(r.status, j.type ?? "Erro", j.reason ?? null, j.message ?? r.statusText);
}

// ------------------------------------------------------------ resposta → oferta
interface Dinheiro { amount?: number; currency?: string }
interface Listagem {
  price?: { money?: Dinheiro; savingBasis?: { money?: Dinheiro; savingBasisType?: string }; savings?: { money?: Dinheiro; percentage?: number } };
  availability?: { type?: string };
  condition?: { value?: string };
  merchantInfo?: { name?: string };
  dealDetails?: { badge?: string; endTime?: string };
  type?: string;
}
export interface ItemAmazon {
  asin: string;
  detailPageURL?: string;
  itemInfo?: { title?: { displayValue?: string } };
  images?: { primary?: { large?: { url?: string }; medium?: { url?: string } } };
  offersV2?: { listings?: Listagem[] };
}

export interface OfertaAmazon {
  asin: string;
  texto: string; // o "post": a primeira linha é o título (o recategorizar relê o título daqui)
  dados: DadosOferta;
  imagem: string | null;
}

const brl = (x: number) => x.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Converte um item da API em oferta. Null quando não tem preço, está indisponível ou não é produto novo. */
export function paraOferta(item: ItemAmazon): OfertaAmazon | null {
  const titulo = item.itemInfo?.title?.displayValue?.replace(/\s+/g, " ").trim().slice(0, 200);
  const l = item.offersV2?.listings?.[0];
  const preco = l?.price?.money?.amount;
  if (!item.asin || !titulo || !l || !preco || preco <= 0) return null;
  if (l.price?.money?.currency && l.price.money.currency !== "BRL") return null;
  if (["OUT_OF_STOCK", "UNAVAILABLE"].includes(l.availability?.type ?? "")) return null;
  if (l.condition?.value && l.condition.value !== "New") return null;
  const base = l.price?.savingBasis?.money?.amount;
  const antigo = base && base > preco ? base : null;
  const link = item.detailPageURL || `https://www.amazon.com.br/dp/${item.asin}`;
  const vendedor = l.merchantInfo?.name?.trim();
  const linhas = [
    titulo,
    antigo ? `De ${brl(antigo)} por ${brl(preco)} (${Math.round((1 - preco / antigo) * 100)}% off)` : `Por ${brl(preco)}`,
    l.dealDetails?.badge ? `🔥 ${l.dealDetails.badge}` : "",
    vendedor ? `Vendido por ${vendedor}` : "",
    link,
  ].filter(Boolean);
  return {
    asin: item.asin,
    texto: linhas.join("\n"),
    imagem: item.images?.primary?.large?.url ?? item.images?.primary?.medium?.url ?? null,
    dados: {
      titulo, preco, preco_antigo: antigo, preco_parcelado: null, parcelas: null, forma_pagamento: null, cupom: null,
      loja: "Amazon", categoria: categorizar(titulo), link, chave: chaveProduto(titulo), anuncio: false,
    },
  };
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Faz as buscas configuradas e devolve as ofertas com desconto (sem ASIN repetido).
 * Uma chamada por segundo (o limite inicial da API). Erro de busca: registra e segue com as outras,
 * menos quando é de conta/credencial (401/403), que vale para todas.
 */
export async function buscarOfertasAmazon(
  cfg: ConfigAmazon, log: (s: string) => void = () => {}, f: Fetch = fetch, intervaloMs = 1100,
) {
  const vistas = new Map<string, OfertaAmazon>();
  let chamadas = 0;
  let erros = 0;
  for (const b of cfg.buscas) {
    for (let pagina = 1; pagina <= cfg.paginas; pagina++) {
      if (chamadas++) await esperar(intervaloMs);
      let itens: ItemAmazon[];
      try {
        const r = await chamar<{ searchResult?: { items?: ItemAmazon[]; totalResultCount?: number } }>(cfg, "searchItems", {
          keywords: b.termos, searchIndex: b.indice, itemCount: 10, itemPage: pagina, minSavingPercent: cfg.descontoMinimo,
          condition: "New", availability: "Available", currencyOfPreference: "BRL", languagesOfPreference: ["pt_BR"],
          resources: RECURSOS,
        }, f);
        itens = r.searchResult?.items ?? [];
      } catch (e) {
        if (e instanceof ErroAmazon && [401, 403].includes(e.status)) throw e;
        if (e instanceof ErroAmazon && e.status === 404) break; // nenhum resultado para a busca
        erros++;
        log(`  amazon "${b.termos}": ${e instanceof Error ? e.message : String(e)}`);
        if (e instanceof ErroAmazon && e.status === 429) await esperar(intervaloMs * 5); // estourou o limite por segundo
        break;
      }
      for (const it of itens) {
        const o = paraOferta(it);
        if (o && !vistas.has(o.asin)) vistas.set(o.asin, o);
      }
      if (itens.length < 10) break; // última página
    }
  }
  return { ofertas: [...vistas.values()], chamadas, erros };
}
