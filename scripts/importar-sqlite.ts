/**
 * Copia as ofertas do banco SQLite da versão em Python (ofertas.db) para o Postgres.
 * Pode rodar de novo sem duplicar (atualiza pela chave canal + msg_id).
 *
 *   npm run db:importar -- ofertas.db
 */
import { DatabaseSync } from "node:sqlite";
import { pool } from "@/lib/db";
import { semAcento } from "@/lib/texto";

const COLUNAS = ["canal", "msg_id", "data", "texto", "titulo", "preco", "preco_antigo", "preco_parcelado", "parcelas",
  "forma_pagamento", "cupom", "loja", "categoria", "link", "link_direto", "imagem", "chave"] as const;
const LOTE = 500;

async function main() {
  const arquivo = process.argv[2] ?? "ofertas.db";
  const sqlite = new DatabaseSync(arquivo, { readOnly: true });
  const linhas = sqlite.prepare(`SELECT ${COLUNAS.join(", ")} FROM ofertas`).all() as Record<string, unknown>[];
  console.log(`${linhas.length} ofertas em ${arquivo}`);
  const todas = [...COLUNAS, "titulo_busca"];
  let feitas = 0;
  for (let i = 0; i < linhas.length; i += LOTE) {
    const lote = linhas.slice(i, i + LOTE);
    const params: unknown[] = [];
    const valores = lote.map((r) => {
      const vs = [...COLUNAS.map((c) => r[c] ?? null), semAcento(String(r.titulo ?? ""))];
      return "(" + vs.map((v) => (params.push(v), `$${params.length}`)).join(",") + ")";
    });
    await pool().query(
      `INSERT INTO ofertas (${todas.join(",")}) VALUES ${valores.join(",")}
       ON CONFLICT (canal, msg_id) DO UPDATE SET ${todas.filter((c) => c !== "canal" && c !== "msg_id")
         .map((c) => `${c}=EXCLUDED.${c}`).join(", ")}`,
      params,
    );
    feitas += lote.length;
    process.stdout.write(`\r  ${feitas}/${linhas.length}`);
  }
  console.log("\nPronto.");
  await pool().end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
