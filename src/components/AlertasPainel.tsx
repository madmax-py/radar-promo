"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Nota } from "./Pecas";
import { PainelCorpo, PainelTopo } from "./Painel";
import { notificar } from "./alertas";
import type { Alertas, Oferta } from "./util";

const permissao = () => ("Notification" in window ? Notification.permission : "indisponível");

interface Props {
  logado: boolean;
  hw: string[];
  alertas: Alertas;
  exemplo?: Oferta;
  onSalvar: (a: Alertas) => void;
}

export function AlertasPainel({ logado, hw, alertas, exemplo, onSalvar }: Props) {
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
      <PainelTopo icone="sino" descricao={<>
        Quando o coletor trouxer uma oferta nova destas categorias, o navegador mostra uma notificação.
        Funciona enquanto esta aba estiver aberta (pode ficar minimizada).
        {logado ? " As escolhas ficam salvas na sua conta." : " As escolhas ficam salvas neste navegador; entre na sua conta para levá-las junto."}
      </>}>Alertas de hardware</PainelTopo>
      <PainelCorpo>
        <div className="divide-y">
          {hw.map((c) => (
            <div key={c} className="flex items-center gap-4 py-2">
              <Label className="flex-1 py-1">
                <Checkbox checked={!!rasc.cats[c]?.on} onCheckedChange={(v) => mudarCat(c, "on", v)} /> {c}
              </Label>
              <Input className="w-32 tabular-nums" type="number" min={0} placeholder="preço máx. R$" aria-label={"Preço máximo: " + c}
                value={rasc.cats[c]?.max ?? ""} onChange={(e) => mudarCat(c, "max", e.target.value)} />
            </div>
          ))}
          <div className="flex items-center gap-4 py-2">
            <Label htmlFor="al-palavras" className="whitespace-nowrap">Só se tiver:</Label>
            <Input id="al-palavras" className="flex-1" type="text" placeholder="ex.: 5060, ddr5, 5700x (vazio = qualquer)" value={rasc.palavras}
              onChange={(e) => setRasc({ ...rasc, palavras: e.target.value })} />
          </div>
        </div>
        <Nota>
          Permissão do navegador: {perm === "granted" ? "liberada" : perm === "denied" ? "bloqueada (libere no cadeado da barra de endereço)" : perm}
        </Nota>
      </PainelCorpo>
      <DialogFooter>
        <Button variant="outline" onClick={testar}>Testar</Button>
        {alertas.ativo && <Button variant="outline" onClick={() => salvar(false)}>Desativar</Button>}
        <Button onClick={() => salvar(true)}>{alertas.ativo ? "Salvar" : "Ativar alertas"}</Button>
      </DialogFooter>
    </>
  );
}
