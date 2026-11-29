/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";

declare const self: ServiceWorkerGlobalScope;

self.skipWaiting();
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createHandlerBoundToURL("/index.html")));

/*
 * Push vindo do FCM. As functions mandam só "data" e este arquivo monta a notificação.
 * No iPhone, todo push precisa mostrar uma notificação, ou o Safari corta a permissão.
 */
interface DadosPush {
  titulo?: string;
  corpo?: string;
  url?: string;
  tag?: string;
  motivo?: string;
}

self.addEventListener("push", (evento) => {
  let dados: DadosPush;
  try {
    const bruto = evento.data?.json() as { data?: DadosPush } | DadosPush | undefined;
    dados = (bruto && "data" in bruto && bruto.data ? bruto.data : (bruto as DadosPush)) ?? {};
  } catch {
    dados = { corpo: evento.data?.text() };
  }

  const urgente = dados.motivo === "urgente";
  const opcoes: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body: dados.corpo ?? "",
    tag: dados.tag,
    renotify: true,
    requireInteraction: urgente,
    icon: "/icone-192.png",
    badge: "/badge-96.png",
    vibrate: urgente ? [400, 150, 400, 150, 400] : [200, 100, 200],
    data: { url: dados.url ?? "/" },
  };

  evento.waitUntil(self.registration.showNotification(dados.titulo ?? "Tá Podendo?", opcoes));
});

self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const destino = new URL((evento.notification.data as { url?: string })?.url ?? "/", self.location.origin);

  evento.waitUntil(
    (async () => {
      const janelas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const aberta = janelas.find((j) => new URL(j.url).origin === destino.origin);
      if (aberta) {
        await aberta.focus();
        aberta.postMessage({ tipo: "abrir", url: destino.pathname + destino.search });
        return;
      }
      await self.clients.openWindow(destino.href);
    })(),
  );
});
