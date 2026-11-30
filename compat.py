"""Verificação de compatibilidade entre peças a partir do título das ofertas.

Tudo aqui é estimativa feita em cima do texto do anúncio + tabelas de referência.
Quando o título não tem informação suficiente, o campo fica None e o sistema
avisa "confira" em vez de arriscar um palpite.
"""
import math
import re
import unicodedata

# ------------------------------------------------------------------ tabelas
# chipset -> (socket, memória). Memória None = existe placa DDR4 e DDR5 com esse chipset.
CHIPSETS = {
    **{c: ("AM4", "DDR4") for c in ["A320", "B350", "X370", "B450", "X470", "A520", "B550", "X570"]},
    **{c: ("AM5", "DDR5") for c in ["A620", "B650", "X670", "B840", "B850", "X870"]},
    **{c: ("LGA1200", "DDR4") for c in ["H410", "B460", "H470", "Z490", "H510", "B560", "H570", "Z590"]},
    **{c: ("LGA1700", None) for c in ["H610", "B660", "H670", "Z690", "B760", "H770", "Z790"]},
    **{c: ("LGA1851", "DDR5") for c in ["H810", "B860", "Z890"]},
}

# consumo típico da placa de vídeo inteira (W) — valores aproximados
GPUS = {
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
}

# Ryzen que normalmente NÃO vêm com cooler na caixa
RYZEN_SEM_COOLER = re.compile(r"^(5700x|5800x.*|5900x.*|5950x|7600x|7700x|7800x3d|79\d0x.*|9\d00x.*|9\d50x.*|9800x3d)$")

ORDEM_FORMATO = {"itx": 1, "matx": 2, "atx": 3, "eatx": 4}
NOME_FORMATO = {"itx": "Mini-ITX", "matx": "Micro-ATX", "atx": "ATX", "eatx": "E-ATX"}


