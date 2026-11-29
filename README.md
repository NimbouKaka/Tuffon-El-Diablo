# Tuffon El Diablo

Ficha de personagem interativa para Dungeons & Dragons (5ª Edição / regras de Exaustão 2024), construída em **Electron** com JavaScript Vanilla (ES Modules) sem frameworks externos.

## Pré-requisitos

* **Node.js** `>= 20.19.0` (necessário para detecção automática de ES Modules ao rodar a suíte de testes)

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

* `main.js` / `preload.js` — Processo principal do Electron, protocolo `app://`, escrita atômica com backup `.bak`, exportação em PDF e segurança (`contextIsolation`, `sandbox`).
* `rules-engine.js`, `migrations.js`, `ref-order.js` — Módulos puros (regras de D&D, migrações de schema e ordenação do Compêndio), sem dependências de DOM, testados em `tests/`.
* `domains.js` — Configuração e navegação esquerda → direita por domínios (barra lateral `.rail`, tela Principal com resumo espelhado e 14 domínios especializados).
* `calc.js`, `tables.js`, `persistence.js`, `reference.js`, `survival.js`, `ui.js`, `portrait.js` — Adaptadores de interface e módulos da ficha em `index.html`.
