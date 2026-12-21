import assert from 'node:assert/strict';
import test from 'node:test';

// A SPA usa o fuso do navegador; aqui os dois lados precisam do mesmo relógio.
process.env.TZ = 'America/Maceio';

import { getEvent, simulateEventPatch } from '../../admin/server/events.mjs';
import { eventVisibility, highlightsContext } from '../../admin/server/visibility.mjs';
import { isUpcomingDate, todayISO } from '../../lib/events.mjs';
import { isWithinNextDays } from '../../../src/utils/date.ts';
import { BASE_EVENTS, FIXED_NOW, campaign, createFixture, desiredEventTwo } from './helpers.mjs';

const MONDAY = new Date('2026-12-21T15:00:00Z');

function visibility(event, events = [event], now = MONDAY) {
  const today = todayISO(now);
  return eventVisibility(event, {
    upcoming: isUpcomingDate(event, today, now),
    today,
    now,
    highlights: highlightsContext(events, now),
  });
}

const ev = (id, date, destaque = 'nao') => ({ id, title: id, date, destaque, category: 'SHOW' });

test('admin visibilidade: a lista usa a mesma janela de 7 dias da home', () => {
  const nows = ['2026-12-21T15:00:00Z', '2026-12-21T04:00:00Z', '2026-12-26T02:59:00Z'];
  for (const now of nows.map((value) => new Date(value))) {
    for (let day = 15; day <= 31; day += 1) {
      const event = ev('a', `2026-12-${day}`);
      const upcoming = isUpcomingDate(event, todayISO(now), now);
      assert.equal(
        visibility(event, [event], now).list === 'default',
        upcoming && isWithinNextDays(event.date, 7, now),
        `${event.date} em ${now.toISOString()}`,
      );
    }
  }
});

test('admin visibilidade: diz quando o evento entra na lista e no carrossel', () => {
  assert.deepEqual(visibility(ev('sab', '2027-01-09')), {
    list: 'later',
    listFrom: '2027-01-03',
    carousel: 'later',
    carouselFrom: '2027-01-04',
  });
  assert.equal(visibility(ev('dom', '2027-01-10')).carouselFrom, '2027-01-04');
  assert.equal(visibility(ev('sex', '2027-01-08')).carouselFrom, '2027-01-04');
  assert.equal(visibility(ev('ter', '2026-12-29')).carousel, 'weekday');
  assert.equal(visibility(ev('sab', '2026-12-26')).carousel, 'in');
  assert.equal(visibility(ev('ontem', '2026-12-18')).list, 'none');
});

test('admin visibilidade: carrossel cheio e carrossel só com destacados', () => {
  const nine = Array.from({ length: 9 }, (_, index) => ev(`e${index}`, '2026-12-26'));
  assert.equal(visibility(nine[7], nine).carousel, 'in');
  assert.equal(visibility(nine[8], nine).carousel, 'full');

  const curated = [ev('x', '2026-12-26', 'sim'), ev('y', '2026-12-26')];
  assert.equal(visibility(curated[0], curated).carousel, 'in');
  assert.equal(visibility(curated[1], curated).carousel, 'not-curated');
});

test('admin visibilidade: vem no evento e acompanha a simulação', (t) => {
  const fixture = createFixture({ 'src/data/hidden-event-ids.json': ['ev-1'] });
  t.after(() => fixture.cleanup());
  assert.equal(getEvent(fixture.root, 'ev-1', { now: FIXED_NOW }).event.visibility.list, 'none');

  const desired = desiredEventTwo({ date: '2027-01-15' });
  const { event } = simulateEventPatch(fixture.root, 'ev-2', desired, { now: FIXED_NOW });
  assert.equal(event.visibility.list, 'later');
  assert.equal(event.visibility.listFrom, '2027-01-09');
  assert.equal(event.visibility.carouselFrom, '2027-01-11');
});

test('admin patrocínio: os outros eventos da campanha dizem como abrir e se já passaram', (t) => {
  const past = { ...BASE_EVENTS[1], id: 'ev-novo', mergedIds: ['ev-antigo'], date: '2027-01-02' };
  const fixture = createFixture({
    events: [BASE_EVENTS[0], past],
    'src/data/sponsored-campaigns.json': [campaign({ eventIds: ['ev-1', 'ev-antigo'] })],
  });
  t.after(() => fixture.cleanup());
  const [own, other] = getEvent(fixture.root, 'ev-1', { now: FIXED_NOW }).event.campaigns[0].events;
  assert.equal(own.upcoming, true);
  assert.equal(other.openId, 'ev-novo');
  assert.equal(other.upcoming, false);
});
