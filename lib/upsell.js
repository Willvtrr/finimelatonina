// Valores monetários em centavos. O navegador nunca determina o valor da cobrança.
export const PRODUTOS_UPSELL = Object.freeze([
  Object.freeze({ id: "creatina", nome: "Creatina Gummy", precoCheio: 5990, preco: 2995,
    imagem: "assets/Pote de Gominhas de Creatina Fini.png" }),
  Object.freeze({ id: "anti-acne", nome: "Anti Acne Gummy", precoCheio: 3490, preco: 1745,
    imagem: "assets/ChatGPT Image 16 de out. de 2026, 12_43_55.png" }),
  Object.freeze({ id: "hair", nome: "Gummy Hair", precoCheio: 3790, preco: 1895,
    imagem: "assets/MOCKUP_DR_GOOD_HAIR_60UN_FRENTE_1000x1000.jpg" })
]);

export const PRAZO_PIX_UPSELL_MS = 7 * 60 * 1000;

export function produtoUpsell(id) {
  return PRODUTOS_UPSELL.find(produto => produto.id === id);
}
