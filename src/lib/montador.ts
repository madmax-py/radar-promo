/**
 * Montador automático: escolhe as peças das ofertas coletadas para o PC mais forte que cabe no orçamento.
 *
 * Como decide:
 *   1. Pega as ofertas de hardware do período pedido e fica com o menor preço de cada produto.
 *   2. Descarta o que não dá para avaliar pelo título (modelo desconhecido, sem DDR, sem potência...)
 *      e preços absurdos (ex.: placa de vídeo por R$ 9, erro de leitura do post).
 *   3. Testa todas as combinações de processador + placa-mãe (ou kit) + placa de vídeo. Para cada uma,
 *      completa com a memória, SSD, fonte, gabinete e cooler mais baratos que servem.
 *   4. Fica com a de maior pontuação de desempenho que não passa do orçamento (empate: a mais barata).
 *
 * As pontuações abaixo são aproximadas, só para comparar modelos entre si.
 * A parte que lê o banco fica em ofertas-db.ts; aqui é só a lógica, para dar para testar sem banco.
 */
import { ORDEM_FORMATO, consumoEstimado, extrairSpecs, norm, verificar, type Formato, type Peca, type Resultado } from "./compat";
import { estimarParcelado } from "./parser";
import { arred, brl, mediana } from "./texto";

// ------------------------------------------------------------------ tabelas de desempenho
// placa de vídeo: desempenho em jogos, RTX 4060 = 100
export const DESEMPENHO_GPU: Record<string, number> = {
  "gtx 1650": 45, "gtx 1660": 60, "rtx 2060": 75, "rtx 3050": 62, "rtx 3060": 85, "rtx 3060 ti": 110,
  "rtx 3070": 125, "rtx 3070 ti": 133, "rtx 3080": 160, "rtx 3090": 175,
  "rtx 4060": 100, "rtx 4060 ti": 120, "rtx 4070": 155, "rtx 4070 super": 180, "rtx 4070 ti": 190,
  "rtx 4070 ti super": 205, "rtx 4080": 240, "rtx 4090": 300,
  "rtx 5050": 85, "rtx 5060": 120, "rtx 5060 ti": 140, "rtx 5070": 185, "rtx 5070 ti": 235,
  "rtx 5080": 270, "rtx 5090": 360,
  "rx 6500 xt": 45, "rx 6600": 88, "rx 6600 xt": 100, "rx 6650 xt": 105, "rx 6700 xt": 125,
  "rx 6750 xt": 132, "rx 6800": 155, "rx 7600": 103, "rx 7600 xt": 108, "rx 7700 xt": 150,
  "rx 7800 xt": 180, "rx 7900 gre": 195, "rx 7900 xt": 230, "rx 7900 xtx": 260,
  "rx 9060 xt": 125, "rx 9070": 215, "rx 9070 xt": 240,
  "arc a580": 80, "arc a750": 90, "arc a770": 98, "arc b570": 95, "arc b580": 108,
};

// processador: desempenho em jogos, Ryzen 5 5600 = 100. O "F" (sem vídeo) não muda a nota.
export const DESEMPENHO_CPU: Record<string, number> = {
  // AMD AM4
  "1600": 55, "2600": 65, "3200g": 50, "3400g": 58, "3600": 80, "3600x": 82, "4500": 78, "4600g": 80,
  "5500": 88, "5500x3d": 120, "5600g": 88, "5600gt": 90, "5600": 100, "5600x": 104, "5600xt": 106,
  "5600x3d": 125, "5700": 98, "5700g": 95, "5700x": 108, "5700x3d": 130, "5800x": 112, "5800x3d": 132,
  "5900x": 114, "5950x": 116,
  // AMD AM5
  "8400f": 105, "8500g": 100, "8600g": 112, "8700g": 118, "8700f": 118,
  "7500f": 125, "7600": 128, "7600x": 132, "7600x3d": 150, "7700": 135, "7700x": 138, "7800x3d": 165,
  "7900": 135, "7900x": 140, "7950x": 145, "7950x3d": 165,
  "9600": 138, "9600x": 140, "9700x": 145, "9800x3d": 185, "9900x": 146, "9950x": 150, "9950x3d": 185,
  // Intel
  "10100": 60, "10400": 78, "10600k": 85, "10700": 88, "10900": 92, "11400": 88, "11600k": 95,
  "12100": 90, "12400": 100, "12500": 104, "12600": 112, "12600k": 118, "12700": 125, "12700k": 128,
  "12900k": 135, "13100": 94, "13400": 110, "13500": 120, "13600k": 138, "13700": 140, "13700k": 145,
  "14100": 96, "14400": 112, "14500": 122, "14600k": 142, "14700k": 150, "14900k": 158,
  "225": 112, "235": 125, "245": 130, "245k": 140, "265k": 150, "285k": 158,
};

