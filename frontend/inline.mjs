// dist içindeki JS ve CSS dosyalarını index.html içine gömer: tek dosya, çift tıklayınca da açılır.
import { readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";

const dist = new URL("./dist/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
let html = readFileSync(join(dist, "index.html"), "utf8");
const js = [], css = [];
html = html.replace(/<script[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, src) => { js.push(readFileSync(join(dist, src.replace(/^\.?\//, "")), "utf8")); return ""; });
html = html.replace(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, href) => { css.push(readFileSync(join(dist, href.replace(/^\.?\//, "")), "utf8")); return ""; });
html = html.replace("</head>", `<style>${css.join("\n")}</style>\n</head>`);
html = html.replace("</body>", `<script>${js.join("\n").replace(/<\/script/gi, "<\\/script")}</script>\n</body>`);
writeFileSync(join(dist, "index.html"), html);
if (existsSync(join(dist, "assets"))) rmSync(join(dist, "assets"), { recursive: true });
console.log("index.html tek dosya olarak hazırlandı:", (html.length / 1024).toFixed(0), "KB");
