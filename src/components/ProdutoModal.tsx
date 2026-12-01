"use client";
/** Modal do produto: oferta em destaque, post original, onde mais apareceu (histórico) e compatibilidade com o Meu PC. */
import { useEffect, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Resultado } from "@/lib/compat";
import { cn } from "@/lib/utils";
import { Preco, SeloMenor } from "./Cartao";
import { Ic } from "./Icones";
import { Carregando, CompatTag, CupomBtn, LinkCanal, MsgErro, MsgsCompat, Nota, ParcTxt, Specs, useConfirmacao } from "./Pecas";
import { PainelCorpo, PainelTopo } from "./Painel";
import { api, brl, ehAmazonApi, lk, nomeCanal, paraCompat, quando, type ItemPC, type Oferta } from "./util";

interface Detalhe {
  ok: boolean;
  erro?: string;
  oferta: Oferta & { texto: string };
  historico: Oferta[];
  compat: Resultado[] | null;
}

function Grafico({ h }: { h: Oferta[] }) {
  if (h.length < 2) return <Nota>Só apareceu uma vez até agora. O gráfico aparece quando o produto for postado de novo.</Nota>;
  const W = 620, H = 180, P = 40, PE = 132; // PE: espaço à esquerda para os rótulos de preço (cabe a fonte maior do celular)
  const ps = h.map((x) => x.preco);
  const lo = Math.min(...ps), hi = Math.max(...ps);
  const t0 = new Date(h[0].data).getTime();
  const t1 = Math.max(new Date(h[h.length - 1].data).getTime(), t0 + 1);
  const X = (d: string) => PE + ((new Date(d).getTime() - t0) / (t1 - t0)) * (W - PE - P / 2);
  const Y = (v: number) => (hi === lo ? H / 2 : H - P / 1.5 - ((v - lo) / (hi - lo)) * (H - P * 1.5));
  const pts = h.map((x) => `${X(x.data).toFixed(1)},${Y(x.preco).toFixed(1)}`).join(" ");
  return (
    <svg className="overflow-visible [&_text]:fill-muted-foreground [&_text]:text-xs max-md:[&_text]:text-xl" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Gráfico do preço ao longo do tempo">
      <line x1={PE - 6} x2={W - P / 2} y1={Y(hi)} y2={Y(hi)} stroke="var(--border)" strokeDasharray="3 4" />
      <line x1={PE - 6} x2={W - P / 2} y1={Y(lo)} y2={Y(lo)} stroke="var(--border)" strokeDasharray="3 4" />
      <polyline className="pd-linha" points={pts} fill="none" stroke="var(--chart-2)" strokeWidth="2" strokeLinejoin="round" pathLength={1} />
      {h.map((x, i) => (
        <circle key={i} cx={X(x.data)} cy={Y(x.preco)} r="3.5" fill="var(--chart-2)"><title>{`${brl(x.preco)} · ${x.loja ?? ""} · ${quando(x.data)}`}</title></circle>
      ))}
      <text x={PE - 14} y={Y(hi) + 4} textAnchor="end">{brl(hi)}</text>
      {hi !== lo && <text x={PE - 14} y={Y(lo) + 4} textAnchor="end">{brl(lo)}</text>}
    </svg>
  );
}

