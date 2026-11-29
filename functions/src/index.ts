import { initializeApp } from "firebase-admin/app";
import { FieldValue, Timestamp, getFirestore, type DocumentReference } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { logger, setGlobalOptions } from "firebase-functions/v2";
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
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
  type Motivo,
  type TipoResposta,
} from "./dominio.js";

initializeApp();
setGlobalOptions({ region: "southamerica-east1", maxInstances: 3 });

const db = getFirestore();

/*
 * Estrutura no Firestore:
 *   familias/{codigoFamilia}                       { nomeDono }               leitura pública por id
 *   familias/{codigoFamilia}/chamadas/{id}         Chamada + expiraEm (TTL)   leitura pública por caminho
 *   familias/{codigoFamilia}/dispositivos/{id}     { nome, papel, token }     só as functions
 *   segredos/{codigoFamilia}                       { codigoDono }             só as functions
 *
 * O código da família faz parte do caminho, então só quem tem o link consegue ler.
 * Toda escrita passa por aqui.
 */

type Papel = "familia" | "dono";

interface Dispositivo {
  nome: string;
  papel: Papel;
  token: string | null;
}

const CODIGO = /^[A-Za-z0-9_-]{16,64}$/;

function texto(valor: unknown, campo: string): string {
  if (typeof valor !== "string" || valor.length === 0) {
    throw new HttpsError("invalid-argument", `Campo obrigatório: ${campo}.`);
  }
  return valor;
}

async function abrirFamilia(dados: Record<string, unknown>) {
  const codigo = texto(dados.familia, "familia");
  if (!CODIGO.test(codigo)) throw new HttpsError("not-found", "Link da família inválido.");
  const ref = db.collection("familias").doc(codigo);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError("not-found", "Link da família inválido.");
  return { codigo, ref, nomeDono: String(snap.get("nomeDono") ?? "Dono") };
}

async function conferirDono(codigoFamilia: string, codigoDono: unknown) {
  if (typeof codigoDono !== "string" || !CODIGO.test(codigoDono)) return false;
  const segredo = await db.collection("segredos").doc(codigoFamilia).get();
  return segredo.exists && segredo.get("codigoDono") === codigoDono;
}

async function exigirDono(codigoFamilia: string, codigoDono: unknown) {
  if (!(await conferirDono(codigoFamilia, codigoDono))) {
    throw new HttpsError("permission-denied", "Só quem recebe as chamadas pode fazer isso.");
  }
}

function dispositivoId(dados: Record<string, unknown>) {
  const id = texto(dados.dispositivo, "dispositivo");
  if (!CODIGO.test(id)) throw new HttpsError("invalid-argument", "Dispositivo inválido.");
  return id;
}

function dadosDe(req: CallableRequest<unknown>): Record<string, unknown> {
  if (typeof req.data !== "object" || req.data === null) {
    throw new HttpsError("invalid-argument", "Pedido vazio.");
  }
  return req.data as Record<string, unknown>;
}

// ---------------------------------------------------------------- push

interface Aviso {
  titulo: string;
  corpo: string;
  url: string;
  tag: string;
  motivo?: Motivo;
}

async function enviar(familiaRef: DocumentReference, dispositivos: { id: string; token: string }[], aviso: Aviso) {
  if (dispositivos.length === 0) return;
  const resposta = await getMessaging().sendEachForMulticast({
    tokens: dispositivos.map((d) => d.token),
    // Só "data": o service worker monta a notificação (no iPhone, isso é obrigatório para cada push).
    data: { titulo: aviso.titulo, corpo: aviso.corpo, url: aviso.url, tag: aviso.tag, motivo: aviso.motivo ?? "" },
    webpush: { headers: { Urgency: "high", TTL: "900" } },
  });
  const invalidos = resposta.responses
    .map((r, i) => ({ r, d: dispositivos[i] }))
    .filter(
      ({ r }) =>
        !r.success &&
        ["messaging/registration-token-not-registered", "messaging/invalid-registration-token"].includes(
          r.error?.code ?? "",
        ),
    );
  await Promise.all(
    invalidos.map(({ d }) => familiaRef.collection("dispositivos").doc(d.id).update({ token: null })),
  );
  if (resposta.failureCount > invalidos.length) {
    logger.warn("Falha ao enviar push", resposta.responses.filter((r) => !r.success).map((r) => r.error?.code));
  }
}

