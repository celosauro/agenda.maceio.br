import {
  CATEGORY_LABELS,
  buildEvents,
  generateEventSlug,
  isUpcomingDate,
  normalizeDate,
  todayISO,
} from '../../lib/events.mjs';
import { isOutsideMaceio } from '../../lib/local-events.mjs';
import { ApiError } from './http-error.mjs';
import {
  DANCE_STYLES_FILE,
  EVENTS_FILE,
  MUTABLE_FILES,
  assertVersion,
  changedFiles,
  cloneData,
  currentVersion,
  readJsonFile,
  readMutableData,
  withTempRepo,
  writeJsonFiles,
} from './repo.mjs';

export const CATEGORY_OPTIONS = Object.entries(CATEGORY_LABELS).map(([value, label]) => ({
  value,
  label,
}));

/** Formatos de dança (`DanceFormat` em src/types/event.ts). */
export const DANCE_FORMAT_OPTIONS = [
  { value: 'BAILE', label: 'Baile' },
  { value: 'AULA', label: 'Aula' },
  { value: 'MOSTRA', label: 'Mostra' },
  { value: 'ESPETACULO', label: 'Espetáculo' },
  { value: 'FESTIVAL', label: 'Festival' },
];
const DANCE_FORMATS = new Set(DANCE_FORMAT_OPTIONS.map((option) => option.value));

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function readDanceStyleOptions(root) {
  const file = readJsonFile(root, DANCE_STYLES_FILE, { styles: [] });
  const families = new Map((file.families ?? []).map((family) => [family.key, family.label]));
  return (file.styles ?? []).map((style) => ({
    value: style.key,
    label: style.label,
    family: families.get(style.family) ?? style.family ?? '',
  }));
}

export function getTaxonomy(root) {
  return {
    categories: CATEGORY_OPTIONS,
    danceStyles: readDanceStyleOptions(root),
    danceFormats: DANCE_FORMAT_OPTIONS,
  };
}

