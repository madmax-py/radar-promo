/** Leitura da prévia pública t.me/s/<canal>, que todo canal público tem. */
import * as cheerio from "cheerio";

export const HEADERS_TG = { "User-Agent": "Mozilla/5.0 (RadarPromo; uso pessoal)" };

export interface MensagemTg {
  id: number;
  texto: string;
  links: string[];
  data: string | null;
  imagem: string | null;
}

export interface PaginaTg {
  titulo: string | null; // nome do canal, quando a página mostra
  mensagens: MensagemTg[];
}

/** Extrai as mensagens de uma página t.me/s/<canal>. */
export function lerPaginaHtml(html: string): PaginaTg {
  const $ = cheerio.load(html);
  const mensagens: MensagemTg[] = [];
  $("div.tgme_widget_message[data-post]").each((_, el) => {
    const div = $(el);
    const id = parseInt(String(div.attr("data-post")).split("/").pop() ?? "", 10);
    const corpo = div.find(".tgme_widget_message_text").first();
    if (!corpo.length || Number.isNaN(id)) return;
    corpo.find("br").replaceWith("\n");
    const texto = corpo.text();
    const links = corpo.find("a[href]").map((_i, a) => $(a).attr("href") ?? "").get().filter((h) => h.startsWith("http"));
    const data = div.find("time[datetime]").first().attr("datetime") ?? null;
    const estilo = div.find(".tgme_widget_message_photo_wrap[style]").first().attr("style");
    const m = estilo ? /url\('([^']+)'\)/.exec(estilo) : null;
    mensagens.push({ id, texto, links, data, imagem: m ? m[1] : null });
  });
  const titulo = $(".tgme_channel_info_header_title").first().text().trim() || null;
  return { titulo, mensagens };
}

/** Normaliza o que a pessoa colou ("https://t.me/canal", "t.me/s/canal", "@canal", "canal") para o username. */
export function usernameDe(entrada: string): string | null {
  let s = entrada.trim();
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.(?:me|dog)\/(?:s\/)?([^/?#\s]+)/i.exec(s);
  if (m) s = m[1];
  s = s.replace(/^@/, "");
  // usernames do Telegram: 4 a 32 caracteres, letras, números e _, começando com letra
  return /^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(s) ? s : null;
}

export class CanalNaoEncontrado extends Error {}

/** Baixa uma página da prévia. before = id da mensagem mais antiga já vista (para ir mais fundo). */
export async function buscarPagina(canal: string, before?: number): Promise<PaginaTg> {
  const url = `https://t.me/s/${encodeURIComponent(canal)}` + (before ? `?before=${before}` : "");
  const pedir = () => fetch(url, { headers: HEADERS_TG, redirect: "manual", signal: AbortSignal.timeout(20000) });
  let r: Response;
  try {
    r = await pedir();
  } catch {
    await new Promise((ok) => setTimeout(ok, 1500)); // falha de rede passageira: tenta mais uma vez
    r = await pedir();
  }
  // canal sem prévia pública (ou que não existe) redireciona para t.me/<canal>
  if (r.status >= 300 && r.status < 400) throw new CanalNaoEncontrado("O canal não tem prévia pública em t.me/s/.");
  if (!r.ok) throw new Error(`t.me respondeu ${r.status}`);
  return lerPaginaHtml(await r.text());
}
