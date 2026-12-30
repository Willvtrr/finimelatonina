import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import vm from "node:vm";
import worker, { enviarPedidoRastro } from "../src/index.js";
import { PRODUTOS_UPSELL, produtoUpsell, PRAZO_PIX_UPSELL_MS, MINIMO_PIX_CENTAVOS } from "../lib/upsell.js";
import pixProxy from "../api/upsell/pix.js";
import statusProxy from "../api/upsell/status.js";

// Nenhum teste pode acessar serviços reais, mesmo se esquecer de instalar um mock.
globalThis.fetch = async () => { throw new Error("Rede real bloqueada nos testes."); };
const schema = await readFile(new URL("../schema.sql", import.meta.url), "utf8");
const html = await readFile(new URL("../Melatonina-Gummy/SITE/obrigado.html", import.meta.url), "utf8");
const snapshot = {
  customer: { name: "Cliente Teste", email: "cliente@example.invalid", document: "12345678901", phone: "11999999999" },
  address: { street: "Rua Teste", number: "12", complement: "Apto 2", neighborhood: "Centro", city: "São Paulo", state: "SP", zipcode: "01001000" },
  products: [{ name: "Melatonina", quantity: 1, price: 64.9 }], total: 64.9
};
class D1Falso {
  constructor() { this.sqlite = new DatabaseSync(":memory:"); }
  prepare(sql) {
    const stmt = this.sqlite.prepare(sql);
    return { bind: (...args) => ({
      first: async () => stmt.get(...args) ?? null,
      all: async () => ({ results: stmt.all(...args) }),
      run: async () => ({ success: true, meta: { changes: Number(stmt.run(...args).changes) } })
    }) };
  }
  linha(reference, tabela = "pedidos_upsell") { return this.sqlite.prepare(`SELECT * FROM ${tabela} WHERE reference = ?`).get(reference); }
  quantidade() { return this.sqlite.prepare("SELECT COUNT(*) AS n FROM pedidos_upsell").get().n; }
}
function ambiente(t, status = "approved") {
  const DB = new D1Falso();
  DB.sqlite.exec(schema);
  DB.sqlite.exec(schema);
  DB.sqlite.prepare("INSERT INTO pedidos_pix (reference, criado_em, atualizado_em, status_pix, payload_rastro, cliente_nome, cliente_email, total) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run("original-pago", "2026-12-29T12:00:00Z", "2026-12-29T12:00:00Z", status, JSON.stringify(snapshot), snapshot.customer.name, snapshot.customer.email, 6490);
  t.after(() => DB.sqlite.close());
  return { DB, PARADISE_API_KEY: "paradise-ficticia", PARADISE_API_URL: "https://paradise.invalid/api/v1/transaction", RASTROCODE_API_KEY: "rastro-ficticia" };
}
function simular(t, { status = "pending", criar, consultar, rastro } = {}) {
  const chamadas = { criar: [], consultar: [], queries: [], rastro: [] };
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const u = new URL(url);
    if (u.hostname === "paradise.invalid") {
      assert.equal(new Headers(init.headers).get("X-API-Key"), "paradise-ficticia");
      if (init.method === "POST") {
        const body = JSON.parse(init.body);
        chamadas.criar.push(body);
        return criar ? criar(body) : Response.json({ status: "success", transaction_id: "transacao-upsell-" + chamadas.criar.length, qr_code: "000201-PIX-TESTE" });
      }
      assert.equal(u.pathname, "/api/v1/query");
      const porId = u.searchParams.get("action") === "get_transaction";
      assert.ok(porId || u.searchParams.get("action") === "list_transactions");
      chamadas.consultar.push(u.searchParams.get(porId ? "id" : "external_id"));
      chamadas.queries.push(u);
      if (consultar) return consultar(u);
      const transaction = { id: porId ? u.searchParams.get("id") : "transacao-consultada", status: typeof status === "function" ? status() : status };
      return Response.json(porId ? transaction : { transaction });
    }
    assert.equal(u.hostname, "app.rastrocode.site", "Mock impede destinos inesperados");
    chamadas.rastro.push({ url: u, init, body: JSON.parse(init.body) });
    return rastro ? rastro() : Response.json({ data: { id: "entrega-upsell", tracking_code: "RASTRO-UP-123" } }, { status: 201 });
  });
  return chamadas;
}
async function requisitar(env, path, body, options) {
  const req = new Request("https://loja.invalid" + path, options || (body === undefined ? {} : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
  }));
  const res = await worker.fetch(req, env, {});
  return { status: res.status, headers: res.headers, body: await res.json() };
}
const criar = (env, produto = "creatina", extras = {}) => requisitar(env, "/api/upsell/pix", { pedido: "original-pago", produto, ...extras });
const status = (env, reference) => requisitar(env, "/api/upsell/status?reference=" + encodeURIComponent(reference));

test("upsell: fonte única tem preços exatos, metade do preço cheio, nomes e imagens iguais ao HTML", async () => {
  assert.equal(PRODUTOS_UPSELL.length, 3);
  assert.equal(PRAZO_PIX_UPSELL_MS, 420000);
  for (const [i, produto] of PRODUTOS_UPSELL.entries()) {
    assert.equal(produto.precoCheio, [6990, 5490, 5490][i]);
    assert.equal(produto.preco, produto.precoCheio / 2);
    assert.equal(produto.preco / 100, [34.95, 27.45, 27.45][i]);
    assert.equal(produtoUpsell(produto.id), produto);
    const card = html.match(new RegExp(`<button[^>]+data-produto="${produto.id}"[\\s\\S]*?</button>`))[0];
    assert.ok(card.includes(`data-preco-cheio="${produto.precoCheio}"`));
    assert.ok(card.includes(`data-preco="${produto.preco}"`));
    assert.ok(card.includes(produto.nome));
    assert.ok(card.includes(`src="${encodeURI(produto.imagem)}"`));
    assert.ok(card.includes(`<del>R$ ${(produto.precoCheio / 100).toFixed(2).replace(".", ",")}</del>`));
    assert.ok(card.includes(`<strong>R$ ${(produto.preco / 100).toFixed(2).replace(".", ",")}</strong>`));
    await readFile(new URL("../Melatonina-Gummy/SITE/" + encodeURI(produto.imagem), import.meta.url));
  }
  assert.equal(produtoUpsell("__proto__"), undefined);
});

test("upsell: todo produto respeita o mínimo do Pix e custa metade do preço cheio", () => {
  assert.equal(MINIMO_PIX_CENTAVOS, 2000);
  for (const produto of PRODUTOS_UPSELL) {
    assert.ok(produto.preco >= MINIMO_PIX_CENTAVOS, produto.id);
    assert.equal(produto.preco * 2, produto.precoCheio, produto.id);
  }
});

