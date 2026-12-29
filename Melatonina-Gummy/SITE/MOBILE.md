# Padrão de compra no celular

A landing page parte do celular em pé. Os mesmos conteúdos, ofertas e formulários se adaptam ao celular deitado, ao tablet e ao computador. A configuração comercial permanece em `config.js`.

## O que preservar ao mudar a página

- Exibir o pote, o preço de entrada e a ação principal na primeira tela dos celulares testados. O título, a imagem e a chamada para compra se reorganizam na horizontal.
- Manter o trio em primeiro lugar no celular. Tanto o toque na oferta quanto o toque no botão devem abrir o kit correto.
- Abrir os seis adicionais em uma faixa horizontal, sem pré-seleção. Conferir a navegação por deslize e pelas setas, na ordem Creatina Gummy, Anti Acne Gummy, Gummy Hair, Kids Imune, MultiGood e Vitamina C. Conferir o subtotal ao adicionar e remover itens, inclusive mais de um. Os adicionais devem acompanhar a troca de kit e as mudanças de etapa até fechar o checkout.
- No kit de 3 potes com quantidade 3 (9 potes), confirmar que somente 2 order bumps podem ser selecionados; nas outras combinações, confirmar que os seis permanecem disponíveis.
- Abrir o checkout por cada card de **Conheça nossos outros produtos**. Conferir a quantidade de 1 a 3 unidades e o subtotal e frete atualizados. Somente uma oferta de Melatonina (1, 2 ou 3 potes) pode ser adicionada ou removida; a quantidade do produto não altera o limite de Melatonina por CPF.
- Reservar ao menos 44 × 44 pixels CSS para os alvos principais de toque. O texto da opção de primeira compra também ativa a caixa.
- Manter os campos e seletores em 16 pixels ou mais. Celular, CPF e CEP recebem teclado numérico. A tecla de avanço percorre a etapa atual.
- Manter o cabeçalho e a ação do checkout visíveis. Apenas o conteúdo do formulário rola. Reservar espaço para os recortes da tela e a área de gestos.
- Preservar as três capas e carregar os vídeos externos só após o toque. Manter a navegação por gesto e os botões abaixo das capas. O atalho de compra deve dar espaço aos controles.
- Ao incluir novas regras, partir do layout estreito em `style.css` e acrescentar espaço e colunas com `min-width`. Manter a mesma página para todos os dispositivos.

## Testes de 15 de dezembro de 2026

A prévia passou nos 16 cenários abaixo. São perfis emulados e janelas de teste com toque. As dimensões representam a área visível em pixels CSS. A última coluna mostra a altura disponível durante o teste de redução de espaço com o CPF em foco.

| Navegador ou motor | Perfil | Área visível | Altura reduzida |
| --- | --- | --- | --- |
| WebKit | iPhone SE | 320 × 568 | 295 px |
| WebKit | iPhone SE (3rd gen) | 375 × 667 | 346 px |
| WebKit | iPhone 12 Mini | 375 × 629 | 327 px |
| WebKit | iPhone 14 | 390 × 664 | 345 px |
| WebKit | iPhone 16 Pro Max | 440 × 763 | 396 px |
| WebKit | iPhone 15 deitado | 734 × 343 | — |
| WebKit | iPhone SE deitado | 568 × 320 | — |
| Chrome | Galaxy S5 | 360 × 640 | 332 px |
| Chrome | Galaxy A55 | 480 × 1040 | 540 px |
| Chrome | Galaxy S24 | 360 × 780 | 405 px |
| Chrome | Pixel 9 | 360 × 732 | 380 px |
| Chrome | Galaxy Z Fold 6 Cover | 484 × 1112 | 578 px |
| Chrome | Pixel 7 deitado | 863 × 360 | — |
| Chrome | Galaxy S5 deitado | 640 × 360 | — |
| Firefox | Janela com toque | 360 × 740 | 384 px |
| Firefox | Janela com toque | 412 × 915 | 475 px |

O teste percorreu a vitrine, o trio de R$ 52,90, a validação dos dados, a entrega, a aplicação opcional dos 15% e o subtotal de R$ 44,97 na etapa de pagamento. O fechamento apagou os dados do formulário. No WebKit com perfil do iPhone 14 e no Chrome com perfil do Galaxy S24, também simulamos um teclado sobreposto deixando 305 pixels de altura visível. Os quatro campos de dados pessoais e o botão de avanço permaneceram acessíveis ao receber foco.

## Revisão antes de publicar

1. Conferir a página em um iPhone e um Android físicos, incluindo o navegador em que o público costuma abrir o anúncio. A emulação não reproduz todos os teclados, recortes de tela ou barras de navegação.
2. Testar com uma mão, girar durante o preenchimento e confirmar que o endereço e os valores foram preservados. Verificar zoom, foco no primeiro erro e ações de voltar e fechar.
3. Repetir a compra com os três kits, com e sem desconto. Verificar se a faixa permanece fixa e se o prazo continua o mesmo após recarregar a página. Em zero, conferir a retirada dos 15% e o novo subtotal, mantendo os adicionais selecionados.
4. Conferir os três vídeos do Vimeo no domínio final, com som e legendas. Tocar para pausar, retomar e trocar de vídeo. A troca deve encerrar o anterior sem abrir uma nova guia.
5. O Pix pode gerar uma cobrança real quando `PARADISE_API_KEY` estiver configurada; validar apenas com credenciais de teste ou chamadas mockadas. O cartão é somente uma demonstração local sem envio de dados e fica desabilitado em produção.
