/** Consultas de ofertas (o que o app.py fazia). */
import { nivelCom, resumoSpecs, verificar, type ItemPC } from "./compat";
import { query, um } from "./db";
import { comTag } from "./links";
import type { LinhaOferta } from "./montador";
import { estimarParcelado, HARDWARE } from "./parser";
import { semAcento } from "./texto";

export { HARDWARE };

const COLUNAS = `o.canal, o.msg_id, o.data, o.titulo, o.preco, o.preco_antigo, o.preco_parcelado, o.parcelas,
  o.forma_pagamento, o.cupom, o.loja, o.categoria, o.link, o.link_direto, o.imagem, o.chave`;

export function lerPc(bruto: unknown): ItemPC[] {
  try {
    const itens = typeof bruto === "string" ? JSON.parse(bruto) : bruto;
    if (!Array.isArray(itens)) return [];
    return itens.slice(0, 30).map((i) => ({ titulo: String(i?.titulo ?? ""), categoria: String(i?.categoria ?? "") }));
  } catch {
    return [];
  }
}

const escaparLike = (s: string) => s.replace(/[\\%_]/g, (c) => "\\" + c);

/** Página pedida (a partir de 1) e quantas por página → página válida, total de páginas e o OFFSET. */
export function paginacao(pedida: unknown, porPagina: number, total: number) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const n = Math.floor(Number(pedida));
  const pagina = Math.min(Math.max(Number.isFinite(n) ? n : 1, 1), paginas);
  return { pagina, paginas, offset: (pagina - 1) * porPagina };
}

/** WHERE e ORDER BY a partir dos filtros da tela (busca, categoria, loja, canal, preço, período, ordem). */
function filtrosDaBusca(a: URLSearchParams) {
  const where = ["o.preco IS NOT NULL"];
  const params: unknown[] = [];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  for (const palavra of semAcento(a.get("q") ?? "").split(/\s+/).filter(Boolean)) {
    where.push(`o.titulo_busca LIKE ${p(`%${escaparLike(palavra)}%`)}`);
  }
  if (a.get("grupo") === "hardware") where.push(`o.categoria = ANY(${p(HARDWARE)})`);
  if (a.get("desde")) where.push(`o.data > ${p(a.get("desde"))}::timestamptz`); // só o que chegou depois (alertas)
  for (const campo of ["categoria", "loja", "canal"] as const) {
    if (a.get(campo)) where.push(`o.${campo} = ${p(a.get(campo))}`);
  }
  const n = (k: string) => {
    const v = parseFloat(a.get(k) ?? "");
    return Number.isFinite(v) ? v : null;
  };
  if (n("min") != null) where.push(`o.preco >= ${p(n("min"))}`);
  if (n("max") != null) where.push(`o.preco <= ${p(n("max"))}`);
  const dias = parseInt(a.get("dias") ?? "", 10);
  if (dias > 0) where.push(`o.data >= now() - make_interval(days => ${p(dias)})`);
  const ordem = ({ preco: "o.preco ASC", desconto: "(o.preco_antigo - o.preco) DESC NULLS LAST" } as Record<string, string>)[
    a.get("ordem") ?? ""] ?? "o.data DESC";
  return { where: where.join(" AND "), params, ordem };
}

type Filtros = ReturnType<typeof filtrosDaBusca>;