test("upsell: schema idempotente, índices e defaults funcionam no D1 falso", async t => {
  const env = ambiente(t);
  simular(t);
  const { body } = await criar(env);
  env.DB.sqlite.exec(schema);
  assert.equal(env.DB.linha(body.reference).rastro_status, "pendente");
  assert.equal(env.DB.linha(body.reference).rastro_tentativas, 0);
  assert.equal(env.DB.linha(body.reference).rastro_tracking_code, null);
  const indices = env.DB.sqlite.prepare("PRAGMA index_list(pedidos_upsell)").all().map(x => x.name);
  assert.ok(indices.includes("idx_pedidos_upsell_pedido_origem"));
  assert.ok(indices.includes("idx_pedidos_upsell_rastro_status"));
});

test("upsell: POST reaproveita somente snapshot, cobra preço do servidor sem frete e retorna prazo de 7 min", async t => {
  const env = ambiente(t);
  const chamadas = simular(t);
  const original = env.DB.linha("original-pago", "pedidos_pix");
  for (const produto of PRODUTOS_UPSELL) {
    const antes = Date.now();
    const r = await criar(env, produto.id, { amount: 1, price: 1, customer: { name: "Adulterado" }, address: { city: "Adulterada" } });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("cache-control"), "no-store");
    assert.ok(Number.isFinite(Date.parse(r.headers.get("Date"))));
    assert.equal(r.body.ok, true);
    assert.equal(r.body.pedido, "original-pago");
    assert.equal(r.body.amount, produto.preco);
    assert.equal(r.body.produto, produto.id);
    assert.equal(r.body.nome, produto.nome);
    assert.equal(r.body.qrCode, "000201-PIX-TESTE");
    assert.match(r.body.reference, /^[a-zA-Z0-9._-]{1,120}$/);
    const prazo = Date.parse(r.body.expiraEm);
    assert.ok(prazo >= antes + 420000 && prazo <= Date.now() + 420000);
    const envio = chamadas.criar.at(-1);
    assert.deepEqual({ ...envio.customer, email: snapshot.customer.email }, snapshot.customer);
    assert.match(envio.customer.email, /^cliente\+up[0-9a-f]{32}@example\.invalid$/);
    assert.deepEqual(envio.address, snapshot.address);
    assert.equal(envio.amount, produto.preco);
    assert.equal(envio.reference, r.body.reference);
    assert.equal(envio.payment_method, "pix");
    assert.equal(envio.currency, "BRL");
    assert.match(envio.description, /Oferta exclusiva/);
    assert.ok(envio.description.includes(produto.nome));
    const linha = env.DB.linha(r.body.reference);
    assert.equal(linha.pedido_origem, "original-pago");
    assert.equal(linha.total, produto.preco);
    assert.equal(linha.nome_produto, produto.nome);
    assert.equal(linha.paradise_transaction_id, "transacao-upsell-" + chamadas.criar.length);
    assert.equal(linha.status_pix, "pending");
    assert.deepEqual(JSON.parse(linha.payload_rastro), {
      customer: snapshot.customer, address: snapshot.address,
      products: [{ name: produto.nome + " (Upsell)", price: produto.preco / 100, quantity: 1 }], total: produto.preco / 100
    });
    assert.equal(r.body.customer, undefined);
    assert.equal(r.body.payload_rastro, undefined);
    assert.ok(!JSON.stringify(r.body).includes(env.PARADISE_API_KEY));
  }
  assert.deepEqual(env.DB.linha("original-pago", "pedidos_pix"), original);
  assert.equal(chamadas.consultar.length, 0);
  assert.equal(chamadas.rastro.length, 0);
  const nova = await criar(env);
  assert.equal(env.DB.quantidade(), 4);
  assert.notEqual(nova.body.reference, chamadas.criar[0].reference);
});

test("upsell: e-mail + valor iguais geram cobranças independentes e só Paradise recebe aliases", async t => {
  const env = ambiente(t);
  const original = env.DB.linha("original-pago", "pedidos_pix");
  const cobrancas = new Map();
  const chamadas = simular(t, { status: "approved", criar: body => {
    // Reproduz a deduplicação real: reference/description diferentes não bastam.
    const chave = body.customer.email + ":" + body.amount;
    if (!cobrancas.has(chave)) cobrancas.set(chave, {
      status: "success", transaction_id: "PAR-" + (cobrancas.size + 1),
      id: body.reference, qr_code: "PIX-" + (cobrancas.size + 1)
    });
    return Response.json(cobrancas.get(chave));
  } });
  const respostas = await Promise.all([criar(env, "anti-acne"), criar(env, "hair")]);
  respostas.push(await criar(env, "hair")); // Nova tentativa do mesmo produto.
  assert.ok(respostas.every(r => r.status === 200));
  assert.equal(new Set(respostas.map(r => r.body.qrCode)).size, 3);
  const aliases = chamadas.criar.map(c => c.customer.email);
  assert.equal(new Set(aliases).size, 3);
  assert.ok(chamadas.criar.every(c => c.amount === 2745));
  for (const [i, r] of respostas.entries()) {
    assert.match(aliases[i], /^cliente\+up[0-9a-f]{32}@example\.invalid$/);
    assert.notEqual(aliases[i], snapshot.customer.email);
    const linha = env.DB.linha(r.body.reference);
    assert.equal(linha.cliente_email, snapshot.customer.email);
    assert.deepEqual(JSON.parse(linha.payload_rastro).customer, snapshot.customer);
    assert.ok(!JSON.stringify(r.body).includes(aliases[i]));
    const consulta = await status(env, r.body.reference);
    assert.equal(consulta.body.approved, true);
    assert.deepEqual(chamadas.rastro.at(-1).body.customer, snapshot.customer);
    assert.ok(!JSON.stringify(consulta.body).includes(aliases[i]));
  }
  assert.equal(env.DB.quantidade(), 3);
  assert.equal(chamadas.rastro.length, 3);
  assert.deepEqual(env.DB.linha("original-pago", "pedidos_pix"), original);
});