function fold(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function isValidDate(value) {
  if (!DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isValidUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function normalizeTicketUrl(value) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text === '' ? null : text;
}

function safeSlug(date, title) {
  try {
    return generateEventSlug(date, title);
  } catch {
    return '';
  }
}

/**
 * Curadoria por id, com a mesma regra de `buildEvents`: vale o id atual ou um
 * id que o dedupe da coleta absorveu (`mergedIds`) e não voltou a existir.
 */
function curationIds(raw, liveIds) {
  return [raw.id, ...(raw.mergedIds ?? []).filter((id) => !liveIds.has(id))];
}

function curationKey(map, raw, liveIds) {
  return curationIds(raw, liveIds).find((id) => Object.hasOwn(map, id));
}

/** Grava `value` em `map[raw.id]` (ou remove, se undefined) e apaga chaves antigas do mesmo evento. */
function setCuration(map, raw, liveIds, value) {
  for (const id of curationIds(raw, liveIds)) delete map[id];
  if (value !== undefined) map[raw.id] = value;
}

/** Status de campanha em `today` (YYYY-MM-DD). */
export function campaignStatus(campaign, today) {
  if (String(campaign.end ?? '') < today) return 'ended';
  if (String(campaign.start ?? '') > today) return 'scheduled';
  return 'active';
}

function campaignsForEvent(campaigns, raw, liveIds, today) {
  const ids = new Set(curationIds(raw, liveIds));
  return campaigns
    .filter((campaign) => (campaign?.eventIds ?? []).some((id) => ids.has(id)))
    .map((campaign) => ({
      id: campaign.id,
      sponsor: campaign.sponsor,
      start: campaign.start,
      end: campaign.end,
      status: campaignStatus(campaign, today),
    }));
}

/** Data/hora efetivas de um evento bruto com um objeto de override. */
function deriveDateTime(raw, override = {}) {
  const base = { ...raw, ...override };
  const normalized = normalizeDate(String(base.date ?? ''), base.time ?? null);
  const embedded = String(normalized).match(/T(\d{2}:\d{2})/)?.[1] ?? null;
  const time = base.time !== undefined && base.time !== null ? base.time : embedded;
  return {
    normalized,
    datePart: String(normalized).slice(0, 10),
    time: time ?? null,
  };
}

function originalDance(raw) {
  return {
    styles: Array.isArray(raw.danceStyles) ? raw.danceStyles : [],
    format: raw.danceFormat ?? null,
  };
}

function sameDance(a, b) {
  return (
    JSON.stringify([...(a?.styles ?? [])].sort()) === JSON.stringify([...(b?.styles ?? [])].sort()) &&
    (a?.format ?? null) === (b?.format ?? null)
  );
}

function analyzeRecord(raw, data, context) {
  const { effectiveMap, liveIds, now, today } = context;
  const pick = (map) => {
    const key = curationKey(map, raw, liveIds);
    return key === undefined ? undefined : map[key];
  };

  const override = pick(data.overrides) ?? {};
  const base = Object.keys(override).length > 0 ? { ...raw, ...override } : raw;

  const derived = deriveDateTime(raw, override);
  const effectiveEvent = effectiveMap.get(raw.id) ?? null;

  const categoryOverride = pick(data.categories) ?? null;
  const effectiveCategory = categoryOverride ?? base.category ?? '';
  const titleOverride = pick(data.titles);
  const descriptionOverride = pick(data.descriptions);
  const noteOverride = pick(data.notes);
  const danceOverride = pick(data.dance) ?? null;

  const title = titleOverride ?? String(raw.title ?? '');
  const description = descriptionOverride ?? String(raw.description ?? '');
  const note = noteOverride ?? String(raw.editorial ?? '');

  const hidden = data.hidden.includes(raw.id);
  const featuredSet = new Set(data.featured);
  const manualFeatured = curationIds(raw, liveIds).some((id) => featuredSet.has(id));
  const campaigns = campaignsForEvent(data.campaigns, raw, liveIds, today);
  const outsideMaceio = isOutsideMaceio(base);
  const appears = Boolean(effectiveEvent);
  const deduped = !hidden && !outsideMaceio && !appears;
  const upcoming = effectiveEvent
    ? isUpcomingDate(effectiveEvent, today, now)
    : isUpcomingDate({ date: derived.normalized, category: effectiveCategory }, today, now);

  const dance = danceOverride
    ? { styles: danceOverride.styles ?? [], format: danceOverride.format ?? null }
    : originalDance(base);

  const flags = {
    location: Object.hasOwn(override, 'location'),
    address: Object.hasOwn(override, 'address'),
    date: Object.hasOwn(override, 'date') || Object.hasOwn(override, 'time'),
    time: Object.hasOwn(override, 'time'),
    ticketUrl: Object.hasOwn(override, 'ticketUrl'),
    title: titleOverride !== undefined,
    description: descriptionOverride !== undefined,
    note: noteOverride !== undefined,
    category: categoryOverride !== null,
    dance: danceOverride !== null,
    featured: manualFeatured,
    hidden,
  };

  const hasCorrections =
    Object.keys(override).length > 0 ||
    flags.title ||
    flags.description ||
    flags.note ||
    flags.category ||
    flags.dance ||
    flags.featured ||
    hidden;

  const effectiveDate = effectiveEvent?.date ?? derived.normalized;
  const summary = {
    id: raw.id,
    title: effectiveEvent?.title ?? title,
    originalTitle: String(raw.title ?? ''),
    slug: effectiveEvent ? safeSlug(effectiveEvent.date, effectiveEvent.title) : '',
    date: effectiveDate,
    datePart: String(effectiveDate).slice(0, 10),
    time: effectiveEvent ? (effectiveEvent.time ?? null) : derived.time,
    location: String(effectiveEvent?.location ?? base.location ?? ''),
    address: String(effectiveEvent?.address ?? base.address ?? ''),
    category: effectiveCategory,
    categoryLabel: CATEGORY_LABELS[effectiveCategory] ?? effectiveCategory,
    sourceUrl: String(raw.sourceUrl ?? ''),
    sourceUsername: String(raw.sourceUsername ?? ''),
    sourceName: String(raw.sourceName ?? raw.sourceUsername ?? ''),
    thumbnail: String(raw.thumbnail ?? ''),
    status: {
      appears,
      hidden,
      outsideMaceio,
      deduped,
      upcoming,
      featured: effectiveEvent?.destaque === 'sim',
      reason: hidden ? 'hidden' : outsideMaceio ? 'outside' : deduped ? 'duplicate' : 'active',
    },
    hasCorrections,
    sponsorship: effectiveEvent?.sponsorship ?? null,
  };

  const rawDatePart = String(raw.date ?? '').slice(0, 10);
  const rawTime = raw.time ?? String(raw.date ?? '').match(/T(\d{2}:\d{2})/)?.[1] ?? null;

  const original = {
    title: String(raw.title ?? ''),
    description: String(raw.description ?? ''),
    note: String(raw.editorial ?? ''),
    location: String(raw.location ?? ''),
    address: String(raw.address ?? ''),
    date: rawDatePart,
    time: rawTime,
    ticketUrl: normalizeTicketUrl(raw.ticketUrl),
    category: String(raw.category ?? ''),
    categoryLabel: CATEGORY_LABELS[raw.category] ?? String(raw.category ?? ''),
    dance: originalDance(raw),
  };

  const current = {
    title,
    description,
    note,
    location: String(base.location ?? ''),
    address: String(base.address ?? ''),
    date: derived.datePart,
    time: derived.time,
    ticketUrl: normalizeTicketUrl(base.ticketUrl),
    categoryOverride,
    effectiveCategory,
    dance: danceOverride ? dance : null,
    featured: manualFeatured,
    hidden,
  };

  return {
    raw,
    summary,
    detail: {
      ...summary,
      original,
      current,
      flags,
      campaigns,
    },
  };
}

/** Monta todos os eventos (brutos + efetivos) a partir de um diretório raiz. */
export function buildView(root, data, now = new Date()) {
  const rawEvents = readJsonFile(root, EVENTS_FILE, []);
  if (!Array.isArray(rawEvents)) {
    throw new ApiError(500, 'instagram-events.json deve ser uma lista.');
  }

  const effectiveEvents = buildEvents(root);
  const effectiveMap = new Map(effectiveEvents.map((event) => [event.id, event]));
  const liveIds = new Set(rawEvents.map((event) => event?.id));
  const context = { effectiveMap, liveIds, now, today: todayISO(now) };

  const records = [];
  const recordById = new Map();
  for (const raw of rawEvents) {
    if (!raw || typeof raw.id !== 'string') continue;
    const record = analyzeRecord(raw, data, context);
    records.push(record);
    if (!recordById.has(raw.id)) recordById.set(raw.id, record);
  }

  return { records, recordById, effectiveEvents, effectiveMap, liveIds };
}

const FILTERS = [
  'all',
  'upcoming',
  'corrected',
  'hidden',
  'outside',
  'duplicate',
  'past',
  'eligible',
  'featured',
  'sponsored',
];

export function listEvents(root, options = {}) {
  const { q = '', filter = 'upcoming', page = 1, pageSize = 50, now = new Date() } = options;
  if (!FILTERS.includes(filter)) throw new ApiError(400, `Filtro desconhecido: ${filter}`);
  const { data, version } = readMutableData(root);
  const view = buildView(root, data, now);

  const counts = Object.fromEntries(FILTERS.map((key) => [key, 0]));
  counts.all = view.records.length;
  for (const { summary } of view.records) {
    if (summary.status.appears) counts.eligible += 1;
    if (summary.status.appears && summary.status.upcoming) counts.upcoming += 1;
    if (summary.hasCorrections) counts.corrected += 1;
    if (summary.status.hidden) counts.hidden += 1;
    if (summary.status.outsideMaceio) counts.outside += 1;
    if (summary.status.deduped) counts.duplicate += 1;
    if (!summary.status.upcoming) counts.past += 1;
    if (summary.status.appears && summary.status.featured) counts.featured += 1;
    if (summary.sponsorship) counts.sponsored += 1;
  }

  const query = fold(q).trim();
  const matches = ({ summary }) => {
    if (query) {
      const haystack = fold(
        [
          summary.id,
          summary.slug,
          summary.originalTitle,
          summary.title,
          summary.location,
          summary.address,
          summary.sourceUsername,
          summary.sourceName,
          summary.sourceUrl,
        ].join(' '),
      );
      if (!haystack.includes(query)) return false;
    }
    switch (filter) {
      case 'upcoming':
        return summary.status.appears && summary.status.upcoming;
      case 'corrected':
        return summary.hasCorrections;
      case 'hidden':
        return summary.status.hidden;
      case 'outside':
        return summary.status.outsideMaceio;
      case 'duplicate':
        return summary.status.deduped;
      case 'past':
        return !summary.status.upcoming;
      case 'eligible':
        return summary.status.appears;
      case 'featured':
        return summary.status.appears && summary.status.featured;
      case 'sponsored':
        return Boolean(summary.sponsorship);
      default:
        return true;
    }
  };

  const filtered = view.records.filter(matches).map((record) => record.summary);

  const ascending = ['upcoming', 'eligible', 'featured', 'sponsored'].includes(filter);
  filtered.sort((a, b) => {
    const dateA = `${a.datePart}T${a.time ?? '00:00'}`;
    const dateB = `${b.datePart}T${b.time ?? '00:00'}`;
    const byDate = dateA.localeCompare(dateB);
    if (byDate !== 0) return ascending ? byDate : -byDate;
    return a.title.localeCompare(b.title, 'pt-BR');
  });

  const parsedPage = Math.max(1, Number.parseInt(String(page), 10) || 1);
  const parsedSize = Math.min(100, Math.max(1, Number.parseInt(String(pageSize), 10) || 50));
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / parsedSize));
  const currentPage = Math.min(parsedPage, totalPages);
  const start = (currentPage - 1) * parsedSize;

  return {
    items: filtered.slice(start, start + parsedSize),
    total,
    page: currentPage,
    pageSize: parsedSize,
    totalPages,
    counts,
    categories: CATEGORY_OPTIONS,
    version,
  };
}

