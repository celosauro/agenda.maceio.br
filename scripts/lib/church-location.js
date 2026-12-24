/**
 * Regra editorial: evento dentro de igreja é Gospel, seja qual for o formato
 * ou o ritmo. Só vale quando o local É a igreja (ou um salão dela): "Praça da
 * Igreja" e "em frente à igreja" são espaços públicos.
 */
const CHURCH_LOCATION_RE =
  /^(?:(?:na|no|a|o|primeira|segunda|terceira|\d+[aªº]?)\s+)*(?:(?:auditorio|salao|nave|patio|templo|sede)\s+(?:da|do)\s+)?(?:igreja|paroquia|catedral|capela|santuario|basilica|matriz|templo|salao paroquial|pib|assembleia de deus)\b/;

// Bares que brincam com o nome ("Templo da Cerveja") e a cidade de Capela (AL).
const NOT_CHURCH_RE = /\b(?:bar|pub|cerveja\w*|chopp?|boteco|restaurante)\b|^capela\s*[-–,/(]\s*al\b/;

export function isChurchLocation(location) {
  const text = String(location || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^[^a-z0-9]+/, '')
    .trim();

  return CHURCH_LOCATION_RE.test(text) && !NOT_CHURCH_RE.test(text);
}
