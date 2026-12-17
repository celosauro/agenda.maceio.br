import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildEvents, todayISO } from '../../lib/events.mjs';
import { buildSponsorState, readSponsorData } from '../../lib/sponsors.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

test('sponsors.json: estrutura válida e sem patrocínio órfão', () => {
  const data = readSponsorData(ROOT);
  assert.ok(Array.isArray(data.sponsors), 'sponsors.json precisa de sponsors[]');
  assert.ok(Array.isArray(data.placements), 'sponsors.json precisa de placements[]');

  const sponsorIds = new Set();
  for (const sponsor of data.sponsors) {
    assert.ok(sponsor.id?.trim(), 'patrocinador sem id');
    assert.ok(!sponsorIds.has(sponsor.id), `patrocinador duplicado: ${sponsor.id}`);
    sponsorIds.add(sponsor.id);
    assert.ok(sponsor.name?.trim(), `patrocinador ${sponsor.id} sem nome`);
    assert.match(sponsor.url || '', /^https?:\/\//, `patrocinador ${sponsor.id}: URL inválida`);
    for (const field of ['activeFrom', 'activeUntil']) {
      if (sponsor[field] !== undefined) {
        assert.match(
          String(sponsor[field]),
          /^\d{4}-\d{2}-\d{2}$/,
          `patrocinador ${sponsor.id}: ${field} inválido`,
        );
      }
    }
  }

  const placementIds = new Set();
  for (const placement of data.placements) {
    assert.ok(placement.id?.trim(), 'colocação sem id');
    assert.ok(!placementIds.has(placement.id), `colocação duplicada: ${placement.id}`);
    placementIds.add(placement.id);
    assert.ok(
      ['featured', 'badge', 'presenter'].includes(placement.type),
      `colocação ${placement.id}: tipo inválido`,
    );
    assert.ok(sponsorIds.has(placement.sponsorId), `patrocínio órfão (patrocinador) em ${placement.id}`);
    if (placement.type !== 'presenter') {
      assert.ok(placement.eventId, `colocação ${placement.id}: evento obrigatório`);
    }
  }

  const events = buildEvents(ROOT);
  const eventIds = new Set(events.map((event) => event.id));
  for (const placement of data.placements) {
    if (placement.type === 'presenter') continue;
    assert.ok(
      eventIds.has(placement.eventId),
      `patrocínio órfão (evento) em ${placement.id}: ${placement.eventId}`,
    );
  }

  const state = buildSponsorState(ROOT, events);
  assert.deepEqual(
    state.warnings,
    [],
    `Patrocínio inválido ou acima do teto:\n${state.warnings.join('\n')}`,
  );
});

test('patrocínio: página Patrocine existe, segue o gate de nomenclatura e não carrega terceiros', () => {
  const html = read('public/patrocine.html');

  assert.match(html, /<title>Patrocine a Agenda Maceió<\/title>/);
  assert.match(html, /rel="canonical" href="https:\/\/agenda\.maceio\.br\/patrocine\.html"/);
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  for (const label of ['Patrocinado', 'Conteúdo patrocinado por', 'Oferecimento:', 'Publicidade']) {
    assert.ok(html.includes(label), `patrocine.html precisa citar "${label}"`);
  }
  assert.match(html, /não recebe eventos pagos/i, 'precisa deixar explícito que o carrossel é editorial');

  // Primeira mão: nenhum script de terceiros, AdSense ou cookie de rastreamento.
  assert.doesNotMatch(html, /<script[^>]+\bsrc=/i);
  assert.doesNotMatch(html, /googletagmanager|adsbygoogle|doubleclick|googleadservices/i);

  const staticPages = JSON.parse(read('src/data/static-pages.json'));
  assert.match(staticPages['patrocine.html'] || '', /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(staticPages['patrocine.html'] <= todayISO(), 'lastmod de patrocine.html não pode ser futuro');
});
