/**
 * Regras do servidor. Não conhece HTTP nem Cloudflare: recebe o banco, o envio de push e o relógio.
 * Assim os testes rodam com um SQLite em memória e um push falso.
 */
import {
  HISTORICO_MS,
  LIMITE_NOME,
  LIMITE_TEXTO,
  STATUS_ABERTOS,
  ehMotivo,
  ehTipoResposta,
  limparTexto,
  notificacaoParaDono,
  notificacaoParaFamilia,
  primeiroLembreteEm,
  proximoPasso,
  type Chamada,
  type ChamadaGuardada,
  type Motivo,
  type StatusChamada,
  type TipoResposta,
} from "../../shared/dominio";

export class ErroApi extends Error {
  constructor(
    readonly status: number,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

export interface InscricaoPush {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface Aviso {
  titulo: string;
  corpo: string;
  url: string;
  tag: string;
  motivo?: Motivo;
}

/** "expirada": o navegador cancelou a inscrição (404/410) e ela deve ser apagada. */
export type ResultadoPush = "ok" | "expirada" | "falhou";
export type EnviarPush = (inscricao: InscricaoPush, aviso: Aviso) => Promise<ResultadoPush>;

/** O mínimo do D1 que usamos. O D1 de verdade e o SQLite dos testes cumprem isso. */
export interface Banco {
  prepare(sql: string): Consulta;
  batch(consultas: Consulta[]): Promise<unknown>;
}
export interface Consulta {
  bind(...valores: unknown[]): Consulta;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
}

export interface Contexto {
  db: Banco;
  push: EnviarPush;
  agora: () => number;
  novoId: () => string;
}

type Dados = Record<string, unknown>;
type Papel = "familia" | "dono";

const CODIGO = /^[A-Za-z0-9_-]{16,64}$/;
const ABERTOS_SQL = STATUS_ABERTOS.map((s) => `'${s}'`).join(", ");

// ------------------------------------------------------------------ validação

function codigo(valor: unknown, campo: string, erro = 400): string {
  if (typeof valor !== "string" || !CODIGO.test(valor)) {
    throw new ErroApi(erro, campo === "familia" ? "Link da família inválido." : `Campo inválido: ${campo}.`);
  }
  return valor;
}

interface LinhaFamilia {
  codigo: string;
  nome_dono: string;
  codigo_dono: string;
}

async function abrirFamilia(ctx: Contexto, dados: Dados) {
  const familia = codigo(dados.familia, "familia", 404);
  const linha = await ctx.db.prepare("SELECT codigo, nome_dono, codigo_dono FROM familias WHERE codigo = ?").bind(familia).first<LinhaFamilia>();
  if (!linha) throw new ErroApi(404, "Link da família inválido.");
  return linha;
}

function ehDono(familia: LinhaFamilia, dono: unknown) {
  return typeof dono === "string" && dono.length > 0 && dono === familia.codigo_dono;
}

function exigirDono(familia: LinhaFamilia, dono: unknown) {
  if (!ehDono(familia, dono)) throw new ErroApi(403, "Só quem recebe as chamadas pode fazer isso.");
}

async function exigirDispositivo(ctx: Contexto, familia: string, id: string) {
  const linha = await ctx.db
    .prepare("SELECT nome, papel FROM dispositivos WHERE familia = ? AND id = ?")
    .bind(familia, id)
    .first<{ nome: string; papel: Papel }>();
  if (!linha) throw new ErroApi(409, "Entre na família antes.");
  return linha;
}

// ------------------------------------------------------------------ conversão

interface LinhaChamada {
  id: string;
  familia: string;
  de_dispositivo: string;
  de_nome: string;
  motivo: Motivo;
  texto: string | null;
  status: StatusChamada;
  resposta_tipo: TipoResposta | null;
  resposta_texto: string | null;
  lembretes_enviados: number;
  criada_em: number;
  vista_em: number | null;
  respondida_em: number | null;
  proximo_lembrete_em: number | null;
}

function paraChamada(l: LinhaChamada): ChamadaGuardada {
  return {
    id: l.id,
    familia: l.familia,
    deDispositivo: l.de_dispositivo,
    deNome: l.de_nome,
    motivo: l.motivo,
    texto: l.texto,
    status: l.status,
    resposta: l.resposta_tipo ? { tipo: l.resposta_tipo, texto: l.resposta_texto } : null,
    lembretesEnviados: l.lembretes_enviados,
    criadaEm: l.criada_em,
    vistaEm: l.vista_em,
    respondidaEm: l.respondida_em,
    proximoLembreteEm: l.proximo_lembrete_em,
  };
}

function publica(c: ChamadaGuardada, dispositivo: string | null): Chamada {
  return {
    id: c.id,
    deNome: c.deNome,
    minha: c.deDispositivo === dispositivo,
    motivo: c.motivo,
    texto: c.texto,
    status: c.status,
    resposta: c.resposta,
    lembretesEnviados: c.lembretesEnviados,
    criadaEm: c.criadaEm,
    vistaEm: c.vistaEm,
    respondidaEm: c.respondidaEm,
    proximoLembreteEm: c.proximoLembreteEm,
  };
}

async function buscarChamada(ctx: Contexto, familia: string, id: unknown) {
  if (typeof id !== "string" || id.length === 0 || id.length > 64) throw new ErroApi(400, "Chamada inválida.");
  const linha = await ctx.db.prepare("SELECT * FROM chamadas WHERE familia = ? AND id = ?").bind(familia, id).first<LinhaChamada>();
  if (!linha) throw new ErroApi(404, "Essa chamada não existe mais.");
  return paraChamada(linha);
}

// ------------------------------------------------------------------ push

async function enviarPara(ctx: Contexto, familia: string, filtro: { papel: "dono" } | { id: string }, aviso: Aviso) {
  const consulta =
    "papel" in filtro
      ? ctx.db.prepare("SELECT id, push FROM dispositivos WHERE familia = ? AND papel = ? AND push IS NOT NULL").bind(familia, filtro.papel)
      : ctx.db.prepare("SELECT id, push FROM dispositivos WHERE familia = ? AND id = ? AND push IS NOT NULL").bind(familia, filtro.id);
  const { results } = await consulta.all<{ id: string; push: string }>();
  await Promise.all(
    results.map(async (d) => {
      let resultado: ResultadoPush;
      try {
        resultado = await ctx.push(JSON.parse(d.push) as InscricaoPush, aviso);
      } catch {
        resultado = "falhou";
      }
      if (resultado === "expirada") {
        await ctx.db.prepare("UPDATE dispositivos SET push = NULL WHERE familia = ? AND id = ?").bind(familia, d.id).run();
      }
    }),
  );
}

function avisarDono(ctx: Contexto, c: ChamadaGuardada, lembrete: number) {
  const { titulo, corpo } = notificacaoParaDono(c, lembrete);
  return enviarPara(ctx, c.familia, { papel: "dono" }, { titulo, corpo, url: `/?chamada=${c.id}`, tag: `chamada-${c.id}`, motivo: c.motivo });
}

function avisarQuemChamou(ctx: Contexto, c: ChamadaGuardada, nomeDono: string, evento: Parameters<typeof notificacaoParaFamilia>[1]) {
  const { titulo, corpo } = notificacaoParaFamilia(nomeDono, evento);
  return enviarPara(ctx, c.familia, { id: c.deDispositivo }, { titulo, corpo, url: "/", tag: `resposta-${c.id}` });
}

// ------------------------------------------------------------------ operações

/** Nome de quem recebe as chamadas. Também serve para conferir se o link vale. */
export async function familia(ctx: Contexto, dados: Dados) {
  const f = await abrirFamilia(ctx, dados);
  return { nomeDono: f.nome_dono };
}

/** Registra (ou atualiza) este aparelho na família e diz se ele é o dono. */
export async function entrar(ctx: Contexto, dados: Dados) {
  const f = await abrirFamilia(ctx, dados);
  const id = codigo(dados.dispositivo, "dispositivo");
  const querSerDono = dados.dono !== undefined && dados.dono !== null;
  if (querSerDono && !ehDono(f, dados.dono)) throw new ErroApi(403, "Link de dono inválido.");
  const papel: Papel = querSerDono ? "dono" : "familia";
  const nome = papel === "dono" ? f.nome_dono : limparTexto(dados.nome, LIMITE_NOME);
  if (!nome) throw new ErroApi(400, "Digite seu nome.");
  await ctx.db
    .prepare(
      `INSERT INTO dispositivos (id, familia, nome, papel, atualizado_em) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (familia, id) DO UPDATE SET nome = excluded.nome, papel = excluded.papel, atualizado_em = excluded.atualizado_em`,
    )
    .bind(id, f.codigo, nome, papel, ctx.agora())
    .run();
  return { nomeDono: f.nome_dono, papel, nome };
}

/** Guarda a inscrição de push deste aparelho. */
export async function salvarPush(ctx: Contexto, dados: Dados) {
  const f = await abrirFamilia(ctx, dados);
  const id = codigo(dados.dispositivo, "dispositivo");
  await exigirDispositivo(ctx, f.codigo, id);
  const i = dados.inscricao as Partial<InscricaoPush> | undefined;
  const valida =
    typeof i?.endpoint === "string" &&
    i.endpoint.startsWith("https://") &&
    i.endpoint.length < 1024 &&
    typeof i.keys?.p256dh === "string" &&
    typeof i.keys?.auth === "string";
  if (!valida) throw new ErroApi(400, "Inscrição de notificação inválida.");
  const inscricao: InscricaoPush = { endpoint: i.endpoint!, keys: { p256dh: i.keys!.p256dh, auth: i.keys!.auth } };
  await ctx.db
    .prepare("UPDATE dispositivos SET push = ?, atualizado_em = ? WHERE familia = ? AND id = ?")
    .bind(JSON.stringify(inscricao), ctx.agora(), f.codigo, id)
    .run();
  return { ok: true };
}

/** Chamadas das últimas 24h, mais recentes primeiro. */
export async function listar(ctx: Contexto, dados: Dados) {
  const f = await abrirFamilia(ctx, dados);
  const dispositivo = typeof dados.dispositivo === "string" ? dados.dispositivo : null;
  const { results } = await ctx.db
    .prepare("SELECT * FROM chamadas WHERE familia = ? AND criada_em >= ? ORDER BY criada_em DESC LIMIT 50")
    .bind(f.codigo, ctx.agora() - HISTORICO_MS)
    .all<LinhaChamada>();
  return { chamadas: results.map((l) => publica(paraChamada(l), dispositivo)) };
}

/** Um familiar bate na porta. Uma chamada aberta da mesma pessoa é substituída pela nova. */
export async function chamar(ctx: Contexto, dados: Dados) {
  const f = await abrirFamilia(ctx, dados);
  const id = codigo(dados.dispositivo, "dispositivo");
  if (!ehMotivo(dados.motivo)) throw new ErroApi(400, "Escolha um motivo.");
  const motivo = dados.motivo;
  const quem = await exigirDispositivo(ctx, f.codigo, id);
  const agora = ctx.agora();

  const chamada: ChamadaGuardada = {
    id: ctx.novoId(),
    familia: f.codigo,
    deDispositivo: id,
    deNome: quem.nome,
    motivo,
    texto: limparTexto(dados.texto, LIMITE_TEXTO),
    status: "pendente",
    resposta: null,
    lembretesEnviados: 0,
    criadaEm: agora,
    vistaEm: null,
    respondidaEm: null,
    proximoLembreteEm: primeiroLembreteEm(motivo, agora),
  };

  await ctx.db.batch([
    ctx.db
      .prepare(
        `UPDATE chamadas SET status = 'substituida', proximo_lembrete_em = NULL
         WHERE familia = ? AND de_dispositivo = ? AND status IN (${ABERTOS_SQL})`,
      )
      .bind(f.codigo, id),
    ctx.db
      .prepare(
        `INSERT INTO chamadas (id, familia, de_dispositivo, de_nome, motivo, texto, status, lembretes_enviados, criada_em, proximo_lembrete_em)
         VALUES (?, ?, ?, ?, ?, ?, 'pendente', 0, ?, ?)`,
      )
      .bind(chamada.id, f.codigo, id, chamada.deNome, motivo, chamada.texto, agora, chamada.proximoLembreteEm),
  ]);

  await avisarDono(ctx, chamada, 0);
  return { id: chamada.id };
}

/** O dono abriu a chamada. */
export async function marcarVista(ctx: Contexto, dados: Dados) {
  const f = await abrirFamilia(ctx, dados);
  exigirDono(f, dados.dono);
  await buscarChamada(ctx, f.codigo, dados.chamada);
  await ctx.db
    .prepare("UPDATE chamadas SET status = 'vista', vista_em = ? WHERE familia = ? AND id = ? AND status = 'pendente'")
    .bind(ctx.agora(), f.codigo, dados.chamada)
    .run();
  return { ok: true };
}

/** O dono responde. */
export async function responder(ctx: Contexto, dados: Dados) {
  const f = await abrirFamilia(ctx, dados);
  exigirDono(f, dados.dono);
  if (!ehTipoResposta(dados.tipo)) throw new ErroApi(400, "Escolha uma resposta.");
  const tipo = dados.tipo;
  const texto = limparTexto(dados.texto, LIMITE_TEXTO);
  if (tipo === "texto" && !texto) throw new ErroApi(400, "Escreva a resposta.");

  const chamada = await buscarChamada(ctx, f.codigo, dados.chamada);
  const agora = ctx.agora();
  const { meta } = await ctx.db
    .prepare(
      `UPDATE chamadas
       SET status = 'respondida', resposta_tipo = ?, resposta_texto = ?, respondida_em = ?,
           vista_em = COALESCE(vista_em, ?), proximo_lembrete_em = NULL
       WHERE familia = ? AND id = ? AND status IN (${ABERTOS_SQL})`,
    )
    .bind(tipo, texto, agora, agora, f.codigo, chamada.id)
    .run();
  if (meta.changes === 0) throw new ErroApi(409, "Essa chamada já foi encerrada.");

  await avisarQuemChamou(ctx, chamada, f.nome_dono, { tipo: "resposta", resposta: tipo, texto });
  return { ok: true };
}

/** Quem chamou desiste: "Deixa, já resolvi". */
export async function cancelar(ctx: Contexto, dados: Dados) {
  const f = await abrirFamilia(ctx, dados);
  const id = codigo(dados.dispositivo, "dispositivo");
  const chamada = await buscarChamada(ctx, f.codigo, dados.chamada);
  if (chamada.deDispositivo !== id) throw new ErroApi(403, "Só quem chamou pode cancelar.");
  await ctx.db
    .prepare(
      `UPDATE chamadas SET status = 'cancelada', proximo_lembrete_em = NULL
       WHERE familia = ? AND id = ? AND status IN (${ABERTOS_SQL})`,
    )
    .bind(f.codigo, chamada.id)
    .run();
  return { ok: true };
}

/** Roda a cada minuto: reenvia chamadas sem resposta, encerra as vencidas e apaga o que passou de 24h. */
export async function lembretes(ctx: Contexto) {
  const agora = ctx.agora();
  const { results } = await ctx.db
    .prepare(
      `SELECT c.*, f.nome_dono FROM chamadas c JOIN familias f ON f.codigo = c.familia
       WHERE c.status IN (${ABERTOS_SQL}) AND c.proximo_lembrete_em <= ?
       ORDER BY c.proximo_lembrete_em LIMIT 20`,
    )
    .bind(agora)
    .all<LinhaChamada & { nome_dono: string }>();

  for (const linha of results) {
    const chamada = paraChamada(linha);
    const passo = proximoPasso(chamada, agora);
    if (passo.acao === "lembrar") {
      // A condição em lembretes_enviados impede enviar duas vezes se o cron se sobrepuser.
      const { meta } = await ctx.db
        .prepare(
          `UPDATE chamadas SET lembretes_enviados = ?, proximo_lembrete_em = ?
           WHERE id = ? AND lembretes_enviados = ? AND status IN (${ABERTOS_SQL})`,
        )
        .bind(passo.lembretesEnviados, passo.proximoLembreteEm, chamada.id, chamada.lembretesEnviados)
        .run();
      if (meta.changes > 0) await avisarDono(ctx, chamada, passo.lembretesEnviados);
    } else if (passo.acao === "desistir") {
      const { meta } = await ctx.db
        .prepare(
          `UPDATE chamadas SET status = 'sem_resposta', proximo_lembrete_em = NULL
           WHERE id = ? AND status IN (${ABERTOS_SQL})`,
        )
        .bind(chamada.id)
        .run();
      if (meta.changes > 0) await avisarQuemChamou(ctx, chamada, linha.nome_dono, { tipo: "sem_resposta" });
    }
  }

  await ctx.db.prepare("DELETE FROM chamadas WHERE criada_em < ?").bind(agora - HISTORICO_MS).run();
  return { processadas: results.length };
}
