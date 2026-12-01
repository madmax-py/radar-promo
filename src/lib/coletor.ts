/** Coleta das ofertas dos canais e troca dos links de afiliado. Usado pelo script do coletor e pela tela de canais. */
import { buscarOfertasAmazon, CANAL_AMAZON, configAmazon } from "./amazon";
import { query, um } from "./db";
import { limiteOfertas, limparOfertasAntigas, PRAZO_OFERTAS_DIAS } from "./limpeza";
import { Bloqueado, host, resolver } from "./links";
import { interpretar, type DadosOferta } from "./parser";
import { buscarPagina, type MensagemTg } from "./telegram";
import { semAcento } from "./texto";

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface Canal {
  id: number;
  username: string;
  nome: string;
  loja_padrao: string | null;
  ativo: boolean;
}

export async function salvarOferta(canal: string, msgId: number, data: string, texto: string, d: DadosOferta, imagem: string | null = null) {
  await query(
    `INSERT INTO ofertas (canal,msg_id,data,texto,titulo,titulo_busca,preco,preco_antigo,preco_parcelado,parcelas,
                          forma_pagamento,cupom,loja,categoria,link,imagem,chave)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
     ON CONFLICT (canal,msg_id) DO UPDATE SET
       texto=EXCLUDED.texto, titulo=EXCLUDED.titulo, titulo_busca=EXCLUDED.titulo_busca, preco=EXCLUDED.preco,
       preco_antigo=EXCLUDED.preco_antigo, preco_parcelado=EXCLUDED.preco_parcelado, parcelas=EXCLUDED.parcelas,
       forma_pagamento=EXCLUDED.forma_pagamento, cupom=EXCLUDED.cupom, loja=EXCLUDED.loja, categoria=EXCLUDED.categoria,
       link_direto=CASE WHEN EXCLUDED.link IS NOT DISTINCT FROM ofertas.link THEN ofertas.link_direto END,
       link=EXCLUDED.link, imagem=COALESCE(EXCLUDED.imagem, ofertas.imagem), chave=EXCLUDED.chave`,
    [canal, msgId, data, texto, d.titulo, semAcento(d.titulo), d.preco, d.preco_antigo, d.preco_parcelado, d.parcelas,
      d.forma_pagamento, d.cupom, d.loja, d.categoria, d.link, imagem, d.chave],
  );
}

/** Mensagens que viram oferta (têm data, "R$" e um preço que o parser entende). */
export function ofertasDe(msgs: MensagemTg[], lojaPadrao: string | null) {
  const out: { m: MensagemTg; d: DadosOferta }[] = [];
  for (const m of msgs) {
    if (!m.data || !/R\$/.test(m.texto)) continue;
    const d = interpretar(m.texto, m.links, lojaPadrao);
    if (d.preco) out.push({ m, d });
  }
  return out;
}

/**
 * Coleta um canal pela prévia t.me/s. Retorna quantas ofertas novas entraram.
 * Posts mais velhos que o prazo da limpeza ficam de fora: senão, um canal parado há mais de 60 dias
 * (sem nenhuma oferta no banco) traria de volta, a cada coleta, o que a limpeza acabou de apagar.
 */
export async function coletarCanal(canal: Pick<Canal, "username" | "loja_padrao">, paginas = 5): Promise<number> {
  const r = await um<{ max: number | null }>("SELECT MAX(msg_id) AS max FROM ofertas WHERE canal=$1", [canal.username]);
  const ultimo = r?.max ?? 0;
  const limite = limiteOfertas().getTime();
  const velha = (m: MensagemTg) => !!m.data && new Date(m.data).getTime() < limite;
  let antes: number | undefined;
  let novas = 0;
  for (let i = 0; i < paginas; i++) {
    const { mensagens } = await buscarPagina(canal.username, antes);
    if (!mensagens.length) break;
    for (const { m, d } of ofertasDe(mensagens.filter((m) => !velha(m)), canal.loja_padrao)) {
      await salvarOferta(canal.username, m.id, m.data!, m.texto, d, m.imagem);
      if (m.id > ultimo) novas++;
    }
    const menor = Math.min(...mensagens.map((m) => m.id));
    if (menor <= ultimo || menor === antes) break; // já chegamos no que tinha sido coletado antes
    if (mensagens.some(velha)) break; // a página já chegou no que passou do prazo: mais fundo é tudo mais velho
    antes = menor;
    await esperar(1500); // educação com o servidor
  }
  return novas;
}

