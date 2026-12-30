import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import vm from "node:vm";
import { createParadiseTransaction, montarProdutosEntrega } from "../lib/paradise-transaction.js";
import worker, { agoraBrasiliaISO, enviarPedidoRastro } from "../src/index.js";
import transactionProxy from "../api/transaction.js";
import confirmarProxy from "../api/pedidos/confirmar.js";
import statusProxy from "../api/pix-status.js";

// Qualquer chamada sem mock falha, inclusive quando novos testes forem adicionados.
globalThis.fetch = async () => { throw new Error("Rede real bloqueada nos testes."); };
const schema = await readFile(new URL("../schema.sql", import.meta.url), "utf8");
const html = await readFile(new URL("../Melatonina-Gummy/SITE/obrigado.html", import.meta.url), "utf8");
const app = await readFile(new URL("../Melatonina-Gummy/SITE/app.js", import.meta.url), "utf8");
let sequencia = 0;

function dados(overrides = {}) {
  return {
    reference: "teste-" + ++sequencia,
    orderType: "melatonin", kitPotes: 3, quantity: 1, additions: [], shippingId: "gratis",
    customer: { name: " Cliente de Teste ", email: " cliente@example.invalid ", phone: "(11) 99999-9999", document: "123.456.789-01" },
    address: { street: " Rua de Teste ", number: " 123 ", neighborhood: " Centro ", city: " São Paulo ", state: " sp ", zipcode: "01001-000" },
    ...overrides
  };
}

// Adaptador D1 falso: apenas SQLite em memória, sem arquivos nem conexão remota.
class D1Falso {
  constructor() { this.sqlite = new DatabaseSync(":memory:"); }
  prepare(sql) {
    const statement = this.sqlite.prepare(sql);
    return { bind: (...args) => ({
      first: async () => statement.get(...args) ?? null,
      all: async () => ({ results: statement.all(...args) }),
      run: async () => ({ success: true, meta: { changes: Number(statement.run(...args).changes) } })
    }) };
  }
  linha(reference) { return this.sqlite.prepare("SELECT * FROM pedidos_pix WHERE reference = ?").get(reference); }
}

function ambiente(t, comTabela = true) {
  const DB = new D1Falso();
  if (comTabela) { DB.sqlite.exec(schema); DB.sqlite.exec(schema); }
  t.after(() => DB.sqlite.close());
  return { DB, PARADISE_API_KEY: "paradise-ficticia", PARADISE_API_URL: "https://paradise.invalid/api/v1/transaction", RASTROCODE_API_KEY: "rastro-ficticia" };
}

function simularApis(t, { status = "approved", rastro = () => Response.json({ data: { id: "entrega-teste" } }, { status: 201 }) } = {}) {
  const chamadas = { paradise: [], rastro: [] };
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const endereco = new URL(url);
    if (endereco.hostname === "paradise.invalid") {
      chamadas.paradise.push({ url: endereco, init });
      if (init.method === "POST") return Response.json({ status: "success", transaction_id: "pix-teste", qr_code: "pix-ficticio" });
      assert.equal(endereco.pathname, "/api/v1/query");
      assert.equal(endereco.searchParams.get("action"), "list_transactions");
      return Response.json({ transaction: { id: "pix-teste", status: typeof status === "function" ? status() : status } });
    }
    assert.ok(endereco.hostname === "app.rastrocode.site" || endereco.hostname === "rastro.invalid", "Destino inesperado no mock");
    chamadas.rastro.push({ url: String(url), init, body: JSON.parse(init.body) });
    return rastro();
  });
  return chamadas;
}

async function requisitar(env, path, body) {
  const request = new Request("https://loja.invalid" + path, body === undefined ? {} : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
  });
  const response = await worker.fetch(request, env, {});
  return { status: response.status, headers: response.headers, body: await response.json() };
}

async function criar(env, overrides) {
  const pedido = dados(overrides);
  const resposta = await requisitar(env, "/api/transaction", pedido);
  assert.equal(resposta.status, 200);
  assert.equal(resposta.body.ok, true);
  return { reference: pedido.reference, resposta };
}

const statusPix = (env, reference) => requisitar(env, "/api/pix-status?reference=" + encodeURIComponent(reference));
const confirmar = (env, reference) => requisitar(env, "/api/pedidos/confirmar", { reference });
const centavos = valor => Math.round(valor * 100);
const soma = itens => itens.reduce((total, item) => total + centavos(item.price) * item.quantity, 0);

