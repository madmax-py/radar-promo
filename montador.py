"""Montador automático: escolhe as peças das ofertas coletadas para o PC mais forte que cabe no orçamento.

Como decide:
  1. Pega as ofertas de hardware do período pedido e fica com o menor preço de cada produto.
  2. Descarta o que não dá para avaliar pelo título (modelo desconhecido, sem DDR, sem potência...)
     e preços absurdos (ex.: placa de vídeo por R$ 9, erro de leitura do post).
  3. Testa todas as combinações de processador + placa-mãe (ou kit) + placa de vídeo. Para cada uma,
     completa com a memória, SSD, fonte, gabinete e cooler mais baratos que servem.
  4. Fica com a de maior pontuação de desempenho que não passa do orçamento (empate: a mais barata).

As pontuações abaixo são aproximadas, só para comparar modelos entre si.
"""
import math
import re
from statistics import median

from compat import ORDEM_FORMATO, consumo_estimado, extrair_specs, verificar, _norm
from parser_ofertas import estimar_parcelado

# ------------------------------------------------------------------ tabelas de desempenho
# placa de vídeo: desempenho em jogos, RTX 4060 = 100
DESEMPENHO_GPU = {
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
}

# processador: desempenho em jogos, Ryzen 5 5600 = 100. O "F" (sem vídeo) não muda a nota.
DESEMPENHO_CPU = {
    # AMD AM4
    "1600": 55, "2600": 65, "3200g": 50, "3400g": 58, "3600": 80, "3600x": 82, "4500": 78, "4600g": 80,
    "5500": 88, "5500x3d": 120, "5600g": 88, "5600gt": 90, "5600": 100, "5600x": 104, "5600xt": 106,
    "5600x3d": 125, "5700": 98, "5700g": 95, "5700x": 108, "5700x3d": 130, "5800x": 112, "5800x3d": 132,
    "5900x": 114, "5950x": 116,
    # AMD AM5
    "8400f": 105, "8500g": 100, "8600g": 112, "8700g": 118, "8700f": 118,
    "7500f": 125, "7600": 128, "7600x": 132, "7600x3d": 150, "7700": 135, "7700x": 138, "7800x3d": 165,
    "7900": 135, "7900x": 140, "7950x": 145, "7950x3d": 165,
    "9600": 138, "9600x": 140, "9700x": 145, "9800x3d": 185, "9900x": 146, "9950x": 150, "9950x3d": 185,
    # Intel
    "10100": 60, "10400": 78, "10600k": 85, "10700": 88, "10900": 92, "11400": 88, "11600k": 95,
    "12100": 90, "12400": 100, "12500": 104, "12600": 112, "12600k": 118, "12700": 125, "12700k": 128,
    "12900k": 135, "13100": 94, "13400": 110, "13500": 120, "13600k": 138, "13700": 140, "13700k": 145,
    "14100": 96, "14400": 112, "14500": 122, "14600k": 142, "14700k": 150, "14900k": 158,
    "225": 112, "235": 125, "245": 130, "245k": 140, "265k": 150, "285k": 158,
}

# peso de cada peça na nota final (média harmônica: penaliza processador fraco com placa forte e vice-versa)
PESO_GPU, PESO_CPU = 0.7, 0.3

# preço mínimo plausível por categoria; abaixo disso é acessório ou erro de leitura
PRECO_MINIMO = {"Processador": 200, "Kit CPU + placa": 400, "Placa-mãe": 250, "Placa de vídeo": 500,
                "Memória RAM": 60, "SSD / HD": 100, "Fonte": 120, "Gabinete": 80, "Cooler": 25}

RAM_MINIMA_GB, SSD_MINIMO_GB = 16, 480


def nota_cpu(cpu):
    codigo = (cpu or {}).get("codigo") or ""
    for c in (codigo, re.sub(r"f$", "", codigo), codigo.replace("kf", "k")):
        if c in DESEMPENHO_CPU:
            return DESEMPENHO_CPU[c]
    return None


def nota_pc(cpu_n, gpu_n):
    """Nota do conjunto. Sem placa de vídeo, conta só o processador."""
    if gpu_n is None:
        return cpu_n
    return round(1 / (PESO_GPU / gpu_n + PESO_CPU / cpu_n), 1)


