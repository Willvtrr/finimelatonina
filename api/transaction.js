const WORKER_URL = "https://melatonina-gummy.ofertasdobrasil.workers.dev";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ erro: "Método não permitido." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch {
      return res.status(400).json({ erro: "JSON inválido." });
    }
  }
  try {
    const response = await fetch(new URL("/api/transaction", WORKER_URL), {
      method: "POST",
      headers: { "Content-Type": req.headers?.["content-type"] || "application/json", Accept: "application/json" },
      body: JSON.stringify(body ?? {}),
      redirect: "manual"
    });
    const result = await response.json();
    return res.status(response.status).json(result);
  } catch {
    return res.status(502).json({ erro: "Não foi possível gerar o Pix." });
  }
}
