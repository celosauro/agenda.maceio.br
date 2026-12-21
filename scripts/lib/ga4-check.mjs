/**
 * Diagnóstico da configuração do GA4 para o relatório de patrocínio (passos
 * 1.1 e 1.2 de docs/PATROCINIOS.md). Só faz leituras.
 */

import { createGa4Client, parseServiceAccount } from './ga4-data.mjs';

export const REQUIRED_DIMENSIONS = ['customEvent:event_slug', 'customEvent:link_type'];

/** Falha que não diz nada sobre a etapa: rede, cota ou erro do Google. */
function isTransient(error) {
  return !error.status || error.status === 429 || error.status >= 500;
}

/**
 * Confere as etapas em ordem e para na primeira que impede as seguintes.
 *
 * @returns {Promise<{ email: string | null, ok: boolean, checks: { ok: boolean, label: string, detail?: string, hint?: string }[] }>}
 */
export async function checkGa4Setup(env = process.env, { fetchImpl = fetch } = {}) {
  const checks = [];
  let email = null;
  const pass = (label) => checks.push({ ok: true, label });
  const result = () => ({ email, ok: checks.every((check) => check.ok), checks });
  const fail = (label, hint, detail) => {
    checks.push({ ok: false, label, hint, detail });
    return result();
  };
  const failRequest = (error, label, hint) =>
    isTransient(error)
      ? fail('Não foi possível consultar o Google', 'Verifique a conexão e tente de novo.', error.message)
      : fail(label, hint, error.message);

  const raw = String(env.GOOGLE_CREDENTIALS || '').trim();
  if (!raw) return fail('GOOGLE_CREDENTIALS ausente', 'Defina o JSON da conta de serviço no .env (docs/GOOGLE_SHEETS_SETUP.md).');
  let credentials;
  try {
    credentials = parseServiceAccount(raw);
  } catch (error) {
    return fail('Credenciais inválidas', 'Copie de novo para o .env o JSON da conta de serviço.', error.message);
  }
  email = credentials.client_email;
  pass('Credenciais válidas');

  const propertyId = String(env.GA4_PROPERTY_ID || '').trim();
  const client = createGa4Client({ propertyId, credentials }, { fetchImpl });

  try {
    await client.authenticate();
  } catch (error) {
    // Chave privada ilegível falha ao assinar, antes de qualquer requisição.
    if (String(error.code || '').startsWith('ERR_OSSL')) {
      return fail('Chave privada ilegível', 'Copie de novo para o .env o JSON da conta de serviço.');
    }
    return failRequest(
      error,
      'O Google recusou a conta de serviço',
      'No Google Cloud, confira se a conta existe e está ativada e se a chave não foi revogada.',
    );
  }
  pass('Autenticação no Google');

  try {
    // A propriedade 0 traz os metadados comuns: testa a API sem depender do acesso.
    await client.getMetadata(0);
  } catch (error) {
    return failRequest(
      error,
      error.reason === 'SERVICE_DISABLED'
        ? 'Google Analytics Data API não ativada'
        : 'A Google Analytics Data API recusou a consulta',
      'Ative a Google Analytics Data API no projeto da conta de serviço (passo 1.2, item 1). Se acabou de ativar, espere alguns minutos.',
    );
  }
  pass('Google Analytics Data API ativada');

  if (!/^\d+$/.test(propertyId)) {
    return fail(
      propertyId ? 'GA4_PROPERTY_ID não é numérico' : 'GA4_PROPERTY_ID ausente',
      'Copie o ID numérico em Administrador → Detalhes da propriedade; não é o G-… (passo 1.2, item 3).',
    );
  }
  pass('GA4_PROPERTY_ID definido');

  let metadata;
  try {
    metadata = await client.getMetadata();
  } catch (error) {
    return failRequest(
      error,
      `Sem acesso à propriedade ${propertyId}`,
      `Confira o ID e dê o papel Leitor a ${email} (passo 1.2, item 4).`,
    );
  }
  pass(`Acesso à propriedade ${propertyId}`);

  const available = new Set((metadata.dimensions ?? []).map((dimension) => dimension.apiName));
  for (const name of REQUIRED_DIMENSIONS) {
    const parameter = name.replace('customEvent:', '');
    if (available.has(name)) pass(`Dimensão ${parameter} registrada`);
    else fail(`Dimensão ${parameter} não registrada`, 'Crie a dimensão personalizada com escopo Evento (passo 1.1).');
  }
  return result();
}
