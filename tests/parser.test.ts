import { describe, expect, test } from "vitest";
import banlist from "../db/banlist-hardware.json";
import { banidoDe, categorizar, estimarParcelado, HARDWARE, interpretar, type DadosOferta } from "@/lib/parser";

const CASOS: [string, Partial<DadosOferta>][] = [
  ["Kit Upgrade Ryzen 7 5700X + Placa-Mãe A520\n\nR$ 1259\n\nLink do produto:\nhttps://aoferta.net/00429PVb-Terabyte\n\n(anuncio)",
    { preco: 1259, categoria: "Kit CPU + placa", loja: "Terabyte" }],
  ["Placa de Vídeo MSI NVIDIA GeForce RTX 5050 GAMING OC 8GB 912-V538-009\n\nR$ 2115\n\nhttps://s.shopee.com.br/9KipRSq0CQ\n\nLink do produto:\nhttps://s.shopee.com.br/8V9iRvxVNj",
    { preco: 2115, categoria: "Placa de vídeo", loja: "Shopee", link: "https://s.shopee.com.br/8V9iRvxVNj" }],
  ["Placa De Vídeo Gigabyte Rtx 5060 Eagle Max Oc 8GB Gddr7\n\nR$ 2663 no PIX com cupom: CHEGOU10\n\nLink do produto:\nhttps://aoferta.net/abc-Kabum",
    { preco: 2663, forma_pagamento: "pix", cupom: "CHEGOU10", loja: "KaBuM" }],
  ["Gabinete Gamer Lian Li Vector V100 Mini Redragon\n\nR$ 479 com cupom: KABUM10\n\nLink do produto:\nhttps://aoferta.net/000UFfRZ-Kabum",
    { preco: 479, cupom: "KABUM10", categoria: "Gabinete", loja: "KaBuM" }],
  ["Gabinete Gamer Mancer CV300\n\nR$ 267\n\nResgate todos os cupons desta página:\nhttps://s.shopee.com.br/7fabPFRByO\n\nLink do produto:\nhttps://s.shopee.com.br/2qVLeMjapN",
    { cupom: null, link: "https://s.shopee.com.br/2qVLeMjapN" }],
  ["🎃 PRUUMO DA MADRUGADA 🎃\nPlaca de Vídeo Gigabyte RTX 5070, 12GB, GDDR7\n🛒 Oferta a partir de R$4.199,99\n💳 Ou Parcelado R$4.941,16\nClique aqui e aproveite agora! 👉 https://pruuu.me/abc",
    { preco: 4199.99, categoria: "Placa de vídeo", loja: "Pichau", titulo: "Placa de Vídeo Gigabyte RTX 5070, 12GB, GDDR7" }],
  ["Placa Mae Msi A520M A Pro Processador Amd Ryzen 5 5500F Air Cooler Mach1 Artic\n\nR$ 849", { categoria: "Kit CPU + placa" }],
  ["Placa-Mãe MSI PRO B840M-B AM5 para Ryzen DDR5 mATX\n\nR$ 470", { categoria: "Placa-mãe" }],
  ["Processador AMD Ryzen 5 8400F (AM5/ 6 Cores/ Com Cooler)\n\nR$ 759", { categoria: "Processador" }],
  ["Memória RAM Impact DDR4 preto 16GB 1 HyperX HX426S15IB2/16\n\nR$ 460", { categoria: "Memória RAM" }],
  ["SSD M.2 NVMe 1TB Western Digital WD Green SN350\n\nR$ 777", { categoria: "SSD / HD" }],
  ["Fonte Cooler Master ATX 3.1 750W MWE Gold 750 V3 PFC Ativo 80 Plus Gold\n\nR$ 317", { categoria: "Fonte" }],
  ["Cooler Para Processador Pichau Falcon, ARGB, 120mm\n\nR$ 86", { categoria: "Cooler" }],
  ["Notebook VAIO FE16 AMD Ryzen 5 - 5625U 16GB RAM 512GB SSD\n\nR$ 3339 no PIX", { categoria: "Outros" }],
  ["Monitor LG Gamer 24\" 100Hz 5ms Full HD\n\nR$ 478", { categoria: "Monitor" }],
  ["Computador Home Essential S, Intel Core I5, 16GB DE RAM, SSD 240GB\n\nR$ 847", { categoria: "PC pronto" }],
  ["SSD Kingston NV3 1TB\nDe R$ 999 por R$ 866 no PIX", { preco: 866, preco_antigo: 999, forma_pagamento: "pix" }],
  ["Headset Havit H2002c\n💵 R$ 183 em 7x sem juros\n🏷️ Use cupom: `SOMELI`\n✅ Link do produto:\n<https://amzn.to/xyz>",
    { preco: 183, cupom: "SOMELI", loja: "Amazon", categoria: "Periféricos" }],
  ["Placa Mãe Gigabyte B760M D3HP DDR4 LGA 1700\n\nR$ 643", { categoria: "Placa-mãe", preco_parcelado: null }],
  // valor parcelado
  ["Placa gráfica Gigabyte Radeon Rx 9050 Gaming Oc 8GB\n\n🏷 R$ 1806 em 10x sem juros\n🎫 Use cupom: MEUDESCONTOBLACK",
    { preco: 1806, preco_parcelado: 1806, parcelas: 10, forma_pagamento: "parcelado" }],
  ["🌙 PRUUMO DA MADRUGADA! 🌙\n\nPreço à vista R$319,99 \n\nSSD TGT Egon S35, 480GB\n\nParcelado R$376,46 \n\nCorre 👉https://pruuu.me/x",
    { preco: 319.99, preco_parcelado: 376.46, parcelas: null }],
  ["Placa Mãe MSI PRO B760M-E DDR4\n\nR$ 689,99 no PIX\nou 12x de R$ 67,65 sem juros", { preco: 689.99, preco_parcelado: 811.8, parcelas: 12 }],
  // "6X" + preço na outra linha não é parcela
  ["Placa de Vídeo PELADN RTX 4070 12GD6X\n\nR$ 4.465,00\n\nCupom: BF500AF", { preco: 4465, preco_parcelado: null }],
  // vírgula no milhar (formato americano)
  ["SHOPEE\n\nPlaca de Vídeo PELADN RTX 4070, 12G, GDDR6X\n\nR$ 4,537\n\nCupom 11DO11TECH", { preco: 4537 }],
  ["Placa de Video Gigabyte RTX 3060 Windforce OC, 12GB\n\n🛒 Oferta a partir de R$2,239.99\n\n💳 Ou Parcelado R$2,635.28",
    { preco: 2239.99, preco_parcelado: 2635.28 }],
  ["**Mesa Digitalizadora Huion Kamvas 13**\n\nDe: R$ 1,799.99\n**🔥 Por:** R$ 1.169,99\n\n**À VISTA NO PIX**",
    { preco: 1169.99, preco_antigo: 1799.99 }],
  ["Processador AMD Ryzen 7 5800X3D, AM4\n\nDe: R$ 3.411,75\n**🔥 Por:** R$ 1.752,42\n\n**🎟 CUPOM: X3DBLACK**",
    { preco: 1752.42, preco_antigo: 3411.75, cupom: "X3DBLACK" }],
  ["SSD Kingston 1TB\n\nR$ 249,99", { preco: 249.99 }], // vírgula decimal continua igual
  ["SSD Kingston 2TB\n\nR$ 1.069,99", { preco: 1069.99 }],
  // título começando com letra acentuada não pode perder a primeira letra
  ["Água-viva de pelúcia\n\nR$ 99", { titulo: "Água-viva de pelúcia" }],
  // cabeçalho com o nome da loja antes do produto não vira título
  ["SHOPEE\n\nPlaca de Vídeo PELADN RTX 4070, 12G, GDDR6X\n\nR$ 4,537", { titulo: "Placa de Vídeo PELADN RTX 4070, 12G, GDDR6X", categoria: "Placa de vídeo" }],
  ["ALIEXPRESS  MAGALU\n\nRyzen 5 5600x DDR4 AM4 Processador AMD R5 CPU Novo\n\n💵 R$ 776\n\nCupom: 56XLIBRETXB",
    { titulo: "Ryzen 5 5600x DDR4 AM4 Processador AMD R5 CPU Novo", categoria: "Processador", cupom: "56XLIBRETXB" }],
  ["BLACKDATERA\nWater Cooler Rise Mode Gamer Black 240mm\nR$ 199,90", { titulo: "Water Cooler Rise Mode Gamer Black 240mm" }],
  // sem outra linha antes do preço, o cabeçalho continua sendo o título
  ["CUPOM MERCADO LIVRE\n\nR$ 30 OFF acima de R$ 199", { titulo: "CUPOM MERCADO LIVRE" }],
];

