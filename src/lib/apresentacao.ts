import { MOTIVOS, RESPOSTAS, type Chamada, type TipoResposta } from "../../functions/src/dominio";
import type { Tom } from "../components/Placa";

export function tomDaResposta(tipo: TipoResposta): Tom {
  switch (tipo) {
    case "disponivel":
      return "livre";
    case "ocupado":
      return "ocupado";
    case "em10":
    case "em30":
      return "espera";
    case "texto":
      return "porta";
  }
}

/** Resumo curto do desfecho de uma chamada, para o histórico. */
export function desfecho(c: Chamada): { texto: string; tom: Tom } {
  switch (c.status) {
    case "pendente":
      return { texto: "Aguardando", tom: "neutro" };
    case "vista":
      return { texto: "Visto", tom: "neutro" };
    case "respondida":
      return c.resposta
        ? { texto: c.resposta.tipo === "texto" ? "Respondeu" : RESPOSTAS[c.resposta.tipo].curto, tom: tomDaResposta(c.resposta.tipo) }
        : { texto: "Respondida", tom: "neutro" };
    case "cancelada":
      return { texto: "Cancelada", tom: "neutro" };
    case "substituida":
      return { texto: "Chamou de novo", tom: "neutro" };
    case "sem_resposta":
      return { texto: "Sem resposta", tom: "neutro" };
  }
}

export const tituloDoMotivo = (c: Pick<Chamada, "motivo">) => MOTIVOS[c.motivo].titulo;

export const EXEMPLOS: Record<keyof typeof MOTIVOS, string> = {
  conversar: "Ex.: sobre a viagem",
  cachorros: "Ex.: antes de escurecer",
  comprar: "Ex.: pão e leite",
  favor: "Ex.: me ajuda com o computador",
  disponivel: "Ex.: é rapidinho",
  urgente: "Ex.: vem agora, por favor",
};
