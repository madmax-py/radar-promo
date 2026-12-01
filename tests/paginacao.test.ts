import { expect, test } from "vitest";
import { paginasVisiveis } from "@/components/util";
import { paginacao } from "@/lib/ofertas";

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