test("upsell: alias limita tamanho, preserva domínio e mantém e-mail sem @ válido", async t => {
  const env = ambiente(t);
  const chamadas = simular(t);
  const longo = "a".repeat(64) + "@" + "b".repeat(63) + "." + "c".repeat(63) + "." + "d".repeat(55) + ".com";
  for (const email of ["cliente+compras@example.invalid", "a".repeat(28) + ".restante@example.invalid", longo,
    "sem-arroba", "@dominio.invalid", "cliente@", "cliente@@dominio.invalid", "cliente nome@dominio.invalid"]) {
    const original = { ...snapshot, customer: { ...snapshot.customer, email } };
    env.DB.sqlite.prepare("UPDATE pedidos_pix SET payload_rastro = ?, cliente_email = ?").run(JSON.stringify(original), email);
    const r = await criar(env);
    assert.equal(r.status, 200);
    const alias = chamadas.criar.at(-1).customer.email;
    if (/^[^\s@]+@[^\s@]+$/.test(email)) {
      assert.match(alias, /^[^\s@]+\+up[0-9a-f]{32}@[^\s@]+$/);
      assert.equal(alias.split("@")[1], email.split("@")[1]);
      assert.ok(alias.length <= 254);
      assert.ok(alias.split("@")[0].length <= 64);
      assert.ok(!alias.includes(".+up"));
    } else assert.equal(alias, email);
    assert.equal(env.DB.linha(r.body.reference).cliente_email, email);
    assert.equal(JSON.parse(env.DB.linha(r.body.reference).payload_rastro).customer.email, email);
  }
});

test("upsell: nova tentativa após falha da Paradise usa outro alias", async t => {
  const env = ambiente(t);
  let falhar = true;
  const chamadas = simular(t, { criar: () => {
    if (falhar) throw new Error("Falha após receber a cobrança");
    return Response.json({ status: "success", transaction_id: "PAR-nova", qr_code: "PIX-novo" });
  } });
  assert.equal((await criar(env)).status, 502);
  falhar = false;
  assert.equal((await criar(env)).status, 200);
  assert.notEqual(chamadas.criar[0].customer.email, chamadas.criar[1].customer.email);
  assert.equal(env.DB.quantidade(), 1);
});

test("upsell: POST valida método, content-type, JSON, referência e produto antes da rede", async t => {
  const env = ambiente(t);
  const chamadas = simular(t);
  for (const [options, esperado] of [
    [{ method: "GET" }, 405], [{ method: "PUT", body: "{}" }, 405],
    [{ method: "POST", headers: { "Content-Type": "text/plain" }, body: "{}" }, 415],
    [{ method: "POST", headers: { "Content-Type": "application/json-invalid" }, body: "{}" }, 415],
    [{ method: "POST", headers: { "Content-Type": "application/json" }, body: "{" }, 400]
  ]) assert.equal((await requisitar(env, "/api/upsell/pix", undefined, options)).status, esperado);
  for (const body of [null, [], "x", {}, { pedido: 123, produto: "hair" }, { pedido: "<script>", produto: "hair" },
    { pedido: "a".repeat(121), produto: "hair" }, { pedido: "original-pago", produto: "__proto__" },
    { pedido: "original-pago", produto: "multigood" }, { pedido: "original-pago", produto: ["hair"] }]) {
    assert.equal((await requisitar(env, "/api/upsell/pix", body)).status, 422);
  }
  assert.equal((await criar(env, "hair", { pedido: "inexistente" })).status, 404);
  assert.equal(chamadas.criar.length + chamadas.consultar.length, 0);
  assert.equal(env.DB.quantidade(), 0);
});

test("upsell: pedido pendente só libera a oferta após aprovação real na Paradise", async t => {
  const env = ambiente(t, "pending");
  let aprovado = false;
  const chamadas = simular(t, { status: () => aprovado ? " APPROVED " : "pending" });
  assert.equal((await criar(env)).status, 409);
  assert.equal(env.DB.quantidade(), 0);
  assert.equal(chamadas.criar.length, 0);
  aprovado = true;
  assert.equal((await criar(env)).status, 200);
  assert.equal(env.DB.linha("original-pago", "pedidos_pix").status_pix, "approved");
  assert.match(env.DB.linha("original-pago", "pedidos_pix").pago_em, /-03:00$/);
  assert.deepEqual(chamadas.consultar, ["original-pago", "original-pago"]);
  assert.equal(chamadas.rastro.length, 0);
});

test("upsell: falhas de criação Paradise propagam status e não gravam lixo", async t => {
  const env = ambiente(t);
  for (const [resposta, esperado] of [
    [Response.json({ erro: "Cobrança recusada" }, { status: 422 }), 422],
    [new Response("indisponível", { status: 503 }), 503], [new Response("não JSON"), 502],
    [Response.json([]), 502], [Response.json({ status: "success" }), 502],
    ...[undefined, "", " ", {}, []].map(transaction_id => [Response.json({ status: "success", transaction_id, qr_code: "PIX-sem-ID" }), 502]),
    [null, 502]
  ]) {
    simular(t, { criar: () => { if (!resposta) throw new Error("rede privada"); return resposta.clone(); } });
    const r = await criar(env);
    assert.equal(r.status, esperado);
    assert.ok(r.body.erro);
    assert.equal(env.DB.quantidade(), 0);
    assert.ok(!JSON.stringify(r.body).includes("rede privada"));
  }
});

test("upsell: rejeita a mesma cobrança Paradise para produtos distintos, inclusive em paralelo", async t => {
  const env = ambiente(t);
  simular(t, { criar: () => Response.json({ status: "success", transaction_id: "pix-reutilizado", qr_code: "000201-PIX-REUTILIZADO" }) });
  const respostas = await Promise.all([criar(env, "anti-acne"), criar(env, "hair")]);
  assert.deepEqual(respostas.map(r => r.status).sort(), [200, 502]);
  const recusada = respostas.find(r => r.status === 502);
  assert.equal(recusada.body.ok, false);
  assert.match(recusada.body.erro, /já vinculad/);
  assert.equal(recusada.body.qrCode, undefined);
  assert.equal(env.DB.quantidade(), 1);
  assert.equal((await criar(env, "creatina")).status, 502);
  assert.equal(env.DB.quantidade(), 1);
});

test("upsell: não reaproveita cobrança Paradise já vinculada ao pedido original", async t => {
  const env = ambiente(t);
  env.DB.sqlite.prepare("UPDATE pedidos_pix SET paradise_transaction_id = ? WHERE reference = ?").run("pix-original", "original-pago");
  simular(t, { criar: () => Response.json({ status: "success", transaction_id: "pix-original", qr_code: "000201-PIX-ORIGINAL" }) });
  const r = await criar(env);
  assert.equal(r.status, 502);
  assert.equal(r.body.ok, false);
  assert.equal(r.body.qrCode, undefined);
  assert.equal(env.DB.quantidade(), 0);
  assert.equal(env.DB.linha("original-pago", "pedidos_pix").status_pix, "approved");
});

