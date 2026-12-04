import type { QueryClient } from '@tanstack/react-query';
import {
  philippineBarangaysQueryOptions,
  philippineCitiesQueryOptions,
  philippineProvincesQueryOptions,
  philippineReverseGeocodeQueryOptions,
} from '@/data/philippine-locations-client';

function normalizeName(value: string) {
  const normalized = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, ' ').trim().toLocaleLowerCase()
    .replace(/^(province|city|municipality|town) of /, '')
    .replace(/ (city|municipality|town)$/, '').replace(/[^a-z0-9]/g, '');
  return ['ncr', 'metromanila', 'nationalcapitalregion'].includes(normalized) ? 'ncr' : normalized;
}

function matchLocation(options: { name: string; code: string }[], candidates: string[]) {
  for (const candidate of candidates) {
    const normalized = normalizeName(candidate);
    const match = options.find(({ name }) => normalizeName(name) === normalized);
    if (match) return match;
  }
}

export async function resolvePhilippineAddress(queryClient: QueryClient, latitude: number, longitude: number) {
  const [lookup, provinces] = await Promise.all([
    queryClient.fetchQuery(philippineReverseGeocodeQueryOptions(latitude, longitude)),
    queryClient.fetchQuery(philippineProvincesQueryOptions()),
  ]);
  const province = matchLocation(provinces, lookup.provinceCandidates);
  if (!province) throw new Error('Could not match the detected province. Please select your address manually.');
  const cities = await queryClient.fetchQuery(philippineCitiesQueryOptions(province.code));
  const city = matchLocation(cities, lookup.cityCandidates);
  if (!city) throw new Error('Could not match the detected city or municipality. Please select your address manually.');
  const barangays = await queryClient.fetchQuery(philippineBarangaysQueryOptions(city.code)).catch(() => []);
  const barangay = matchLocation(barangays, lookup.barangayCandidates);
  return {
    provinceCode: province.code, province: province.name,
    cityCode: city.code, city: city.name,
    barangayCode: barangay?.code ?? '', barangay: barangay?.name ?? '',
    postalCode: lookup.postalCode, streetAddress: lookup.streetAddress,
  };
}
