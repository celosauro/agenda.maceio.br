/**
 * Campanhas patrocinadas (src/data/sponsored-campaigns.json).
 *
 * A validação é a mesma do `test:app` (`validateCampaigns` em
 * scripts/lib/sponsorship.mjs): se o painel aceita, o teste aceita.
 */
import { PLACEMENTS, validateCampaigns } from '../../lib/sponsorship.mjs';
import { todayISO } from '../../lib/events.mjs';
import { ApiError } from './http-error.mjs';
import { buildView, campaignStatus } from './events.mjs';
import {
  EVENTS_FILE,
  MUTABLE_FILES,
  assertVersion,
  currentVersion,
  readJsonFile,
  readMutableData,
  writeJsonFiles,
} from './repo.mjs';

export const PLACEMENT_OPTIONS = PLACEMENTS;

function liveIdsWithMerged(root) {
  const events = readJsonFile(root, EVENTS_FILE, []);
  return new Set(events.flatMap((event) => [event?.id, ...(event?.mergedIds ?? [])]));
}

function list(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function cleanStrings(value) {
  return list(value)
    .map((item) => String(item ?? '').trim())
    .filter(Boolean);
}

/** Normaliza o corpo vindo do formulário, mantendo a ordem de campos do arquivo. */
function normalizeInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ApiError(400, 'Campanha ausente ou inválida.');
  }
  const campaign = {
    id: String(input.id ?? '').trim(),
    sponsor: String(input.sponsor ?? '').trim(),
    eventIds: cleanStrings(input.eventIds),
    start: String(input.start ?? '').trim(),
    end: String(input.end ?? '').trim(),
    placements: PLACEMENTS.filter((placement) => cleanStrings(input.placements).includes(placement)),
    instagramMediaIds: cleanStrings(input.instagramMediaIds),
  };
  // Placements desconhecidos não somem em silêncio: entram para a validação acusar.
  for (const placement of cleanStrings(input.placements)) {
    if (!PLACEMENTS.includes(placement)) campaign.placements.push(placement);
  }
  const slugs = cleanStrings(input.slugs);
  if (slugs.length > 0) campaign.slugs = slugs;
  return campaign;
}

/**
 * Bloqueia só erros novos: um problema que já existia em outra campanha (por
 * exemplo, um evento que saiu da coleta) não impede editar as demais.
 */
function validate(root, before, campaigns, now) {
  const options = { liveIds: liveIdsWithMerged(root), today: todayISO(now) };
  const baseline = new Set(validateCampaigns(before, options));
  const errors = validateCampaigns(campaigns, options).filter((error) => !baseline.has(error));
  if (errors.length > 0) {
    throw new ApiError(400, 'Campanha inválida.', { errors });
  }
}

export function getCampaignsState(root, { now = new Date() } = {}) {
  const { data, version } = readMutableData(root);
  const view = buildView(root, data, now);
  const today = todayISO(now);
  const liveIds = liveIdsWithMerged(root);
  const byId = new Map();
  for (const { summary, raw } of view.records) {
    byId.set(raw.id, summary);
    for (const merged of raw.mergedIds ?? []) if (!byId.has(merged)) byId.set(merged, summary);
  }

  const campaigns = data.campaigns.map((campaign) => {
    const status = campaignStatus(campaign, today);
    return {
      ...campaign,
      status,
      events: (campaign.eventIds ?? []).map((eventId) => {
        const summary = byId.get(eventId);
        return {
          id: eventId,
          exists: liveIds.has(eventId),
          title: summary?.title ?? null,
          datePart: summary?.datePart ?? null,
          time: summary?.time ?? null,
          slug: summary?.slug ?? '',
          appears: summary?.status.appears ?? false,
        };
      }),
    };
  });

  return {
    campaigns,
    placements: PLACEMENTS,
    today,
    errors: validateCampaigns(data.campaigns, { liveIds, today }),
    version,
  };
}

function save(root, before, campaigns, now) {
  validate(root, before, campaigns, now);
  writeJsonFiles(root, { [MUTABLE_FILES.campaigns]: campaigns });
  return {
    ...getCampaignsState(root, { now }),
    changedFiles: [MUTABLE_FILES.campaigns],
    version: currentVersion(root),
  };
}

export function createCampaign(root, input, { version, now = new Date() } = {}) {
  assertVersion(root, version);
  const { data } = readMutableData(root);
  const campaign = normalizeInput(input);
  if (data.campaigns.some((item) => item?.id === campaign.id)) {
    throw new ApiError(400, 'Campanha inválida.', {
      errors: [`já existe uma campanha com o id “${campaign.id}”`],
    });
  }
  return { ...save(root, data.campaigns, [...data.campaigns, campaign], now), createdId: campaign.id };
}

export function updateCampaign(root, id, input, { version, now = new Date() } = {}) {
  assertVersion(root, version);
  const { data } = readMutableData(root);
  const index = data.campaigns.findIndex((item) => item?.id === id);
  if (index === -1) throw new ApiError(404, `Campanha não encontrada: ${id}`);
  const campaign = normalizeInput({ ...input, id });
  const next = [...data.campaigns];
  next[index] = campaign;
  return save(root, data.campaigns, next, now);
}

export function deleteCampaign(root, id, { version, now = new Date() } = {}) {
  assertVersion(root, version);
  const { data } = readMutableData(root);
  if (!data.campaigns.some((item) => item?.id === id)) {
    throw new ApiError(404, `Campanha não encontrada: ${id}`);
  }
  writeJsonFiles(root, {
    [MUTABLE_FILES.campaigns]: data.campaigns.filter((item) => item?.id !== id),
  });
  return {
    ...getCampaignsState(root, { now }),
    changedFiles: [MUTABLE_FILES.campaigns],
    version: currentVersion(root),
  };
}
