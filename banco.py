"""Banco SQLite: uma linha por mensagem de oferta. O histórico de preço sai daqui."""
import os
import sqlite3
from pathlib import Path

ARQUIVO = Path(os.environ.get("RADAR_DB") or Path(__file__).with_name("ofertas.db"))

SCHEMA = """
CREATE TABLE IF NOT EXISTS ofertas (
    canal           TEXT NOT NULL,
    msg_id          INTEGER NOT NULL,
    data            TEXT NOT NULL,          -- ISO 8601 (UTC)
    texto           TEXT NOT NULL,
    titulo          TEXT,
    preco           REAL,
    preco_antigo    REAL,
    preco_parcelado REAL,                   -- total no cartão, quando o post informa
    parcelas        INTEGER,
    forma_pagamento TEXT,
    cupom           TEXT,
    loja            TEXT,
    categoria       TEXT,
    link            TEXT,
    link_direto     TEXT,                   -- link da loja sem afiliado (preenchido pelo coletor)
    imagem          TEXT,
    chave           TEXT,
    PRIMARY KEY (canal, msg_id)
);
CREATE INDEX IF NOT EXISTS idx_data  ON ofertas(data);
CREATE INDEX IF NOT EXISTS idx_chave ON ofertas(chave);
CREATE INDEX IF NOT EXISTS idx_cat   ON ofertas(categoria);
"""


def conectar(arquivo=ARQUIVO):
    con = sqlite3.connect(arquivo, check_same_thread=False)
    con.row_factory = sqlite3.Row
    con.executescript(SCHEMA)
    colunas = {r[1] for r in con.execute("PRAGMA table_info(ofertas)")}
    if "link_direto" not in colunas:  # bancos criados antes dessa coluna existir
        con.execute("ALTER TABLE ofertas ADD COLUMN link_direto TEXT")
    if "preco_parcelado" not in colunas:
        con.execute("ALTER TABLE ofertas ADD COLUMN preco_parcelado REAL")
        con.execute("ALTER TABLE ofertas ADD COLUMN parcelas INTEGER")
        _preencher_parcelado(con)
    return con


def reler_precos(con):
    """Relê o preço de todos os posts guardados com o leitor atual (depois de corrigir o parser_ofertas).
    Mexe só nos campos de preço. Retorna quantos posts mudaram."""
    from parser_ofertas import interpretar
    campos = ("preco", "preco_antigo", "preco_parcelado", "parcelas", "forma_pagamento")
    mudou = 0
    for r in con.execute(f"SELECT canal, msg_id, texto, {', '.join(campos)} FROM ofertas").fetchall():
        d = interpretar(r["texto"])
        novo = tuple(d[c] for c in campos)
        if novo != tuple(r[c] for c in campos) and d["preco"]:
            con.execute(f"UPDATE ofertas SET {', '.join(c + '=?' for c in campos)} WHERE canal=? AND msg_id=?",
                        (*novo, r["canal"], r["msg_id"]))
            mudou += 1
    con.commit()
    return mudou


def _preencher_parcelado(con):
    """Lê o valor parcelado dos posts que já estavam no banco (o texto original fica guardado)."""
    from parser_ofertas import interpretar
    linhas = con.execute("SELECT canal, msg_id, texto FROM ofertas").fetchall()
    for canal, msg_id, texto in linhas:
        d = interpretar(texto)
        if d["preco_parcelado"]:
            con.execute("UPDATE ofertas SET preco_parcelado=?, parcelas=? WHERE canal=? AND msg_id=?",
                        (d["preco_parcelado"], d["parcelas"], canal, msg_id))
    con.commit()


def salvar(con, canal, msg_id, data, texto, dados, imagem=None):
    con.execute(
        """INSERT INTO ofertas (canal,msg_id,data,texto,titulo,preco,preco_antigo,preco_parcelado,parcelas,
                                forma_pagamento,cupom,loja,categoria,link,imagem,chave)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT(canal,msg_id) DO UPDATE SET
             texto=excluded.texto, titulo=excluded.titulo, preco=excluded.preco,
             preco_antigo=excluded.preco_antigo, preco_parcelado=excluded.preco_parcelado,
             parcelas=excluded.parcelas, forma_pagamento=excluded.forma_pagamento,
             cupom=excluded.cupom, loja=excluded.loja, categoria=excluded.categoria,
             link_direto=CASE WHEN excluded.link IS ofertas.link THEN ofertas.link_direto END,
             link=excluded.link, imagem=COALESCE(excluded.imagem, ofertas.imagem), chave=excluded.chave""",
        (canal, msg_id, data, texto, dados["titulo"], dados["preco"], dados["preco_antigo"],
         dados.get("preco_parcelado"), dados.get("parcelas"), dados["forma_pagamento"], dados["cupom"], dados["loja"], dados["categoria"],
         dados["link"], imagem, dados["chave"]),
    )


def links_pendentes(con, limite=None):
    """Links de afiliado que ainda não foram trocados pelo link direto."""
    sql = """SELECT link, MAX(titulo) AS titulo FROM ofertas WHERE link IS NOT NULL AND link_direto IS NULL
             GROUP BY link ORDER BY MAX(data) DESC""" + (" LIMIT ?" if limite else "")
    return [dict(r) for r in con.execute(sql, (limite,) if limite else ())]


def gravar_link_direto(con, link, direto):
    con.execute("UPDATE ofertas SET link_direto=? WHERE link=?", (direto, link))


def ultimo_id(con, canal):
    r = con.execute("SELECT MAX(msg_id) FROM ofertas WHERE canal=?", (canal,)).fetchone()
    return r[0] or 0
