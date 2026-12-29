// Valores em reais. O preço de cada order bump corresponde ao preço do produto no catálogo.
// O pixel da UTMify lê este global antes do carregamento do script.
window.pixelId = "6b33e2b0e0a3238bc4697ceb";
window.LOJA = {
  cartao: { habilitado: true },
  kits: [
    { potes: 1, de: 40.90, preco: 27.90 },
    { potes: 3, de: 125.70, preco: 64.90, destaque: true },
    { potes: 2, de: 81.90, preco: 43.90 }
  ],
  gomasPorPote: 60,
  // Os valores "de"/"preco" dos order bumps acompanham "catalogoDe"/"catalogoPreco".
  adicionais: [
    { id: "creatina", nome: "Creatina Gummy", gomas: 60, de: 69.90, preco: 59.90, catalogoDe: 69.90, catalogoPreco: 59.90, foto: "assets/Pote de Gominhas de Creatina Fini.png" },
    { id: "anti-acne", nome: "Anti Acne Gummy", gomas: 60, de: 54.90, preco: 34.90, catalogoDe: 54.90, catalogoPreco: 34.90, foto: "assets/ChatGPT Image 16 de out. de 2026, 12_43_55.png" },
    { id: "hair", nome: "Gummy Hair", gomas: 60, de: 54.90, preco: 37.90, catalogoDe: 54.90, catalogoPreco: 37.90, foto: "assets/MOCKUP_DR_GOOD_HAIR_60UN_FRENTE_1000x1000.jpg" },
    { id: "kids-imune", nome: "Kids Imune", gomas: 30, de: 42.90, preco: 37.90, catalogoDe: 42.90, catalogoPreco: 37.90, foto: "assets/MOCKUP_DR_GOOD_KIDS_IMUNE_30UN_1000x1000.jpg" },
    { id: "multigood", nome: "MultiGood", gomas: 30, de: 39.90, preco: 26.90, catalogoDe: 39.90, catalogoPreco: 26.90, foto: "assets/MOCKUP_DR_GOOD_MULTIGOOD_30UN_FRENTE_1000x1000.jpg" },
    { id: "vitamina-c", nome: "Vitamina C", gomas: 30, de: 34.90, preco: 17.90, catalogoDe: 34.90, catalogoPreco: 17.90, foto: "assets/MOCKUP_DR_GOOD_VITA-C_30UN_FRENTE_1000x1000 (1).jpg" }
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
