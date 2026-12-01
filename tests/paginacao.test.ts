import { expect, test } from "vitest";
import { paginasVisiveis } from "@/components/util";
import { paginacao, resumirPorCategoria } from "@/lib/ofertas";

test("paginacao: página válida, total de páginas e OFFSET", () => {
  expect(paginacao("1", 24, 100)).toEqual({ pagina: 1, paginas: 5, offset: 0 });
  expect(paginacao("3", 24, 100)).toEqual({ pagina: 3, paginas: 5, offset: 48 });
  // fora do intervalo ou inválida: cai na primeira ou na última
  expect(paginacao("9", 24, 100)).toEqual({ pagina: 5, paginas: 5, offset: 96 });
  expect(paginacao("0", 24, 100).pagina).toBe(1);
  expect(paginacao("abc", 24, 100).pagina).toBe(1);
  expect(paginacao(null, 24, 100).pagina).toBe(1);
  // sem resultados: uma página vazia
  expect(paginacao("2", 24, 0)).toEqual({ pagina: 1, paginas: 1, offset: 0 });
});

test("paginasVisiveis: poucas páginas aparecem todas", () => {
  expect(paginasVisiveis(1, 1)).toEqual([1]);
  expect(paginasVisiveis(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
});

test("paginasVisiveis: muitas páginas usam … nos buracos", () => {
  expect(paginasVisiveis(1, 20)).toEqual([1, 2, 3, 4, "…", 20]);
  expect(paginasVisiveis(6, 20)).toEqual([1, "…", 5, 6, 7, "…", 20]);
  expect(paginasVisiveis(20, 20)).toEqual([1, "…", 17, 18, 19, 20]);
  // buraco de uma página só mostra o número em vez de "…"
  expect(paginasVisiveis(4, 20)).toEqual([1, 2, 3, 4, 5, "…", 20]);
});

test("resumirPorCategoria: só as primeiras de cada categoria, com a contagem, o menor preço e as datas de todas", () => {
  const o = (categoria: string, preco: number, data: string) => ({ categoria, preco, data });
  const lista = [o("GPU", 300, "d1"), o("CPU", 50, "d2"), o("GPU", 100, "d3"), o("GPU", 200, "d4"), o("CPU", 80, "d5")];
  const { ofertas, resumo } = resumirPorCategoria(lista, 2);
  expect(ofertas).toEqual([lista[0], lista[1], lista[2], lista[4]]); // a 3ª GPU fica de fora, a ordem se mantém
  expect(resumo).toEqual({ GPU: { n: 3, min: 100, datas: ["d1", "d3", "d4"] }, CPU: { n: 2, min: 50, datas: ["d2", "d5"] } });
});
