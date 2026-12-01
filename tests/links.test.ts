import { expect, test } from "vitest";
import { comTagAmazon, limpar, produtoMeuPC, produtoML, produtoNaPagina, resolver, type Buscar } from "@/lib/links";

const CASOS: [string, string | null][] = [
  ["https://www.amazon.com.br/dp/B0F1DBX48S?tag=tannerr-20&linkCode=ogi&language=pt-BR&th=1", "https://www.amazon.com.br/dp/B0F1DBX48S"],
  ["https://www.kabum.com.br/produto/1064748/placa-mae-msi?aw_affid=2589641&sv1=affiliate&sv_campaign=x",
    "https://www.kabum.com.br/produto/1064748/placa-mae-msi"],
  ["https://www.terabyteshop.com.br/produto/43585/gabinete-gamer-brx?p=1798490", "https://www.terabyteshop.com.br/produto/43585/gabinete-gamer-brx"],
  ["https://shopee.com.br/opaanlp/1469341119/58269673105?__mobile__=1&credential_token=abc", "https://shopee.com.br/product/1469341119/58269673105"],
  ["https://shopee.com.br/Cadeira-Gamer-i.123.456?sp_atk=x", "https://shopee.com.br/product/123/456"],
  ["https://www.mercadolivre.com.br/placa-mae-asus/p/MLB53756736?matt_word=fraguas84&matt_tool=1",
    "https://www.mercadolivre.com.br/placa-mae-asus/p/MLB53756736"],
  // encurtadores e páginas que não são de produto: precisam ser seguidos, não limpos
  ["https://meli.la/2nfVTPq", null],
  ["https://aoferta.net/00ABC-Kabum", null],
  ["https://www.mercadolivre.com.br/social/fraguas84?matt_word=x", null],
  ["https://www.kabum.com.br/hardware/placa-de-video-vga", null],
];

test("limpar", () => {
  for (const [entrada, esperado] of CASOS) expect(limpar(entrada), entrada).toBe(esperado);
  // loja desconhecida: só no destino final, e mantendo parâmetros que não são de rastreio
  expect(limpar("https://loja.exemplo.com/item?id=9&utm_source=tg")).toBeNull();
  expect(limpar("https://loja.exemplo.com/item?id=9&utm_source=tg", true)).toBe("https://loja.exemplo.com/item?id=9");
  expect(limpar("https://bit.ly/abc", true)).toBeNull();
});

test("página social do Mercado Livre", () => {
  const pagina = `
    <a href="https://www.mercadolivre.com.br/placa-mae-asus-tuf-gaming-a620amplus-amd-am5-matx-ddr5/up/MLBU3899489874?x=1">
    <a href="https://www.mercadolivre.com.br/placa-mae-asus-tuf-gaming-b850m-plus-wifi-b850-ddr5-amd-am5-preto/p/MLB45867425">
    <a href="https://www.mercadolivre.com.br/kaiak-masculino-natura-100ml/up/MLBU1">`;
  const titulo = "Placa Mãe Asus Tuf Gaming A620am-plus Amd Am5 Matx Ddr5 Preto";
  expect(produtoML(pagina, titulo)).toContain("MLBU3899489874"); // não confunde com a B850M-Plus
  expect(produtoML(pagina, "Processador Ryzen 7 5800X3D")).toBeNull();
});

test("link de loja não acessa a internet", async () => {
  const semRede = async () => {
    throw new Error("não devia acessar a internet");
  };
  expect(await resolver(CASOS[0][0], "", semRede)).toBe(CASOS[0][1]);
});

test("segue o encurtador até a loja", async () => {
  const falso = async () => ({ status: 200, url: "https://www.kabum.com.br/produto/1/x?aw_affid=1", text: "" });
  expect(await resolver("https://aoferta.net/00ABC-Kabum", "", falso)).toBe("https://www.kabum.com.br/produto/1/x");
});

test("comTagAmazon: põe a tag do site em link da Amazon sem tag", () => {
  const tag = "radarprom07a9-20";
  expect(comTagAmazon("https://www.amazon.com.br/dp/B0F1DBX48S", tag)).toBe("https://www.amazon.com.br/dp/B0F1DBX48S?tag=radarprom07a9-20");
  expect(comTagAmazon("https://www.amazon.com.br/s?k=ssd", tag)).toBe("https://www.amazon.com.br/s?k=ssd&tag=radarprom07a9-20");
  expect(comTagAmazon("https://www.amazon.com.br/", tag)).toBe("https://www.amazon.com.br/?tag=radarprom07a9-20");
  // link que ainda tem tag (o da Creators API, ou um que o coletor não limpou): não mexe
  const outro = "https://www.amazon.com.br/dp/B0F1DBX48S?tag=tannerr-20&linkCode=ogi";
  expect(comTagAmazon(outro, tag)).toBe(outro);
  // outras lojas, encurtadores, sem tag configurada
  for (const u of ["https://www.kabum.com.br/produto/1/x", "https://amzn.to/3abc"]) expect(comTagAmazon(u, tag)).toBe(u);
  expect(comTagAmazon("https://www.amazon.com.br/dp/B0F1DBX48S", "")).toBe("https://www.amazon.com.br/dp/B0F1DBX48S");
  expect(comTagAmazon(null, tag)).toBeNull();
});

