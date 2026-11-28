import { env } from "cloudflare:workers";
import { z } from "zod/v4";

const scopes = "offline_access https://graph.microsoft.com/Mail.ReadBasic";
const microsoft = "https://login.microsoftonline.com/organizations/oauth2/v2.0/";
export const graphInbox = "https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages";
export const oauthCookie = "__Host-admissions-outlook";
const callback = "/api/outlook-cloud/callback";
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const credentials = env as {
  OUTLOOK_CLIENT_ID?: string;
  OUTLOOK_CLIENT_SECRET?: string;
  OUTLOOK_TOKEN_KEY?: string;
  OUTLOOK_SITE_ORIGIN?: string;
  OUTLOOK_SYNC_SECRET?: string;
};

export function outlookConfig() {
  const { OUTLOOK_CLIENT_ID: id, OUTLOOK_CLIENT_SECRET: secret, OUTLOOK_TOKEN_KEY: key, OUTLOOK_SITE_ORIGIN: origin } = credentials;
  if (!id || !secret || !key || !origin || !/^[A-Za-z0-9_-]{43}$/.test(key)) return null;
  try {
    const site = new URL(origin);
    if (site.protocol !== "https:" || site.origin !== origin || site.username || site.password) return null;
    return { id, secret, key, origin, redirect: origin + callback };
  } catch {
    return null;
  }
}
type OutlookConfig = NonNullable<ReturnType<typeof outlookConfig>>;

export function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function bytes(value: string) {
  return Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));
}

export const randomToken = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

export async function seal(config: OutlookConfig, value: string, context: string) {
  const key = await crypto.subtle.importKey("raw", bytes(config.key), "AES-GCM", false, ["encrypt"]);
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData: encoder.encode(context) }, key, encoder.encode(value));
  return base64url(nonce) + "." + base64url(new Uint8Array(encrypted));
}

export async function unseal(config: OutlookConfig, value: string, context: string) {
  const [nonce, encrypted, extra] = value.split(".");
  if (!nonce || !encrypted || extra) throw new Error("Invalid sealed value");
  const key = await crypto.subtle.importKey("raw", bytes(config.key), "AES-GCM", false, ["decrypt"]);
  const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(nonce), additionalData: encoder.encode(context) }, key, bytes(encrypted));
  return decoder.decode(decrypted);
}

export async function beginAuthorization(config: OutlookConfig, owner: string) {
  const state = randomToken();
  const verifier = randomToken();
  const proof = await crypto.subtle.digest("SHA-256", encoder.encode(verifier));
  const url = new URL("authorize", microsoft);
  url.search = new URLSearchParams({
    client_id: config.id, redirect_uri: config.redirect, scope: scopes, state,
    response_type: "code", response_mode: "query", prompt: "select_account",
    code_challenge: base64url(new Uint8Array(proof)), code_challenge_method: "S256",
  }).toString();
  const cookie = await seal(config, JSON.stringify({ state, verifier, expires: Date.now() + 600_000 }), "oauth:" + owner);
  return { url: url.toString(), cookie };
}

export async function finishAuthorization(config: OutlookConfig, owner: string, cookie: string, state: string, code: string) {
  const proof = z.object({ state: z.string(), verifier: z.string(), expires: z.number() })
    .parse(JSON.parse(await unseal(config, cookie, "oauth:" + owner)));
  if (proof.expires < Date.now() || proof.state !== state || !code || code.length > 6000) throw new Error("Invalid OAuth state");
  const token = await tokenRequest(config, {
    grant_type: "authorization_code", code, code_verifier: proof.verifier, redirect_uri: config.redirect,
  });
  if (!token.refresh_token) throw new Error("No offline consent");
  return token.refresh_token;
}

const tokenShape = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  scope: z.string().min(1),
});

export class OutlookError extends Error {
  constructor(readonly reconnect: boolean) { super("Outlook request failed"); }
}

export async function tokenRequest(config: OutlookConfig, grant: Record<string, string>) {
  const response = await fetch(new URL("token", microsoft), {
    method: "POST", body: new URLSearchParams({ client_id: config.id, client_secret: config.secret, scope: scopes, ...grant }),
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const failure = z.object({ error: z.string() }).safeParse(result);
    throw new OutlookError(failure.success && ["invalid_grant", "interaction_required", "consent_required"].includes(failure.data.error));
  }
  const token = tokenShape.parse(result);
  if (!token.scope.split(/\s+/).some((scope) => /(?:^|\/)mail\.readbasic$/i.test(scope))) throw new OutlookError(true);
  return token;
}

export async function checkCronAuth(request: Request) {
  const expected = credentials.OUTLOOK_SYNC_SECRET;
  const supplied = request.headers.get("x-outlook-sync-token");
  if (!expected || expected.length < 32 || !supplied || supplied.length > 256) return false;
  const hash = (input: string) => crypto.subtle.digest("SHA-256", encoder.encode(input));
  const [a, b] = await Promise.all([hash(expected), hash(supplied)]);
  const left = new Uint8Array(a), right = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i];
  return diff === 0;
}

export function inboxPageUrl(value: string) {
  const url = new URL(value);
  const expected = new URL(graphInbox);
  if (url.origin !== expected.origin || !new Set([expected.pathname.toLowerCase(), "/v1.0/me/mailfolders('inbox')/messages"]).has(url.pathname.toLowerCase()) ||
      url.username || url.password || url.hash) throw new Error("Invalid Outlook page link");
  return url;
}