# ------------------------------------------------------------------ capacidade (GB)
def capacidade_ram(titulo):
    t = _norm(titulo)
    m = re.search(r"(\d)\s*x\s*(\d{1,3})\s*gb", t)  # kit 2x8GB
    if m:
        return int(m.group(1)) * int(m.group(2))
    m = re.search(r"\b(\d{1,3})\s*gb", t)
    return int(m.group(1)) if m else None


def capacidade_ssd(titulo):
    m = re.search(r"\b(\d+(?:[.,]\d+)?)\s*(tb|gb)\b", _norm(titulo))
    if not m:
        return None
    n = float(m.group(1).replace(",", "."))
    return int(n * 1000) if m.group(2) == "tb" else int(n)


# ------------------------------------------------------------------ candidatos
def _ofertas(con, dias, parcelado=False):
    """Menor preço de cada produto (chave) no período. Empate: a oferta mais recente.

    parcelado=True: compara pelo total no cartão. Nesse modo "preco" passa a ser o parcelado e o preço
    do post fica em "preco_avista"."""
    sql = """SELECT canal, msg_id, data, titulo, preco, preco_antigo, preco_parcelado, parcelas, forma_pagamento,
                    cupom, loja, categoria, link, link_direto, imagem, chave
             FROM ofertas
             WHERE preco IS NOT NULL AND link IS NOT NULL AND julianday(data) >= julianday('now', ?)
             ORDER BY data DESC"""
    linhas = []
    for r in con.execute(sql, (f"-{int(dias)} days",)):
        r = dict(r)
        if r["preco"] < PRECO_MINIMO.get(r["categoria"], 0):
            continue
        r["preco_avista"] = r["preco"]
        r["preco_parcelado"], r["parcelado_estimado"] = estimar_parcelado(
            r["preco"], r["forma_pagamento"], r["loja"], r["preco_parcelado"])
        if parcelado:
            r["preco"] = r["preco_parcelado"]
        linhas.append(r)
    linhas.sort(key=lambda r: r["preco"])  # sort estável: no empate fica a mais recente
    vistos, out = set(), []
    for r in linhas:
        if r["chave"] not in vistos:
            vistos.add(r["chave"])
            out.append(r)
    return out


def _sem_outliers(lista, chave):
    """Tira preços menores que metade da mediana do mesmo modelo (ex.: RTX 5070 Ti por R$ 9)."""
    grupos = {}
    for o in lista:
        grupos.setdefault(chave(o), []).append(o["preco"])
    return [o for o in lista if o["preco"] >= median(grupos[chave(o)]) / 2]


