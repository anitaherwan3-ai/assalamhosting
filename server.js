"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");

// Load .env file if present (cPanel environment variables also work directly)
const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let val = trimmed.slice(eqIndex + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8"
};

const API_ROUTES = {
  "/api/auth/session": "./api/auth/session.js",
  "/api/admin/users": "./api/admin/users.js",
  "/api/catalog/suppliers": "./api/catalog/suppliers.js",
  "/api/catalog/tariffs": "./api/catalog/tariffs.js",
  "/api/db-health": "./api/db-health.js",
  "/api/db-migrate": "./api/db-migrate.js",
  "/api/db-schema-status": "./api/db-schema-status.js",
  "/api/finance": "./api/finance.js",
  "/api/inventory": "./api/inventory.js",
  "/api/queue": "./api/queue.js",
  "/api/sales": "./api/sales.js"
};

function resolveApiHandler(pathname) {
  if (API_ROUTES[pathname]) {
    return require(API_ROUTES[pathname]);
  }
  if (pathname.startsWith("/api/auth/")) {
    return require("./api/auth/[...all].js");
  }
  return null;
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", chunk => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function enhanceResponse(res) {
  res.status = function status(code) {
    res.statusCode = code;
    return res;
  };
  res.json = function json(data) {
    if (!res.headersSent) {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
    }
    res.end(JSON.stringify(data));
    return res;
  };
  res.send = function send(data) {
    if (Buffer.isBuffer(data)) {
      res.end(data);
    } else if (typeof data === "object" && data !== null) {
      return res.json(data);
    } else {
      res.end(String(data ?? ""));
    }
    return res;
  };
  res.redirect = function redirect(statusOrUrl, maybeUrl) {
    const code = typeof statusOrUrl === "number" ? statusOrUrl : 302;
    const location = typeof statusOrUrl === "number" ? maybeUrl : statusOrUrl;
    res.statusCode = code;
    res.setHeader("Location", location);
    res.end();
    return res;
  };
  return res;
}

const ROOT_DIR = __dirname;

function serveStatic(req, res, pathname) {
  let relPath = pathname === "/" ? "/index.html" : pathname;
  try {
    relPath = decodeURIComponent(relPath);
  } catch (_) {
    res.statusCode = 400;
    return res.end("Bad Request");
  }

  // Prevent path traversal and block access to backend/internal files
  const normalized = path.posix.normalize(relPath);
  if (
    normalized.includes("..") ||
    normalized.startsWith("/api/") ||
    normalized.startsWith("/lib/") ||
    normalized.startsWith("/tests/") ||
    normalized.startsWith("/scripts/") ||
    normalized.startsWith("/config/") ||
    normalized === "/server.js" ||
    normalized === "/package.json" ||
    normalized === "/package-lock.json" ||
    normalized.startsWith("/.env")
  ) {
    res.statusCode = 403;
    return res.end("Forbidden");
  }

  let filePath = path.join(ROOT_DIR, normalized);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // Fallback to index.html for SPA routes without extension
    if (!path.extname(normalized)) {
      filePath = path.join(ROOT_DIR, "index.html");
    } else {
      res.statusCode = 404;
      return res.end("Not Found");
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  res.setHeader("Content-Type", MIME_TYPES[ext] || "application/octet-stream");
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  enhanceResponse(res);
  try {
    const host = req.headers.host || "localhost";
    const parsedUrl = new URL(req.url || "/", `http://${host}`);
    const pathname = parsedUrl.pathname;

    if (pathname.startsWith("/api/")) {
      const handler = resolveApiHandler(pathname);
      if (!handler) {
        return res.status(404).json({ ok: false, code: "NOT_FOUND", message: "API endpoint tidak ditemukan." });
      }

      const query = {};
      for (const [k, v] of parsedUrl.searchParams.entries()) {
        query[k] = v;
      }
      req.query = query;

      if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
        const raw = await readRawBody(req);
        req.rawBody = raw;
        const ct = String(req.headers["content-type"] || "").toLowerCase();
        if (raw.length > 0 && ct.includes("application/json")) {
          try {
            req.body = JSON.parse(raw.toString("utf8"));
          } catch (_) {
            return res.status(400).json({ ok: false, code: "INVALID_JSON", message: "Payload JSON tidak valid." });
          }
        } else if (raw.length > 0 && ct.includes("application/x-www-form-urlencoded")) {
          const params = new URLSearchParams(raw.toString("utf8"));
          req.body = Object.fromEntries(params.entries());
        } else {
          req.body = {};
        }
      }

      return await handler(req, res);
    }

    return serveStatic(req, res, pathname);
  } catch (err) {
    console.error("[CPANEL-SERVER] Unhandled error:", err);
    if (!res.headersSent) {
      res.status(500).json({ ok: false, code: "INTERNAL_ERROR", message: "Terjadi kesalahan pada server." });
    }
  }
});

const PORT = Number(process.env.PORT) || 3000;
server.listen(PORT, () => {
  console.log(`[Klinik Assalaam cPanel Server] berjalan di port ${PORT}`);
});

module.exports = server;
