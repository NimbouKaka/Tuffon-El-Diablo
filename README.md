# Tuffon El Diablo

[![Testes](https://github.com/NimbouKaka/Tuffon-El-Diablo/actions/workflows/test.yml/badge.svg)](https://github.com/NimbouKaka/Tuffon-El-Diablo/actions/workflows/test.yml)

Ficha de personagem interativa para Dungeons & Dragons (5ª Edição / regras de Exaustão 2024), construída em **Electron** com JavaScript Vanilla (ES Modules) sem frameworks externos.

> **Compêndio:** o aplicativo acompanha apenas o bloco padrão de **Condições** pré-carregado; o jogador cadastra suas próprias entradas (classes, magias, talentos etc.) diretamente no painel **Adicionar à Referência**.

## Pré-requisitos

* **Node.js** `>= 22.13.0` (exigido pelo `pdfjs-dist` e para detecção automática de ES Modules nos testes)

## Comandos Principais

Instalar dependências:
```bash
npm install
```

Executar o aplicativo em modo de desenvolvimento:
```bash
npm start
```

Rodar os testes unitários do motor de regras e migrações (`node --test`):
```bash
npm test
```

Gerar instalador para Windows (`dist/`):
```bash
npm run build:win
```

## Estrutura Básica

* `main.js` / `preload.js` — Processo principal do Electron, protocolo `app://`, escrita atômica com backup `.bak`, leitor e extração sob demanda de PDF no processo principal, exportação em PDF e segurança (`contextIsolation`, `sandbox`).
* `book-utils.cjs`, `book-extract.cjs`, `book-layout.cjs`, `spell-parser.cjs` — Utilitários e pipeline em 3 camadas para PDF: validação/URL, leitura via `pdfjs-dist` (em memória), reconstrução de layout/colunas (puro) e análise de blocos de magia (puro).
* `rules-engine.js`, `migrations.js`, `ref-order.js`, `ref-utils.js`, `state-utils.js` — Módulos puros (regras de D&D, migrações de schema, ordenação/busca do Compêndio e normalização de estado), sem dependências de DOM, testados em `tests/`.
* `domains.js` — Configuração e navegação esquerda → direita por domínios (barra lateral `.rail`, tela Principal com resumo espelhado e 14 domínios especializados).
* `calc.js`, `tables.js`, `persistence.js`, `reference.js`, `survival.js`, `ui.js`, `portrait.js` — Adaptadores de interface e módulos da ficha em `index.html`.

## Vincular Livro de Regras em PDF (Compêndio)

No domínio **Compêndio**, o painel recolhível **Livro (PDF)** permite vincular o seu arquivo PDF local do livro de regras para abrir entradas diretamente na página correspondente e importar magias de forma assistida:

1. Abra o painel **Livro (PDF)** no topo do Compêndio e clique em **Escolher PDF…** para selecionar o arquivo `.pdf` no seu computador.
2. Se a numeração impressa do livro diferir do índice do PDF (ex.: páginas de capa/sumário), informe o valor em **Deslocamento de páginas** (por exemplo, `4` se a página 10 do livro for a página 14 do PDF) e clique em **Aplicar**. Se a página impressa do seu PDF já coincidir com o índice do PDF, mantenha o deslocamento em `0`.
3. Em qualquer entrada do Compêndio (estática ou personalizada), clique em **pág.** para definir ou limpar o número da página impressa, ou preencha **Página no livro** ao criar uma nova entrada em **Adicionar à Referência**.
4. Clique em **📖 Abrir no livro** para abrir o PDF diretamente na página calculada.

### Importar magias do PDF (assistido)

Com um PDF vinculado (com camada de texto selecionável; o app não faz OCR), clique em **Importar magias do livro…** no painel **Livro (PDF)**:

1. **Intervalo e diagnóstico:** informe as páginas do livro (a interface exibe sempre `Livro p. X / PDF p. Y`). Antes de varrer muitas páginas, teste **Ver texto de uma página** para conferir:
   - **Texto limpo extraído:** verifique se as duas colunas foram lidas na ordem certa (esquerda de cima para baixo, depois direita), se hifens de fim de linha foram unidos (`hifensUnidos`) e se cabeçalhos/rodapés sumiram do texto.
   - **Itens descartados:** mostra o que foi removido automaticamente (margem superior/inferior, cabeçalho/rodapé, número de página, texto repetido entre páginas ou texto vertical/rotacionado) com o motivo e coordenadas.
   - Se aparecer o aviso de que a página impressa detectada coincide com o índice do PDF enquanto o deslocamento não é `0`, ajuste o deslocamento antes de importar.
2. **Varredura e revisão:** clique em **Varrer magias no intervalo** (máximo de 400 páginas por vez; pode ser cancelada a qualquer momento). Na prévia, marque/desmarque itens, edite nomes se desejar e revise a área separada de **Blocos não reconhecidos** (com opção **Cadastrar manualmente**).
3. **Confirmação:** nada é salvo antes de clicar em **Importar selecionadas**. As magias vão para **Truques** e **Magias — Nº círculo**, com a página vinculada em `refPages`. Em caso de nome repetido no mesmo grupo, o app pergunta se deseja **Pular**, **Substituir** ou **Manter as duas**.

> **Privacidade e direitos autorais:** o caminho do PDF e o deslocamento ficam salvos **apenas na sua máquina** (`userData/app-settings.json`), e o texto extraído fica só em memória durante a sessão (sem cache em disco). As entradas importadas são gravadas apenas na sua ficha local (`userData/characters/*.json`). Caso o PDF seja material protegido por direitos autorais, **não versione no Git nem compartilhe/distribua** o arquivo da ficha com o texto importado.
