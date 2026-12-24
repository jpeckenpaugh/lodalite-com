// End-to-end test harness for Lodalite.com.
// Starts a static HTTP server for the repo root and a local wrangler dev
// Worker, runs the Playwright-driven Node test suite against them, and always
// tears down child processes (including wrangler's workerd child) on exit.
import { spawn } from "node:child_process";
import fsp from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TESTS_DIR = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(TESTS_DIR, "..");

const STATIC_PORT = readPort("STATIC_PORT", 4173);
const WIRE_PORT = readPort("WIRE_PORT", 8787);
const STATIC_HOST = "127.0.0.1";
const WIRE_HOST = "127.0.0.1";

function readPort(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`${name} must be an integer between 1 and 65535 (got ${raw})`);
  }
  return value;
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".wasm": "application/wasm",
  ".onnx": "application/octet-stream",
  ".map": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function createStaticServer() {
  return http.createServer(async (req, res) => {
    try {
      if (req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405, { Allow: "GET, HEAD" });
        res.end("Method Not Allowed");
        return;
      }
      const requestUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
      let pathname = decodeURIComponent(requestUrl.pathname);

      if (pathname === "/controller") {
        res.writeHead(301, { Location: `/controller/${requestUrl.search}` });
        res.end();
        return;
      }

      let relative = pathname.replace(/^\/+/, "");
      if (relative === "" || relative.endsWith("/")) relative += "index.html";
      const filePath = path.resolve(REPO_ROOT, relative);
      if (filePath !== REPO_ROOT && !filePath.startsWith(REPO_ROOT + path.sep)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }

      let stat;
      try {
        stat = await fsp.stat(filePath);
      } catch {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }
      if (stat.isDirectory()) {
        res.writeHead(301, { Location: `${pathname}/${requestUrl.search}` });
        res.end();
        return;
      }

      const data = await fsp.readFile(filePath);
      const type = MIME_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream";
      res.writeHead(200, {
        "Content-Type": type,
        "Content-Length": data.length,
        "Cache-Control": "no-store",
      });
      if (req.method === "HEAD") res.end();
      else res.end(data);
    } catch (error) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(`Static server error: ${error?.message || error}`);
    }
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function assertPortFree(port, host, label) {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", (error) => {
      if (error.code === "EADDRINUSE") {
        reject(
          new Error(
            `${label} port ${host}:${port} is already in use. Set ${label === "static" ? "STATIC_PORT" : "WIRE_PORT"} to a free port.`,
          ),
        );
      } else {
        reject(error);
      }
    });
    probe.once("listening", () => probe.close(() => resolve()));
    probe.listen(port, host);
  });
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.removeListener("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.removeListener("error", onError);
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, STATIC_HOST);
  });
}

async function waitForWorker(child, getLogs, timeoutMs = 60_000) {
  const startedAt = Date.now();
  let lastError = null;
  while (Date.now() - startedAt < timeoutMs) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(
        `wrangler exited before becoming ready (code=${child.exitCode}, signal=${child.signalCode})\n${getLogs()}`,
      );
    }
    try {
      const response = await fetch(`http://${WIRE_HOST}:${WIRE_PORT}/health`, {
        signal: AbortSignal.timeout(1500),
      });
      if (response.ok) return;
      lastError = new Error(`health returned ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await sleep(250);
  }
  throw new Error(
    `timed out waiting for wrangler health at http://${WIRE_HOST}:${WIRE_PORT}/health: ${lastError?.message || lastError}\n${getLogs()}`,
  );
}

