"""Testa o montador automático com um banco em memória."""
import sys, pathlib
from datetime import datetime, timedelta, timezone
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import banco
from montador import capacidade_ram, capacidade_ssd, montar
from parser_ofertas import interpretar

AGORA = datetime.now(timezone.utc)


def banco_com(ofertas):
    """ofertas: lista de (titulo, preco, dias_atras)."""
    con = banco.conectar(":memory:")
    for i, (titulo, preco, dias) in enumerate(ofertas):
        dados = interpretar(f"{titulo}\nR$ {preco}\nhttps://www.kabum.com.br/produto/{i}")
        data = (AGORA - timedelta(days=dias)).isoformat()
        banco.salvar(con, "teste", i, data, titulo, dados)
    return con


BASE = [
    ("Processador AMD Ryzen 5 5600 AM4", 600, 1),
    ("Processador AMD Ryzen 7 5700X3D AM4 sem cooler", 1300, 1),
    ("Placa Mãe Asus Prime A520M-R AM4 DDR4 Micro-ATX", 400, 1),
    ("Memória RAM Kingston Fury 8GB DDR4 3200MHz", 150, 1),
    ("Memória Notebook DDR4 16GB SODIMM", 100, 1),               # não serve em PC
    ("SSD Kingston NV2 1TB NVMe M.2", 350, 1),
    ("Fonte MSI MAG A650BN 650W 80 Plus Bronze", 300, 1),
    ("Fonte Genérica 400W", 120, 1),
    ("Gabinete Gamer Mancer CV300, Mid-Tower, Lateral de Vidro", 200, 1),
    ("Cooler Para Processador Pichau Falcon 120mm", 80, 1),
    ("Placa de Vídeo Gigabyte RTX 5060 8GB", 2200, 1),
    ("Placa de Vídeo ASUS RTX 5070 Ti 16GB", 5500, 1),
    ("Placa de Vídeo ASUS RTX 5070 Ti 16GB Prime", 9, 2),         # erro de leitura: não pode ser escolhida
    ("Placa de Vídeo Zotac RTX 5070 Ti 16GB", 5600, 2),
]


def test_capacidades():
    assert capacidade_ram("Memória DDR5 Kingston FURY Beast, 16GB (2x8GB), 5600MHz") == 16
    assert capacidade_ram("Memória RAM HyperX 8GB DDR4") == 8
    assert capacidade_ssd("SSD 2TB NVMe") == 2000
    assert capacidade_ssd("Ssd Kingston A400 480gb Sata") == 480


def test_melhor_dentro_do_orcamento():
    con = banco_com(BASE)
    r = montar(con, 5000, dias=7)
    assert r["ok"], r
    cats = {i["categoria"]: i for i in r["itens"]}
    assert "RTX 5060" in cats["Placa de vídeo"]["titulo"]
    assert cats["Memória RAM"]["quantidade"] == 2 and "SODIMM" not in cats["Memória RAM"]["titulo"]
    assert "650W" in cats["Fonte"]["titulo"]                     # 400W não chega no recomendado
    assert r["total"] <= 5000 and r["sobra"] == round(5000 - r["total"], 2)
    assert not any(c["nivel"] == "erro" for c in r["compat"])

    # mais dinheiro: placa mais forte (sem a de R$ 9). Ela pede fonte de ~750W, então precisa ter uma.
    con = banco_com(BASE + [("Fonte Cooler Master MWE Gold 750W 80 Plus Gold", 450, 1)])
    r = montar(con, 9000, dias=7)
    cats = {i["categoria"]: i for i in r["itens"]}
    assert "5070 Ti" in cats["Placa de vídeo"]["titulo"] and cats["Placa de vídeo"]["preco"] == 5500
    assert "750W" in cats["Fonte"]["titulo"]
    assert "Cooler" in cats if "5700X3D" in cats["Processador"]["titulo"] else True


def test_sem_placa_de_video():
    con = banco_com(BASE + [("Processador AMD Ryzen 5 5600G AM4", 650, 1)])
    r = montar(con, 3000, dias=7, com_gpu=False)
    assert r["ok"], r
    cats = {i["categoria"]: i for i in r["itens"]}
    assert "Placa de vídeo" not in cats and "5600G" in cats["Processador"]["titulo"]  # precisa de vídeo integrado


def test_periodo_e_orcamento():
    con = banco_com([(t, p, 20 if "Fonte MSI" in t else d) for t, p, d in BASE])
    assert not montar(con, 5000, dias=7)["ok"]                   # a fonte boa ficou fora do período; 400W não basta
    assert montar(con, 5000, dias=30)["ok"]                      # período maior: entra de novo
    r = montar(banco_com(BASE), 1000, dias=7)
    assert not r["ok"] and "mais barato sai por" in r["erro"]


def test_parcelado():
    con = banco_com(BASE)                                        # links da KaBuM: cartão ≈ Pix ÷ 0,85
    avista = montar(con, 5000, dias=7)
    assert avista["ok"] and not avista["parcelado"]
    assert avista["total"] == avista["total_avista"]
    assert abs(avista["total_parcelado"] - avista["total_avista"] / 0.85) < 1

    # o PC cabe em 5000 à vista, mas não no cartão: no modo parcelado o orçamento vale para o cartão
    parc = montar(con, 5000, dias=7, parcelado=True)
    assert not parc["ok"] and "mais barato sai por" in parc["erro"]
    parc = montar(con, 6000, dias=7, parcelado=True)
    assert parc["ok"] and parc["parcelado"] and parc["total"] == parc["total_parcelado"] <= 6000
    assert parc["total_avista"] == avista["total"]                # mesmas peças, só muda a forma de pagar
    assert all(i["parcelado_estimado"] for i in parc["itens"])

    # o post informou o parcelado: vale o do post, e ele decide qual oferta é mais barata no cartão
    con = banco_com(BASE)
    dados = interpretar("Placa de Vídeo Gigabyte RTX 5060 8GB\nR$ 2100 no PIX\nou R$ 2150 em 10x sem juros\n"
                        "https://www.kabum.com.br/produto/99")
    banco.salvar(con, "teste", 99, AGORA.isoformat(), "x", dados)
    gpu = {i["categoria"]: i for i in montar(con, 6000, dias=7, parcelado=True)["itens"]}["Placa de vídeo"]
    assert gpu["preco_parcelado"] == 2150 and gpu["parcelas"] == 10 and not gpu["parcelado_estimado"]


if __name__ == "__main__":
    test_capacidades(); test_melhor_dentro_do_orcamento(); test_sem_placa_de_video(); test_periodo_e_orcamento()
    test_parcelado()
    print("OK — montador")
