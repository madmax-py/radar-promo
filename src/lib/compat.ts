/**
 * Verificação de compatibilidade entre peças a partir do título das ofertas.
 *
 * Tudo aqui é estimativa feita em cima do texto do anúncio + tabelas de referência.
 * Quando o título não tem informação suficiente, o campo fica null e o sistema
 * avisa "confira" em vez de arriscar um palpite.
 */
import { semAcento, unicos } from "./texto";

// ------------------------------------------------------------------ tabelas
type Socket = "AM4" | "AM5" | "LGA1200" | "LGA1700" | "LGA1851" | "antigo";
export type Formato = "itx" | "matx" | "atx" | "eatx";

// chipset -> [socket, memória]. Memória null = existe placa DDR4 e DDR5 com esse chipset.
export const CHIPSETS: Record<string, [Socket, string | null]> = {
  ...Object.fromEntries(["A320", "B350", "X370", "B450", "X470", "A520", "B550", "X570"].map((c) => [c, ["AM4", "DDR4"]])),
  ...Object.fromEntries(["A620", "B650", "X670", "B840", "B850", "X870"].map((c) => [c, ["AM5", "DDR5"]])),
  ...Object.fromEntries(["H410", "B460", "H470", "Z490", "H510", "B560", "H570", "Z590"].map((c) => [c, ["LGA1200", "DDR4"]])),
  ...Object.fromEntries(["H610", "B660", "H670", "Z690", "B760", "H770", "Z790"].map((c) => [c, ["LGA1700", null]])),
  ...Object.fromEntries(["H810", "B860", "Z890"].map((c) => [c, ["LGA1851", "DDR5"]])),
};

// consumo típico da placa de vídeo inteira (W) — valores aproximados
export const GPUS: Record<string, number> = {
  "gtx 1650": 75, "gtx 1660": 125, "rtx 2060": 160, "rtx 3050": 130, "rtx 3060 ti": 200, "rtx 3060": 170,
  "rtx 3070 ti": 290, "rtx 3070": 220, "rtx 3080": 320, "rtx 3090": 350,
  "rtx 4060 ti": 165, "rtx 4060": 115, "rtx 4070 ti super": 285, "rtx 4070 ti": 285,
  "rtx 4070 super": 220, "rtx 4070": 200, "rtx 4080": 320, "rtx 4090": 450,
  "rtx 5050": 130, "rtx 5060 ti": 180, "rtx 5060": 145, "rtx 5070 ti": 300, "rtx 5070": 250,
  "rtx 5080": 360, "rtx 5090": 575,
  "rx 6500 xt": 107, "rx 6600 xt": 160, "rx 6600": 132, "rx 6650 xt": 180, "rx 6700 xt": 230,
  "rx 6750 xt": 250, "rx 6800": 250, "rx 7600 xt": 190, "rx 7600": 165, "rx 7700 xt": 245,
  "rx 7800 xt": 263, "rx 7900 gre": 260, "rx 7900 xtx": 355, "rx 7900 xt": 315,
  "rx 9060 xt": 160, "rx 9070 xt": 304, "rx 9070": 220,
  "arc a580": 185, "arc a750": 225, "arc a770": 225, "arc b570": 150, "arc b580": 190,
};
const GPUS_POR_TAMANHO = Object.keys(GPUS).sort((a, b) => b.length - a.length); // "5060 ti" antes de "5060"

// Ryzen que normalmente NÃO vêm com cooler na caixa
const RYZEN_SEM_COOLER = /^(5700x|5800x.*|5900x.*|5950x|7600x|7700x|7800x3d|79\d0x.*|9\d00x.*|9\d50x.*|9800x3d)$/;

export const ORDEM_FORMATO: Record<Formato, number> = { itx: 1, matx: 2, atx: 3, eatx: 4 };
export const NOME_FORMATO: Record<Formato, string> = { itx: "Mini-ITX", matx: "Micro-ATX", atx: "ATX", eatx: "E-ATX" };

export function norm(s: string | null | undefined): string {
  return semAcento(s).replace(/\s+/g, " ");
}

export interface Peca {
  tipo: "cpu" | "placa" | "ram" | "gpu" | "fonte" | "gabinete" | "cooler" | "armazenamento";
  idx?: number;
  // cpu
  marca?: string;
  modelo?: string | null;
  codigo?: string;
  socket?: Socket | null;
  igpu?: boolean;
  tdp?: number;
  cooler_incluso?: boolean | null;
  serie?: number;
  // placa
  chipset?: string | null;
  ddr?: string | null;
  formato?: Formato | null;
  // ram
  sodimm?: boolean;
  // gpu
  chave?: string | null;
  consumo?: number | null;
  // fonte
  watts?: number | null;
  // gabinete
  formato_max?: Formato | null;
}