/** Texto do post com os links clicáveis (sem HTML: o texto vem do Telegram). */
function TextoPost({ texto }: { texto: string }) {
  const partes: ReactNode[] = [];
  let ultimo = 0;
  for (const m of texto.matchAll(/https?:\/\/[^\s<>()"']+/g)) {
    partes.push(texto.slice(ultimo, m.index));
    partes.push(<a key={m.index} href={m[0]} target="_blank" rel="noopener noreferrer">{m[0]}</a>);
    ultimo = m.index + m[0].length;
  }
  partes.push(texto.slice(ultimo));
  return <div className="max-h-80 overflow-auto rounded-lg border bg-muted p-4 text-sm leading-relaxed break-words whitespace-pre-wrap">{partes}</div>;
}

interface Props {
  o: Oferta;
  pc: ItemPC[];
  onAddPc: (o: Oferta) => void;
}

export function ProdutoModal({ o: inicial, pc, onAddPc }: Props) {
  const [d, setD] = useState<Detalhe | null>(null);
  const [erro, setErro] = useState("");
  const [adicionado, confirmar] = useConfirmacao();
  // o Meu PC de quando o modal abriu: adicionar a peça por aqui não deve fazer ela conflitar consigo mesma
  const [pcJson] = useState(() => JSON.stringify(paraCompat(pc)));

  useEffect(() => {
    let vivo = true;
    api<Detalhe>("/api/produto", { method: "POST", json: { canal: inicial.canal, msg_id: inicial.msg_id, pc: JSON.parse(pcJson) } })
      .then((r) => {
        if (!vivo) return;
        if (r.ok) setD(r);
        else setErro(r.erro ?? "Não consegui carregar os detalhes.");
      })
      .catch(() => vivo && setErro("Não consegui falar com o servidor."));
    return () => {
      vivo = false;
    };
  }, [inicial.canal, inicial.msg_id, pcJson]);

  // mostra na hora o que o card já tinha; o resto entra quando a API responde
  const o: Oferta = d ? { ...inicial, ...d.oferta } : inicial;
  const h = d?.historico ?? [];
  const menor = h.length ? Math.min(...h.map((x) => x.preco)) : null;
  // os pontos do resumo (ofertas que já passaram do prazo) valem por todos os posts daquele dia
  const vezes = h.reduce((s, x) => s + (x.vezes ?? 1), 0);
  const ehMenor = vezes > 1 && menor != null && o.preco <= menor;
  const lojas = new Set(h.map((x) => x.loja).filter(Boolean)).size;
  const compatRelevante = d?.compat?.filter((c) => c.nivel !== "info" || !c.falta) ?? null;

  return (
    <>
      <PainelTopo descricao={o.categoria}>{o.titulo}</PainelTopo>
      <PainelCorpo>
      <div className="grid items-start gap-6 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <div className={cn("relative aspect-video rounded-xl border bg-white bg-contain bg-center bg-no-repeat md:aspect-square",
          !o.imagem && "grid place-items-center bg-muted text-muted-foreground")}
          style={o.imagem ? { backgroundImage: `url("${o.imagem}")` } : undefined}>
          {!o.imagem && <Ic n="caixa" className="size-10" />}
          {ehMenor && <div className="absolute top-2 left-2"><SeloMenor /></div>}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-1">
            <Preco o={o} className="text-3xl" />
            {o.preco_parcelado != null && o.preco_parcelado !== o.preco && <div className="text-xs text-muted-foreground tabular-nums">ou <ParcTxt o={o} /></div>}
            {o.preco_antigo ? (
              <div className="text-xs font-medium text-success">{Math.round((1 - o.preco / o.preco_antigo) * 100)}% abaixo do preço “de”</div>
            ) : null}
          </div>
          {(o.compat || o.cupom) && (
            <div className="flex flex-wrap items-center gap-1">
              <CompatTag n={o.compat} />{o.cupom && <CupomBtn cupom={o.cupom} dica="Esse preço precisa do cupom. Clique para copiar" />}
            </div>
          )}
          <Specs specs={o.specs} />
          <div className="text-sm text-muted-foreground">
            {o.loja && <><b className="font-medium text-foreground">{o.loja}</b> · </>}{nomeCanal(o.canal)} · {quando(o.data)}<LinkCanal o={o} />
          </div>
          <div className="flex flex-wrap gap-2">
            {o.link && (
              <a className={cn(buttonVariants(), "flex-1 no-underline")}
                href={lk(o)} target="_blank" rel="noopener noreferrer">
                Ver oferta na loja <Ic n="externo" />
              </a>
            )}
            <Button variant="outline" onClick={() => { onAddPc(o); confirmar(); }}>
              <span className="t-icon-swap" data-state={adicionado ? "b" : "a"}>
                <span data-icon="a"><Ic n="mais" /></span>
                <span data-icon="b"><Ic n="ok" /></span>
              </span>
              {adicionado ? "Adicionado" : "Meu PC"}
            </Button>
          </div>
        </div>
      </div>

      {erro && <MsgErro>{erro}</MsgErro>}
      {!d && !erro && <Carregando texto="Carregando histórico e post original…" />}

      {d && compatRelevante && compatRelevante.length > 0 && (
        <Secao titulo="Com o seu Meu PC">
          <MsgsCompat lista={compatRelevante} />
        </Secao>
      )}

      {d && (
        <Secao titulo="Histórico de preço"
          meta={vezes > 1 ? `apareceu ${vezes} vezes${lojas > 1 ? ` em ${lojas} lojas` : ""} · menor ${brl(menor)}` : "primeira vez"}>
          <Grafico h={h} />
          {h.length > 1 && (
            <Table className="mt-4">
              <TableHeader>
                <TableRow>
                  <TableHead>Quando</TableHead><TableHead>Loja</TableHead><TableHead className="max-md:hidden">Canal</TableHead>
                  <TableHead>Cupom</TableHead><TableHead className="text-right">Preço</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...h].reverse().map((x) => {
                  const esta = x.canal === o.canal && x.msg_id === o.msg_id;
                  // resumo: msg_id 0, um por dia + canal + loja
                  const chave = x.msg_id ? `${x.canal}/${x.msg_id}` : `r/${x.canal}/${x.loja}/${x.data}`;
                  return (
                    <TableRow key={chave} className={cn(esta && "bg-muted hover:bg-muted")}>
                      <TableCell className="tabular-nums">
                        {x.msg_id ? quando(x.data) : new Date(x.data).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" })}
                        {esta && <Badge className="ml-2">esta</Badge>}
                        {(x.vezes ?? 1) > 1 && (
                          <Badge variant="outline" className="ml-2" title="Posts desse dia (o preço é o menor deles)">{x.vezes}×</Badge>
                        )}
                      </TableCell>
                      <TableCell>{x.loja || "—"}</TableCell>
                      <TableCell className="max-md:hidden">{nomeCanal(x.canal)}</TableCell>
                      <TableCell>{x.cupom || ""}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {x.preco === menor && <span className="mr-1 inline-flex align-middle text-success" title="Menor preço já visto"><Ic n="desce" className="size-3.5" /></span>}
                        {x.link ? <a href={lk(x)} target="_blank" rel="noopener noreferrer">{brl(x.preco)}</a> : brl(x.preco)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Secao>
      )}

      {d && (
        <Secao titulo={ehAmazonApi(o.canal) ? "Dados da Amazon" : "Post original"}
          link={ehAmazonApi(o.canal) ? undefined : (
            <a className="ml-auto inline-flex items-center gap-1 text-sm font-normal text-muted-foreground no-underline hover:text-foreground hover:underline"
              href={`https://t.me/${o.canal}/${o.msg_id}`} target="_blank" rel="noopener noreferrer">abrir no Telegram <Ic n="externo" className="size-3" /></a>
          )}>
          <TextoPost texto={d.oferta.texto} />
        </Secao>
      )}
      </PainelCorpo>
    </>
  );
}

function Secao({ titulo, meta, link, children }: { titulo: string; meta?: string; link?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-6 border-t pt-6 t-entrar">
      <h3 className="mb-4 flex flex-wrap items-baseline gap-x-2 gap-y-1 font-heading text-base font-medium">
        {titulo}
        {meta && <span className="text-sm font-normal text-muted-foreground">{meta}</span>}
        {link}
      </h3>
      {children}
    </section>
  );
}
