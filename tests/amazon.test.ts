import { beforeEach, expect, test } from "vitest";
import { buscarOfertasAmazon, configAmazon, ErroAmazon, paraOferta, type ConfigAmazon, type ItemAmazon } from "@/lib/amazon";
import { extrairTitulo } from "@/lib/parser";

const ENV = { AMAZON_CLIENT_ID: "id", AMAZON_CLIENT_SECRET: "segredo", AMAZON_PARTNER_TAG: "radar-20" };

function item(asin: string, preco: number | null, extra: Partial<ItemAmazon> & { base?: number; estoque?: string; condicao?: string; moeda?: string } = {}): ItemAmazon {
  return {
    asin,
    detailPageURL: `https://www.amazon.com.br/dp/${asin}?tag=radar-20&linkCode=ogi&th=1&psc=1`,
    itemInfo: { title: { displayValue: "Placa de Vídeo  RTX 5070 Gigabyte Windforce OC 12GB" } },
    images: { primary: { large: { url: `https://m.media-amazon.com/images/I/${asin}.jpg` } } },
    offersV2: {
      listings: [{
        price: {
          money: preco == null ? undefined : { amount: preco, currency: extra.moeda ?? "BRL" },
          savingBasis: extra.base ? { money: { amount: extra.base, currency: "BRL" }, savingBasisType: "LIST_PRICE" } : undefined,
        },
        availability: { type: extra.estoque ?? "IN_STOCK" },
        condition: { value: extra.condicao ?? "New" },
        merchantInfo: { name: "Amazon.com.br" },
      }],
    },
    ...extra,
  };
}

test("configAmazon: precisa das três credenciais; lê buscas, desconto e páginas", () => {
  expect(configAmazon({})).toBeNull();
  expect(configAmazon({ ...ENV, AMAZON_PARTNER_TAG: " " })).toBeNull();
  const padrao = configAmazon(ENV)!;
  expect(padrao.buscas.length).toBeGreaterThan(5);
  expect(padrao.descontoMinimo).toBe(10);
  expect(padrao.paginas).toBe(1);
  const c = configAmazon({ ...ENV, AMAZON_BUSCAS: "Computers: ssd nvme ; monitor;;", AMAZON_DESCONTO_MINIMO: "150", AMAZON_PAGINAS: "3" })!;
  expect(c.buscas).toEqual([{ indice: "Computers", termos: "ssd nvme" }, { indice: "All", termos: "monitor" }]);
  expect(c.descontoMinimo).toBe(99);
  expect(c.paginas).toBe(3);
});

test("paraOferta: preço, preço 'de', link com a tag, categoria e texto com o título na primeira linha", () => {
  const o = paraOferta(item("B0DXYZ1234", 3899.9, { base: 4599 }))!;
  expect(o.asin).toBe("B0DXYZ1234");
  expect(o.dados).toMatchObject({
    titulo: "Placa de Vídeo RTX 5070 Gigabyte Windforce OC 12GB",
    preco: 3899.9, preco_antigo: 4599, loja: "Amazon", categoria: "Placa de vídeo", cupom: null,
    link: "https://www.amazon.com.br/dp/B0DXYZ1234?tag=radar-20&linkCode=ogi&th=1&psc=1",
  });
  expect(o.dados.chave).toBeTruthy();
  expect(o.imagem).toContain("B0DXYZ1234.jpg");
  expect(o.texto).toContain("15% off");
  expect(o.texto).toContain("Vendido por Amazon.com.br");
  // o recategorizar relê o título do texto: tem que dar o mesmo
  expect(extrairTitulo(o.texto)).toBe(o.dados.titulo);
});

test("paraOferta: descarta sem preço, fora de estoque, usado, outra moeda; 'de' menor que o preço some", () => {
  expect(paraOferta(item("B000000001", null))).toBeNull();
  expect(paraOferta(item("B000000002", 100, { estoque: "OUT_OF_STOCK" }))).toBeNull();
  expect(paraOferta(item("B000000003", 100, { condicao: "Used" }))).toBeNull();
  expect(paraOferta(item("B000000004", 100, { moeda: "USD" }))).toBeNull();
  expect(paraOferta({ asin: "B000000005" })).toBeNull();
  expect(paraOferta(item("B000000006", 100, { base: 90 }))!.dados.preco_antigo).toBeNull();
});

// ------------------------------------------------------------ chamadas HTTP (fetch falso)
type Chamada = { url: string; headers: Record<string, string>; corpo: Record<string, unknown> };

function api(respostas: ((c: Chamada) => [number, unknown])[]) {
  const chamadas: Chamada[] = [];
  let i = 0;
  const f = (async (url: string, init: RequestInit) => {
    const c = { url, headers: init.headers as Record<string, string>, corpo: JSON.parse(String(init.body)) };
    chamadas.push(c);
    if (url.includes("/auth/o2/token")) return Response.json({ access_token: `tok${chamadas.filter((x) => x.url.includes("token")).length}`, expires_in: 3600 });
    const [status, corpo] = respostas[i++](c);
    return Response.json(corpo, { status });
  }) as unknown as typeof fetch;
  return { f, chamadas };
}

