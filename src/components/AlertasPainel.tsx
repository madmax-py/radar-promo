"use client";
import { useState } from "react";
import { Ic } from "./Icones";
import { Fechar } from "./Pecas";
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

const permissao = () => ("Notification" in window ? Notification.permission : "indisponível");

interface Props {
  logado: boolean;
  hw: string[];
  alertas: Alertas;
  exemplo?: Oferta;
  onSalvar: (a: Alertas) => void;
  onFechar: () => void;
}

export function AlertasPainel({ logado, hw, alertas, exemplo, onSalvar, onFechar }: Props) {
  const [rasc, setRasc] = useState<Alertas>(() => ({
    ...alertas,
    cats: Object.fromEntries(hw.map((c) => [c, alertas.cats[c] ?? { on: true, max: "" }])),
  }));
  const [perm, setPerm] = useState(permissao);

  async function salvar(ativar: boolean) {
    if (ativar && "Notification" in window && Notification.permission === "default") await Notification.requestPermission();
    setPerm(permissao());
    const novo = { ...rasc, palavras: rasc.palavras.trim(), ativo: ativar && permissao() === "granted" };
    setRasc(novo);
    onSalvar(novo);
  }
  function testar() {
    if (permissao() !== "granted") return salvar(true);
    notificar(exemplo ?? { categoria: "Placa de vídeo", preco: 1999, titulo: "Exemplo de alerta", canal: "teste" });
  }
  const mudarCat = (c: string, campo: "on" | "max", v: boolean | string) =>
    setRasc((r) => ({ ...r, cats: { ...r.cats, [c]: { ...r.cats[c], [campo]: v } } }));

  return (
    <>
      <div className="p-topo"><h2><Ic n="sino" />Alertas de hardware</h2><Fechar onClick={onFechar} /></div>
      <p className="desc">
        Quando o coletor trouxer uma oferta nova destas categorias, o navegador mostra uma notificação.
        Funciona enquanto esta aba estiver aberta (pode ficar minimizada).
        {logado ? " As escolhas ficam salvas na sua conta." : " As escolhas ficam salvas neste navegador; entre na sua conta para levá-las junto."}
      </p>
      {hw.map((c) => (
        <label key={c} className="al-linha">
          <input type="checkbox" checked={!!rasc.cats[c]?.on} onChange={(e) => mudarCat(c, "on", e.target.checked)} /> {c}
          <input className="campo num" type="number" min={0} placeholder="preço máx. R$" value={rasc.cats[c]?.max ?? ""}
            onChange={(e) => mudarCat(c, "max", e.target.value)} />
        </label>
      ))}
      <div className="al-linha">Só se tiver:
        <input className="campo" type="text" placeholder="ex.: 5060, ddr5, 5700x (vazio = qualquer)" value={rasc.palavras}
          onChange={(e) => setRasc({ ...rasc, palavras: e.target.value })} />
      </div>
      <div className="al-botoes">
        <button className="btn pri" onClick={() => salvar(true)}>{alertas.ativo ? "Salvar" : "Ativar alertas"}</button>
        {alertas.ativo && <button className="btn" onClick={() => salvar(false)}>Desativar</button>}
        <button className="btn" onClick={testar}>Testar</button>
        <span className="nota">
          Permissão: {perm === "granted" ? "liberada" : perm === "denied" ? "bloqueada (libere no cadeado da barra de endereço)" : perm}
        </span>
      </div>
    </>
  );
}
