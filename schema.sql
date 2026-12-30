CREATE TABLE IF NOT EXISTS pedidos_pix (
  reference TEXT PRIMARY KEY,
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL,
  paradise_transaction_id TEXT,
  status_pix TEXT,
  pago_em TEXT,
  rastro_status TEXT NOT NULL DEFAULT 'pendente',
  rastro_tentativas INTEGER NOT NULL DEFAULT 0,
  rastro_http_status INTEGER,
  rastro_order_id TEXT,
  rastro_tracking_code TEXT,
  rastro_resposta TEXT,
  rastro_erro TEXT,
  payload_rastro TEXT NOT NULL,
  cliente_nome TEXT,
  cliente_email TEXT,
  total INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pedidos_pix_rastro_status ON pedidos_pix (rastro_status);

CREATE TABLE IF NOT EXISTS pedidos_upsell (
  reference TEXT PRIMARY KEY,
  pedido_origem TEXT NOT NULL,
  produto TEXT NOT NULL,
  nome_produto TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL,
  paradise_transaction_id TEXT,
  status_pix TEXT,
  pago_em TEXT,
  rastro_status TEXT NOT NULL DEFAULT 'pendente',
  rastro_tentativas INTEGER NOT NULL DEFAULT 0,
  rastro_http_status INTEGER,
  rastro_order_id TEXT,
  rastro_tracking_code TEXT,
  rastro_resposta TEXT,
  rastro_erro TEXT,
  payload_rastro TEXT NOT NULL,
  cliente_nome TEXT,
  cliente_email TEXT,
  total INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pedidos_upsell_pedido_origem ON pedidos_upsell (pedido_origem);
CREATE INDEX IF NOT EXISTS idx_pedidos_upsell_rastro_status ON pedidos_upsell (rastro_status);
