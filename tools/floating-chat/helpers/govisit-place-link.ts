import {readPlaceCountryCode} from './country-languages';
import {isRecord} from './embed-security';

export type GoVisitPlaceLink = {
  url: string;
  gersId: string;
  locale: string;
};

const GERS_ID = '[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
const localizedPath = new RegExp(`^/([a-z]{2})/places/(${GERS_ID})/?$`, 'i');
const legacyPath = new RegExp(
  `^/places/(?:gers/)?(${GERS_ID})(?:/([a-z]{2}))?/?$`,
  'i'
);

// Only stable GoVisit place IDs can safely be localized without a slug lookup.
// Explicit language maps and other configured links retain their current behavior.
export function parseGoVisitPlaceLink(value: unknown): GoVisitPlaceLink | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      !['govisit.ai', 'www.govisit.ai'].includes(url.hostname) ||
      url.port ||
      url.username ||
      url.password
    )
      return null;
    const localized = url.pathname.match(localizedPath);
    const legacy = url.pathname.match(legacyPath);
    if (!localized && !legacy) return null;
    return {
      url: value,
      gersId: (localized ? localized[2] : legacy[1]).toLowerCase(),
      locale: (localized ? localized[1] : legacy[2] || 'en').toLowerCase(),
    };
  } catch (_) {
    return null;
  }
}

export function goVisitPlaceLinkFromContext(
  gersId: unknown,
  pageLanguage: unknown
): GoVisitPlaceLink | null {
  if (typeof gersId !== 'string' || typeof pageLanguage !== 'string') return null;
  return parseGoVisitPlaceLink(
    `https://govisit.ai/${encodeURIComponent(pageLanguage)}/places/${encodeURIComponent(gersId)}`
  );
}

export function localizedGoVisitPlaceLink(
  place: GoVisitPlaceLink,
  language: string,
  publishedLocales: string[]
): string {
  const locale = language.toLowerCase().split('-')[0];
  if (locale === place.locale || !publishedLocales.includes(locale))
    return place.url;
  const url = new URL(place.url);
  url.pathname = `/${locale}/places/${place.gersId}`;
  return url.href;
}

// GoVisit uses the country Destination record's configured page locales,
// which are distinct from the official/common languages used for chat.
export async function readGoVisitPlaceLocales(
  gersId: string,
  signal?: AbortSignal
): Promise<string[]> {
  try {
    const country = (
      (await readPlaceCountryCode(gersId, signal)) || ''
    ).toLowerCase();
    if (!/^[a-z]{2}$/.test(country)) return [];
    const response = await fetch(
      `https://backend.inhotel.io/api/v2/destinations/${country}?locale=all`,
      {credentials: 'omit', signal}
    );
    if (!response.ok) return [];
    const destination = await response.json();
    if (
      String(destination?.code || '')
        .trim()
        .toLowerCase() !== country
    )
      return [];
    const names = destination.names || destination.name;
    const configured =
      Array.isArray(destination.locales) && destination.locales.length
        ? destination.locales
        : Array.isArray(destination.supported_locales) &&
          destination.supported_locales.length
        ? destination.supported_locales
        : isRecord(names)
        ? Object.keys(names).filter(
            (locale) =>
              typeof names[locale] === 'string' && names[locale].trim()
          )
        : [];
    return Array.from(
      new Set<string>([
        'en',
        ...configured
          .map((locale) => String(locale || '').toLowerCase())
          .filter((locale) => /^[a-z]{2}$/.test(locale)),
      ])
    );
  } catch (_) {
    return [];
  }
}
