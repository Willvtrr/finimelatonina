# Melatonina Gummy · prévia do front-end

## Como continuar a edição

Abra a pasta `SITE` inteira no editor. Em uma nova conversa, anexe essa pasta ou o ZIP atualizado e indique o que quer mudar. O projeto usa HTML, CSS e JavaScript sem etapa de compilação.

| Arquivo ou pasta | O que editar |
| --- | --- |
| `index.html` | Seções, textos, ícones, perguntas, rodapé e estrutura dos modais |
| `config.js` | Kits, preços, adicionais, fretes, campanha, contatos e links dos três vídeos |
| `style.css` | Cores, fontes, tamanhos de tela, brilho e pulsação do botão do trio |
| `app.js` | Contagem regressiva, vídeos, cálculo do pedido e etapas Dados, Entrega e Pagamento |
| `servidor.mjs` | Servidor local para Node.js 24: entrega o site e encaminha pedidos Pix |
| `assets/` | Imagens de produtos, capas dos vídeos, logotipos e ícones da aba |
| `fonts/` e `vendor/` | Fontes, biblioteca do Vimeo e licenças |
| `MOBILE.md` | Verificações de tela e navegação por toque |

Para conferir alterações, salve os arquivos e recarregue `SITE/index.html`. O arquivo avulso `Melatonina-Gummy.html` e o ZIP são cópias do momento em que foram gerados. Ao concluir uma nova edição, compacte novamente a pasta `SITE` para guardar as mudanças.

## Como abrir a prévia

Na pasta `SITE`, com o Node.js 24 instalado, execute o comando abaixo. Não é necessário instalar pacotes.

```sh
node servidor.mjs
```

