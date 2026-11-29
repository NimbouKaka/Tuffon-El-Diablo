# Changelog — Itens implementados

> Depois de descompactar, rode `npm install` (caso o `node_modules` não venha incluído
> no pacote para reduzir o tamanho — o `package-lock.json` está presente para uma
> instalação reprodutível) e depois `npm start` para testar, `npm test` para rodar
> os testes unitários do motor de regras, ou `npm run build` / `npm run build:win` para gerar
> os instaladores.

## 10. Redesign visual, navegação por domínios e paleta branco/azul

### 10.1 Navegação por domínios e layout esquerda → direita (`domains.js`)
- Nova estrutura `<aside class="rail">` (barra lateral esquerda fixa) + `<main>` com `<section class="domain" data-domain="ID">` preservando todos os IDs originais sempre montados no DOM.
- Novo domínio **Principal** (`data-domain="home"`): exibe retrato/nome, badge de multiclasse, Inspiração Heroica, seletor de personagem, resumo somente leitura espelhado (PV atual/máx, CA, Iniciativa, Velocidade Efetiva, Proficiência), grade de botões de acesso rápido aos 14 domínios e o bloco **Arquivo & Backup**.
- Barra lateral com botão **Principal**, botões gerados a partir do array de configuração `DOMAINS` com `aria-current="page"` e rodapé fixo (`#saveIndicator`, `#saveDataBtn`, `#darkModeToggle`).
- Troca de domínio com transição horizontal curta (`translateX` + `opacity`, desativada em `prefers-reduced-motion`), foco acessível no `.domain-title` e rolagem para o topo.
- Layouts internos em colunas lado a lado, tabelas largas com `.table-scroll` e Compêndio organizado com barra lateral de seções (`#refNav`) + painel recolhível `<details>` para adicionar entradas.
- Responsividade: barra lateral vira trilho de ícones abaixo de `900px` e colunas empilham abaixo de `700px`.

### 10.2 Paleta branco/azul e impressão PDF (`style.css`)
- Substituídos todos os tokens antigos de pergaminho e cores fixas por tokens semânticos em azul e branco (`--bg`, `--surface`, `--surface-alt`, `--line`, `--ink`, `--ink-soft`, `--accent`, `--accent-strong`, `--accent-soft`, `--focus`, `--ok`, `--warn`, `--danger`), com tema escuro azul-marinho (`body.dark`), tipografia sans-serif de sistema e contraste WCAG AA.
- Adicionado `@media print` exibindo todos os domínios em sequência (anulando `hidden`), ocultando controles de navegação/edição e aplicando quebras de página adequadas para `printToPDF`.

### 10.3 Verificação de integridade de DOM
- Adicionado `tests/dom-ids-snapshot.json` e `tests/dom-ids.test.js` garantindo que todos os IDs originais foram preservados sem duplicatas e que todos os domínios e alvos `data-domain-target` correspondem entre `domains.js` e `index.html`.

## 9. Remoções de UI, Compêndio reordenável, Schema v3 e Fome & Sede corrigido

### 9.1 Remoção do rolador de dados
- Removidos rolagem de d20 por clique (atributos, resistências, perícias, iniciativa), modificadores de Vantagem/Desvantagem (`Shift`/`Ctrl+clique`), toast de rolagem (`#diceToast`), painel de histórico (`#rollHistoryPanel`), atalhos (`I` e `1–6`), `rollD20()` e seus estilos/dicas.
- Os modificadores calculados permanecem exibidos normalmente, sem ação de clique.

### 9.2 Remoção da grade de Condições e card próprio de Exaustão
- Removido o card `.conditions-card` com a grade de toggles (`#conditionsGrid`) e a constante não utilizada `CONDITIONS`. Fichas antigas com esses toggles salvos são ignoradas silenciosamente ao carregar.
- Os campos `#exhaustion`, `#exhaustionPenalty` e `#exhaustionNote` foram movidos para um card próprio **Exaustão** no mesmo local, mantendo IDs e comportamento.
- O bloco de consulta **Condições** no Compêndio foi mantido.

