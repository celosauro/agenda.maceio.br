/**
 * Regras puras de campanha: aplicar uma mudança e validar só os erros novos.
 * Não lê nem grava arquivos; quem grava é `updateEvent` (events.mjs), junto com
 * as correções do evento, ou `deleteCampaign` (campaigns.mjs).
 *
 * A validação é a mesma do `test:app` (`validateCampaigns` em
 * scripts/lib/sponsorship.mjs): se o painel aceita, o teste aceita.
 */
import { PLACEMENTS, validateCampaigns } from '../../lib/sponsorship.mjs';

export { PLACEMENTS };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ACTIONS = ['create', 'update', 'attach', 'detach', 'delete'];

/** Status de campanha em `today` (YYYY-MM-DD). */
export function campaignStatus(campaign, today) {
  if (String(campaign.end ?? '') < today) return 'ended';
  if (String(campaign.start ?? '') > today) return 'scheduled';
  return 'active';
}

function cleanStrings(value) {
  if (value === undefined || value === null) return [];
  return (Array.isArray(value) ? value : [value])
    .map((item) => String(item ?? '').trim())
    .filter(Boolean);
}

/** Normaliza o corpo vindo do formulário, mantendo a ordem de campos do arquivo. */
function normalizeInput(input) {
  const requested = cleanStrings(input.placements);
  const campaign = {
    id: String(input.id ?? '').trim(),
    sponsor: String(input.sponsor ?? '').trim(),
    eventIds: cleanStrings(input.eventIds),
    start: String(input.start ?? '').trim(),
    end: String(input.end ?? '').trim(),
    // Placements desconhecidos não somem em silêncio: entram para a validação acusar.
    placements: [
      ...PLACEMENTS.filter((placement) => requested.includes(placement)),
      ...requested.filter((placement) => !PLACEMENTS.includes(placement)),
    ],
    instagramMediaIds: cleanStrings(input.instagramMediaIds),
  };
  const slugs = cleanStrings(input.slugs);
  if (slugs.length > 0) campaign.slugs = slugs;
  return campaign;
}

/**
 * Aplica `change` sobre a lista de campanhas, do ponto de vista de um evento.
 *
 * `ownIds` são os ids do evento (o atual primeiro, depois os absorvidos pelo
 * dedupe). Devolve `{ campaigns, targetId }` ou `{ error }`; não altera a lista
 * recebida.
 */
export function applyCampaignChange(campaigns, change, ownIds) {
  if (!change || typeof change !== 'object' || Array.isArray(change)) {
    return { error: 'Mudança de campanha inválida.' };
  }
  const { action } = change;
  if (!ACTIONS.includes(action)) return { error: 'Ação de campanha desconhecida.' };

  const own = new Set(ownIds);
  const hasEvent = (eventIds) => (eventIds ?? []).some((id) => own.has(id));

  if (action === 'create' || action === 'update') {
    const input = change.campaign;
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return { error: 'Dados da campanha ausentes.' };
    }
    // O id vem da mudança: ele está nos links já divulgados e não é renomeado.
    const campaign = normalizeInput(action === 'update' ? { ...input, id: change.id } : input);
    // Tirar o próprio evento é `detach`; aqui ele sempre faz parte da campanha.
    if (!hasEvent(campaign.eventIds)) campaign.eventIds.unshift(ownIds[0]);
    if (action === 'create') {
      return { campaigns: [...campaigns, campaign], targetId: campaign.id };
    }
    const index = campaigns.findIndex((item) => item?.id === change.id);
    if (index === -1) return { error: `Campanha não encontrada: ${change.id}` };
    if (!hasEvent(campaigns[index].eventIds)) {
      return { error: `O evento não está na campanha “${change.id}”.` };
    }
    return { campaigns: campaigns.with(index, campaign), targetId: change.id };
  }

  const index = campaigns.findIndex((item) => item?.id === change.id);
  if (index === -1) return { error: `Campanha não encontrada: ${change.id}` };
  const current = campaigns[index];
  const included = hasEvent(current.eventIds);

  if (action === 'attach') {
    if (included) return { error: `O evento já está na campanha “${change.id}”.` };
    return {
      campaigns: campaigns.with(index, {
        ...current,
        eventIds: [...(current.eventIds ?? []), ownIds[0]],
      }),
      targetId: change.id,
    };
  }

  if (!included) return { error: `O evento não está na campanha “${change.id}”.` };
  if (action === 'delete') {
    return { campaigns: campaigns.toSpliced(index, 1), targetId: null };
  }

  const eventIds = current.eventIds.filter((id) => !own.has(id));
  if (eventIds.length === 0) {
    return {
      error: 'Este é o único evento da campanha. Para retirá-lo, exclua a campanha.',
    };
  }
  return { campaigns: campaigns.with(index, { ...current, eventIds }), targetId: change.id };
}

const LABEL_RE = /^campanha #\d+ \((.*?)\): /;

/** `campanha #3 (id): …` sem a posição, que muda ao excluir outra campanha. */
function withoutIndex(message) {
  return message.replace(/^campanha #\d+ /, 'campanha ');
}

/** Traduz um erro de `validateCampaigns` para o campo do formulário. */
function toFieldErrors(message, campaign) {
  const text = message.replace(LABEL_RE, '');
  const one = (field, friendly = text) => [{ field: `campaign.${field}`, message: friendly }];

  if (text.startsWith('id duplicado')) {
    return one('id', 'Já existe uma campanha com este id. Escolha outro.');
  }
  if (text.startsWith('id ')) {
    return one('id', 'Use só letras minúsculas sem acento, números e hífen.');
  }
  if (text.startsWith('sponsor')) return one('sponsor', 'Informe o patrocinador.');
  if (text.startsWith('start/end')) {
    return [
      ...(DATE_RE.test(campaign?.start ?? '') ? [] : one('start', 'Informe o início.')),
      ...(DATE_RE.test(campaign?.end ?? '') ? [] : one('end', 'Informe o fim.')),
    ];
  }
  if (text.startsWith('start depois')) return one('end', 'O fim não pode ser antes do início.');
  if (text.startsWith('eventIds repetidos')) return one('eventIds', 'Há eventos repetidos.');
  if (text.startsWith('evento ')) {
    return one('eventIds', `${text[0].toUpperCase()}${text.slice(1)}: ele saiu da coleta.`);
  }
  if (text.startsWith('placement')) return one('placements', 'Peça desconhecida.');
  if (text.startsWith('slugs')) {
    return one('slugs', 'Slugs só têm letras minúsculas sem acento, números e hífen.');
  }
  if (text.startsWith('instagramMediaIds')) {
    return one('instagramMediaIds', 'Ids de mídia têm só números.');
  }
  return [{ field: 'campaign', message: text }];
}

/**
 * Só erros novos bloqueiam: um problema que já existia em outra campanha (por
 * exemplo, um evento que saiu da coleta) não impede editar as demais.
 */
export function newCampaignErrors(before, after, targetId, { liveIds, today }) {
  const baseline = new Set(validateCampaigns(before, { liveIds, today }).map(withoutIndex));
  // Com id repetido o erro pertence à última (a recém-criada).
  const target = after.findLast((campaign) => campaign?.id === targetId);
  return validateCampaigns(after, { liveIds, today })
    .filter((message) => !baseline.has(withoutIndex(message)))
    .flatMap((message) => toFieldErrors(message, target));
}
