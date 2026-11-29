/**
 * Quem é este aparelho. Tudo fica no localStorage: não existe login.
 *
 * No iPhone, o app instalado na Tela de Início tem um armazenamento separado do Safari.
 * Por isso a tela de entrada também aceita colar o link.
 */

export interface Identidade {
  familia: string;
  dono: string | null;
  dispositivo: string;
  nome: string | null;
}

const CHAVE = "ta-podendo:identidade";
const CODIGO = /^[A-Za-z0-9_-]{16,64}$/;

function ler(): Partial<Identidade> {
  try {
    return JSON.parse(localStorage.getItem(CHAVE) ?? "{}") as Partial<Identidade>;
  } catch {
    return {};
  }
}

export function salvarIdentidade(id: Identidade) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(id));
  } catch {
    // Sem armazenamento (aba anônima): o app continua funcionando até fechar.
  }
}

export function novoCodigo(bytes = 16) {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Lê os códigos de um link do app (ou de um texto colado que contenha o link). */
export function codigosDoLink(texto: string): { familia: string; dono: string | null } | null {
  const achado = texto.match(/[?&]f=([A-Za-z0-9_-]+)(?:&d=([A-Za-z0-9_-]+))?/);
  if (achado && CODIGO.test(achado[1])) {
    const dono = achado[2] && CODIGO.test(achado[2]) ? achado[2] : null;
    return { familia: achado[1], dono };
  }
  const solto = texto.trim();
  return CODIGO.test(solto) ? { familia: solto, dono: null } : null;
}

/** Junta o que veio na URL com o que já estava salvo. A URL ganha se trouxer outra família. */
export function carregarIdentidade(url: string): Identidade | null {
  const salva = ler();
  const daUrl = codigosDoLink(url);
  const dispositivo = salva.dispositivo && CODIGO.test(salva.dispositivo) ? salva.dispositivo : novoCodigo();

  if (daUrl) {
    const mesmaFamilia = daUrl.familia === salva.familia;
    const id: Identidade = {
      familia: daUrl.familia,
      dono: daUrl.dono ?? (mesmaFamilia ? (salva.dono ?? null) : null),
      dispositivo,
      nome: mesmaFamilia ? (salva.nome ?? null) : null,
    };
    salvarIdentidade(id);
    return id;
  }
  if (salva.familia) {
    return { familia: salva.familia, dono: salva.dono ?? null, dispositivo, nome: salva.nome ?? null };
  }
  return null;
}

export function sair() {
  try {
    localStorage.removeItem(CHAVE);
  } catch {
    // nada a fazer
  }
}