// ------------------------------------------------------------------ extração por tipo
function cpu(t: string): Peca | null {
  let m = /ryzen\s*([3579])\s*(?:pro\s*)?(\d{4})\s*(x3d|xt|x|gt|ge|g|f)?\b/.exec(t);
  if (m) {
    const n = m[2];
    const suf = m[3] ?? "";
    const serie = parseInt(n[0], 10);
    const socket: Socket = [7, 8, 9].includes(serie) ? "AM5" : "AM4";
    const igpu = serie === 7 || serie === 9 ? suf !== "f" : suf.startsWith("g");
    const modelo = `${n}${suf}`;
    const tier = parseInt(m[1], 10);
    const tdp = tier === 9 && serie >= 7 ? 170 : suf.startsWith("x") && tier >= 7 ? 120 : suf === "x" ? 105 : 65;
    const cooler = RYZEN_SEM_COOLER.test(modelo) ? false : null;
    return { tipo: "cpu", marca: "AMD", modelo: `Ryzen ${tier} ${n}${suf.toUpperCase()}`, codigo: modelo,
      socket, igpu, tdp, cooler_incluso: cooler, serie };
  }
  m = /core\s*ultra\s*([3579])\s*(2\d\d)\s*(kf|k|f|t)?\b/.exec(t);
  if (m) {
    const suf = m[3] ?? "";
    return { tipo: "cpu", marca: "Intel", modelo: `Core Ultra ${m[1]} ${m[2]}${suf.toUpperCase()}`,
      codigo: m[2] + suf, socket: "LGA1851", igpu: !suf.includes("f"), tdp: suf.includes("k") ? 125 : 65,
      cooler_incluso: suf.includes("k") ? false : null, serie: 200 };
  }
  m = /\bi([3579])[\s-]*(1[0-4]\d{3}|[0-9]\d{3})\s*(kf|ks|k|f|t)?\b/.exec(t);
  if (m) {
    const n = m[2];
    const suf = m[3] ?? "";
    const geracao = n.length === 5 ? parseInt(n.slice(0, 2), 10) : parseInt(n[0], 10);
    const socket: Socket = geracao >= 12 ? "LGA1700" : geracao >= 10 ? "LGA1200" : "antigo";
    return { tipo: "cpu", marca: "Intel", modelo: `Core i${m[1]}-${n}${suf.toUpperCase()}`, codigo: n + suf,
      socket, igpu: !suf.includes("f"), tdp: suf.includes("k") ? 125 : 65,
      cooler_incluso: suf.includes("k") ? false : null, serie: geracao };
  }
  return null;
}

/**
 * Chipset logo depois do número pode vir colado a até 3 letras do modelo:
 * B650M, X670E, A620AM (Asus/ASRock), H610MHP (Biostar), B550MH...
 * Pega a primeira ocorrência que existe na tabela (o título pode ter outros códigos antes).
 */
const RE_CHIPSET = /\b([abhxz]\d{3})([a-z]{0,3})(?=[\s\-/,()]|$)/g;

function placaMae(t: string): Peca | null {
  const m = [...t.matchAll(RE_CHIPSET)].find((x) => x[1].toUpperCase() in CHIPSETS);
  if (!m) return null;
  const chipset = m[1].toUpperCase();
  const sufixo = m[2];
  const [socket, ddr0] = CHIPSETS[chipset];
  let ddr = ddr0;
  if (ddr == null) {
    // LGA1700: depende do modelo ("4xddr4" também conta)
    ddr = /(?:\b|\dx)ddr4\b|\bd4\b/.test(t) ? "DDR4" : /(?:\b|\dx)ddr5\b|\bd5\b/.test(t) ? "DDR5" : null;
  }
  let formato: Formato | null;
  if (/mini[\s-]?itx|\bitx\b/.test(t)) formato = "itx";
  else if (/^(m|am|em)/.test(sufixo) || /\bm[\s-]?atx\b|micro[\s-]?atx/.test(t)) formato = "matx";
  else if (/\be[\s-]?atx\b/.test(t)) formato = "eatx";
  else if (/\batx\b/.test(t)) formato = "atx";
  else formato = null;
  return { tipo: "placa", chipset: chipset + (sufixo.startsWith("e") ? "E" : ""), socket, ddr, formato };
}

