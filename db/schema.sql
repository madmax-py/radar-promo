-- Esquema do Radar de Promoções. Pode rodar quantas vezes quiser (npm run db:migrar).

-- ------------------------------------------------------------ usuários e sessões
CREATE TABLE IF NOT EXISTS usuarios (
    id          SERIAL PRIMARY KEY,
    email       TEXT NOT NULL,
    nome        TEXT NOT NULL,
    senha_hash  TEXT NOT NULL,
    admin       BOOLEAN NOT NULL DEFAULT FALSE,   -- o primeiro cadastro vira admin (gerencia todos os canais)
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS usuarios_email ON usuarios (lower(email));

CREATE TABLE IF NOT EXISTS sessoes (
    token_hash  TEXT PRIMARY KEY,                 -- sha256 do token do cookie (o token em si não fica no banco)
    usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
    expira_em   TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessoes_usuario ON sessoes (usuario_id);

-- o que antes ficava no localStorage: Meu PC, alertas, filtros e a última visita
CREATE TABLE IF NOT EXISTS dados_usuario (
    usuario_id     INTEGER PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
    meu_pc         JSONB NOT NULL DEFAULT '[]',
    alertas        JSONB,
    prefs          JSONB NOT NULL DEFAULT '{}',
    ultima_visita  TIMESTAMPTZ,
    atualizado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------ canais do Telegram
CREATE TABLE IF NOT EXISTS canais (
    id             SERIAL PRIMARY KEY,
    username       TEXT NOT NULL,                 -- t.me/<username>
    nome           TEXT NOT NULL,
    loja_padrao    TEXT,                          -- loja usada quando o post não deixa claro (canal de uma loja só)
    ativo          BOOLEAN NOT NULL DEFAULT TRUE,
    criado_por     INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    criado_em      TIMESTAMPTZ NOT NULL DEFAULT now(),
    ultima_coleta  TIMESTAMPTZ,
    ultimo_erro    TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS canais_username ON canais (lower(username));

-- ------------------------------------------------------------ ofertas (uma linha por mensagem)
CREATE TABLE IF NOT EXISTS ofertas (
    canal           TEXT NOT NULL,                -- username do canal
    msg_id          INTEGER NOT NULL,
    data            TIMESTAMPTZ NOT NULL,
    texto           TEXT NOT NULL,
    titulo          TEXT,
    titulo_busca    TEXT,                         -- título em minúsculas e sem acento, para a busca
    preco           DOUBLE PRECISION,
    preco_antigo    DOUBLE PRECISION,
    preco_parcelado DOUBLE PRECISION,             -- total no cartão, quando o post informa
    parcelas        INTEGER,
    forma_pagamento TEXT,
    cupom           TEXT,
    loja            TEXT,
    categoria       TEXT,
    link            TEXT,
    link_direto     TEXT,                         -- link da loja sem afiliado (preenchido pelo coletor)
    imagem          TEXT,
    chave           TEXT,
    PRIMARY KEY (canal, msg_id)
);
CREATE INDEX IF NOT EXISTS ofertas_data  ON ofertas (data);
CREATE INDEX IF NOT EXISTS ofertas_chave ON ofertas (chave);
CREATE INDEX IF NOT EXISTS ofertas_cat   ON ofertas (categoria);
CREATE INDEX IF NOT EXISTS ofertas_link_pendente ON ofertas (link) WHERE link_direto IS NULL;

-- ------------------------------------------------------------ resumo do histórico de preço
-- As ofertas ficam só PRAZO_OFERTAS_DIAS (60) dias na tabela de cima. Antes de apagar, a limpeza
-- (src/lib/limpeza.ts) guarda aqui o menor preço de cada produto por dia, canal e loja: poucos bytes por
-- linha, então o gráfico e o selo de "menor preço" continuam enxergando o passado.
CREATE TABLE IF NOT EXISTS historico_precos (
    chave   TEXT NOT NULL,                        -- mesma chave de produto das ofertas
    dia     DATE NOT NULL,                        -- dia no fuso de São Paulo
    canal   TEXT NOT NULL,
    loja    TEXT NOT NULL DEFAULT '',
    preco   DOUBLE PRECISION NOT NULL,            -- menor preço do dia
    vezes   INTEGER NOT NULL DEFAULT 1,           -- quantos posts entraram no resumo
    titulo  TEXT,
    PRIMARY KEY (chave, dia, canal, loja)
);
CREATE INDEX IF NOT EXISTS historico_precos_canal ON historico_precos (canal);

-- ------------------------------------------------------------ RLS
-- No Supabase, as tabelas do schema public ficam expostas na API REST (PostgREST) para quem tem a chave anon.
-- Ligar o RLS sem nenhuma política bloqueia esse acesso. O app não é afetado: ele conecta com o dono das
-- tabelas (que ignora o RLS). No Postgres local também não muda nada.
ALTER TABLE usuarios      ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessoes       ENABLE ROW LEVEL SECURITY;
ALTER TABLE dados_usuario ENABLE ROW LEVEL SECURITY;
ALTER TABLE canais        ENABLE ROW LEVEL SECURITY;
ALTER TABLE ofertas       ENABLE ROW LEVEL SECURITY;
ALTER TABLE historico_precos ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------ acessos (painel de admin)
-- Uma linha por dia + IP + conta (0 = visitante), com contadores. Guardados por 90 dias (a faxina roda no /admin).
CREATE TABLE IF NOT EXISTS acessos (
    dia          DATE NOT NULL,                   -- dia no fuso de São Paulo
    ip           TEXT NOT NULL,
    usuario_id   INTEGER NOT NULL DEFAULT 0,      -- sem FK: a linha fica mesmo se a conta for excluída
    primeiro     TIMESTAMPTZ NOT NULL DEFAULT now(),
    ultimo       TIMESTAMPTZ NOT NULL DEFAULT now(),
    visitas      INTEGER NOT NULL DEFAULT 0,      -- vezes que o site foi aberto
    requisicoes  INTEGER NOT NULL DEFAULT 0,      -- chamadas à API
    bloqueios    INTEGER NOT NULL DEFAULT 0,      -- vezes que estourou o limite por IP
    rotas        JSONB NOT NULL DEFAULT '{}',     -- {"/api/ofertas": 12, ...}
    user_agent   TEXT,
    pais         TEXT,                            -- cabeçalhos de geolocalização do Vercel
    regiao       TEXT,
    cidade       TEXT,
    origem       TEXT,                            -- site de onde veio (referrer), o primeiro do dia
    PRIMARY KEY (dia, ip, usuario_id)
);
CREATE INDEX IF NOT EXISTS acessos_ultimo ON acessos (ultimo);
ALTER TABLE acessos ENABLE ROW LEVEL SECURITY;