test("limpar: página da Amazon que não é produto perde a tag de quem postou (só no destino final)", () => {
  const promo = "https://www.amazon.com.br/promotion/psp/A23K47B5WMWZDG?linkCode=ll1&language=pt-BR&ascsubtag=srctok-1&btn_type=ss&btn_ref=srctok-1&tag=aceleratag-20";
  expect(limpar(promo)).toBeNull(); // antes do redirecionamento: segue o link
  expect(limpar(promo, true)).toBe("https://www.amazon.com.br/promotion/psp/A23K47B5WMWZDG?language=pt-BR");
  expect(limpar("https://www.amazon.com.br?tag=cmdias-20&linkCode=sl2", true)).toBe("https://www.amazon.com.br/");
  // página intermediária não é tratada como loja
  expect(limpar("https://meupc.net/peca/1wzKTK/monitor?utm_source=bot_telegram", true)).toBeNull();
  expect(limpar("https://afiliadoflow.com.br/clients/x/pagina_comentario.php?s=1", true)).toBeNull();
});

const PAGINA_MEUPC = `<a href="https://meupc.net/link/Amazon/1wzKTK">Amazon</a> <a href="https://meupc.net/link/Kabum/1wzKTK">KaBuM</a>
  <a href="https://meupc.net/link/Pichau/1wzKTK">Pichau</a> <a href="https://meupc.net/link/Terabyte/1wzKTK">Terabyte</a>`;

test("produtoMeuPC: escolhe o botão da loja da oferta", () => {
  expect(produtoMeuPC(PAGINA_MEUPC, "Amazon")).toBe("https://meupc.net/link/Amazon/1wzKTK");
  expect(produtoMeuPC(PAGINA_MEUPC, "KaBuM")).toBe("https://meupc.net/link/Kabum/1wzKTK");
  expect(produtoMeuPC(PAGINA_MEUPC, "Mercado Livre")).toBeNull(); // a página não tem essa loja
  expect(produtoMeuPC(PAGINA_MEUPC, null)).toBeNull(); // várias lojas e nenhuma pista
  expect(produtoMeuPC(`<a href="https://meupc.net/link/Pichau/abc">`, null)).toBe("https://meupc.net/link/Pichau/abc");
});

test("produtoNaPagina: acha o produto dentro da página intermediária", () => {
  const um = `<a href="https://www.amazon.com.br/dp/B0CFZQM922?tag=cmdias-20&amp;linkCode=ogi&amp;th=1">Comprar</a>`;
  expect(produtoNaPagina(um, null)).toBe("https://www.amazon.com.br/dp/B0CFZQM922");
  const dois = um + ` <a href="https://www.kabum.com.br/produto/123/ssd?aw=1">KaBuM</a>`;
  expect(produtoNaPagina(dois, "Amazon")).toBe("https://www.amazon.com.br/dp/B0CFZQM922");
  expect(produtoNaPagina(dois, "KaBuM")).toBe("https://www.kabum.com.br/produto/123/ssd");
  expect(produtoNaPagina(dois, null)).toBeNull();
  expect(produtoNaPagina("<p>nada</p>", "Amazon")).toBeNull();
  // sem produto, mas com uma página da Amazon só (promoção)
  const promo = `<a href="https://www.amazon.com.br/promotion/psp/A1T14S16ZZGXXO?tag=cmdias-20&amp;linkCode=sl2">ver</a>`;
  expect(produtoNaPagina(promo, "Amazon")).toBe("https://www.amazon.com.br/promotion/psp/A1T14S16ZZGXXO");
});

test("resolver: meupc.net → botão da loja → produto na Amazon", async () => {
  const visitados: string[] = [];
  const falso: Buscar = async (url) => {
    visitados.push(url);
    if (url.startsWith("https://meupc.net/peca/")) return { status: 200, url: url.split("?")[0], text: PAGINA_MEUPC };
    if (url === "https://meupc.net/link/Amazon/1wzKTK") {
      return { status: 200, url: "https://www.amazon.com.br/dp/B0F1W86MWX?tag=craftmybox-20&linkCode=ogi&th=1&psc=1&aod=1", text: "" };
    }
    throw new Error("inesperado: " + url);
  };
  const link = "https://meupc.net/peca/1wzKTK/monitor-acer?utm_source=bot_telegram";
  expect(await resolver(link, "Monitor Acer", falso, 0, "Amazon")).toBe("https://www.amazon.com.br/dp/B0F1W86MWX");
  expect(visitados).toHaveLength(2);
  expect(await resolver(link, "Monitor Acer", falso, 0, null)).toBeNull(); // várias lojas, sem saber qual
});

test("resolver: afiliadoflow e amzn.to para página de promoção", async () => {
  const flow: Buscar = async (url) => ({
    status: 200, url, text: `<a href="https://www.amazon.com.br/dp/B0CFZQM922?tag=cmdias-20&amp;linkCode=ogi">ver</a>`,
  });
  expect(await resolver("https://afiliadoflow.com.br/clients/x/pagina_comentario.php?s=1", "", flow, 0, "Amazon"))
    .toBe("https://www.amazon.com.br/dp/B0CFZQM922");
  const promo: Buscar = async () => ({
    status: 200, url: "https://www.amazon.com.br/promotion/psp/A23K47B5WMWZDG?linkCode=ll1&tag=aceleratag-20", text: "",
  });
  expect(await resolver("https://amzn.to/3XYqHvu", "", promo)).toBe("https://www.amazon.com.br/promotion/psp/A23K47B5WMWZDG");
});
