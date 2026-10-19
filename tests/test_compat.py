import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from compat import extrair_specs, resumo_specs, verificar, nivel_com

KIT = {"titulo": "Kit Upgrade Ryzen 7 5700X + Placa-Mãe A520", "categoria": "Kit CPU + placa"}
R5_5500 = {"titulo": "Processador AMD Ryzen 5 5500, 6-Core, 12-Threads, AM4 Novo S/Caixa", "categoria": "Processador"}
R5_8400F = {"titulo": "Processador AMD Ryzen 5 8400F (AM5/ 6 Cores/ Sem Vídeo/Com Cooler)", "categoria": "Processador"}
B650 = {"titulo": "Placa Mãe Asus B650M-AYW WiFi, DDR5, Socket AMD AM5, M-ATX", "categoria": "Placa-mãe"}
B760_D4 = {"titulo": "Placa Mãe Gigabyte B760M D3HP DDR4 LGA 1700", "categoria": "Placa-mãe"}
B760 = {"titulo": "Placa-mãe Msi Pro B760m-p Lga1700 Micro Atx", "categoria": "Placa-mãe"}
I5 = {"titulo": "Processador Intel Core i5-12400F 2.5GHz LGA1700", "categoria": "Processador"}
DDR4 = {"titulo": "Memória RAM HyperX DDR4 8GB 3200MHz", "categoria": "Memória RAM"}
DDR5 = {"titulo": "Memória RAM Kingston Fury Beast DDR5 16GB 5600MHz", "categoria": "Memória RAM"}
SODIMM = {"titulo": "Memória Notebook DDR4 8GB 3200 SODIMM", "categoria": "Memória RAM"}
RTX5060 = {"titulo": "Placa De Vídeo Gigabyte Rtx 5060 Eagle Max Oc 8GB Gddr7", "categoria": "Placa de vídeo"}
RTX5070TI = {"titulo": "Placa de Vídeo ASUS RTX 5070 Ti 16GB", "categoria": "Placa de vídeo"}
F750 = {"titulo": "Fonte Cooler Master MWE Gold 750 V3 750W 80 Plus Gold", "categoria": "Fonte"}
F400 = {"titulo": "Fonte Genérica 400W", "categoria": "Fonte"}
F500 = {"titulo": "Fonte MSI 500W 80 Plus", "categoria": "Fonte"}
GAB_MINI = {"titulo": "Gabinete Gamer Mancer CV450, Mini-Tower, Lateral de Vidro", "categoria": "Gabinete"}
GAB_MID = {"titulo": "Gabinete Gamer Mancer CV300, Mid-Tower, Lateral de Vidro", "categoria": "Gabinete"}
ATX = {"titulo": "Placa Mae Msi B550 Tomahawk ATX DDR4", "categoria": "Placa-mãe"}
COOLER = {"titulo": "Cooler Para Processador Pichau Falcon ARGB 120mm", "categoria": "Cooler"}


def niveis(itens):
    return [(r["nivel"], r["msg"]) for r in verificar(itens)]


def tem(itens, nivel, trecho):
    return any(n == nivel and trecho in m for n, m in niveis(itens))


def test_specs():
    cpu, placa = extrair_specs(KIT["titulo"], KIT["categoria"])
    assert (cpu["socket"], cpu["igpu"], cpu["cooler_incluso"]) == ("AM4", False, False)
    assert (placa["chipset"], placa["ddr"]) == ("A520", "DDR4")
    assert resumo_specs(**B650) == ["AM5", "DDR5", "Micro-ATX"]
    assert resumo_specs(**B760_D4)[:2] == ["LGA1700", "DDR4"]
    assert resumo_specs(**B760)[:2] == ["LGA1700", "DDR4/5?"]
    assert extrair_specs(**R5_8400F)[0]["cooler_incluso"] is True
    assert extrair_specs(**R5_5500)[0]["cooler_incluso"] is False      # "S/Caixa"
    assert extrair_specs(**I5)[0]["socket"] == "LGA1700"
    assert extrair_specs(**RTX5070TI)[0]["consumo"] == 300               # não confundir com a 5070
    assert extrair_specs(**RTX5060)[0]["consumo"] == 145
    assert extrair_specs(**GAB_MINI)[0]["formato_max"] == "matx"
    assert extrair_specs(**GAB_MID)[0]["formato_max"] == "atx"


def test_regras():
    assert tem([R5_5500, B650], "erro", "não encaixam")
    assert tem([KIT, DDR5], "erro", "DDR5")
    assert tem([KIT, DDR4], "ok", "DDR4")
    assert tem([B760, DDR4], "aviso", "DDR4 e DDR5")
    assert tem([SODIMM], "erro", "notebook")
    assert tem([KIT], "erro", "não tem vídeo integrado")
    assert not tem([KIT, RTX5060], "erro", "vídeo integrado")
    assert tem([KIT], "aviso", "não vem com cooler")
    assert not tem([KIT, COOLER], "aviso", "cooler")
    assert tem([KIT, RTX5060, F400], "aviso", "no limite") or tem([KIT, RTX5060, F400], "erro", "")
    assert tem([KIT, RTX5070TI, F400], "erro", "só 400W")
    assert tem([KIT, RTX5060, F750], "ok", "dá conta")
    assert tem([ATX, GAB_MINI], "erro", "só aceita até Micro-ATX")
    assert tem([B650, GAB_MID], "ok", "cabe")
    assert tem([KIT], "aviso", "BIOS") is False                            # A520 já suporta Ryzen 5000


def test_nivel_com():
    pc = [KIT, DDR4]
    assert nivel_com(pc, DDR5) == "erro"
    assert nivel_com(pc, F750) == "ok"
    assert nivel_com(pc, B650) in ("erro", "aviso")
    assert nivel_com([], R5_5500) is None          # falta de GPU não é "incompatível"
    assert nivel_com([B650], R5_5500) == "erro"


if __name__ == "__main__":
    test_specs(); test_regras(); test_nivel_com()
    print("OK — compatibilidade")
    for n, m in niveis([KIT, DDR4, RTX5060, F500, GAB_MINI]):
        print(f"  [{n}] {m}")
