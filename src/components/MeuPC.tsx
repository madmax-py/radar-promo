"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { Resultado } from "@/lib/compat";
import { cn } from "@/lib/utils";
import { Ic } from "./Icones";
import { Carregando, CatPeca, CompatTag, CupomBtn, LinhaPeca, MsgErro, MsgsCompat, Nota, ParcTxt, Selo, Specs, TituloPeca, Valor, ValorSub } from "./Pecas";
import { PainelCorpo, PainelTopo } from "./Painel";
import { api, brl, DICA_EST, itemPC, lk, paraCompat, PC_CATS, quando, type ItemPC, type Oferta, type Prefs } from "./util";

const ORD = { erro: 0, aviso: 1, info: 2, ok: 3 } as const;
const PRINCIPAIS = ["Processador", "Placa-mãe", "Memória RAM", "Placa de vídeo", "SSD / HD", "Fonte", "Gabinete"];

interface Props {
  pc: ItemPC[];
  logado: boolean;
  onMudar: (l: ItemPC[]) => void;
  prefsTroca?: Prefs["troca"];
  onPrefsTroca: (p: NonNullable<Prefs["troca"]>) => void;
}

/** Gaveta do Meu PC. Dentro dela, "Trocar" abre a lista de ofertas da mesma categoria. */
export function MeuPC({ pc, logado, onMudar, prefsTroca, onPrefsTroca }: Props) {
  const [troca, setTroca] = useState<number | null>(null);
  const ordenado = useMemo(() => [...pc].sort((a, b) => PC_CATS.indexOf(a.categoria) - PC_CATS.indexOf(b.categoria)), [pc]);

  // peças sem imagem (vindas de versões antigas): busca a foto do post pelo título, uma vez
  useEffect(() => {
    const faltam = [...new Set(pc.filter((x) => x.imagem === undefined).map((x) => x.titulo))];
    if (!faltam.length) return;
    api<Record<string, string>>("/api/imagens", { method: "POST", json: { titulos: faltam } })
      .then((mapa) => onMudar(pc.map((x) => (x.imagem !== undefined ? x : { ...x, imagem: mapa[x.titulo] ?? null }))))
      .catch(() => {});
  }, [pc, onMudar]);

  if (troca != null && ordenado[troca]) {
    return (
      <Troca
        atual={ordenado[troca]}
        resto={ordenado.filter((_, k) => k !== troca)}
        prefs={prefsTroca ?? { dias: "30", compat: true }}
        onPrefs={onPrefsTroca}
        onEscolher={(o) => {
          const l = [...ordenado];
          l[troca] = itemPC(o);
          onMudar(l);
          setTroca(null);
        }}
        onVoltar={() => setTroca(null)}
      />
    );
  }
  return <Lista l={ordenado} logado={logado} onTrocar={setTroca} onRemover={(i) => onMudar(ordenado.filter((_, k) => k !== i))} />;
}