def _candidatos(ofertas):
    cpus, placas, kits, gpus, rams, ssds, fontes, gabs, coolers = ([] for _ in range(9))
    for o in ofertas:
        cat, t = o["categoria"], _norm(o["titulo"])
        specs = extrair_specs(o["titulo"], cat)
        por = {p["tipo"]: p for p in specs}
        if cat == "Processador":
            c = por.get("cpu")
            if c and c.get("socket") and nota_cpu(c):
                cpus.append({**o, "cpu": c, "nota": nota_cpu(c)})
        elif cat == "Placa-mãe":
            p = por.get("placa")
            if p and p.get("socket") and p.get("ddr"):
                placas.append({**o, "placa": p})
        elif cat == "Kit CPU + placa":
            c, p = por.get("cpu"), por.get("placa")
            if c and p and nota_cpu(c) and p.get("ddr") and c.get("socket") == p.get("socket"):
                kits.append({**o, "cpu": c, "placa": p, "nota": nota_cpu(c), "com_cooler": "cooler" in por})
        elif cat == "Placa de vídeo":
            g = por.get("gpu")
            if g and g.get("chave") in DESEMPENHO_GPU and not re.search(r"suporte|cabo|riser|backplate", t):
                gpus.append({**o, "gpu": g, "nota": DESEMPENHO_GPU[g["chave"]]})
        elif cat == "Memória RAM":
            r, gb = por.get("ram"), capacidade_ram(o["titulo"])
            if r and r.get("ddr") and not r.get("sodimm") and gb and not re.search(r"cartao|micro\s*sd|sdxc|pendrive", t):
                rams.append({**o, "ram": r, "gb": gb})
        elif cat == "SSD / HD":
            gb = capacidade_ssd(o["titulo"])
            if gb and re.search(r"\bssd\b|nvme", t) and not re.search(r"extern|portatil|case|gaveta|adaptador", t):
                ssds.append({**o, "gb": gb})
        elif cat == "Fonte":
            f = por.get("fonte")
            if f and f.get("watts") and re.search(r"\bfonte\b", t) and "gabinete" not in t:
                fontes.append({**o, "watts": f["watts"]})
        elif cat == "Gabinete":
            if t.lstrip(" -*").startswith("gabinete"):  # descarta frases de propaganda postadas como título
                gabs.append({**o, "formato_max": por["gabinete"].get("formato_max")})
        elif cat == "Cooler":
            # só cooler de processador (não ventoinha de gabinete, pasta térmica etc.)
            if re.search(r"processador|\bcpu\b|air\s*cooler|water\s*cooler|watercooler", t) \
                    and not re.search(r"gabinete|pasta|ventoinha|notebook|suporte", t):
                coolers.append(o)
    cpus = _sem_outliers(cpus, lambda o: o["cpu"]["codigo"])
    gpus = _sem_outliers(gpus, lambda o: o["gpu"]["chave"])
    return cpus, placas, kits, gpus, rams, ssds, fontes, gabs, coolers


def _mais_barato(lista, cond=lambda o: True):
    return min((o for o in lista if cond(o)), key=lambda o: o["preco"], default=None)


# ------------------------------------------------------------------ montagem
def _ram_para(rams, ddr):
    """Memória mais barata para chegar a 16GB, comprando até 2 pentes iguais."""
    melhor = None
    for r in rams:
        if r["ram"]["ddr"] != ddr:
            continue
        qtd = math.ceil(RAM_MINIMA_GB / r["gb"])
        if qtd <= 2 and (melhor is None or qtd * r["preco"] < melhor[1] * melhor[0]["preco"]):
            melhor = (r, qtd)
    return melhor


def _gabinete_para(gabs, formato):
    precisa = ORDEM_FORMATO[formato or "atx"]  # formato desconhecido: assume ATX para não errar
    g = _mais_barato(gabs, lambda g: g["formato_max"] and ORDEM_FORMATO[g["formato_max"]] >= precisa)
    if g:
        return g, False
    return _mais_barato(gabs, lambda g: not g["formato_max"]), True  # sem tamanho no título: "confira"


