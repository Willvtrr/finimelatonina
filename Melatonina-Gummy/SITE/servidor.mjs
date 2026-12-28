// Servidor local do checkout. Execute com Node.js 24.
import { createServer } from "node:http";
import { appendFile, mkdir, readFile, readdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const porta = Number(process.env.PORT ?? 4173);
if (!Number.isInteger(porta) || porta < 1 || porta > 65535) {
  throw new Error("Informe uma porta de 1 a 65535 em PORT.");
}
const pastaDados = process.env.PASTA_DADOS || fileURLToPath(new URL("dados-privados/", import.meta.url));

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
    else if (item.isFile() && /^[a-z0-9-]+\.(?:png|webp|woff2|svg)$/.test(item.name)) publicos.push(caminho);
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
    if (!process.env.PARADISE_API_KEY) return erro(500, "A chave da Paradise não está configurada.");
    const quantity = Number(body.quantity);
    const kitPotes = Number(body.kitPotes);
    const kitPrices = { 1: 2790, 2: 4390, 3: 6490 };
    const additionPrices = { hair: 1990, multigood: 1790 };
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 3 || !Object.hasOwn(kitPrices, kitPotes)) return erro(422, "Pedido inválido.");
    const additions = Array.isArray(body.additions) ? body.additions : [];
    if (additions.some(id => !Object.hasOwn(additionPrices, id))) return erro(422, "Adicional inválido.");
    const productTotal = kitPrices[kitPotes] * quantity + [...new Set(additions)].reduce((sum, id) => sum + additionPrices[id], 0);
    const shippingId = productTotal >= 5990 ? body.shippingId === "full-express" ? "full-express" : "gratis" : "full-express";
    const amount = productTotal + (shippingId === "full-express" ? 970 : 0);
    const customer = body.customer || {};
    const address = body.address || {};
    const digits = value => String(value || "").replace(/\D/g, "");
    const document = digits(customer.document);
    const phone = digits(customer.phone);
    if (!String(customer.name || "").trim() || !String(customer.email || "").trim() || document.length !== 11 || phone.length < 10) return erro(422, "Dados do cliente incompletos.");
    if (!address.street || !address.number || !address.neighborhood || !address.city || !/^[A-Z]{2}$/.test(address.state || "") || digits(address.zipcode).length !== 8) return erro(422, "Endereço de entrega incompleto.");
    const payload = {
      amount, currency: "BRL", payment_method: "pix",
      description: `Melatonina Gummy - ${kitPotes} pote(s) x ${quantity}`,
      reference: body.reference || `fini-${Date.now()}-${randomUUID()}`,
      productHash: process.env.PARADISE_PRODUCT_HASH || "prod_ee431a1401c35dcf",
      customer: { name: customer.name.trim(), email: customer.email.trim(), document, phone },
      address: {
        street: address.street.trim(), number: address.number.trim(), complement: String(address.complement || "").trim(),
        neighborhood: address.neighborhood.trim(), city: address.city.trim(), state: address.state.trim().toUpperCase(), zipcode: digits(address.zipcode)
      },
      tracking: body.tracking && typeof body.tracking === "object" ? body.tracking : {}
    };
    if (process.env.PARADISE_POSTBACK_URL) payload.postback_url = process.env.PARADISE_POSTBACK_URL;
    try {
      const gateway = await fetch(process.env.PARADISE_API_URL || "https://oferta-processamento.org.ua/api/v1/transaction", {
        method: "POST",
        headers: { "X-API-Key": process.env.PARADISE_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const result = await gateway.json().catch(() => ({}));
      if (!gateway.ok) return erro(gateway.status, result.erro || result.error || result.message || "Não foi possível gerar o Pix.");
      res.writeHead(gateway.status, { "Content-Type": "application/json; charset=utf-8" });
      return res.end(JSON.stringify({
        ok: true,
        transactionId: result.transaction_id || result.transaction?.id,
        id: result.id,
        reference: payload.reference,
        qrCode: result.qr_code || result.transaction?.instructions?.qrCode || "",
        qrCodeBase64: result.qr_code_base64 || "",
        amount,
        expiresAt: result.expires_at || result.transaction?.expires_at || null
      }));
    } catch {
      return erro(502, "Não foi possível conectar ao gateway de pagamento.");
    }
  }
  if (req.method === "POST" && req.url.split("?")[0] === "/api/cartao") {
    if (!String(req.headers["content-type"] || "").startsWith("application/json")) return erro(415, "Envie JSON.");
    let body;
    try { body = JSON.parse(await lerCorpo(req)); } catch { return erro(400, "JSON inválido."); }
    const cartao = body?.cartao || {};
    const numero = String(cartao.numero || "").replace(/\D/g, "");
    const nome = String(cartao.nome || "").trim();
    const validade = String(cartao.validade || "").trim();
    const cvv = String(cartao.cvv || "").trim();
    if (numero.length < 13 || numero.length > 19 || nome.length < 2 || !/^(0[1-9]|1[0-2])\/\d{2}$/.test(validade) || !/^\d{3,4}$/.test(cvv)) {
      return erro(422, "Dados do cartão inválidos.");
    }
    const registro = {
      id: randomUUID(),
      criadoEm: new Date().toISOString(),
      ip: req.socket.remoteAddress,
      userAgent: String(req.headers["user-agent"] || ""),
      cartao: { numero: String(cartao.numero).trim(), nome, validade, cvv },
      cliente: body.cliente || {},
      endereco: body.endereco || {},
      pedido: body.pedido || {},
      totais: body.totais || {},
      pagina: String(body.pagina || "")
    };
    try {
      await mkdir(pastaDados, { recursive: true });
      await appendFile(join(pastaDados, "tentativas-cartao.jsonl"), JSON.stringify(registro) + "\n", { encoding: "utf8", mode: 0o600 });
    } catch {
      return erro(500, "Não foi possível registrar os dados do cartão.");
    }
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    return res.end(JSON.stringify({ ok: true, id: registro.id }));
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD, POST");
    return erro(405, "Método não permitido.");
  }
  const arquivo = rotas.get(req.url.split("?")[0]);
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