const cfg = (buscas: string, paginas = 1): ConfigAmazon => configAmazon({ ...ENV, AMAZON_BUSCAS: buscas, AMAZON_PAGINAS: String(paginas) })!;

beforeEach(() => {
  delete (globalThis as { __radarAmazonToken?: unknown }).__radarAmazonToken;
});

test("buscarOfertasAmazon: token uma vez só, cabeçalhos e corpo da Creators API, sem ASIN repetido", async () => {
  const { f, chamadas } = api([
    () => [200, { searchResult: { items: [item("B0AAAAAAAA", 100, { base: 150 }), item("B0BBBBBBBB", 200)] } }],
    () => [200, { searchResult: { items: [item("B0AAAAAAAA", 100, { base: 150 }), item("B0CCCCCCCC", 300, { estoque: "OUT_OF_STOCK" })] } }],
  ]);
  const r = await buscarOfertasAmazon(cfg("Computers:placa de video;Electronics:fone"), undefined, f, 0);
  expect(r.ofertas.map((o) => o.asin)).toEqual(["B0AAAAAAAA", "B0BBBBBBBB"]);
  expect(r.chamadas).toBe(2);
  expect(r.erros).toBe(0);

  const tokens = chamadas.filter((c) => c.url.includes("token"));
  expect(tokens).toHaveLength(1);
  expect(tokens[0].url).toBe("https://api.amazon.com/auth/o2/token");
  expect(tokens[0].corpo).toEqual({ grant_type: "client_credentials", client_id: "id", client_secret: "segredo", scope: "creatorsapi::default" });

  const busca = chamadas.find((c) => c.url.includes("searchItems"))!;
  expect(busca.url).toBe("https://creatorsapi.amazon/catalog/v1/searchItems");
  expect(busca.headers).toMatchObject({ Authorization: "Bearer tok1", "x-marketplace": "www.amazon.com.br", "Content-Type": "application/json" });
  expect(busca.corpo).toMatchObject({
    partnerTag: "radar-20", marketplace: "www.amazon.com.br", keywords: "placa de video", searchIndex: "Computers",
    minSavingPercent: 10, itemCount: 10, itemPage: 1,
  });
  expect(busca.corpo.resources).toContain("offersV2.listings.price");
});

test("buscarOfertasAmazon: página cheia busca a próxima; página incompleta para", async () => {
  const cheia = Array.from({ length: 10 }, (_, i) => item(`B0PAGE00${String(i).padStart(2, "0")}`, 10 + i));
  const { f, chamadas } = api([
    () => [200, { searchResult: { items: cheia } }],
    () => [200, { searchResult: { items: [item("B0ULTIMA01", 99)] } }],
  ]);
  const r = await buscarOfertasAmazon(cfg("Computers:ssd", 5), undefined, f, 0);
  expect(r.ofertas).toHaveLength(11);
  expect(chamadas.filter((c) => c.url.includes("searchItems")).map((c) => c.corpo.itemPage)).toEqual([1, 2]);
});

test("buscarOfertasAmazon: token vencido (401) renova e repete; 404 é busca vazia; 500 segue para a próxima", async () => {
  const logs: string[] = [];
  const { f, chamadas } = api([
    () => [401, { type: "UnauthorizedException", reason: "TokenExpired", message: "Authentication token has expired." }],
    () => [200, { searchResult: { items: [item("B0DDDDDDDD", 50)] } }],
    () => [404, { type: "ResourceNotFoundException", message: "No results" }],
    () => [500, { type: "InternalServerException", message: "falhou" }],
  ]);
  const r = await buscarOfertasAmazon(cfg("a;b;c"), (s) => logs.push(s), f, 0);
  expect(r.ofertas.map((o) => o.asin)).toEqual(["B0DDDDDDDD"]);
  expect(r.erros).toBe(1);
  expect(chamadas.filter((c) => c.url.includes("token"))).toHaveLength(2);
  expect(chamadas[3].headers.Authorization).toBe("Bearer tok2");
  expect(logs.join("\n")).toContain("InternalServerException");
});

test("buscarOfertasAmazon: conta sem acesso (403) interrompe tudo", async () => {
  const { f } = api([
    () => [403, { type: "AccessDeniedException", reason: "AssociateNotEligible", message: "Your account does not currently meet the eligibility requirements." }],
  ]);
  const erro = await buscarOfertasAmazon(cfg("a;b"), undefined, f, 0).catch((e) => e);
  expect(erro).toBeInstanceOf(ErroAmazon);
  expect(erro.message).toContain("AssociateNotEligible");
});
