import { abrirSessao, EMAIL_OK, hashSenha, SENHA_MIN } from "@/lib/auth";
import { erro, lerJson, semLogin } from "@/lib/api";
import { pool } from "@/lib/db";
import { ipDe } from "@/lib/acessos";
import { estourou } from "@/lib/limite";

export const POST = semLogin(async (req) => {
  const { email = "", senha = "", nome = "" } = await lerJson<{ email: string; senha: string; nome: string }>(req);
  const e = String(email).trim().toLowerCase();
  const n = String(nome).trim().slice(0, 80);
  if (!EMAIL_OK.test(e)) return erro("E-mail inválido.");
  if (!n) return erro("Informe seu nome.");
  if (String(senha).length < SENHA_MIN) return erro(`A senha precisa ter pelo menos ${SENHA_MIN} caracteres.`);
  if (estourou(`cadastro:${ipDe(req)}`, 20)) {
    return erro("Muitas tentativas. Espere alguns minutos.", 429);
  }

  const hash = await hashSenha(String(senha));
  const cli = await pool().connect();
  let id: number;
  try {
    await cli.query("BEGIN");
    await cli.query("LOCK TABLE usuarios IN SHARE ROW EXCLUSIVE MODE"); // o primeiro cadastro vira admin, sem corrida
    const existe = await cli.query("SELECT 1 FROM usuarios WHERE lower(email)=$1", [e]);
    if (existe.rowCount) {
      await cli.query("ROLLBACK");
      return erro("Já existe uma conta com esse e-mail.", 409);
    }
    const r = await cli.query(
      `INSERT INTO usuarios (email, nome, senha_hash, admin)
       VALUES ($1, $2, $3, NOT EXISTS (SELECT 1 FROM usuarios)) RETURNING id`,
      [e, n, hash],
    );
    id = r.rows[0].id;
    await cli.query("INSERT INTO dados_usuario (usuario_id) VALUES ($1)", [id]);
    await cli.query("COMMIT");
  } catch (x) {
    await cli.query("ROLLBACK");
    throw x;
  } finally {
    cli.release();
  }
  await abrirSessao(id);
  return Response.json({ ok: true });
});
