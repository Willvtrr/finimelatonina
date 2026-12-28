import { createParadiseTransaction } from "../lib/paradise-transaction.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ erro: "Método não permitido." });
  }

  const result = await createParadiseTransaction(req.body || {}, process.env);
  return res.status(result.status).json(result.body);
}