// peso de cada peça na nota final (média harmônica: penaliza processador fraco com placa forte e vice-versa)
const PESO_GPU = 0.7;
const PESO_CPU = 0.3;

// preço mínimo plausível por categoria; abaixo disso é acessório ou erro de leitura
export const PRECO_MINIMO: Record<string, number> = {
  Processador: 200, "Kit CPU + placa": 400, "Placa-mãe": 250, "Placa de vídeo": 500,
  "Memória RAM": 60, "SSD / HD": 100, Fonte: 120, Gabinete: 80, Cooler: 25,
};

export const RAM_MINIMA_GB = 16;
export const SSD_MINIMO_GB = 480;

export function notaCpu(cpu: Peca | null | undefined): number | null {
  const codigo = cpu?.codigo ?? "";
  for (const c of [codigo, codigo.replace(/f$/, ""), codigo.replace("kf", "k")]) {
    if (c in DESEMPENHO_CPU) return DESEMPENHO_CPU[c];
  }
  return null;
}

/** Nota do conjunto. Sem placa de vídeo, conta só o processador. */
export function notaPc(cpuN: number, gpuN: number | null): number {
  if (gpuN == null) return cpuN;
  return arred(1 / (PESO_GPU / gpuN + PESO_CPU / cpuN), 1);
}

// ------------------------------------------------------------------ capacidade (GB)
export function capacidadeRam(titulo: string): number | null {
  const t = norm(titulo);
  let m = /(\d)\s*x\s*(\d{1,3})\s*gb/.exec(t); // kit 2x8GB
  if (m) return parseInt(m[1], 10) * parseInt(m[2], 10);
  m = /\b(\d{1,3})\s*gb/.exec(t);
  return m ? parseInt(m[1], 10) : null;
}

export function capacidadeSsd(titulo: string): number | null {
  const m = /\b(\d+(?:[.,]\d+)?)\s*(tb|gb)\b/.exec(norm(titulo));
  if (!m) return null;
  const n = parseFloat(m[1].replace(",", "."));
  return Math.trunc(m[2] === "tb" ? n * 1000 : n);
}

// ------------------------------------------------------------------ candidatos
/** Linha da tabela ofertas (o que o montador precisa). */
export interface LinhaOferta {
  canal: string;
  msg_id: number;
  data: string;
  titulo: string;
  preco: number;
  preco_antigo: number | null;
  preco_parcelado: number | null;
  parcelas: number | null;
  forma_pagamento: string | null;
  cupom: string | null;
  loja: string | null;
  categoria: string;
  link: string | null;
  link_direto: string | null;
  imagem: string | null;
  chave: string;
}

export interface Oferta extends LinhaOferta {
  preco_avista: number;
  parcelado_estimado: boolean;
}

/**
 * Menor preço de cada produto (chave). Empate: a oferta mais recente.
 * parcelado=true: compara pelo total no cartão. Nesse modo "preco" passa a ser o parcelado e o preço
 * do post fica em "preco_avista".
 */
export function menorPorProduto(linhasDb: LinhaOferta[], parcelado = false): Oferta[] {
  const linhas: Oferta[] = [];
  const ordenadas = [...linhasDb].filter((r) => r.preco != null && r.link)
    .sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));
  for (const r of ordenadas) {
    if (r.preco < (PRECO_MINIMO[r.categoria] ?? 0)) continue;
    const [parc, estimado] = estimarParcelado(r.preco, r.forma_pagamento, r.loja, r.preco_parcelado);
    const o: Oferta = { ...r, preco_avista: r.preco, preco_parcelado: parc, parcelado_estimado: estimado };
    if (parcelado) o.preco = parc!;
    linhas.push(o);
  }
  linhas.sort((a, b) => a.preco - b.preco); // sort estável: no empate fica a mais recente
  const vistos = new Set<string>();
  const out: Oferta[] = [];
  for (const r of linhas) {
    if (!vistos.has(r.chave)) {
      vistos.add(r.chave);
      out.push(r);
    }
  }
  return out;
}

