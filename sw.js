/* J.A.R.V.I.S. — service worker: recebe as notificações do próprio Jarvis.
 * O servidor manda só um "toque" vazio; aqui o app busca o texto do aviso no Jarvis
 * (com o código de acesso guardado neste iPhone) e mostra a notificação. */
"use strict";
const CAIXA = "jarvis-cfg";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

async function lerJson(chave, padrao) {
  try {
    const r = await (await caches.open(CAIXA)).match(chave);
    return r ? await r.json() : padrao;
  } catch (e) { return padrao; }
}
async function gravarJson(chave, valor) {
  const caixa = await caches.open(CAIXA);
  await caixa.put(chave, new Response(JSON.stringify(valor), { headers: { "Content-Type": "application/json" } }));
}

async function buscarNotificacoes() {
  const cfg = await lerJson("./_cfg", null);
  if (!cfg || !cfg.url || !cfg.token) return [];
  const r = await fetch(cfg.url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ acao: "notificacoes", token: cfg.token }),
    redirect: "follow",
  });
  const json = await r.json();
  return json.ok && Array.isArray(json.itens) ? json.itens : [];
}

async function aoReceber() {
  let itens = [];
  try { itens = await buscarNotificacoes(); } catch (e) { /* sem rede: mostra o genérico */ }
  const vistos = await lerJson("./_vistos", []);
  const novos = itens.filter((i) => vistos.indexOf(i.id) < 0);
  const mostrar = novos.length ? novos : itens.slice(-1);
  if (!mostrar.length) {
    // O Safari exige que todo toque mostre algo; sem conteúdo, um aviso genérico.
    return self.registration.showNotification("J.A.R.V.I.S.", {
      body: "Novo aviso, senhor. Toque para abrir.", tag: "aviso-generico", icon: "icon-180.png", data: { aviso: "" },
    });
  }
  await gravarJson("./_vistos", vistos.concat(mostrar.map((i) => i.id)).slice(-30));
  for (const i of mostrar) {
    await self.registration.showNotification(i.titulo || "J.A.R.V.I.S.", {
      body: i.mensagem || "", tag: "aviso-" + i.id, icon: "icon-180.png", data: { aviso: i.aviso || "" },
    });
  }
}

self.addEventListener("push", (e) => e.waitUntil(aoReceber()));

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const aviso = (e.notification.data && e.notification.data.aviso) || "";
  e.waitUntil((async () => {
    const janelas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const j of janelas) {
      if ("focus" in j) {
        await j.focus();
        j.postMessage({ aviso });
        return;
      }
    }
    await self.clients.openWindow("./?aviso=" + encodeURIComponent(aviso));
  })());
});
