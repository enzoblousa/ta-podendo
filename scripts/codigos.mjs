#!/usr/bin/env node
/**
 * Cria e troca os códigos de acesso do Tá Podendo?.
 *
 *   npm run codigos -- criar --nome Enzo --url https://SEU-PROJETO.web.app
 *   npm run codigos -- trocar-familia --familia CODIGO_ATUAL --url https://SEU-PROJETO.web.app
 *   npm run codigos -- trocar-dono --familia CODIGO --url https://SEU-PROJETO.web.app
 *
 * Credenciais: usa as Application Default Credentials do Google
 * (`gcloud auth application-default login` ou GOOGLE_APPLICATION_CREDENTIALS=arquivo.json).
 * Projeto: --projeto ID, ou o padrão do .firebaserc.
 * Para testar nos emuladores: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm run codigos -- criar ...
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    nome: { type: "string" },
    familia: { type: "string" },
    url: { type: "string", default: "https://SEU-PROJETO.web.app" },
    projeto: { type: "string" },
  },
});

const comando = positionals[0];
const codigo = () => randomBytes(16).toString("base64url");

function projetoPadrao() {
  try {
    return JSON.parse(readFileSync(new URL("../.firebaserc", import.meta.url), "utf8")).projects.default;
  } catch {
    return undefined;
  }
}

const projectId = values.projeto ?? process.env.GCLOUD_PROJECT ?? projetoPadrao();
if (!projectId || projectId === "SEU-PROJETO-ID") {
  console.error("Defina o projeto com --projeto ID ou no .firebaserc.");
  process.exit(1);
}
initializeApp({ projectId });
const db = getFirestore();

const base = values.url.replace(/\/$/, "");
const links = (familia, dono) => {
  console.log(`\nLink da família (mande para todo mundo):\n  ${base}/?f=${familia}`);
  if (dono) console.log(`\nSeu link de dono (só no seu celular, não compartilhe):\n  ${base}/?f=${familia}&d=${dono}`);
  console.log("");
};

async function exigirFamilia(familia) {
  if (!familia) throw new Error("Informe --familia CODIGO.");
  const snap = await db.collection("familias").doc(familia).get();
  if (!snap.exists) throw new Error(`Família ${familia} não existe.`);
  return snap;
}

async function criar() {
  if (!values.nome) throw new Error("Informe --nome (o nome que a família vai ver, ex.: Enzo).");
  const familia = codigo();
  const dono = codigo();
  await db.collection("familias").doc(familia).set({ nomeDono: values.nome });
  await db.collection("segredos").doc(familia).set({ codigoDono: dono });
  console.log(`Família criada para ${values.nome}.`);
  links(familia, dono);
}

/** Novo código da família. Todo mundo, você inclusive, precisa abrir o link novo. */
async function trocarFamilia() {
  const antiga = await exigirFamilia(values.familia);
  const segredo = await db.collection("segredos").doc(values.familia).get();
  const familia = codigo();
  await db.collection("familias").doc(familia).set(antiga.data());
  await db.collection("segredos").doc(familia).set(segredo.data() ?? { codigoDono: codigo() });
  await db.recursiveDelete(antiga.ref);
  await db.collection("segredos").doc(values.familia).delete();
  console.log("Código da família trocado. O link antigo parou de funcionar e o histórico foi apagado.");
  links(familia, segredo.get("codigoDono"));
}

/** Novo código de dono. Os aparelhos de dono antigos deixam de receber chamadas. */
async function trocarDono() {
  const familiaSnap = await exigirFamilia(values.familia);
  const dono = codigo();
  await db.collection("segredos").doc(values.familia).set({ codigoDono: dono });
  const antigos = await familiaSnap.ref.collection("dispositivos").where("papel", "==", "dono").get();
  await Promise.all(antigos.docs.map((d) => d.ref.delete()));
  console.log(`Código de dono trocado. ${antigos.size} aparelho(s) de dono desconectado(s).`);
  links(values.familia, dono);
}

const comandos = { criar, "trocar-familia": trocarFamilia, "trocar-dono": trocarDono };

if (!comandos[comando]) {
  console.error("Uso: npm run codigos -- <criar | trocar-familia | trocar-dono> [opções]\nVeja o topo de scripts/codigos.mjs.");
  process.exit(1);
}

try {
  await comandos[comando]();
} catch (erro) {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(1);
}