function Lista({ l, logado, onTrocar, onRemover }: {
  l: ItemPC[]; logado: boolean; onTrocar: (i: number) => void; onRemover: (i: number) => void;
}) {
  const [cp, setCp] = useState<{ resultado: Resultado[]; specs: string[][] }>({ resultado: [], specs: [] });
  const chave = JSON.stringify(paraCompat(l));
  useEffect(() => {
    let vivo = true;
    api<{ resultado: Resultado[]; specs: string[][] }>("/api/compat", { method: "POST", json: { itens: JSON.parse(chave) } })
      .then((r) => vivo && r.resultado && setCp(r)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [chave]);

  const pior = (i: number) =>
    cp.resultado.some((r) => r.nivel === "erro" && r.itens.includes(i)) ? "erro"
      : cp.resultado.some((r) => r.nivel === "aviso" && r.itens.includes(i)) ? "aviso" : "";
  const res = [...cp.resultado].sort((a, b) => ORD[a.nivel] - ORD[b.nivel]);
  const nErr = res.filter((r) => r.nivel === "erro").length;
  const nAv = res.filter((r) => r.nivel === "aviso").length;
  const tem = new Set(l.map((x) => x.categoria));
  if (tem.has("Kit CPU + placa")) ["Processador", "Placa-mãe"].forEach((c) => tem.add(c));
  const faltam = PRINCIPAIS.filter((c) => !tem.has(c));
  const estimado = l.some((x) => x.parcelado_estimado !== false);

  return (
    <>
      <PainelTopo icone="pc">Meu PC</PainelTopo>
      <PainelCorpo>
      {l.length ? l.map((x, i) => (
        <LinhaPeca key={i} imagem={x.imagem} tom={pior(i)}
          info={<>
            <CatPeca>{x.categoria}{x.loja ? " · " + x.loja : ""}</CatPeca>
            <TituloPeca href={x.link}>{x.titulo}</TituloPeca>
            {x.cupom && <div className="flex flex-wrap items-center gap-1"><CupomBtn cupom={x.cupom} dica="Esse preço precisa do cupom. Clique para copiar" /></div>}
            <Specs specs={cp.specs[i]} />
          </>}
          valor={<>
            <Valor>{brl(x.preco)}</Valor>
            {x.preco_parcelado != null && x.preco_parcelado !== x.preco && <ValorSub><ParcTxt o={x} /></ValorSub>}
          </>}
          acoes={<>
            <Button variant="outline" size="sm" title="Escolher outra oferta para esta peça" onClick={() => onTrocar(i)}>
              <Ic n="trocar" />Trocar
            </Button>
            <Button variant="outline" size="icon-sm" title="Remover" aria-label="Remover" onClick={() => onRemover(i)}><Ic n="x" /></Button>
          </>} />
      )) : <Nota>Use “+ PC” nas ofertas, ou o botão Montar, para montar seu computador aqui.</Nota>}
      <div className="mt-4 flex flex-col gap-1 tabular-nums">
        <div className="flex items-baseline justify-between text-xl font-semibold">
          <span>Total à vista/Pix</span><span>{brl(l.reduce((a, x) => a + (x.preco || 0), 0))}</span>
        </div>
        {l.length > 0 && (
          <div className="flex items-baseline justify-between text-base font-medium text-muted-foreground">
            <span>No cartão</span>
            <span title={estimado ? `Parte dos valores é estimada. ${DICA_EST}` : undefined}>
              {estimado ? "≈ " : ""}{brl(l.reduce((a, x) => a + (x.preco_parcelado ?? x.preco ?? 0), 0))}
            </span>
          </div>
        )}
      </div>
      <div className={cn("mt-4 flex items-start gap-2 text-sm [&>svg]:mt-0.5", faltam.length ? "text-muted-foreground" : "text-success")}>
        {faltam.length
          ? <><Ic n="info" /><span>Ainda falta: {faltam.join(", ")}</span></>
          : <><Ic n="ok" /><span>Todas as peças principais escolhidas.</span></>}
      </div>
      {(l.length >= 2 || res.length > 0) && (
        <div className="mt-6 border-t pt-4 t-entrar">
          <h3 className="mb-2 flex items-center gap-2 font-heading text-base font-medium">
            Compatibilidade
            {nErr ? <Selo tom="erro" icone="erro">{nErr} problema{nErr > 1 ? "s" : ""}</Selo>
              : nAv ? <Selo tom="aviso" icone="aviso">{nAv} ponto{nAv > 1 ? "s" : ""} de atenção</Selo>
                : <Selo tom="ok" icone="ok">tudo certo até aqui</Selo>}
          </h3>
          <MsgsCompat lista={res} />
          <Nota>Verificação automática pelo título dos anúncios. É uma ajuda, não garantia: confira as especificações antes de comprar.</Nota>
        </div>
      )}
      <Nota>Confira sempre o preço no link antes de comprar. Ofertas expiram rápido.
        {logado ? " O Meu PC fica salvo na sua conta." : " O Meu PC fica salvo neste navegador; ao entrar na sua conta, ele vai junto."}</Nota>
      </PainelCorpo>
    </>
  );
}

interface PropsTroca {
  atual: ItemPC;
  resto: ItemPC[];
  prefs: NonNullable<Prefs["troca"]>;
  onPrefs: (p: NonNullable<Prefs["troca"]>) => void;
  onEscolher: (o: Oferta) => void;
  onVoltar: () => void;
}

function Troca({ atual, resto, prefs, onPrefs, onEscolher, onVoltar }: PropsTroca) {
  const [q, setQ] = useState("");
  const [qAtrasado, setQAtrasado] = useState("");
  const [lista, setLista] = useState<Oferta[] | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setQAtrasado(q), 250);
    return () => clearTimeout(t);
  }, [q]);
  const pcJson = JSON.stringify(paraCompat(resto));
  useEffect(() => {
    let vivo = true;
    const p = new URLSearchParams({ categoria: atual.categoria, q: qAtrasado, dias: prefs.dias, ordem: "preco", limite: "300" });
    if (resto.length) {
      p.set("pc", pcJson);
      if (prefs.compat) p.set("so_compat", "1");
    }
    for (const [k, v] of [...p]) if (!v) p.delete(k);
    api<Oferta[]>("/api/ofertas?" + p)
      .then((r) => {
        if (!vivo) return;
        const vistos = new Set<string>(); // já vem do mais barato: fica a melhor de cada produto
        setErro(false);
        setLista(r.filter((o) => !vistos.has(o.chave) && !!vistos.add(o.chave))
          .sort((a, b) => (a.preco_parcelado ?? a.preco) - (b.preco_parcelado ?? b.preco)).slice(0, 60));
      })
      .catch(() => vivo && setErro(true));
    return () => {
      vivo = false;
    };
    // resto.length entra pelo pcJson
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atual.categoria, qAtrasado, prefs.dias, prefs.compat, pcJson]);

  return (
    <>
      <PainelTopo antes={
        <Button variant="outline" size="icon-sm" title="Voltar ao Meu PC" aria-label="Voltar ao Meu PC" onClick={onVoltar}>
          <Ic n="esq" />
        </Button>
      }>Trocar {atual.categoria.toLowerCase()}</PainelTopo>
      <PainelCorpo>
      <div className="rounded-lg border bg-muted px-3 py-2 text-sm text-muted-foreground">
        Atual: {atual.titulo} · <b className="font-medium text-foreground">{brl(atual.preco)}</b>{atual.loja ? " · " + atual.loja : ""}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Input className="basis-full md:flex-1 md:basis-auto" type="search"
          placeholder="Filtrar: 5060, b550, 750w, kingston…" aria-label="Filtrar ofertas" value={q} onChange={(e) => setQ(e.target.value)} />
        <NativeSelect className="max-md:flex-1" aria-label="Período" value={prefs.dias}
          onChange={(e) => onPrefs({ ...prefs, dias: e.target.value })}>
          {[["7", "7 dias"], ["15", "15 dias"], ["30", "30 dias"], ["", "60 dias"]].map(([v, n]) => <NativeSelectOption key={v} value={v}>{n}</NativeSelectOption>)}
        </NativeSelect>
        <Label title="Esconde o que não encaixa com as outras peças do Meu PC">
          <Checkbox checked={prefs.compat} onCheckedChange={(v) => onPrefs({ ...prefs, compat: v })} /> Só compatíveis
        </Label>
      </div>
      <Nota className="mt-2">Mais barato no cartão primeiro · uma oferta por produto.</Nota>
      <div>
        {erro ? <MsgErro>Não consegui falar com o servidor.</MsgErro>
          : !lista ? <Carregando />
            : !lista.length ? <Nota>Nenhuma oferta encontrada. Tente um período maior ou desmarque &quot;Só compatíveis&quot;.</Nota>
              : lista.map((o) => (
                <LinhaPeca key={`${o.canal}/${o.msg_id}`} imagem={o.imagem}
                  info={<>
                    <CatPeca>{o.loja ? o.loja + " · " : ""}{quando(o.data)}</CatPeca>
                    <TituloPeca href={lk(o)}>{o.titulo}</TituloPeca>
                    {(o.compat || o.cupom) && <div className="flex flex-wrap items-center gap-1"><CompatTag n={o.compat} curto />{o.cupom && <CupomBtn cupom={o.cupom} />}</div>}
                    <Specs specs={o.specs} />
                  </>}
                  valor={<>
                    <Valor>{brl(o.preco)}</Valor>
                    <ValorSub><ParcTxt o={o} /></ValorSub>
                  </>}
                  acoes={<Button size="sm" onClick={() => onEscolher(o)}>Escolher</Button>} />
              ))}
      </div>
      </PainelCorpo>
    </>
  );
}
