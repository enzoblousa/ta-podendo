import type { Chamada } from "../../functions/src/dominio";
import { desfecho, tituloDoMotivo } from "../lib/apresentacao";
import { hora } from "../lib/tempo";
import { Ilustracao } from "./Ilustracao";

export function Historico({ chamadas, mostrarQuem }: { chamadas: Chamada[]; mostrarQuem: boolean }) {
  const lista = chamadas.filter((c) => c.status !== "substituida");
  if (lista.length === 0) return null;
  return (
    <section className="historico" aria-labelledby="titulo-historico">
      <h2 className="subtitulo" id="titulo-historico">
        Últimas 24 horas
      </h2>
      <ul className="historico__lista">
        {lista.map((c) => {
          const d = desfecho(c);
          return (
            <li className="historico__item" key={c.id}>
              <Ilustracao nome={c.motivo} className="historico__desenho" />
              <div className="historico__meio">
                <p className="historico__motivo">{tituloDoMotivo(c)}</p>
                <p className="historico__quando">
                  {mostrarQuem ? `${c.deNome}, ` : ""}
                  {hora(c.criadaEm)}
                </p>
              </div>
              <span className={`selo selo--${d.tom}`}>{d.texto}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