### 9.3 Remoção de "Magias & Truques Conhecidos"
- Removido o card `#spellsTable` da interface, sua lógica em `tables.js`, o reset visual em `resetSheetToBlank()` e os estilos CSS correspondentes.
- Dados legados (`state.spells`) presentes em fichas antigas não são exibidos, mas são preservados no JSON ao salvar ou exportar.

### 9.4 Renomeação, reordenação e exclusão de seções no Compêndio de Classes e Magias
- Seção renomeada para **Compêndio de Classes e Magias**.
- Adicionados botões acessíveis **Subir** (`↑`) e **Descer** (`↓`) — com suporte a foco por teclado e `aria-label` — além de arrastar-e-soltar (HTML5 DnD) para reordenar entradas estáticas e personalizadas dentro de cada grupo.
- Adicionados controles por seção (`.group-title`) para **mover seções inteiras** para cima/baixo (sincronizando `#refContent`, `#refNav` e `#refGroupSelect`) e **excluir seções inteiras** (com confirmação informando o nome e quantas entradas serão removidas).
- Removida a regra que forçava "Condições" a ser sempre a última seção: a ordem agora é livre, e categorias novas vão para o final da lista.
- Adicionado o botão **Restaurar seções padrão**, que limpa `removedGroupIds`, `removedEntryKeys` e `refGroupOrder` e recarrega as seções estáticas originais preservando as entradas personalizadas.
- Os botões de mover seção e de mover entrada (e arrastar) são desabilitados durante busca ativa (`#refSearch`) para evitar ambiguidades com itens ocultos pelo filtro.
- Novos campos salvos com a ficha: `refOrder` (ordem das entradas por grupo), `refGroupOrder` (ordem das seções) e `removedGroupIds` (seções estáticas excluídas). Categorias personalizadas recriadas com o mesmo slug de uma seção estática excluída não são apagadas no carregamento seguinte.
- Lógica pura de ordenação extraída para `ref-order.js` (`moveItem`, `applySavedOrder`) com suíte de testes em `tests/ref-order.test.js`.
- `SCHEMA_VERSION` atualizado para `4` em `migrations.js` (migrações sequenciais até v4 garantindo os campos novos sem apagar dados) e testes sintéticos em `tests/migrations.test.js`.

### 9.5 Correções em Fome & Sede
- Corrigida a lógica de meias rações em `computeFoodSurvival` (`rules-engine.js`) para aplicar +1 nível de Exaustão apenas por **dia inteiro** completo além do limite (`max(0, floor(newDays) - max(floor(current), tolerância))`), corrigindo o bug em que `3 -> 3.5 -> 4` aplicava 2 níveis em vez de 1.
- O app combina a regra clássica de comida de D&D 5e (`3 + mod. CON` dias de tolerância, mínimo 1) com a mecânica de Exaustão de 2024 (`-2` em testes de d20 e `-1,5 m` de velocidade por nível, morte no nível 6).
- Água documentada como **simplificação do app** (menos da metade ou nada = +1 nível de Exaustão automático, sem o teste de CON CD 15 de 2014); opção `"Meia ração"` no seletor de água renomeada para `"Menos da metade"`.

### 9.6 Configuração e Documentação
- Adicionado `"engines": { "node": ">=20.19.0" }` ao `package.json` (necessário para detecção automática de ESM nos testes).
- Criado `README.md` na raiz do projeto.

## 8. Desacoplamento do motor de regras + Testes automatizados + Ajuste de Fome & Sede

### 8.1 Motor de regras puro (`rules-engine.js`)
- Lógica de cálculo extraída de `calc.js` e `tables.js` para um módulo 100% puro e agnóstico de ambiente (sem referências a `document`, `window` ou DOM).
- Funções puras: `computeHitPointsMax`, `computeHitDiceSummary`, `recoverHitDice`, `computeAC`, `computePassivePerception`, `computeExhaustionEffects`, `computeMulticlassSpellSlots`, `computeCarryingCapacity`, `computeInventoryWeight`, `computeFoodSurvival` e `computeWaterSurvival`.
- `calc.js` e `tables.js` agora atuam como adaptadores finos da interface (DOM) para as funções de cálculo puras.

### 8.2 Versionamento e Migrações isoladas (`migrations.js`)
- Lógica de `migrateState()` e constante `SCHEMA_VERSION` movidas para `migrations.js` (livre de dependências de DOM), permitindo testes sintéticos e reutilização.