test("upsell: get_transaction vazio ou inválido retorna 502 sem alterar pagamento ou entrega", async t => {
  const env = ambiente(t);
  simular(t);
  const r = await criar(env, "hair");
  const antes = env.DB.linha(r.body.reference);
  for (const resposta of [null, [], {}, { transaction: null }, { transaction: {} },
    { status: " ", id: "pix" }, { status: "pending" }, { status: "approved", id: " " },
    { status: "approved", id: false }, { status: "approved", id: {} }, { status: 1, id: "pix" },
    { status: "approved", transaction_id: "pix" }, [{ status: "approved", id: "pix" }]]) {
    const chamadas = simular(t, { consultar: () => Response.json(resposta) });
    const consulta = await status(env, r.body.reference);
    assert.equal(consulta.status, 502);
    assert.equal(consulta.body.ok, false);
    assert.equal(consulta.body.status, undefined);
    assert.deepEqual(env.DB.linha(r.body.reference), antes);
    assert.equal(chamadas.queries[0].searchParams.get("action"), "get_transaction");
    assert.equal(chamadas.rastro.length, 0);
  }
  simular(t, { status: "approved" });
  assert.equal((await status(env, r.body.reference)).body.approved, true);
});

test("upsell: consulta ID salvo e codificado mesmo quando list_transactions por reference está vazio", async t => {
  const env = ambiente(t);
  const transactionId = "PAR-id/+?=& teste";
  const chamadas = simular(t, {
    criar: () => Response.json({ status: "success", transaction_id: transactionId, qr_code: "PIX-ID" }),
    consultar: u => {
      if (u.searchParams.get("action") === "list_transactions") return Response.json([]);
      assert.equal(u.searchParams.get("id"), transactionId);
      assert.equal(u.searchParams.has("external_id"), false);
      return Response.json({ id: transactionId, external_id: "reference-anterior-da-Paradise", status: " APPROVED " });
    }
  });
  const r = await criar(env);
  assert.equal(r.status, 200);
  assert.equal(env.DB.linha(r.body.reference).paradise_transaction_id, transactionId);
  const consulta = await status(env, r.body.reference);
  assert.equal(consulta.status, 200);
  assert.equal(consulta.body.reference, r.body.reference);
  assert.equal(consulta.body.approved, true);
  assert.equal(chamadas.queries[0].search, "?action=get_transaction&id=" + encodeURIComponent(transactionId));
  assert.equal(chamadas.rastro.length, 1);
  assert.equal(chamadas.rastro[0].body.transaction_id, r.body.reference);
  await status(env, r.body.reference);
  assert.equal(chamadas.queries.length, 1);
  assert.equal(chamadas.rastro.length, 1);
});

test("upsell: pedido legado sem ID salvo retorna 502 sem consultar por reference", async t => {
  const env = ambiente(t);
  const chamadas = simular(t);
  const r = await criar(env);
  for (const id of [null, "", " "]) {
    env.DB.sqlite.prepare("UPDATE pedidos_upsell SET paradise_transaction_id = ?").run(id);
    assert.equal((await status(env, r.body.reference)).status, 502);
  }
  assert.equal(chamadas.consultar.length, 0);
  assert.equal(chamadas.rastro.length, 0);
});

test("upsell: consulta por reference do pedido original mantém validação de resposta vazia", async t => {
  const env = ambiente(t, "pending");
  const chamadas = simular(t, { consultar: () => Response.json([]) });
  assert.equal((await criar(env)).status, 502);
  assert.equal(chamadas.queries[0].searchParams.get("action"), "list_transactions");
  assert.equal(chamadas.queries[0].searchParams.get("external_id"), "original-pago");
  assert.equal(chamadas.criar.length, 0);
  assert.equal(env.DB.linha("original-pago", "pedidos_pix").status_pix, "pending");
});

test("upsell: aceita QR em imagem e recusa snapshot/tabela indisponíveis antes de cobrar", async t => {
  const env = ambiente(t);
  const chamadas = simular(t, { criar: () => Response.json({ status: "success", transaction_id: "PAR-imagem", qr_code_base64: "imagem-ficticia" }) });
  const r = await criar(env);
  assert.equal(r.status, 200);
  assert.equal(r.body.qrCodeBase64, "imagem-ficticia");
  env.DB.sqlite.prepare("UPDATE pedidos_pix SET payload_rastro = ?").run("{}");
  assert.equal((await criar(env)).status, 409);
  env.DB.sqlite.prepare("UPDATE pedidos_pix SET payload_rastro = ?").run(JSON.stringify(snapshot));
  env.DB.sqlite.exec("DROP TABLE pedidos_upsell");
  assert.equal((await criar(env)).status, 503);
  assert.equal(chamadas.criar.length, 1);
});

test("upsell: status pendente/rejeitado/expirado não envia entrega", async t => {
  const env = ambiente(t);
  let situacao = "pending";
  const chamadas = simular(t, { status: () => situacao });
  const r = await criar(env);
  for (const valor of ["pending", "processing", "rejected", "expired", "cancelled", "paid"]) {
    situacao = valor;
    const consulta = await status(env, r.body.reference);
    assert.equal(consulta.body.approved, false);
    assert.equal(consulta.body.status, valor);
    assert.equal(consulta.body.entrega, undefined);
    assert.equal(env.DB.linha(r.body.reference).pago_em, null);
  }
  assert.equal(chamadas.rastro.length, 0);
});

test("upsell: approved envia contrato correto, guarda rastreio e polling repetido não duplica", async t => {
  const env = ambiente(t);
  const chamadas = simular(t, { status: " APPROVED " });
  const original = env.DB.linha("original-pago", "pedidos_pix");
  for (const produto of PRODUTOS_UPSELL) {
    const r = await criar(env, produto.id);
    const res = await status(env, r.body.reference);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true, reference: r.body.reference, status: "approved", approved: true,
      pedido: "original-pago", produto: produto.id, nome: produto.nome,
      entrega: { status: "enviado", trackingCode: "RASTRO-UP-123" } });
    const envio = chamadas.rastro.at(-1);
    assert.equal(envio.body.transaction_id, r.body.reference);
    assert.notEqual(envio.body.transaction_id, "original-pago");
    assert.match(envio.body.paid_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/);
    assert.deepEqual(envio.body.customer, snapshot.customer);
    assert.deepEqual(envio.body.address, snapshot.address);
    assert.deepEqual(envio.body.products, [{ name: produto.nome + " (Upsell)", quantity: 1, price: produto.preco / 100 }]);
    assert.equal(envio.body.total, envio.body.products.reduce((s, p) => s + p.price * p.quantity, 0));
    const headers = new Headers(envio.init.headers);
    assert.equal(headers.get("X-API-Key"), env.RASTROCODE_API_KEY);
    assert.equal(headers.get("Authorization"), null);
    assert.equal(headers.get("Content-Type"), "application/json");
    assert.equal(headers.get("Accept"), "application/json");
    assert.equal(envio.init.redirect, "manual");
    assert.ok(envio.init.signal instanceof AbortSignal);
    const linha = env.DB.linha(r.body.reference);
    assert.equal(linha.rastro_tentativas, 1);
    assert.equal(linha.rastro_http_status, 201);
    assert.equal(linha.rastro_order_id, "entrega-upsell");
    assert.equal(linha.rastro_tracking_code, "RASTRO-UP-123");
    assert.equal(linha.rastro_erro, null);
    assert.equal(linha.pago_em, envio.body.paid_at);
    const consultasAntes = chamadas.consultar.length;
    assert.deepEqual((await status(env, r.body.reference)).body, res.body);
    assert.equal(chamadas.consultar.length, consultasAntes);
    assert.deepEqual(env.DB.linha(r.body.reference), linha);
    assert.equal((await criar(env, produto.id)).status, 409);
  }
  assert.equal(chamadas.rastro.length, 3);
  assert.deepEqual(env.DB.linha("original-pago", "pedidos_pix"), original);
});

