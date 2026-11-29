-- Tá Podendo?: esquema inicial do D1.
-- Datas em milissegundos desde 1970 (Date.now()).

CREATE TABLE familias (
  codigo        TEXT PRIMARY KEY,           -- vai no link da família (?f=)
  nome_dono     TEXT NOT NULL,              -- quem recebe as chamadas
  codigo_dono   TEXT NOT NULL,              -- vai só no link de dono (&d=)
  criada_em     INTEGER NOT NULL
);

CREATE TABLE dispositivos (
  id            TEXT NOT NULL,              -- gerado no aparelho, guardado no localStorage
  familia       TEXT NOT NULL REFERENCES familias(codigo) ON DELETE CASCADE,
  nome          TEXT NOT NULL,
  papel         TEXT NOT NULL CHECK (papel IN ('familia', 'dono')),
  push          TEXT,                       -- PushSubscription em JSON, ou NULL
  atualizado_em INTEGER NOT NULL,
  PRIMARY KEY (familia, id)
);

CREATE INDEX dispositivos_por_papel ON dispositivos (familia, papel);

CREATE TABLE chamadas (
  id                  TEXT PRIMARY KEY,
  familia             TEXT NOT NULL REFERENCES familias(codigo) ON DELETE CASCADE,
  de_dispositivo      TEXT NOT NULL,
  de_nome             TEXT NOT NULL,
  motivo              TEXT NOT NULL,
  texto               TEXT,
  status              TEXT NOT NULL,
  resposta_tipo       TEXT,
  resposta_texto      TEXT,
  lembretes_enviados  INTEGER NOT NULL DEFAULT 0,
  criada_em           INTEGER NOT NULL,
  vista_em            INTEGER,
  respondida_em       INTEGER,
  proximo_lembrete_em INTEGER
);

CREATE INDEX chamadas_por_familia ON chamadas (familia, criada_em DESC);
CREATE INDEX chamadas_abertas_por_dispositivo ON chamadas (familia, de_dispositivo, status);
CREATE INDEX chamadas_lembrete ON chamadas (status, proximo_lembrete_em);
