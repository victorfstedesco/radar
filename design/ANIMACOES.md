# Animações do Radar — spec para aplicar depois

O painel v2 já está no ar sem animações. Este documento diz **o que** animar, **por que** e **como**, para aplicar em uma segunda etapa sem mexer na estrutura.

## Princípios

1. **Movimento conta a história do preço.** A gente anima o que mudou (o preço caiu, o alvo foi batido, chegou um registro novo) e não o que só decora.
2. **Rápido no clique, calmo na leitura.** Uma resposta a uma ação leva de 120 a 220ms. Uma revelação de dados leva de 400 a 900ms e acontece **uma vez** por carga.
3. **Uma coisa protagonista por vez.** No carregamento, a ordem é: preço → veredito → gráfico → resto.
4. **Acessível.** Com `prefers-reduced-motion: reduce`, tudo vira fade de 120ms ou corte seco (ver o fim do documento).
5. **Só `transform`, `opacity`, `clip-path` e `stroke-dashoffset`.** Nada de animar `width`, `height` ou `top`, para manter 60fps no celular.

## Tokens

```css
:root {
  --ease-out: cubic-bezier(.22, 1, .36, 1);      /* entradas, revelações */
  --ease-in-out: cubic-bezier(.65, 0, .35, 1);   /* trocas de estado */
  --ease-spring: cubic-bezier(.34, 1.56, .64, 1);/* micro "pop" (overshoot leve) */
  --d-fast: 140ms;  --d-base: 220ms;  --d-slow: 480ms;  --d-reveal: 900ms;
  --stagger: 60ms;
}
```

---

## 1. Carregamento (coreografia de entrada)

| # | Elemento | Animação | Atraso | Duração |
|---|---|---|---|---|
| 1 | Sidebar + topbar | fade, sem deslocamento | 0 | `--d-base` |
| 2 | Hero `.price .big` | **contador** de 0 até o preço (ver 2) + `translateY(8px)→0` | 80ms | 700ms |
| 3 | `.verdict` | fade + `scale(.96)→1` com `--ease-spring` | ao terminar o contador | `--d-base` |
| 4 | `.context > div` | fade + `translateY(6px)`, em cascata | +`--stagger` cada | `--d-slow` |
| 5 | Gráfico | **desenho da linha** (ver 3) | 250ms | `--d-reveal` |
| 6 | Ofertas `li` | fade + `translateX(-6px)`, em cascata | 400ms + 40ms·i | `--d-slow` |
| 7 | Timeline `#feed li` | cards “caem” na pilha (ver 5) | 500ms + 50ms·i (até 6 itens) | `--d-slow` |

Só roda na **primeira** carga da sessão (`sessionStorage['radar.intro']`). Os recarregamentos por `visibilitychange` usam as transições de atualização (seção 6).

```css
.reveal { opacity: 0; transform: translateY(6px); }
.ready .reveal { opacity: 1; transform: none;
  transition: opacity var(--d-slow) var(--ease-out), transform var(--d-slow) var(--ease-out);
  transition-delay: calc(var(--i, 0) * var(--stagger)); }
```

## 2. Preço: contador “odômetro”

- Na entrada, o preço sobe de forma acelerada até o valor (easing `easeOutExpo`, 700ms) em `tabular-nums` para os dígitos não pularem de largura.
- Ao **trocar de produto** ou chegar um preço novo: rolagem por dígito, tipo odômetro. Cada dígito é uma coluna `0–9` que se move com `translateY(-n * 1em)`, e só os dígitos que mudaram se mexem.
  - Preço caiu → os dígitos rolam **para baixo**, e o valor dá um flash verde (`color: var(--good)` por 600ms, depois volta para `--text`).
  - Preço subiu → os dígitos rolam para cima, com flash `--bad`.
- Os centavos entram 80ms depois dos inteiros.

```js
function countUp(el, to, ms = 700) {
  const t0 = performance.now(), ease = (x) => 1 - Math.pow(2, -10 * x);
  const tick = (now) => { const p = Math.min(1, (now - t0) / ms);
    el.textContent = brl(to * ease(p)).split(',')[0]; if (p < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
```

## 3. Gráfico

- **Desenho da linha:** `stroke-dasharray = stroke-dashoffset = path.getTotalLength()` e depois anima o offset até 0 em `--d-reveal` `--ease-in-out`. Como o gradiente verde→vermelho já está no stroke, a cor “acende” conforme a linha avança.
- **Área:** `clip-path: inset(0 100% 0 0)` → `inset(0 0 0 0)` sincronizado com a linha, opacidade de 0 a 1.
- **Ponto de hoje:** ao fim do desenho, `scale(0)→1` com `--ease-spring`, depois um **pulso** discreto (anel de 5→14px com opacidade .5→0, a cada 2,4s, só 3 vezes).
- **Etiqueta “mín”:** fade + `translateY(4px)`, 150ms depois do ponto.
- **Linha do alvo:** os traços “marcham” (`stroke-dashoffset` em loop de 20s linear). É quase imperceptível, mas mostra que é um valor vivo. Pare quando o alvo for atingido.
- **Troca de período (7/30/90d):** não redesenha do zero. Faz um morph do `d` em 380ms (interpolar os pontos reamostrados para N fixo, ex. 64) e transiciona os rótulos do eixo com crossfade.
- **Hover:** o tooltip segue o ponteiro com `transition: transform 80ms linear`, e o marcador muda de cor junto com a altura do preço.