async function linhasDaBusca(f: Filtros, limite: number, offset = 0) {
  // LIMIT e OFFSET vão numa cópia dos parâmetros: a contagem usa a lista sem eles
  const params = [...f.params, limite, offset];
  // histórico = ofertas guardadas + resumo das que já passaram do prazo (LEAST ignora o NULL de quem não tem resumo)
  return query<LinhaOferta & { menor_historico: number; vezes: number }>(
    `SELECT ${COLUNAS},
            LEAST((SELECT MIN(preco) FROM ofertas h WHERE h.chave = o.chave),
                  (SELECT MIN(preco) FROM historico_precos r WHERE r.chave = o.chave)) AS menor_historico,
            (SELECT COUNT(*)::int FROM ofertas h WHERE h.chave = o.chave)
              + COALESCE((SELECT SUM(vezes)::int FROM historico_precos r WHERE r.chave = o.chave), 0) AS vezes
     FROM ofertas o WHERE ${f.where}
     ORDER BY ${f.ordem} LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
}

/** Parcelado, specs e compatibilidade com o Meu PC; com `so_compat`, tira o que não encaixa. */
function prepararOfertas(linhas: Awaited<ReturnType<typeof linhasDaBusca>>, a: URLSearchParams) {
  const pc = lerPc(a.get("pc"));
  const saida = linhas.map((r) => {
    const [parc, estimado] = estimarParcelado(r.preco, r.forma_pagamento, r.loja, r.preco_parcelado);
    return {
      ...comTag(r),
      preco_parcelado: parc,
      parcelado_estimado: estimado,
      specs: resumoSpecs(r.titulo ?? "", r.categoria ?? ""),
      // compatibilidade com as peças do "Meu PC" (quando a página manda a lista)
      compat: pc.length ? nivelCom(pc, { titulo: r.titulo ?? "", categoria: r.categoria ?? "" }) : null,
    };
  });
  return pc.length && a.get("so_compat") ? saida.filter((r) => r.compat !== "erro") : saida;
}

export async function buscarOfertas(a: URLSearchParams) {
  const limite = Math.min(parseInt(a.get("limite") ?? "120", 10) || 120, 500);
  return prepararOfertas(await linhasDaBusca(filtrosDaBusca(a), limite), a);
}

export const POR_PAGINA = 24;

/**
 * Uma página da busca ("Todas as ofertas"), com o total para navegar entre as páginas.
 * O banco pula as páginas anteriores (OFFSET). Com "só compatíveis" o filtro é feito aqui, depois da consulta:
 * aí a busca traz até 500 ofertas, filtra e corta a página.
 */
export async function buscarPaginaOfertas(a: URLSearchParams) {
  const f = filtrosDaBusca(a);
  if (lerPc(a.get("pc")).length && a.get("so_compat")) {
    const todas = prepararOfertas(await linhasDaBusca(f, 500), a);
    const pg = paginacao(a.get("pagina"), POR_PAGINA, todas.length);
    return { ofertas: todas.slice(pg.offset, pg.offset + POR_PAGINA), total: todas.length, ...pg };
  }
  const [{ total }] = await query<{ total: number }>(`SELECT COUNT(*)::int AS total FROM ofertas o WHERE ${f.where}`, f.params);
  const pg = paginacao(a.get("pagina"), POR_PAGINA, total);
  const ofertas = total ? prepararOfertas(await linhasDaBusca(f, POR_PAGINA, pg.offset), a) : [];
  return { ofertas, total, ...pg };
}

/**
 * Tudo sobre um produto para o modal de detalhes: a oferta clicada (com o texto do post),
 * todas as vezes que o mesmo produto apareceu (outras lojas e canais) e a compatibilidade com o Meu PC.
 */
export async function detalheProduto(canal: string, msgId: number, pc: ItemPC[]) {
  const linha = await query<LinhaOferta & { texto: string }>(
    `SELECT ${COLUNAS}, o.texto FROM ofertas o WHERE o.canal=$1 AND o.msg_id=$2`,
    [canal, msgId],
  );
  const o = linha[0];
  if (!o) return null;
  const recentes = await query<LinhaOferta>(
    `SELECT ${COLUNAS} FROM ofertas o WHERE o.chave=$1 AND o.preco IS NOT NULL ORDER BY o.data`,
    [o.chave],
  );
  // o que já passou do prazo vem do resumo: um ponto por dia, canal e loja (sem link, cupom nem post)
  const resumidos = await query<{ canal: string; data: string; preco: number; loja: string; titulo: string | null; vezes: number }>(
    `SELECT canal, ((dia + time '12:00') AT TIME ZONE 'America/Sao_Paulo') AS data, preco, loja, titulo, vezes
     FROM historico_precos WHERE chave=$1 ORDER BY dia`,
    [o.chave],
  );
  const historico: (LinhaOferta & { vezes?: number })[] = [
    ...resumidos.map((r) => ({
      canal: r.canal, msg_id: 0, data: r.data, titulo: r.titulo ?? o.titulo, preco: r.preco, preco_antigo: null,
      preco_parcelado: null, parcelas: null, forma_pagamento: null, cupom: null, loja: r.loja || null,
      categoria: o.categoria, link: null, link_direto: null, imagem: null, chave: o.chave, vezes: r.vezes,
    })),
    ...recentes,
  ];
  const comParcelado = <T extends LinhaOferta>(r: T) => {
    const [parc, estimado] = estimarParcelado(r.preco, r.forma_pagamento, r.loja, r.preco_parcelado);
    return { ...comTag(r), preco_parcelado: parc, parcelado_estimado: estimado };
  };
  const item = { titulo: o.titulo ?? "", categoria: o.categoria ?? "" };
  // só o que diz respeito a esta peça (o índice dela é o último da lista)
  const compat = pc.length ? verificar([...pc, item]).filter((r) => r.itens.includes(pc.length)) : null;
  return {
    oferta: { ...comParcelado(o), specs: resumoSpecs(item.titulo, item.categoria), compat: pc.length ? nivelCom(pc, item) : null },
    historico: historico.map(comParcelado),
    compat,
  };
}

/** Ofertas do período para o montador. */
export async function ofertasDoPeriodo(dias: number): Promise<LinhaOferta[]> {
  const linhas = await query<LinhaOferta>(
    `SELECT ${COLUNAS} FROM ofertas o
     WHERE o.preco IS NOT NULL AND o.link IS NOT NULL AND o.data >= now() - make_interval(days => $1)
     ORDER BY o.data DESC`,
    [dias],
  );
  return linhas.map((r) => ({ ...comTag(r), data: new Date(r.data).toISOString() }));
}

const contarPor = (campo: "categoria" | "loja" | "canal") =>
  query<{ v: string; n: number }>(
    `SELECT ${campo} AS v, COUNT(*)::int AS n FROM ofertas WHERE ${campo} IS NOT NULL GROUP BY ${campo} ORDER BY n DESC`,
  );

/** Opções dos filtros (categorias, lojas e canais com a contagem) e a data da última oferta coletada. */
export async function buscarFiltros() {
  const [categoria, loja, canal, ultimo] = await Promise.all([
    contarPor("categoria"), contarPor("loja"), contarPor("canal"),
    um<{ max: Date | null }>("SELECT MAX(data) AS max FROM ofertas"),
  ]);
  return { hardware: HARDWARE, categoria, loja, canal, ultima_oferta: ultimo?.max ?? null };
}

/** Quantas ofertas de cada categoria a aba Hardware mostra. */
export const POR_CATEGORIA = 12;
export interface ResumoCategoria {
  n: number;
  min: number;
  /** datas de todas as ofertas da categoria, para contar as novas desde a última visita */
  datas: string[];
}

/**
 * Aba Hardware: só as primeiras ofertas de cada categoria (as que aparecem na tela) e, de todas,
 * o que a tela conta (quantas, o menor preço e as datas). Em vez de mandar as 500 ofertas inteiras.
 */
export function resumirPorCategoria<T extends { categoria: string | null; preco: number; data: string }>(lista: T[], n = POR_CATEGORIA) {
  const ofertas: T[] = [];
  const resumo: Record<string, ResumoCategoria> = {};
  for (const o of lista) {
    const r = (resumo[o.categoria ?? ""] ??= { n: 0, min: o.preco, datas: [] });
    if (r.n < n) ofertas.push(o);
    r.n++;
    r.min = Math.min(r.min, o.preco);
    r.datas.push(o.data);
  }
  return { ofertas, resumo };
}

/** O que o GET /api/ofertas responde: uma página (Todas), o resumo por categoria (Hardware) ou a lista. */
export async function responderOfertas(a: URLSearchParams) {
  if (a.has("pagina")) return buscarPaginaOfertas(a);
  const lista = await buscarOfertas(a);
  return a.get("resumo") ? resumirPorCategoria(lista) : lista;
}