async function tokensDoDono(familiaRef: DocumentReference) {
  const snap = await familiaRef.collection("dispositivos").where("papel", "==", "dono").get();
  return snap.docs
    .map((d) => ({ id: d.id, token: (d.data() as Dispositivo).token }))
    .filter((d): d is { id: string; token: string } => typeof d.token === "string");
}

async function tokenDe(familiaRef: DocumentReference, id: string) {
  const snap = await familiaRef.collection("dispositivos").doc(id).get();
  const token = snap.exists ? (snap.data() as Dispositivo).token : null;
  return token ? [{ id, token }] : [];
}

async function avisarDono(familiaRef: DocumentReference, chamada: Chamada, lembrete: number) {
  const { titulo, corpo } = notificacaoParaDono(chamada, lembrete);
  await enviar(familiaRef, await tokensDoDono(familiaRef), {
    titulo,
    corpo,
    url: `/?chamada=${chamada.id}`,
    tag: `chamada-${chamada.id}`,
    motivo: chamada.motivo,
  });
}

// ---------------------------------------------------------------- callables

/** Registra (ou atualiza) este aparelho na família e diz se ele é o dono. */
export const entrar = onCall(async (req) => {
  const dados = dadosDe(req);
  const familia = await abrirFamilia(dados);
  const id = dispositivoId(dados);
  const querSerDono = dados.dono !== undefined && dados.dono !== null;
  const ehDono = querSerDono && (await conferirDono(familia.codigo, dados.dono));
  if (querSerDono && !ehDono) {
    throw new HttpsError("permission-denied", "Link de dono inválido.");
  }
  const nome = ehDono ? familia.nomeDono : limparTexto(dados.nome, LIMITE_NOME);
  if (!nome) throw new HttpsError("invalid-argument", "Digite seu nome.");
  const papel: Papel = ehDono ? "dono" : "familia";
  await familia.ref
    .collection("dispositivos")
    .doc(id)
    .set({ nome, papel, atualizadoEm: FieldValue.serverTimestamp() }, { merge: true });
  return { nomeDono: familia.nomeDono, papel, nome };
});

/** Guarda o token de push deste aparelho. */
export const salvarToken = onCall(async (req) => {
  const dados = dadosDe(req);
  const familia = await abrirFamilia(dados);
  const id = dispositivoId(dados);
  const token = texto(dados.token, "token");
  const ref = familia.ref.collection("dispositivos").doc(id);
  if (!(await ref.get()).exists) throw new HttpsError("failed-precondition", "Entre na família antes.");
  await ref.update({ token, atualizadoEm: FieldValue.serverTimestamp() });
  return { ok: true };
});

/** Um familiar bate na porta. Uma chamada aberta da mesma pessoa é substituída pela nova. */
export const chamar = onCall(async (req) => {
  const dados = dadosDe(req);
  const familia = await abrirFamilia(dados);
  const id = dispositivoId(dados);
  if (!ehMotivo(dados.motivo)) throw new HttpsError("invalid-argument", "Escolha um motivo.");
  const motivo = dados.motivo;
  const textoLivre = limparTexto(dados.texto, LIMITE_TEXTO);

  const dispositivo = await familia.ref.collection("dispositivos").doc(id).get();
  if (!dispositivo.exists) throw new HttpsError("failed-precondition", "Entre na família antes.");
  const deNome = (dispositivo.data() as Dispositivo).nome;

  const agora = Date.now();
  const chamadas = familia.ref.collection("chamadas");
  const nova = chamadas.doc();
  const chamada: Chamada = {
    id: nova.id,
    deNome,
    deDispositivo: id,
    motivo,
    texto: textoLivre,
    status: "pendente",
    resposta: null,
    lembretesEnviados: 0,
    criadaEm: agora,
    vistaEm: null,
    respondidaEm: null,
    proximoLembreteEm: primeiroLembreteEm(motivo, agora),
  };

  await db.runTransaction(async (tx) => {
    const abertas = await tx.get(
      chamadas.where("deDispositivo", "==", id).where("status", "in", STATUS_ABERTOS),
    );
    for (const doc of abertas.docs) {
      tx.update(doc.ref, { status: "substituida", proximoLembreteEm: null });
    }
    tx.set(nova, { ...chamada, expiraEm: Timestamp.fromMillis(agora + HISTORICO_MS) });
  });

  await avisarDono(familia.ref, chamada, 0);
  return { id: nova.id };
});

