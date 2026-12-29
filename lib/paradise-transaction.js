function failure(status, erro) {
  return { status, body: { erro } };
}

export async function createParadiseTransaction(body, env) {
  if (!env?.PARADISE_API_KEY) {
    return failure(500, "A chave da Paradise não está configurada.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return failure(422, "Pedido inválido.");
  }

  const orderType = body.orderType === undefined ? "melatonin" : body.orderType;
  if (orderType !== "melatonin" && orderType !== "catalog") {
    return failure(422, "Tipo de pedido inválido.");
  }
  if (body.demoPixDiscount !== undefined && typeof body.demoPixDiscount !== "boolean") {
    return failure(422, "Desconto Pix inválido.");
  }
  if (body.cardDeclinePixDiscount !== undefined && typeof body.cardDeclinePixDiscount !== "boolean") {
    return failure(422, "Desconto Pix inválido.");
  }
  const demoPixDiscount = body.demoPixDiscount === true;
  const cardDeclinePixDiscount = body.cardDeclinePixDiscount === true;
  if (demoPixDiscount && env.LOCAL_CARD_DEMO !== "true") {
    return failure(422, "Desconto disponível apenas na demonstração local.");
  }
  const quantity = Number(body?.quantity);
  const maxCatalogQuantity = 3;
  const kitPotes = Number(body?.kitPotes);
  const kitPrices = { 1: 2790, 2: 4390, 3: 6490 };
  const catalogPrices = {
    creatina: 5990,
    "anti-acne": 3490,
    hair: 3790,
    "kids-imune": 3790,
    multigood: 2690,
    "vitamina-c": 1790
  };
  const catalogNames = {
    creatina: "Creatina Gummy",
    "anti-acne": "Anti Acne Gummy",
    hair: "Gummy Hair",
    "kids-imune": "Kids Imune",
    multigood: "MultiGood",
    "vitamina-c": "Vitamina C"
  };
  const additionPrices = {
    creatina: 5990,
    "anti-acne": 3490,
    hair: 3790,
    "kids-imune": 3790,
    multigood: 2690,
    "vitamina-c": 1790
  };
  const additionNames = {
    creatina: "Creatina Gummy",
    "anti-acne": "Anti Acne Gummy",
    hair: "Gummy Hair",
    "kids-imune": "Kids Imune",
    multigood: "MultiGood",
    "vitamina-c": "Vitamina C"
  };

  const additions = Array.isArray(body.additions) ? body.additions : [];
  let productTotal;
  let description;
  if (orderType === "catalog") {
    const catalogProductId = body.catalogProductId;
    const rawMelatoninKitPotes = body.melatoninKitPotes;
    const melatoninKitPotes = rawMelatoninKitPotes === null || rawMelatoninKitPotes === undefined
      ? null
      : Number(rawMelatoninKitPotes);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > maxCatalogQuantity ||
        !Object.hasOwn(catalogPrices, catalogProductId) ||
        additions.length ||
        (melatoninKitPotes !== null && (typeof rawMelatoninKitPotes !== "number" ||
          !Object.hasOwn(kitPrices, melatoninKitPotes)))) {
      return failure(422, "Produto do catálogo ou adicional inválido.");
    }
    productTotal = catalogPrices[catalogProductId] * quantity +
      (melatoninKitPotes === null ? 0 : kitPrices[melatoninKitPotes]);
    description = catalogNames[catalogProductId] + (quantity > 1 ? ` x ${quantity}` : "") +
      (melatoninKitPotes === null ? "" : ` + Melatonina Gummy - ${melatoninKitPotes} pote(s)`);
  } else {
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 3 || !Object.hasOwn(kitPrices, kitPotes)) {
      return failure(422, "Pedido inválido.");
    }
    if (additions.some(id => !Object.hasOwn(additionPrices, id))) {
      return failure(422, "Adicional inválido.");
    }
    const selectedAdditions = [...new Set(additions)];
    if (kitPotes === 3 && quantity === 3 && selectedAdditions.length > 2) {
      return failure(422, "Nesta combinação, é permitido adicionar no máximo 2 order bumps.");
    }
    productTotal = kitPrices[kitPotes] * quantity +
      selectedAdditions.reduce((sum, id) => sum + additionPrices[id], 0);
    description = `Melatonina Gummy - ${kitPotes} pote(s) x ${quantity}` +
      (selectedAdditions.length ? ` + ${selectedAdditions.map(id => additionNames[id]).join(", ")}` : "");
  }

  const discountAmount = demoPixDiscount || cardDeclinePixDiscount
    ? Math.round(productTotal * 0.1)
    : 0;
  const shippingId = productTotal >= 5990
    ? body.shippingId === "full-express" ? "full-express" : "gratis"
    : "full-express";
  const amount = productTotal - discountAmount + (shippingId === "full-express" ? 970 : 0);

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
  const tracking = {};
  if (body.tracking && typeof body.tracking === "object" && !Array.isArray(body.tracking)) {
    let trackingLength = 0;
    for (const [key, rawValue] of Object.entries(body.tracking)) {
      if (!/^[a-z0-9_]+$/i.test(key)) continue;
      const value = String(rawValue || "").slice(0, 64);
      if (!value || trackingLength + value.length > 900) continue;
      tracking[key] = value;
      trackingLength += value.length;
    }
  }
  const payload = {
    amount,
    currency: "BRL",
    payment_method: "pix",
    description,
    reference,
    productHash: "prod_ee431a1401c35dcf",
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
    tracking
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
    let result;
    try {
      result = await response.json();
    } catch {
      return failure(response.ok ? 502 : response.status, "Resposta inválida do gateway de pagamento.");
    }
    if (!result || typeof result !== "object" || Array.isArray(result)) {
      return failure(response.ok ? 502 : response.status, "Resposta inválida do gateway de pagamento.");
    }
    if (!response.ok) {
      return failure(response.status, result.erro || result.error || result.message || "Não foi possível gerar o Pix.");
    }
    const transaction = result.transaction || {};
    const qrCode = result.qr_code || transaction.qr_code || transaction.instructions?.qrCode || "";
    const qrCodeBase64 = result.qr_code_base64 || transaction.qr_code_base64 || "";
    if (result.status !== "success" || !qrCode) {
      return failure(502, "O gateway não retornou um código Pix válido.");
    }
    return {
      status: response.status,
      body: {
        ok: true,
        transactionId: result.transaction_id || transaction.id,
        id: result.id,
        reference,
        qrCode,
        qrCodeBase64,
        amount,
        discountAmount,
        expiresAt: result.expires_at || transaction.expires_at || null
      }
    };
  } catch {
    return failure(502, "Não foi possível conectar ao gateway de pagamento.");
  }
}
