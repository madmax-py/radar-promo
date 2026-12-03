/** Paginação no servidor (ofertas e acessos do admin). */

/** Página pedida (a partir de 1) e quantas por página → página válida, total de páginas e o OFFSET. */
export function paginacao(pedida: unknown, porPagina: number, total: number) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const n = Math.floor(Number(pedida));
  const pagina = Math.min(Math.max(Number.isFinite(n) ? n : 1, 1), paginas);
  return { pagina, paginas, offset: (pagina - 1) * porPagina };
}
