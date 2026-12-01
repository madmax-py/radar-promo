/**
 * Coletor de ofertas dos canais do Telegram (pela prévia pública t.me/s/<canal>).
 * Os canais vêm da tabela "canais" (a tela Canais do site adiciona e remove).
 *
 *   npm run coletor                       # coleta uma vez
 *   npm run coletor -- --paginas 20       # vai mais fundo no histórico (20 páginas ≈ 400 mensagens/canal)
 *   npm run coletor -- --loop 15          # fica rodando, coletando a cada 15 minutos
 *   npm run coletor -- --links-diretos    # só troca os links de afiliado que faltam pelo link direto da loja
 *   npm run coletor -- --amazon           # só busca as ofertas da Creators API da Amazon
 *   npm run coletor -- --refazer-links    # depois de mudar links.ts: refaz os links que não tinham sido resolvidos
 */
import { parseArgs } from "node:util";
import { configAmazon } from "@/lib/amazon";
import { coletarAmazon, refazerLinks, resolverLinks, rodarColeta } from "@/lib/coletor";
import { pool } from "@/lib/db";

const { values: a } = parseArgs({
  options: {
    paginas: { type: "string", default: "5" },
    loop: { type: "string", default: "0" },
    "links-diretos": { type: "boolean", default: false },
    amazon: { type: "boolean", default: false },
    "refazer-links": { type: "boolean", default: false },
  },
});

async function main() {
  if (a["refazer-links"]) {
    console.log(`  ${await refazerLinks()} ofertas com link a refazer`);
    await resolverLinks(300, console.log); // o resto fica para as próximas coletas
    return pool().end();
  }
  if (a.amazon) {
    if (!configAmazon()) console.log("Defina AMAZON_CLIENT_ID, AMAZON_CLIENT_SECRET e AMAZON_PARTNER_TAG (veja o .env.exemplo).");
    else await coletarAmazon(console.log);
    return pool().end();
  }
  if (a["links-diretos"]) {
    await resolverLinks(undefined, console.log);
    return pool().end();
  }
  const paginas = parseInt(a.paginas!, 10) || 5;
  const loop = parseInt(a.loop!, 10) || 0;
  await rodarColeta(paginas);
  if (!loop) return pool().end();
  for (;;) {
    await new Promise((r) => setTimeout(r, loop * 60_000));
    try {
      await rodarColeta(paginas);
    } catch (e) {
      console.error("  rodada falhou:", e); // banco fora do ar etc.: tenta de novo na próxima
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
