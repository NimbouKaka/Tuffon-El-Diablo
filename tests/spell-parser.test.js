import test from 'node:test';
import assert from 'node:assert/strict';
import spellParser from '../spell-parser.cjs';

const { parseSpellBlocks, parseLevelAndSchool } = spellParser;

test('bloco completo em PT-BR (formato 2014) é extraído com todos os campos', () => {
  const res = parseSpellBlocks([
    {
      pageNumber: 210,
      lines: [
        { text: 'Centelha Etérea', isHeading: true },
        { text: '2º nível de Evocação' },
        { text: 'Tempo de Conjuração: 1 ação' },
        { text: 'Alcance: 18 metros' },
        { text: 'Componentes: V, S, M (um cristal de quartzo polido)' },
        { text: 'Duração: Instantânea' },
        { text: 'Você dispara um dardo cintilante contra uma criatura visível no alcance.', startsParagraph: true },
      ],
    },
  ]);

  assert.equal(res.unrecognized.length, 0);
  assert.equal(res.blocks.length, 1);
  const spell = res.blocks[0];
  assert.equal(spell.name, 'Centelha Etérea');
  assert.equal(spell.level, 2);
  assert.equal(spell.school, 'Evocação');
  assert.equal(spell.castingTime, '1 ação');
  assert.equal(spell.range, '18 metros');
  assert.equal(spell.components, 'V, S, M (um cristal de quartzo polido)');
  assert.equal(spell.material, 'um cristal de quartzo polido');
  assert.equal(spell.duration, 'Instantânea');
  assert.equal(spell.page, 210);
  assert.ok(spell.confidence >= 0.9);
});

test('bloco completo em PT-BR (formato 2024 com classes entre parênteses) é extraído', () => {
  const res = parseSpellBlocks([
    {
      pageNumber: 245,
      lines: [
        { text: 'Vínculo Astral', isHeading: true },
        { text: '3º Círculo, Conjuração (Bardo, Feiticeiro, Mago)' },
        { text: 'Tempo de Conjuração: 1 ação bônus' },
        { text: 'Alcance: 9 metros' },
        { text: 'Componentes: V, S' },
        { text: 'Duração: Concentração, até 1 minuto' },
        { text: 'Um fio luminoso conecta você e um aliado voluntário durante o combate.', startsParagraph: true },
      ],
    },
  ]);

  assert.equal(res.blocks.length, 1);
  assert.equal(res.blocks[0].level, 3);
  assert.equal(res.blocks[0].school, 'Conjuração');
  assert.equal(res.blocks[0].classes, 'Bardo, Feiticeiro, Mago');
});

test('bloco completo em inglês (EN) é reconhecido corretamente', () => {
  const res = parseSpellBlocks([
    {
      pageNumber: 312,
      lines: [
        { text: 'Starlight Ward', isHeading: true },
        { text: 'Level 4 Abjuration (Cleric, Wizard)' },
        { text: 'Casting Time: 1 reaction' },
        { text: 'Range: Self' },
        { text: 'Components: V, S, M (a silver pin)' },
        { text: 'Duration: 1 round' },
        { text: 'A shimmering barrier surrounds you and reduces incoming radiant harm.', startsParagraph: true },
      ],
    },
  ]);

  assert.equal(res.blocks.length, 1);
  const s = res.blocks[0];
  assert.equal(s.name, 'Starlight Ward');
  assert.equal(s.level, 4);
  assert.equal(s.school, 'Abjuration');
  assert.equal(s.classes, 'Cleric, Wizard');
  assert.equal(s.castingTime, '1 reaction');
  assert.equal(s.material, 'a silver pin');
});

test('truque em PT-BR (sem número de nível) retorna level 0', () => {
  const res = parseSpellBlocks([
    {
      pageNumber: 205,
      lines: [
        { text: 'Lâmina de Bruma', isHeading: true },
        { text: 'Truque de Ilusão (Mago)' },
        { text: 'Tempo de Conjuração: 1 ação' },
        { text: 'Alcance: Toque' },
        { text: 'Componentes: V, S' },
        { text: 'Duração: 1 turno' },
        { text: 'Uma lâmina translúcida aparece brevemente em sua mão livre.', startsParagraph: true },
      ],
    },
  ]);

  assert.equal(res.blocks.length, 1);
  assert.equal(res.blocks[0].level, 0);
  assert.equal(res.blocks[0].school, 'Ilusão');
});

test('cantrip em inglês retorna level 0', () => {
  const ls = parseLevelAndSchool('Transmutation cantrip');
  assert.equal(ls.level, 0);
  assert.equal(ls.school, 'Transmutation');
});