function validarEntrega(entrega, amount) {
  assert.equal(soma(entrega.products), amount);
  assert.equal(centavos(entrega.total), amount);
  assert.match(entrega.customer.phone, /^\d{11}$/);
  assert.match(entrega.customer.document, /^\d{11}$/);
  assert.match(entrega.address.zipcode, /^\d{8}$/);
  assert.equal(entrega.address.state, "SP");
  assert.equal(entrega.address.complement, "");
  assert.equal(entrega.customer.name, "Cliente de Teste");
  for (const item of entrega.products) {
    assert.equal(Number(item.price.toFixed(2)), item.price);
    assert.ok(Number.isInteger(item.quantity) && item.quantity > 0);
  }
}

test("matriz de kits, catálogo, adicionais, fretes e descontos mantém os totais exatos", async t => {
  const env = ambiente(t);
  env.LOCAL_CARD_DEMO = "true";
  const chamadas = simularApis(t);
  const kits = { 1: 2790, 2: 4390, 3: 6490 };
  const catalogo = {
    creatina: ["Creatina Gummy", 5990], "anti-acne": ["Anti Acne Gummy", 3490], hair: ["Gummy Hair", 3790],
    "kids-imune": ["Kids Imune", 3790], multigood: ["MultiGood", 2690], "vitamina-c": ["Vitamina C", 1790]
  };
  const descontos = [{}, { demoPixDiscount: true }, { cardDeclinePixDiscount: true }];
  const casos = [];
  const nomeKit = n => `Melatonina Gummy - Kit ${n} ${n === 1 ? "pote" : "potes"}`;
  const adicionais = [[], ...Object.keys(catalogo).map(id => [id]), ["creatina", "hair"], Object.keys(catalogo), ["hair", "hair"]];
  for (const kitPotes of [1, 2, 3]) for (const quantity of [1, 2, 3]) for (const additions of adicionais) {
    if (kitPotes === 3 && quantity === 3 && new Set(additions).size > 2) continue;
    casos.push({
      body: { kitPotes, quantity, additions },
      itens: [{ name: nomeKit(kitPotes), quantity, price: kits[kitPotes] }, ...[...new Set(additions)].map(id => ({ name: catalogo[id][0], quantity: 1, price: catalogo[id][1] }))]
    });
  }
  for (const [catalogProductId, [name, price]] of Object.entries(catalogo)) {
    for (const quantity of [1, 2, 3]) for (const melatoninKitPotes of [null, 1, 2, 3]) {
      casos.push({ body: { orderType: "catalog", catalogProductId, quantity, melatoninKitPotes }, itens: [
        { name, quantity, price }, ...(melatoninKitPotes ? [{ name: nomeKit(melatoninKitPotes), quantity: 1, price: kits[melatoninKitPotes] }] : [])
      ] });
    }
  }
  let verificacoes = 0;
  for (const caso of casos) for (const shippingId of ["gratis", "full-express"]) for (const desconto of descontos) {
    const body = dados({ ...caso.body, shippingId, ...desconto });
    const result = await createParadiseTransaction(body, env);
    assert.equal(result.body.ok, true);
    const subtotal = caso.itens.reduce((total, item) => total + item.price * item.quantity, 0);
    const frete = subtotal < 5990 || shippingId === "full-express" ? 970 : 0;
    const temDesconto = Object.keys(desconto).length > 0;
    const esperado = subtotal - (temDesconto ? subtotal / 10 : 0) + frete;
    assert.equal(result.body.amount, esperado);
    assert.equal(result.body.discountAmount, temDesconto ? subtotal / 10 : 0);
    validarEntrega(result.body.entrega, esperado);
    assert.deepEqual(result.body.entrega.customer, JSON.parse(chamadas.paradise.at(-1).init.body).customer);
    assert.deepEqual(result.body.entrega.address, JSON.parse(chamadas.paradise.at(-1).init.body).address);
    assert.deepEqual(result.body.entrega.products, [
      ...caso.itens.map(item => ({ ...item, price: (temDesconto ? item.price * 9 / 10 : item.price) / 100 })),
      ...(frete ? [{ name: "Frete Full Express", quantity: 1, price: 9.7 }] : [])
    ]);
    verificacoes += 1;
  }
  t.diagnostic(`${verificacoes} combinações verificadas, sem acesso à rede.`);
  assert.equal(chamadas.rastro.length, 0);
});