/** Coleta um canal e grava o resultado (última coleta / erro) na tabela de canais. */
export async function coletarERegistrar(canal: Canal, paginas = 5): Promise<{ novas: number; erro: string | null }> {
  try {
    const novas = await coletarCanal(canal, paginas);
    await query("UPDATE canais SET ultima_coleta=now(), ultimo_erro=NULL WHERE id=$1", [canal.id]);
    return { novas, erro: null };
  } catch (e) {
    // "fetch failed" sozinho não diz nada: junta a causa (ECONNRESET, ETIMEDOUT...)
    const causa = (e as { cause?: { code?: string; message?: string } })?.cause;
    const erro = (e instanceof Error ? e.message : String(e)) + (causa ? ` (${causa.code ?? causa.message})` : "");
    await query("UPDATE canais SET ultima_coleta=now(), ultimo_erro=$2 WHERE id=$1", [canal.id, erro]);
    return { novas: 0, erro };
  }
}

/**
 * Depois de mudar as regras de links.ts: volta para "pendente" os links que não tinham sido resolvidos
 * (guardados iguais ao original) e os que pararam numa página intermediária (meupc.net, afiliadoflow).
 * O resolverLinks refaz esses aos poucos nas próximas coletas. Devolve quantas ofertas voltaram.
 */
export async function refazerLinks(): Promise<number> {
  const r = await query(
    `UPDATE ofertas SET link_direto=NULL
     WHERE link_direto = link OR link_direto ~ '^https?://(www\\.)?(meupc\\.net|afiliadoflow\\.com\\.br)/'
     RETURNING 1`,
  );
  return r.length;
}

/**
 * Troca o link de afiliado pelo link direto da loja. Quando não dá, guarda o próprio link original
 * (para não tentar de novo). Erro de rede deixa para a próxima coleta.
 */
export async function resolverLinks(limite?: number, log: (s: string) => void = () => {}) {
  const pendentes = await query<{ link: string; titulo: string; loja: string | null }>(
    `SELECT link, MAX(titulo) AS titulo, MAX(loja) AS loja FROM ofertas WHERE link IS NOT NULL AND link_direto IS NULL
     GROUP BY link ORDER BY MAX(data) DESC` + (limite ? " LIMIT $1" : ""),
    limite ? [limite] : [],
  );
  if (!pendentes.length) return;
  const bloqueados = new Set<string>();
  let feitos = 0;
  let diretos = 0;
  for (const p of pendentes) {
    const dominio = host(p.link);
    if (bloqueados.has(dominio)) continue;
    let direto: string | null;
    try {
      direto = await resolver(p.link, p.titulo, undefined, 0, p.loja);
    } catch (e) {
      if (e instanceof Bloqueado) {
        bloqueados.add(dominio); // para de insistir nesse site até a próxima coleta
        log(`  ${dominio} limitou os acessos; o resto fica para a próxima coleta`);
      }
      continue;
    }
    await query("UPDATE ofertas SET link_direto=$2 WHERE link=$1", [p.link, direto ?? p.link]);
    feitos++;
    if (direto) diretos++;
    await esperar(dominio.includes("promob") ? 2000 : 300); // a Promobit bloqueia quem acessa rápido
  }
  log(`  links diretos: ${diretos} de ${feitos} resolvidos` +
    (feitos < pendentes.length ? ` (${pendentes.length - feitos} ficaram para depois)` : ""));
}

// ------------------------------------------------------------ "Coletar todos" pela tela de canais
export interface EstadoColeta {
  rodando: boolean;
  inicio: string | null;
  fim: string | null;
  feitos: number;
  total: number;
  atual: string | null; // nome do canal sendo coletado agora
  novas: number;
  erros: number;
}

const gc = globalThis as unknown as { __radarColeta?: EstadoColeta };

export function estadoColeta(): EstadoColeta {
  return (gc.__radarColeta ??= { rodando: false, inicio: null, fim: null, feitos: 0, total: 0, atual: null, novas: 0, erros: 0 });
}

/** Marca a coleta como iniciada. Devolve false se já tem uma rodando (para não dobrar os acessos ao Telegram). */
export function reservarColetaTodos(): boolean {
  const e = estadoColeta();
  if (e.rodando) return false;
  Object.assign(e, { rodando: true, inicio: new Date().toISOString(), fim: null, feitos: 0, total: 0, atual: null, novas: 0, erros: 0 });
  return true;
}

