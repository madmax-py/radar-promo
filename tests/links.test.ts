import { expect, test } from "vitest";
import { comTagAmazon, limpar, produtoML, resolver } from "@/lib/links";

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

test("comTagAmazon: põe a tag do site só no link direto da Amazon sem tag", () => {
  const tag = "radarprom07a9-20";
  expect(comTagAmazon("https://www.amazon.com.br/dp/B0F1DBX48S", tag)).toBe("https://www.amazon.com.br/dp/B0F1DBX48S?tag=radarprom07a9-20");
  // link de afiliado de outra pessoa (ou da API, que já vem com a tag): não mexe
  const outro = "https://www.amazon.com.br/dp/B0F1DBX48S?tag=tannerr-20&linkCode=ogi";
  expect(comTagAmazon(outro, tag)).toBe(outro);
  // outras lojas, encurtadores, páginas que não são de produto, sem tag configurada
  for (const u of ["https://www.kabum.com.br/produto/1/x", "https://amzn.to/3abc", "https://www.amazon.com.br/s?k=ssd"]) {
    expect(comTagAmazon(u, tag)).toBe(u);
  }
  expect(comTagAmazon("https://www.amazon.com.br/dp/B0F1DBX48S", "")).toBe("https://www.amazon.com.br/dp/B0F1DBX48S");
  expect(comTagAmazon(null, tag)).toBeNull();
});
