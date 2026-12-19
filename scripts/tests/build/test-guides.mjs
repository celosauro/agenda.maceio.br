import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { CATEGORY_LABELS } from '../../lib/events.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), 'utf8'));
}

const guidesData = readJson('src/data/guides.json');
const instagramEvents = readJson('src/data/instagram-events.json');
// Ids atuais mais os absorvidos pelo dedupe da coleta (`mergedIds`).
const eventIds = new Set(
  instagramEvents.flatMap((event) => [event.id, ...(event.mergedIds ?? [])]),
);

// Sugere os eventos do mesmo perfil para a chave órfã virar uma troca simples.
function orphanMessage(file, id) {
  const username = id.replace(/^ig-/, '').replace(/-\d+-\d+$/, '');
  const candidates = instagramEvents
    .filter((event) => event.sourceUsername === username)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, 8)
    .map((event) => `  ${event.id}  ${String(event.date).slice(0, 10)}  ${event.title}`);
  return [
    `${file}: evento inexistente ${id}`,
    'Troque a chave pelo id atual do evento ou remova a entrada. Eventos do mesmo perfil:',
    ...(candidates.length ? candidates : ['  (nenhum)']),
  ].join('\n');
}

test('guias: hub tem copy completa', () => {
  const { hub } = guidesData;
  assert.ok(hub, 'guides.json precisa de um objeto hub');
  for (const field of ['h1', 'title', 'description', 'intro']) {
    assert.ok(hub[field]?.trim(), `hub.${field} não pode ser vazio`);
  }
  assert.ok(hub.description.length <= 160, 'description do hub acima de 160 caracteres');
});

test('guias: slugs únicos e em kebab-case', () => {
  const slugs = guidesData.guides.map((guide) => guide.slug);
  assert.equal(new Set(slugs).size, slugs.length, 'slugs de guias duplicados');
  for (const slug of slugs) {
    assert.match(slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, `slug inválido: ${slug}`);
  }
});

test('guias: campos obrigatórios, datas e conteúdo', () => {
  for (const guide of guidesData.guides) {
    const label = `guia ${guide.slug}`;
    for (const field of ['title', 'description', 'lead']) {
      assert.ok(guide[field]?.trim(), `${label}: ${field} vazio`);
    }
    assert.ok(
      guide.description.length <= 160,
      `${label}: description acima de 160 caracteres`,
    );
    assert.match(guide.published, /^\d{4}-\d{2}-\d{2}$/, `${label}: published inválido`);
    assert.match(guide.updated, /^\d{4}-\d{2}-\d{2}$/, `${label}: updated inválido`);
    assert.ok(guide.updated >= guide.published, `${label}: updated anterior a published`);
    assert.ok(guide.sections.length > 0, `${label}: sem seções`);
    for (const section of guide.sections) {
      assert.ok(section.heading?.trim(), `${label}: seção sem heading`);
      assert.ok(section.paragraphs.length > 0, `${label}: seção sem parágrafos`);
      for (const paragraph of section.paragraphs) {
        assert.ok(paragraph.trim(), `${label}: parágrafo vazio`);
      }
    }
  }
});

test('guias: categorias válidas e relacionados existentes', () => {
  const slugs = new Set(guidesData.guides.map((guide) => guide.slug));
  for (const guide of guidesData.guides) {
    assert.ok(guide.categories.length > 0, `guia ${guide.slug}: sem categorias`);
    for (const category of guide.categories) {
      assert.ok(
        CATEGORY_LABELS[category],
        `guia ${guide.slug}: categoria desconhecida ${category}`,
      );
    }
    for (const related of guide.relatedGuides) {
      assert.ok(slugs.has(related), `guia ${guide.slug}: relacionado inexistente ${related}`);
      assert.notEqual(related, guide.slug, `guia ${guide.slug}: relacionado aponta para si`);
    }
  }
});

// `hidden-event-ids` fica de fora: um id oculto pode sumir da coleta sem problema.
test('curadoria: chaves apontam para eventos existentes', () => {
  const files = [
    'event-overrides',
    'editorial-descriptions',
    'editorial-titles',
    'editorial-notes',
    'category-overrides',
    'dance-style-overrides',
    'featured-event-ids',
  ];
  const orphans = files.flatMap((file) => {
    const data = readJson(`src/data/${file}.json`);
    const ids = Array.isArray(data) ? data : Object.keys(data);
    return ids.filter((id) => !eventIds.has(id)).map((id) => orphanMessage(file, id));
  });

  assert.equal(orphans.length, 0, `\n${orphans.join('\n\n')}`);
});

test('curadoria: event-overrides e editorial-descriptions têm valores válidos', () => {
  for (const [id, override] of Object.entries(readJson('src/data/event-overrides.json'))) {
    if (override.date !== undefined) {
      assert.match(override.date, /^\d{4}-\d{2}-\d{2}/, `${id}: date inválida`);
    }
    if (override.time !== undefined && override.time !== null) {
      assert.match(override.time, /^\d{2}:\d{2}/, `${id}: time inválido`);
    }
  }

  const descriptions = readJson('src/data/editorial-descriptions.json');
  for (const [id, description] of Object.entries(descriptions)) {
    assert.ok(description.trim().length > 0, `editorial-descriptions: texto vazio em ${id}`);
  }
});

test('curadoria: category-overrides usa categorias válidas', () => {
  const overrides = readJson('src/data/category-overrides.json');
  for (const [id, category] of Object.entries(overrides)) {
    assert.ok(CATEGORY_LABELS[category], `category-overrides: categoria inválida em ${id}`);
  }
});

test('sitemap: static-pages.json cobre as páginas institucionais', () => {
  const staticPages = readJson('src/data/static-pages.json');
  for (const file of ['about.html', 'contact.html', 'terms.html', 'privacy-policy.html']) {
    assert.match(
      staticPages[file] || '',
      /^\d{4}-\d{2}-\d{2}$/,
      `static-pages.json: data inválida ou ausente para ${file}`,
    );
  }
});
