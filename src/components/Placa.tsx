/**
 * A plaquinha de maçaneta (door hanger): o elemento-assinatura do app.
 * O furo fica no topo; com `balanca`, ela entra balançando a partir dele.
 */
export type Tom = "porta" | "livre" | "ocupado" | "espera" | "urgente" | "neutro";

export function Placa({
  tom = "neutro",
  balanca = false,
  className = "",
  children,
}: {
  tom?: Tom;
  balanca?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={`placa placa--${tom} ${balanca ? "placa--balanca" : ""} ${className}`}>{children}</div>;
}