export function getEvent(root, id, { now = new Date() } = {}) {
  const { data, version } = readMutableData(root);
  const view = buildView(root, data, now);
  const record = view.recordById.get(id);
  if (!record) throw new ApiError(404, `Evento não encontrado: ${id}`);
  return { event: record.detail, version };
}

function validateDance(value, root, add) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object' || Array.isArray(value)) {
    add('dance', 'Estilo de dança inválido.');
    return null;
  }
  const known = new Set(readDanceStyleOptions(root).map((option) => option.value));
  const styles = value.styles ?? [];
  if (!Array.isArray(styles) || styles.some((style) => typeof style !== 'string')) {
    add('dance', 'Estilos de dança devem ser uma lista.');
    return null;
  }
  const unknown = styles.filter((style) => !known.has(style));
  if (unknown.length > 0) add('dance', `Estilo de dança desconhecido: ${unknown.join(', ')}.`);
  if (new Set(styles).size !== styles.length) add('dance', 'Estilos de dança repetidos.');
  const format = value.format ?? null;
  if (format !== null && !DANCE_FORMATS.has(format)) add('dance', 'Formato de dança inválido.');
  return { styles, format };
}

function validateDesiredEvent(root, raw, desired) {
  const fields = [];
  const add = (field, message) => fields.push({ field, message });

  if (!desired || typeof desired !== 'object') {
    return {
      fields: [{ field: 'event', message: 'Dados do evento inválidos.' }],
      cleaned: null,
    };
  }

  const text = (value) => (typeof value === 'string' ? value.trim() : null);

  const location = text(desired.location);
  if (location === null || location === '') add('location', 'Informe um local.');
  const address = text(desired.address);
  if (address === null || address === '') add('address', 'Informe um endereço.');

  const date = text(desired.date);
  if (date === null || !isValidDate(date)) {
    add('date', 'Data inválida. Use uma data real no formato AAAA-MM-DD.');
  }

  let time = null;
  if (desired.time !== null && desired.time !== undefined && desired.time !== '') {
    time = text(desired.time);
    if (time === null || !TIME_RE.test(time)) {
      add('time', 'Horário inválido. Use HH:MM ou deixe sem horário.');
    }
  }

  let ticketUrl = null;
  if (desired.ticketUrl !== null && desired.ticketUrl !== undefined && desired.ticketUrl !== '') {
    ticketUrl = text(desired.ticketUrl);
    if (ticketUrl === null || !isValidUrl(ticketUrl)) {
      add('ticketUrl', 'Link de ingresso inválido. Use http:// ou https://.');
    }
  }

  const title = text(desired.title);
  if (title === null || title === '') {
    add('title', 'O título não pode ficar vazio; use “Usar original”.');
  }

  const description = text(desired.description);
  if (description === null) {
    add('description', 'Descrição inválida.');
  } else if (description === '' && String(raw.description ?? '').trim() !== '') {
    add('description', 'A descrição não pode ficar vazia; use “Usar original”.');
  }

  const note = desired.note === null || desired.note === undefined ? '' : text(desired.note);
  if (note === null) add('note', 'Nota editorial inválida.');

  let categoryOverride = null;
  if (
    desired.categoryOverride !== null &&
    desired.categoryOverride !== undefined &&
    desired.categoryOverride !== ''
  ) {
    categoryOverride = text(desired.categoryOverride);
    if (categoryOverride === null || !Object.hasOwn(CATEGORY_LABELS, categoryOverride)) {
      add('category', 'Categoria inválida.');
    }
  }

  const dance = validateDance(desired.dance, root, add);

  if (typeof desired.featured !== 'boolean') add('featured', 'Informe se o evento é destaque.');
  if (typeof desired.hidden !== 'boolean') add('hidden', 'Informe se o evento deve ficar oculto.');

  if (fields.length > 0) return { fields, cleaned: null };

  return {
    fields: [],
    cleaned: {
      location,
      address,
      date,
      time,
      ticketUrl,
      title,
      description,
      note,
      categoryOverride,
      dance,
      featured: desired.featured,
      hidden: desired.hidden,
    },
  };
}

