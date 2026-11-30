/** Contas e sessões. A sessão é um token aleatório num cookie httpOnly; no banco fica só o sha256 dele. */
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { query, um } from "./db";

export const COOKIE = "radar_sessao";
const DURACAO_DIAS = 30;

export interface Usuario {
  id: number;
  email: string;
  nome: string;
  admin: boolean;
}

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export async function hashSenha(senha: string) {
  return bcrypt.hash(senha, 11);
}

export async function conferirSenha(senha: string, hash: string) {
  return bcrypt.compare(senha, hash);
}

/** Cria a sessão no banco e grava o cookie (só funciona em Route Handler / Server Function). */
export async function abrirSessao(usuarioId: number) {
  const token = randomBytes(32).toString("base64url");
  const expira = new Date(Date.now() + DURACAO_DIAS * 86400_000);
  await query("INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES ($1,$2,$3)", [hashToken(token), usuarioId, expira]);
  await query("DELETE FROM sessoes WHERE usuario_id=$1 AND expira_em < now()", [usuarioId]); // faxina
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.COOKIE_INSEGURO !== "1",
    path: "/",
    expires: expira,
  });
}

export async function fecharSessao() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await query("DELETE FROM sessoes WHERE token_hash=$1", [hashToken(token)]);
  jar.delete(COOKIE);
}

/** Usuário da sessão atual, ou null. */
export async function usuarioAtual(): Promise<Usuario | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  return um<Usuario>(
    `SELECT u.id, u.email, u.nome, u.admin FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
     WHERE s.token_hash=$1 AND s.expira_em > now()`,
    [hashToken(token)],
  );
}

export const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const SENHA_MIN = 8;
