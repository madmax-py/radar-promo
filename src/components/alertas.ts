/** Regras dos alertas de hardware: rodam na página (a cada coleta), sem precisar do painel aberto. */
import { brl, lk, nomeCanal, type Alertas, type Oferta } from "./util";

export function alertasPadrao(hw: string[]): Alertas {
  return { ativo: false, cats: Object.fromEntries(hw.map((c) => [c, { on: true, max: "" }])), palavras: "" };
}

export function passaFiltro(alertas: Alertas, o: Oferta) {
  const c = alertas.cats[o.categoria];
  if (!c?.on) return false;
  if (c.max && o.preco > +c.max) return false;
  const pal = alertas.palavras.toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
  const t = (o.titulo || "").toLowerCase();
  return !pal.length || pal.some((p) => t.includes(p));
}

export function notificar(o: Pick<Oferta, "preco" | "categoria" | "titulo" | "canal"> & Partial<Oferta>) {
  const n = new Notification(`${brl(o.preco)} · ${o.categoria}`, {
    body: `${o.titulo}${o.cupom ? `\nCupom: ${o.cupom}` : ""}\n${o.loja || ""} · ${nomeCanal(o.canal)}`,
    icon: o.imagem || undefined,
    tag: `${o.canal}/${o.msg_id ?? 0}`,
  });
  n.onclick = () => {
    if (o.link) open(lk({ link: o.link, link_direto: o.link_direto }), "_blank", "noopener");
    n.close();
  };
}
