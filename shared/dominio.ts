/**
 * Domínio compartilhado entre o app (src/) e o Worker (worker/).
 * Nada aqui depende de plataforma: são só tipos, constantes e regras puras.
 */

export const MOTIVOS = {
  conversar: { titulo: "Quero conversar" },
  cachorros: { titulo: "Passear com os cachorros" },
  comprar: { titulo: "Comprar alguma coisa" },
  favor: { titulo: "Fazer um favor" },
  disponivel: { titulo: "Está disponível?" },
  urgente: { titulo: "Urgente" },
} as const;

export type Motivo = keyof typeof MOTIVOS;
export const LISTA_MOTIVOS = Object.keys(MOTIVOS) as Motivo[];

export const RESPOSTAS = {
  disponivel: { titulo: "Estou disponível", curto: "Disponível" },
  ocupado: { titulo: "Estou ocupado", curto: "Ocupado" },
  em10: { titulo: "Daqui a 10 min", curto: "Daqui a 10 min" },
  em30: { titulo: "Daqui a 30 min", curto: "Daqui a 30 min" },
  texto: { titulo: "Escrever resposta", curto: "Respondeu" },
} as const;

export type TipoResposta = keyof typeof RESPOSTAS;
export const LISTA_RESPOSTAS = Object.keys(RESPOSTAS) as TipoResposta[];

export type StatusChamada =
  | "pendente"
  | "vista"
  | "respondida"
  | "cancelada"
  | "substituida"
  | "sem_resposta";

export const STATUS_ABERTOS: StatusChamada[] = ["pendente", "vista"];

/** Chamada como o app recebe da API. */
export interface Chamada {
  id: string;
  deNome: string;
  /** true quando foi este aparelho que chamou. O id do aparelho nunca sai do servidor. */
  minha: boolean;
  motivo: Motivo;
  texto: string | null;
  status: StatusChamada;
  resposta: { tipo: TipoResposta; texto: string | null } | null;
  lembretesEnviados: number;
  /** Datas em milissegundos (epoch). */
  criadaEm: number;
  vistaEm: number | null;
  respondidaEm: number | null;
  proximoLembreteEm: number | null;
}

/** Chamada como fica guardada no servidor. */
export interface ChamadaGuardada extends Omit<Chamada, "minha"> {
  familia: string;
  deDispositivo: string;
}

export const LIMITE_TEXTO = 140;
export const LIMITE_NOME = 30;
export const HISTORICO_MS = 24 * 60 * 60 * 1000;

const MINUTO = 60 * 1000;

/** Regras de lembrete. Normal: 1 lembrete em 3 min, depois "sem resposta". Urgente: reenvia a cada 1 min, 5 vezes. */
export const REGRAS_LEMBRETE = {
  normal: { intervaloMs: 3 * MINUTO, maxLembretes: 1 },
  urgente: { intervaloMs: 1 * MINUTO, maxLembretes: 5 },
} as const;

export function regraDo(motivo: Motivo) {
  return motivo === "urgente" ? REGRAS_LEMBRETE.urgente : REGRAS_LEMBRETE.normal;
}

export function primeiroLembreteEm(motivo: Motivo, agora: number): number {
  return agora + regraDo(motivo).intervaloMs;
}

export type PassoLembrete =
  | { acao: "aguardar" }
  | { acao: "lembrar"; lembretesEnviados: number; proximoLembreteEm: number }
  | { acao: "desistir" };

/** Decide o que fazer com uma chamada aberta quando a rotina de lembretes roda. */
export function proximoPasso(
  chamada: Pick<Chamada, "motivo" | "status" | "lembretesEnviados" | "proximoLembreteEm">,
  agora: number,
): PassoLembrete {
  if (!STATUS_ABERTOS.includes(chamada.status)) return { acao: "aguardar" };
  if (chamada.proximoLembreteEm === null || chamada.proximoLembreteEm > agora) {
    return { acao: "aguardar" };
  }
  const regra = regraDo(chamada.motivo);
  if (chamada.lembretesEnviados >= regra.maxLembretes) return { acao: "desistir" };
  return {
    acao: "lembrar",
    lembretesEnviados: chamada.lembretesEnviados + 1,
    proximoLembreteEm: agora + regra.intervaloMs,
  };
}

export function ehMotivo(valor: unknown): valor is Motivo {
  return typeof valor === "string" && valor in MOTIVOS;
}

export function ehTipoResposta(valor: unknown): valor is TipoResposta {
  return typeof valor === "string" && valor in RESPOSTAS;
}

/** Normaliza texto livre: tira espaços extras, corta no limite e transforma vazio em null. */
export function limparTexto(valor: unknown, limite: number): string | null {
  if (typeof valor !== "string") return null;
  const limpo = valor.replace(/\s+/g, " ").trim().slice(0, limite);
  return limpo.length > 0 ? limpo : null;
}

/** Texto da notificação que o dono recebe. */
export function notificacaoParaDono(c: Pick<Chamada, "deNome" | "motivo" | "texto">, lembrete: number) {
  const prefixo = lembrete > 0 ? "De novo: " : "";
  return {
    titulo: `${prefixo}${c.deNome} bateu na porta`,
    corpo: c.texto ? `${MOTIVOS[c.motivo].titulo}: ${c.texto}` : MOTIVOS[c.motivo].titulo,
  };
}

/** Texto da notificação que quem chamou recebe. */
export function notificacaoParaFamilia(
  nomeDono: string,
  evento: { tipo: "resposta"; resposta: TipoResposta; texto: string | null } | { tipo: "sem_resposta" },
) {
  if (evento.tipo === "sem_resposta") {
    return { titulo: `${nomeDono} não respondeu`, corpo: "Provavelmente está ocupado. Tente mais tarde." };
  }
  const base = RESPOSTAS[evento.resposta].titulo;
  const corpo = evento.resposta === "texto" ? (evento.texto ?? "") : evento.texto ? `${base}. ${evento.texto}` : base;
  return { titulo: `${nomeDono} respondeu`, corpo };
}
