const http = require("node:http");
const https = require("node:https");
const fs = require("node:fs");
const path = require("node:path");

const HOST = process.env.FRONTEND_HOST || "127.0.0.1";
const PORT = Number(process.env.FRONTEND_PORT || 5500);
// Default to the LOCAL backend. Set API_UPSTREAM_URL to use a deployed backend.
const API_UPSTREAM_URL = process.env.API_UPSTREAM_URL ||
    `http://${process.env.API_HOST || "127.0.0.1"}:${Number(process.env.API_PORT || 5000)}`;
const API_UPSTREAM = new URL(API_UPSTREAM_URL);
const API_TRANSPORT = API_UPSTREAM.protocol === "https:" ? https : http;
const ROOT = __dirname;
const MIME_TYPES = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".ico": "image/x-icon",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".webp": "image/webp"
};

const server = http.createServer((request, response) => {
    if (request.url.startsWith("/api/")) {
        const upstreamPath = `${API_UPSTREAM.pathname.replace(/\/$/, "")}${request.url}`;
        const proxyRequest = API_TRANSPORT.request({
            protocol: API_UPSTREAM.protocol,
            hostname: API_UPSTREAM.hostname,
            port: API_UPSTREAM.port || undefined,
            path: upstreamPath,
            method: request.method,
            headers: { ...request.headers, host: API_UPSTREAM.host }
        }, proxyResponse => {
            response.writeHead(proxyResponse.statusCode || 502, proxyResponse.headers);
            proxyResponse.pipe(response);
        });
        proxyRequest.setTimeout(120000, () => proxyRequest.destroy(new Error("API request timed out.")));
        proxyRequest.on("error", error => {
            if (!response.headersSent) {
                response.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
                response.end(JSON.stringify({ success: false, message: `Backend API unavailable at ${API_UPSTREAM.origin}. Retry after the backend is available.` }));
            }
        });
        request.pipe(proxyRequest);
        return;
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
        response.writeHead(405, { Allow: "GET, HEAD" });
        return response.end("Method not allowed");
    }

    let pathname;
    try {
        pathname = decodeURIComponent(new URL(request.url, `http://${request.headers.host}`).pathname);
    } catch {
        response.writeHead(400);
        return response.end("Bad request");
    }

    const requestedPath = pathname === "/" ? "/index.html" : pathname;
    const filePath = path.resolve(ROOT, `.${requestedPath}`);
    if (filePath !== ROOT && !filePath.startsWith(`${ROOT}${path.sep}`)) {
        response.writeHead(403);
        return response.end("Forbidden");
    }

    fs.stat(filePath, (statError, stat) => {
        if (statError || !stat.isFile()) {
            response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
            return response.end("Not found");
        }

        response.writeHead(200, {
            "Content-Type": MIME_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff"
        });

        if (request.method === "HEAD") return response.end();
        fs.createReadStream(filePath).pipe(response);
    });
});

server.listen(PORT, HOST, () => {
    console.log(`DICSS frontend running at http://${HOST}:${PORT}; API proxy to ${API_UPSTREAM.origin}`);
});
