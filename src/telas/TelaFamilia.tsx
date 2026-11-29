import { useState } from "react";
import {
  LIMITE_TEXTO,
  LISTA_MOTIVOS,
  MOTIVOS,
  RESPOSTAS,
  STATUS_ABERTOS,
  type Chamada,
  type Motivo,
} from "../../shared/dominio";
import type { Sessao } from "../App";
import { AvisoNotificacoes } from "../components/AvisoNotificacoes";
import { Historico } from "../components/Historico";
import { Ilustracao } from "../components/Ilustracao";
import { Placa, type Tom } from "../components/Placa";
import { api, mensagemDeErro } from "../lib/api";
import { EXEMPLOS, tomDaResposta } from "../lib/apresentacao";
import { useChamadas, useRelogio } from "../lib/dados";
import { hora } from "../lib/tempo";

/** Uma chamada encerrada continua na tela por este tempo, para a pessoa ver a resposta. */
const MOSTRAR_ENCERRADA_MS = 15 * 60_000;

/** Motivos que ocupam a linha toda: a pergunta genérica e o urgente. */
const LARGOS: Motivo[] = ["disponivel", "urgente"];

export function TelaFamilia({
  sessao,
  onTrocarNome,
  onSair,
}: {
  sessao: Sessao;
  onTrocarNome: () => void;
  onSair: () => void;
}) {
  const { id, nomeDono } = sessao;
  const { chamadas, erro, atualizar } = useChamadas(id);
  const agora = useRelogio();
  const [escolhido, setEscolhido] = useState<Motivo | null>(null);
  const [dispensada, setDispensada] = useState<string | null>(null);

  const minha = chamadas?.find((c) => c.minha && c.status !== "substituida");
  const acompanhar =
    minha &&
    minha.id !== dispensada &&
    minha.status !== "cancelada" &&
    (STATUS_ABERTOS.includes(minha.status) || agora - (minha.respondidaEm ?? minha.criadaEm) < MOSTRAR_ENCERRADA_MS)
      ? minha
      : null;

  return (
    <main className="pagina">
      <AvisoNotificacoes id={id} papel="familia" nomeDono={nomeDono} />

      {acompanhar ? (
        <Acompanhamento
          chamada={acompanhar}
          nomeDono={nomeDono}
          onCancelar={async () => {
            await api.cancelar(id, acompanhar.id);
            await atualizar();
          }}
          onFechar={() => setDispensada(acompanhar.id)}
        />
      ) : escolhido ? (
        <Compor
          motivo={escolhido}
          nomeDono={nomeDono}
          onVoltar={() => setEscolhido(null)}
          onEnviar={async (texto) => {
            await api.chamar(id, escolhido, texto);
            await atualizar();
            setEscolhido(null);
          }}
        />
      ) : (
        <>
          <h1 className="titulo">Bater na porta do {nomeDono}</h1>
          <p className="texto">Escolha o motivo. O {nomeDono} recebe no celular e responde.</p>
          <ul className="motivos">
            {LISTA_MOTIVOS.map((m) => (
              <li key={m} className={LARGOS.includes(m) ? "motivos__item motivos__item--largo" : "motivos__item"}>
                <button
                  type="button"
                  className={`almofada ${LARGOS.includes(m) ? "almofada--larga" : ""} ${m === "urgente" ? "almofada--urgente" : ""}`}
                  onClick={() => setEscolhido(m)}
                >
                  <Ilustracao nome={m} className="almofada__desenho" />
                  <span className="almofada__titulo">{MOTIVOS[m].titulo}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {chamadas && <Historico chamadas={chamadas.filter((c) => c.minha)} mostrarQuem={false} />}

      <footer className="rodape">
        <p>Você entrou como {id.nome}.</p>
        <button type="button" className="botao botao--discreto" onClick={onTrocarNome}>
          Trocar nome
        </button>
        <button type="button" className="botao botao--discreto" onClick={onSair}>
          Sair da família
        </button>
      </footer>
    </main>
  );
}

function Compor({
  motivo,
  nomeDono,
  onVoltar,
  onEnviar,
}: {
  motivo: Motivo;
  nomeDono: string;
  onVoltar: () => void;
  onEnviar: (texto: string | null) => Promise<void>;
}) {
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const urgente = motivo === "urgente";

  return (
    <form
      className="compor"
      onSubmit={async (e) => {
        e.preventDefault();
        setEnviando(true);
        setErro(null);
        try {
          await onEnviar(texto.trim() || null);
        } catch (err) {
          setErro(mensagemDeErro(err));
          setEnviando(false);
        }
      }}
    >
      <Placa tom={urgente ? "urgente" : "porta"}>
        <Ilustracao nome={motivo} className="placa__desenho" />
        <h1 className="placa__titulo">{MOTIVOS[motivo].titulo}</h1>
      </Placa>

      <label className="campo">
        <span className="campo__rotulo">Quer explicar? É opcional.</span>
        <textarea
          className="campo__entrada campo__entrada--texto"
          rows={2}
          maxLength={LIMITE_TEXTO}
          placeholder={EXEMPLOS[motivo]}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      </label>
      {urgente && (
        <p className="texto texto--pequeno">
          Na chamada urgente, o celular do {nomeDono} toca de novo a cada minuto, até 5 vezes.
        </p>
      )}
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      <div className="acoes">
        <button className={`botao ${urgente ? "botao--urgente" : "botao--principal"}`} type="submit" disabled={enviando}>
          {enviando ? "Batendo…" : "Bater na porta"}
        </button>
        <button className="botao botao--discreto" type="button" onClick={onVoltar} disabled={enviando}>
          Voltar
        </button>
      </div>
    </form>
  );
}

function Acompanhamento({
  chamada,
  nomeDono,
  onCancelar,
  onFechar,
}: {
  chamada: Chamada;
  nomeDono: string;
  onCancelar: () => Promise<unknown>;
  onFechar: () => void;
}) {
  const [cancelando, setCancelando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const aberta = STATUS_ABERTOS.includes(chamada.status);
  const resposta = chamada.status === "respondida" ? chamada.resposta : null;

  let tom: Tom = "porta";
  let titulo = "Você bateu na porta";
  let detalhe: string | null = `Esperando o ${nomeDono} ver.`;
  if (chamada.status === "vista") {
    titulo = `O ${nomeDono} viu`;
    detalhe = "Esperando a resposta.";
  } else if (resposta) {
    tom = tomDaResposta(resposta.tipo);
    titulo = resposta.tipo === "texto" ? `${nomeDono} respondeu` : RESPOSTAS[resposta.tipo].titulo;
    detalhe = resposta.texto;
  } else if (chamada.status === "sem_resposta") {
    tom = "neutro";
    titulo = `O ${nomeDono} não respondeu`;
    detalhe = "Provavelmente está ocupado. Tente mais tarde.";
  }

  return (
    <section className="acompanhamento" aria-live="polite">
      <Placa tom={tom} balanca={!aberta} key={chamada.status}>
        <Ilustracao nome={chamada.motivo} className="placa__desenho" />
        <h1 className="placa__titulo">{titulo}</h1>
        {detalhe && <p className="placa__texto">{detalhe}</p>}
      </Placa>

      <ol className="linha-do-tempo">
        <li className="linha-do-tempo__passo linha-do-tempo__passo--feito">
          <span>Enviado</span>
          <span>{hora(chamada.criadaEm)}</span>
        </li>
        <li className={`linha-do-tempo__passo ${chamada.vistaEm ? "linha-do-tempo__passo--feito" : ""}`}>
          <span>Visto</span>
          <span>{chamada.vistaEm ? hora(chamada.vistaEm) : ""}</span>
        </li>
        <li className={`linha-do-tempo__passo ${chamada.respondidaEm ? "linha-do-tempo__passo--feito" : ""}`}>
          <span>Resposta</span>
          <span>{chamada.respondidaEm ? hora(chamada.respondidaEm) : ""}</span>
        </li>
      </ol>

      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      <div className="acoes">
        {aberta ? (
          <button
            type="button"
            className="botao botao--secundario"
            disabled={cancelando}
            onClick={async () => {
              setCancelando(true);
              setErro(null);
              try {
                await onCancelar();
              } catch (e) {
                setErro(mensagemDeErro(e));
                setCancelando(false);
              }
            }}
          >
            {cancelando ? "Cancelando…" : "Deixa, já resolvi"}
          </button>
        ) : (
          <button type="button" className="botao botao--principal" onClick={onFechar}>
            Fechar
          </button>
        )}
      </div>
    </section>
  );
}
