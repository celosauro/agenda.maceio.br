/**
 * Regras puras da publicação de carrosséis no Instagram (Rola hoje e Fim de semana).
 *
 * - loadPublishPlan: lê e valida manifest.json, caption.txt, alt-text.txt e slides;
 * - isStale: decide se a janela ainda pode ser publicada hoje (America/Maceio);
 * - findDuplicateMedia: detecta post já publicado com a mesma legenda;
 * - estado em src/data/instagram-posts.json (chave `${kind}:${referenceDate}`);
 * - applyPublishReport: grava o estado a partir do relatório do publisher.
 */

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

export const KIND_TODAY = 'today';
export const KIND_WEEKEND = 'weekend';
export const SUPPORTED_KINDS = [KIND_TODAY, KIND_WEEKEND];

export const MIN_SLIDES = 3;
export const MAX_SLIDES = 20;
export const CAPTION_MAX_CHARS = 2200;
export const ALT_MAX_CHARS = 1000;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
// 4:5 (0.8) até 1.91:1, com pequena folga para arredondamento.
export const MIN_ASPECT = 0.8;
export const MAX_ASPECT = 1.91;
const ASPECT_EPSILON = 0.005;

const DEFAULT_SITE_URL = 'https://agenda.maceio.br';
const MACEIO_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Maceio',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function isIsoDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '').trim());
}

export function todayInMaceio(now = new Date()) {
  const parts = MACEIO_DATE.formatToParts(now);
  const pick = (type) => parts.find((part) => part.type === type)?.value || '';
  return `${pick('year')}-${pick('month')}-${pick('day')}`;
}

export function normalizeBaseUrl(value) {
  return `${String(value || '').trim().replace(/\/+$/, '')}/`;
}

export function parseAltText(content = '') {
  const map = new Map();
  const blocks = String(content).split(/\r?\n\s*\r?\n/);

  for (const block of blocks) {
    const lines = block
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    const [file, ...rest] = lines;
    map.set(file, rest.join(' ').trim());
  }

  return map;
}

async function defaultInspectImage(buffer) {
  const meta = await sharp(buffer).metadata();
  return { format: meta.format, width: meta.width, height: meta.height };
}

export async function loadPublishPlan({
  dir,
  kind = '',
  baseUrl = '',
  siteUrl = '',
  inspectImage = defaultInspectImage,
}) {
  if (!dir) throw new Error('Informe o diretório do carrossel (--dir).');

  const resolvedDir = path.resolve(dir);
  if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
    throw new Error(`Diretório não encontrado: ${resolvedDir}`);
  }

  const manifestPath = path.join(resolvedDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`manifest.json não encontrado em ${resolvedDir}`);
  }

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    throw new Error(`manifest.json inválido: ${error.message}`);
  }

  if (manifest.preview) {
    throw new Error('Este diretório é um preview (--preview), não um carrossel completo.');
  }

  const manifestKind = String(manifest.kind || '').trim();
  if (!SUPPORTED_KINDS.includes(manifestKind)) {
    throw new Error(
      `manifest.kind inválido: "${manifestKind}" (esperado today ou weekend).`,
    );
  }
  if (kind && kind !== manifestKind) {
    throw new Error(`--kind ${kind} não confere com manifest.kind "${manifestKind}".`);
  }

  const referenceDate = String(manifest.referenceDate || '').trim();
  if (!isIsoDate(referenceDate)) {
    throw new Error(`manifest.referenceDate inválido: "${referenceDate}".`);
  }

  const windowStart = String(manifest.window?.start || '').trim();
  const windowEnd = String(manifest.window?.end || '').trim();
  if (!isIsoDate(windowStart) || !isIsoDate(windowEnd)) {
    throw new Error('manifest.window.start/end inválidos.');
  }

  const captionPath = path.join(resolvedDir, 'caption.txt');
  if (!fs.existsSync(captionPath)) throw new Error('caption.txt não encontrado.');
  const caption = fs.readFileSync(captionPath, 'utf8').replace(/\s+$/, '');
  if (!caption.trim()) throw new Error('caption.txt está vazio.');
  if (caption.length > CAPTION_MAX_CHARS) {
    throw new Error(
      `Legenda com ${caption.length} caracteres passa do limite de ${CAPTION_MAX_CHARS}.`,
    );
  }

  const altPath = path.join(resolvedDir, 'alt-text.txt');
  if (!fs.existsSync(altPath)) throw new Error('alt-text.txt não encontrado.');
  const altMap = parseAltText(fs.readFileSync(altPath, 'utf8'));

  const manifestSlides = Array.isArray(manifest.slides) ? manifest.slides : [];
  if (manifestSlides.length < MIN_SLIDES || manifestSlides.length > MAX_SLIDES) {
    throw new Error(
      `O carrossel tem ${manifestSlides.length} slide(s); o Instagram aceita de ${MIN_SLIDES} a ${MAX_SLIDES} (capa + eventos + CTA).`,
    );
  }
  if (
    manifest.totalSlides !== undefined &&
    Number(manifest.totalSlides) !== manifestSlides.length
  ) {
    throw new Error(
      `manifest.totalSlides (${manifest.totalSlides}) difere da lista de slides (${manifestSlides.length}).`,
    );
  }

  const resolvedSite = normalizeBaseUrl(siteUrl || manifest.siteUrl || DEFAULT_SITE_URL);
  const resolvedBase = baseUrl
    ? normalizeBaseUrl(baseUrl)
    : `${resolvedSite}social/${manifestKind}/${referenceDate}/`;

  const slides = [];

  for (const [position, slide] of manifestSlides.entries()) {
    const file = String(slide.file || '').trim();
    if (!/^slide-\d{2}-[^/\\]+\.jpg$/.test(file)) {
      throw new Error(`Nome de slide inválido: "${file}".`);
    }

    const filePath = path.join(resolvedDir, file);
    if (!fs.existsSync(filePath)) throw new Error(`Slide ausente: ${file}`);

    const buffer = fs.readFileSync(filePath);
    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
      throw new Error(`Slide ${file} com tamanho inválido (${buffer.length} bytes).`);
    }
    if (slide.bytes !== undefined && Number(slide.bytes) !== buffer.length) {
      throw new Error(
        `Tamanho de ${file} difere do manifest (${buffer.length} != ${slide.bytes}).`,
      );
    }

    let meta;
    try {
      meta = await inspectImage(buffer);
    } catch (error) {
      throw new Error(`Não foi possível ler ${file}: ${error.message}`);
    }

    if (meta.format !== 'jpeg') {
      throw new Error(`${file} não é JPEG (${meta.format || 'desconhecido'}).`);
    }
    if (!meta.width || !meta.height || meta.width < 320) {
      throw new Error(`${file} com dimensões inválidas (${meta.width}x${meta.height}).`);
    }

    const aspect = meta.width / meta.height;
    if (aspect < MIN_ASPECT - ASPECT_EPSILON || aspect > MAX_ASPECT + ASPECT_EPSILON) {
      throw new Error(
        `${file} com proporção ${aspect.toFixed(3)} fora de 4:5–1.91:1.`,
      );
    }

    const alt = String(altMap.get(file) ?? '').trim();
    if (!alt) throw new Error(`Texto alternativo ausente para ${file} em alt-text.txt.`);
    if (alt.length > ALT_MAX_CHARS) {
      throw new Error(
        `Texto alternativo de ${file} tem ${alt.length} caracteres (limite ${ALT_MAX_CHARS}).`,
      );
    }
    if (slide.alt !== undefined && String(slide.alt).trim() !== alt) {
      throw new Error(`manifest.alt difere de alt-text.txt para ${file}.`);
    }

    slides.push({
      index: Number(slide.index) || position + 1,
      file,
      type: String(slide.type || ''),
      alt,
      bytes: buffer.length,
      width: meta.width,
      height: meta.height,
      imageUrl: `${resolvedBase}${encodeURIComponent(file)}`,
    });
  }

  for (const fileAlt of altMap.keys()) {
    if (!slides.some((slide) => slide.file === fileAlt)) {
      throw new Error(`alt-text.txt tem entrada para arquivo desconhecido: ${fileAlt}`);
    }
  }

  return {
    dir: resolvedDir,
    kind: manifestKind,
    referenceDate,
    window: { start: windowStart, end: windowEnd, label: manifest.window?.label || '' },
    agendaUrl: manifest.agendaUrl || '',
    caption,
    slides,
    baseUrl: resolvedBase,
    key: `${manifestKind}:${referenceDate}`,
    manifest,
  };
}

