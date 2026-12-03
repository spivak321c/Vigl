#!/usr/bin/env node
import "dotenv/config";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkTrade } from "./src/checkTrade.js";
import { DEFAULT_POLICY } from "./src/policy.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, "public");
const FIXTURES = path.join(ROOT, "demo", "fixtures");
const MAX_BODY = 16 * 1024;
let policy = { ...DEFAULT_POLICY };
const MIME = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".svg":"image/svg+xml", ".png":"image/png", ".ico":"image/x-icon" };

const server = http.createServer(async (req, res) => {
  setSecurityHeaders(res);
  const url = new URL(req.url || "/", "http://localhost");
  try {
    if (url.pathname.startsWith("/api/")) {
      res.setHeader("Cache-Control", "no-store");
      await handleApi(req, res, url);
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      sendJson(res, 405, { error: "Method not allowed." });
      return;
    }
    await serveStatic(req, res, url.pathname);
  } catch (error) {
    if (!res.headersSent) sendJson(res, error.status || 500, { error: error.message || "Internal server error." });
    else res.end();
  }
});

async function handleApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/health") {
    sendJson(res, 200, {
      ok: true, service: "vigil", version: "0.2.0",
      coingeckoKeyConfigured: Boolean(process.env.COINGECKO_API_KEY),
      coingeckoPlan: process.env.COINGECKO_PLAN || "demo",
      solanaRpcConfigured: Boolean(process.env.SOLANA_RPC_URL),
      policyMode: "in-memory"
    });
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/policy") {
    sendJson(res, 200, { policy, mode: "in-memory" });
    return;
  }
  if (req.method === "PUT" && url.pathname === "/api/policy") {
    policy = validatePolicy(await readJson(req), policy);
    sendJson(res, 200, { policy, mode: "in-memory", message: "Policy updated for this server process." });
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/check") {
    const result = await checkTrade(await readJson(req), { policy });
    sendJson(res, 200, result);
    return;
  }
  if (req.method === "POST" && url.pathname.startsWith("/api/demo/")) {
    const scenario = url.pathname.slice("/api/demo/".length);
    if (scenario !== "safe" && scenario !== "risky") {
      sendJson(res, 404, { error: "Unknown demo scenario." });
      return;
    }
    const fixture = JSON.parse(await fs.readFile(path.join(FIXTURES, scenario + "-trade.json"), "utf8"));
    const result = await checkTrade(fixture.trade, {
      fixtures: { coingecko: fixture.coingecko, solana: fixture.solana, recordedAt: fixture.recordedAt },
      policy
    });
    result.demo = { fixture: true, label: fixture.label, notice: "Illustrative fixture data. Not live token intelligence and not an execution instruction." };
    sendJson(res, 200, result);
    return;
  }
  sendJson(res, 404, { error: "API route not found." });
}

function validatePolicy(body, current) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    const error = new Error("Policy must be a JSON object."); error.status = 400; throw error;
  }
  const next = { ...current };
  const numeric = ["maxPriceImpactPct","warnPriceImpactPct","minPoolLiquidityUsd","warnPoolLiquidityUsd","maxTopHolderPct","warnTopHolderPct"];
  for (const key of numeric) {
    if (body[key] === undefined) continue;
    if (typeof body[key] !== "number" || !Number.isFinite(body[key]) || body[key] < 0 || body[key] > 1_000_000_000) {
      const error = new Error(key + " must be a finite, non-negative number."); error.status = 400; throw error;
    }
    next[key] = body[key];
  }
  for (const key of ["blockOnLiveMintAuthority","blockOnLiveFreezeAuthority"]) {
    if (body[key] === undefined) continue;
    if (typeof body[key] !== "boolean") {
      const error = new Error(key + " must be boolean."); error.status = 400; throw error;
    }
    next[key] = body[key];
  }
  if (next.warnPriceImpactPct >= next.maxPriceImpactPct) {
    const error = new Error("Price warning threshold must be lower than the block threshold."); error.status = 400; throw error;
  }
  if (next.warnPoolLiquidityUsd <= next.minPoolLiquidityUsd) {
    const error = new Error("Pool warning threshold must be higher than the block floor."); error.status = 400; throw error;
  }
  if (next.warnTopHolderPct >= next.maxTopHolderPct) {
    const error = new Error("Holder warning threshold must be lower than the block threshold."); error.status = 400; throw error;
  }
  return next;
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) {
      const error = new Error("Request body exceeds 16 KB."); error.status = 413; throw error;
    }
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { const error = new Error("Request body must be valid JSON."); error.status = 400; throw error; }
}

async function serveStatic(req, res, pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); }
  catch { sendJson(res, 400, { error: "Invalid URL path." }); return; }
  const relative = decoded === "/" ? "index.html" : decoded.replace(/^\\/+/, "");
  const filename = path.resolve(PUBLIC, relative);
  if (filename !== PUBLIC && !filename.startsWith(PUBLIC + path.sep)) {
    sendJson(res, 403, { error: "Forbidden." }); return;
  }
  let stat;
  try { stat = await fs.stat(filename); if (!stat.isFile()) throw new Error("Not a file."); }
  catch { sendJson(res, 404, { error: "Not found." }); return; }
  res.writeHead(200, { "Content-Type": MIME[path.extname(filename).toLowerCase()] || "application/octet-stream", "Content-Length": stat.size, "Cache-Control": "public, max-age=300" });
  if (req.method === "HEAD") res.end();
  else res.end(await fs.readFile(filename));
}

function setSecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
}
function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(body) });
  res.end(body);
}

const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || "127.0.0.1";
server.listen(port, host, () => {
  console.log("Vigil control plane listening at http://" + host + ":" + port);
  if (host !== "127.0.0.1" && host !== "localhost") console.warn("Non-loopback bind requested. Add authentication and TLS before network exposure.");
});