/** Tira preços menores que metade da mediana do mesmo modelo (ex.: RTX 5070 Ti por R$ 9). */
function semOutliers<T extends { preco: number }>(lista: T[], chave: (o: T) => string): T[] {
  const grupos = new Map<string, number[]>();
  for (const o of lista) {
    const k = chave(o);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k)!.push(o.preco);
  }
  return lista.filter((o) => o.preco >= mediana(grupos.get(chave(o))!) / 2);
}

type ComCpu = Oferta & { cpu: Peca; nota: number };
type ComPlaca = Oferta & { placa: Peca };
type Kit = Oferta & { cpu: Peca; placa: Peca; nota: number; com_cooler: boolean };
type ComGpu = Oferta & { gpu: Peca; nota: number };
type ComRam = Oferta & { ram: Peca; gb: number };
type ComGb = Oferta & { gb: number };
type ComWatts = Oferta & { watts: number };
type ComFormato = Oferta & { formato_max: Formato | null };

function candidatos(ofertas: Oferta[]) {
  const cpus: ComCpu[] = [], placas: ComPlaca[] = [], kits: Kit[] = [], gpus: ComGpu[] = [];
  const rams: ComRam[] = [], ssds: ComGb[] = [], fontes: ComWatts[] = [], gabs: ComFormato[] = [], coolers: Oferta[] = [];
  for (const o of ofertas) {
    const cat = o.categoria;
    const t = norm(o.titulo);
    const por: Partial<Record<Peca["tipo"], Peca>> = {};
    for (const p of extrairSpecs(o.titulo, cat)) por[p.tipo] = p;
    if (cat === "Processador") {
      const c = por.cpu;
      const n = notaCpu(c);
      if (c && c.socket && n) cpus.push({ ...o, cpu: c, nota: n });
    } else if (cat === "Placa-mãe") {
      const p = por.placa;
      if (p && p.socket && p.ddr) placas.push({ ...o, placa: p });
    } else if (cat === "Kit CPU + placa") {
      const c = por.cpu, p = por.placa;
      const n = notaCpu(c);
      if (c && p && n && p.ddr && c.socket === p.socket) kits.push({ ...o, cpu: c, placa: p, nota: n, com_cooler: "cooler" in por });
    } else if (cat === "Placa de vídeo") {
      const g = por.gpu;
      if (g && g.chave && g.chave in DESEMPENHO_GPU && !/suporte|cabo|riser|backplate/.test(t)) {
        gpus.push({ ...o, gpu: g, nota: DESEMPENHO_GPU[g.chave] });
      }
    } else if (cat === "Memória RAM") {
      const r = por.ram, gb = capacidadeRam(o.titulo);
      if (r && r.ddr && !r.sodimm && gb && !/cartao|micro\s*sd|sdxc|pendrive/.test(t)) rams.push({ ...o, ram: r, gb });
    } else if (cat === "SSD / HD") {
      const gb = capacidadeSsd(o.titulo);
      if (gb && /\bssd\b|nvme/.test(t) && !/extern|portatil|case|gaveta|adaptador/.test(t)) ssds.push({ ...o, gb });
    } else if (cat === "Fonte") {
      const f = por.fonte;
      if (f && f.watts && /\bfonte\b/.test(t) && !t.includes("gabinete")) fontes.push({ ...o, watts: f.watts });
    } else if (cat === "Gabinete") {
      // descarta frases de propaganda postadas como título
      if (t.replace(/^[ \-*]+/, "").startsWith("gabinete")) gabs.push({ ...o, formato_max: por.gabinete?.formato_max ?? null });
    } else if (cat === "Cooler") {
      // só cooler de processador (não ventoinha de gabinete, pasta térmica etc.)
      if (/processador|\bcpu\b|air\s*cooler|water\s*cooler|watercooler/.test(t) &&
          !/gabinete|pasta|ventoinha|notebook|suporte/.test(t)) coolers.push(o);
    }
  }
  return {
    cpus: semOutliers(cpus, (o) => o.cpu.codigo ?? ""),
    placas, kits,
    gpus: semOutliers(gpus, (o) => o.gpu.chave ?? ""),
    rams, ssds, fontes, gabs, coolers,
  };
}