/** Aplica o estado desejado do evento sobre uma cópia dos dados (sem gravar). */
function applyEventPatch(data, raw, cleaned, liveIds) {
  const id = raw.id;
  const existingKey = curationKey(data.overrides, raw, liveIds);
  const existing = existingKey === undefined ? {} : data.overrides[existingKey];
  const nextOverride = { ...existing };
  const rawLocation = String(raw.location ?? '').trim();
  const rawAddress = String(raw.address ?? '').trim();

  if (cleaned.location === rawLocation) delete nextOverride.location;
  else nextOverride.location = cleaned.location;

  if (cleaned.address === rawAddress) delete nextOverride.address;
  else nextOverride.address = cleaned.address;

  const rawDateTime = deriveDateTime(raw, {});
  const existingDateTime = deriveDateTime(raw, existing);
  const desiredMatchesOriginal =
    cleaned.date === rawDateTime.datePart && cleaned.time === rawDateTime.time;
  const desiredMatchesExisting =
    existingDateTime.datePart === cleaned.date && existingDateTime.time === cleaned.time;

  if (desiredMatchesOriginal) {
    delete nextOverride.date;
    delete nextOverride.time;
  } else if (
    desiredMatchesExisting &&
    (Object.hasOwn(existing, 'date') || Object.hasOwn(existing, 'time'))
  ) {
    // Mantém o par já gravado (pode estar em outro formato equivalente).
  } else {
    nextOverride.date = cleaned.date;
    nextOverride.time = cleaned.time;
  }

  const rawTicket = normalizeTicketUrl(raw.ticketUrl);
  if (cleaned.ticketUrl === rawTicket) delete nextOverride.ticketUrl;
  else nextOverride.ticketUrl = cleaned.ticketUrl;

  for (const key of Object.keys(nextOverride)) {
    if (nextOverride[key] === undefined) delete nextOverride[key];
  }
  const overrideUnchanged =
    existingKey !== undefined && JSON.stringify(existing) === JSON.stringify(nextOverride);
  if (!overrideUnchanged) {
    setCuration(
      data.overrides,
      raw,
      liveIds,
      Object.keys(nextOverride).length === 0 ? undefined : nextOverride,
    );
  }

  // Para textos e categoria: só reescreve se o valor efetivo mudou, para não
  // mover sem necessidade uma chave gravada sob um id absorvido (mergedIds).
  const setIfChanged = (map, value) => {
    const key = curationKey(map, raw, liveIds);
    const current = key === undefined ? undefined : map[key];
    if (JSON.stringify(current) === JSON.stringify(value)) return;
    setCuration(map, raw, liveIds, value);
  };

  const rawTitle = String(raw.title ?? '').trim();
  setIfChanged(data.titles, cleaned.title === rawTitle ? undefined : cleaned.title);

  const rawDescription = String(raw.description ?? '').trim();
  setIfChanged(
    data.descriptions,
    cleaned.description === rawDescription ? undefined : cleaned.description,
  );

  const rawNote = String(raw.editorial ?? '').trim();
  setIfChanged(data.notes, cleaned.note === '' || cleaned.note === rawNote ? undefined : cleaned.note);

  const rawCategory = String(raw.category ?? '');
  setIfChanged(
    data.categories,
    cleaned.categoryOverride === null || cleaned.categoryOverride === rawCategory
      ? undefined
      : cleaned.categoryOverride,
  );

  const danceValue =
    cleaned.dance === null || sameDance(cleaned.dance, originalDance(raw))
      ? undefined
      : { styles: cleaned.dance.styles, format: cleaned.dance.format };
  const danceKey = curationKey(data.dance, raw, liveIds);
  const currentDance = danceKey === undefined ? undefined : data.dance[danceKey];
  const danceUnchanged =
    currentDance === undefined
      ? danceValue === undefined
      : danceValue !== undefined && sameDance(currentDance, danceValue);
  if (!danceUnchanged) setCuration(data.dance, raw, liveIds, danceValue);

  const ownIds = new Set(curationIds(raw, liveIds));
  const wasFeatured = data.featured.some((value) => ownIds.has(value));
  if (wasFeatured !== cleaned.featured) {
    data.featured = data.featured.filter((value) => !ownIds.has(value));
    if (cleaned.featured) data.featured.push(id);
  }

  const wasHidden = data.hidden.includes(id);
  if (wasHidden !== cleaned.hidden) {
    data.hidden = data.hidden.filter((value) => value !== id);
    if (cleaned.hidden) data.hidden.push(id);
  }

  return data;
}