function ram(t: string): Peca {
  const m = /\bddr([345])\b/.exec(t);
  // HyperX Impact é de notebook
  return { tipo: "ram", ddr: m ? `DDR${m[1]}` : null, sodimm: /so[\s-]?dimm|notebook|laptop|\bimpact\b/.test(t) };
}

function gpu(t: string): Peca {
  const t2 = t.replace(/\b(rtx|gtx|rx|arc)\s*([a-z]?\d{3,4})(?:\s*(ti|xtx|xt|gre|super)\b)?/g,
    (_m, a: string, b: string, c?: string) => [a, b, c].filter(Boolean).join(" ") + " ");
  for (const nome of GPUS_POR_TAMANHO) {
    if (new RegExp(`\\b${nome}\\b`).test(t2)) {
      return { tipo: "gpu", modelo: nome.toUpperCase().replace(" TI", " Ti"), chave: nome, consumo: GPUS[nome] };
    }
  }
  return { tipo: "gpu", modelo: null, chave: null, consumo: null };
}

function fonte(t: string): Peca {
  const m = /(\d{3,4})\s*w\b/.exec(t);
  return { tipo: "fonte", watts: m ? parseInt(m[1], 10) : null };
}

function gabinete(t: string): Peca {
  // tira "micro-atx", "m-atx", "mini-itx" para achar um "ATX" puro
  const puro = t.replace(/micro[\s-]?atx|\bm[\s-]?atx|mini[\s-]?itx|\be[\s-]?atx/g, " ");
  let max: Formato | null;
  if (/full[\s-]?tower|\be[\s-]?atx\b/.test(t)) max = "eatx";
  else if (/mid[\s-]?tower/.test(t) || /\batx\b/.test(puro)) max = "atx";
  else if (/mini[\s-]?tower|micro[\s-]?atx|\bm[\s-]?atx\b/.test(t)) max = "matx";
  else if (/\bitx\b/.test(t)) max = "itx";
  else max = null;
  return { tipo: "gabinete", formato_max: max };
}

/** Devolve uma lista de 'peças' (um kit vira CPU + placa). */
export function extrairSpecs(titulo: string, categoria: string): Peca[] {
  const t = norm(titulo);
  const pecas: Peca[] = [];
  if (categoria === "Processador" || categoria === "Kit CPU + placa") {
    const c = cpu(t);
    if (c) {
      if (/com\s*cooler|c\/\s*cooler|wraith/.test(t)) c.cooler_incluso = true;
      else if (/sem\s*cooler|s\/\s*cooler|s\/\s*(caixa|box)|sem\s*caixa|\btray\b|\boem\b/.test(t)) c.cooler_incluso = false;
      pecas.push(c);
    } else if (categoria === "Processador") {
      pecas.push({ tipo: "cpu", modelo: null, socket: null });
    }
  }
  if (categoria === "Placa-mãe" || categoria === "Kit CPU + placa") {
    const p = placaMae(t);
    if (p) pecas.push(p);
    else if (categoria === "Placa-mãe") pecas.push({ tipo: "placa", chipset: null, socket: null, ddr: null, formato: null });
    if (categoria === "Kit CPU + placa" && /cooler/.test(t)) pecas.push({ tipo: "cooler" });
  } else if (categoria === "Memória RAM") pecas.push(ram(t));
  else if (categoria === "Placa de vídeo") pecas.push(gpu(t));
  else if (categoria === "Fonte") pecas.push(fonte(t));
  else if (categoria === "Gabinete") pecas.push(gabinete(t));
  else if (categoria === "Cooler") pecas.push({ tipo: "cooler" });
  else if (categoria === "SSD / HD") pecas.push({ tipo: "armazenamento" });
  return pecas;
}

