import type {AgentCard} from './agent-card';
import {isRecord} from './embed-security';

const BACKEND = 'https://backend.inhotel.io';
export const COUNTRY_LANGUAGES_TIMEOUT_MS = 4000;

async function readBackend(path: string, signal?: AbortSignal) {
  const response = await fetch(`${BACKEND}${path}`, {
    credentials: 'omit',
    signal,
  });
  return response.ok ? response.json() : null;
}

export async function readPlaceCountryCode(
  gersId: string,
  signal?: AbortSignal
): Promise<string | undefined> {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(gersId))
    return undefined;
  const place = await readBackend(
    `/v2/places/${gersId}?related_limit=1&locale=en`,
    signal
  );
  if (place?.gers_id !== gersId) return undefined;
  const country = place.country?.country_code;
  return typeof country === 'string' && /^[a-z]{2}$/i.test(country)
    ? country.toUpperCase()
    : undefined;
}

// Cards that already publish a country code require only one lookup. Older
// cards publish a stable GERS place ID, which the public place endpoint resolves.
export async function readCountryLanguages(
  location: NonNullable<AgentCard['location']>,
  signal?: AbortSignal
): Promise<string[]> {
  try {
    let country = location.countryCode;
    if (!country && location.gersId)
      country = await readPlaceCountryCode(location.gersId, signal);
    if (typeof country !== 'string' || !/^[a-z]{2}$/i.test(country)) return [];
    country = country.toUpperCase();
    const result = await readBackend(
      `/api/v2/countries/${country}?locale=en`,
      signal
    );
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