test('magia com texto "Usando um Espaço de Magia de Nível Superior" e "At Higher Levels"', () => {
  const resPt = parseSpellBlocks([
    {
      pageNumber: 150,
      lines: [
        { text: 'Pulso Tectônico', isHeading: true },
        { text: '1º círculo, Transmutação (Druida)' },
        { text: 'Tempo de Conjuração: 1 ação' },
        { text: 'Alcance: 18 metros' },
        { text: 'Componentes: V, S' },
        { text: 'Duração: Instantânea' },
        { text: 'O chão vibra sob o alvo causando dano contundente imediato.', startsParagraph: true },
        { text: 'Usando um Espaço de Magia de Nível Superior. O dano aumenta em 1d8 por nível acima do 1º.', startsParagraph: true },
      ],
    },
  ]);

  assert.equal(resPt.blocks.length, 1);
  assert.ok(resPt.blocks[0].text.includes('chão vibra'));
  assert.equal(resPt.blocks[0].higherLevels, 'O dano aumenta em 1d8 por nível acima do 1º.');

  const resEn = parseSpellBlocks([
    {
      pageNumber: 151,
      lines: [
        { text: 'Frost Bolt', isHeading: true },
        { text: '1st-level evocation' },
        { text: 'Casting Time: 1 action' },
        { text: 'Range: 60 feet' },
        { text: 'Components: V, S' },
        { text: 'Duration: Instantaneous' },
        { text: 'You hurl a shard of compressed ice toward a creature in range.', startsParagraph: true },
        { text: 'At Higher Levels. When you cast this spell using a slot of 2nd level or higher, damage increases.', startsParagraph: true },
      ],
    },
  ]);

  assert.equal(resEn.blocks.length, 1);
  assert.ok(resEn.blocks[0].higherLevels.startsWith('When you cast this spell'));
});

test('rótulos em ordem diferente e variação de maiúsculas/acentos são reconhecidos', () => {
  const res = parseSpellBlocks([
    {
      pageNumber: 188,
      lines: [
        { text: 'Eco Silencioso', isHeading: true },
        { text: '2º NIVEL DE ENCANTAMENTO (Bardo, ritual)' },
        { text: 'DURACAO: 10 minutos' },
        { text: 'ALCANCE: 9 metros' },
        { text: 'TEMPO DE CONJURACAO: 1 ação' },
        { text: 'COMPONENTES: V, S' },
        { text: 'Todos os sons na área selecionada tornam-se abafados para observadores externos.', startsParagraph: true },
      ],
    },
  ]);

  assert.equal(res.blocks.length, 1);
  assert.equal(res.blocks[0].ritual, true);
  assert.equal(res.blocks[0].classes, 'Bardo');
  assert.equal(res.blocks[0].duration, '10 minutos');
  assert.equal(res.blocks[0].castingTime, '1 ação');
});

test('componentes com material longo quebrado em duas linhas são reunidos', () => {
  const res = parseSpellBlocks([
    {
      pageNumber: 222,
      lines: [
        { text: 'Selo Rúnico', isHeading: true },
        { text: '3º nível de Abjuração' },
        { text: 'Tempo de Conjuração: 1 minuto' },
        { text: 'Alcance: Toque' },
        { text: 'Componentes: V, S, M (pó de prata refinada' },
        { text: 'no valor de 50 PO, consumido pela magia)' },
        { text: 'Duração: 1 hora' },
        { text: 'Você inscreve um glifo protetor sobre uma porta ou baú selecionado.', startsParagraph: true },
      ],
    },
  ]);

  assert.equal(res.blocks.length, 1);
  assert.equal(
    res.blocks[0].components,
    'V, S, M (pó de prata refinada no valor de 50 PO, consumido pela magia)'
  );
  assert.equal(res.blocks[0].material, 'pó de prata refinada no valor de 50 PO, consumido pela magia');
});

test('rótulos concatenados no mesmo parágrafo são separados automaticamente', () => {
  const res = parseSpellBlocks([
    {
      pageNumber: 230,
      paragraphs: [
        { text: 'Chama Errante', isHeading: true },
        { text: '1º nível, Evocação' },
        { text: 'Tempo de Conjuração: 1 ação Alcance: 30 metros Componentes: V, S Duração: Instantânea' },
        { text: 'Uma esfera de fogo salta entre dois alvos próximos no campo de batalha.' },
      ],
    },
  ]);

  assert.equal(res.blocks.length, 1);
  assert.equal(res.blocks[0].castingTime, '1 ação');
  assert.equal(res.blocks[0].range, '30 metros');
  assert.equal(res.blocks[0].components, 'V, S');
  assert.equal(res.blocks[0].duration, 'Instantânea');
});

test('texto cortado (sem descrição suficiente) vai para não reconhecidos', () => {
  const res = parseSpellBlocks([
    {
      pageNumber: 299,
      lines: [
        { text: 'Portal Incompleto', isHeading: true },
        { text: '5º Círculo, Conjuração' },
        { text: 'Tempo de Conjuração: 1 ação' },
        { text: 'Alcance: 18 metros' },
        { text: 'Componentes: V, S' },
        { text: 'Duração: 1 minuto' },
      ],
    },
  ]);

  assert.equal(res.blocks.length, 0);
  assert.equal(res.unrecognized.length, 1);
  assert.equal(res.unrecognized[0].page, 299);
  assert.equal(res.unrecognized[0].name, 'Portal Incompleto');
});