/** O dono abriu a chamada. */
export const marcarVista = onCall(async (req) => {
  const dados = dadosDe(req);
  const familia = await abrirFamilia(dados);
  await exigirDono(familia.codigo, dados.dono);
  const ref = familia.ref.collection("chamadas").doc(texto(dados.chamada, "chamada"));
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists && snap.get("status") === "pendente") {
      tx.update(ref, { status: "vista", vistaEm: Date.now() });
    }
  });
  return { ok: true };
});

/** O dono responde. */
export const responder = onCall(async (req) => {
  const dados = dadosDe(req);
  const familia = await abrirFamilia(dados);
  await exigirDono(familia.codigo, dados.dono);
  if (!ehTipoResposta(dados.tipo)) throw new HttpsError("invalid-argument", "Escolha uma resposta.");
  const tipo: TipoResposta = dados.tipo;
  const textoLivre = limparTexto(dados.texto, LIMITE_TEXTO);
  if (tipo === "texto" && !textoLivre) throw new HttpsError("invalid-argument", "Escreva a resposta.");

  const ref = familia.ref.collection("chamadas").doc(texto(dados.chamada, "chamada"));
  const chamada = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("not-found", "Essa chamada não existe mais.");
    const atual = snap.data() as Chamada;
    if (!STATUS_ABERTOS.includes(atual.status)) {
      throw new HttpsError("failed-precondition", "Essa chamada já foi encerrada.");
    }
    const agora = Date.now();
    tx.update(ref, {
      status: "respondida",
      resposta: { tipo, texto: textoLivre },
      respondidaEm: agora,
      vistaEm: atual.vistaEm ?? agora,
      proximoLembreteEm: null,
    });
    return atual;
  });

  const { titulo, corpo } = notificacaoParaFamilia(familia.nomeDono, { tipo: "resposta", resposta: tipo, texto: textoLivre });
  await enviar(familia.ref, await tokenDe(familia.ref, chamada.deDispositivo), {
    titulo,
    corpo,
    url: "/",
    tag: `resposta-${chamada.id}`,
  });
  return { ok: true };
});

/** Quem chamou desiste: "Deixa, já resolvi". */
export const cancelar = onCall(async (req) => {
  const dados = dadosDe(req);
  const familia = await abrirFamilia(dados);
  const id = dispositivoId(dados);
  const ref = familia.ref.collection("chamadas").doc(texto(dados.chamada, "chamada"));
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return;
    const atual = snap.data() as Chamada;
    if (atual.deDispositivo !== id) {
      throw new HttpsError("permission-denied", "Só quem chamou pode cancelar.");
    }
    if (STATUS_ABERTOS.includes(atual.status)) {
      tx.update(ref, { status: "cancelada", proximoLembreteEm: null });
    }
  });
  return { ok: true };
});

// ---------------------------------------------------------------- lembretes

/** Roda a cada minuto: reenvia chamadas sem resposta e encerra as que passaram do limite. */
export const lembretes = onSchedule({ schedule: "every 1 minutes", timeZone: "America/Sao_Paulo" }, async () => {
  const agora = Date.now();
  const vencidas = await db
    .collectionGroup("chamadas")
    .where("status", "in", STATUS_ABERTOS)
    .where("proximoLembreteEm", "<=", agora)
    .get();

  await Promise.all(
    vencidas.docs.map(async (doc) => {
      const familiaRef = doc.ref.parent.parent;
      if (!familiaRef) return;
      const passo = await db.runTransaction(async (tx) => {
        const snap = await tx.get(doc.ref);
        const chamada = snap.data() as Chamada | undefined;
        if (!chamada) return null;
        const p = proximoPasso(chamada, agora);
        if (p.acao === "lembrar") {
          tx.update(doc.ref, { lembretesEnviados: p.lembretesEnviados, proximoLembreteEm: p.proximoLembreteEm });
        } else if (p.acao === "desistir") {
          tx.update(doc.ref, { status: "sem_resposta", proximoLembreteEm: null });
        }
        return { p, chamada };
      });
      if (!passo) return;

      if (passo.p.acao === "lembrar") {
        await avisarDono(familiaRef, passo.chamada, passo.p.lembretesEnviados);
      } else if (passo.p.acao === "desistir") {
        const nomeDono = String((await familiaRef.get()).get("nomeDono") ?? "Dono");
        const { titulo, corpo } = notificacaoParaFamilia(nomeDono, { tipo: "sem_resposta" });
        await enviar(familiaRef, await tokenDe(familiaRef, passo.chamada.deDispositivo), {
          titulo,
          corpo,
          url: "/",
          tag: `resposta-${passo.chamada.id}`,
        });
      }
    }),
  );
});
