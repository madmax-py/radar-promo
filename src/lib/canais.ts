/** Regras da tela de canais. */
import type { Usuario } from "./auth";
import { query, um } from "./db";
import { ofertasDe } from "./coletor";
import { LOJAS } from "./parser";
import { buscarPagina, CanalNaoEncontrado, usernameDe } from "./telegram";

export interface CanalLista {
  id: number;
  username: string;
  nome: string;
  loja_padrao: string | null;
  ativo: boolean;
  criado_por: number | null;
  criado_por_nome: string | null;
  criado_em: string;
  ultima_coleta: string | null;
  ultimo_erro: string | null;
  ofertas: number;
  ultima_oferta: string | null;
  pode_editar: boolean;
}

/** Para visitante (u = null) não vai o nome de quem adicionou, e nada é editável. */
export async function listarCanais(u: Usuario | null): Promise<CanalLista[]> {
  const linhas = await query<Omit<CanalLista, "pode_editar">>(
    `SELECT c.id, c.username, c.nome, c.loja_padrao, c.ativo, c.criado_por, us.nome AS criado_por_nome, c.criado_em,
            c.ultima_coleta, c.ultimo_erro, COALESCE(o.n, 0)::int AS ofertas, o.ultima AS ultima_oferta
     FROM canais c
     LEFT JOIN usuarios us ON us.id = c.criado_por
     LEFT JOIN (SELECT canal, COUNT(*) AS n, MAX(data) AS ultima FROM ofertas GROUP BY canal) o ON o.canal = c.username
     ORDER BY c.ativo DESC, c.criado_em DESC, c.id DESC`,
  );
  if (!u) return linhas.map((c) => ({ ...c, criado_por: null, criado_por_nome: null, pode_editar: false }));
  return linhas.map((c) => ({ ...c, pode_editar: podeEditar(u, c) }));
}

/** Admin mexe em todos; os outros, só nos canais que eles mesmos adicionaram. */
export function podeEditar(u: Usuario, c: { criado_por: number | null }) {
  return u.admin || c.criado_por === u.id;
}

export function lojaValida(l: unknown): string | null {
  return typeof l === "string" && LOJAS.includes(l) ? l : null;
}

export type Teste =
  | { ok: false; erro: string }
  | {
      ok: true;
      username: string;
      titulo: string | null;
      mensagens: number;
      ja_existe: { id: number; nome: string } | null;
      exemplos: { titulo: string; preco: number; loja: string | null; categoria: string; data: string }[];
      ofertas: number;
    };

/** Lê a primeira página da prévia e mostra o que o parser entendeu, antes de salvar o canal. */
export async function testarCanal(entrada: string, lojaPadrao: string | null = null): Promise<Teste> {
  const username = usernameDe(entrada);
  if (!username) {
    return { ok: false, erro: "Não reconheci o canal. Cole o link (t.me/nome_do_canal) ou o @ do canal." };
  }
  const existe = await um<{ id: number; nome: string }>("SELECT id, nome FROM canais WHERE lower(username)=lower($1)", [username]);
  let pagina;
  try {
    pagina = await buscarPagina(username);
  } catch (e) {
    if (e instanceof CanalNaoEncontrado) {
      return { ok: false, erro: `@${username} não tem prévia pública (t.me/s/${username}). Só dá para coletar canais públicos.` };
    }
    return { ok: false, erro: `Não consegui abrir t.me/s/${username}: ${e instanceof Error ? e.message : e}` };
  }
  if (!pagina.mensagens.length) {
    return { ok: false, erro: `A prévia de @${username} abriu, mas não tem mensagens. Confira se é um canal (e não um grupo ou usuário).` };
  }
  const ofertas = ofertasDe(pagina.mensagens, lojaPadrao).sort((a, b) => b.m.id - a.m.id);
  return {
    ok: true,
    username,
    titulo: pagina.titulo,
    mensagens: pagina.mensagens.length,
    ja_existe: existe,
    ofertas: ofertas.length,
    exemplos: ofertas.slice(0, 6).map(({ m, d }) => ({
      titulo: d.titulo, preco: d.preco!, loja: d.loja, categoria: d.categoria, data: m.data!,
    })),
  };
}
