import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';

import { createAdminApi } from '../../admin/server/api.mjs';
import { FIXED_NOW, campaign, createFixture, desiredEvent, readFixtureFile } from './helpers.mjs';

async function startApi(root) {
  const api = createAdminApi({ root, now: () => FIXED_NOW });
  const server = http.createServer((req, res) => {
    api(req, res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function rawRequest({ port, method = 'GET', path: requestPath = '/', headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : Buffer.from(body);
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        method,
        path: requestPath,
        headers: {
          ...(payload
            ? {
                'content-type': 'application/json',
                'content-length': payload.length,
              }
            : {}),
          ...headers,
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = text ? JSON.parse(text) : null;
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode, json, text });
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function snapshotTree(root) {
  const result = {};
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const absolute = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(absolute);
      else result[path.relative(root, absolute)] = fs.readFileSync(absolute, 'utf8');
    }
  };
  walk(root);
  return result;
}

test('admin API: fluxo de eventos, simulação e gravação com diff mínimo', async (t) => {
  const fixture = createFixture();
  const server = await startApi(fixture.root);
  t.after(async () => {
    await server.close();
    fixture.cleanup();
  });

  const list = await fetch(`${server.baseUrl}/api/events?filter=all&q=evento%20um`);
  assert.equal(list.status, 200);
  const listJson = await list.json();
  assert.ok(listJson.items.length >= 2);
  assert.ok(listJson.counts.all >= 4);

  const detail = await fetch(`${server.baseUrl}/api/events/ev-1`);
  assert.equal(detail.status, 200);
  const detailJson = await detail.json();
  assert.equal(detailJson.version.length, 64);
  assert.equal(detailJson.event.current.location, 'Local Original');

  const before = snapshotTree(fixture.root);
  const simulate = await fetch(`${server.baseUrl}/api/events/ev-1/simulate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ event: desiredEvent({ location: 'Local Simulado' }) }),
  });
  assert.equal(simulate.status, 200);
  const simulateJson = await simulate.json();
  assert.equal(simulateJson.valid, true);
  assert.deepEqual(simulateJson.changedFiles, ['src/data/event-overrides.json']);
  assert.deepEqual(snapshotTree(fixture.root), before);

  const update = await fetch(`${server.baseUrl}/api/events/ev-1`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      version: detailJson.version,
      event: desiredEvent({ location: 'Local via API', time: null }),
    }),
  });
  assert.equal(update.status, 200);
  const updateJson = await update.json();
  assert.deepEqual(updateJson.changedFiles, ['src/data/event-overrides.json']);
  assert.equal(updateJson.event.current.location, 'Local via API');
  assert.equal(updateJson.version.length, 64);

  const after = snapshotTree(fixture.root);
  const changedPaths = Object.keys(after).filter((file) => after[file] !== before[file]);
  assert.deepEqual(changedPaths, ['src/data/event-overrides.json']);
  assert.equal(
    readFixtureFile(fixture.root, 'src/data/instagram-events.json'),
    before['src/data/instagram-events.json'],
  );

  const stale = await fetch(`${server.baseUrl}/api/events/ev-1`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      version: detailJson.version,
      event: desiredEvent(),
    }),
  });
  assert.equal(stale.status, 409);
});

test('admin API: campanhas, isolamento local e códigos de erro', async (t) => {
  const fixture = createFixture();
  const server = await startApi(fixture.root);
  t.after(async () => {
    await server.close();
    fixture.cleanup();
  });

  const taxonomy = await (await fetch(`${server.baseUrl}/api/taxonomy`)).json();
  assert.ok(taxonomy.categories.some((option) => option.value === 'DANCA'));
  assert.deepEqual(taxonomy.danceStyles.map((option) => option.value), ['FORRO', 'BACHATA']);
  assert.ok(taxonomy.danceFormats.some((option) => option.value === 'BAILE'));
  assert.ok(taxonomy.placements.includes('destaque'));

  const stateResponse = await fetch(`${server.baseUrl}/api/campaigns`);
  assert.equal(stateResponse.status, 200);
  const state = await stateResponse.json();
  assert.deepEqual(state.campaigns, []);

  const put = (body) =>
    fetch(`${server.baseUrl}/api/events/ev-1`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  const created = await put({
    version: state.version,
    event: desiredEvent(),
    campaign: { action: 'create', campaign: campaign() },
  });
  assert.equal(created.status, 200);
  const createdJson = await created.json();
  assert.deepEqual(createdJson.changedFiles, ['src/data/sponsored-campaigns.json']);
  assert.deepEqual(fixture.readData('src/data/sponsored-campaigns.json'), [campaign()]);

  const invalid = await put({
    version: createdJson.version,
    event: desiredEvent(),
    campaign: { action: 'update', id: 'marca-2027-01', campaign: campaign({ end: '2026-12-01' }) },
  });
  assert.equal(invalid.status, 400);
  assert.deepEqual((await invalid.json()).fields.map((item) => item.field), ['campaign.end']);

  // Criar e editar campanhas só existe pelo evento.
  for (const [method, route] of [['POST', 'campaigns'], ['PUT', 'campaigns/marca-2027-01']]) {
    const gone = await fetch(`${server.baseUrl}/api/${route}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ version: createdJson.version, campaign: campaign() }),
    });
    assert.equal(gone.status, 404);
  }

  // Escrita sem JSON (ex.: formulário de outro site) é recusada antes de tudo.
  const form = await fetch(`${server.baseUrl}/api/campaigns/marca-2027-01`, {
    method: 'DELETE',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: `version=${createdJson.version}`,
  });
  assert.equal(form.status, 415);
  assert.equal(fixture.readData('src/data/sponsored-campaigns.json').length, 1);

  const removed = await fetch(`${server.baseUrl}/api/campaigns/marca-2027-01`, {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ version: createdJson.version }),
  });
  assert.equal(removed.status, 200);
  assert.deepEqual(fixture.readData('src/data/sponsored-campaigns.json'), []);

  const badJson = await fetch(`${server.baseUrl}/api/events/ev-1`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: '{',
  });
  assert.equal(badJson.status, 400);

  const missing = await fetch(`${server.baseUrl}/api/nao-existe`);
  assert.equal(missing.status, 404);

  const badHost = await rawRequest({
    port: new URL(server.baseUrl).port,
    path: '/api/events',
    headers: { host: 'evil.example' },
  });
  assert.equal(badHost.status, 403);

  const badOrigin = await rawRequest({
    port: new URL(server.baseUrl).port,
    path: '/api/events',
    headers: { host: `127.0.0.1:${new URL(server.baseUrl).port}`, origin: 'http://evil.example' },
  });
  assert.equal(badOrigin.status, 403);

  // DNS rebinding: nome externo apontando para 127.0.0.1 continua bloqueado.
  const rebinding = await rawRequest({
    port: new URL(server.baseUrl).port,
    method: 'DELETE',
    path: '/api/campaigns/qualquer',
    headers: { host: 'agenda.maceio.br', 'content-type': 'application/json' },
    body: '{}',
  });
  assert.equal(rebinding.status, 403);

  const validOrigin = await rawRequest({
    port: new URL(server.baseUrl).port,
    path: '/api/events',
    headers: {
      host: `127.0.0.1:${new URL(server.baseUrl).port}`,
      origin: server.baseUrl,
    },
  });
  assert.equal(validOrigin.status, 200);
});

test('admin API: miniaturas saem só da pasta de imagens da coleta', async (t) => {
  const fixture = createFixture();
  const dir = path.join(fixture.root, 'public/images/instagram');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'ev1.jpg'), 'jpeg');
  fs.writeFileSync(path.join(dir, 'nota.txt'), 'texto');
  fs.writeFileSync(path.join(fixture.root, 'segredo.jpg'), 'fora');
  const server = await startApi(fixture.root);
  t.after(async () => {
    await server.close();
    fixture.cleanup();
  });
  const { port } = new URL(server.baseUrl);
  const get = (name, headers = {}) =>
    rawRequest({ port, path: `/api/images/${name}`, headers });

  const image = await get('ev1.jpg');
  assert.equal(image.status, 200);
  assert.equal(image.text, 'jpeg');
  for (const name of ['nota.txt', 'nao-existe.jpg', '..%2F..%2F..%2Fsegredo.jpg', '%2e%2e']) {
    assert.equal((await get(name)).status, 404, name);
  }
  assert.equal((await get('ev1.jpg', { host: 'evil.example' })).status, 403);
});
