/**
 * Aba Cupons: cada código de cupom aparece uma vez só, com a loja, o desconto (quando algum canal postou o cupom
 * sozinho, ex.: "30% OFF acima de R$159, limite R$55"), em quantas ofertas ele apareceu e alguns produtos que usam.
 */
import { resumoSpecs } from "./compat";
import { query } from "./db";
import { comTagAmazon } from "./links";
import type { LinhaOferta } from "./montador";
import { estimarParcelado } from "./parser";
import { linhas, semAcento } from "./texto";

const COLUNAS = `o.canal, o.msg_id, o.data, o.titulo, o.preco, o.preco_antigo, o.preco_parcelado, o.parcelas,
  o.forma_pagamento, o.cupom, o.loja, o.categoria, o.link, o.link_direto, o.imagem, o.chave`;

/** Post que é só o cupom ("🔥 Cupom Mercado Livre"), e não um produto que usa cupom. */
const POST_CUPOM = `o.titulo_busca ~ '^[^a-z0-9]*cupo(m|ns)'`;
const EXEMPLOS = 4;
const MAX_CUPONS = 150;

const escaparLike = (s: string) => s.replace(/[\\%_]/g, (c) => "\\" + c);

/** A linha do post que diz o desconto: "💸 30% OFF acima de R$ 159, Limite de R$ 55" → "30% OFF acima de R$ 159, Limite de R$ 55". */
export function descricaoCupom(texto: string): string | null {
  for (const bruta of linhas(texto)) {
    const l = bruta.replace(/https?:\/\/\S+/g, "").trim();
    if (!/\d\s*%|R\$\s*\d/.test(l)) continue; // a linha do desconto sempre tem "%" ou "R$ valor"
    // tira o "Cupom: XYZ" do fim (o código é em maiúsculas: "Cupom Amazon" não é código)
    let limpa = l.replace(/[-–—|]*\s*(?:[Cc]upo(?:m|ns)|CUPO(?:M|NS))\s*[:：]?\s*`?[A-Z0-9][A-Z0-9_-]{3,}`?(?![\p{Ll}]).*$/u, "")
      .replace(/^(?:[^\p{L}\p{N}$[]|\[[^\]]*\])+/u, "") // emojis, marcadores e etiquetas como "[PRIME]"
      .trim();
    // "Cupom Mercado Livre – 30% OFF em Entregas Full" → "30% OFF em Entregas Full"
    if (/^cupo(m|ns)\b/i.test(limpa)) {
      const i = limpa.search(/\d+\s*%|R\$\s*\d/);
      limpa = i >= 0 ? limpa.slice(i) : "";
    }
    limpa = limpa.replace(/[\s\-–—|,:]+$/, "").trim();
    if (limpa.length >= 4) return limpa.length > 140 ? limpa.slice(0, 139) + "…" : limpa;
  }
  return null;
}

/** O canal avisou que acabou ("⛔ ENCERRADA ⛔", "esgotado"). */
export const encerrado = (texto: string) => /encerrad|esgotad|expirad|acabou/i.test(semAcento(texto));

type Linha = LinhaOferta & { texto: string; post: boolean; chave_cupom: string; rn: number };