function maisBarato<T extends { preco: number }>(lista: T[], cond: (o: T) => boolean = () => true): T | null {
  let melhor: T | null = null;
  for (const o of lista) if (cond(o) && (melhor == null || o.preco < melhor.preco)) melhor = o;
  return melhor;
}

// ------------------------------------------------------------------ montagem
/** Memória mais barata para chegar a 16GB, comprando até 2 pentes iguais. */
function ramPara(rams: ComRam[], ddr: string): [ComRam, number] | null {
  let melhor: [ComRam, number] | null = null;
  for (const r of rams) {
    if (r.ram.ddr !== ddr) continue;
    const qtd = Math.ceil(RAM_MINIMA_GB / r.gb);
    if (qtd <= 2 && (melhor == null || qtd * r.preco < melhor[1] * melhor[0].preco)) melhor = [r, qtd];
  }
  return melhor;
}

function gabinetePara(gabs: ComFormato[], formato: Formato | null | undefined): [ComFormato | null, boolean] {
  const precisa = ORDEM_FORMATO[formato || "atx"]; // formato desconhecido: assume ATX para não errar
  const g = maisBarato(gabs, (g) => !!g.formato_max && ORDEM_FORMATO[g.formato_max] >= precisa);
  if (g) return [g, false];
  return [maisBarato(gabs, (g) => !g.formato_max), true]; // sem tamanho no título: "confira"
}

export interface ItemMontagem {
  titulo: string; preco: number; preco_avista: number; preco_parcelado: number | null; parcelado_estimado: boolean;
  parcelas: number | null; categoria: string; link: string | null; link_direto: string | null; loja: string | null;
  cupom: string | null; data: string; canal: string; forma_pagamento: string | null; imagem: string | null; quantidade: number;
}

export type RespostaMontagem =
  | { ok: false; erro: string }
  | {
      ok: true; itens: ItemMontagem[]; total: number; sobra: number; nota: number; total_avista: number;
      total_parcelado: number; parcelado_estimado: boolean; nota_cpu: number; nota_gpu: number | null;
      compat: Resultado[]; parcelado: boolean;
    };

interface Montagem {
  nota: number; total: number; c: ComCpu | Kit; p: ComPlaca | null; ram: [ComRam, number]; g: ComGpu | null;
  fonte: ComWatts; gab: ComFormato; gabIncerto: boolean; cooler: Oferta | null;
}

