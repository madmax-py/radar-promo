import { after } from "next/server";
import { comLogin, erro } from "@/lib/api";
import { coletarTodos, estadoColeta, reservarColetaTodos } from "@/lib/coletor";

/** "Coletar todos": roda em segundo plano; a tela acompanha pelo GET /api/canais (campo coleta). */
export const POST = comLogin(async () => {
  if (!reservarColetaTodos()) return erro("Já tem uma coleta de todos os canais em andamento.", 409);
  after(() => coletarTodos(3));
  return Response.json({ ok: true, coleta: estadoColeta() });
}, { limite: [3, 600] });