test("arredondamento distribui centavos sem alterar a quantidade do último produto", () => {
  for (const price of [104, 105, 106, 107]) for (const quantity of [1, 2, 3]) {
    const resultado = montarProdutosEntrega([{ name: "Produto de teste", quantity, price }], Math.round(price * quantity / 10), 970);
    assert.equal(soma(resultado.products), price * quantity - Math.round(price * quantity / 10) + 970);
    assert.equal(resultado.products.filter(item => item.name === "Produto de teste").reduce((qtd, item) => qtd + item.quantity, 0), quantity);
  }
});

test("validações do Pix continuam rejeitando pedidos e descontos indevidos antes da rede", async () => {
  for (const extra of [{ quantity: 4 }, { kitPotes: 4 }, { additions: ["inexistente"] }, { kitPotes: 3, quantity: 3, additions: ["hair", "creatina", "multigood"] }, { demoPixDiscount: true }, { reference: "pedido inválido" }]) {
    const resultado = await createParadiseTransaction(dados(extra), { PARADISE_API_KEY: "ficticia" });
    assert.equal(resultado.status, 422);
  }
});

test("Worker salva snapshot imutável e não o expõe ao navegador", async t => {
  const env = ambiente(t);
  simularApis(t);
  const { reference, resposta } = await criar(env, { address: { ...dados().address, complement: " Sala 2 " } });
  const linha = env.DB.linha(reference);
  assert.equal(linha.rastro_status, "pendente");
  assert.equal(linha.status_pix, "pending");
  assert.equal(linha.rastro_tentativas, 0);
  assert.equal(linha.paradise_transaction_id, "pix-teste");
  assert.equal(linha.total, resposta.body.amount);
  assert.equal(JSON.parse(linha.payload_rastro).address.complement, "Sala 2");
  assert.equal(resposta.body.entrega, undefined);
  assert.equal(resposta.headers.get("cache-control"), "no-store");
  await criar(env, { reference, kitPotes: 1 });
  assert.equal(env.DB.linha(reference).payload_rastro, linha.payload_rastro);
  assert.ok(!JSON.stringify(resposta.body).includes(env.RASTROCODE_API_KEY));
});

test("tabela ausente não impede gerar Pix nem retornar aprovação", async t => {
  const env = ambiente(t, false);
  simularApis(t);
  const logs = [];
  t.mock.method(console, "log", msg => logs.push(msg));
  const { reference } = await criar(env);
  const aprovado = await statusPix(env, reference);
  assert.equal(aprovado.status, 200);
  assert.equal(aprovado.body.approved, true);
  assert.equal(aprovado.body.pedido.status, "erro");
  assert.ok(logs.length >= 2);
  assert.ok(!logs.join().includes("cliente@example.invalid"));
  assert.ok(!logs.join().includes(env.RASTROCODE_API_KEY));
});

test("aprovação envia contrato correto à RastroCode e polling repetido não duplica", async t => {
  const env = ambiente(t);
  const chamadas = simularApis(t, { status: " APPROVED " });
  const { reference } = await criar(env, { cardDeclinePixDiscount: true, additions: ["creatina"], shippingId: "full-express" });
  const resposta = await statusPix(env, reference);
  assert.equal(resposta.status, 200);
  assert.deepEqual(resposta.body.pedido, { status: "enviado" });
  assert.equal(resposta.body.transactionId, "pix-teste");
  const envio = chamadas.rastro[0];
  assert.equal(envio.url, "https://app.rastrocode.site/api/v1/orders");
  const headers = new Headers(envio.init.headers);
  assert.equal(headers.get("X-API-Key"), env.RASTROCODE_API_KEY);
  assert.equal(headers.get("Authorization"), null);
  assert.equal(headers.get("Content-Type"), "application/json");
  assert.equal(headers.get("Accept"), "application/json");
  assert.equal(envio.init.method, "POST");
  assert.equal(envio.body.transaction_id, reference);
  assert.match(envio.body.paid_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/);
  validarEntrega(envio.body, env.DB.linha(reference).total);
  const linha = env.DB.linha(reference);
  assert.equal(linha.status_pix, "approved");
  assert.equal(linha.rastro_http_status, 201);
  assert.equal(linha.rastro_order_id, "entrega-teste");
  assert.equal(linha.rastro_erro, null);
  assert.equal(linha.rastro_tentativas, 1);
  assert.ok(linha.pago_em);
  await statusPix(env, reference);
  await confirmar(env, reference);
  assert.equal(chamadas.rastro.length, 1);
  assert.equal(env.DB.linha(reference).pago_em, linha.pago_em);
});