/** parcelado=true: o orçamento e a comparação usam o total no cartão. */
export function montar(linhas: LinhaOferta[], orcamento: number, dias = 7, comGpu = true, parcelado = false): RespostaMontagem {
  const { cpus, placas, kits, gpus, rams, ssds, fontes, gabs, coolers } = candidatos(menorPorProduto(linhas, parcelado));
  const falta = ([
    ["processador", cpus.length || kits.length], ["placa-mãe", placas.length || kits.length], ["memória", rams.length],
    ["SSD", ssds.length], ["fonte", fontes.length], ["gabinete", gabs.length], ["placa de vídeo", comGpu ? gpus.length : 1],
  ] as const).filter(([, n]) => !n).map(([nome]) => nome);
  if (falta.length) {
    return { ok: false, erro: `Não achei ofertas utilizáveis de: ${falta.join(", ")} nos últimos ${dias} dias. Tente um período maior.` };
  }

  const ssd = maisBarato(ssds, (s) => s.gb >= SSD_MINIMO_GB);
  const cooler = maisBarato(coolers);
  if (!ssd) return { ok: false, erro: `Não achei SSD de ${SSD_MINIMO_GB}GB ou mais nos últimos ${dias} dias.` };

  // pares processador + placa-mãe (a placa mais barata de cada socket/memória/tamanho)
  const placaPor = new Map<string, ComPlaca>();
  for (const p of [...placas].sort((a, b) => a.preco - b.preco)) {
    const k = `${p.placa.socket}|${p.placa.ddr}|${p.placa.formato}`;
    if (!placaPor.has(k)) placaPor.set(k, p);
  }
  const base: [ComCpu | Kit, ComPlaca | null, Peca, Peca, boolean][] = [];
  for (const c of cpus.filter((c) => comGpu || c.cpu.igpu)) {
    for (const p of placaPor.values()) {
      if (p.placa.socket === c.cpu.socket) base.push([c, p, c.cpu, p.placa, c.cpu.cooler_incluso !== false]);
    }
  }
  for (const k of kits) {
    if (comGpu || k.cpu.igpu) base.push([k, null, k.cpu, k.placa, k.com_cooler || k.cpu.cooler_incluso !== false]);
  }
  const opcoesGpu: (ComGpu | null)[] = comGpu ? gpus : [null];

  let melhor: Montagem | null = null;
  let maisBaratoPc: Montagem | null = null;
  for (const [c, p, cpu, placa, temCooler] of base) {
    const ram = ramPara(rams, placa.ddr!);
    if (!ram || (!temCooler && !cooler)) continue;
    const [gab, gabIncerto] = gabinetePara(gabs, placa.formato);
    if (!gab) continue;
    const fixo = c.preco + (p ? p.preco : 0) + ram[0].preco * ram[1] + ssd.preco + gab.preco + (temCooler ? 0 : cooler!.preco);
    for (const g of opcoesGpu) {
      const [, rec] = consumoEstimado(cpu.tdp, g ? g.gpu.consumo : 0);
      const fonte = maisBarato(fontes, (f) => f.watts >= rec);
      if (!fonte) continue;
      const total = arred(fixo + fonte.preco + (g ? g.preco : 0), 2);
      const nota = notaPc(c.nota, g ? g.nota : null);
      const m: Montagem = { nota, total, c, p, ram, g, fonte, gab, gabIncerto, cooler: temCooler ? null : cooler };
      if (maisBaratoPc == null || total < maisBaratoPc.total) maisBaratoPc = m;
      if (total <= orcamento && (melhor == null || nota > melhor.nota || (nota === melhor.nota && total < melhor.total))) {
        melhor = m;
      }
    }
  }

  if (!melhor) {
    if (!maisBaratoPc) return { ok: false, erro: "Não consegui fechar nenhuma combinação compatível com as ofertas do período." };
    return { ok: false, erro: `Com as ofertas dos últimos ${dias} dias, o PC completo mais barato sai por ` +
      `${brl(maisBaratoPc.total)}. Aumente o orçamento ou o período.` };
  }
  return { ...resultado(melhor, ssd, orcamento), parcelado };
}

function resultado(m: Montagem, ssd: ComGb, orcamento: number) {
  const item = (o: Oferta, quantidade = 1): ItemMontagem => ({
    titulo: o.titulo, preco: o.preco, preco_avista: o.preco_avista, preco_parcelado: o.preco_parcelado,
    parcelado_estimado: o.parcelado_estimado, parcelas: o.parcelas, categoria: o.categoria, link: o.link,
    link_direto: o.link_direto, loja: o.loja, cupom: o.cupom, data: o.data, canal: o.canal,
    forma_pagamento: o.forma_pagamento, imagem: o.imagem, quantidade,
  });
  const [ram, qtdRam] = m.ram;
  const itens = [item(m.c), ...(m.p ? [item(m.p)] : []), ...(m.g ? [item(m.g)] : []), item(ram, qtdRam), item(ssd),
    item(m.fonte), item(m.gab), ...(m.cooler ? [item(m.cooler)] : [])];
  const avisos: Resultado[] = m.gabIncerto
    ? [{ nivel: "aviso", msg: "O título do gabinete não diz o tamanho de placa-mãe que ele aceita. Confira.", itens: [], falta: false }]
    : [];
  // a verificação de compatibilidade usa uma linha por peça física (2 pentes de memória = 2 linhas)
  const fisicos = itens.flatMap((i) => Array.from({ length: i.quantidade }, () => ({ titulo: i.titulo, categoria: i.categoria })));
  const soma = (f: (i: ItemMontagem) => number) => arred(itens.reduce((a, i) => a + f(i) * i.quantidade, 0), 2);
  return {
    ok: true as const, itens, total: m.total, sobra: arred(orcamento - m.total, 2), nota: m.nota,
    total_avista: soma((i) => i.preco_avista), total_parcelado: soma((i) => i.preco_parcelado ?? i.preco),
    parcelado_estimado: itens.some((i) => i.parcelado_estimado),
    nota_cpu: m.c.nota, nota_gpu: m.g ? m.g.nota : null,
    compat: [...avisos, ...verificar(fisicos).filter((r) => r.nivel !== "ok")],
  };
}