/** Etiquetas curtas para mostrar no site, ex.: ['AM4', 'DDR4', 'Micro-ATX']. */
export function resumoSpecs(titulo: string, categoria: string): string[] {
  const out: string[] = [];
  for (const p of extrairSpecs(titulo, categoria)) {
    if (p.tipo === "cpu" && p.socket) {
      out.push(p.socket, ...(p.igpu === false ? ["sem vídeo integrado"] : []));
      if (p.cooler_incluso === true) out.push("com cooler");
      else if (p.cooler_incluso === false) out.push("sem cooler");
    } else if (p.tipo === "placa" && p.socket) {
      out.push(p.socket, p.ddr || "DDR4/5?", ...(p.formato ? [NOME_FORMATO[p.formato]] : []));
    } else if (p.tipo === "ram" && p.ddr) out.push(p.ddr + (p.sodimm ? " notebook" : ""));
    else if (p.tipo === "gpu" && p.consumo) out.push(`~${p.consumo}W`);
    else if (p.tipo === "fonte" && p.watts) out.push(`${p.watts}W`);
    else if (p.tipo === "gabinete" && p.formato_max) out.push(`até ${NOME_FORMATO[p.formato_max]}`);
  }
  return unicos(out);
}

// ------------------------------------------------------------------ verificação
/** [consumo total estimado, fonte recomendada] em watts. O resto do PC conta ~75W. */
export function consumoEstimado(cpuW: number | null | undefined, gpuW: number | null | undefined): [number, number] {
  const total = (cpuW || 65) + (gpuW || 0) + 75; // placa-mãe, memória, SSD, ventoinhas
  return [total, Math.ceil((total * 1.5) / 50) * 50];
}

export type Nivel = "erro" | "aviso" | "info" | "ok";
export interface Resultado {
  nivel: Nivel;
  msg: string;
  itens: number[];
  falta: boolean;
}
export interface ItemPC {
  titulo: string;
  categoria: string;
}