function startWrangler() {
  const logs = [];
  const record = (chunk, stream) => {
    const text = chunk.toString();
    logs.push(`[wrangler ${stream}] ${text}`);
    if (logs.length > 200) logs.splice(0, logs.length - 200);
    if (process.env.DEBUG_SERVERS) process[stream === "stderr" ? "stderr" : "stdout"].write(text);
  };

  const child = spawn(
    "npx",
    ["wrangler", "dev", "--port", String(WIRE_PORT), "--local"],
    {
      cwd: REPO_ROOT,
      detached: true,
      env: {
        ...process.env,
        CI: process.env.CI || "1",
        WRANGLER_SEND_METRICS: "false",
        BROWSER: "none",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  child.stdout.on("data", (chunk) => record(chunk, "stdout"));
  child.stderr.on("data", (chunk) => record(chunk, "stderr"));
  child.on("error", (error) => {
    logs.push(`[wrangler error] ${error.message}`);
  });
  return { child, getLogs: () => logs.join("") };
}

async function stopProcessGroup(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    try {
      child.kill("SIGTERM");
    } catch {
      // Already gone.
    }
  }
  const stopped = await Promise.race([
    exited.then(() => true),
    sleep(5000).then(() => false),
  ]);
  if (!stopped) {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      try {
        child.kill("SIGKILL");
      } catch {
        // Already gone.
      }
    }
    await Promise.race([exited, sleep(1000)]);
  }
}

async function discoverTestFiles() {
  if (process.env.TEST_FILE) {
    return process.env.TEST_FILE.split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
  }
  const e2eDir = path.join(TESTS_DIR, "e2e");
  let entries = [];
  try {
    entries = await fsp.readdir(e2eDir);
  } catch {
    entries = [];
  }
  const files = entries
    .filter((name) => name.endsWith(".test.mjs"))
    .sort()
    .map((name) => path.join("e2e", name));
  return files.length > 0 ? files : ["e2e/remote-controller.test.mjs"];
}

function runTests(env, testFiles) {
  return new Promise((resolve) => {
    const args = ["--test", "--test-reporter=spec", "--test-concurrency=1"];
    if (process.env.TEST_NAME_PATTERN) {
      args.push("--test-name-pattern", process.env.TEST_NAME_PATTERN);
    }
    args.push(...testFiles);
    const testProc = spawn(process.execPath, args, {
      cwd: TESTS_DIR,
      env: { ...process.env, ...env },
      stdio: "inherit",
    });
    testProc.on("error", (error) => {
      console.error("Failed to start test process:", error);
      resolve(1);
    });
    testProc.on("exit", (code, signal) => {
      if (signal) resolve(1);
      else resolve(code ?? 1);
    });
  });
}

let server = null;
let wrangler = null;
let cleaningUp = false;

async function cleanup() {
  if (cleaningUp) return;
  cleaningUp = true;
  if (server) {
    await new Promise((resolve) => server.close(() => resolve()));
    if (typeof server.closeAllConnections === "function") server.closeAllConnections();
    server = null;
  }
  if (wrangler) {
    const { child } = wrangler;
    wrangler = null;
    await stopProcessGroup(child);
  }
}

async function handleSignal(signal) {
  console.error(`\nReceived ${signal}; cleaning up child processes…`);
  await cleanup();
  process.exit(130);
}

async function main() {
  process.once("SIGINT", () => void handleSignal("SIGINT"));
  process.once("SIGTERM", () => void handleSignal("SIGTERM"));

  let exitCode = 1;
  try {
    await assertPortFree(STATIC_PORT, STATIC_HOST, "static");
    await assertPortFree(WIRE_PORT, WIRE_HOST, "wire");

    server = createStaticServer();
    try {
      await listen(server, STATIC_PORT);
    } catch (error) {
      throw new Error(
        `Could not bind static server to ${STATIC_HOST}:${STATIC_PORT} (${error.code || error.message}). Set STATIC_PORT to a free port.`,
      );
    }

    wrangler = startWrangler();
    await waitForWorker(wrangler.child, wrangler.getLogs);

    const testFiles = await discoverTestFiles();
    console.log(`Static server: http://localhost:${STATIC_PORT}`);
    console.log(`Worker:        http://localhost:${WIRE_PORT} (${wrangler.child.pid})`);
    console.log(`Test files:    ${testFiles.join(", ")}`);

    exitCode = await runTests(
      {
        STATIC_PORT: String(STATIC_PORT),
        WIRE_PORT: String(WIRE_PORT),
        STATIC_BASE_URL: `http://localhost:${STATIC_PORT}`,
        WIRE_HTTP_URL: `http://localhost:${WIRE_PORT}`,
        WIRE_WS_URL: `ws://localhost:${WIRE_PORT}`,
      },
      testFiles,
    );

    if (exitCode !== 0) {
      console.error("\n--- wrangler log tail (for failure diagnostics) ---");
      console.error(wrangler.getLogs().slice(-8000));
    }
  } catch (error) {
    console.error(`Test harness error: ${error?.message || error}`);
    if (error?.code === "EADDRINUSE") {
      console.error("A port is already in use. Set STATIC_PORT and/or WIRE_PORT to free ports.");
    }
    exitCode = 1;
  } finally {
    await cleanup();
  }
  process.exit(exitCode);
}

void main();
