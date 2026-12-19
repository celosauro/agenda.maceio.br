/**
 * Rascunhos de texto editorial para eventos que só têm a legenda do Instagram.
 * Nada daqui chega ao site sem aprovação manual (`approved: true`).
 */

/** Eventos vigentes sem texto próprio e sem rascunho, destaques primeiro. */
export function selectDraftCandidates(events, { today, drafts = {}, limit = Infinity }) {
  return events
    .filter(
      (event) =>
        event.date.slice(0, 10) >= today &&
        !event.descriptionEditorial &&
        !event.editorial &&
        !Object.hasOwn(drafts, event.id),
    )
    .sort(
      (a, b) =>
        Number(b.destaque === 'sim') - Number(a.destaque === 'sim') ||
        a.date.localeCompare(b.date),
    )
    .slice(0, limit);
}

export function buildDraftPrompt(event) {
  const data = [
    ['Título', event.title],
    ['Categoria', event.category],
    ['Data', event.date.slice(0, 10)],
    ['Horário', event.time],
    ['Local', event.location],
    ['Endereço', event.address],
    ['Ingresso', event.priceNote ?? event.price],
    ['Legenda da divulgação', event.description],
  ]
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([label, value]) => `${label}: ${value}`)
    .join('\n');

  return `Escreva, em português do Brasil, o texto da curadoria de uma agenda cultural de Maceió para o evento abaixo.

Regras:
- Até 150 palavras, em um ou dois parágrafos, sem título, emojis ou hashtags.
- Diga o que é o evento, quem se apresenta e para quem é, com palavras próprias; não copie frases da legenda.
- Use somente os dados abaixo. Não invente atrações, preços, horários, classificação, acessibilidade, estacionamento ou história do local.
- Se houver pouca informação, escreva menos. Responda apenas com o texto.

${data}`;
}

export function promoteApprovedDrafts(drafts, descriptions) {
  const next = { ...descriptions };
  const remaining = {};
  const promoted = [];

  for (const [id, entry] of Object.entries(drafts)) {
    const text = String(entry.draft || '').trim();

    if (entry.approved === true && text && !Object.hasOwn(next, id)) {
      next[id] = text;
      promoted.push(id);
    } else {
      remaining[id] = entry;
    }
  }

  return { descriptions: next, remaining, promoted };
}
