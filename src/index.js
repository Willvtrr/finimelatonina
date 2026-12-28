import { createParadiseTransaction } from "../lib/paradise-transaction.js";

async function handleTransaction(request, env) {
  if (request.method !== "POST") {
    return Response.json(
      { erro: "Método não permitido." },
      { status: 405, headers: { Allow: "POST" } }
    );
  }
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return Response.json({ erro: "Envie JSON." }, { status: 415 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ erro: "JSON inválido." }, { status: 400 });
  }

  const result = await createParadiseTransaction(body, env);
  return Response.json(result.body, { status: result.status });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/transaction") {
      return handleTransaction(request, env);
    }
    return env.ASSETS.fetch(request);
  }
};
