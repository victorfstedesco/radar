# 📡 Radar de Preços

Um robô que roda sozinho no GitHub duas vezes por dia. Ele busca a placa de vídeo em lojas confiáveis, guarda o histórico e manda um aviso para o seu celular quando:

- 📉 o menor preço baixa;
- 🟢 a placa volta ao estoque;
- 🎯 o preço fica abaixo do seu alvo (opcional).

O app do celular é um site (GitHub Pages) que pode ser instalado na tela inicial.

## Como funciona

```
GitHub Actions (09h e 19h)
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

## Limitações conhecidas

- **Mercado Livre** ficou de fora: ele bloqueia robôs e a API dele agora exige login.
- Na **Amazon** não dá para saber o vendedor pela página de busca, então anúncios de terceiros podem aparecer.
- Se uma loja bloquear uma execução, o app mostra "falhou" e o robô mantém o último preço conhecido dela para não gerar alertas falsos.
