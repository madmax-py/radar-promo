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
    forma_pagamento TEXT,
    cupom           TEXT,
    loja            TEXT,
    categoria       TEXT,
    link            TEXT,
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
    return con


def salvar(con, canal, msg_id, data, texto, dados, imagem=None):
    con.execute(
        """INSERT INTO ofertas (canal,msg_id,data,texto,titulo,preco,preco_antigo,forma_pagamento,
                                cupom,loja,categoria,link,imagem,chave)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT(canal,msg_id) DO UPDATE SET
             texto=excluded.texto, titulo=excluded.titulo, preco=excluded.preco,
             preco_antigo=excluded.preco_antigo, forma_pagamento=excluded.forma_pagamento,
             cupom=excluded.cupom, loja=excluded.loja, categoria=excluded.categoria,
             link=excluded.link, imagem=COALESCE(excluded.imagem, ofertas.imagem), chave=excluded.chave""",
        (canal, msg_id, data, texto, dados["titulo"], dados["preco"], dados["preco_antigo"],
         dados["forma_pagamento"], dados["cupom"], dados["loja"], dados["categoria"],
         dados["link"], imagem, dados["chave"]),
    )


def ultimo_id(con, canal):
    r = con.execute("SELECT MAX(msg_id) FROM ofertas WHERE canal=?", (canal,)).fetchone()
    return r[0] or 0