### 8.3 Suíte de testes automatizados (`tests/*.test.js`)
- Configurado script `npm test` (`node --test`) no `package.json`.
- `tests/rules.test.js`: 11 testes cobrindo modificadores, proficiência, PV monoclasse e multiclasse, dados de vida e recuperação, CA por armadura, percepção passiva, exaustão (0 a 6), espaços de magia multiclasse (completo, meio, artífice, terço, bruxo) e capacidade de carga.
- `tests/migrations.test.js`: testes com casos sintéticos (entradas vazias/nulas, ficha legada v1 sem schemaVersion, preservação de campos existentes e idempotência).

### 8.4 Sistema de Fome & Sede alinhado às regras de D&D 5e
- Resolvido o paradoxo em que jejuar por 4 dias saía mais barato do que comer meia ração.
- Implementada a tolerância de 3 + mod. de Constituição dias (mínimo 1) sem comida. Meia ração conta como meio dia (0.5); comer a ração completa zera a contagem; dias adicionais além da tolerância causam +1 nível de Exaustão.
- Seletor de `hungerDaysWithoutFood` atualizado com suporte a decimais (`step="0.5"`).

## 7. Ficha genérica + Fome &amp; Sede + versionamento do save (esta atualização)

### 7.1 Perícias & Proficiências — alinhamento visual
- O card "Perícias & Proficiências" (`class="card skills"`, em `index.html`)
  tinha `max-width: 820px; margin: 0 auto;` em `style.css`, o que o deixava
  centralizado e destoando das outras seções. Removido — agora ocupa a
  largura cheia da grade, igual a Armas/Recursos/Inventário.

### 7.2 Sistema de Fome & Sede (regras 2024)
- Novo módulo `survival.js`, importado em `app.js` seguindo o mesmo padrão
  dos demais módulos (efeito colateral do import + funções exportadas).
- Novo card **Fome & Sede** em `index.html`, com seletores de ração de
  comida/água do dia, contador automático de dias seguidos sem comer, e
  botão **Avançar Dia** que aplica as penalidades:
  - Comer menos da metade da ração exige teste de Constituição (CD 10);
    falha = +1 nível de Exaustão. Reaproveita `rollD20()` de `ui.js`
    (agora exportado) para o teste ser uma rolagem de verdade, com toast e
    histórico, e não um `confirm()`.
  - A partir do 5º dia consecutivo sem nenhuma comida, a Exaustão passa a
    ser automática (sem teste), por dia.
  - Beber menos da metade da água necessária (ou nada) aplica +1 nível de
    Exaustão automaticamente ao fim do dia.
  - Nova função `addExhaustionLevels()` em `calc.js`, compartilhando o mesmo
    campo/clamp (0–6) já usado por `reduceExhaustionByOne()` no Descanso
    Longo, para as duas fontes de Exaustão nunca divergirem.
- `resetSurvivalState()` é chamado ao criar um personagem novo
  (`resetSheetToBlank()` em `persistence.js`), para não herdar a contagem de
  dias sem comer do personagem anterior.
- Os campos novos (`foodToday`, `waterToday`, `hungerDaysWithoutFood`) são
  persistidos automaticamente pelo mecanismo genérico de `fields` (por id)
  que já existia em `gatherState()`/`loadState()` — nenhuma mudança
  estrutural na persistência foi necessária para o campo em si.

### 7.3 Ficha genérica (remoção de conteúdo do personagem de exemplo)
- Todos os valores específicos do personagem "Tufo" (Tortle BladeSinging)
  foram removidos de `index.html`: nome, espécie, antecedente, classe/
  subclasse, atributos (agora todos 10 por padrão), armadura "Casco de
  Tortle" (opção removida do `<select>`; o `case 'tortle'` em `calc.js`
  ficou como *fallback* silencioso só para não quebrar fichas antigas já
  salvas com esse valor), tabela de Classes & Multiclasse (agora 1 linha em
  branco), armas, magias, recursos de classe e itens de inventário (agora
  tabelas vazias — já era um estado válido, usado por
  `resetSheetToBlank()`), e as anotações/proficiências de armas/talentos.