describe("interpretar", () => {
  test.each(CASOS)("%s", (texto, esperado) => {
    const r = interpretar(texto);
    for (const [k, v] of Object.entries(esperado)) expect(r[k as keyof DadosOferta], k).toEqual(v);
  });
});

test("estimativa do parcelado", () => {
  expect(estimarParcelado(1089.99, "pix", "KaBuM")).toEqual([1282.34, true]); // conferido no site: R$ 1.282,34
  expect(estimarParcelado(689.99, null, "Terabyte")).toEqual([811.75, true]); // conferido no site: R$ 811,75
  expect(estimarParcelado(299.99, null, "Pichau", 352.93)).toEqual([352.93, false]); // o do post tem prioridade
  expect(estimarParcelado(1806, "parcelado", "Mercado Livre")).toEqual([1806, false]);
  expect(estimarParcelado(500, null, "Shopee")).toEqual([500, true]);
});

describe("banlist da seção Hardware (db/banlist-hardware.json)", () => {
  test.each([
    ["Xiaomi Poco X8 Pro Max 5G, Versão Global, Processador Dimensity 9500s, Bateria 8500 mAh 256GB-512GB + 12GB RAM", "Outros"],
    ["Headset Gamer Redragon H510-pro Zeus Rgb Wireless 7.1 53mm", "Periféricos"],
    ["Headset Gamer Redragon Nireus, RGB, USB, 7.1 Surround, Drivers De 50mm, Black, H399-RGB", "Periféricos"],
    ["Mouse - Cooler Master MM712 [50% OFF]", "Periféricos"],
    ["Dissipador SSD M.2 2280 NVMe Delta-CN510 ARGB 5V 3 Pinos Aura Sync", "Outros"],
    ["Cooler para Notebook Gamer com 6 fans", "Outros"],
  ])("%s → %s", (titulo, cat) => {
    expect(categorizar(titulo)).toBe(cat);
  });

  test.each([
    ["Memória XPG Spectrix D35G, 8GB, RGB, DDR4, 3200 Mhz, CL16, Preto", "Memória RAM"], // "D35G" não é "5G"
    ["Processador AMD Ryzen 7 5800X3D, 3.4GHz (4.5GHz Max Turbo), Cache 100MB, 8 Núcleos", "Processador"],
    ["Fonte Cooler Master ATX 3.1 750W MWE Gold 750 V3 PFC Ativo 80 Plus Gold", "Fonte"],
    ["Placa Mãe Gigabyte B760M D3HP DDR4 LGA 1700", "Placa-mãe"],
    ["Kit X99 Soyo BSF 2.0 + Xeon 2682 V4 + 8GB DDR4, com suporte ao TPM MSI 14 pinos", "Kit CPU + placa"],
    ["Processador Intel Xeon E5-2680 v4 LGA 2011-3", "Processador"],
  ])("continua em hardware: %s → %s", (titulo, cat) => {
    expect(categorizar(titulo)).toBe(cat);
  });

  test("toda categoria da banlist existe no site", () => {
    for (const cat of Object.keys(banlist.por_categoria)) expect(HARDWARE).toContain(cat);
  });

  test("diz qual termo barrou", () => {
    expect(banidoDe("Processador", "Xiaomi Poco X8 Processador Dimensity")).toBe("xiaomi");
    expect(banidoDe("Monitor", "Monitor Xiaomi 27")).toBeNull(); // fora do hardware a banlist não vale
  });
});
