import assert from 'node:assert/strict';
import test from 'node:test';

import * as spa from '../../../src/utils/contentPolicy.ts';
import * as node from '../../lib/content-policy.mjs';

// SPA e gerador estático precisam decidir igual: cada regra roda nas duas cópias.
for (const [side, policy] of [
  ['SPA', spa],
  ['estático', node],
]) {
  test(`${side}: evento vira redirect só depois de 7 dias encerrado`, () => {
    const today = '2026-12-19';

    assert.equal(policy.isExpiredEvent({ date: '2026-12-19' }, today), false);
    assert.equal(policy.isExpiredEvent({ date: '2026-12-12T23:00:00' }, today), false);
    assert.equal(policy.isExpiredEvent({ date: '2026-12-11T20:00:00' }, today), true);
    assert.equal(policy.isExpiredEvent({ date: '2027-01-02' }, today), false);
  });

  test(`${side}: o prazo atravessa a virada do ano`, () => {
    assert.equal(policy.isExpiredEvent({ date: '2026-12-26' }, '2027-01-02'), false);
    assert.equal(policy.isExpiredEvent({ date: '2026-12-25' }, '2027-01-02'), true);
  });

  test(`${side}: título só com chamada de divulgação é genérico`, () => {
    for (const title of [
      'É HOJE',
      'É hoje! 🔥',
      'HOJE',
      'É amanhã!!!',
      'É HOJEEEE!',
      'ÚLTIMOS INGRESSOS',
      'Sextou',
      '',
    ]) {
      assert.equal(policy.isGenericTitle(title), true, title);
    }
  });

  test(`${side}: título com nome próprio ou assunto não é genérico`, () => {
    for (const title of [
      'É hoje: Raquel dos Teclados',
      'Segunda de Pagode',
      'Sexta no Rex',
      'Wado 25 anos',
    ]) {
      assert.equal(policy.isGenericTitle(title), false, title);
    }
  });

  test(`${side}: só evento vigente com texto próprio e título claro é elegível`, () => {
    const own = { title: 'Raquel dos Teclados', descriptionEditorial: true };

    assert.equal(policy.isAdEligibleEvent(own, false), true);
    assert.equal(
      policy.isAdEligibleEvent({ title: 'Raquel dos Teclados', editorial: 'Nota.' }, false),
      true,
    );
    assert.equal(policy.isAdEligibleEvent(own, true), false, 'encerrado');
    assert.equal(
      policy.isAdEligibleEvent({ title: 'Raquel dos Teclados', descriptionEditorial: false }, false),
      false,
      'só a legenda copiada',
    );
    assert.equal(policy.isAdEligibleEvent({ ...own, title: 'É HOJE' }, false), false, 'genérico');
  });
}
