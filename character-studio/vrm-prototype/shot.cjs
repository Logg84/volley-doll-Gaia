// node shot.cjs modello.glb uscita.png [toon]   (richiede playwright e il bundle compare.js)
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const [model, out, toon] = process.argv.slice(2);
(async () => {
  const srv = http.createServer((q, r) => {
    const u = q.url.split("?")[0];
    if (u === "/") { r.setHeader("content-type", "text/html"); return r.end('<!doctype html><body><script src="/compare.js"></script>'); }
    if (u === "/compare.js") return r.end(fs.readFileSync(path.join(__dirname, "compare.js")));
    if (u === "/models/hero-candidate.glb") return r.end(fs.readFileSync(model));
    r.statusCode = 404; r.end();
  }).listen(8767);
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const p = await b.newPage({ viewport: { width: 1600, height: 1040 } });
  p.on("pageerror", (e) => console.log("errore:", e.message));
  await p.goto("http://localhost:8767/?hero=candidate" + (toon ? "&toon" : ""));
  await p.waitForFunction(() => window.done, null, { timeout: 180000 });
  console.log(JSON.stringify(await p.evaluate(() => window.done)));
  await p.screenshot({ path: out });
  await b.close(); srv.close();
})();
