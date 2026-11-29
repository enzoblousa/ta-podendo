import { useState } from "react";
import { LIMITE_NOME } from "../../functions/src/dominio";
import { mensagemDeErro } from "../lib/api";

export function BoasVindas({ nomeDono, onEntrar }: { nomeDono: string; onEntrar: (nome: string) => Promise<void> }) {
  const [nome, setNome] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      await onEntrar(nome.trim());
    } catch (err) {
      setErro(mensagemDeErro(err));
      setEnviando(false);
    }
  }

  return (
    <main className="pagina">
      <h1 className="titulo">Quem é você?</h1>
      <p className="texto">Seu nome aparece para o {nomeDono} quando você bater na porta.</p>
      <form className="formulario" onSubmit={entrar}>
        <label className="campo">
          <span className="campo__rotulo">Seu nome</span>
          <input
            className="campo__entrada"
            type="text"
            autoComplete="given-name"
            autoFocus
            maxLength={LIMITE_NOME}
            placeholder="Mãe, Pai, Ana…"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
          />
        </label>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <button className="botao botao--principal" type="submit" disabled={!nome.trim() || enviando}>
          {enviando ? "Entrando…" : "Entrar"}
        </button>
      </form>
    </main>
  );
}