- `calc.js`: `DEFAULT_SAVE_PROF` e `DEFAULT_SKILL_PROF` (que pré-marcavam
  Testes de Resistência e Perícias do Mago) agora começam vazios — cada
  jogador marca as proficiências da própria classe.
- O "Compêndio de Classes e Magias" (`index.html`) tinha blocos estáticos
  com as magias/características de classe do Tufo (BladeSinging, Guerreiro,
  Mago, Talentos, Truques, 1º Círculo) — removidos. O bloco "Condições"
  (regras genéricas do sistema, não específicas de personagem) foi mantido,
  assim como toda a lógica de busca/adicionar/remover entradas em
  `reference.js`, que já era 100% dinâmica e não dependia dos blocos
  removidos.

### 7.4 Versionamento e migração do arquivo de salvamento
- `persistence.js`: toda ficha salva/exportada agora carrega um campo
  `schemaVersion` (constante `SCHEMA_VERSION`). Fichas salvas antes desse
  campo existir são tratadas como versão 1.
- Nova função `migrateState()`, com um objeto `MIGRATIONS` indexado pela
  versão de origem (`{ 1: (state) => ... }`). Rodada automaticamente em
  `loadState()` (tanto no carregamento normal quanto na migração legada do
  `localStorage`) e na importação de JSON (`importStateFromFile()`), sempre
  preservando os dados existentes e só preenchendo o que estiver faltando.
- Isso cobre tanto o caso comum (campo novo com id novo, já resolvido
  "de graça" pelo mecanismo genérico de `fields`) quanto o caso de uma
  migração futura precisar transformar/renomear dados de verdade — basta
  adicionar uma nova entrada em `MIGRATIONS` e incrementar
  `SCHEMA_VERSION`.

### Sugestões de arquitetura consideradas, mas não implementadas nesta rodada
(ficam registradas aqui para uma próxima iteração, se fizer sentido)
- Extrair os catálogos de dados "estáticos" do sistema (`ARMOR_CATALOG` em
  `calc.js`, tabelas de progressão de conjurador em `tables.js`, lista de
  `SKILLS`/`CONDITIONS`) para um módulo `rules-data.js` único, separando
  "dados de regra do D&D" de "lógica de cálculo" — hoje ficam misturados
  dentro de `calc.js`/`tables.js`.
- Testes automatizados (mesmo que só alguns testes unitários para
  `computeHitPointsMax()`, `proficiencyForLevel()` e `migrateState()`, que
  são funções puras fáceis de testar isoladamente) — o projeto não tem
  nenhum teste hoje.
- Um pequeno README explicando a arquitetura modular atual (um arquivo por
  responsabilidade) ajudaria quem for mexer no projeto depois; hoje essa
  explicação só existe espalhada em comentários de cabeçalho de cada arquivo.

## 1. Múltiplas fichas (seletor de personagem)
- Novo seletor `<select id="characterSelect">` no topo da ficha, populado via
  `window.api.listCharacters()` (já existia na API, agora é chamado).
- Botões **+ Novo Personagem**, **Renomear** e **Excluir**.
- Trocar de personagem salva a ficha atual, guarda o nome do personagem ativo
  em `localStorage` (`ficha-active-character` — só o *nome*, os dados
  continuam 100% em arquivo) e dá `location.reload()`: reinicializa toda a
  página/estado sem reiniciar o processo do Electron.
- "Novo Personagem" pede o nome (modal de prompt customizado, ver item novo em
  `ui.js`/`customPrompt`) e reseta a ficha para um estado em branco antes de
  salvar (em vez de herdar os dados de exemplo do "Tufo").
- Arquivo principal: `persistence.js` (variável `CHARACTER_SLUG` agora é
  dinâmica em vez de fixa).

## 2. Espaços de magia calculados por classe
- `tables.js`: `spellLevels` fixo foi substituído por `updateSpellSlots()`,
  que lê a tabela de Classes & Multiclasse e recalcula os totais da tabela de
  Espaços de Magia automaticamente a cada alteração (nível, classe, subclasse
  ou Dado de Vida).
- Implementa a tabela padrão de progressão de conjurador (completo/meio/terço)
  e a tabela de multiclasse do PHB (`FULL_CASTER_SLOTS`, níveis 1–20).