test("horário de Brasília converte UTC e a virada do dia corretamente", () => {
  assert.equal(agoraBrasiliaISO(new Date("2026-11-16T13:30:00Z")), "2026-11-16T10:30:00-03:00");
  assert.equal(agoraBrasiliaISO(new Date("2026-01-01T01:02:03Z")), "2025-12-31T22:02:03-03:00");
});

test("2xx sem JSON, vazio e diferentes posições de id são aceitos", async t => {
  const env = ambiente(t);
  const respostas = [new Response("Recebido", { status: 202 }), new Response(null, { status: 204 }), ...[
    { order_id: "o1" }, { id: 123 }, { data: { order_id: "o3" } }, { order: { id: "o4" } }, { data: { order: { id: "o5" } } }
  ].map(body => Response.json(body))];
  simularApis(t, { rastro: () => respostas.shift() });
  for (const esperado of [null, null, "o1", "123", "o3", "o4", "o5"]) {
    const { reference } = await criar(env);
    assert.equal((await statusPix(env, reference)).body.pedido.status, "enviado");
    assert.equal(env.DB.linha(reference).rastro_order_id, esperado);
  }
});

test("guarda o tracking_code retornado pela RastroCode", async t => {
  const env = ambiente(t);
  simularApis(t, { rastro: () => Response.json({ success: true, data: { transaction_id: "x", tracking_code: "RASTRO-123", status: "paid" } }, { status: 201 }) });
  const { reference } = await criar(env);
  const resposta = await statusPix(env, reference);
  assert.equal(resposta.body.pedido.status, "enviado");
  assert.equal(resposta.body.pedido.trackingCode, "RASTRO-123");
  assert.equal(env.DB.linha(reference).rastro_tracking_code, "RASTRO-123");
});

test("não-2xx mantém o Pix aprovado e a confirmação posterior reenvia", async t => {
  const env = ambiente(t);
  env.RASTROCODE_API_URL = "https://rastro.invalid/orders";
  let falhar = true;
  const chamadas = simularApis(t, { rastro: () => falhar ? new Response("x".repeat(5000), { status: 422 }) : Response.json({ order_id: "recuperado" }) });
  const { reference } = await criar(env);
  const resposta = await statusPix(env, reference);
  assert.equal(resposta.status, 200);
  assert.equal(resposta.body.approved, true);
  assert.deepEqual(resposta.body.pedido, { status: "erro" });
  const linha = env.DB.linha(reference);
  assert.equal(linha.rastro_erro, "HTTP 422");
  assert.equal(linha.rastro_http_status, 422);
  assert.equal(linha.rastro_resposta.length, 4000);
  assert.equal(linha.rastro_tentativas, 1);
  falhar = false;
  const consultasAntes = chamadas.paradise.length;
  const recuperado = await confirmar(env, reference);
  assert.deepEqual(recuperado.body, { ok: true, pago: true, reference, pedido: { status: "enviado" } });
  assert.equal(chamadas.paradise.length, consultasAntes);
  assert.equal(chamadas.rastro.length, 2);
  assert.equal(chamadas.rastro[1].url, env.RASTROCODE_API_URL);
  assert.equal(chamadas.rastro[1].body.transaction_id, reference);
  assert.equal(env.DB.linha(reference).rastro_tentativas, 2);
  assert.equal(env.DB.linha(reference).rastro_erro, null);
});

test("falha de rede marca erro, sem expor detalhes técnicos na resposta", async t => {
  const env = ambiente(t);
  simularApis(t, { rastro: () => { throw new Error("Detalhe privado do transporte"); } });
  const { reference } = await criar(env);
  const resposta = await statusPix(env, reference);
  assert.equal(resposta.body.approved, true);
  assert.equal(resposta.body.pedido.status, "erro");
  const linha = env.DB.linha(reference);
  assert.equal(linha.rastro_http_status, null);
  assert.equal(linha.rastro_erro, "Falha de rede");
  assert.equal(linha.rastro_tentativas, 1);
  assert.ok(!JSON.stringify(resposta).includes("Detalhe privado"));
});

