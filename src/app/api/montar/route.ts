import { aberto, erro } from "@/lib/api";
import { montar } from "@/lib/montador";
import { ofertasDoPeriodo } from "@/lib/ofertas";

export const GET = aberto(async (req) => {
  const a = new URL(req.url).searchParams;
  const orcamento = parseFloat(a.get("orcamento") ?? "0");
  const dias = parseInt(a.get("dias") ?? "7", 10);
  if (!Number.isFinite(orcamento) || !Number.isFinite(dias)) return erro("Orçamento ou período inválido.");
  if (orcamento <= 0 || dias < 1 || dias > 365) return erro("Informe um orçamento e um período entre 1 e 365 dias.");
  const linhas = await ofertasDoPeriodo(dias);
  return Response.json(montar(linhas, orcamento, dias, (a.get("gpu") ?? "1") === "1", a.get("parcelado") === "1"));
}, { limite: [10, 60] });