/** Coleta todos os canais ativos, um de cada vez, atualizando o progresso. Chame depois de reservarColetaTodos(). */
export async function coletarTodos(paginas = 3) {
  const e = estadoColeta();
  try {
    const canais = await query<Canal>("SELECT id, username, nome, loja_padrao, ativo FROM canais WHERE ativo ORDER BY id");
    e.total = canais.length;
    for (const c of canais) {
      e.atual = c.nome;
      const r = await coletarERegistrar(c, paginas);
      e.novas += r.novas;
      if (r.erro) e.erros++;
      e.feitos++;
    }
    e.atual = "trocando links de afiliado";
    await resolverLinks(60); // poucos, para terminar logo; o coletor agendado faz o resto
  } catch (x) {
    console.error("coletar todos:", x);
    e.erros++;
  } finally {
    Object.assign(e, { rodando: false, atual: null, fim: new Date().toISOString() });
  }
}

/**
 * Ofertas da Creators API da Amazon (só roda com AMAZON_CLIENT_ID, AMAZON_CLIENT_SECRET e AMAZON_PARTNER_TAG).
 * Grava uma linha nova por produto só quando o preço muda em relação à última vista; o link já é o da
 * própria API (com a tag de associado, como os termos da Amazon pedem), então vai também em link_direto.
 */
export async function coletarAmazon(log: (s: string) => void = console.log): Promise<number> {
  const cfg = configAmazon();
  if (!cfg) return 0;
  let resultado;
  try {
    resultado = await buscarOfertasAmazon(cfg, log);
  } catch (e) {
    log(`  amazon: erro (${e instanceof Error ? e.message : String(e)})`);
    return 0;
  }
  const { ofertas, chamadas } = resultado;
  const ultimas = new Map<string, number>();
  if (ofertas.length) {
    const linhas = await query<{ asin: string; preco: number }>(
      `SELECT DISTINCT ON (asin) substring(link from '/dp/([A-Z0-9]{10})') AS asin, preco
       FROM ofertas WHERE canal=$1 AND substring(link from '/dp/([A-Z0-9]{10})') = ANY($2)
       ORDER BY asin, data DESC`,
      [CANAL_AMAZON, ofertas.map((o) => o.asin)],
    );
    for (const l of linhas) ultimas.set(l.asin, l.preco);
  }
  const r = await um<{ max: number | null }>("SELECT MAX(msg_id) AS max FROM ofertas WHERE canal=$1", [CANAL_AMAZON]);
  let proximo = (r?.max ?? 0) + 1;
  let novas = 0;
  const agora = new Date().toISOString();
  for (const o of ofertas) {
    if (ultimas.get(o.asin) === o.dados.preco) continue; // mesmo preço da última vez: nada novo
    await salvarOferta(CANAL_AMAZON, proximo++, agora, o.texto, o.dados, o.imagem);
    await query("UPDATE ofertas SET link_direto=link WHERE canal=$1 AND msg_id=$2", [CANAL_AMAZON, proximo - 1]);
    novas++;
  }
  log(`  amazon: ${novas} ofertas novas (${ofertas.length} com desconto em ${chamadas} buscas)`);
  return novas;
}

/** Uma rodada completa: todos os canais ativos + Amazon + links diretos. */
export async function rodarColeta(paginas = 5, log: (s: string) => void = console.log) {
  const canais = await query<Canal>("SELECT id, username, nome, loja_padrao, ativo FROM canais WHERE ativo ORDER BY id");
  log(`[${new Date().toLocaleString("pt-BR")}] coletando ${canais.length} canais...`);
  for (const c of canais) {
    const { novas, erro } = await coletarERegistrar(c, paginas);
    log(erro ? `  ${c.username}: erro (${erro})` : `  ${c.username}: ${novas} ofertas novas`);
  }
  await coletarAmazon(log);
  await resolverLinks(300, log); // aos poucos, para não atrasar a próxima coleta
  const { apagadas, resumos } = await limparOfertasAntigas();
  if (apagadas) log(`  limpeza: ${apagadas} ofertas com mais de ${PRAZO_OFERTAS_DIAS} dias viraram ${resumos} linhas de histórico`);
  const t = await um<{ n: number }>("SELECT COUNT(*) AS n FROM ofertas");
  log(`  total no banco: ${t?.n ?? 0}`);
}