test("sem chave o pedido fica em erro e pode ser reenviado após configurar o segredo", async t => {
  const env = ambiente(t);
  delete env.RASTROCODE_API_KEY;
  const chamadas = simularApis(t);
  const { reference } = await criar(env);
  assert.equal((await statusPix(env, reference)).body.pedido.status, "erro");
  assert.equal(env.DB.linha(reference).rastro_erro, "Chave da RastroCode não configurada.");
  assert.equal(chamadas.rastro.length, 0);
  env.RASTROCODE_API_KEY = "chave-ficticia-reconfigurada";
  assert.equal((await confirmar(env, reference)).body.pedido.status, "enviado");
});

test("reserva atômica impede dois envios concorrentes", async t => {
  const env = ambiente(t);
  const entrou = Promise.withResolvers();
  const liberar = Promise.withResolvers();
  const chamadas = simularApis(t, { rastro: async () => { entrou.resolve(); await liberar.promise; return Response.json({ id: "unico" }); } });
  const { reference } = await criar(env);
  const primeiro = enviarPedidoRastro(env, reference);
  const segundo = enviarPedidoRastro(env, reference);
  await entrou.promise;
  assert.equal((await segundo).status, "enviando");
  assert.equal((await enviarPedidoRastro(env, reference)).status, "enviando");
  liberar.resolve();
  assert.equal((await primeiro).status, "enviado");
  assert.equal(chamadas.rastro.length, 1);
  assert.equal(env.DB.linha(reference).rastro_tentativas, 1);
});

test("erro inesperado no snapshot libera a reserva e não derruba o polling", async t => {
  const env = ambiente(t);
  const chamadas = simularApis(t);
  t.mock.method(console, "log", () => {});
  const { reference } = await criar(env);
  env.DB.sqlite.prepare("UPDATE pedidos_pix SET payload_rastro = ? WHERE reference = ?").run("JSON inválido", reference);
  const resposta = await statusPix(env, reference);
  assert.equal(resposta.status, 200);
  assert.equal(resposta.body.approved, true);
  assert.equal(resposta.body.pedido.status, "erro");
  assert.equal(env.DB.linha(reference).rastro_status, "erro");
  assert.equal(env.DB.linha(reference).rastro_tentativas, 1);
  assert.equal(chamadas.rastro.length, 0);
});

test("confirmação consulta Paradise e envia pedido que ainda estava pendente", async t => {
  const env = ambiente(t);
  const chamadas = simularApis(t);
  const { reference } = await criar(env);
  const resposta = await confirmar(env, reference);
  assert.deepEqual(resposta.body, { ok: true, pago: true, reference, pedido: { status: "enviado" } });
  assert.equal(chamadas.rastro.length, 1);
});

test("status não aprovado nunca envia; pedido inexistente e Pix antigo são tratados", async t => {
  const env = ambiente(t);
  let statusAtual = "pending";
  const chamadas = simularApis(t, { status: () => statusAtual });
  const { reference } = await criar(env);
  for (const status of ["pending", "processing", "rejected", "expired", "cancelled"]) {
    statusAtual = status;
    assert.equal((await statusPix(env, reference)).body.approved, false);
    assert.deepEqual((await confirmar(env, reference)).body, { ok: true, pago: false, pedido: { status: "pendente" } });
    assert.equal(env.DB.linha(reference).status_pix, status);
    assert.equal(env.DB.linha(reference).pago_em, null);
  }
  assert.equal(chamadas.rastro.length, 0);
  assert.equal((await confirmar(env, "nao-existe")).status, 404);
  assert.deepEqual(await enviarPedidoRastro(env, "nao-existe"), { status: "sem_pedido" });
  chamadas.paradise.length = 0;
  t.mock.method(globalThis, "fetch", async () => Response.json([{ status: "approved", id: "antigo" }]));
  const antigo = await statusPix(env, "pix-antigo");
  assert.equal(antigo.body.approved, true);
  assert.equal(antigo.body.pedido, undefined);
});

