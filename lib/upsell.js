// Valores monetários em centavos. O navegador nunca determina o valor da cobrança.
export const MINIMO_PIX_CENTAVOS = 2000;

export const PRODUTOS_UPSELL = Object.freeze([
  Object.freeze({ id: "creatina", nome: "Creatina Gummy", precoCheio: 6990, preco: 3495,
    imagem: "assets/Pote de Gominhas de Creatina Fini.png" }),
  Object.freeze({ id: "anti-acne", nome: "Anti Acne Gummy", precoCheio: 5490, preco: 2745,
    imagem: "assets/ChatGPT Image 16 de out. de 2026, 12_43_55.png" }),
  Object.freeze({ id: "hair", nome: "Gummy Hair", precoCheio: 5490, preco: 2745,
    imagem: "assets/MOCKUP_DR_GOOD_HAIR_60UN_FRENTE_1000x1000.jpg" })
]);

export const PRAZO_PIX_UPSELL_MS = 7 * 60 * 1000;

export function produtoUpsell(id) {
  return PRODUTOS_UPSELL.find(produto => produto.id === id);
}