test("upsell: RastroCode 502/rede mantém aprovação e retenta com mesmo transaction_id e paid_at", async t => {
  const env = ambiente(t);
  let falha = "http";
  const chamadas = simular(t, { status: "approved", rastro: () => {
    if (falha === "http") return new Response("Falha", { status: 502 });
    if (falha === "rede") throw new Error("Privado");
    return Response.json({ tracking_code: "RECUPERADO" });
  } });
  const r = await criar(env);
  for (const modo of ["http", "rede", "ok"]) {
    falha = modo;
    const res = await status(env, r.body.reference);
    assert.equal(res.status, 200);
    assert.equal(res.body.approved, true);
    assert.equal(res.body.entrega.status, modo === "ok" ? "enviado" : "erro");
  }
  const linha = env.DB.linha(r.body.reference);
  assert.equal(linha.rastro_tentativas, 3);
  assert.equal(linha.rastro_tracking_code, "RECUPERADO");
  assert.equal(new Set(chamadas.rastro.map(x => x.body.transaction_id)).size, 1);
  assert.equal(new Set(chamadas.rastro.map(x => x.body.paid_at)).size, 1);
  await status(env, r.body.reference);
  assert.equal(chamadas.rastro.length, 3);
});

test("upsell: reserva atômica impede envios concorrentes", async t => {
  const env = ambiente(t);
  const entrou = Promise.withResolvers();
  const liberar = Promise.withResolvers();
  const chamadas = simular(t, { status: "approved", rastro: async () => { entrou.resolve(); await liberar.promise; return Response.json({ id: "unico" }); } });
  const r = await criar(env);
  const primeira = status(env, r.body.reference);
  await entrou.promise;
  const segunda = await status(env, r.body.reference);
  assert.equal(segunda.body.entrega.status, "enviando");
  liberar.resolve();
  assert.equal((await primeira).body.entrega.status, "enviado");
  assert.equal(chamadas.rastro.length, 1);
  assert.equal(env.DB.linha(r.body.reference).rastro_tentativas, 1);
  await assert.rejects(enviarPedidoRastro(env, r.body.reference, "tabela_invalida"));
});

test("upsell: consulta pendente atrasada não desfaz aprovação concorrente", async t => {
  const env = ambiente(t);
  const entrou = Promise.withResolvers();
  const liberar = Promise.withResolvers();
  let n = 0;
  const chamadas = simular(t, { consultar: async () => {
    if (++n === 1) { entrou.resolve(); await liberar.promise; return Response.json({ status: "pending", id: "transacao-upsell-1" }); }
    return Response.json({ status: "approved", id: "transacao-upsell-1" });
  } });
  const r = await criar(env);
  const lenta = status(env, r.body.reference);
  await entrou.promise;
  assert.equal((await status(env, r.body.reference)).body.approved, true);
  liberar.resolve();
  assert.equal((await lenta).body.approved, true);
  assert.equal(env.DB.linha(r.body.reference).status_pix, "approved");
  assert.equal(chamadas.rastro.length, 1);
});

test("upsell: falha Paradise vira 502 recuperável e referência/método inválidos não consultam", async t => {
  const env = ambiente(t);
  simular(t);
  const r = await criar(env);
  for (const resposta of [new Response("Falha", { status: 502 }), new Response("Não JSON"), Response.json("inválido"), null]) {
    simular(t, { consultar: () => { if (!resposta) throw new Error("Rede privada"); return resposta.clone(); } });
    const res = await status(env, r.body.reference);
    assert.equal(res.status, 502);
    assert.ok(res.body.erro);
    assert.equal(env.DB.linha(r.body.reference).status_pix, "pending");
    assert.equal(env.DB.linha(r.body.reference).rastro_tentativas, 0);
  }
  const chamadas = simular(t, { status: "approved" });
  for (const ref of ["", "<script>", "a".repeat(121)]) assert.equal((await status(env, ref)).status, 422);
  assert.equal((await status(env, "nao-existe")).status, 404);
  assert.equal((await requisitar(env, "/api/upsell/status", {})).status, 405);
  assert.equal(chamadas.consultar.length, 0);
  assert.equal((await status(env, r.body.reference)).body.approved, true);
});

function respostaVercel() {
  return { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(s) { this.statusCode = s; return this; }, json(b) { this.body = b; return this; } };
}
test("upsell: proxies preservam JSON, query, método, status e cabeçalhos", async t => {
  const chamadas = [];
  t.mock.method(globalThis, "fetch", async (url, init) => { chamadas.push({ url: new URL(url), init }); return Response.json({ ok: false, erro: "Pendente", detalhe: "mantido" }, { status: 409 }); });
  for (const body of [{ pedido: "original", produto: "hair" }, '{"pedido":"original","produto":"hair"}']) {
    const res = respostaVercel();
    await pixProxy({ method: "POST", body, headers: { "content-type": "application/json; charset=utf-8" } }, res);
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.detalhe, "mantido");
    assert.equal(res.headers["Cache-Control"], "no-store");
    const c = chamadas.at(-1);
    assert.equal(c.url.pathname, "/api/upsell/pix");
    assert.equal(c.init.method, "POST");
    assert.equal(c.init.headers["Content-Type"], "application/json; charset=utf-8");
    assert.deepEqual(JSON.parse(c.init.body), { pedido: "original", produto: "hair" });
  }
  for (const req of [{ method: "GET", query: { reference: "up-hair-123" } }, { method: "GET", url: "/api/upsell/status?reference=up-hair-123" }]) {
    const res = respostaVercel();
    await statusProxy(req, res);
    assert.equal(res.statusCode, 409);
    assert.equal(chamadas.at(-1).url.pathname, "/api/upsell/status");
    assert.equal(chamadas.at(-1).url.searchParams.get("reference"), "up-hair-123");
    assert.equal(chamadas.at(-1).init.method || "GET", "GET");
  }
});

