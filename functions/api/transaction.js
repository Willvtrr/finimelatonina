import { createParadiseTransaction } from "../../lib/paradise-transaction.js";

export async function onRequestPost({ request, env }) {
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
