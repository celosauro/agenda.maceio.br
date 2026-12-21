/**
 * Campanhas de patrocínio (src/data/sponsored-campaigns.json).
 *
 * O vínculo evento → campanha é aplicado em src/data/allEvents.ts e em
 * buildEvents (scripts/lib/events.mjs). Este módulo concentra a leitura e a
 * validação usadas pelos testes e pelos scripts de links e relatório.
 */

import fs from 'node:fs';
import path from 'node:path';

export const CAMPAIGNS_PATH = 'src/data/sponsored-campaigns.json';

/** Peças que uma campanha pode contratar. Também viram `utm_medium`. */
export const PLACEMENTS = ['destaque', 'post', 'story', 'bio', 'whatsapp', 'qr'];

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function readCampaigns(root = process.cwd()) {
  return JSON.parse(fs.readFileSync(path.join(root, CAMPAIGNS_PATH), 'utf8'));
}

export function findCampaign(campaigns, id) {
  return campaigns.find((campaign) => campaign.id === id);
}

/** Campanha ativa em `today` (YYYY-MM-DD, America/Maceio), extremos inclusos. */
export function isCampaignActive(campaign, today) {
  return campaign.start <= today && today <= campaign.end;
}

/**
 * Eventos com campanha vigente primeiro, preservando a ordem dos demais.
 * Espelha src/utils/sponsoredFirst.ts.
 */
export function sponsoredFirst(events, today) {
  const isPinned = ({ sponsorship }) => Boolean(sponsorship) && isCampaignActive(sponsorship, today);
  return [...events.filter(isPinned), ...events.filter((event) => !isPinned(event))];
}

/**
 * Valida o cadastro e devolve a lista de erros (vazia = válido).
 * `liveIds` só é conferido para campanhas que ainda não terminaram: eventos
 * passados saem do JSON da coleta e a campanha encerrada continua válida.
 */
export function validateCampaigns(campaigns, { liveIds, today } = {}) {
  const errors = [];
  if (!Array.isArray(campaigns)) return ['o arquivo deve conter uma lista'];

  const seenIds = new Set();
  campaigns.forEach((campaign, index) => {
    const label = `campanha #${index} (${campaign?.id ?? 'sem id'})`;
    if (!campaign || typeof campaign !== 'object') {
      errors.push(`${label}: deve ser um objeto`);
      return;
    }
    if (!ID_PATTERN.test(campaign.id ?? '')) {
      errors.push(`${label}: id deve ser slug (a-z, 0-9, hífen)`);
    } else if (seenIds.has(campaign.id)) {
      errors.push(`${label}: id duplicado`);
    }
    seenIds.add(campaign.id);

    if (typeof campaign.sponsor !== 'string' || !campaign.sponsor.trim()) {
      errors.push(`${label}: sponsor obrigatório`);
    }
    if (!DATE_PATTERN.test(campaign.start ?? '') || !DATE_PATTERN.test(campaign.end ?? '')) {
      errors.push(`${label}: start/end no formato YYYY-MM-DD`);
    } else if (campaign.start > campaign.end) {
      errors.push(`${label}: start depois de end`);
    }

    if (!Array.isArray(campaign.eventIds) || campaign.eventIds.length === 0) {
      errors.push(`${label}: eventIds deve ter ao menos um id`);
    } else {
      if (new Set(campaign.eventIds).size !== campaign.eventIds.length) {
        errors.push(`${label}: eventIds repetidos`);
      }
      const running = !today || !campaign.end || campaign.end >= today;
      if (liveIds && running) {
        for (const eventId of campaign.eventIds) {
          if (!liveIds.has(eventId)) errors.push(`${label}: evento ${eventId} não existe`);
        }
      }
    }

    const placements = campaign.placements ?? [];
    if (!Array.isArray(placements)) {
      errors.push(`${label}: placements deve ser lista`);
    } else {
      for (const placement of placements) {
        if (!PLACEMENTS.includes(placement)) {
          errors.push(`${label}: placement desconhecido "${placement}"`);
        }
      }
    }

    // Slugs extras para o relatório de eventos que já saíram da agenda.
    const slugs = campaign.slugs ?? [];
    if (!Array.isArray(slugs) || slugs.some((slug) => !ID_PATTERN.test(String(slug)))) {
      errors.push(`${label}: slugs deve ser lista de slugs de evento`);
    }

    const mediaIds = campaign.instagramMediaIds ?? [];
    if (!Array.isArray(mediaIds) || mediaIds.some((id) => !/^\d+$/.test(String(id)))) {
      errors.push(`${label}: instagramMediaIds deve ser lista de ids numéricos`);
    }
  });

  return errors;
}
