/**
 * Relê o título e recalcula a categoria das ofertas já salvas (depois de mexer na banlist ou nas regras do parser).
 * O título sai de novo do texto do post; a chave do histórico de preço acompanha o título.
 *
 *   npm run recategorizar                 # só mostra o que mudaria
 *   npm run recategorizar -- --aplicar    # grava
 */
import { parseArgs } from "node:util";
import { pool, query } from "@/lib/db";
import { categorizar, chaveProduto, extrairTitulo } from "@/lib/parser";
import { semAcento } from "@/lib/texto";

const { values: a } = parseArgs({ options: { aplicar: { type: "boolean", default: false } } });

interface Linha { canal: string; msg_id: number; texto: string; titulo: string | null; categoria: string; chave: string | null }

async function main() {
  const linhas = await query<Linha>("SELECT canal, msg_id, texto, titulo, categoria, chave FROM ofertas WHERE texto IS NOT NULL");
  const mudancas = linhas.flatMap((l) => {
    const titulo = extrairTitulo(l.texto) || l.titulo || "";
    const categoria = titulo ? categorizar(titulo) : "Outros";
    if (titulo === (l.titulo ?? "") && categoria === l.categoria) return [];
    return [{ ...l, novoTitulo: titulo, novaCategoria: categoria, novaChave: chaveProduto(titulo) }];
  });

  // resumo agrupado: o mesmo título costuma aparecer várias vezes
  const resumo = new Map<string, number>();
  for (const m of mudancas) {
    const t = m.novoTitulo !== (m.titulo ?? "") ? `título "${(m.titulo ?? "").slice(0, 40)}" → "${m.novoTitulo.slice(0, 70)}"` : m.titulo!.slice(0, 110);
    const k = `${m.categoria} → ${m.novaCategoria}  ${t}`;
    resumo.set(k, (resumo.get(k) ?? 0) + 1);
  }
  for (const [k, n] of [...resumo].sort()) console.log(n > 1 ? `${k}  (${n}×)` : k);
  const titulos = mudancas.filter((m) => m.novoTitulo !== (m.titulo ?? "")).length;
  const cats = mudancas.filter((m) => m.novaCategoria !== m.categoria).length;
  console.log(`\n${mudancas.length} ofertas mudam (${titulos} de título, ${cats} de categoria).`);

  if (!a.aplicar) {
    if (mudancas.length) console.log("Nada foi gravado. Para gravar: npm run recategorizar -- --aplicar");
    return pool().end();
  }
  for (const m of mudancas) {
    await query(
      "UPDATE ofertas SET titulo=$1, titulo_busca=$2, categoria=$3, chave=$4 WHERE canal=$5 AND msg_id=$6",
      [m.novoTitulo, semAcento(m.novoTitulo), m.novaCategoria, m.novaChave, m.canal, m.msg_id],
    );
  }
  console.log("Gravado.");
  await pool().end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
