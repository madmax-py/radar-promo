/**
 * Recalcula a categoria das ofertas já salvas (depois de mexer na banlist ou nas regras do parser).
 *
 *   npm run recategorizar                 # só mostra o que mudaria
 *   npm run recategorizar -- --aplicar    # grava
 */
import { parseArgs } from "node:util";
import { pool, query } from "@/lib/db";
import { categorizar } from "@/lib/parser";

const { values: a } = parseArgs({ options: { aplicar: { type: "boolean", default: false } } });

async function main() {
  const linhas = await query<{ titulo: string; categoria: string; n: number }>(
    "SELECT titulo, categoria, COUNT(*)::int AS n FROM ofertas WHERE titulo IS NOT NULL GROUP BY titulo, categoria",
  );
  const mudancas = linhas
    .map((l) => ({ ...l, nova: categorizar(l.titulo) }))
    .filter((l) => l.nova !== l.categoria)
    .sort((x, y) => x.categoria.localeCompare(y.categoria) || x.titulo.localeCompare(y.titulo));

  for (const m of mudancas) console.log(`${m.categoria} → ${m.nova}  (${m.n}×)  ${m.titulo.slice(0, 110)}`);
  const total = mudancas.reduce((s, m) => s + m.n, 0);
  console.log(`\n${mudancas.length} títulos (${total} ofertas) mudam de categoria.`);

  if (!a.aplicar) {
    if (mudancas.length) console.log("Nada foi gravado. Para gravar: npm run recategorizar -- --aplicar");
    return pool().end();
  }
  for (const m of mudancas) {
    await query("UPDATE ofertas SET categoria=$1 WHERE titulo=$2 AND categoria=$3", [m.nova, m.titulo, m.categoria]);
  }
  console.log("Gravado.");
  await pool().end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