test("upsell: proxies rejeitam métodos, JSON inválido e tratam erro de rede", async t => {
  for (const [proxy, req, esperado] of [[pixProxy, { method: "GET" }, 405], [statusProxy, { method: "POST" }, 405], [pixProxy, { method: "POST", body: "{" }, 400]]) {
    const res = respostaVercel(); await proxy(req, res); assert.equal(res.statusCode, esperado);
  }
  t.mock.method(globalThis, "fetch", async () => { throw new Error("Sem rede"); });
  for (const [proxy, req] of [[pixProxy, { method: "POST", body: {} }], [statusProxy, { method: "GET", query: { reference: "x" } }]]) {
    const res = respostaVercel(); await proxy(req, res); assert.equal(res.statusCode, 502);
  }
});

test("upsell: textos essenciais, QR local, acessibilidade e preservação da confirmação original", async () => {
  assert.ok(html.includes("Seu pedido já está em separação."));
  assert.ok(!html.includes("preparado com carinho"));
  for (const texto of ["código de rastreio será enviado por e-mail", "caixa de entrada", "spam", "lixeira", "Oferta relâmpago exclusiva", "Somente Pix", "50% OFF", "10 minutos", "7 minutos", "10:00", "07:00", "será enviado junto com o seu pedido", "api/pedidos/confirmar", "api/upsell/pix", "api/upsell/status", "navigator.clipboard.writeText", 'document.execCommand("copy")', "sessionStorage", "prefers-reduced-motion", "font-variant-numeric:tabular-nums", "aria-pressed", "focus-visible"]) assert.ok(html.includes(texto), texto);
  assert.equal((html.match(/<button[^>]*data-produto=/g) || []).length, 3);
  assert.ok(html.includes('<script src="vendor/qrcode.min.js"></script>'));
  const vendor = await readFile(new URL("../Melatonina-Gummy/SITE/vendor/qrcode.min.js", import.meta.url), "utf8");
  const ctx = vm.createContext({}); vm.runInContext(vendor, ctx);
  const qr = ctx.qrcode(0, "M"); qr.addData("PIX-TESTE"); qr.make();
  assert.match(qr.createDataURL(), /^data:image\/gif;base64,/);
});

// DOM e relógio determinísticos: exercitam o script entregue sem dependências/rede.
const scriptUpsell = html.match(/<script id="upsell-script">([\s\S]*?)<\/script>/)[1];
const drenar = async () => { for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve)); };
function navegador({ pedido = "original-pago", storage = new Map(), inicio = Date.parse("2026-12-29T12:00:00Z"), onFetch, semStorage = false } = {}) {
  let agora = inicio;
  let serial = 0;
  let idTimer = 0;
  const timers = new Map();
  const eventos = {};
  const chamadas = [];
  const elementos = {};
  function elemento() {
    const classes = new Set();
    return { hidden: false, disabled: false, textContent: "", value: "", attrs: {}, eventos: {}, style: {},
      classList: { toggle(c, sim) { if (sim) classes.add(c); else classes.delete(c); }, contains: c => classes.has(c) },
      setAttribute(k, v) { this.attrs[k] = v; },
      addEventListener(k, fn) { this.eventos[k] = fn; },
      focus() {}, scrollIntoView() {}, select() {}, remove() {}
    };
  }
  for (const match of html.matchAll(/<[^>]+id="([^"]+)"[^>]*>/g)) {
    elementos[match[1]] = elemento();
    elementos[match[1]].hidden = /\bhidden\b/.test(match[0]);
  }
  const cards = PRODUTOS_UPSELL.map(p => {
    const el = elemento();
    el.dataset = { produto: p.id, preco: String(p.preco) };
    const acao = elemento(), nome = elemento(); nome.textContent = p.nome;
    el.querySelector = sel => sel === ".produto-nome" ? nome : acao;
    return el;
  });
  const criarTimer = (fn, delay = 0, intervalo = false) => {
    const id = ++idTimer;
    timers.set(id, { fn, quando: agora + delay, intervalo: intervalo ? delay : 0 });
    return id;
  };
  class DataFalsa extends Date { constructor(...args) { super(...(args.length ? args : [agora])); } static now() { return agora; } }
  const contexto = vm.createContext({
    URLSearchParams, AbortController, AbortSignal, Date: DataFalsa,
    window: { location: { search: pedido ? "?pedido=" + encodeURIComponent(pedido) : "" }, addEventListener: (k, fn) => { eventos[k] = fn; } },
    document: { getElementById: id => elementos[id], querySelectorAll: () => cards, createElement: elemento, body: { appendChild() {} }, execCommand: () => true },
    sessionStorage: { getItem: k => { if (semStorage) throw new Error("Bloqueado"); return storage.get(k) || null; }, setItem: (k, v) => { if (semStorage) throw new Error("Bloqueado"); storage.set(k, v); } },
    navigator: { clipboard: { writeText: async valor => { contexto.copiado = valor; } } },
    qrcode: () => ({ addData() {}, make() {}, createDataURL: () => "data:image/gif;base64,TESTE" }),
    setTimeout: (fn, d) => criarTimer(fn, d), clearTimeout: id => timers.delete(id),
    setInterval: (fn, d) => criarTimer(fn, d, true), clearInterval: id => timers.delete(id),
    fetch: async (url, init) => {
      chamadas.push({ url, init });
      if (onFetch) {
        const custom = onFetch(url, init, { agora, serial });
        if (custom !== undefined) return custom;
      }
      if (init.method === "POST") {
        const { produto } = JSON.parse(init.body), p = produtoUpsell(produto);
        return Response.json({ ok: true, reference: `up-${produto}-${++serial}`, pedido, produto, nome: p.nome, amount: p.preco,
          qrCode: "PIX-COPIA-" + produto, qrCodeBase64: "", expiraEm: new Date(agora + 420000).toISOString()
        }, { headers: { Date: new Date(agora).toUTCString() } });
      }
      const reference = new URL(url, "https://loja.invalid/").searchParams.get("reference");
      return Response.json({ ok: true, reference, status: "pending", approved: false });
    }
  });
  vm.runInContext(scriptUpsell, contexto);
  return {
    contexto, elementos, cards, chamadas, storage, eventos, timers,
    get agora() { return agora; },
    async click(id) { await cards.find(c => c.dataset.produto === id).eventos.click(); await drenar(); },
    async tick(ms) {
      agora += ms;
      const vencidos = [...timers].filter(([, t]) => t.quando <= agora).sort((a, b) => a[1].quando - b[1].quando);
      for (const [id, timer] of vencidos) {
        if (!timers.has(id)) continue;
        if (timer.intervalo) timer.quando = agora + timer.intervalo; else timers.delete(id);
        timer.fn();
      }
      await drenar();
    },
    estado: () => JSON.parse(storage.get("melatonina:upsell:" + pedido)),
    postagens: () => chamadas.filter(c => c.init.method === "POST"),
    consultas: () => chamadas.filter(c => c.init.method !== "POST")
  };
}
function aprovado(reference, produto = "creatina") {
  return Response.json({ ok: true, reference, produto, nome: produtoUpsell(produto).nome, pedido: "original-pago", approved: true, status: "approved", entrega: { status: "enviado" } });
}

