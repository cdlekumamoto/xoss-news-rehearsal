// 確認用の画面（npm run dev）。SPEC.md §4。
// チェックが通らなくても画面を出す。ページを開き直すたびに組み立て直す。書くのは .cache/site/ だけ。
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildSite } from "./site.mjs";

const root = process.cwd();
const types = { "/index.html": "text/html; charset=utf-8", "/style.css": "text/css; charset=utf-8", "/scene.js": "text/javascript; charset=utf-8" };

function handler(req, res) {
  let path = new URL(req.url, "http://localhost").pathname;
  if (path === "/") path = "/index.html";
  if (!types[path]) { res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }); res.end("ありません"); return; }
  try {
    if (path === "/index.html") buildSite(root, { forDev: true });
    const body = readFileSync(join(root, ".cache", "site", path.slice(1)));
    res.writeHead(200, { "content-type": types[path], "cache-control": "no-store" });
    res.end(body);
  } catch (e) {
    res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
    res.end(`画面を組み立てられませんでした：${e.message}\nnpm test で理由を見てください。`);
  }
}

function listen(port) {
  const server = createServer(handler);
  server.once("error", (e) => {
    if (e.code === "EADDRINUSE" && port < 8090) listen(port + 1);
    else { console.error(e.message); process.exit(1); }
  });
  server.listen(port, "127.0.0.1", () => {
    console.log(`確認用の画面：http://localhost:${port}/`);
    console.log("記事を変えたら、ブラウザで再読み込みするだけで反映されます。止めるときは Ctrl+C。");
    console.log("このターミナルはこのまま使います。Claude Code や git は、別のターミナルで。");
  });
}
listen(8080);
