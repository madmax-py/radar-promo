/** Cria/atualiza as tabelas e cadastra os canais iniciais (só os que ainda não existem).  npm run db:migrar */
import { readFileSync } from "node:fs";
import { pool, query } from "@/lib/db";

const raiz = new URL("../", import.meta.url);

async function main() {
  await pool().query(readFileSync(new URL("db/schema.sql", raiz), "utf8"));
  const iniciais: { username: string; nome: string; loja_padrao: string | null }[] = JSON.parse(
    readFileSync(new URL("db/canais-iniciais.json", raiz), "utf8"),
  );
  let novos = 0;
  for (const c of iniciais) {
    const r = await query(
      "INSERT INTO canais (username, nome, loja_padrao) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id",
      [c.username, c.nome, c.loja_padrao],
    );
    novos += r.length;
  }
  console.log(`Banco pronto. ${novos} canais iniciais adicionados.`);
  await pool().end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
