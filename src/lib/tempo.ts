const MIN = 60_000;

export function haQuanto(ms: number, agora = Date.now()): string {
  const diff = Math.max(0, agora - ms);
  if (diff < MIN) return "agora";
  const min = Math.floor(diff / MIN);
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  return h === 1 ? "há 1 hora" : `há ${h} horas`;
}

export function hora(ms: number): string {
  return new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}
