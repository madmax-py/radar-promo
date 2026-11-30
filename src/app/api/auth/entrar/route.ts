import { abrirSessao, conferirSenha, hashSenha } from "@/lib/auth";
import { erro, lerJson, semLogin } from "@/lib/api";
import { ipDe } from "@/lib/acessos";
import { um } from "@/lib/db";
import { estourou, zerar } from "@/lib/limite";

// compara mesmo quando o e-mail não existe, para o tempo de resposta não entregar quais e-mails têm conta
let hashFalso: Promise<string> | null = null;

/** Tentativas por IP a cada 15 minutos, somando todos os e-mails (contra testar uma senha em muitas contas). */
const TENTATIVAS_POR_IP = 30;

export const POST = semLogin(async (req) => {
  const { email = "", senha = "" } = await lerJson<{ email: string; senha: string }>(req);
  const e = String(email).trim().toLowerCase();
  // o do IP vem antes: barra o abuso sem gastar o bcrypt
  if (estourou(`entrar-ip:${ipDe(req)}`, TENTATIVAS_POR_IP) || estourou(`entrar:${e}`)) {
    return erro("Muitas tentativas. Espere alguns minutos.", 429);
  }
  const u = await um<{ id: number; senha_hash: string }>("SELECT id, senha_hash FROM usuarios WHERE lower(email)=$1", [e]);
  hashFalso ??= hashSenha("senha-que-ninguem-usa");
  const certa = await conferirSenha(String(senha), u?.senha_hash ?? (await hashFalso));
  if (!u || !certa) return erro("E-mail ou senha incorretos.", 401);
  zerar(`entrar:${e}`);
  await abrirSessao(u.id);
  return Response.json({ ok: true });
});
