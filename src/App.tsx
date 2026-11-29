import { useEffect, useState } from "react";
import { api, ErroApi, mensagemDeErro } from "./lib/api";
import { carregarIdentidade, salvarIdentidade, sair, type Identidade } from "./lib/identidade";
import { registrarPush } from "./lib/push";
import { BoasVindas } from "./telas/BoasVindas";
import { Carregando } from "./telas/Carregando";
import { Entrada } from "./telas/Entrada";
import { TelaDono } from "./telas/TelaDono";
import { TelaFamilia } from "./telas/TelaFamilia";

export interface Sessao {
  id: Identidade;
  papel: "familia" | "dono";
  nomeDono: string;
}

type Estado =
  | { tipo: "carregando" }
  | { tipo: "link-invalido"; mensagem: string }
  | { tipo: "precisa-nome"; nomeDono: string }
  | { tipo: "pronto"; sessao: Sessao };

export function App() {
  const [id, setId] = useState<Identidade | null>(() => carregarIdentidade(location.href));

  if (!id) return <Entrada onEntrar={setId} />;
  return (
    <Conectar
      key={`${id.familia}:${id.dono ?? ""}`}
      id={id}
      onAtualizar={setId}
      onSair={() => {
        sair();
        setId(null);
      }}
    />
  );
}

function Conectar({
  id,
  onAtualizar,
  onSair,
}: {
  id: Identidade;
  onAtualizar: (id: Identidade) => void;
  onSair: () => void;
}) {
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });

  useEffect(() => {
    let ativo = true;
    (async () => {
      try {
        let nomeDono: string;
        try {
          nomeDono = (await api.familia(id.familia)).nomeDono;
        } catch (erro) {
          if (!ativo) return;
          const invalido = erro instanceof ErroApi && erro.status === 404;
          setEstado({
            tipo: "link-invalido",
            mensagem: invalido ? "Esse link não abre nenhuma família. Peça o link de novo." : mensagemDeErro(erro),
          });
          return;
        }
        if (!ativo) return;
        if (!id.dono && !id.nome) {
          setEstado({ tipo: "precisa-nome", nomeDono });
          return;
        }
        const r = await api.entrar(id, id.nome ?? undefined);
        if (!ativo) return;
        setEstado({ tipo: "pronto", sessao: { id, papel: r.papel, nomeDono: r.nomeDono } });
        registrarPush(id).catch(() => undefined);
      } catch (erro) {
        if (ativo) setEstado({ tipo: "link-invalido", mensagem: mensagemDeErro(erro) });
      }
    })();
    return () => {
      ativo = false;
    };
  }, [id]);

  switch (estado.tipo) {
    case "carregando":
      return <Carregando />;
    case "link-invalido":
      return <Entrada erroInicial={estado.mensagem} onEntrar={onAtualizar} />;
    case "precisa-nome":
      return (
        <BoasVindas
          nomeDono={estado.nomeDono}
          onEntrar={async (nome) => {
            const r = await api.entrar(id, nome);
            const novo = { ...id, nome: r.nome };
            salvarIdentidade(novo);
            setEstado({ tipo: "pronto", sessao: { id: novo, papel: r.papel, nomeDono: r.nomeDono } });
          }}
        />
      );
    case "pronto":
      return estado.sessao.papel === "dono" ? (
        <TelaDono sessao={estado.sessao} />
      ) : (
        <TelaFamilia
          sessao={estado.sessao}
          onTrocarNome={() => {
            const novo = { ...id, nome: null };
            salvarIdentidade(novo);
            setEstado({ tipo: "precisa-nome", nomeDono: estado.sessao.nomeDono });
          }}
          onSair={onSair}
        />
      );
  }
}