Abra [a prévia local](http://127.0.0.1:4173/). O servidor atende somente no computador em que foi iniciado. Para usar outra porta, execute `PORT=4174 node servidor.mjs` e abra o endereço exibido no terminal. Para encerrar, pressione Ctrl+C. A demonstração do cartão só fica habilitada em `localhost` ou `127.0.0.1`; abrir `index.html` diretamente não habilita o cartão.

## Pagamentos

1. Escolha um kit, ajuste a quantidade de kits se desejar e preencha Dados e Entrega com informações fictícias.
2. **Pix** é a única forma de pagamento disponível nos ambientes publicados. Ao tocar em **Pagar com Pix**, o site mostra o total, QR Code e código Copia e Cola retornados pela API Paradise. Com `PARADISE_API_KEY` configurada, a API cria uma cobrança real.
3. O cartão permanece desabilitado até `window.LOJA.cartao.habilitado` ser definido como `true` após a integração server-side. Quando o cartão é recusado, o botão "Pagar com Pix e receber 10% de desconto" ativa o desconto no Pix. Os dados enviados pelo navegador devem ser tratados apenas pelo endpoint seguro do gateway; não coloque credenciais no frontend.
4. O número, nome, validade e CVV do cartão permanecem apenas nos campos da página e são apagados após a simulação ou ao fechar o checkout. Eles não são enviados a uma API nem gravados em arquivo. O desconto demonstrativo de 10% só é aceito pelo servidor local autorizado; em produção, o servidor rejeita essa solicitação.
5. Após a recusa simulada, **Pagar com Pix e receber 10% de desconto** cria o Pix com desconto sobre os produtos (incluindo adicionais), sem desconto no frete. A elegibilidade para frete grátis continua sendo calculada pelo subtotal dos produtos antes do desconto. A demonstração pode gerar uma cobrança real se a chave Paradise estiver configurada localmente; valide esse fluxo apenas com chamadas mockadas ou uma credencial de teste.

O selo do Mercado Pago é apenas visual; o Pix é processado pela integração Paradise. O cartão permanece desabilitado até a integração server-side com um gateway.

### Integração Pix da Paradise

O checkout envia Pix pelo endpoint server-side `POST /api/transaction`. A lógica compartilhada fica em `lib/paradise-transaction.js` e é usada pelo endpoint da Vercel (`api/transaction.js`), pela Cloudflare Pages Function (`functions/api/transaction.js`) e pela prévia local.

| Variável | Uso |
| --- | --- |
| `PARADISE_API_KEY` | Obrigatória. Secret enviado no cabeçalho `X-API-Key`. |
| `PARADISE_API_URL` | Opcional. Endpoint alternativo da API. |
| `PARADISE_POSTBACK_URL` | Opcional. URL pública do webhook. |

A cobrança é calculada no servidor e a API Key não é exposta ao navegador. Todos os itens e kits usam o mesmo `productHash`: `prod_ee431a1401c35dcf`. Os parâmetros UTM são enviados no campo `tracking`. Nos domínios publicados, a página carrega os scripts de UTM e pixel da UTMify; o `pixelId` fica em `config.js`. O pixel pode coletar dados de navegação e de contato informados nos formulários para atribuição; mantenha o aviso de privacidade do site atualizado.

#### Cloudflare Pages conectado ao GitHub

Na criação do Pages project, conecte o repositório `horadodesenho45-svg/finimelatonina` e configure a branch `main`, preset `None`, sem build command, diretório de saída `Melatonina-Gummy/SITE` e mantenha a raiz do projeto no padrão (raiz do repositório) para que a pasta `functions/` seja detectada. A rota `functions/api/transaction.js` atende `POST /api/transaction`.

No dashboard, abra **Workers & Pages → seu projeto → Settings → Variables and Secrets** e adicione `PARADISE_API_KEY` como **Secret** no ambiente **Production**. Salve e faça um novo deploy. Configure `PARADISE_API_URL` e `PARADISE_POSTBACK_URL` como variáveis não secretas apenas se precisar substituir os padrões. O hash do produto é fixo no backend. O cartão fica desabilitado até a integração com um gateway.

Na Vercel, em **Project → Settings → Environment Variables**, cadastre `PARADISE_API_KEY` como variável secreta nos ambientes **Production** (e **Preview/Development**, se forem usados) e faça um novo deploy. Configure `PARADISE_API_URL` ou `PARADISE_POSTBACK_URL` somente se precisar substituir os padrões. Não é necessário configurar `PARADISE_PRODUCT_HASH`: o hash é fixo no backend para todos os produtos. Nunca coloque a chave em `config.js`, no frontend ou no GitHub.

O cartão de três potes tem contorno luminoso fixo. O botão “Comprar agora” desse kit cresce 3,5% e volta ao tamanho inicial a cada 2,2 segundos. Em aparelhos com movimento reduzido, apenas o brilho varia suavemente.

O [padrão mobile first e os testes de compra](MOBILE.md) orientam as próximas alterações.

## Ofertas e contador

Altere `config.js` para editar preços, preço anterior (`de`), kit em destaque e vigência. Os preços estão em reais. Cada card mostra o valor anterior riscado e o valor promocional; a economia é `de − preco`. O valor por pote é uma referência arredondada.

| Kit | De (riscado) | Por | Economia |
| --- | ---: | ---: | ---: |
| 1 pote | R$ 40,90 | R$ 27,90 | R$ 13,00 |
| 2 potes | R$ 81,90 | R$ 43,90 | R$ 38,00 |
| 3 potes (Melhor oferta) | R$ 125,70 | R$ 64,90 | R$ 60,80 |

Não há mais desconto de primeira compra: o checkbox e o cálculo de 15% foram removidos. O kit em destaque continua sendo o de 3 potes.

### Quantidade e limite por CPF

O checkout tem um seletor de quantidade com − e + para todos os kits (1 a 3). Cada kit conta como 1 unidade de compra, independentemente de ter 1, 2 ou 3 potes. Ex.: 3 kits de 3 potes = 3 unidades = 9 potes.

O limite é de 3 unidades por CPF, somando pedidos separados. O Worker mantém a tabela `compras_cpf` no D1 e expõe `GET /api/limite?cpf=...` e `POST /api/limite/registrar` (UPSERT por id de checkout). O checkout consulta o limite ao digitar o CPF e registra o pedido quando chega à tela de pagamento Pix. Como o Pix é ilustrativo e não há confirmação bancária, o registro acontece ao entrar na etapa de pagamento. Limpar a tabela `compras_cpf` libera os CPFs para novos testes.

### Frete

O **Frete Grátis** (5 a 6 dias úteis) é aplicado automaticamente quando o subtotal dos produtos (preço do kit × quantidade + adicionais) atinge R$ 59,90 (`freteGratisMinimo` em `config.js`). Abaixo disso, o **Frete Full Express** (2 a 3 dias úteis, R$ 9,70) é marcado e somado sozinho. Acima do mínimo, o Frete Grátis vem marcado e o Full Express fica como upgrade opcional. A seleção se atualiza ao mudar kit, quantidade ou adicionais. São valores fixos, sem consulta ao CEP.

Exemplos: 1 pote sozinho (R$ 27,90) = Full Express, total R$ 37,60; 1 pote + Vitamina C (R$ 45,80) = Full Express, total R$ 55,50; 3 potes sozinho (R$ 64,90) = Frete Grátis, total R$ 64,90; 2 kits de 2 potes (R$ 87,80) = Frete Grátis.

### Ofertas no checkout

O bloco **Complete seu pedido** começa aberto e sem produtos selecionados. Os seis adicionais aparecem em uma faixa horizontal: arraste para o lado ou use as setas para navegar. A ordem é Creatina Gummy, Anti Acne Gummy, Gummy Hair, Kids Imune, MultiGood e Vitamina C. Cada pessoa pode incluir um pote de cada; os preços de e por são os mesmos exibidos para cada produto no catálogo abaixo. Na combinação de kit de 3 potes com quantidade 3 (9 potes), o limite é de 2 order bumps; o servidor também valida esse limite. Nas demais combinações, os seis continuam disponíveis. O total e o frete são recalculados no navegador e validados novamente no servidor.

Na entrega e na revisão do pagamento, toque na linha dos adicionais para alterar a seleção. Ao trocar de kit, a seleção é preservada. Fechar o checkout limpa as escolhas. Os nomes, imagens e preços estão em `adicionais` no arquivo `config.js`.

Os cards em **Conheça nossos outros produtos** usam `catalogoDe` e `catalogoPreco` no mesmo arquivo. No checkout, selecione de 1 a 3 unidades; o subtotal e o frete são atualizados pela quantidade. Essa quantidade é independente do limite de Melatonina por CPF. Os order bumps usam os mesmos preços por produto (`de` e `preco`), com validação dos valores promocionais e da quantidade também no servidor.

| Produto | De | Por |
| --- | ---: | ---: |
| Creatina Gummy | R$ 69,90 | R$ 59,90 |
| Anti Acne Gummy | R$ 54,90 | R$ 34,90 |
| Gummy Hair | R$ 54,90 | R$ 37,90 |
| Kids Imune | R$ 42,90 | R$ 37,90 |
| MultiGood | R$ 39,90 | R$ 26,90 |
| Vitamina C | R$ 34,90 | R$ 17,90 |

O botão de um card abre o checkout daquele produto; nesse fluxo, somente uma das três ofertas de Melatonina pode ser adicionada: 1 pote por R$ 27,90, 2 por R$ 43,90 ou 3 por R$ 64,90. O servidor recalcula os preços do produto principal e da oferta escolhida.

### Faixa do topo

A faixa fica no topo durante a navegação com o ícone de presente e o texto “Frete grátis acima de R$ 59,90.”, seguida do relógio “Oferta termina em:”. A primeira visita à campanha inicia uma contagem de 15 minutos. Ao chegar a `00:00`, ela volta para `15:00` e recomeça sozinha. O navegador guarda o início da contagem por campanha entre visitas; se o armazenamento local estiver bloqueado, a página tenta usar o da aba. A duração está em `campanha.duracao`.

### Rodapé

Os selos “Certificado SSL”, “Google Safe Browsing” e “Reclame Aqui (RA)” são visuais, com SVGs inline e a imagem `assets/reclame-aqui.png` dentro do círculo branco do RA. Não são widgets oficiais externos.

## Vídeos externos

Os três depoimentos usam links públicos do Vimeo em `config.js`. Para trocar um vídeo, atualize a respectiva `url` em `videos` e substitua o arquivo `assets/capa-1.webp`, `assets/capa-2.webp` ou `assets/capa-3.webp` pelo quadro inicial do novo vídeo em formato vertical 9∶16. O campo vazio exibe “Em breve”. Use apenas links públicos HTTPS que permitam incorporação.

O botão sobre cada vídeo do Vimeo permite reproduzir, pausar e retomar sem redirecionamento. Ao trocar de vídeo, o player anterior é encerrado. Os arquivos de vídeo continuam no Vimeo. O endereço público é acessível a quem inspecionar a página. O controle usa a biblioteca local `@vimeo/player` 2.30.4, com licença em `vendor/LICENSE-vimeo.md`. Outras fontes compatíveis, como YouTube, Shorts ou arquivos diretos, usam os controles próprios da plataforma ou do navegador.

Cada capa carrega a partir de `assets`. Ao tocar em “Assistir”, o navegador abre apenas o vídeo selecionado dentro da página. Para vídeos diretos com legendas, o campo `legenda` aceita uma URL HTTPS de WebVTT. Nesse caso o provedor precisa permitir acesso entre origens ao vídeo e às legendas. Para players incorporados, configure as legendas na plataforma de origem. Teste os três vídeos no domínio publicado, pois o provedor pode restringir a reprodução por origem.

## Antes de colocar no ar

- Confirmar os dados do vendedor, contato, prazos de envio, condições da garantia, política de descontos e material do rótulo.
- Conferir os canais de atendimento e de privacidade e identificar o fornecedor e o controlador dos dados. Atualizar os três documentos do rodapé com os fluxos de dados, prazos de retenção, operadores de pagamento, entrega e provedores de vídeo efetivos. A página está com `noindex`.
- Integrar frete, pedido e pagamento com o provedor escolhido. Recalcular preços, elegibilidade, prazo e total no servidor de vendas. O servidor local incluído aqui serve apenas à prévia.
- Adaptar a política de conteúdo aos destinos autorizados da integração. A página bloqueia o envio de formulários e conexões de API, e permite vídeos HTTPS e incorporações do YouTube e do Vimeo. Os links de telefone e e-mail exigem uma ação do visitante.

## Materiais

O logotipo e a embalagem vieram da pasta original. Os ícones da aba e do celular usam o logotipo Fini com letras em azul-noite e transparência ao redor do oval branco. O céu, a goma decorativa e a cena da rotina são ilustrações produzidas para esta versão. As capas mostram o primeiro quadro de cada vídeo. As fontes DM Sans e Fraunces são locais e incluem as licenças na pasta `fonts`.

Antes da publicação, confira as restrições de uso e as advertências do rótulo com as [orientações da Anvisa sobre melatonina](https://www.gov.br/anvisa/pt-br/assuntos/noticias-anvisa/2021/anvisa-autoriza-a-melatonina-na-forma-de-suplemento-alimentar). A prévia resume essas informações.


Para a revisão dos textos, consulte o [Código de Defesa do Consumidor](https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm), o [Decreto do Comércio Eletrônico](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2013/decreto/d7962.htm), a [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) e o [guia da ANPD sobre cookies](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia_orientativo_cookies_e_protecao_de_dados_pessoais).
