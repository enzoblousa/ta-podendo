import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import * as s from "../src/servico";
import type { Aviso, Banco, Consulta, Contexto, InscricaoPush, ResultadoPush } from "../src/servico";

/** D1 de mentira sobre o SQLite nativo do Node, com o mesmo esquema da migração. */
function bancoEmMemoria(): Banco {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(readFileSync(new URL("../../migrations/0001_inicial.sql", import.meta.url), "utf8"));
  const consulta = (sql: string, args: unknown[] = []): Consulta => ({
    bind: (...valores) => consulta(sql, valores),
    first: async <T,>() => ((db.prepare(sql).get(...(args as never[])) as T | undefined) ?? null),
    all: async <T,>() => ({ results: db.prepare(sql).all(...(args as never[])) as T[] }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } }),
  });
  return {
    prepare: (sql) => consulta(sql),
    batch: async (consultas) => {
      db.exec("BEGIN");
      try {
        for (const c of consultas) await c.run();
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

const FAMILIA = "familiaDeTeste1234567";
const DONO = "codigoDoDono123456789";
const MAE = "aparelhoDaMae12345678";
const PAI = "aparelhoDoPai12345678";
const IPHONE = "iphoneDoEnzo123456789";
const MIN = 60_000;

const inscricao = (quem: string): InscricaoPush => ({
  endpoint: `https://push.exemplo/${quem}`,
  keys: { p256dh: `p256-${quem}`, auth: `auth-${quem}` },
});

let ctx: Contexto;
let relogio: number;
let enviados: { para: string; aviso: Aviso }[];
let respostaPush: ResultadoPush;
let ids: number;

beforeEach(async () => {
  relogio = 1_800_000_000_000;
  enviados = [];
  respostaPush = "ok";
  ids = 0;
  ctx = {
    db: bancoEmMemoria(),
    agora: () => relogio,
    novoId: () => `chamada-${++ids}`,
    push: async (i, aviso) => {
      enviados.push({ para: i.endpoint.split("/").pop()!, aviso });
      return respostaPush;
    },
  };
  await ctx.db
    .prepare("INSERT INTO familias (codigo, nome_dono, codigo_dono, criada_em) VALUES (?, ?, ?, ?)")
    .bind(FAMILIA, "Enzo", DONO, relogio)
    .run();
  await s.entrar(ctx, { familia: FAMILIA, dispositivo: IPHONE, dono: DONO });
  await s.salvarPush(ctx, { familia: FAMILIA, dispositivo: IPHONE, inscricao: inscricao("iphone") });
  await s.entrar(ctx, { familia: FAMILIA, dispositivo: MAE, nome: "Mãe" });
  await s.salvarPush(ctx, { familia: FAMILIA, dispositivo: MAE, inscricao: inscricao("mae") });
  await s.entrar(ctx, { familia: FAMILIA, dispositivo: PAI, nome: "Pai", dono: null });
});

const chamadas = async (dispositivo = MAE) => (await s.listar(ctx, { familia: FAMILIA, dispositivo })).chamadas;

describe("entrar", () => {
  it("diz quem é dono e quem é família", async () => {
    expect(await s.entrar(ctx, { familia: FAMILIA, dispositivo: IPHONE, dono: DONO })).toMatchObject({ papel: "dono", nome: "Enzo" });
    expect(await s.entrar(ctx, { familia: FAMILIA, dispositivo: MAE, nome: "  Mãe  " })).toMatchObject({ papel: "familia", nome: "Mãe" });
  });

  it("trata dono: null como família (o navegador manda null quando não tem código)", async () => {
    expect(await s.entrar(ctx, { familia: FAMILIA, dispositivo: PAI, nome: "Pai", dono: null })).toMatchObject({ papel: "familia" });
  });

  it("recusa link de dono errado, família inexistente e nome vazio", async () => {
    await expect(s.entrar(ctx, { familia: FAMILIA, dispositivo: PAI, dono: "outroCodigoQualquer12" })).rejects.toMatchObject({ status: 403 });
    await expect(s.entrar(ctx, { familia: "naoExisteEssaFamilia1", dispositivo: PAI, nome: "X" })).rejects.toMatchObject({ status: 404 });
    await expect(s.entrar(ctx, { familia: FAMILIA, dispositivo: PAI, nome: "   " })).rejects.toMatchObject({ status: 400 });
  });

  it("recusa inscrição de push que não é https", async () => {
    await expect(
      s.salvarPush(ctx, { familia: FAMILIA, dispositivo: MAE, inscricao: { endpoint: "http://x", keys: { p256dh: "a", auth: "b" } } }),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe("chamar e responder", () => {
  it("avisa o dono, mostra o andamento e entrega a resposta a quem chamou", async () => {
    const { id } = await s.chamar(ctx, { familia: FAMILIA, dispositivo: MAE, motivo: "comprar", texto: " pão e leite " });
    expect(enviados).toEqual([
      {
        para: "iphone",
        aviso: { titulo: "Mãe bateu na porta", corpo: "Comprar alguma coisa: pão e leite", url: `/?chamada=${id}`, tag: `chamada-${id}`, motivo: "comprar" },
      },
    ]);

    await s.marcarVista(ctx, { familia: FAMILIA, dono: DONO, chamada: id });
    expect((await chamadas())[0]).toMatchObject({ status: "vista", vistaEm: relogio });

    enviados = [];
    await s.responder(ctx, { familia: FAMILIA, dono: DONO, chamada: id, tipo: "em10" });
    expect(enviados).toEqual([{ para: "mae", aviso: expect.objectContaining({ titulo: "Enzo respondeu", corpo: "Daqui a 10 min" }) }]);
    expect((await chamadas())[0]).toMatchObject({ status: "respondida", resposta: { tipo: "em10", texto: null }, proximoLembreteEm: null });
  });

  it("não deixa responder duas vezes nem responder sem ser dono", async () => {
    const { id } = await s.chamar(ctx, { familia: FAMILIA, dispositivo: MAE, motivo: "favor" });
    await expect(s.responder(ctx, { familia: FAMILIA, dono: "chuteDeCodigo12345678", chamada: id, tipo: "ocupado" })).rejects.toMatchObject({ status: 403 });
    await expect(s.marcarVista(ctx, { familia: FAMILIA, chamada: id })).rejects.toMatchObject({ status: 403 });
    await s.responder(ctx, { familia: FAMILIA, dono: DONO, chamada: id, tipo: "ocupado" });
    await expect(s.responder(ctx, { familia: FAMILIA, dono: DONO, chamada: id, tipo: "disponivel" })).rejects.toMatchObject({ status: 409 });
  });

  it("exige texto na resposta escrita", async () => {
    const { id } = await s.chamar(ctx, { familia: FAMILIA, dispositivo: MAE, motivo: "favor" });
    await expect(s.responder(ctx, { familia: FAMILIA, dono: DONO, chamada: id, tipo: "texto", texto: " " })).rejects.toMatchObject({ status: 400 });
  });

  it("a nova chamada da mesma pessoa substitui a aberta, mas não a de outra pessoa", async () => {
    await s.chamar(ctx, { familia: FAMILIA, dispositivo: MAE, motivo: "conversar" });
    await s.chamar(ctx, { familia: FAMILIA, dispositivo: PAI, motivo: "favor" });
    relogio += 1000;
    await s.chamar(ctx, { familia: FAMILIA, dispositivo: MAE, motivo: "urgente" });
    const lista = await chamadas();
    expect(lista.map((c) => [c.deNome, c.motivo, c.status])).toEqual([
      ["Mãe", "urgente", "pendente"],
      ["Mãe", "conversar", "substituida"],
      ["Pai", "favor", "pendente"],
    ]);
  });

  it("recusa motivo inventado e aparelho que não entrou", async () => {
    await expect(s.chamar(ctx, { familia: FAMILIA, dispositivo: MAE, motivo: "pizza" })).rejects.toMatchObject({ status: 400 });
    await expect(s.chamar(ctx, { familia: FAMILIA, dispositivo: "aparelhoDesconhecido1", motivo: "favor" })).rejects.toMatchObject({ status: 409 });
  });
});

describe("listar", () => {
  it("nunca expõe o id do aparelho e marca só as minhas", async () => {
    await s.chamar(ctx, { familia: FAMILIA, dispositivo: MAE, motivo: "conversar" });
    await s.chamar(ctx, { familia: FAMILIA, dispositivo: PAI, motivo: "favor" });
    const vistaPelaMae = await chamadas(MAE);
    expect(JSON.stringify(vistaPelaMae)).not.toContain(MAE);
    expect(JSON.stringify(vistaPelaMae)).not.toContain(PAI);
    expect(vistaPelaMae.map((c) => [c.deNome, c.minha])).toEqual(
      expect.arrayContaining([
        ["Mãe", true],
        ["Pai", false],
      ]),
    );
  });
});

describe("cancelar", () => {
  it("só quem chamou cancela, e os lembretes param", async () => {
    const { id } = await s.chamar(ctx, { familia: FAMILIA, dispositivo: MAE, motivo: "favor" });
    await expect(s.cancelar(ctx, { familia: FAMILIA, dispositivo: PAI, chamada: id })).rejects.toMatchObject({ status: 403 });
    await s.cancelar(ctx, { familia: FAMILIA, dispositivo: MAE, chamada: id });
    expect((await chamadas())[0]).toMatchObject({ status: "cancelada", proximoLembreteEm: null });
    enviados = [];
    relogio += 10 * MIN;
    await s.lembretes(ctx);
    expect(enviados).toEqual([]);
  });
});

describe("lembretes", () => {
  /** Roda o cron uma vez por minuto e anota o que foi enviado. */
  async function cronPor(minutos: number) {
    const log: string[] = [];
    for (let m = 1; m <= minutos; m++) {
      enviados = [];
      relogio += MIN;
      await s.lembretes(ctx);
      for (const e of enviados) log.push(`${m}:${e.para}:${e.aviso.titulo}`);
    }
    return log;
  }

  it("normal: um lembrete aos 3 min e 'não respondeu' para quem chamou aos 6 min", async () => {
    await s.chamar(ctx, { familia: FAMILIA, dispositivo: MAE, motivo: "conversar" });
    expect(await cronPor(10)).toEqual(["3:iphone:De novo: Mãe bateu na porta", "6:mae:Enzo não respondeu"]);
    expect((await chamadas())[0].status).toBe("sem_resposta");
  });

  it("urgente: reenvia a cada minuto 5 vezes", async () => {
    await s.chamar(ctx, { familia: FAMILIA, dispositivo: MAE, motivo: "urgente" });
    const log = await cronPor(8);
    expect(log.filter((l) => l.includes(":iphone:"))).toHaveLength(5);
    expect(log.at(-1)).toBe("6:mae:Enzo não respondeu");
  });

  it("para de lembrar quando o dono responde", async () => {
    const { id } = await s.chamar(ctx, { familia: FAMILIA, dispositivo: MAE, motivo: "urgente" });
    await cronPor(2);
    await s.responder(ctx, { familia: FAMILIA, dono: DONO, chamada: id, tipo: "disponivel" });
    expect(await cronPor(5)).toEqual([]);
  });

  it("apaga a inscrição quando o navegador diz que ela expirou", async () => {
    respostaPush = "expirada";
    await s.chamar(ctx, { familia: FAMILIA, dispositivo: MAE, motivo: "favor" });
    respostaPush = "ok";
    enviados = [];
    await s.chamar(ctx, { familia: FAMILIA, dispositivo: MAE, motivo: "conversar" });
    expect(enviados).toEqual([]);
  });

  it("apaga chamadas com mais de 24 horas", async () => {
    await s.chamar(ctx, { familia: FAMILIA, dispositivo: MAE, motivo: "favor" });
    relogio += 25 * 60 * MIN;
    await s.lembretes(ctx);
    expect(await chamadas()).toEqual([]);
  });
});
