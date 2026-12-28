// Valores em reais. "de" é o preço riscado de cada kit; "preco" é o valor promocional.
window.LOJA = {
  kits: [
    { potes: 1, de: 40.90, preco: 27.90 },
    { potes: 3, de: 125.70, preco: 64.90, destaque: true },
    { potes: 2, de: 81.90, preco: 43.90 }
  ],
  gomasPorPote: 60,
  // Um pote de cada adicional por pedido.
  adicionais: [
    { id: "hair", nome: "Hair", gomas: 60, de: 54.90, preco: 19.90, foto: "assets/hair.webp" },
    { id: "multigood", nome: "MultiGood", gomas: 30, de: 47.90, preco: 17.90, foto: "assets/multigood.webp" }
  ],
  // Frete grátis automático ao atingir o valor mínimo em produtos (kit × quantidade + adicionais).
  fretes: [
    { id: "gratis", nome: "Frete Grátis", prazo: "5 a 6 dias úteis", preco: 0 },
    { id: "full-express", nome: "Frete Full Express", prazo: "2 a 3 dias úteis", preco: 9.70 }
  ],
  freteGratisMinimo: 59.90,
  maxUnidadesPorCpf: 3, // Cada kit conta como 1 unidade, independentemente da quantidade de potes.
  campanha: {
    id: "melatonina-oferta-15min-continua-01",
    duracao: { dias: 0, horas: 0, minutos: 15 } // Ciclo de 15 minutos que reinicia sozinho.
  },
  // Pix exibido na tela de pagamento. Para trocar a chave, gere novamente assets/pix.svg.
  pix: {
    codigo: "00020101021126580014br.gov.bcb.pix0136369c6024-04c9-47ad-a899-277a9fbfbe7b5204000053039865802BR5916MELATONINA GUMMY6009SAO PAULO62070503***6304062C",
    qr: "assets/pix.svg"
  },
  // Links HTTPS na ordem dos três depoimentos. Sem link, a capa exibe "Em breve".
  videos: [
    { url: "https://vimeo.com/1255679111", legenda: "" },
    { url: "https://vimeo.com/1255679530", legenda: "" },
    { url: "https://vimeo.com/1255680443", legenda: "" }
  ],
  contato: { email: "sac@finicompany.com", telefone: "(11) 4589-6450" }
};
