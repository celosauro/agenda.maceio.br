/**
 * Patrocínio local: dados em `src/data/sponsors.json`.
 *
 * - `featured` (vitrine): fixa o evento como primeiro card da listagem, com
 *   chip textual "Patrocinado".
 * - `badge` (selo): identifica o evento como patrocinado sem mudar a ordem.
 * - `presenter` (apresentador): crédito discreto "Oferecimento: X" depois da
 *   listagem.
 *
 * A vigência usa datas `YYYY-MM-DD` em America/Maceio. Patrocínio de evento
 * expira automaticamente quando o evento passa. O carrossel editorial de
 * destaques não é afetado por estes dados.
 */
export type SponsorPlacementType = 'featured' | 'badge' | 'presenter';

export interface Sponsor {
  id: string;
  name: string;
  /** URL de destino do patrocinador (http/https). */
  url: string;
  /** Início da vigência (inclusive), YYYY-MM-DD em America/Maceio. */
  activeFrom?: string;
  /** Fim da vigência (inclusive), YYYY-MM-DD em America/Maceio. */
  activeUntil?: string;
}

export interface SponsorPlacement {
  id: string;
  sponsorId: string;
  type: SponsorPlacementType;
  /** Obrigatório em `featured` e `badge`; deve apontar para um evento existente. */
  eventId?: string;
  /** Vigência própria da colocação (opcional; cruza com a do patrocinador). */
  activeFrom?: string;
  activeUntil?: string;
}

export interface SponsorsData {
  sponsors: Sponsor[];
  placements: SponsorPlacement[];
}

/** Campos de patrocínio anexados ao evento normalizado. */
export interface EventSponsor {
  id: string;
  name: string;
  /** URL final com UTM, pronta para o link `rel="sponsored"`. */
  url: string;
  placement: 'featured' | 'badge';
}

/** Crédito de apresentador exibido depois da listagem. */
export interface PresenterCredit {
  id: string;
  name: string;
  /** URL final com UTM, pronta para o link `rel="sponsored"`. */
  url: string;
}
