import { useState } from "react";
import { Ilustracao } from "../components/Ilustracao";
import { carregarIdentidade, codigosDoLink, type Identidade } from "../lib/identidade";

/** Tela sem família: abriu o app sem link (ou o link não vale mais). */
export function Entrada({ onEntrar, erroInicial }: { onEntrar: (id: Identidade) => void; erroInicial?: string }) {
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState(erroInicial ?? null);

  function entrar(e: React.FormEvent) {
    e.preventDefault();
    const codigos = codigosDoLink(texto);
    if (!codigos) {
      setErro("Isso não parece o link do Tá Podendo?. Copie a mensagem inteira e cole aqui.");
      return;
    }
    const busca = `?f=${codigos.familia}${codigos.dono ? `&d=${codigos.dono}` : ""}`;
    const id = carregarIdentidade(busca);
    if (id) onEntrar(id);
  }

  return (
    <main className="pagina">
      <Ilustracao nome="porta" className="ilustracao ilustracao--grande" />
      <h1 className="titulo">Tá Podendo?</h1>
      <p className="texto">
        Para entrar, abra o link que mandaram para você. Se o app já está instalado, cole o link aqui.
      </p>
      <form className="formulario" onSubmit={entrar}>
        <label className="campo">
          <span className="campo__rotulo">Link da família</span>
          <input
            className="campo__entrada"
            type="text"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="https://…/?f=…"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </label>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <button className="botao botao--principal" type="submit" disabled={!texto.trim()}>
          Entrar
        </button>
      </form>
    </main>
  );
}
