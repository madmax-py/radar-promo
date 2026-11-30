import { expect, test } from "vitest";
import { capacidadeRam, capacidadeSsd, montar, type ItemMontagem, type LinhaOferta, type RespostaMontagem } from "@/lib/montador";
import { interpretar } from "@/lib/parser";

const AGORA = Date.now();
const DIA = 86400_000;

function linha(i: number, texto: string, diasAtras: number): LinhaOferta {
  const d = interpretar(texto);
  return {
    canal: "teste", msg_id: i, data: new Date(AGORA - diasAtras * DIA).toISOString(), titulo: d.titulo, preco: d.preco!,
    preco_antigo: d.preco_antigo, preco_parcelado: d.preco_parcelado, parcelas: d.parcelas, forma_pagamento: d.forma_pagamento,
    cupom: d.cupom, loja: d.loja, categoria: d.categoria, link: d.link, link_direto: null, imagem: null, chave: d.chave,
  };
}

/** ofertas: [titulo, preco, dias_atras]. Filtra pelo período como a consulta do banco faz. */
function banco(ofertas: [string, number, number][]) {
  return ofertas.map(([t, p, d], i) => linha(i, `${t}\nR$ ${p}\nhttps://www.kabum.com.br/produto/${i}`, d));
}
const noPeriodo = (l: LinhaOferta[], dias: number) => l.filter((r) => new Date(r.data).getTime() >= AGORA - dias * DIA);
const rodar = (l: LinhaOferta[], orc: number, dias = 7, gpu = true, parc = false) => montar(noPeriodo(l, dias), orc, dias, gpu, parc);
const ok = (r: RespostaMontagem) => {
  if (!r.ok) throw new Error(r.erro);
  return r;
};

const BASE: [string, number, number][] = [
  ["Processador AMD Ryzen 5 5600 AM4", 600, 1],
  ["Processador AMD Ryzen 7 5700X3D AM4 sem cooler", 1300, 1],
  ["Placa Mãe Asus Prime A520M-R AM4 DDR4 Micro-ATX", 400, 1],
  ["Memória RAM Kingston Fury 8GB DDR4 3200MHz", 150, 1],
  ["Memória Notebook DDR4 16GB SODIMM", 100, 1], // não serve em PC
  ["SSD Kingston NV2 1TB NVMe M.2", 350, 1],
  ["Fonte MSI MAG A650BN 650W 80 Plus Bronze", 300, 1],
  ["Fonte Genérica 400W", 120, 1],
  ["Gabinete Gamer Mancer CV300, Mid-Tower, Lateral de Vidro", 200, 1],
  ["Cooler Para Processador Pichau Falcon 120mm", 80, 1],
  ["Placa de Vídeo Gigabyte RTX 5060 8GB", 2200, 1],
  ["Placa de Vídeo ASUS RTX 5070 Ti 16GB", 5500, 1],
  ["Placa de Vídeo ASUS RTX 5070 Ti 16GB Prime", 9, 2], // erro de leitura: não pode ser escolhida
  ["Placa de Vídeo Zotac RTX 5070 Ti 16GB", 5600, 2],
];

const porCat = (r: { itens: ItemMontagem[] }) => Object.fromEntries(r.itens.map((i) => [i.categoria, i])) as Record<string, ItemMontagem>;

test("capacidades", () => {
  expect(capacidadeRam("Memória DDR5 Kingston FURY Beast, 16GB (2x8GB), 5600MHz")).toBe(16);
  expect(capacidadeRam("Memória RAM HyperX 8GB DDR4")).toBe(8);
  expect(capacidadeSsd("SSD 2TB NVMe")).toBe(2000);
  expect(capacidadeSsd("Ssd Kingston A400 480gb Sata")).toBe(480);
});

test("melhor dentro do orçamento", () => {
  let r = ok(rodar(banco(BASE), 5000));
  let cats = porCat(r);
  expect(cats["Placa de vídeo"].titulo).toContain("RTX 5060");
  expect(cats["Memória RAM"].quantidade).toBe(2);
  expect(cats["Memória RAM"].titulo).not.toContain("SODIMM");
  expect(cats["Fonte"].titulo).toContain("650W"); // 400W não chega no recomendado
  expect(r.total).toBeLessThanOrEqual(5000);
  expect(r.sobra).toBeCloseTo(5000 - r.total, 2);
  expect(r.compat.some((c) => c.nivel === "erro")).toBe(false);

  // mais dinheiro: placa mais forte (sem a de R$ 9). Ela pede fonte de ~750W, então precisa ter uma.
  r = ok(rodar(banco([...BASE, ["Fonte Cooler Master MWE Gold 750W 80 Plus Gold", 450, 1]]), 9000));
  cats = porCat(r);
  expect(cats["Placa de vídeo"].titulo).toContain("5070 Ti");
  expect(cats["Placa de vídeo"].preco).toBe(5500);
  expect(cats["Fonte"].titulo).toContain("750W");
  if (cats["Processador"].titulo.includes("5700X3D")) expect(cats["Cooler"]).toBeDefined();
});

test("sem placa de vídeo", () => {
  const r = ok(rodar(banco([...BASE, ["Processador AMD Ryzen 5 5600G AM4", 650, 1]]), 3000, 7, false));
  const cats = porCat(r);
  expect(cats["Placa de vídeo"]).toBeUndefined();
  expect(cats["Processador"].titulo).toContain("5600G"); // precisa de vídeo integrado
});

test("período e orçamento", () => {
  const l = banco(BASE.map(([t, p, d]) => [t, p, t.includes("Fonte MSI") ? 20 : d]));
  expect(rodar(l, 5000, 7).ok).toBe(false); // a fonte boa ficou fora do período; 400W não basta
  expect(rodar(l, 5000, 30).ok).toBe(true); // período maior: entra de novo
  const r = rodar(banco(BASE), 1000);
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.erro).toContain("mais barato sai por");
});

test("parcelado", () => {
  const l = banco(BASE); // links da KaBuM: cartão ≈ Pix ÷ 0,85
  const avista = ok(rodar(l, 5000));
  expect(avista.parcelado).toBe(false);
  expect(avista.total).toBe(avista.total_avista);
  expect(Math.abs(avista.total_parcelado - avista.total_avista / 0.85)).toBeLessThan(1);

  // o PC cabe em 5000 à vista, mas não no cartão: no modo parcelado o orçamento vale para o cartão
  const p1 = rodar(l, 5000, 7, true, true);
  expect(p1.ok).toBe(false);
  if (!p1.ok) expect(p1.erro).toContain("mais barato sai por");
  const parc = ok(rodar(l, 6000, 7, true, true));
  expect(parc.parcelado).toBe(true);
  expect(parc.total).toBe(parc.total_parcelado);
  expect(parc.total).toBeLessThanOrEqual(6000);
  expect(parc.total_avista).toBe(avista.total); // mesmas peças, só muda a forma de pagar
  expect(parc.itens.every((i) => i.parcelado_estimado)).toBe(true);

  // o post informou o parcelado: vale o do post, e ele decide qual oferta é mais barata no cartão
  const extra = linha(99, "Placa de Vídeo Gigabyte RTX 5060 8GB\nR$ 2100 no PIX\nou R$ 2150 em 10x sem juros\nhttps://www.kabum.com.br/produto/99", 0);
  const gpu = porCat(ok(rodar([...banco(BASE), extra], 6000, 7, true, true)))["Placa de vídeo"];
  expect(gpu.preco_parcelado).toBe(2150);
  expect(gpu.parcelas).toBe(10);
  expect(gpu.parcelado_estimado).toBe(false);
});