function updatesFromCandidate(before, candidate) {
  const updates = {};
  for (const [key, relativePath] of Object.entries(MUTABLE_FILES)) {
    if (JSON.stringify(before[key]) !== JSON.stringify(candidate[key])) {
      updates[relativePath] = candidate[key];
    }
  }
  return updates;
}

/**
 * Avisos que bloqueiam a gravação: um evento de campanha ainda não encerrada
 * não pode sair da agenda (ocultado, fora de Maceió ou absorvido pelo dedupe).
 */
function sponsorshipWarnings(before, after) {
  if (!before || !after) return [];
  const running = before.campaigns.filter((campaign) => campaign.status !== 'ended');
  if (running.length === 0 || !before.status.appears || after.status.appears) return [];
  const why = after.status.hidden
    ? 'ficaria oculto'
    : after.status.outsideMaceio
      ? 'seria descartado como fora de Maceió'
      : 'seria absorvido pelo dedupe';
  return running.map(
    (campaign) =>
      `O evento está na campanha “${campaign.id}” (${campaign.sponsor}, até ${campaign.end}) e ${why}. Remova-o da campanha antes (página Campanhas).`,
  );
}

function prepareEventPatch(root, id, desired, now) {
  const { data, version } = readMutableData(root);
  const rawEvents = readJsonFile(root, EVENTS_FILE, []);
  const raw = Array.isArray(rawEvents) ? rawEvents.find((event) => event?.id === id) : null;
  if (!raw) throw new ApiError(404, `Evento não encontrado: ${id}`);
  const liveIds = new Set(rawEvents.map((event) => event?.id));

  const validation = validateDesiredEvent(root, raw, desired);
  if (validation.fields.length > 0) {
    return { ok: false, fields: validation.fields, version };
  }

  const before = buildView(root, data, now).recordById.get(id)?.detail ?? null;
  const candidate = applyEventPatch(cloneData(data), raw, validation.cleaned, liveIds);
  const changed = changedFiles(data, candidate);

  const detail = withTempRepo(root, candidate, (tempRoot) => {
    const view = buildView(tempRoot, candidate, now);
    return view.recordById.get(id)?.detail ?? null;
  });

  return {
    ok: true,
    version,
    data,
    candidate,
    changedFiles: changed,
    warnings: sponsorshipWarnings(before, detail),
    detail,
  };
}

