import { after } from "next/server";
import { aberto, comLogin, erro, lerJson } from "@/lib/api";
import { listarCanais, lojaValida, testarCanal } from "@/lib/canais";
import { coletarERegistrar, estadoColeta, type Canal } from "@/lib/coletor";
import { um } from "@/lib/db";
import { LOJAS } from "@/lib/parser";

/** A lista é pública; quem não entrou não vê quem adicionou cada canal. */
export const GET = aberto(async (_req, u) => {
  return Response.json({
    canais: await listarCanais(u),
    lojas: LOJAS,
    coleta: estadoColeta(),
  });
}, { limite: [60, 60] });

/** Adiciona um canal: confere a prévia, salva e já faz a primeira coleta em segundo plano. */
export const POST = comLogin(async (req, u) => {
  const body = await lerJson<{
    entrada: string;
    nome: string;
    loja_padrao: string;
  }>(req);
  const loja = lojaValida(body.loja_padrao);
  const t = await testarCanal(String(body.entrada ?? ""), loja);
  if (!t.ok) return erro(t.erro);
  if (t.ja_existe)
    return erro(`Esse canal já está na lista (${t.ja_existe.nome}).`, 409);
  if (!t.ofertas) {
    return erro(
      "O canal abriu, mas nenhuma das últimas mensagens parece uma oferta com preço (R$). Não adicionei.",
    );
  }
  const nome =
    String(body.nome ?? "")
      .trim()
      .slice(0, 80) ||
    t.titulo ||
    t.username;
  const canal = await um<Canal>(
    `INSERT INTO canais (username, nome, loja_padrao, criado_por) VALUES ($1,$2,$3,$4)
     ON CONFLICT DO NOTHING RETURNING id, username, nome, loja_padrao, ativo`,
    [t.username, nome, loja, u.id],
  );
  if (!canal) return erro("Esse canal já está na lista.", 409);
  after(() => coletarERegistrar(canal, 5)); // ~100 mensagens; depois o coletor segue de hora em hora
  return Response.json({ ok: true, canal });
}, { limite: [20, 3600] });
