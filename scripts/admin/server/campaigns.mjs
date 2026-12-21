/**
 * Leitura das campanhas (src/data/sponsored-campaigns.json) e exclusão avulsa.
 *
 * Criar, editar, incluir e retirar acontecem pelo evento (`updateEvent`). A
 * exclusão avulsa existe para a campanha cujos eventos saíram da coleta: sem
 * evento para abrir, só a lista chega até ela.
 */
import { todayISO } from '../../lib/events.mjs';
import { validateCampaigns } from '../../lib/sponsorship.mjs';
import { buildView, describeCampaign } from './events.mjs';
import { ApiError } from './http-error.mjs';
import {
  MUTABLE_FILES,
  assertVersion,
  currentVersion,
  readMutableData,
  writeJsonFiles,
} from './repo.mjs';

export function getCampaignsState(root, { now = new Date() } = {}) {
  const { data, version } = readMutableData(root);
  const view = buildView(root, data, now);
  const today = todayISO(now);

  const campaigns = data.campaigns.map((campaign) => {
    const described = describeCampaign(campaign, view, today);
    return { ...described, orphan: described.events.every((event) => !event.exists) };
  });

  return {
    campaigns,
    errors: validateCampaigns(data.campaigns, { liveIds: view.knownIds, today }),
    version,
  };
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
