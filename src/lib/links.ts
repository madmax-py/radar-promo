/**
 * Troca o link de afiliado do post pelo link direto do produto na loja.
 *
 * Segue os redirecionamentos do encurtador (aoferta.net, amzn.to, pruuu.me, meli.la...) até a página da loja
 * e tira os parâmetros de rastreio/afiliado. Quando não dá para chegar no produto com segurança, devolve null
 * e o site continua usando o link original do canal.
 */
import { semAcento, unicos, urlparse } from "./texto";

export const HEADERS_NAVEGADOR = {
  "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
  "Accept-Language": "pt-BR,pt;q=0.9",
};

// parâmetros de rastreio/afiliado que podem sair de qualquer link
const RASTREIO = new RegExp(
  "^(utm_.*|tag|linkcode|ref|ref_|aff.*|aw_.*|sv\\d*|sv_.*|matt_.*|psc|gclid|fbclid|" +
    "credential_token|sp_atk|xptdk|uls_trackid|mmp_.*|__mobile__|forceinapp)$",
  "i",
);

export const ENCURTADORES = [
  "aoferta.net", "tidd.ly", "amzn.to", "link.amazon", "pruuu.me", "s.shopee", "meli.la", "promoby.me",
  "promobit.com.br", "a.aliexpress", "bit.ly", "linksynergy", "awin1.com", "mercadolivre.com/sec",
  "mercadolivre.com.br/social",
];

export function host(url: string): string {
  const h = urlparse(url).netloc.toLowerCase();
  return h.startsWith("www.") ? h.slice(4) : h;
}

/**
 * Link limpo do produto, ou null se o link não for de uma página de produto conhecida.
 *
 * generico=true: para loja que não está na lista, mantém o link só sem os parâmetros de rastreio.
 * Só vale para o destino final (depois dos redirecionamentos); antes disso pode ser um encurtador.
 */
export function limpar(url: string, generico = false): string | null {
  const u = urlparse(url);
  const h = host(url);
  const path = u.path;
  let m: RegExpExecArray | null;

  if (h.endsWith("amazon.com.br")) {
    m = /\/(?:dp|gp\/product)\/([A-Z0-9]{10})/.exec(path);
    return m ? `https://www.amazon.com.br/dp/${m[1]}` : null;
  }
  if (h.endsWith("kabum.com.br")) return path.startsWith("/produto/") ? `https://www.kabum.com.br${path}` : null;
  if (h.endsWith("pichau.com.br")) return path.length > 1 ? `https://www.pichau.com.br${path}` : null;
  if (h.endsWith("terabyteshop.com.br")) {
    return path.startsWith("/produto/") ? `https://www.terabyteshop.com.br${path}` : null;
  }
  if (h.endsWith("shopee.com.br")) {
    m = /\/(?:product|[^/]+)\/(\d+)\/(\d+)/.exec(path) ?? /-i\.(\d+)\.(\d+)/.exec(path);
    return m ? `https://shopee.com.br/product/${m[1]}/${m[2]}` : null;
  }
  if (h.endsWith("mercadolivre.com.br")) {
    if (/\/(p|up)\/MLBU?\d+/.test(path) || /^\/MLB-?\d+/.test(path)) return `https://${u.netloc}${path}`;
    return null;
  }
  if (h.endsWith("aliexpress.com")) {
    m = /\/item\/(\d+)\.html/.exec(path);
    return m ? `https://pt.aliexpress.com/item/${m[1]}.html` : null;
  }
  // outras lojas: mantém o caminho e só tira os parâmetros de rastreio
  if (generico && h && !ENCURTADORES.some((e) => (h + path).includes(e))) {
    const q = new URLSearchParams();
    for (const [k, v] of new URLSearchParams(u.query)) if (v !== "" && !RASTREIO.test(k)) q.append(k, v);
    const qs = q.toString();
    return `${u.scheme}://${u.netloc}${path}${qs ? "?" + qs : ""}`;
  }
  return null;
}

/**
 * Põe a tag de associado do site (AMAZON_PARTNER_TAG) no link direto da Amazon, na hora de mostrar.
 * O banco guarda o link limpo, então trocar a tag não exige mexer nas ofertas. Só mexe no link de produto
 * da Amazon Brasil que ainda não tem tag: o link de afiliado de outra pessoa nunca é trocado.
 */
