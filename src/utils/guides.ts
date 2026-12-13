import guidesData from '../data/guides.json';
import type { EventCategory } from '../types/event';

export interface GuideSection {
  heading: string;
  paragraphs: string[];
}

export interface Guide {
  slug: string;
  title: string;
  description: string;
  lead: string;
  published: string;
  updated: string;
  sections: GuideSection[];
  categories: EventCategory[];
  relatedGuides: string[];
}

export interface GuidesHubCopy {
  h1: string;
  title: string;
  description: string;
  intro: string;
}

export const GUIDES_HUB = guidesData.hub as GuidesHubCopy;
export const GUIDES = guidesData.guides as Guide[];

export const GUIDES_HUB_PATH = '/guias/';

export function guidePath(slug: string): string {
  return `/guias/${slug}/`;
}

export function getGuide(slug: string): Guide | undefined {
  return GUIDES.find((guide) => guide.slug === slug);
}