def _norm(s):
    s = "".join(c for c in unicodedata.normalize("NFD", (s or "").lower()) if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", s)


# ------------------------------------------------------------------ extração por tipo
def _cpu(t):
    """Retorna specs do processador mencionado no título, ou None."""
    m = re.search(r"ryzen\s*([3579])\s*(?:pro\s*)?(\d{4})\s*(x3d|xt|x|gt|ge|g|f)?\b", t)
    if m:
        num, suf = m.group(2), (m.group(3) or "")
        serie = int(num[0])
        socket = "AM5" if serie in (7, 8, 9) else "AM4"
        if serie in (7, 9):
            igpu = suf != "f"
        elif serie == 8:
            igpu = suf.startswith("g")
        else:
            igpu = suf.startswith("g")
        modelo = f"{num}{suf}"
        tier = int(m.group(1))
        tdp = 170 if (tier == 9 and serie >= 7) else 120 if (suf.startswith("x") and tier >= 7) else 105 if suf == "x" else 65
        cooler = False if RYZEN_SEM_COOLER.match(modelo) else None
        return {"tipo": "cpu", "marca": "AMD", "modelo": f"Ryzen {tier} {num}{suf.upper()}", "codigo": modelo,
                "socket": socket, "igpu": igpu, "tdp": tdp, "cooler_incluso": cooler, "serie": serie}

    m = re.search(r"core\s*ultra\s*([3579])\s*(2\d\d)\s*(kf|k|f|t)?\b", t)
    if m:
        suf = m.group(3) or ""
        return {"tipo": "cpu", "marca": "Intel", "modelo": f"Core Ultra {m.group(1)} {m.group(2)}{suf.upper()}",
                "codigo": m.group(2) + suf, "socket": "LGA1851", "igpu": "f" not in suf, "tdp": 125 if "k" in suf else 65,
                "cooler_incluso": False if "k" in suf else None, "serie": 200}

    m = re.search(r"\bi([3579])[\s\-]*(1[0-4]\d{3}|[0-9]\d{3})\s*(kf|ks|k|f|t)?\b", t)
    if m:
        num, suf = m.group(2), m.group(3) or ""
        geracao = int(num[:2]) if len(num) == 5 else int(num[0])
        socket = "LGA1700" if geracao >= 12 else "LGA1200" if geracao >= 10 else "antigo"
        return {"tipo": "cpu", "marca": "Intel", "modelo": f"Core i{m.group(1)}-{num}{suf.upper()}", "codigo": num + suf,
                "socket": socket,
                "igpu": "f" not in suf, "tdp": 125 if "k" in suf else 65,
                "cooler_incluso": False if "k" in suf else None, "serie": geracao}
    return None


def _placa_mae(t):
    m = re.search(r"\b([abhxz]\d{3})(e)?(m)?(?=[\s\-/,]|$)", t)
    if not m or m.group(1).upper() not in CHIPSETS:
        return None
    chipset = m.group(1).upper()
    socket, ddr = CHIPSETS[chipset]
    if ddr is None:  # LGA1700: depende do modelo
        ddr = "DDR4" if re.search(r"\bddr4\b|\bd4\b", t) else "DDR5" if re.search(r"\bddr5\b|\bd5\b", t) else None
    if re.search(r"mini[\s\-]?itx|\bitx\b", t):
        formato = "itx"
    elif m.group(3) or re.search(r"\bm[\s\-]?atx\b|micro[\s\-]?atx", t):
        formato = "matx"
    elif re.search(r"\be[\s\-]?atx\b", t):
        formato = "eatx"
    elif re.search(r"\batx\b", t):
        formato = "atx"
    else:
        formato = None
    return {"tipo": "placa", "chipset": chipset + ("E" if m.group(2) else ""), "socket": socket,
            "ddr": ddr, "formato": formato}


def _ram(t):
    m = re.search(r"\bddr([345])\b", t)
    return {"tipo": "ram", "ddr": f"DDR{m.group(1)}" if m else None,
            "sodimm": bool(re.search(r"so[\s\-]?dimm|notebook|laptop|\bimpact\b", t))}  # HyperX Impact é de notebook


def _gpu(t):
    t2 = re.sub(r"\b(rtx|gtx|rx|arc)\s*([a-z]?\d{3,4})(?:\s*(ti|xtx|xt|gre|super)\b)?",
                lambda m: " ".join(filter(None, m.groups())) + " ", t)
    for nome in sorted(GPUS, key=len, reverse=True):  # o mais específico primeiro ("5060 ti" antes de "5060")
        if re.search(r"\b" + re.escape(nome) + r"\b", t2):
            return {"tipo": "gpu", "modelo": nome.upper().replace("RX", "RX").replace(" TI", " Ti"), "chave": nome,
                    "consumo": GPUS[nome]}
    return {"tipo": "gpu", "modelo": None, "chave": None, "consumo": None}


def _fonte(t):
    m = re.search(r"(\d{3,4})\s*w\b", t)
    return {"tipo": "fonte", "watts": int(m.group(1)) if m else None}


def _gabinete(t):
    # tira "micro-atx", "m-atx", "mini-itx" para achar um "ATX" puro
    puro = re.sub(r"micro[\s\-]?atx|\bm[\s\-]?atx|mini[\s\-]?itx|\be[\s\-]?atx", " ", t)
    if re.search(r"full[\s\-]?tower|\be[\s\-]?atx\b", t):
        max_f = "eatx"
    elif re.search(r"mid[\s\-]?tower", t) or re.search(r"\batx\b", puro):
        max_f = "atx"
    elif re.search(r"mini[\s\-]?tower|micro[\s\-]?atx|\bm[\s\-]?atx\b", t):
        max_f = "matx"
    elif re.search(r"\bitx\b", t):
        max_f = "itx"
    else:
        max_f = None
    return {"tipo": "gabinete", "formato_max": max_f}


def extrair_specs(titulo, categoria):
    """Devolve uma lista de 'peças' (um kit vira CPU + placa)."""
    t = _norm(titulo)
    pecas = []
    if categoria in ("Processador", "Kit CPU + placa"):
        c = _cpu(t)
        if c:
            if re.search(r"com\s*cooler|c/\s*cooler|wraith", t):
                c["cooler_incluso"] = True
            elif re.search(r"sem\s*cooler|s/\s*cooler|s/\s*(caixa|box)|sem\s*caixa|\btray\b|\boem\b", t):
                c["cooler_incluso"] = False
            pecas.append(c)
        elif categoria == "Processador":
            pecas.append({"tipo": "cpu", "modelo": None, "socket": None})
    if categoria in ("Placa-mãe", "Kit CPU + placa"):
        p = _placa_mae(t)
        if p:
            pecas.append(p)
        elif categoria == "Placa-mãe":
            pecas.append({"tipo": "placa", "chipset": None, "socket": None, "ddr": None, "formato": None})
        if categoria == "Kit CPU + placa" and re.search(r"cooler", t):
            pecas.append({"tipo": "cooler"})
    elif categoria == "Memória RAM":
        pecas.append(_ram(t))
    elif categoria == "Placa de vídeo":
        pecas.append(_gpu(t))
    elif categoria == "Fonte":
        pecas.append(_fonte(t))
    elif categoria == "Gabinete":
        pecas.append(_gabinete(t))
    elif categoria == "Cooler":
        pecas.append({"tipo": "cooler"})
    elif categoria == "SSD / HD":
        pecas.append({"tipo": "armazenamento"})
    return pecas


def resumo_specs(titulo, categoria):
    """Etiquetas curtas para mostrar no site, ex.: ['AM4', 'DDR4', 'Micro-ATX']."""
    out = []
    for p in extrair_specs(titulo, categoria):
        if p["tipo"] == "cpu" and p.get("socket"):
            out += [p["socket"]] + (["sem vídeo integrado"] if p.get("igpu") is False else [])
            if p.get("cooler_incluso") is True:
                out.append("com cooler")
            elif p.get("cooler_incluso") is False:
                out.append("sem cooler")
        elif p["tipo"] == "placa" and p.get("socket"):
            out += [p["socket"], p["ddr"] or "DDR4/5?"] + ([NOME_FORMATO[p["formato"]]] if p.get("formato") else [])
        elif p["tipo"] == "ram" and p.get("ddr"):
            out.append(p["ddr"] + (" notebook" if p["sodimm"] else ""))
        elif p["tipo"] == "gpu" and p.get("consumo"):
            out.append(f"~{p['consumo']}W")
        elif p["tipo"] == "fonte" and p.get("watts"):
            out.append(f"{p['watts']}W")
        elif p["tipo"] == "gabinete" and p.get("formato_max"):
            out.append(f"até {NOME_FORMATO[p['formato_max']]}")
    return list(dict.fromkeys(out))


# ------------------------------------------------------------------ verificação
def consumo_estimado(cpu_w, gpu_w):
    """(consumo total estimado, fonte recomendada) em watts. O resto do PC conta ~75W."""
    total = (cpu_w or 65) + (gpu_w or 0) + 75  # placa-mãe, memória, SSD, ventoinhas
    return total, int(math.ceil(total * 1.5 / 50) * 50)


def verificar(itens):
    """itens: lista de {titulo, categoria}. Retorna lista de {nivel: erro|aviso|info|ok, msg}."""
    pecas = []
    for i, it in enumerate(itens):
        for p in extrair_specs(it.get("titulo", ""), it.get("categoria", "")):
            p["idx"] = i
            pecas.append(p)
    por = lambda tipo: [p for p in pecas if p["tipo"] == tipo]
    cpus, placas, rams, gpus = por("cpu"), por("placa"), por("ram"), por("gpu")
    fontes, gabs, coolers = por("fonte"), por("gabinete"), por("cooler")
    res = []
    def add(nivel, msg, *idx, falta=False):
        # falta=True: problema de peça que ainda não foi escolhida (ex.: falta placa de vídeo),
        # não um conflito entre peças. Não conta para "esta oferta não encaixa".
        res.append({"nivel": nivel, "msg": msg, "itens": sorted(set(idx)), "falta": falta})

    for tipo, lista, nome in (("cpu", cpus, "processadores"), ("placa", placas, "placas-mãe"), ("fonte", fontes, "fontes")):
        if len(lista) > 1:
            add("aviso", f"Você tem {len(lista)} {nome} na lista. Um PC usa só um.", *[p["idx"] for p in lista])

    cpu = cpus[0] if cpus else None
    placa = placas[0] if placas else None

    # processador × placa-mãe (todos os processadores da lista, para marcar o que não encaixa)
    for cpu in (cpus if placa else []):
        if cpu.get("socket") and placa.get("socket"):
            if cpu["socket"] != placa["socket"]:
                add("erro", f"O processador é {cpu['socket']} e a placa-mãe é {placa['socket']} ({placa['chipset']}). "
                            "Eles não encaixam.", cpu["idx"], placa["idx"])
            else:
                add("ok", f"Processador e placa-mãe usam o mesmo socket ({cpu['socket']}).", cpu["idx"], placa["idx"])
                ch, serie = placa["chipset"][:4], cpu.get("serie")
                if ch in ("A320", "B350", "X370", "B450", "X470") and serie == 5:
                    add("aviso", f"Placas {ch} podem precisar de atualização de BIOS para Ryzen 5000. "
                                 "Confirme com a loja ou procure placa com selo “Ryzen 5000 ready”.", placa["idx"])
                if ch in ("A620", "B650", "X670") and serie == 9:
                    add("aviso", f"Placas {ch} mais antigas podem precisar de atualização de BIOS para Ryzen 9000.", placa["idx"])
                if ch in ("H610", "B660", "H670", "Z690") and serie in (13, 14):
                    add("aviso", f"Placas {ch} podem precisar de atualização de BIOS para Intel de 13ª/14ª geração.", placa["idx"])
        else:
            add("info", "Não consegui identificar o socket do processador ou da placa-mãe pelo título. Confira manualmente.",
                cpu["idx"], placa["idx"])
    cpu = cpus[0] if cpus else None

    # memória × placa-mãe
    for r in rams:
        if r.get("sodimm"):
            add("erro", "Essa memória parece ser de notebook (SO-DIMM). Ela não encaixa em placa-mãe de PC.", r["idx"])
        if placa and r.get("ddr"):
            if placa.get("ddr") and r["ddr"] != placa["ddr"]:
                add("erro", f"A memória é {r['ddr']} e a placa-mãe só aceita {placa['ddr']}.", r["idx"], placa["idx"])
            elif placa.get("ddr"):
                add("ok", f"Memória {r['ddr']} compatível com a placa-mãe.", r["idx"], placa["idx"])
            elif placa.get("socket") == "LGA1700":
                add("aviso", f"Placas {placa['chipset']} existem em versão DDR4 e DDR5. Confirme que a sua é {r['ddr']}.",
                    r["idx"], placa["idx"])

    # vídeo
    if cpu and cpu.get("igpu") is False and not gpus:
        add("erro", f"O {cpu.get('modelo') or 'processador'} não tem vídeo integrado. Sem placa de vídeo, o PC não dá imagem.",
            cpu["idx"], falta=True)

    # cooler
    if cpu and not coolers:
        if cpu.get("cooler_incluso") is False:
            add("aviso", f"O {cpu.get('modelo') or 'processador'} não vem com cooler. Adicione um cooler.", cpu["idx"], falta=True)
        elif cpu.get("cooler_incluso") is None:
            add("info", "Não dá para saber pelo título se o processador vem com cooler. Confira no anúncio.", cpu["idx"], falta=True)

    # fonte × consumo
    if fontes and fontes[0].get("watts"):
        f = fontes[0]
        cpu_w = (cpu or {}).get("tdp") or 65
        gpu_w = gpus[0].get("consumo") if gpus else 0
        if gpus and gpu_w is None:
            add("info", "Não reconheci o modelo da placa de vídeo, então o cálculo da fonte não inclui ela.", gpus[0]["idx"])
            gpu_w = 0
        total, recomendado = consumo_estimado(cpu_w, gpu_w)
        if f["watts"] < total:
            add("erro", f"Consumo estimado ~{total}W, e a fonte tem só {f['watts']}W.", f["idx"])
        elif f["watts"] < recomendado:
            add("aviso", f"Consumo estimado ~{total}W. A fonte de {f['watts']}W funciona no limite. "
                         f"O recomendado seria {recomendado}W ou mais.", f["idx"])
        else:
            add("ok", f"Fonte de {f['watts']}W dá conta (consumo estimado ~{total}W, recomendado {recomendado}W).", f["idx"])
    elif fontes:
        add("info", "Não identifiquei a potência da fonte no título.", fontes[0]["idx"])

    # placa-mãe × gabinete
    if placa and gabs:
        g = gabs[0]
        if placa.get("formato") and g.get("formato_max"):
            if ORDEM_FORMATO[placa["formato"]] > ORDEM_FORMATO[g["formato_max"]]:
                add("erro", f"A placa-mãe é {NOME_FORMATO[placa['formato']]} e o gabinete só aceita até "
                            f"{NOME_FORMATO[g['formato_max']]}.", placa["idx"], g["idx"])
            else:
                add("ok", f"Placa-mãe {NOME_FORMATO[placa['formato']]} cabe no gabinete.", placa["idx"], g["idx"])
        else:
            add("info", "Confira no anúncio do gabinete se ele aceita o tamanho da sua placa-mãe.", g["idx"])
    if gpus and gabs:
        add("info", "Confira se o comprimento da placa de vídeo cabe no gabinete (o título não informa).",
            gpus[0]["idx"], gabs[0]["idx"])
    return res


def nivel_com(pc, candidato):
    """Pior nível de problema que o candidato introduz quando adicionado ao PC."""
    novo = len(pc)
    r = verificar(pc + [candidato])
    niveis = {x["nivel"] for x in r if novo in x["itens"] and not x["falta"] and x["nivel"] != "info"}
    return "erro" if "erro" in niveis else "aviso" if "aviso" in niveis else "ok" if "ok" in niveis else None
