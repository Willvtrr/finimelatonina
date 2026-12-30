const WORKER_URL = "https://melatonina-gummy.ofertasdobrasil.workers.dev";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST" && req.method !== "GET") {
    res.setHeader("Allow", "POST, GET");
    return res.status(405).json({ ok: false, erro: "Método não permitido." });
  }
  const incoming = new URL(req.url || "/api/pedidos/confirmar", WORKER_URL);
  const url = new URL("/api/pedidos/confirmar", WORKER_URL);
  url.search = incoming.search;
  if (req.query?.reference !== undefined) url.searchParams.set("reference", req.query.reference);
  let body = req.body;
  if (req.method === "POST" && typeof body === "string") {
    try { body = JSON.parse(body); } catch {
      return res.status(400).json({ ok: false, erro: "JSON inválido." });
    }
  }
  try {
    const response = await fetch(url, {
      method: req.method,
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      ...(req.method === "POST" ? { body: JSON.stringify(body ?? {}) } : {}),
      redirect: "manual"
    });
    const result = await response.json();
    return res.status(response.status).json(result);
  } catch {
    return res.status(502).json({ ok: false, erro: "Não foi possível confirmar o pedido." });
  }
}
