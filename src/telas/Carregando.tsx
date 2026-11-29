import { Ilustracao } from "../components/Ilustracao";

export function Carregando() {
  return (
    <main className="pagina pagina--centro" aria-busy="true">
      <Ilustracao nome="porta" className="ilustracao ilustracao--pulso" />
      <p className="sr-only">Abrindo…</p>
    </main>
  );
}