def montar(con, orcamento, dias=7, com_gpu=True, parcelado=False):
    """parcelado=True: o orçamento e a comparação usam o total no cartão."""
    cpus, placas, kits, gpus, rams, ssds, fontes, gabs, coolers = _candidatos(_ofertas(con, dias, parcelado))
    falta = [nome for nome, lista in (("processador", cpus or kits), ("placa-mãe", placas or kits),
                                      ("memória", rams), ("SSD", ssds), ("fonte", fontes), ("gabinete", gabs),
                                      ("placa de vídeo", gpus if com_gpu else [1])) if not lista]
    if falta:
        return {"ok": False, "erro": f"Não achei ofertas utilizáveis de: {', '.join(falta)} nos últimos {dias} dias. "
                                     "Tente um período maior."}

    ssd = _mais_barato(ssds, lambda s: s["gb"] >= SSD_MINIMO_GB)
    cooler = _mais_barato(coolers)
    if not ssd:
        return {"ok": False, "erro": f"Não achei SSD de {SSD_MINIMO_GB}GB ou mais nos últimos {dias} dias."}

    # pares processador + placa-mãe (a placa mais barata de cada socket/memória/tamanho)
    placa_por = {}
    for p in sorted(placas, key=lambda p: p["preco"]):
        placa_por.setdefault((p["placa"]["socket"], p["placa"]["ddr"], p["placa"]["formato"]), p)
    base = []  # (cpu_oferta, placa_oferta ou None se for kit, cpu_specs, placa_specs, cooler_incluso)
    for c in (c for c in cpus if com_gpu or c["cpu"].get("igpu")):
        for (sock, _, _), p in placa_por.items():
            if sock == c["cpu"]["socket"]:
                base.append((c, p, c["cpu"], p["placa"], c["cpu"].get("cooler_incluso") is not False))
    for k in kits:
        if com_gpu or k["cpu"].get("igpu"):
            base.append((k, None, k["cpu"], k["placa"], k["com_cooler"] or k["cpu"].get("cooler_incluso") is not False))
    opcoes_gpu = gpus if com_gpu else [None]

    melhor, mais_barato = None, None
    for c, p, cpu, placa, tem_cooler in base:
        ram = _ram_para(rams, placa["ddr"])
        if not ram or (not tem_cooler and not cooler):
            continue
        gab, gab_incerto = _gabinete_para(gabs, placa["formato"])
        if not gab:
            continue
        fixo = c["preco"] + (p["preco"] if p else 0) + ram[0]["preco"] * ram[1] + ssd["preco"] + gab["preco"] \
            + (0 if tem_cooler else cooler["preco"])
        for g in opcoes_gpu:
            _, rec = consumo_estimado(cpu.get("tdp"), g["gpu"]["consumo"] if g else 0)
            fonte = _mais_barato(fontes, lambda f: f["watts"] >= rec)
            if not fonte:
                continue
            total = round(fixo + fonte["preco"] + (g["preco"] if g else 0), 2)
            nota = nota_pc(c["nota"], g["nota"] if g else None)
            montagem = (nota, -total, c, p, ram, g, fonte, gab, gab_incerto, None if tem_cooler else cooler)
            if mais_barato is None or total < -mais_barato[1]:
                mais_barato = montagem
            if total <= orcamento and (melhor is None or (nota, -total) > melhor[:2]):
                melhor = montagem

    if not melhor:
        if not mais_barato:
            return {"ok": False, "erro": "Não consegui fechar nenhuma combinação compatível com as ofertas do período."}
        return {"ok": False, "erro": f"Com as ofertas dos últimos {dias} dias, o PC completo mais barato sai por "
                                     f"{_brl(-mais_barato[1])}. Aumente o orçamento ou o período."}
    return {**_resultado(melhor, ssd, orcamento), "parcelado": parcelado}


def _brl(v):
    return "R$ " + f"{v:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


def _resultado(m, ssd, orcamento):
    nota, menos_total, c, p, (ram, qtd_ram), g, fonte, gab, gab_incerto, cooler = m
    campos = ("titulo", "preco", "preco_avista", "preco_parcelado", "parcelado_estimado", "parcelas", "categoria",
              "link", "link_direto", "loja", "cupom", "data", "canal", "forma_pagamento", "imagem")
    item = lambda o, qtd=1: {**{k: o[k] for k in campos}, "quantidade": qtd}
    itens = [item(c)] + ([item(p)] if p else []) + ([item(g)] if g else []) + [item(ram, qtd_ram), item(ssd),
             item(fonte), item(gab)] + ([item(cooler)] if cooler else [])
    total = -menos_total
    avisos = [{"nivel": "aviso", "msg": "O título do gabinete não diz o tamanho de placa-mãe que ele aceita. Confira.",
               "itens": [], "falta": False}] if gab_incerto else []
    # a verificação de compatibilidade usa uma linha por peça física (2 pentes de memória = 2 linhas)
    fisicos = [{"titulo": i["titulo"], "categoria": i["categoria"]} for i in itens for _ in range(i["quantidade"])]
    soma = lambda campo: round(sum(i[campo] * i["quantidade"] for i in itens), 2)
    return {"ok": True, "itens": itens, "total": total, "sobra": round(orcamento - total, 2), "nota": nota,
            "total_avista": soma("preco_avista"), "total_parcelado": soma("preco_parcelado"),
            "parcelado_estimado": any(i["parcelado_estimado"] for i in itens),
            "nota_cpu": c["nota"], "nota_gpu": g["nota"] if g else None,
            "compat": avisos + [r for r in verificar(fisicos) if r["nivel"] != "ok"]}