test("falhas da Paradise não geram snapshot nem enviam entrega sem aprovação", async t => {
  const env = ambiente(t);
  simularApis(t);
  const { reference } = await criar(env);
  for (const resposta of [new Response("Falha", { status: 503 }), new Response("Não é JSON"), Response.json("inválido")]) {
    t.mock.method(globalThis, "fetch", async () => resposta.clone());
    assert.equal((await statusPix(env, reference)).status, 502);
    assert.equal((await confirmar(env, reference)).status, 502);
    assert.equal(env.DB.linha(reference).rastro_status, "pendente");
  }
  t.mock.method(globalThis, "fetch", async () => Response.json({ erro: "Cobrança recusada" }, { status: 422 }));
  const recusado = dados();
  assert.equal((await requisitar(env, "/api/transaction", recusado)).status, 422);
  assert.equal(env.DB.linha(recusado.reference), undefined);
});

test("rotas rejeitam referência, método, JSON e tipo inválidos", async t => {
  const env = ambiente(t);
  assert.equal((await confirmar(env, "inválido!")).status, 422);
  assert.equal((await confirmar(env, 123)).status, 422);
  assert.equal((await statusPix(env, "")).status, 422);
  for (const [method, body, headers, esperado] of [
    ["DELETE", undefined, {}, 405], ["POST", "{", { "Content-Type": "application/json" }, 400], ["POST", "{}", {}, 415]
  ]) {
    const response = await worker.fetch(new Request("https://loja.invalid/api/pedidos/confirmar", { method, body, headers }), env, {});
    assert.equal(response.status, esperado);
  }
  assert.equal((await requisitar(env, "/api/pedidos/confirmar?reference=nao-existe")).status, 404);
});

function respostaVercel() {
  return { headers: {}, statusCode: null, body: null,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

test("proxies Vercel preservam JSON, status, referência e campos extras", async t => {
  const chamadas = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    chamadas.push({ url: String(url), init });
    return Response.json({ ok: true, pedido: { status: "enviado" }, extra: "preservado" }, { status: 202 });
  });
  for (const body of [{ reference: "teste-proxy" }, '{"reference":"teste-proxy"}']) {
    for (const handler of [transactionProxy, confirmarProxy]) {
      const res = respostaVercel();
      await handler({ method: "POST", body, headers: { "content-type": "application/json" } }, res);
      assert.equal(res.statusCode, 202);
      assert.equal(res.body.extra, "preservado");
      assert.equal(chamadas.at(-1).init.body, '{"reference":"teste-proxy"}');
      assert.ok(chamadas.at(-1).url.startsWith("https://melatonina-gummy.ofertasdobrasil.workers.dev/api/"));
    }
  }
  for (const handler of [confirmarProxy, statusProxy]) {
    const res = respostaVercel();
    await handler({ method: "GET", url: "/api/pedidos/confirmar?reference=da-url", query: { reference: "da-query" } }, res);
    assert.equal(new URL(chamadas.at(-1).url).searchParams.get("reference"), "da-query");
    assert.deepEqual(res.body.pedido, { status: "enviado" });
  }
});

test("proxies tratam método, JSON inválido e falha de rede", async t => {
  for (const handler of [transactionProxy, confirmarProxy]) {
    const invalido = respostaVercel();
    await handler({ method: "POST", body: "{" }, invalido);
    assert.equal(invalido.statusCode, 400);
    const metodo = respostaVercel();
    await handler({ method: "PUT" }, metodo);
    assert.equal(metodo.statusCode, 405);
    assert.ok(metodo.headers.Allow.includes("POST"));
    t.mock.method(globalThis, "fetch", async () => { throw new Error("Sem rede"); });
    const falha = respostaVercel();
    await handler({ method: "POST", body: {} }, falha);
    assert.equal(falha.statusCode, 502);
    if (handler === confirmarProxy) assert.deepEqual(falha.body, { ok: false, erro: "Não foi possível confirmar o pedido." });
  }
});

