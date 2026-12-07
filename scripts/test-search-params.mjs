import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serializeSearchParams } from '../src/utils/searchParams.ts';
import { eventMatchesSearch, normalizeSearchText } from '../src/utils/search.ts';

test('mantém vírgulas legíveis em categorias múltiplas', () => {
  const params = new URLSearchParams({
    categories: 'FESTIVAL,TEATRO,STANDUP',
    date: 'all',
  });

  assert.equal(
    serializeSearchParams(params),
    '?categories=FESTIVAL,TEATRO,STANDUP&date=all',
  );
});

test('devolve string vazia para filtros limpos', () => {
  assert.equal(serializeSearchParams(new URLSearchParams()), '');
});

test('mantém a codificação necessária de espaços', () => {
  const params = new URLSearchParams({ search: 'stand up' });
  assert.equal(serializeSearchParams(params), '?search=stand+up');
});

test('busca normaliza caixa, acentos e espaços', () => {
  assert.equal(normalizeSearchText('Forró'), 'forro');
  assert.equal(normalizeSearchText('FORRO'), 'forro');
  assert.equal(normalizeSearchText('  Forró   Pé de Serra  '), 'forro pe de serra');
  assert.equal(normalizeSearchText('Ação'), 'acao');
});

test('busca normaliza pontuação e separadores de perfil', () => {
  assert.equal(normalizeSearchText('@Simbora_Dançar-MCZ!'), 'simbora dancar mcz');
});

const sampleEvent = {
  id: 'ig-coletivoafrocaete_al-1-0',
  title: 'Festival AfroCaeté',
  category: 'FESTIVAL',
  date: '2026-12-20T19:00:00',
  description: 'Uma noite de forró e cultura popular no Jaraguá.',
  editorial: 'Curadoria da Agenda Maceió.',
  location: 'Centro Cultural Arte Pajuçara',
  address: 'Rua Rocha Cavalcante, 142, Jaraguá',
  price: null,
  sourceUsername: 'coletivoafrocaete_al',
  sourceName: 'Coletivo AfroCaeté',
};

test('busca encontra pelo nome do local', () => {
  assert.equal(eventMatchesSearch(sampleEvent, 'centro cultural arte pajucara'), true);
  assert.equal(eventMatchesSearch(sampleEvent, 'jaragua'), true);
});

test('busca encontra pelo endereço e pelo texto editorial', () => {
  assert.equal(eventMatchesSearch(sampleEvent, 'rocha cavalcante'), true);
  assert.equal(eventMatchesSearch(sampleEvent, 'curadoria'), true);
});

test('busca encontra pela descrição, com ou sem acento', () => {
  assert.equal(eventMatchesSearch(sampleEvent, 'forro'), true);
  assert.equal(eventMatchesSearch(sampleEvent, 'forró'), true);
});

test('busca encontra pelo perfil do Instagram com e sem arroba', () => {
  assert.equal(eventMatchesSearch(sampleEvent, 'coletivoafrocaete_al'), true);
  assert.equal(eventMatchesSearch(sampleEvent, '@coletivoafrocaete_al'), true);
  assert.equal(eventMatchesSearch(sampleEvent, '@coletivoafrocaete.al'), true);
});

test('busca encontra pelo nome de exibição do perfil', () => {
  assert.equal(eventMatchesSearch(sampleEvent, 'Coletivo AfroCaeté'), true);
  assert.equal(eventMatchesSearch(sampleEvent, 'afrocaete'), true);
});

test('busca combina termos de campos diferentes', () => {
  assert.equal(eventMatchesSearch(sampleEvent, 'forro centro cultural'), true);
  assert.equal(eventMatchesSearch(sampleEvent, 'festival coletivo afrocaete'), true);
});

test('busca retorna falso para termo inexistente e verdadeiro para consulta vazia', () => {
  assert.equal(eventMatchesSearch(sampleEvent, 'sertanejo'), false);
  assert.equal(eventMatchesSearch(sampleEvent, ''), true);
  assert.equal(eventMatchesSearch(sampleEvent, '@@___'), true);
});
