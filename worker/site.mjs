import { ProductGatewayTemplate, demoMessage } from "./gateway.mjs";
import { product } from "./product.mjs";
import { inventorySeed } from "./seed.mjs";

const SESSION_COOKIE = "__Secure-system-demo";
const TOKEN = /^[a-f0-9]{64}$/;
const MAX_BODY = 120_000;
const NO_STORE = { "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "same-origin" };
const DEMO = product.demoRoute;
const json = (data, status = 200) => Response.json(data, { status, headers: NO_STORE });
const redirect = (path, cookie) => new Response(null, { status: 303, headers: {
  ...NO_STORE, location: path, ...(cookie ? { "set-cookie": cookie } : {}),
} });

function html(markup, status, securityPolicy) {
  return new Response(markup, { status, headers: {
    ...NO_STORE, "content-type": "text/html; charset=utf-8",
    "content-security-policy": securityPolicy || "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; form-action 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  } });
}

function sessionCookie(token, maxAge) {
  return `${SESSION_COOKIE}=${token}; Path=${DEMO}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
}

function tokenFrom(request) {
  const cookie = request.headers.get("cookie")?.split(";").map((value) => value.trim())
    .find((value) => value.startsWith(SESSION_COOKIE + "="))?.slice(SESSION_COOKIE.length + 1);
  return TOKEN.test(cookie || "") ? cookie : null;
}

function toHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sessionRpc(env, action, token, extra = {}) {
  if (!env.SYSTEM_DEMO_GATEWAY_KEY || !env.SUPABASE_URL || !env.SUPABASE_PUBLIC_KEY) throw new Error("Demo configuration");
  const result = await fetch(new URL("/rest/v1/rpc/system_demo_session", env.SUPABASE_URL), {
    method: "POST", headers: { "content-type": "application/json", apikey: env.SUPABASE_PUBLIC_KEY },
    body: JSON.stringify({ p_gateway: env.SYSTEM_DEMO_GATEWAY_KEY, p_token: token, p_action: action, ...extra }),
    signal: AbortSignal.timeout(5000),
  });
  if (!result.ok) throw new Error("Demo storage request failed (" + result.status + ")");
  return result.json();
}

async function startDemo(request, env) {
  const existing = tokenFrom(request);
  if (existing && (await sessionRpc(env, "read", existing)).status === "active") return redirect(DEMO + "/app");
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const ip = request.headers.get("cf-connecting-ip") || "local";
  const client = toHex(new Uint8Array(await crypto.subtle.digest("SHA-256",
    new TextEncoder().encode(env.SYSTEM_DEMO_GATEWAY_KEY + ":" + ip))));
  const result = await sessionRpc(env, "start", token, { p_client: client, p_state: inventorySeed() });
  if (result.status === "limited") return html(demoMessage("جرّب بعد قليل", "وصلت إلى حد بدء التجارب مؤقتًا. حاول مرة ثانية بعد دقيقة.", product.loginRoute), 429);
  if (result.status !== "active") throw new Error("Demo creation failed");
  // Retain the credential briefly after expiry so Supabase can report the expired session.
  return redirect(DEMO + "/app", sessionCookie(token, 1200));
}

async function readBody(request) {
  const declared = Number(request.headers.get("content-length"));
  if (declared > MAX_BODY || !request.body) return null;
  const reader = request.body.getReader();
  let size = 0;
  let body = "";
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
  try { return JSON.parse(body + decoder.decode()); } catch { return null; }
}

function sameOrigin(request, url) {
  return request.headers.get("origin") === url.origin &&
    request.headers.get("sec-fetch-site") !== "cross-site";
}

function asset(env, url, path) {
  return env.ASSETS.fetch(new Request(new URL(path, url)));
}

const DEMO_CSP = "default-src 'self'; script-src 'self' https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self'; connect-src 'self'; form-action 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, "") || "/";
    if (request.method === "GET" || request.method === "HEAD") {
      if (path === "/") return html(ProductGatewayTemplate(product), 200);
      if (path.startsWith("/assets/")) return env.ASSETS.fetch(request);
      if (path === product.loginRoute || path === "/app" || path.startsWith("/app/") || path === "/index.html") {
        return asset(env, url, "/private/login.html");
      }
      if (path === DEMO) return redirect("/");
      if (path === DEMO + "/expired") return html(demoMessage("انتهت تجربتك", "انتهت مدة الـ 15 دقيقة وأُغلق الوصول إلى مساحة التجربة.", product.loginRoute), 200);
    }
    if (!path.startsWith(DEMO + "/") && path !== DEMO) return new Response("Not found", { status: 404 });
    if (request.method === "POST" && !sameOrigin(request, url)) return json({ status: "forbidden" }, 403);
    const token = tokenFrom(request);
    try {
      if (request.method === "POST" && path === DEMO) return await startDemo(request, env);
      if (request.method === "POST" && path === DEMO + "/exit") {
        if (token) await sessionRpc(env, "exit", token);
        return redirect("/", sessionCookie("", 0));
      }
      if (request.method === "GET" && path === DEMO + "/app") {
        if (!token || (await sessionRpc(env, "read", token)).status !== "active") return redirect(DEMO + "/expired");
        const app = await asset(env, url, "/private/demo.html");
        if (!app.ok) throw new Error("Demo app asset unavailable");
        const headers = new Headers(app.headers);
        for (const [name, value] of Object.entries(NO_STORE)) headers.set(name, value);
        headers.set("content-security-policy", DEMO_CSP);
        headers.set("x-robots-tag", "noindex");
        return new Response(app.body, { headers });
      }
      if (path === DEMO + "/session" && ["GET", "POST"].includes(request.method)) {
        if (!token) return json({ status: "expired" }, 410);
        let update;
        if (request.method === "POST") {
          update = await readBody(request);
          const sections = ["products", "customers", "sales", "payments", "sale_items", "expenses", "movements"];
          if (!update || !Number.isSafeInteger(update.revision) || update.revision < 0 ||
              !update.state || !sections.every((name) => Array.isArray(update.state[name]))) {
            return json({ status: "invalid" }, 400);
          }
        }
        const result = await sessionRpc(env, update ? "write" : "read", token,
          update ? { p_state: update.state, p_revision: update.revision } : {});
        return json(result, { active: 200, conflict: 409, expired: 410 }[result.status] || 400);
      }
      return new Response("Not found", { status: 404 });
    } catch (error) {
      console.error("Demo unavailable", error.message);
      if (path === DEMO + "/session") return json({ status: "unavailable" }, 503);
      return html(demoMessage("تعذّر فتح التجربة", "الخدمة غير متاحة مؤقتًا. جرّب مرة ثانية بعد قليل.", product.loginRoute), 503);
    }
  },
};
