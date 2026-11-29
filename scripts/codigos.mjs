#!/usr/bin/env node
/**
 * Cria e troca os códigos de acesso do Tá Podendo? no D1.
 *
 *   npm run codigos -- criar --nome Enzo --url https://ta-podendo.SEU-USUARIO.workers.dev
 *   npm run codigos -- trocar-familia --familia CODIGO_ATUAL --url …
 *   npm run codigos -- trocar-dono --familia CODIGO --url …
 *
 * Por padrão mexe no banco de produção (--remote). Use --local para o banco do `wrangler dev`.
 */
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    nome: { type: "string" },
    familia: { type: "string" },
    url: { type: "string", default: "http://localhost:5173" },
    local: { type: "boolean", default: false },
  },
});

const CODIGO = /^[A-Za-z0-9_-]{16,64}$/;
const codigo = () => randomBytes(16).toString("base64url");
const texto = (v) => `'${String(v).replace(/'/g, "''")}'`;

function sql(comando) {
  const saida = execFileSync(
    "npx",
    ["wrangler", "d1", "execute", "ta-podendo", values.local ? "--local" : "--remote", "--json", "--command", comando],
    { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
  );
  return JSON.parse(saida).flatMap((r) => r.results ?? []);
}

const base = values.url.replace(/\/$/, "");
function links(familia, dono) {
  console.log(`\nLink da família (mande para todo mundo):\n  ${base}/?f=${familia}`);
  if (dono) console.log(`\nSeu link de dono (só no seu celular, não compartilhe):\n  ${base}/?f=${familia}&d=${dono}`);
  console.log("");
}

function exigirFamilia() {
  if (!values.familia || !CODIGO.test(values.familia)) throw new Error("Informe --familia CODIGO.");
  const [linha] = sql(`SELECT codigo, nome_dono, codigo_dono FROM familias WHERE codigo = ${texto(values.familia)}`);
  if (!linha) throw new Error(`Família ${values.familia} não existe.`);
  return linha;
}

const comandos = {
  criar() {
    if (!values.nome) throw new Error("Informe --nome (o nome que a família vai ver, ex.: Enzo).");
    const familia = codigo();
    const dono = codigo();
    sql(
      `INSERT INTO familias (codigo, nome_dono, codigo_dono, criada_em) VALUES (${texto(familia)}, ${texto(values.nome)}, ${texto(dono)}, ${Date.now()})`,
    );
    console.log(`Família criada para ${values.nome}.`);
    links(familia, dono);
  },

  /** Novo código da família. Todo mundo, você inclusive, precisa abrir o link novo. */
  "trocar-familia"() {
    const antiga = exigirFamilia();
    const nova = codigo();
    sql(
      `INSERT INTO familias (codigo, nome_dono, codigo_dono, criada_em) VALUES (${texto(nova)}, ${texto(antiga.nome_dono)}, ${texto(antiga.codigo_dono)}, ${Date.now()});
       DELETE FROM chamadas WHERE familia = ${texto(antiga.codigo)};
       DELETE FROM dispositivos WHERE familia = ${texto(antiga.codigo)};
       DELETE FROM familias WHERE codigo = ${texto(antiga.codigo)};`,
    );
    console.log("Código da família trocado. O link antigo parou de funcionar e o histórico foi apagado.");
    links(nova, antiga.codigo_dono);
  },

  /** Novo código de dono. Os aparelhos de dono antigos deixam de receber chamadas. */
  "trocar-dono"() {
    const familia = exigirFamilia();
    const dono = codigo();
    sql(
      `UPDATE familias SET codigo_dono = ${texto(dono)} WHERE codigo = ${texto(familia.codigo)};
       DELETE FROM dispositivos WHERE familia = ${texto(familia.codigo)} AND papel = 'dono';`,
    );
    console.log("Código de dono trocado. Os aparelhos de dono antigos foram desconectados.");
    links(familia.codigo, dono);
  },
};

const comando = comandos[positionals[0]];
if (!comando) {
  console.error("Uso: npm run codigos -- <criar | trocar-familia | trocar-dono> [opções]\nVeja o topo de scripts/codigos.mjs.");
  process.exit(1);
}
try {
  comando();
} catch (erro) {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(1);
}