test("Worker e Vercel servem /obrigado e mantêm os rewrites existentes", async () => {
  for (const path of ["/obrigado", "/obrigado/"]) {
    let caminho;
    const response = await worker.fetch(new Request("https://loja.invalid" + path + "?pedido=teste"), {
      ASSETS: { fetch(request) { caminho = new URL(request.url).pathname; return new Response(html); } }
    }, {});
    assert.equal(caminho, "/obrigado");
    assert.equal(response.status, 200);
    assert.match(await response.text(), /Pagamento confirmado/);
  }
  const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  for (const source of ["/", "/obrigado", "/obrigado/", "/SITE/(.*)", "/assets/(.*)", "/fonts/(.*)", "/vendor/(.*)", "/style.css", "/app.js", "/config.js"]) {
    assert.ok(config.rewrites.some(item => item.source === source), source);
  }
  const wrangler = JSON.parse(await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
  assert.ok(wrangler.assets.run_worker_first.includes("/obrigado"));
});

const drenar = async () => { for (let i = 0; i < 15; i += 1) await Promise.resolve(); };

function contextoPolling(resultado, alterarDuranteResposta = () => {}) {
  const timers = [];
  const redirecionamentos = [];
  const elementos = { "#pix-title": {}, "#alert": {} };
  const contexto = {
    checkout: { open: true }, pixPagamento: { hidden: false }, registroId: "tentativa", advance: {},
    window: { location: { assign: url => redirecionamentos.push(url) } },
    $: seletor => elementos[seletor],
    setTimeout: fn => { timers.push(fn); return timers.length; }, clearTimeout: () => {},
    fetch: async () => ({ ok: true, json: async () => { alterarDuranteResposta(contexto); return resultado; } })
  };
  vm.createContext(contexto);
  const inicio = app.indexOf("  let pixPollingTimer = null;");
  const fim = app.indexOf("  async function abrirPix()", inicio);
  vm.runInContext(app.slice(inicio, fim) + '\nacompanharPix("pedido-teste", 0, "tentativa");', contexto);
  return { contexto, timers, redirecionamentos, elementos };
}

test("frontend redireciona somente aprovação exata e ativa, mesmo se entrega falhou", async () => {
  const ativo = contextoPolling({ approved: true, status: "approved", pedido: { status: "erro" } });
  await ativo.timers.shift()();
  assert.deepEqual(ativo.redirecionamentos, ["/obrigado?pedido=pedido-teste"]);
  assert.equal(ativo.elementos["#pix-title"].textContent, "Pagamento confirmado");
  assert.equal(ativo.elementos["#alert"].textContent, "Pagamento confirmado.");
  for (const resultado of [{ approved: true, status: "pending" }, { approved: false, status: "approved" }, { approved: true, status: "APPROVED" }, { approved: true, status: "rejected" }]) {
    const caso = contextoPolling(resultado);
    await caso.timers.shift()();
    assert.equal(caso.redirecionamentos.length, 0);
  }
  for (const alterar of [
    ctx => { ctx.checkout.open = false; }, ctx => { ctx.pixPagamento.hidden = true; },
    ctx => { ctx.registroId = "outra-tentativa"; }, ctx => vm.runInContext("cancelarPollingPix()", ctx)
  ]) {
    const caso = contextoPolling({ approved: true, status: "approved" }, alterar);
    await caso.timers.shift()();
    assert.equal(caso.redirecionamentos.length, 0);
  }
});

test("obrigado confirma em segundo plano, limita retentativas e protege o código exibido", async () => {
  assert.match(html, /<meta name="robots" content="noindex,nofollow">/);
  assert.match(html, /<base href="\/">/);
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  for (const [search, respostas, esperado] of [
    ["", [], 0], ["?pedido=%3Cscript%3E", [], 0],
    ["?pedido=teste-12345678", ["enviado"], 1], ["?pedido=teste-12345678", ["erro", "enviando", "enviado"], 3],
    ["?pedido=teste-12345678", ["rede", "erro", "erro"], 3]
  ]) {
    const chamadas = [];
    const codigo = { hidden: true };
    vm.runInNewContext(script, {
      URLSearchParams, AbortSignal,
      window: { location: { search } }, document: { getElementById: () => codigo },
      setTimeout: resolve => { resolve(); },
      fetch: async (url, init) => {
        chamadas.push({ url, init });
        const status = respostas.shift();
        if (status === "rede") throw new Error("Falha simulada");
        return { ok: true, json: async () => ({ pedido: { status } }) };
      }
    });
    await drenar();
    assert.equal(chamadas.length, esperado);
    if (esperado) {
      assert.equal(chamadas[0].url, "api/pedidos/confirmar");
      assert.equal(chamadas[0].init.method, "POST");
      assert.equal(JSON.parse(chamadas[0].init.body).reference, "teste-12345678");
      assert.equal(codigo.textContent, "Código do pedido: 12345678");
    }
  }
});
