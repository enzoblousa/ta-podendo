#!/usr/bin/env node
/**
 * Gera o par de chaves VAPID do push.
 *   npm run vapid
 * A pública vai no app (VITE_VAPID_PUBLIC_KEY). A privada vai como secret do Worker:
 *   npx wrangler secret put VAPID_PRIVATE_JWK   (cole o JSON quando pedir)
 * Guarde as duas: trocar de chave obriga todo mundo a ativar as notificações de novo.
 */
const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const privada = await crypto.subtle.exportKey("jwk", par.privateKey);
const publica = Buffer.from(await crypto.subtle.exportKey("raw", par.publicKey)).toString("base64url");

console.log("\nChave pública (VITE_VAPID_PUBLIC_KEY, no .env e nas variables do GitHub):\n");
console.log(publica);
console.log("\nChave privada (secret VAPID_PRIVATE_JWK do Worker; não compartilhe):\n");
console.log(JSON.stringify({ kty: privada.kty, crv: privada.crv, x: privada.x, y: privada.y, d: privada.d }));
console.log("");