export function isStale(plan, now = new Date()) {
  const today = todayInMaceio(now);
  if (plan.kind === KIND_TODAY) return plan.referenceDate !== today;
  const end = plan.window?.end;
  return !end || end < today;
}

export function normalizeCaptionForMatch(caption = '') {
  return String(caption).replace(/\s+/g, ' ').trim();
}

export function findDuplicateMedia({ plan, recentMedia = [], now = new Date(), windowHours = 48 }) {
  const target = normalizeCaptionForMatch(plan.caption);
  const head = target.slice(0, 80);
  const maxAgeMs = windowHours * 3600 * 1000;

  for (const item of recentMedia) {
    if (!item?.id) continue;
    const caption = normalizeCaptionForMatch(item.caption || '');
    if (!caption) continue;
    if (caption === target) return item;
    if (head && caption.startsWith(head)) {
      const timestamp = Date.parse(item.timestamp || '');
      if (Number.isFinite(timestamp) && Math.abs(now.getTime() - timestamp) <= maxAgeMs) {
        return item;
      }
    }
  }

  return null;
}

export function readState(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  if (!raw) return {};

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`Estado inválido em ${filePath}: ${error.message}`);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Estado inválido em ${filePath}: esperado um objeto JSON.`);
  }

  return parsed;
}

export function sortState(state) {
  return Object.fromEntries(
    Object.entries(state).sort(([left], [right]) => left.localeCompare(right)),
  );
}

export function writeState(filePath, state) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(sortState(state), null, 2)}\n`, 'utf8');
}

export function upsertStateEntry(filePath, entry) {
  const state = readState(filePath);
  state[entry.key] = entry;
  writeState(filePath, state);
  return entry;
}

export function stateEntryFor({
  plan,
  mediaId,
  permalink = '',
  publishedAt = new Date().toISOString(),
  recovered = false,
  campaignId = '',
}) {
  return {
    key: plan.key,
    kind: plan.kind,
    referenceDate: plan.referenceDate,
    window: { start: plan.window.start, end: plan.window.end },
    mediaId: String(mediaId),
    permalink,
    publishedAt,
    agendaUrl: plan.agendaUrl,
    slides: plan.slides.length,
    ...(recovered ? { recovered: true } : {}),
    // Campanha patrocinada (sponsored-campaigns.json): a coleta de insights
    // acompanha este mediaId sem cadastro manual.
    ...(campaignId ? { campaignId } : {}),
  };
}

export function applyPublishReport({ reportPath, statePath }) {
  if (!fs.existsSync(reportPath)) {
    throw new Error(`Relatório não encontrado: ${reportPath}`);
  }

  let report;
  try {
    report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  } catch (error) {
    throw new Error(`Relatório inválido: ${error.message}`);
  }

  if (!report?.stateEntry?.key) {
    return { updated: false, entry: null };
  }

  const entry = upsertStateEntry(statePath, report.stateEntry);
  return { updated: true, entry };
}
