import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';

import { checkGa4Setup, REQUIRED_DIMENSIONS } from '../../lib/ga4-check.mjs';
import { buildGa4Queries } from '../../lib/sponsor-report.mjs';

const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const credentials = {
  client_email: 'leitor@projeto.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
};
const env = { GA4_PROPERTY_ID: '123', GOOGLE_CREDENTIALS: JSON.stringify(credentials) };

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const denied = (message, reason) =>
  json({ error: { message, details: reason ? [{ reason }] : [] } }, 403);

/** Google simulado; cada teste troca só a resposta que interessa. */
function fakeGoogle({ token, common, property } = {}) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET' });
    if (url.includes('oauth2')) return token?.() ?? json({ access_token: 'token-secreto' });
    if (url.endsWith('/properties/0/metadata')) return common?.() ?? json({ dimensions: [] });
    assert.match(url, /\/properties\/123\/metadata$/);
    return property?.() ?? json({ dimensions: REQUIRED_DIMENSIONS.map((apiName) => ({ apiName })) });
  };
  return { calls, fetchImpl };
}

const lastCheck = (result) => result.checks.at(-1);

test('configuração completa passa em todas as etapas, só com leituras', async () => {
  const google = fakeGoogle();
  const result = await checkGa4Setup(env, google);
  assert.equal(result.ok, true);
  assert.equal(result.email, credentials.client_email);
  assert.equal(result.checks.length, 7);
  assert.deepEqual(google.calls.map((call) => call.method), ['POST', 'GET', 'GET']);
  assert.match(google.calls[0].url, /oauth2/);
});

test('credenciais ausentes ou inválidas param antes da rede', async () => {
  for (const value of ['', 'não é json', 'null', '{"type":"service_account"}']) {
    const google = fakeGoogle();
    const result = await checkGa4Setup({ ...env, GOOGLE_CREDENTIALS: value }, google);
    assert.equal(result.ok, false);
    assert.equal(google.calls.length, 0);
  }
});

test('chave privada ilegível é apontada sem culpar a rede', async () => {
  const broken = JSON.stringify({ ...credentials, private_key: 'chave-quebrada' });
  const google = fakeGoogle();
  const result = await checkGa4Setup({ ...env, GOOGLE_CREDENTIALS: broken }, google);
  assert.match(lastCheck(result).label, /Chave privada ilegível/);
  assert.equal(google.calls.length, 0);
});

test('conta de serviço recusada', async () => {
  const google = fakeGoogle({ token: () => json({ error: 'invalid_grant' }, 400) });
  const result = await checkGa4Setup(env, google);
  assert.match(lastCheck(result).label, /recusou a conta/);
});

test('API desativada é diferente de falta de acesso', async () => {
  const disabled = await checkGa4Setup(env, fakeGoogle({ common: () => denied('off', 'SERVICE_DISABLED') }));
  assert.match(lastCheck(disabled).label, /não ativada/);

  const noAccess = await checkGa4Setup(env, fakeGoogle({ property: () => denied('sem permissão') }));
  assert.match(lastCheck(noAccess).label, /Sem acesso à propriedade 123/);
  assert.ok(lastCheck(noAccess).hint.includes(credentials.client_email));
});

test('id ausente ou G-… é apontado depois de conferir a API', async () => {
  for (const [value, label] of [[undefined, /ausente/], ['G-9SX4L0YFHL', /não é numérico/]]) {
    const result = await checkGa4Setup({ ...env, GA4_PROPERTY_ID: value }, fakeGoogle());
    assert.match(lastCheck(result).label, label);
    assert.equal(result.checks.filter((check) => check.ok).length, 3);
  }
});

test('aponta só a dimensão que falta', async () => {
  const google = fakeGoogle({ property: () => json({ dimensions: [{ apiName: 'customEvent:event_slug' }] }) });
  const failed = (await checkGa4Setup(env, google)).checks.filter((check) => !check.ok);
  assert.deepEqual(failed.map((check) => check.label), ['Dimensão link_type não registrada']);
});

test('rede ou erro do Google não vira diagnóstico de permissão', async () => {
  const offline = () => {
    throw new TypeError('fetch failed');
  };
  for (const google of [
    fakeGoogle({ token: offline }),
    fakeGoogle({ property: offline }),
    fakeGoogle({ property: () => json({}, 503) }),
  ]) {
    assert.match(lastCheck(await checkGa4Setup(env, google)).label, /Não foi possível consultar/);
  }
});

test('resultado não expõe chave nem token', async () => {
  for (const google of [fakeGoogle(), fakeGoogle({ property: () => denied('sem permissão') })]) {
    const output = JSON.stringify(await checkGa4Setup(env, google));
    assert.doesNotMatch(output, /PRIVATE KEY|token-secreto/);
  }
});

test('dimensões conferidas são as usadas pelo relatório', () => {
  const { events } = buildGa4Queries({ campaignId: 'x', slugs: ['a'], startDate: '2027-01-01', endDate: '2027-01-02' });
  const custom = events.dimensions.map(({ name }) => name).filter((name) => name.startsWith('customEvent:'));
  assert.deepEqual(custom, REQUIRED_DIMENSIONS);
});
