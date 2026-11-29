/**
 * Regras do Firestore, rodando no emulador: `npm run test:rules`.
 */
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, setDoc, updateDoc } from "firebase/firestore";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, it } from "vitest";

const FAMILIA = "familiaDeTeste1234567";
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-ta-podendo",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "familias", FAMILIA), { nomeDono: "Enzo" });
    await setDoc(doc(db, "segredos", FAMILIA), { codigoDono: "segredo-do-dono-123" });
    await setDoc(doc(db, "familias", FAMILIA, "chamadas", "c1"), { motivo: "conversar", status: "pendente" });
    await setDoc(doc(db, "familias", FAMILIA, "dispositivos", "d1"), { nome: "Mãe", token: "tok" });
  });
});

afterAll(async () => {
  await env?.cleanup();
});

const anonimo = () => env.unauthenticatedContext().firestore();

describe("quem tem o código da família", () => {
  it("lê o nome do dono", async () => {
    await assertSucceeds(getDoc(doc(anonimo(), "familias", FAMILIA)));
  });

  it("lê as chamadas", async () => {
    await assertSucceeds(getDocs(collection(anonimo(), "familias", FAMILIA, "chamadas")));
  });

  it("não escreve chamadas direto", async () => {
    await assertFails(setDoc(doc(anonimo(), "familias", FAMILIA, "chamadas", "c2"), { motivo: "urgente" }));
    await assertFails(updateDoc(doc(anonimo(), "familias", FAMILIA, "chamadas", "c1"), { status: "respondida" }));
  });

  it("não lê os aparelhos nem os tokens de push", async () => {
    await assertFails(getDoc(doc(anonimo(), "familias", FAMILIA, "dispositivos", "d1")));
    await assertFails(getDocs(collection(anonimo(), "familias", FAMILIA, "dispositivos")));
  });
});

describe("qualquer pessoa", () => {
  it("não lista as famílias para descobrir códigos", async () => {
    await assertFails(getDocs(collection(anonimo(), "familias")));
  });

  it("não lê o código do dono", async () => {
    await assertFails(getDoc(doc(anonimo(), "segredos", FAMILIA)));
  });

  it("não cria família", async () => {
    await assertFails(setDoc(doc(anonimo(), "familias", "outraFamilia12345678"), { nomeDono: "X" }));
  });
});
