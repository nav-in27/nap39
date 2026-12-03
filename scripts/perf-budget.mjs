#!/usr/bin/env node
/**
 * Automated Performance Budget Gate for nap39.
 *
 * Checks:
 *  1) Build-time per-route initial JavaScript bundle <= 200 KB gzipped (from `.next/`).
 *  2) Optional `--live --url http://127.0.0.1:3000` mode: measures real Chrome CDP LCP (< 1.5s)
 *     and wire-transferred JS (<= 200 KB) across routes.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import zlib from "node:zlib";

const MAX_ROUTE_JS_GZIP_KB = 200.0;
const MAX_LCP_MS = 1500;
const NEXT_DIR = path.resolve(process.cwd(), ".next");

function gzipSizeKb(filePath) {
  if (!fs.existsSync(filePath)) return 0;
  const buf = fs.readFileSync(filePath);
  return zlib.gzipSync(buf).length / 1024;
}

function rawSizeKb(filePath) {
  if (!fs.existsSync(filePath)) return 0;
  return fs.statSync(filePath).size / 1024;
}

function collectRouteBundles() {
  const buildManifestPath = path.join(NEXT_DIR, "build-manifest.json");
  if (!fs.existsSync(buildManifestPath)) {
    throw new Error(
      "Missing .next/build-manifest.json. Run `npx next build` before running perf-budget."
    );
  }

  const buildManifest = JSON.parse(fs.readFileSync(buildManifestPath, "utf8"));
  const rootFiles = buildManifest.rootMainFiles || [];
  const appServerDir = path.join(NEXT_DIR, "server", "app");
  const results = [];

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (entry.name !== "page_client-reference-manifest.js") {
        continue;
      }

      const relDir = path
        .relative(appServerDir, path.dirname(fullPath))
        .replace(/\\/g, "/");
      const routeDisplay =
        relDir === "(app)"
          ? "/"
          : `/${relDir.replace(/^\(app\)\//, "")}`;

      const manifestText = fs.readFileSync(fullPath, "utf8");
      const pageChunkMatches =
        manifestText.match(/static\/chunks\/[^"']+\.js/g) || [];
      const loadablePath = path.join(
        path.dirname(fullPath),
        "page",
        "react-loadable-manifest.json"
      );

      const asyncChunkSet = new Set();
      if (fs.existsSync(loadablePath)) {
        const loadable = JSON.parse(fs.readFileSync(loadablePath, "utf8"));
        for (const item of Object.values(loadable)) {
          for (const f of item.files || []) {
            asyncChunkSet.add(f);
          }
        }
      }

      const initialChunkSet = new Set(
        [...rootFiles, ...pageChunkMatches].filter(
          (f) => f.endsWith(".js") && !asyncChunkSet.has(f)
        )
      );

      let rawKb = 0;
      let gzipKb = 0;
      for (const relChunk of initialChunkSet) {
        const absChunk = path.join(NEXT_DIR, relChunk);
        rawKb += rawSizeKb(absChunk);
        gzipKb += gzipSizeKb(absChunk);
      }

      results.push({
        route: routeDisplay,
        chunkCount: initialChunkSet.size,
        asyncChunks: asyncChunkSet.size,
        rawKb: Number(rawKb.toFixed(1)),
        gzipKb: Number(gzipKb.toFixed(1)),
        passed: gzipKb <= MAX_ROUTE_JS_GZIP_KB,
      });
    }
  }

  walk(appServerDir);
  results.sort((a, b) => b.gzipKb - a.gzipKb);
  return results;
}

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);

  return candidates.find((p) => fs.existsSync(p)) ?? null;
}

async function runLiveLcpAudit(baseUrl, routes) {
  const chromePath = findChromeBinary();
  if (!chromePath) {
    console.warn(
      "[perf-budget] Chrome binary not found; skipping live CDP LCP check."
    );
    return [];
  }

  const cdpPort = 9229;
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "nap39-budget-"));
  const chromeProc = spawn(
    chromePath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  let ws = null;
  try {
    let pageTarget = null;
    for (let i = 0; i < 30; i += 1) {
      try {
        const res = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
        if (res.ok) {
          const list = await res.json();
          pageTarget = list.find((t) => t.type === "page") ?? null;
          if (pageTarget) break;
        }
      } catch {
        // Retry until CDP ready
      }
      await new Promise((r) => setTimeout(r, 200));
    }

    if (!pageTarget) {
      throw new Error("Could not connect to headless Chrome CDP.");
    }

    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });

    let msgId = 1;
    const pending = new Map();
    const listeners = new Map();

    ws.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method && listeners.has(msg.method)) {
        for (const fn of listeners.get(msg.method)) fn(msg.params);
      }
    });

    const send = (method, params = {}) => {
      const id = msgId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });
    };

    const on = (method, fn) => {
      if (!listeners.has(method)) listeners.set(method, []);
      listeners.get(method).push(fn);
    };

    await send("Page.enable");
    await send("Network.enable");
    await send("Runtime.enable");
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `
        window.__nap39Lcp = 0;
        new PerformanceObserver((list) => {
          const entries = list.getEntries();
          const last = entries[entries.length - 1];
          if (last) window.__nap39Lcp = last.startTime;
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      `,
    });

    const liveResults = [];
    for (const route of routes) {
      let encodedBytes = 0;
      const scriptIds = new Set();
      listeners.clear();
      on("Network.requestWillBeSent", (p) => {
        if (p.type === "Script") scriptIds.add(p.requestId);
      });
      on("Network.loadingFinished", (p) => {
        if (scriptIds.has(p.requestId)) {
          encodedBytes += p.encodedDataLength || 0;
        }
      });

      await send("Network.setCacheDisabled", { cacheDisabled: true });
      const loaded = new Promise((resolve) => on("Page.loadEventFired", resolve));
      await send("Page.navigate", { url: `${baseUrl}${route}` });
      await Promise.race([loaded, new Promise((r) => setTimeout(r, 12000))]);
      await new Promise((r) => setTimeout(r, 400));

      const evalRes = await send("Runtime.evaluate", {
        expression: `(() => {
          const nav = performance.getEntriesByType('navigation')[0];
          const lcp = window.__nap39Lcp || (nav ? nav.domComplete : 0);
          return { lcpMs: Math.round(lcp) };
        })()`,
        returnByValue: true,
      });

      const lcpMs = evalRes?.result?.value?.lcpMs ?? 0;
      const wireJsKb = Number((encodedBytes / 1024).toFixed(1));
      liveResults.push({
        route,
        lcpMs,
        wireJsKb,
        lcpPassed: lcpMs <= MAX_LCP_MS,
        wirePassed: wireJsKb <= MAX_ROUTE_JS_GZIP_KB,
      });
    }

    return liveResults;
  } finally {
    if (ws) {
      try {
        ws.close();
      } catch {
        // Ignore close error
      }
    }
    try {
      chromeProc.kill();
    } catch {
      // Ignore kill error
    }
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const liveFlag = args.includes("--live") || process.env.PERF_CHECK_LIVE === "1";
  const urlIdx = args.indexOf("--url");
  const baseUrl =
    urlIdx >= 0 && args[urlIdx + 1]
      ? args[urlIdx + 1].replace(/\/$/, "")
      : "http://127.0.0.1:3000";

  const routes = collectRouteBundles();
  console.log(
    `\n[perf-budget] Bundle check across ${routes.length} routes (budget: <= ${MAX_ROUTE_JS_GZIP_KB.toFixed(1)} KB gzipped):`
  );
  console.table(
    routes.map((r) => ({
      Route: r.route,
      Chunks: r.chunkCount,
      Async: r.asyncChunks,
      "Raw JS (KB)": r.rawKb,
      "Gzip JS (KB)": r.gzipKb,
      Status: r.passed ? "PASS" : "FAIL",
    }))
  );

  const failedBundles = routes.filter((r) => !r.passed);
  if (failedBundles.length > 0) {
    console.error(
      `\n[perf-budget] FAILED: ${failedBundles.length} route(s) exceeded ${MAX_ROUTE_JS_GZIP_KB} KB gzipped JS budget:`
    );
    for (const f of failedBundles) {
      console.error(`  - ${f.route}: ${f.gzipKb} KB gzipped`);
    }
    process.exit(1);
  }

  if (liveFlag) {
    const publicRoutes = ["/login", "/signup"];
    const live = await runLiveLcpAudit(baseUrl, publicRoutes);
    if (live.length > 0) {
      console.log(
        `\n[perf-budget] Live CDP LCP check (budget: LCP < ${MAX_LCP_MS}ms, Wire JS <= ${MAX_ROUTE_JS_GZIP_KB} KB):`
      );
      console.table(
        live.map((r) => ({
          Route: r.route,
          "LCP (ms)": r.lcpMs,
          "Wire JS (KB)": r.wireJsKb,
          Status: r.lcpPassed && r.wirePassed ? "PASS" : "FAIL",
        }))
      );
      const failedLive = live.filter((r) => !r.lcpPassed || !r.wirePassed);
      if (failedLive.length > 0) {
        console.error("[perf-budget] FAILED live LCP / wire budget check.");
        process.exit(1);
      }
    }
  }

  console.log("[perf-budget] All performance budgets passed.");
}

main().catch((error) => {
  console.error("[perf-budget] Error:", error.message);
  process.exit(1);
});
