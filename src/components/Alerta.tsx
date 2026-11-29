import { useState } from "react";
import { LIMITE_TEXTO, RESPOSTAS, STATUS_ABERTOS, type Chamada, type TipoResposta } from "../../functions/src/dominio";
import { mensagemDeErro } from "../lib/api";
import { desfecho, tituloDoMotivo } from "../lib/apresentacao";
import { haQuanto } from "../lib/tempo";
import { Ilustracao } from "./Ilustracao";
import { Placa } from "./Placa";

const RAPIDAS: { tipo: Exclude<TipoResposta, "texto">; classe: string }[] = [
  { tipo: "disponivel", classe: "botao--livre" },
  { tipo: "ocupado", classe: "botao--ocupado" },
  { tipo: "em10", classe: "botao--espera" },
  { tipo: "em30", classe: "botao--espera" },
];

/** Tela cheia que o dono vê ao abrir uma chamada. */
export function Alerta({
  chamada,
  agora,
  onResponder,
  onFechar,
}: {
  chamada: Chamada;
  agora: number;
  onResponder: (tipo: TipoResposta, texto: string | null) => Promise<unknown>;
  onFechar: () => void;
}) {
  const [escrevendo, setEscrevendo] = useState(false);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState<TipoResposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const urgente = chamada.motivo === "urgente";
  const aberta = STATUS_ABERTOS.includes(chamada.status);

  async function responder(tipo: TipoResposta) {
    setEnviando(tipo);
    setErro(null);
    try {
      await onResponder(tipo, texto.trim() || null);
      onFechar();
    } catch (e) {
      setErro(mensagemDeErro(e));
      setEnviando(null);
    }
  }

  return (
    <div className={`alerta ${urgente ? "alerta--urgente" : ""}`} role="dialog" aria-modal="true" aria-labelledby="alerta-titulo">
      <div className="alerta__topo">
        <button type="button" className="botao botao--no-escuro" onClick={onFechar}>
          {aberta ? "Responder depois" : "Fechar"}
        </button>
      </div>

      <Placa tom={urgente ? "urgente" : "neutro"} balanca className="alerta__placa">
        <Ilustracao nome={chamada.motivo} className="placa__desenho placa__desenho--grande" />
        <h1 className="placa__titulo placa__titulo--grande" id="alerta-titulo">
          {tituloDoMotivo(chamada)}
        </h1>
        {chamada.texto && <p className="placa__citacao">{chamada.texto}</p>}
        <p className="placa__quem">
          {chamada.deNome}, {haQuanto(chamada.criadaEm, agora)}
        </p>
      </Placa>

      {aberta ? (
        <div className="alerta__respostas">
          {escrevendo && (
            <label className="campo campo--no-escuro">
              <span className="campo__rotulo">Mensagem para {chamada.deNome}</span>
              <textarea
                className="campo__entrada campo__entrada--texto"
                rows={2}
                maxLength={LIMITE_TEXTO}
                autoFocus
                placeholder="Ex.: termino a reunião e desço"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
              />
            </label>
          )}

          <div className="grade-respostas">
            {RAPIDAS.map(({ tipo, classe }) => (
              <button
                key={tipo}
                type="button"
                className={`botao ${classe}`}
                disabled={enviando !== null}
                onClick={() => responder(tipo)}
              >
                {enviando === tipo ? "Enviando…" : RESPOSTAS[tipo].titulo}
              </button>
            ))}
          </div>

          {escrevendo ? (
            <button
              type="button"
              className="botao botao--no-escuro"
              disabled={enviando !== null || !texto.trim()}
              onClick={() => responder("texto")}
            >
              {enviando === "texto" ? "Enviando…" : "Enviar só a mensagem"}
            </button>
          ) : (
            <button type="button" className="botao botao--no-escuro" onClick={() => setEscrevendo(true)}>
              Escrever uma mensagem
            </button>
          )}

          {erro && (
            <p className="erro erro--no-escuro" role="alert">
              {erro}
            </p>
          )}
        </div>
      ) : (
        <p className="alerta__encerrada" role="status">
          {chamada.status === "cancelada"
            ? `${chamada.deNome} cancelou: já resolveu.`
            : `Essa chamada já foi encerrada: ${desfecho(chamada).texto.toLowerCase()}.`}
        </p>
      )}
    </div>
  );
}