export function simulateEventPatch(root, id, desired, { now = new Date() } = {}) {
  const prepared = prepareEventPatch(root, id, desired, now);
  if (!prepared.ok) {
    return { valid: false, errors: prepared.fields, warnings: [], changedFiles: [], event: null };
  }
  return {
    valid: prepared.warnings.length === 0,
    errors: [],
    warnings: prepared.warnings,
    changedFiles: prepared.changedFiles,
    event: prepared.detail,
  };
}

export function updateEvent(root, id, desired, { version, now = new Date() } = {}) {
  assertVersion(root, version);
  const prepared = prepareEventPatch(root, id, desired, now);
  if (!prepared.ok) {
    throw new ApiError(400, 'Correções inválidas.', { fields: prepared.fields });
  }
  if (prepared.warnings.length > 0) {
    throw new ApiError(400, 'A alteração tiraria da agenda um evento patrocinado e não foi gravada.', {
      warnings: prepared.warnings,
    });
  }

  if (prepared.changedFiles.length > 0) {
    writeJsonFiles(root, updatesFromCandidate(prepared.data, prepared.candidate));
  }

  const fresh = getEvent(root, id, { now });
  return {
    event: fresh.event,
    changedFiles: prepared.changedFiles,
    warnings: [],
    version: currentVersion(root),
  };
}