export async function buscarCupons(a: URLSearchParams) {
  const where = ["o.cupom IS NOT NULL"];
  const params: unknown[] = [];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  // a busca acha pelo produto ou pelo próprio código
  for (const palavra of semAcento(a.get("q") ?? "").split(/\s+/).filter(Boolean)) {
    const v = p(`%${escaparLike(palavra)}%`);
    where.push(`(o.titulo_busca LIKE ${v} OR lower(o.cupom) LIKE ${v} OR lower(o.loja) LIKE ${v})`);
  }
  for (const campo of ["loja", "canal"] as const) {
    if (a.get(campo)) where.push(`o.${campo} = ${p(a.get(campo))}`);
  }
  const dias = parseInt(a.get("dias") ?? "", 10);
  if (dias > 0) where.push(`o.data >= now() - make_interval(days => ${p(dias)})`);
  const filtro = where.join(" AND ");
  const paramsFiltro = [...params]; // a segunda consulta usa os mesmos filtros, sem o LIMIT

  // 1) um registro por código (maiúsculas: o mesmo cupom às vezes vem escrito diferente)
  const grupos = await query<{ cupom: string; lojas: string[]; n: number; ultima: Date; canais: string[] }>(
    `SELECT upper(o.cupom) AS cupom, COUNT(*)::int AS n, MAX(o.data) AS ultima,
            array_agg(DISTINCT o.canal) AS canais,
            array_remove(array_agg(o.loja ORDER BY o.data DESC), NULL) AS lojas
     FROM ofertas o WHERE ${filtro}
     GROUP BY upper(o.cupom) ORDER BY MAX(o.data) DESC LIMIT ${p(MAX_CUPONS)}`,
    params,
  );
  if (!grupos.length) return [];

  // 2) o post mais recente só do cupom (para o desconto e o link de resgate) e alguns produtos de cada código
  const codigos = `$${paramsFiltro.length + 1}`;
  const linhasBanco = await query<Linha>(
    `SELECT * FROM (
       SELECT ${COLUNAS}, o.texto, ${POST_CUPOM} AS post, upper(o.cupom) AS chave_cupom,
              row_number() OVER (PARTITION BY upper(o.cupom), ${POST_CUPOM} ORDER BY o.data DESC) AS rn
       FROM ofertas o WHERE ${filtro} AND upper(o.cupom) = ANY(${codigos})
     ) x WHERE (post AND rn = 1) OR (NOT post AND rn <= ${EXEMPLOS * 4})`, // sobra para tirar os repetidos
    [...paramsFiltro, grupos.map((g) => g.cupom)],
  );

  const porCupom = new Map<string, Linha[]>();
  for (const l of linhasBanco) porCupom.set(l.chave_cupom, [...(porCupom.get(l.chave_cupom) ?? []), l]);

  return grupos.map((g) => {
    const itens = (porCupom.get(g.cupom) ?? []).sort((x, y) => +new Date(y.data) - +new Date(x.data));
    const post = itens.find((x) => x.post);
    // a loja mais citada (os posts só de cupom às vezes não dizem a loja)
    const contagem = new Map<string, number>();
    for (const l of g.lojas) contagem.set(l, (contagem.get(l) ?? 0) + 1);
    const loja = [...contagem].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
    return {
      cupom: g.cupom,
      loja,
      n: g.n,
      ultima: g.ultima,
      canais: g.canais,
      descricao: post ? descricaoCupom(post.texto) : null,
      encerrado: post ? encerrado(post.texto) : false,
      // o post do cupom: link de resgate e a mensagem original
      post: post ? { canal: post.canal, msg_id: post.msg_id, data: post.data, link: post.link, link_direto: comTagAmazon(post.link_direto) } : null,
      exemplos: itens.filter((x) => !x.post && x.chave).filter((x, i, l) => l.findIndex((y) => y.chave === x.chave) === i)
        .slice(0, EXEMPLOS).map((x) => {
          const r: LinhaOferta = {
            canal: x.canal, msg_id: x.msg_id, data: x.data, titulo: x.titulo, preco: x.preco, preco_antigo: x.preco_antigo,
            preco_parcelado: x.preco_parcelado, parcelas: x.parcelas, forma_pagamento: x.forma_pagamento, cupom: x.cupom,
            loja: x.loja, categoria: x.categoria, link: x.link, link_direto: comTagAmazon(x.link_direto), imagem: x.imagem, chave: x.chave,
          };
          const [parc, estimado] = estimarParcelado(r.preco, r.forma_pagamento, r.loja, r.preco_parcelado);
          return { ...r, preco_parcelado: parc, parcelado_estimado: estimado, specs: resumoSpecs(r.titulo ?? "", r.categoria ?? "") };
        }),
    };
  });
}

export type Cupom = Awaited<ReturnType<typeof buscarCupons>>[number];
