"""Testa a limpeza dos links de afiliado (sem acessar a internet)."""
import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from links import _produto_ml, limpar, resolver

CASOS = [
    ("https://www.amazon.com.br/dp/B0F1DBX48S?tag=tannerr-20&linkCode=ogi&language=pt-BR&th=1",
     "https://www.amazon.com.br/dp/B0F1DBX48S"),
    ("https://www.kabum.com.br/produto/1064748/placa-mae-msi?aw_affid=2589641&sv1=affiliate&sv_campaign=x",
     "https://www.kabum.com.br/produto/1064748/placa-mae-msi"),
    ("https://www.terabyteshop.com.br/produto/43585/gabinete-gamer-brx?p=1798490",
     "https://www.terabyteshop.com.br/produto/43585/gabinete-gamer-brx"),
    ("https://shopee.com.br/opaanlp/1469341119/58269673105?__mobile__=1&credential_token=abc",
     "https://shopee.com.br/product/1469341119/58269673105"),
    ("https://shopee.com.br/Cadeira-Gamer-i.123.456?sp_atk=x", "https://shopee.com.br/product/123/456"),
    ("https://www.mercadolivre.com.br/placa-mae-asus/p/MLB53756736?matt_word=fraguas84&matt_tool=1",
     "https://www.mercadolivre.com.br/placa-mae-asus/p/MLB53756736"),
    # encurtadores e páginas que não são de produto: precisam ser seguidos, não limpos
    ("https://meli.la/2nfVTPq", None),
    ("https://aoferta.net/00ABC-Kabum", None),
    ("https://www.mercadolivre.com.br/social/fraguas84?matt_word=x", None),
    ("https://www.kabum.com.br/hardware/placa-de-video-vga", None),
]


def test_limpar():
    for entrada, esperado in CASOS:
        assert limpar(entrada) == esperado, (entrada, limpar(entrada))
    # loja desconhecida: só no destino final, e mantendo parâmetros que não são de rastreio
    assert limpar("https://loja.exemplo.com/item?id=9&utm_source=tg") is None
    assert limpar("https://loja.exemplo.com/item?id=9&utm_source=tg", generico=True) == "https://loja.exemplo.com/item?id=9"
    assert limpar("https://bit.ly/abc", generico=True) is None


def test_mercado_livre_social():
    pagina = """
      <a href="https://www.mercadolivre.com.br/placa-mae-asus-tuf-gaming-a620amplus-amd-am5-matx-ddr5/up/MLBU3899489874?x=1">
      <a href="https://www.mercadolivre.com.br/placa-mae-asus-tuf-gaming-b850m-plus-wifi-b850-ddr5-amd-am5-preto/p/MLB45867425">
      <a href="https://www.mercadolivre.com.br/kaiak-masculino-natura-100ml/up/MLBU1">"""
    titulo = "Placa Mãe Asus Tuf Gaming A620am-plus Amd Am5 Matx Ddr5 Preto"
    assert "MLBU3899489874" in _produto_ml(pagina, titulo)       # não confunde com a B850M-Plus
    assert _produto_ml(pagina, "Processador Ryzen 7 5800X3D") is None


def test_link_de_loja_nao_acessa_internet():
    class SemRede:
        def get(self, *a, **k):
            raise AssertionError("não devia acessar a internet")
    assert resolver(CASOS[0][0], sessao=SemRede()) == CASOS[0][1]


if __name__ == "__main__":
    test_limpar(); test_mercado_livre_social(); test_link_de_loja_nao_acessa_internet()
    print("OK — links")
