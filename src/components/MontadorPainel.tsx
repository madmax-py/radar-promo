"use client";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { RespostaMontagem } from "@/lib/montador";
import { Carregando, CatPeca, CupomBtn, LinhaPeca, LinkCanal, MsgErro, MsgsCompat, Nota, TituloPeca, Valor, ValorSub } from "./Pecas";
import { PainelCorpo, PainelTopo } from "./Painel";
import { api, brl, DICA_EST, FORMA, lk, quando, type Oferta, type Prefs } from "./util";

type Form = NonNullable<Prefs["montador"]>;
type Ok = Extract<RespostaMontagem, { ok: true }>;
type Item = Ok["itens"][number];

/** Valor de um item: o do modo escolhido em destaque, o outro ao lado. */
function ValorItem({ x, parcelado }: { x: Item; parcelado: boolean }) {
  const q = x.quantidade;
  const dica = x.parcelado_estimado ? DICA_EST : undefined;
  const cartao = `${x.parcelado_estimado ? "≈ " : ""}${brl((x.preco_parcelado ?? x.preco) * q)}`;
  const forma = x.forma_pagamento ? FORMA[x.forma_pagamento as keyof typeof FORMA] : "";
  const avista = brl(x.preco_avista * q) + (forma ? ` ${forma}` : "");
  return parcelado ? (
    <><Valor title={dica}>{cartao}</Valor><ValorSub>no cartão{x.parcelas ? ` em ${x.parcelas}x` : ""} · {avista}</ValorSub></>
  ) : (
    <><Valor>{brl(x.preco_avista * q)}</Valor><ValorSub title={dica}>{forma ? forma + " · " : ""}{cartao} no cartão</ValorSub></>
  );
}

interface Props {
  inicial?: Form;
  onPrefs: (f: Form) => void;
  onUsar: (itens: Oferta[]) => void;
}

export function MontadorPainel({ inicial, onPrefs, onUsar }: Props) {
  const [f, setF] = useState<Form>(inicial ?? { orcamento: "", dias: "7", gpu: true, parcelado: true });
  const [r, setR] = useState<RespostaMontagem | null>(null);
  const [carregando, setCarregando] = useState(false);

  async function gerar(e: FormEvent) {
    e.preventDefault();
    onPrefs(f);
    setCarregando(true);
    try {
      const q = new URLSearchParams({ orcamento: f.orcamento, dias: f.dias, gpu: f.gpu ? "1" : "0", parcelado: f.parcelado ? "1" : "0" });
      setR(await api<RespostaMontagem>("/api/montar?" + q));
    } catch {
      setR({ ok: false, erro: "Não consegui falar com o servidor. O Next está rodando?" });
    } finally {
      setCarregando(false);
    }
  }

  return (
    <>
      <PainelTopo icone="montar" descricao="Escolhe, entre as ofertas do período, o PC mais forte que cabe no orçamento, com peças compatíveis entre si.">
        Montar PC automaticamente
      </PainelTopo>
      <PainelCorpo>
      <form className="grid grid-cols-2 items-end gap-4 rounded-lg border p-4 md:flex md:flex-wrap" onSubmit={gerar}>
        <div className="grid gap-2">
          <Label htmlFor="mt-orcamento">Orçamento máximo (R$)</Label>
          <Input id="mt-orcamento" className="tabular-nums md:w-40" type="number" min={500} step={50} required autoFocus
            placeholder="ex.: 5000" value={f.orcamento} onChange={(e) => setF({ ...f, orcamento: e.target.value })} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="mt-dias">Ofertas dos últimos</Label>
          <NativeSelect id="mt-dias" className="w-full" value={f.dias} onChange={(e) => setF({ ...f, dias: e.target.value })}>
            {[1, 3, 7, 15, 30, 60].map((d) => <NativeSelectOption key={d} value={String(d)}>{d === 1 ? "1 dia" : `${d} dias`}</NativeSelectOption>)}
          </NativeSelect>
        </div>
        <div className="col-span-2 flex flex-wrap gap-x-4 gap-y-2 md:flex-col">
          <Label>
            <Checkbox checked={f.gpu} onCheckedChange={(v) => setF({ ...f, gpu: v })} /> Incluir placa de vídeo
          </Label>
          <Label title="O orçamento e a escolha das peças passam a usar o total no cartão">
            <Checkbox checked={f.parcelado} onCheckedChange={(v) => setF({ ...f, parcelado: v })} /> Vou parcelar
          </Label>
        </div>
        <Button type="submit" className="col-span-2 md:ml-auto" disabled={carregando}>Gerar</Button>
      </form>
      <div>
        {carregando && <Carregando texto="Procurando a melhor combinação…" />}
        {!carregando && r && !r.ok && <MsgErro>{r.erro}</MsgErro>}
        {!carregando && r?.ok && <Resultado r={r} onUsar={() => onUsar(r.itens.flatMap((x) => Array.from({ length: x.quantidade }, () => x as unknown as Oferta)))} />}
      </div>
      </PainelCorpo>
    </>
  );
}

function Resultado({ r, onUsar }: { r: Ok; onUsar: () => void }) {
  const est = r.parcelado_estimado ? <span title={DICA_EST}>≈ </span> : null;
  return (
    <>
      <div className="mt-2">
        {r.itens.map((x, i) => (
          <LinhaPeca key={i} imagem={x.imagem}
            info={<>
              <CatPeca>{x.categoria}{x.loja ? " · " + x.loja : ""} · {quando(x.data)}</CatPeca>
              <TituloPeca href={lk(x)}>{x.quantidade > 1 ? `${x.quantidade}× ` : ""}{x.titulo}</TituloPeca>
              {(x.cupom || (x.link_direto && x.link_direto !== x.link)) && (
                <div className="flex flex-wrap items-center gap-1">
                  {x.cupom && <CupomBtn cupom={x.cupom} dica="Esse preço precisa do cupom. Clique para copiar" />}
                  <CatPeca><LinkCanal o={x} /></CatPeca>
                </div>
              )}
            </>}
            valor={<ValorItem x={x} parcelado={r.parcelado} />} />
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4 border-t pt-4 t-entrar">
        <div>
          <div className="text-2xl font-semibold tabular-nums">{r.parcelado ? est : null}{brl(r.total)}</div>
          <div className="text-xs text-muted-foreground">
            {r.parcelado ? <>no cartão · {brl(r.total_avista)} à vista/Pix</> : <>à vista/Pix · {est}{brl(r.total_parcelado)} no cartão</>}
            {" "}· sobram {brl(r.sobra)}
          </div>
        </div>
        <div className="text-xs text-muted-foreground" title="RTX 4060 + Ryzen 5 5600 ≈ 100">
          Desempenho estimado <b className="text-sm font-semibold text-foreground">{r.nota}</b>
          {r.nota_gpu ? <><br />vídeo {r.nota_gpu} · processador {r.nota_cpu}</> : null}
        </div>
        <Button className="max-md:w-full md:ml-auto" onClick={onUsar}>Usar no Meu PC</Button>
      </div>
      {r.compat.length > 0 && <div className="mt-6 border-t pt-4 t-entrar"><MsgsCompat lista={r.compat} /></div>}
      <Nota>
        Usa o menor preço de cada peça no período. Ofertas antigas podem ter acabado: confira cada link antes de comprar.
        &quot;Usar no Meu PC&quot; substitui a lista atual.
      </Nota>
    </>
  );
}
