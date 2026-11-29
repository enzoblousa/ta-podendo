import { describe, expect, it } from "vitest";
import {
  limparTexto,
  notificacaoParaDono,
  notificacaoParaFamilia,
  primeiroLembreteEm,
  proximoPasso,
  type Chamada,
} from "../src/dominio.js";

const MIN = 60_000;
const T0 = 1_800_000_000_000;

type Estado = Pick<Chamada, "motivo" | "status" | "lembretesEnviados" | "proximoLembreteEm">;

/** Simula a rotina de lembretes rodando a cada minuto até a chamada encerrar. */
function simular(motivo: Chamada["motivo"], minutos: number) {
  let c: Estado = { motivo, status: "pendente", lembretesEnviados: 0, proximoLembreteEm: primeiroLembreteEm(motivo, T0) };
  const eventos: string[] = [];
  for (let m = 1; m <= minutos; m++) {
    const agora = T0 + m * MIN;
    const p = proximoPasso(c, agora);
    if (p.acao === "lembrar") {
      c = { ...c, lembretesEnviados: p.lembretesEnviados, proximoLembreteEm: p.proximoLembreteEm };
      eventos.push(`${m}:lembrete${p.lembretesEnviados}`);
    } else if (p.acao === "desistir") {
      c = { ...c, status: "sem_resposta", proximoLembreteEm: null };
      eventos.push(`${m}:sem_resposta`);
    }
  }
  return eventos;
}

describe("lembretes", () => {
  it("chamada normal: 1 lembrete aos 3 min e encerra aos 6 min", () => {
    expect(simular("conversar", 20)).toEqual(["3:lembrete1", "6:sem_resposta"]);
  });

  it("urgente: reenvia a cada minuto 5 vezes e encerra no minuto seguinte", () => {
    expect(simular("urgente", 20)).toEqual([
      "1:lembrete1",
      "2:lembrete2",
      "3:lembrete3",
      "4:lembrete4",
      "5:lembrete5",
      "6:sem_resposta",
    ]);
  });

  it("não faz nada com chamada respondida, cancelada ou substituída", () => {
    for (const status of ["respondida", "cancelada", "substituida", "sem_resposta"] as const) {
      expect(
        proximoPasso({ motivo: "urgente", status, lembretesEnviados: 0, proximoLembreteEm: T0 }, T0 + MIN),
      ).toEqual({ acao: "aguardar" });
    }
  });

  it("continua lembrando depois que o dono só abriu a chamada", () => {
    const p = proximoPasso({ motivo: "favor", status: "vista", lembretesEnviados: 0, proximoLembreteEm: T0 }, T0);
    expect(p.acao).toBe("lembrar");
  });

  it("espera enquanto o horário do lembrete não chegou", () => {
    const p = proximoPasso({ motivo: "favor", status: "pendente", lembretesEnviados: 0, proximoLembreteEm: T0 + 1 }, T0);
    expect(p).toEqual({ acao: "aguardar" });
  });
});

describe("limparTexto", () => {
  it("tira espaços extras e transforma vazio em null", () => {
    expect(limparTexto("  pão   e leite \n", 140)).toBe("pão e leite");
    expect(limparTexto("   ", 140)).toBeNull();
    expect(limparTexto(42, 140)).toBeNull();
  });

  it("corta no limite", () => {
    expect(limparTexto("a".repeat(200), 140)).toHaveLength(140);
  });
});

describe("textos das notificações", () => {
  it("mostra quem chamou e o motivo com o texto livre", () => {
    expect(notificacaoParaDono({ deNome: "Mãe", motivo: "comprar", texto: "pão e leite" }, 0)).toEqual({
      titulo: "Mãe bateu na porta",
      corpo: "Comprar alguma coisa: pão e leite",
    });
  });

  it("marca os lembretes", () => {
    expect(notificacaoParaDono({ deNome: "Pai", motivo: "urgente", texto: null }, 2).titulo).toBe(
      "De novo: Pai bateu na porta",
    );
  });

  it("avisa a família da resposta e da falta dela", () => {
    expect(notificacaoParaFamilia("Enzo", { tipo: "resposta", resposta: "em10", texto: null })).toEqual({
      titulo: "Enzo respondeu",
      corpo: "Daqui a 10 min",
    });
    expect(notificacaoParaFamilia("Enzo", { tipo: "resposta", resposta: "texto", texto: "já desço" })).toEqual({
      titulo: "Enzo respondeu",
      corpo: "já desço",
    });
    expect(notificacaoParaFamilia("Enzo", { tipo: "resposta", resposta: "ocupado", texto: "em reunião" }).corpo).toBe(
      "Estou ocupado. em reunião",
    );
    expect(notificacaoParaFamilia("Enzo", { tipo: "sem_resposta" }).titulo).toBe("Enzo não respondeu");
  });
});