- Bruxo (conjurador de pacto) é tratado à parte: aparece como um aviso
  informativo abaixo da tabela ("Magia de Pacto"), já que esse pool não soma
  com o dos outros conjuradores e recarrega em Descanso Curto.
- Guerreiro/Ladino só contam como conjuradores de terço se a Subclasse
  contiver "Cavaleiro Arcano"/"Eldritch Knight" ou "Trapaceiro Arcano"/
  "Arcane Trickster".
- A coluna "Gastos" nunca é tocada pelo recálculo — só o "Total".

## 3. PV Máximo calculado (em vez de editado manualmente)
- Nova coluna **Dado de Vida** (d6/d8/d10/d12) na tabela de Classes &
  Multiclasse.
- `calc.js`: `computeHitPointsMax()` soma, para cada nível de cada classe, o
  dado de vida (máximo no 1º nível do personagem, média arredondada para cima
  nos demais níveis — inclusive o 1º nível de uma classe multiclasse) + mod.
  de Constituição por nível.
- Checkbox **"PV rolado (manual)"** ao lado do campo: quando marcado, o campo
  volta a ser editável livremente (para quem rolou o dado em vez de usar a
  média); quando desmarcado (padrão), o campo fica somente leitura e
  recalculado automaticamente.

## 4. Empacotamento / build (Electron)
- `package.json`: adicionado bloco `"files"` explícito (evita empacotar lixo
  se dependências forem adicionadas no futuro).
- Ícones multiplataforma gerados a partir do `icon.ico` existente:
  `build/icon.icns` (macOS) e `build/icons/{16,32,48,64,128,256,512,1024}.png`
  + `build/icon.png` (Linux/AppImage). Configurados em `build.mac.icon` e
  `build.linux.icon`.
- `electron-updater` adicionado como dependência real (`npm install` já
  rodado, presente no `package-lock.json`) e integrado em `main.js`
  (`initAutoUpdate()`), protegido por `try/catch` e só ativo em builds
  empacotadas (`app.isPackaged`).
- `build.publish` configurado como exemplo (`provider: "github"`) — troque
  `owner`/`repo` pelos seus antes de publicar de verdade.
- A pasta `dist/` antiga (referenciando o `script.js` legado) foi removida.
  Rode `npm run build` para gerar uma nova.

## 5. Validação e robustez de entrada
- `min`/`max` reforçados em: atributos (1–30), Deslocamento, CA base,
  bônus extras de CA/Iniciativa/Percepção Passiva, PV atual/temporário,
  recursos de classe (atual/máximo), nível de classe (1–20).
- Guardas de nulidade adicionadas em `tables.js` (armas, magias, recursos,
  inventário, descansos) e `calc.js`/`persistence.js`: qualquer bloco que
  antes assumia `weaponsTableBody`/`spellsTableBody`/`resourcesTableBody`/
  `inventoryTableBody`/`classesTableBody` sempre presentes agora verifica
  antes de agir, relevante agora que o código é modular e cada arquivo não
  controla o HTML completo.

## 6. UX menor
- **Sobrecarga de peso**: destaque muito mais forte (fundo sólido na cor de
  destaque + ícone de aviso "⚠ Sobrecarregado —"), não só a cor do texto.
- **Atalhos de teclado**: tecla `I` rola Iniciativa; teclas `1`–`6` rolam o
  Teste de Resistência de FOR/DES/CON/INT/SAB/CAR. Desativados enquanto o
  foco estiver em um campo de formulário ou um modal estiver aberto. Dica
  visível no card de Testes de Resistência.
- **Indicador de "não salvo"**: agora com fundo, cor e negrito sempre que
  houver alterações pendentes (antes era só um texto discreto e semi-
  transparente).

## Extras não pedidos explicitamente, mas necessários para os itens acima
- Novo modal `customPrompt` em `ui.js` (padrão do `customConfirm` já
  existente), usado para nomear/renomear personagens sem o `window.prompt()`
  nativo (que tem o mesmo problema de foco do `window.confirm()` já
  documentado no código).
- `clearCustomRefEntries()` em `reference.js`, usado ao criar um personagem
  novo para não herdar entradas customizadas da Referência do personagem
  anterior.
