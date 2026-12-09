# 📡 Radar de Preços

Um robô que roda no GitHub quando você pede (botão ↻ do painel). Ele busca a placa de vídeo em lojas confiáveis, guarda o histórico e manda um aviso para o seu celular quando:

- 📉 o menor preço baixa;
- 🟢 a placa volta ao estoque;
- 🎯 o preço fica abaixo do seu alvo (opcional).

O app do celular é um site (GitHub Pages) que pode ser instalado na tela inicial.

## Como funciona

```
GitHub Actions (quando você toca em ↻ no painel)
  └─ abre a busca da Kabum, Pichau, Terabyte e Amazon
  └─ filtra os anúncios pelas regras do config.yml
  └─ salva em docs/data/ (latest.json + history.json)
  └─ se o preço caiu → envia notificação push
GitHub Pages (pasta docs/)
  └─ app que mostra menor preço, gráfico, fabricantes e avisos
```

## Ajustar o que o robô procura

Edite o **`config.yml`** pelo próprio site do GitHub (ícone ✏️):

- **Outra placa:** copie o bloco do produto e troque `id`, `nome`, `busca` e `precisa_ter`.
- **Anúncio errado aparecendo:** adicione a palavra em `nao_pode_ter`.
- **Tirar uma loja:** apague a linha dela em `lojas`.
- **Aviso por preço-alvo:** preencha `preco_alvo`.

## Rodar no computador

```bash
npm install
npm test          # testa as regras de filtro
npm run scrape    # roda o robô (precisa do Google Chrome instalado)
npm run serve     # abre o app em http://localhost:8080
```

## Configuração única no GitHub

1. **Settings → Pages:** Source = *Deploy from a branch*, Branch = `main` / pasta `/docs`.
2. **Settings → Secrets and variables → Actions:**
   - Variable `VAPID_PUBLIC_KEY` = valor de `docs/push.json`
   - Secret `VAPID_PRIVATE_KEY` = chave privada (arquivo `.env` local, nunca no repositório)
   - Secret `PUSH_SUBSCRIPTIONS` = código copiado no app do celular (botão "Copiar código")
3. **Actions → Robô de preços → Run workflow** para rodar a primeira vez.

### iPhone
Abra o site no Safari → Compartilhar → **Adicionar à Tela de Início** → abra pelo ícone → "Ativar avisos". É preciso ter o iOS 16.4 ou mais novo.

### Mais de um celular
O `PUSH_SUBSCRIPTIONS` aceita uma lista: `[{...código do celular 1...}, {...código do celular 2...}]`.

## Lojas pelo Mac (Pichau e Terabyte)

A Pichau e a Terabyte bloqueiam os servidores do GitHub (e de nuvens como a Oracle), mas aceitam a internet de casa. Por isso:

- `config.yml → lojas` rodam no servidor do GitHub quando você pede;
- `config.yml → lojas_pelo_mac` (Pichau, Terabyte) rodam no seu Mac. O botão ↻ do painel já marca o Mac quando ele está ligado.
- Cada busca abre um navegador limpo: com os cookies da busca anterior, Pichau e Terabyte bloqueiam a 2ª busca.

No Mac está instalado o **runner do GitHub Actions** em `~/radar-runner` (nome `mac-de-casa`, etiqueta `radar`), rodando como serviço em segundo plano. O workflow `Lojas pelo Mac` usa esse runner.

- **Pelo painel:** ícone ↻ ao lado da Pichau → "Buscar Pichau agora". Na 1ª vez, o painel pede uma chave do GitHub (fine-grained, só o repositório `radar`, permissões *Actions: Read and write* e *Administration: Read-only*). Ela fica salva só no aparelho.
- **Pelo GitHub:** Actions → Lojas pelo Mac → Run workflow.
- Com o Mac desligado, o pedido fica na fila por até 24 h.
- Preços sem atualização há mais de `horas_validade_preco` (48 h) saem do painel.

Comandos do runner (na pasta `~/radar-runner`): `./svc.sh status`, `./svc.sh stop`, `./svc.sh start`. Para remover: `./svc.sh uninstall` e `./config.sh remove --token <token de remoção do GitHub>`.

**Segurança:** o repositório exige aprovação para qualquer workflow vindo de contribuidores externos, e o workflow do Mac só roda por `workflow_dispatch`.

## Cupons

O robô lê os cupons que a própria loja anuncia na oferta. **Quando o valor do cupom é conhecido, ele entra no preço** (é o que se paga no PIX), e o painel mostra o preço sem cupom riscado ao lado:

- **Kabum:** o selo da busca traz o código (ex.: `ZAFADINHO10`); o valor ("ganhe 10% OFF neste item") vem da página do produto. O robô também usa o preço da oferta ativa ("OFERTAS KABUM") quando houver.
- **Amazon:** selo "Economize X% / R$ X com cupom".
- Promoções de cartão ("15% off com cartão…") não contam como cupom.
- Para mostrar os cupons sem aplicar, use `aplicar_cupons: false` no `config.yml`.

## Limitações conhecidas

- **Mercado Livre, Magalu, Casas Bahia** bloqueiam os servidores; os comparadores **Zoom/Buscapé** funcionam e trazem Magalu e Webcontinental (ainda não integrados).
- Na **Amazon** não dá para saber o vendedor pela página de busca, então anúncios de terceiros podem aparecer.
- Se uma loja bloquear uma execução, o app mostra "falhou" e o robô mantém o último preço conhecido dela para não gerar alertas falsos.
