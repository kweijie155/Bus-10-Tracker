// Serves the repo root on 127.0.0.1:8765 so the tests load index.html over http, then launches headless Chrome.
import http from "http";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import puppeteer from "puppeteer";

export const HERE = path.dirname(fileURLToPath(import.meta.url));
// BUS10_ROOT=/path/to/another/copy runs the same tests against that copy of the site (to compare with an older version).
export const ROOT = path.resolve(process.env.BUS10_ROOT || path.join(HERE, ".."));
export const LEAF = path.join(HERE, "node_modules", "leaflet", "dist") + "/";
export const PORT = 8765;
export const APP = `http://127.0.0.1:${PORT}/index.html`;

const TYPES = { ".html": "text/html", ".png": "image/png", ".webmanifest": "application/manifest+json", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };

export function serve(port = PORT) {
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(req.url, APP).pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(ok => server.listen(port, "127.0.0.1", () => ok(server)));
}

// Set CHROME=/path/to/chrome to use a system browser instead of puppeteer's own.
export const launch = () => puppeteer.launch({ headless: true, executablePath: process.env.CHROME || undefined, args: ["--no-sandbox", "--disable-gpu", "--no-proxy-server"] });