test("upsell UI: referência ausente/inválida esconde oferta sem iniciar chamadas", () => {
  for (const pedido of ["", "<script>", "x".repeat(121)]) {
    const n = navegador({ pedido });
    assert.equal(n.elementos.upsell.hidden, true);
    assert.equal(n.chamadas.length, 0);
    assert.equal(n.timers.size, 0);
  }
});

test("upsell UI: clique gera Pix com timeout de 65 s, QR local, copia código e recarga preserva timers e cobrança", async t => {
  const timeout = t.mock.method(AbortSignal, "timeout");
  const n = navegador();
  const fim = n.estado().ofertaFim;
  assert.equal(n.elementos["oferta-timer"].textContent, "10:00");
  await n.click("creatina");
  assert.equal(timeout.mock.callCount(), 1);
  assert.equal(timeout.mock.calls[0].arguments[0], 65000);
  assert.deepEqual(JSON.parse(n.postagens()[0].init.body), { pedido: "original-pago", produto: "creatina" });
  assert.equal(n.elementos["pix-painel"].hidden, false);
  assert.equal(n.elementos["pix-timer"].textContent, "07:00");
  assert.equal(n.elementos["pix-codigo"].value, "PIX-COPIA-creatina");
  assert.match(n.elementos["pix-qr"].src, /^data:image/);
  await n.elementos["pix-copiar"].eventos.click();
  assert.equal(n.contexto.copiado, "PIX-COPIA-creatina");
  assert.equal(n.elementos["pix-copiar"].textContent, "Copiado!");
  await n.tick(60000);
  n.eventos.pagehide();
  const r = navegador({ storage: n.storage, inicio: n.agora });
  await drenar();
  assert.equal(r.estado().ofertaFim, fim);
  assert.equal(r.postagens().length, 0);
  assert.equal(r.elementos["pix-timer"].textContent, "06:00");
  assert.equal(r.elementos["oferta-timer"].textContent, "09:00");
  assert.equal(r.estado().cobrancas.creatina.reference, n.estado().cobrancas.creatina.reference);
});

test("upsell UI: expira em 7 min, interrompe polling e permite nova cobrança dentro da oferta", async () => {
  const n = navegador();
  await n.click("creatina");
  const antiga = n.estado().cobrancas.creatina.reference;
  await n.tick(420001);
  assert.match(n.elementos["pix-status"].textContent, /prazo deste Pix expirou/);
  assert.equal(n.elementos["pix-repetir"].hidden, false);
  const consultas = n.consultas().length;
  await n.tick(10000);
  assert.equal(n.consultas().length, consultas);
  await n.elementos["pix-repetir"].eventos.click();
  await drenar();
  assert.notEqual(n.estado().cobrancas.creatina.reference, antiga);
  assert.equal(n.elementos["pix-timer"].textContent, "07:00");
});

test("upsell UI: oferta encerra em 10 min mas Pix válido pode ser aprovado depois", async () => {
  let pago = false;
  const n = navegador({ onFetch: (url, init) => {
    if (!init.method && pago) return aprovado(new URL(url, "https://loja.invalid").searchParams.get("reference"));
  } });
  await n.tick(9 * 60000);
  await n.click("creatina");
  await n.tick(60001);
  assert.ok(n.cards.every(c => c.disabled));
  assert.equal(n.elementos["oferta-prazo-texto"].textContent, "Oferta encerrada");
  assert.equal(n.elementos["pix-conteudo"].hidden, false);
  pago = true;
  await n.tick(4000);
  assert.equal(n.elementos["pix-titulo"].textContent, "Compra confirmada!");
  assert.match(n.elementos["pix-status"].textContent, /será enviado junto com o seu pedido/);
  assert.equal(n.estado().pagos.creatina, true);
});

test("upsell UI: aprovação em voo tem prioridade sobre expiração e recarga não reabre pago", async () => {
  const pendente = Promise.withResolvers();
  let reter = false;
  const n = navegador({ onFetch: (_, init) => { if (!init.method && reter) return pendente.promise; } });
  await n.click("creatina");
  reter = true;
  await n.tick(419900);
  await n.tick(300);
  assert.match(n.elementos["pix-status"].textContent, /última atualização/);
  pendente.resolve(aprovado(n.estado().cobrancas.creatina.reference));
  await drenar();
  assert.equal(n.elementos["pix-titulo"].textContent, "Compra confirmada!");
  assert.equal(n.cards[0].disabled, true);
  assert.equal(n.cards[1].disabled, false);
  const q = n.consultas().length;
  await n.tick(10000);
  assert.equal(n.consultas().length, q);
  const r = navegador({ storage: n.storage, inicio: n.agora });
  await drenar();
  assert.equal(r.elementos["pix-titulo"].textContent, "Compra confirmada!");
  assert.equal(r.elementos["pix-conteudo"].hidden, true);
  assert.equal(r.cards[0].disabled, true);
  assert.equal(r.consultas().length, 0);
});

test("upsell UI: recarga de Pix vencido reconcilia pagamento uma vez sem reiniciar o prazo", async () => {
  const n = navegador(); await n.click("hair");
  const reference = n.estado().cobrancas.hair.reference;
  n.eventos.pagehide();
  const r = navegador({ storage: n.storage, inicio: n.agora + 500000,
    onFetch: () => aprovado(reference, "hair") });
  await drenar();
  assert.equal(r.consultas().length, 1);
  assert.equal(r.elementos["pix-titulo"].textContent, "Compra confirmada!");
  assert.equal(r.estado().cobrancas.hair.expiraEm, n.estado().cobrancas.hair.expiraEm);
});

