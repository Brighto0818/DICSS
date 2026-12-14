const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const HOST = process.env.FRONTEND_HOST || "127.0.0.1";
const PORT = Number(process.env.FRONTEND_PORT || 5500);
const API_HOST = process.env.API_HOST || "127.0.0.1";
const API_PORT = Number(process.env.API_PORT || 5000);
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
        const proxyRequest = http.request({
            hostname: API_HOST,
            port: API_PORT,
            path: request.url,
            method: request.method,
            headers: { ...request.headers, host: `${API_HOST}:${API_PORT}` }
        }, proxyResponse => {
            response.writeHead(proxyResponse.statusCode || 502, proxyResponse.headers);
            proxyResponse.pipe(response);
        });
        proxyRequest.setTimeout(15000, () => proxyRequest.destroy(new Error("API request timed out.")));
        proxyRequest.on("error", error => {
            if (!response.headersSent) {
                response.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
                response.end(JSON.stringify({ success: false, message: `Backend API unavailable at ${API_HOST}:${API_PORT}. Start the backend and retry.` }));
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
    console.log(`DICSS frontend running at http://${HOST}:${PORT}; API proxy to http://${API_HOST}:${API_PORT}`);
});
