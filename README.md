# Leilões Caixa MG

Painel que avalia todos os imóveis à venda pela Caixa em Minas Gerais e diz quais valem a pena comprar, separando os que aceitam financiamento dos que são só à vista. Cada imóvel recebe uma nota de 0 a 100, uma estimativa de venda e aluguel pelo mercado, uma simulação de financiamento SBPE e um veredito (Comprar, Cautela, Só para renda, Evitar).

Painel independente, sem vínculo com a Caixa Econômica Federal. As notas e estimativas são modelos, não recomendação de investimento.

## Como a base é atualizada

Todo dia às 07:00 (Brasília) o GitHub Actions ([`.github/workflows/atualizar.yml`](.github/workflows/atualizar.yml)):

1. baixa `Lista_imoveis_MG.csv` do portal da Caixa (`scripts/baixar.mjs`);
2. recalcula custos, margem, notas, mercado, veredito e rankings (`scripts/processar.mjs`);
3. guarda a base e o histórico no repositório e publica o site no GitHub Pages.

O portal da Caixa tem um bloqueador de robôs. Se ele recusar o download automático, o script **não tenta contornar**: mantém a base anterior e o painel mostra "Atualização automática pendente" no topo. Nesse caso:

- baixe o CSV no portal (venda-imoveis.caixa.gov.br → Lista de imóveis → MG);
- no GitHub, abra a pasta `entrada/`, clique em **Add file → Upload files** e solte o arquivo (qualquer nome, ex. `Lista_imoveis_MG (9).csv`);
- o robô processa o arquivo e publica em 2 a 3 minutos.

Também dá para rodar à mão em **Actions → Atualizar base e publicar → Run workflow**.

## Estrutura

| Caminho | O que é |
|---|---|
| `entrada/Lista_imoveis_MG.csv` | Lista mais recente da Caixa (Latin-1, `;`) |
| `dados/cidades_mg.json` | População do IBGE (Censos 2022 e 2010), crescimento e nota de polo dos 853 municípios. Gerado por `scripts/cidades.mjs` |
| `dados/bairros.json` | Notas qualitativas de bairro (1 a 5) por cidade, opcional |
| `dados/mercado.json` | Pesquisa manual de mercado por imóvel, opcional; substitui a estimativa paramétrica |
| `dados/verificacao.json` | Conferência manual no portal (status, preço novo, penalidade), opcional |
| `dados/historico.json` | Primeira aparição, mudanças de preço e saídas da lista |
| `site/` | O painel (HTML, CSS e JavaScript puro, gráficos em SVG) e `site/data/imoveis.json` |

### Formato dos arquivos opcionais

```jsonc
// dados/bairros.json
{ "MONTES CLAROS": { "ALTO SAO JOAO": 2, "ACACIAS": 3, "_default": 2.5 } }

// dados/mercado.json  (chave = número do imóvel)
{ "8555537485700": { "vmin": 60000, "vp": 70000, "vmax": 87000, "amin": 600, "ap": 700, "amax": 800,
    "conf": "alta", "lei": "Leitura crítica…", "ver": "Só para renda", "cls": "renda", "motivo": "…",
    "comps": [{ "tipo": "Caixa", "desc": "Apto 2 qtos", "area": 46, "preco": 63000, "fonte": "Caixa", "link": "https://…" }] } }

// dados/verificacao.json
{ "10222637": { "st": "Disponível", "p": 128087.64, "fin": false, "pen": 8, "ob": "Ação judicial na matrícula" } }
```

## Rodar localmente

```powershell
node scripts/processar.mjs      # processa entrada/*.csv
node scripts/servidor.mjs       # http://localhost:8080
```

Requer só Node 20+; não há dependências.