## 4. Alvo (botão dinâmico)

É a micro-interação mais importante, porque é onde a pessoa age.

1. **Abrir:** o botão “Alvo R$ 4.200” **se transforma** no campo, usando morph de largura por FLIP:
   - meça a largura do botão e a do form
   - aplique `scaleX` inverso
   - anime até 1 em `--d-base` `--ease-out`

   O ícone 🎯 gira 90° e vira o “R$”. O popover desce com `translateY(-4px)→0` + fade, e as sugestões entram em cascata de 30ms.
2. **Digitando:** cada dígito novo dá um “tick” (`scale(1.04)` por 90ms) no valor.
3. **Confirmar (✓):**
   - o form encolhe de volta para botão, e o novo valor entra com o contador
   - a linha rosa no gráfico **desliza** do valor antigo para o novo (`transform: translateY`, 420ms `--ease-out`)
   - a barra “falta para o alvo” anima a largura via `scaleX` com `transform-origin: left`
   - se o preço atual já estiver abaixo do alvo: **confete mínimo** de 8 partículas rosas (`--pink`) saindo do botão, 600ms, e o veredito troca para rosa com crossfade
4. **Cancelar (✕ / Esc / clicar fora):** o reverso do item 1, em `--d-fast`.
5. **Remover alvo:** a linha rosa faz fade + `scaleX(0)` a partir do rótulo.

## 5. Timeline “Registros de preço”

- **Pilha de cards:** as camadas de trás (`::before/::after`) começam colapsadas (`translateY(0) scale(1)`) e “abrem” para `translateY(6px/12px) scale(.97/.94)` 120ms depois do card entrar, como um baralho assentando.
- **Registro novo** (após `visibilitychange` com dados novos): o card novo entra pelo topo com `translateY(-12px)` + fade, empurrando os outros (FLIP nos `li`). O nó do trilho faz um **ping** na cor do evento (verde caiu / vermelho subiu / ciano reposição).
- **Trilho:** a linha vertical se desenha de cima para baixo (`scaleY 0→1`, `transform-origin: top`) junto com a cascata de entrada.
- **Hover no card:** `translateY(-2px)` e as camadas de trás se afastam mais 2px. Dá sensação de “pegar” a pilha.
- **“Ver histórico completo”:** os itens extras entram em cascata de 30ms, e a altura cresce com `grid-template-rows: 0fr → 1fr`.

## 6. Atualizações de dados (recarga silenciosa)

- O indicador “Atualizado às …”: o ponto verde pisca uma vez (`opacity 1→.3→1`, 600ms) quando chega dado novo.
- Ofertas que mudaram de posição: FLIP de 300ms. Oferta nova: highlight de fundo `--surface-2` que some em 1,2s.
- O sino ganha um **badge** com `scale(0)→1` `--ease-spring` e uma leve oscilação do ícone (`rotate ±12°`, 3 ciclos, 500ms).

## 7. Navegação e modal

- **Trocar de produto:** crossfade de 160ms do conteúdo principal (`opacity` + `translateY(4px)`), mais o odômetro no preço e o morph no gráfico. O item ativo da sidebar recebe um “pill” de fundo que **desliza** entre os itens (`view-transition-name: nav-pill` ou um elemento absoluto movido por `transform`).
- **Período 7/30/90d:** o mesmo pill deslizante no `.seg`.
- **Modal (`dialog`):** o backdrop faz fade + `backdrop-filter: blur(0→8px)`. A caixa faz `translateY(12px) scale(.98)→none` em `--d-base` `--ease-out`. No celular, vira **bottom sheet** (`translateY(100%)→0`) com arraste para fechar.
- **Botão primário:** `:active { transform: scale(.97) }` em 90ms. A seta `↗` desliza 2px em diagonal no hover.

## 8. Estados vazios e erro

- **Carregando:** skeleton com shimmer (gradiente `--surface-2 → --surface-3` deslizando em 1,4s), com o mesmo formato do conteúdo final para não pular layout.
- **Sem estoque:** o preço “—” respira (`opacity .5↔1`, 2,4s), sem movimento.
- **Loja falhou:** o ícone de alerta balança uma vez (`rotate` ±8°).

## 9. Movimento reduzido

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 1ms !important; animation-iteration-count: 1 !important;
    transition-duration: 120ms !important; transition-property: opacity !important;
  }
}
```

Em JS, com `matchMedia('(prefers-reduced-motion: reduce)').matches`: sem contador e sem odômetro (valor final direto), sem desenho de linha, sem confete, sem pulso.

## 10. Ordem sugerida de implementação

1. Tokens + reduced-motion (base de tudo)
2. Alvo: morph do botão + linha rosa deslizando (maior valor percebido)
3. Desenho da linha do gráfico + ponto de hoje
4. Odômetro do preço
5. Coreografia de entrada
6. Timeline (pilha, ping, FLIP)
7. Pill deslizante, modal como bottom sheet, skeleton

Ferramentas: CSS puro + a **View Transitions API** (`document.startViewTransition`) para troca de produto, com fallback para crossfade simples. Nenhuma biblioteca é necessária. Se o morph do gráfico ficar trabalhoso, a alternativa é o [flubber](https://github.com/veltman/flubber) via CDN (~8 KB).