test('bloco com rótulos incompletos (faltando Duração) vai para não reconhecidos', () => {
  const res = parseSpellBlocks([
    {
      pageNumber: 277,
      lines: [
        { text: 'Névoa Parcial', isHeading: true },
        { text: '2º Círculo, Conjuração' },
        { text: 'Tempo de Conjuração: 1 ação' },
        { text: 'Alcance: 18 metros' },
        { text: 'Componentes: V, S' },
        { text: 'Uma nuvem espessa encobre a visão em um raio amplo.', startsParagraph: true },
      ],
    },
  ]);

  assert.equal(res.blocks.length, 0);
  assert.equal(res.unrecognized.length, 1);
  assert.ok(res.unrecognized[0].reason.includes('3/4'));
});

test('página sem magias (apenas prosa) retorna listas vazias', () => {
  const res = parseSpellBlocks([
    {
      pageNumber: 12,
      text: 'Capítulo 1: Criando um Herói.\nEscolha sua espécie, antecedente e classe inicial.',
    },
  ]);

  assert.deepEqual(res, { blocks: [], unrecognized: [] });
});

test('duas magias na mesma página são separadas e extraídas corretamente', () => {
  const res = parseSpellBlocks([
    {
      pageNumber: 260,
      lines: [
        { text: 'Brisa Curativa', isHeading: true },
        { text: '1º Círculo, Abjuração (Clérigo)' },
        { text: 'Tempo de Conjuração: 1 ação bônus' },
        { text: 'Alcance: 9 metros' },
        { text: 'Componentes: V, S' },
        { text: 'Duração: Instantânea' },
        { text: 'Uma brisa suave restaura 1d4 pontos de vida de um aliado próximo.', startsParagraph: true },
        { text: 'Lança Sombria', isHeading: true },
        { text: '2º Círculo, Necromancia (Bruxo, Mago)' },
        { text: 'Tempo de Conjuração: 1 ação' },
        { text: 'Alcance: 36 metros' },
        { text: 'Componentes: V, S' },
        { text: 'Duração: Instantânea' },
        { text: 'Um dardo de energia necrótica atravessa o alvo escolhido no alcance.', startsParagraph: true },
      ],
    },
  ]);

  assert.equal(res.blocks.length, 2);
  assert.equal(res.blocks[0].name, 'Brisa Curativa');
  assert.equal(res.blocks[0].page, 260);
  assert.equal(res.blocks[1].name, 'Lança Sombria');
  assert.equal(res.blocks[1].page, 260);
});

test('magia que atravessa duas páginas preserva página de origem e junta descrição', () => {
  const res = parseSpellBlocks([
    {
      pageNumber: 280,
      lines: [
        { text: 'Muralha Prismática Fictícia', isHeading: true },
        { text: '7º Círculo, Abjuração (Mago)' },
        { text: 'Tempo de Conjuração: 1 ação' },
        { text: 'Alcance: 18 metros' },
        { text: 'Componentes: V, S' },
        { text: 'Duração: 10 minutos' },
        { text: 'Primeiro parágrafo da muralha iniciado na página 280.', startsParagraph: true },
      ],
    },
    {
      pageNumber: 281,
      lines: [
        { text: 'Segundo parágrafo concluído na página 281 com detalhes extras.', startsParagraph: true },
      ],
    },
  ]);

  assert.equal(res.blocks.length, 1);
  assert.equal(res.blocks[0].page, 280);
  assert.ok(res.blocks[0].text.includes('página 280'));
  assert.ok(res.blocks[0].text.includes('página 281'));
});

test('nomes com acento, hífen e múltiplas classes entre parênteses funcionam', () => {
  const res = parseSpellBlocks([
    {
      pageNumber: 290,
      lines: [
        { text: 'Égide Ácido-Sombria', isHeading: true },
        { text: '5º Círculo, Transmutação (Bruxo, Druida, Feiticeiro, Mago)' },
        { text: 'Tempo de Conjuração: 1 reação' },
        { text: 'Alcance: Pessoal' },
        { text: 'Componentes: V, S' },
        { text: 'Duração: 1 rodada' },
        { text: 'Um manto ácido protege seu corpo contra ataques corpo a corpo recebidos.', startsParagraph: true },
      ],
    },
  ]);

  assert.equal(res.blocks.length, 1);
  assert.equal(res.blocks[0].name, 'Égide Ácido-Sombria');
  assert.equal(res.blocks[0].classes, 'Bruxo, Druida, Feiticeiro, Mago');
});

test('entradas vazias, null ou undefined retornam objeto vazio sem lançar exceção', () => {
  assert.deepEqual(parseSpellBlocks(null), { blocks: [], unrecognized: [] });
  assert.deepEqual(parseSpellBlocks(undefined), { blocks: [], unrecognized: [] });
  assert.deepEqual(parseSpellBlocks([]), { blocks: [], unrecognized: [] });
  assert.deepEqual(parseSpellBlocks([null, {}, { pageNumber: 1, text: '' }]), {
    blocks: [],
    unrecognized: [],
  });
});