/** itens: lista de {titulo, categoria}. Retorna lista de {nivel, msg, itens, falta}. */
export function verificar(itens: ItemPC[]): Resultado[] {
  const pecas: Peca[] = [];
  itens.forEach((it, i) => {
    for (const p of extrairSpecs(it.titulo ?? "", it.categoria ?? "")) pecas.push({ ...p, idx: i });
  });
  const por = (tipo: Peca["tipo"]) => pecas.filter((p) => p.tipo === tipo);
  const [cpus, placas, rams, gpus] = [por("cpu"), por("placa"), por("ram"), por("gpu")];
  const [fontes, gabs, coolers] = [por("fonte"), por("gabinete"), por("cooler")];
  const res: Resultado[] = [];
  // falta=true: problema de peça que ainda não foi escolhida (ex.: falta placa de vídeo),
  // não um conflito entre peças. Não conta para "esta oferta não encaixa".
  const add = (nivel: Nivel, msg: string, idx: (number | undefined)[], falta = false) =>
    res.push({ nivel, msg, itens: unicos(idx as number[]).sort((a, b) => a - b), falta });

  for (const [lista, nome] of [[cpus, "processadores"], [placas, "placas-mãe"], [fontes, "fontes"]] as const) {
    if (lista.length > 1) add("aviso", `Você tem ${lista.length} ${nome} na lista. Um PC usa só um.`, lista.map((p) => p.idx));
  }

  const cpu = cpus[0] ?? null;
  const placa = placas[0] ?? null;

  // processador × placa-mãe (todos os processadores da lista, para marcar o que não encaixa)
  for (const c of placa ? cpus : []) {
    if (c.socket && placa!.socket) {
      if (c.socket !== placa!.socket) {
        add("erro", `O processador é ${c.socket} e a placa-mãe é ${placa!.socket} (${placa!.chipset}). Eles não encaixam.`,
          [c.idx, placa!.idx]);
      } else {
        add("ok", `Processador e placa-mãe usam o mesmo socket (${c.socket}).`, [c.idx, placa!.idx]);
        const ch = (placa!.chipset ?? "").slice(0, 4);
        const serie = c.serie;
        if (["A320", "B350", "X370", "B450", "X470"].includes(ch) && serie === 5) {
          add("aviso", `Placas ${ch} podem precisar de atualização de BIOS para Ryzen 5000. ` +
            "Confirme com a loja ou procure placa com selo “Ryzen 5000 ready”.", [placa!.idx]);
        }
        if (["A620", "B650", "X670"].includes(ch) && serie === 9) {
          add("aviso", `Placas ${ch} mais antigas podem precisar de atualização de BIOS para Ryzen 9000.`, [placa!.idx]);
        }
        if (["H610", "B660", "H670", "Z690"].includes(ch) && (serie === 13 || serie === 14)) {
          add("aviso", `Placas ${ch} podem precisar de atualização de BIOS para Intel de 13ª/14ª geração.`, [placa!.idx]);
        }
      }
    } else {
      add("info", "Não consegui identificar o socket do processador ou da placa-mãe pelo título. Confira manualmente.",
        [c.idx, placa!.idx]);
    }
  }

  // memória × placa-mãe
  for (const r of rams) {
    if (r.sodimm) add("erro", "Essa memória parece ser de notebook (SO-DIMM). Ela não encaixa em placa-mãe de PC.", [r.idx]);
    if (placa && r.ddr) {
      if (placa.ddr && r.ddr !== placa.ddr) {
        add("erro", `A memória é ${r.ddr} e a placa-mãe só aceita ${placa.ddr}.`, [r.idx, placa.idx]);
      } else if (placa.ddr) {
        add("ok", `Memória ${r.ddr} compatível com a placa-mãe.`, [r.idx, placa.idx]);
      } else if (placa.socket === "LGA1700") {
        add("aviso", `Placas ${placa.chipset} existem em versão DDR4 e DDR5. Confirme que a sua é ${r.ddr}.`, [r.idx, placa.idx]);
      }
    }
  }

  // vídeo
  if (cpu && cpu.igpu === false && !gpus.length) {
    add("erro", `O ${cpu.modelo || "processador"} não tem vídeo integrado. Sem placa de vídeo, o PC não dá imagem.`,
      [cpu.idx], true);
  }

  // cooler
  if (cpu && !coolers.length) {
    if (cpu.cooler_incluso === false) {
      add("aviso", `O ${cpu.modelo || "processador"} não vem com cooler. Adicione um cooler.`, [cpu.idx], true);
    } else if (cpu.cooler_incluso == null) {
      add("info", "Não dá para saber pelo título se o processador vem com cooler. Confira no anúncio.", [cpu.idx], true);
    }
  }

  // fonte × consumo
  if (fontes.length && fontes[0].watts) {
    const f = fontes[0];
    const cpuW = cpu?.tdp || 65;
    let gpuW = gpus.length ? gpus[0].consumo : 0;
    if (gpus.length && gpuW == null) {
      add("info", "Não reconheci o modelo da placa de vídeo, então o cálculo da fonte não inclui ela.", [gpus[0].idx]);
      gpuW = 0;
    }
    const [total, recomendado] = consumoEstimado(cpuW, gpuW);
    const w = f.watts!;
    if (w < total) add("erro", `Consumo estimado ~${total}W, e a fonte tem só ${w}W.`, [f.idx]);
    else if (w < recomendado) {
      add("aviso", `Consumo estimado ~${total}W. A fonte de ${w}W funciona no limite. ` +
        `O recomendado seria ${recomendado}W ou mais.`, [f.idx]);
    } else add("ok", `Fonte de ${w}W dá conta (consumo estimado ~${total}W, recomendado ${recomendado}W).`, [f.idx]);
  } else if (fontes.length) {
    add("info", "Não identifiquei a potência da fonte no título.", [fontes[0].idx]);
  }

  // placa-mãe × gabinete
  if (placa && gabs.length) {
    const g = gabs[0];
    if (placa.formato && g.formato_max) {
      if (ORDEM_FORMATO[placa.formato] > ORDEM_FORMATO[g.formato_max]) {
        add("erro", `A placa-mãe é ${NOME_FORMATO[placa.formato]} e o gabinete só aceita até ${NOME_FORMATO[g.formato_max]}.`,
          [placa.idx, g.idx]);
      } else add("ok", `Placa-mãe ${NOME_FORMATO[placa.formato]} cabe no gabinete.`, [placa.idx, g.idx]);
    } else add("info", "Confira no anúncio do gabinete se ele aceita o tamanho da sua placa-mãe.", [g.idx]);
  }
  if (gpus.length && gabs.length) {
    add("info", "Confira se o comprimento da placa de vídeo cabe no gabinete (o título não informa).", [gpus[0].idx, gabs[0].idx]);
  }
  return res;
}

/** Pior nível de problema que o candidato introduz quando adicionado ao PC. */
export function nivelCom(pc: ItemPC[], candidato: ItemPC): "erro" | "aviso" | "ok" | null {
  const novo = pc.length;
  const niveis = new Set(
    verificar([...pc, candidato]).filter((x) => x.itens.includes(novo) && !x.falta && x.nivel !== "info").map((x) => x.nivel),
  );
  return niveis.has("erro") ? "erro" : niveis.has("aviso") ? "aviso" : niveis.has("ok") ? "ok" : null;
}
