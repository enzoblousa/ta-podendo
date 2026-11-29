import type { Motivo } from "../../functions/src/dominio";

/*
 * Desenhos em traço fino, um por motivo. Tudo em currentColor: a cor vem de quem usa.
 * Grade de 64×64, traço 1.75, pontas arredondadas.
 */

type Nome = Motivo | "porta";

const desenhos: Record<Nome, React.ReactNode> = {
  // Dois balões de fala se sobrepondo.
  conversar: (
    <>
      <path d="M8 14h28a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4H20l-8 7v-7H8a4 4 0 0 1-4-4V18a4 4 0 0 1 4-4Z" />
      <path d="M44 24h12a4 4 0 0 1 4 4v13a4 4 0 0 1-4 4h-2v7l-8-7H32a4 4 0 0 1-4-4v-3" />
      <path d="M13 25h2M21 25h2M29 25h2" />
    </>
  ),
  // Cachorro de perfil, guia subindo até a mão.
  cachorros: (
    <>
      <path d="M14 34c0-4 3-7 7-7h14c3 0 5-2 6-4l2-4" />
      <path d="M43 19c1-3 4-5 7-5 2 0 3 1 4 3l2 3h2a2 2 0 0 1 0 4h-5c-1 3-4 5-7 5" />
      <path d="M48 14c-1-2-1-4 0-6 2 1 3 3 3 6" />
      <path d="M14 34c-3 0-5-2-6-5" />
      <path d="M17 36v15M24 37v14M36 36v15M43 30v21" />
      <path d="M44 22c-6 4-13 0-20-8s-12-9-16-6" />
      <circle cx="7" cy="7" r="2.5" />
      <path d="M52 19h.01" />
    </>
  ),
  // Sacola de compras com alças.
  comprar: (
    <>
      <path d="M12 22h40l-3 32a3 3 0 0 1-3 3H18a3 3 0 0 1-3-3Z" />
      <path d="M23 30V19a9 9 0 0 1 18 0v11" />
      <path d="M14 28h36" />
    </>
  ),
  // Mão aberta oferecendo uma caixinha.
  favor: (
    <>
      <path d="M22 14h20v14H22Z" />
      <path d="M32 14v14M22 20h20" />
      <path d="M32 14c-3-5-8-6-8-2s5 2 8 2c3 0 8 2 8-2s-5-3-8 2" />
      <path d="M6 42h8l10 4h10a3 3 0 0 1 0 6H23" />
      <path d="M34 48l14-8a3 3 0 0 1 4 4L36 56H20l-6-3H6" />
    </>
  ),
  // Porta entreaberta com uma interrogação.
  disponivel: (
    <>
      <path d="M14 58V8h28v50" />
      <path d="M8 58h48" />
      <path d="M42 8 54 14v38l-12 6" />
      <path d="M47 33v2" />
      <path d="M23 24a5 5 0 1 1 7 4.6c-1.3.6-2 1.8-2 3.2V34" />
      <path d="M28 41v.01" />
    </>
  ),
  // Campainha tocando.
  urgente: (
    <>
      <path d="M18 44V30a14 14 0 0 1 28 0v14l4 5H14Z" />
      <path d="M27 49a5 5 0 0 0 10 0" />
      <path d="M32 16v-4" />
      <path d="M10 22c1-5 4-9 8-12M54 22c-1-5-4-9-8-12" />
      <path d="M5 33h4M55 33h4" />
    </>
  ),
  // Porta fechada com a plaquinha na maçaneta. Usada nas telas vazias.
  porta: (
    <>
      <path d="M16 58V6h32v52" />
      <path d="M10 58h44" />
      <path d="M21 12h22v16H21ZM21 34h22v18H21Z" />
      <path d="M43 31h.01" />
    </>
  ),
};

export function Ilustracao({ nome, className }: { nome: Nome; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {desenhos[nome]}
    </svg>
  );
}