test("upsell UI: troca cancela consulta anterior, ignora resposta tardia e reutiliza Pix existente", async () => {
  const pendente = Promise.withResolvers();
  let reter = false;
  const n = navegador({ onFetch: (url, init) => {
    if (!init.method && url.includes("up-creatina") && reter) return pendente.promise;
  } });
  await n.click("creatina");
  reter = true;
  await n.tick(4000);
  const anterior = n.consultas().at(-1);
  await n.click("hair");
  assert.equal(anterior.init.signal.aborted, true);
  pendente.resolve(aprovado(n.estado().cobrancas.creatina.reference));
  await drenar();
  assert.equal(n.elementos["pix-nome"].textContent, "Gummy Hair");
  assert.equal(n.estado().pagos.hair, undefined);
  reter = false;
  await n.click("creatina");
  assert.equal(n.postagens().length, 2);
  const sinal = n.consultas().at(-1).init.signal;
  n.eventos.pagehide();
  const q = n.chamadas.length;
  await n.tick(20000);
  assert.equal(n.chamadas.length, q);
  assert.equal(sinal.aborted || n.timers.size === 0, true);
});

test("upsell UI: falhas de rede liberam cards e polling recupera de 502", async () => {
  let erroPost = true, erroGet = true;
  const n = navegador({ onFetch: (_, init) => {
    if (init.method === "POST" && erroPost) throw new TypeError("Sem rede");
    if (!init.method && erroGet) return Response.json({ erro: "Indisponível" }, { status: 502 });
  } });
  await n.click("hair");
  assert.ok(n.cards.every(c => !c.disabled));
  assert.match(n.elementos["oferta-mensagem"].textContent, /conexão/);
  erroPost = false;
  await n.click("hair");
  assert.match(n.elementos["pix-status"].textContent, /Tentaremos novamente/);
  erroGet = false;
  await n.tick(4000);
  assert.equal(n.elementos["pix-status"].textContent, "Aguardando pagamento…");
});

test("upsell UI + API: get_transaction inválido gera 502 e o polling seguinte confirma sem duplicar entrega", async t => {
  const env = ambiente(t);
  let invalido = true;
  const chamadas = simular(t, { consultar: u => Response.json(invalido
    ? { id: u.searchParams.get("id"), status: "" }
    : { id: u.searchParams.get("id"), status: "approved" }) });
  const n = navegador({ onFetch: (url, init) => worker.fetch(new Request(new URL(url, "https://loja.invalid/"), init), env, {}) });
  await n.click("hair");
  const reference = n.estado().cobrancas.hair.reference;
  assert.match(n.elementos["pix-status"].textContent, /Tentaremos novamente/);
  assert.equal(env.DB.linha(reference).status_pix, "pending");
  assert.equal(env.DB.linha(reference).pago_em, null);
  assert.equal(chamadas.rastro.length, 0);
  invalido = false;
  await n.tick(4000);
  assert.equal(n.elementos["pix-titulo"].textContent, "Compra confirmada!");
  assert.equal(env.DB.linha(reference).status_pix, "approved");
  assert.equal(chamadas.consultar.length, 2);
  assert.ok(chamadas.queries.every(u => u.searchParams.get("action") === "get_transaction"));
  await n.tick(10000);
  assert.equal(chamadas.rastro.length, 1);
  assert.equal(chamadas.consultar.length, 2);
});

test("upsell UI: timeout e conexão exibem mensagens distintas e permitem tentar novamente", async () => {
  const demora = "O Pix está demorando mais do que o normal. Toque no produto para tentar novamente.";
  const conexao = "Não foi possível conectar. Confira sua conexão e toque no produto para tentar novamente.";
  for (const [erro, mensagem] of [
    [new DOMException("Tempo esgotado", "TimeoutError"), demora],
    [new DOMException("Abortado", "AbortError"), demora],
    [new TypeError("Sem rede"), conexao],
    [new SyntaxError("JSON inválido"), conexao]
  ]) {
    let falhar = true;
    const n = navegador({ onFetch: (_, init) => {
      if (init.method !== "POST" || !falhar) return;
      if (erro.name === "SyntaxError") return new Response("não JSON");
      throw erro;
    } });
    await n.click("hair");
    assert.equal(n.elementos["oferta-mensagem"].textContent, mensagem, erro.name);
    assert.ok(n.cards.every(c => !c.disabled));
    falhar = false;
    await n.click("hair");
    assert.equal(n.postagens().length, 2);
    assert.equal(n.elementos["pix-painel"].hidden, false);
    assert.equal(n.elementos["oferta-mensagem"].hidden, true);
  }
});

test("upsell UI: QR base64, fallback de clipboard/storage e prazo com relógio local adiantado", async () => {
  const servidor = Date.parse("2026-12-29T12:00:00Z");
  const n = navegador({ semStorage: true, inicio: servidor + 3600000, onFetch: (_, init) => {
    if (init.method === "POST") return Response.json({ ok: true, reference: "up-hair-1", pedido: "original-pago", produto: "hair", nome: "Gummy Hair", amount: 2745,
      qrCode: "PIX", qrCodeBase64: "IMAGEM", expiraEm: new Date(servidor + 420000).toISOString()
    }, { headers: { Date: new Date(servidor).toUTCString() } });
  } });
  await n.click("hair");
  assert.equal(n.elementos["pix-timer"].textContent, "07:00");
  assert.equal(n.elementos["pix-qr"].src, "data:image/png;base64,IMAGEM");
  n.contexto.navigator.clipboard = undefined;
  await n.elementos["pix-copiar"].eventos.click();
  assert.equal(n.elementos["pix-copiar"].textContent, "Copiado!");
  await n.tick(60000);
  assert.equal(n.elementos["pix-timer"].textContent, "06:00");
});

test("upsell UI: compra permanece confirmada enquanto retenta apenas entrega, com limite e recuperação na recarga", async () => {
  let falhar = true;
  const n = navegador({ onFetch: (url, init) => {
    if (init.method) return;
    const reference = new URL(url, "https://loja.invalid").searchParams.get("reference");
    return Response.json({ ok: true, reference, pedido: "original-pago", produto: "creatina", approved: true, status: "approved", entrega: { status: falhar ? "erro" : "enviado" } });
  } });
  await n.click("creatina");
  assert.equal(n.elementos["pix-titulo"].textContent, "Compra confirmada!");
  assert.equal(n.consultas().length, 1);
  await n.tick(2000);
  await n.tick(2000);
  assert.equal(n.consultas().length, 3);
  await n.tick(10000);
  assert.equal(n.consultas().length, 3);
  assert.equal(n.estado().cobrancas.creatina.entregaPendente, true);
  n.eventos.pagehide();
  falhar = false;
  const r = navegador({ storage: n.storage, inicio: n.agora, onFetch: (url, init) => {
    if (!init.method) return aprovado(new URL(url, "https://loja.invalid").searchParams.get("reference"));
  } });
  assert.equal(r.elementos["pix-titulo"].textContent, "Compra confirmada!");
  assert.equal(r.elementos["pix-conteudo"].hidden, true);
  await r.tick(2000);
  assert.equal(r.estado().cobrancas.creatina.entregaPendente, false);
  await r.tick(10000);
  assert.equal(r.consultas().length, 1);
});
