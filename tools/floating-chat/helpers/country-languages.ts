import type {AgentCard} from './agent-card';
import {isRecord} from './embed-security';

const BACKEND = 'https://backend.inhotel.io';
export const COUNTRY_LANGUAGES_TIMEOUT_MS = 4000;

// Cards that already publish a country code require only one lookup. Older
// cards publish a stable GERS place ID, which the public place endpoint resolves.
export async function readCountryLanguages(
  location: NonNullable<AgentCard['location']>,
  signal?: AbortSignal
): Promise<string[]> {
  const read = async (path: string) => {
    const response = await fetch(`${BACKEND}${path}`, {
      credentials: 'omit',
      signal,
    });
    return response.ok ? response.json() : null;
  };
  try {
    let country = location.countryCode;
    if (!country && location.gersId) {
      const place = await read(
        `/v2/places/${location.gersId}?related_limit=1&locale=en`
      );
      if (place?.gers_id !== location.gersId) return [];
      country = place.country?.country_code;
    }
    if (typeof country !== 'string' || !/^[a-z]{2}$/i.test(country)) return [];
    country = country.toUpperCase();
    const result = await read(`/api/v2/countries/${country}?locale=en`);
    if (result?.country_code !== country || !Array.isArray(result.languages))
      return [];
    const priority = (entry: Record<string, any>) =>
      typeof entry.priority === 'number' && entry.priority > 0
        ? entry.priority
        : Infinity;
    return result.languages
      .filter(
        (entry: unknown) =>
          isRecord(entry) &&
          (entry.usage === 'official' || entry.usage === 'common') &&
          typeof entry.language_tag === 'string'
      )
      .sort(
        (left: Record<string, any>, right: Record<string, any>) =>
          priority(left) - priority(right)
      )
      .map((entry: Record<string, any>) => entry.language_tag);
  } catch {
    return [];
  }
}
