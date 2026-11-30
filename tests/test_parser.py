import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from parser_ofertas import interpretar

CASOS = [
    ("Kit Upgrade Ryzen 7 5700X + Placa-Mãe A520\n\nR$ 1259\n\nLink do produto:\nhttps://aoferta.net/00429PVb-Terabyte\n\n(anuncio)",
     dict(preco=1259, categoria="Kit CPU + placa", loja="Terabyte")),
    ("Placa de Vídeo MSI NVIDIA GeForce RTX 5050 GAMING OC 8GB 912-V538-009\n\nR$ 2115\n\nhttps://s.shopee.com.br/9KipRSq0CQ\n\nLink do produto:\nhttps://s.shopee.com.br/8V9iRvxVNj",
     dict(preco=2115, categoria="Placa de vídeo", loja="Shopee", link="https://s.shopee.com.br/8V9iRvxVNj")),
    ("Placa De Vídeo Gigabyte Rtx 5060 Eagle Max Oc 8GB Gddr7\n\nR$ 2663 no PIX com cupom: CHEGOU10\n\nLink do produto:\nhttps://aoferta.net/abc-Kabum",
     dict(preco=2663, forma_pagamento="pix", cupom="CHEGOU10", loja="KaBuM")),
    ("Gabinete Gamer Lian Li Vector V100 Mini Redragon\n\nR$ 479 com cupom: KABUM10\n\nLink do produto:\nhttps://aoferta.net/000UFfRZ-Kabum",
     dict(preco=479, cupom="KABUM10", categoria="Gabinete", loja="KaBuM")),
    ("Gabinete Gamer Mancer CV300\n\nR$ 267\n\nResgate todos os cupons desta página:\nhttps://s.shopee.com.br/7fabPFRByO\n\nLink do produto:\nhttps://s.shopee.com.br/2qVLeMjapN",
     dict(cupom=None, link="https://s.shopee.com.br/2qVLeMjapN")),
    ("🎃 PRUUMO DA MADRUGADA 🎃\nPlaca de Vídeo Gigabyte RTX 5070, 12GB, GDDR7\n🛒 Oferta a partir de R$4.199,99\n💳 Ou Parcelado R$4.941,16\nClique aqui e aproveite agora! 👉 https://pruuu.me/abc",
     dict(preco=4199.99, categoria="Placa de vídeo", loja="Pichau", titulo="Placa de Vídeo Gigabyte RTX 5070, 12GB, GDDR7")),
    ("Placa Mae Msi A520M A Pro Processador Amd Ryzen 5 5500F Air Cooler Mach1 Artic\n\nR$ 849",
     dict(categoria="Kit CPU + placa")),
    ("Placa-Mãe MSI PRO B840M-B AM5 para Ryzen DDR5 mATX\n\nR$ 470", dict(categoria="Placa-mãe")),
    ("Processador AMD Ryzen 5 8400F (AM5/ 6 Cores/ Com Cooler)\n\nR$ 759", dict(categoria="Processador")),
    ("Memória RAM Impact DDR4 preto 16GB 1 HyperX HX426S15IB2/16\n\nR$ 460", dict(categoria="Memória RAM")),
    ("SSD M.2 NVMe 1TB Western Digital WD Green SN350\n\nR$ 777", dict(categoria="SSD / HD")),
    ("Fonte Cooler Master ATX 3.1 750W MWE Gold 750 V3 PFC Ativo 80 Plus Gold\n\nR$ 317", dict(categoria="Fonte")),
    ("Cooler Para Processador Pichau Falcon, ARGB, 120mm\n\nR$ 86", dict(categoria="Cooler")),
    ("Notebook VAIO FE16 AMD Ryzen 5 - 5625U 16GB RAM 512GB SSD\n\nR$ 3339 no PIX", dict(categoria="Outros")),
    ("Monitor LG Gamer 24\" 100Hz 5ms Full HD\n\nR$ 478", dict(categoria="Monitor")),
    ("Computador Home Essential S, Intel Core I5, 16GB DE RAM, SSD 240GB\n\nR$ 847", dict(categoria="PC pronto")),
    ("SSD Kingston NV3 1TB\nDe R$ 999 por R$ 866 no PIX", dict(preco=866, preco_antigo=999, forma_pagamento="pix")),
    ("Headset Havit H2002c\n💵 R$ 183 em 7x sem juros\n🏷️ Use cupom: `SOMELI`\n✅ Link do produto:\n<https://amzn.to/xyz>",
     dict(preco=183, cupom="SOMELI", loja="Amazon", categoria="Periféricos")),
    ("Placa Mãe Gigabyte B760M D3HP DDR4 LGA 1700\n\nR$ 643", dict(categoria="Placa-mãe", preco_parcelado=None)),
    # valor parcelado
    ("Placa gráfica Gigabyte Radeon Rx 9050 Gaming Oc 8GB\n\n🏷 R$ 1806 em 10x sem juros\n🎫 Use cupom: MEUDESCONTOBLACK",
     dict(preco=1806, preco_parcelado=1806, parcelas=10, forma_pagamento="parcelado")),
    ("🌙 PRUUMO DA MADRUGADA! 🌙\n\nPreço à vista R$319,99 \n\nSSD TGT Egon S35, 480GB\n\nParcelado R$376,46 \n\nCorre 👉https://pruuu.me/x",
     dict(preco=319.99, preco_parcelado=376.46, parcelas=None)),
    ("Placa Mãe MSI PRO B760M-E DDR4\n\nR$ 689,99 no PIX\nou 12x de R$ 67,65 sem juros",
     dict(preco=689.99, preco_parcelado=811.8, parcelas=12)),
    ("Placa de Vídeo PELADN RTX 4070 12GD6X\n\nR$ 4.465,00\n\nCupom: BF500AF",   # "6X" + preço na outra linha não é parcela
     dict(preco=4465, preco_parcelado=None)),
    # vírgula no milhar (formato americano)
    ("SHOPEE\n\nPlaca de Vídeo PELADN RTX 4070, 12G, GDDR6X\n\nR$ 4,537\n\nCupom 11DO11TECH", dict(preco=4537)),
    ("Placa de Video Gigabyte RTX 3060 Windforce OC, 12GB\n\n🛒 Oferta a partir de R$2,239.99\n\n💳 Ou Parcelado R$2,635.28",
     dict(preco=2239.99, preco_parcelado=2635.28)),
    ("**Mesa Digitalizadora Huion Kamvas 13**\n\nDe: R$ 1,799.99\n**🔥 Por:** R$ 1.169,99\n\n**À VISTA NO PIX**",
     dict(preco=1169.99, preco_antigo=1799.99)),
    ("Processador AMD Ryzen 7 5800X3D, AM4\n\nDe: R$ 3.411,75\n**🔥 Por:** R$ 1.752,42\n\n**🎟 CUPOM: X3DBLACK**",
     dict(preco=1752.42, preco_antigo=3411.75, cupom="X3DBLACK")),
    ("SSD Kingston 1TB\n\nR$ 249,99", dict(preco=249.99)),               # vírgula decimal continua igual
    ("SSD Kingston 2TB\n\nR$ 1.069,99", dict(preco=1069.99)),
]


def test_estimativa():
    from parser_ofertas import estimar_parcelado
    assert estimar_parcelado(1089.99, "pix", "KaBuM") == (1282.34, True)        # conferido no site: R$ 1.282,34
    assert estimar_parcelado(689.99, None, "Terabyte") == (811.75, True)        # conferido no site: R$ 811,75
    assert estimar_parcelado(299.99, None, "Pichau", 352.93) == (352.93, False)  # o do post tem prioridade
    assert estimar_parcelado(1806, "parcelado", "Mercado Livre") == (1806, False)
    assert estimar_parcelado(500, None, "Shopee") == (500, True)


def test_casos():
    falhas = []
    for texto, esperado in CASOS:
        r = interpretar(texto)
        for k, v in esperado.items():
            if r[k] != v:
                falhas.append(f"{texto[:40]!r}: {k}={r[k]!r} (esperado {v!r})")
    assert not falhas, "\n".join(falhas)


if __name__ == "__main__":
    test_casos()
    test_estimativa()
    print(f"OK — {len(CASOS)} casos")
