// Servidor local do checkout. Execute com Node.js 24.
import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { extname } from "node:path";
import { createParadiseTransaction } from "../../lib/paradise-transaction.js";

const porta = Number(process.env.PORT ?? 4173);
if (!Number.isInteger(porta) || porta < 1 || porta > 65535) {
  throw new Error("Informe uma porta de 1 a 65535 em PORT.");
}
function lerCorpo(req, limite = 65536) {
  return new Promise((resolve, reject) => {
    let tamanho = 0;
    const partes = [];
    req.on("data", parte => {
      tamanho += parte.length;
      if (tamanho > limite) { reject(new Error("Corpo grande demais.")); req.destroy(); return; }
      partes.push(parte);
    });
    req.on("end", () => resolve(Buffer.concat(partes).toString("utf8")));
    req.on("error", reject);
  });
}

const tipos = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2"
};
const publicos = ["index.html", "style.css", "app.js", "config.js", "vendor/vimeo-player.min.js"];
async function listarPublicos(pasta) {
  const itens = await readdir(new URL(pasta + "/", import.meta.url), { withFileTypes: true });
  for (const item of itens) {
    const caminho = pasta + "/" + item.name;
    if (item.isDirectory() && /^[a-z0-9-]+$/.test(item.name)) await listarPublicos(caminho);
    else if (item.isFile() && /^[A-Za-z0-9 _.,()-]+\.(?:png|jpe?g|webp|woff2|svg)$/i.test(item.name)) publicos.push(caminho);
  }
}
for (const pasta of ["assets", "fonts"]) await listarPublicos(pasta);

// Nenhum caminho da requisição é usado para abrir arquivos.
const rotas = new Map(publicos.map(nome => ["/" + nome, new URL(nome, import.meta.url)]));
rotas.set("/", rotas.get("/index.html"));
const origens = new Set(["127.0.0.1:" + porta, "localhost:" + porta]);
const servidor = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  function erro(status, mensagem) {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ erro: mensagem }));
  }
  if (!origens.has(req.headers.host)) return erro(403, "Acesso local apenas.");
  if (req.method === "POST" && req.url.split("?")[0] === "/api/transaction") {
    if (!String(req.headers["content-type"] || "").startsWith("application/json")) return erro(415, "Envie JSON.");
    let body;
    try { body = JSON.parse(await lerCorpo(req)); } catch { return erro(400, "JSON inválido."); }
    const result = await createParadiseTransaction(body, {
      ...process.env,
      LOCAL_CARD_DEMO: "true"
    });
    res.writeHead(result.status, { "Content-Type": "application/json; charset=utf-8" });
    return res.end(JSON.stringify(result.body));
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD, POST");
    return erro(405, "Método não permitido.");
  }
  let caminho;
  try {
    caminho = decodeURIComponent(req.url.split("?")[0]);
  } catch {
    return erro(400, "URL inválida.");
  }
  const arquivo = rotas.get(caminho);
  if (!arquivo) return erro(404, "Página não encontrada.");
  try {
    const conteudo = await readFile(arquivo);
    res.writeHead(200, {
      "Content-Type": tipos[extname(arquivo.pathname)],
      "Content-Length": conteudo.length
    });
    res.end(req.method === "HEAD" ? undefined : conteudo);
  } catch {
    erro(500, "Não foi possível abrir o arquivo da prévia.");
  }
});
servidor.listen(porta, "127.0.0.1", () => {
  console.log("Prévia local em http://127.0.0.1:" + porta);
});
