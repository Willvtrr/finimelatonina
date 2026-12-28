function failure(status, erro) {
  return { status, body: { erro } };
}

export async function createParadiseTransaction(body, env) {
  if (!env.PARADISE_API_KEY) {
    return failure(500, "A chave da Paradise não está configurada.");
  }

  const quantity = Number(body?.quantity);
  const kitPotes = Number(body?.kitPotes);
  const kitPrices = { 1: 2790, 2: 4390, 3: 6490 };
  const additionPrices = { hair: 1990, multigood: 1790 };

  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 3 || !Object.hasOwn(kitPrices, kitPotes)) {
    return failure(422, "Pedido inválido.");
  }
  const additions = Array.isArray(body.additions) ? body.additions : [];
  if (additions.some(id => !Object.hasOwn(additionPrices, id))) {
    return failure(422, "Adicional inválido.");
  }

  const productTotal = kitPrices[kitPotes] * quantity +
    [...new Set(additions)].reduce((sum, id) => sum + additionPrices[id], 0);
  const shippingId = productTotal >= 5990
    ? body.shippingId === "full-express" ? "full-express" : "gratis"
    : "full-express";
  const amount = productTotal + (shippingId === "full-express" ? 970 : 0);

  const customer = body.customer || {};
  const address = body.address || {};
  const digits = value => String(value || "").replace(/\D/g, "");
  const document = digits(customer.document);
  const phone = digits(customer.phone);
  if (!String(customer.name || "").trim() || !String(customer.email || "").trim() ||
      document.length !== 11 || phone.length < 10) {
    return failure(422, "Dados do cliente incompletos.");
  }
  if (!address.street || !address.number || !address.neighborhood || !address.city ||
      !/^[A-Z]{2}$/.test(address.state || "") || digits(address.zipcode).length !== 8) {
    return failure(422, "Endereço de entrega incompleto.");
  }

  const reference = typeof body.reference === "string" && body.reference
    ? body.reference
    : `fini-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const payload = {
    amount,
    currency: "BRL",
    payment_method: "pix",
    description: `Melatonina Gummy - ${kitPotes} pote(s) x ${quantity}`,
    reference,
    productHash: env.PARADISE_PRODUCT_HASH || "prod_ee431a1401c35dcf",
    customer: {
      name: String(customer.name).trim(),
      email: String(customer.email).trim(),
      document,
      phone
    },
    address: {
      street: String(address.street).trim(),
      number: String(address.number).trim(),
      complement: String(address.complement || "").trim(),
      neighborhood: String(address.neighborhood).trim(),
      city: String(address.city).trim(),
      state: String(address.state).trim().toUpperCase(),
      zipcode: digits(address.zipcode)
    },
    tracking: body.tracking && typeof body.tracking === "object" && !Array.isArray(body.tracking)
      ? body.tracking
      : {}
  };
  if (env.PARADISE_POSTBACK_URL) payload.postback_url = env.PARADISE_POSTBACK_URL;

  try {
    const response = await fetch(
      env.PARADISE_API_URL || "https://oferta-processamento.org.ua/api/v1/transaction",
      {
        method: "POST",
        headers: { "X-API-Key": env.PARADISE_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      }
    );
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      return failure(response.status, result.erro || result.error || result.message || "Não foi possível gerar o Pix.");
    }
    return {
      status: response.status,
      body: {
        ok: true,
        transactionId: result.transaction_id || result.transaction?.id,
        id: result.id,
        reference,
        qrCode: result.qr_code || result.transaction?.instructions?.qrCode || "",
        qrCodeBase64: result.qr_code_base64 || "",
        amount,
        expiresAt: result.expires_at || result.transaction?.expires_at || null
      }
    };
  } catch {
    return failure(502, "Não foi possível conectar ao gateway de pagamento.");
  }
}
