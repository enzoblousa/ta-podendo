import { useEffect, useState } from "react";
import type { Identidade } from "../lib/identidade";
import { mensagemDeErro } from "../lib/api";
import { ativarPush, ehIphone, estadoPush, type EstadoPush } from "../lib/push";

const CHAVE_FOCO = "ta-podendo:dica-foco-vista";

export function AvisoNotificacoes({ id, papel, nomeDono }: { id: Identidade; papel: "familia" | "dono"; nomeDono: string }) {
  const [estado, setEstado] = useState<EstadoPush | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [focoVisto, setFocoVisto] = useState(() => {
    try {
      return localStorage.getItem(CHAVE_FOCO) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    estadoPush().then(setEstado);
  }, []);

  const para = papel === "dono" ? "receber as chamadas" : `saber quando o ${nomeDono} responder`;

  if (estado === null) return null;

  if (estado === "precisa-instalar") return <AjudaIphone para={para} link={linkDe(id)} />;

  if (estado === "sem-suporte") {
    return (
      <aside className="aviso">
        <p>Este navegador não recebe notificações. No Android, abra pelo Chrome. No iPhone, instale o app na Tela de Início.</p>
      </aside>
    );
  }

  if (estado === "negado") {
    return (
      <aside className="aviso aviso--alerta">
        <p>
          As notificações estão bloqueadas, então você não vai {para}.{" "}
          {ehIphone
            ? "Libere em Ajustes > Notificações > Tá Podendo?."
            : "Libere em Configurações > Apps > Chrome > Notificações, ou no cadeado ao lado do endereço."}
        </p>
      </aside>
    );
  }

  if (estado === "perguntar") {
    return (
      <aside className="aviso">
        <p>Ative as notificações para {para}.</p>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <button
          className="botao botao--principal"
          type="button"
          onClick={async () => {
            setErro(null);
            try {
              setEstado(await ativarPush(id));
            } catch (e) {
              setErro(mensagemDeErro(e));
            }
          }}
        >
          Ativar notificações
        </button>
      </aside>
    );
  }

  // Ativo. Para o dono no iPhone, uma dica única sobre o modo Foco.
  if (papel === "dono" && ehIphone && !focoVisto) {
    return (
      <aside className="aviso">
        <p>
          Usa um modo Foco enquanto trabalha? Libere o Tá Podendo? em Ajustes &gt; Foco &gt; seu foco &gt; Apps. Sem isso,
          as chamadas ficam retidas até o Foco acabar.
        </p>
        <button
          className="botao botao--discreto"
          type="button"
          onClick={() => {
            try {
              localStorage.setItem(CHAVE_FOCO, "1");
            } catch {
              // sem armazenamento: só esconde nesta sessão
            }
            setFocoVisto(true);
          }}
        >
          Já liberei
        </button>
      </aside>
    );
  }

  return null;
}

function linkDe(id: Identidade) {
  return `${location.origin}/?f=${id.familia}${id.dono ? `&d=${id.dono}` : ""}`;
}

function AjudaIphone({ para, link }: { para: string; link: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <aside className="aviso">
      <p>No iPhone, o app precisa estar na Tela de Início para {para}.</p>
      <ol className="passos">
        <li>
          Copie seu link. O app instalado não enxerga o Safari, então vai pedir o link de novo.
          <button
            className="botao botao--principal passos__botao"
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setCopiado(true);
              } catch {
                setCopiado(false);
              }
            }}
          >
            {copiado ? "Link copiado" : "Copiar link"}
          </button>
        </li>
        <li>Toque em Compartilhar, o quadrado com a seta na barra do Safari.</li>
        <li>Escolha Adicionar à Tela de Início.</li>
        <li>Abra o Tá Podendo? pelo ícone novo e cole o link.</li>
      </ol>
      <p className="aviso__nota">Precisa do iOS 16.4 ou mais novo.</p>
    </aside>
  );
}