export function comTagAmazon(url: string | null, tag = process.env.AMAZON_PARTNER_TAG?.trim()): string | null {
  if (!url || !tag || !host(url).endsWith("amazon.com.br")) return url;
  const u = urlparse(url);
  if (!/^\/dp\/[A-Z0-9]{10}\/?$/.test(u.path) || new URLSearchParams(u.query).has("tag")) return url;
  return `https://www.amazon.com.br${u.path}?tag=${encodeURIComponent(tag)}`;
}

/** comTagAmazon no link_direto de uma linha de oferta. */
export const comTag = <T extends { link_direto: string | null }>(r: T): T => ({ ...r, link_direto: comTagAmazon(r.link_direto) });

/** Quanto do título aparece no endereço do anúncio (0 a 1). Termos de modelo (com número) valem 3x. */
export function semelhanca(titulo: string, url: string): number {
  const t = semAcento(titulo ?? "").replace(/-/g, "");
  const termos = new Set([...(t.match(/[a-z0-9]+/g) ?? [])].filter((x) => x.length >= 3 || /\d/.test(x)));
  const slug = urlparse(url).path.toLowerCase().replace(/[^a-z0-9]/g, "");
  const peso = (x: string) => (/\d/.test(x) ? 3 : 1);
  let total = 0;
  let achou = 0;
  for (const x of termos) {
    total += peso(x);
    if (slug.includes(x)) achou += peso(x);
  }
  return total ? achou / total : 0;
}

const RE_ML = /https:\/\/(?:www|produto)\.mercadolivre\.com\.br\/[^"'\s<>]*?(?:\/p\/MLB\d+|\/up\/MLBU\d+|\/MLB-\d+[^"'\s<>?#]*)/g;

/** Página 'social' do afiliado no Mercado Livre: acha o anúncio que bate com o título da oferta. */
export function produtoML(pagina: string, titulo: string): string | null {
  const links = unicos([...pagina.matchAll(RE_ML)].map((m) => m[0]));
  let melhor: string | null = null;
  let nota = 0;
  for (const l of links) {
    // empate: fica o primeiro, que é o produto em destaque na página
    const n = semelhanca(titulo, l);
    if (n > nota) [melhor, nota] = [l, n];
  }
  return nota >= 0.6 ? melhor : null;
}

/** O site bloqueou temporariamente por excesso de acessos. */
export class Bloqueado extends Error {}

export type Buscar = (url: string) => Promise<{ status: number; url: string; text: string }>;

export const buscarPadrao: Buscar = async (url) => {
  const r = await fetch(url, { headers: HEADERS_NAVEGADOR, redirect: "follow", signal: AbortSignal.timeout(15000) });
  return { status: r.status, url: r.url, text: await r.text() };
};

/** Link direto da loja, ou null. Lança erro de rede (para tentar depois) ou Bloqueado. */
export async function resolver(url: string | null, titulo = "", buscar: Buscar = buscarPadrao, saltos = 0): Promise<string | null> {
  if (!url) return null;
  const direto = limpar(url);
  if (direto) return direto;
  if (saltos >= 3) return null;
  const r = await buscar(url);
  if (r.status === 429 || ([403, 503].includes(r.status) &&
      /limite de acessos|acesso bloqueado|too many requests/i.test(r.text.slice(0, 5000)))) {
    throw new Bloqueado(host(r.url)); // o site limitou a gente: tentar de novo mais tarde, não é "sem link"
  }
  const final = r.url;
  const limpo = limpar(final, true);
  if (limpo) return limpo;
  const h = host(final);
  if (h.endsWith("mercadolivre.com.br") && final.includes("/social/")) return limpar(produtoML(r.text, titulo) ?? "");
  if (h.endsWith("promobit.com.br")) {
    // página "você está sendo redirecionado... clique aqui"
    const m = /href="([^"]+)"[^>]*>\s*clique aqui/i.exec(r.text);
    if (m) return resolver(desescapar(m[1]), titulo, buscar, saltos + 1);
  }
  return null;
}

function desescapar(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}
