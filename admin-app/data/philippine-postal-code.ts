import directory from './philippine-postal-code-directory.json' with { type: 'json' };

// PHLPost ZIP Code Locator: https://phlpost.gov.ph/zip-code-locator/
// Legacy and renamed municipalities: https://scene.ph/atlas/sources/postal-codes
// Supplemental data: GeoNames (CC BY), https://download.geonames.org/export/zip/PH.zip
const postalCodes: Record<string, Record<string, string>> = directory;
const abbreviations: Record<string, string> = {
  gen: 'general', gov: 'governor', sta: 'santa', sto: 'santo',
};
const aliases: Record<string, string> = {
  ncr: 'metro manila',
  'national capital region': 'metro manila',
  'compostela valley': 'davao de oro',
  'north cotabato': 'cotabato',
  'western samar': 'samar',
  'trece martirez': 'trece martires',
};

function normalize(location: string) {
  const key = location.toLowerCase()
    .replace(/\s*\([^)]*\)/g, '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/^(?:province|city|municipality) of |^(?:barangay|brgy|bgy) /, '')
    .replace(/ city$/, '')
    .replace(/\b(?:gen|gov|sta|sto)\b/g, (word) => abbreviations[word]);
  return aliases[key] ?? key;
}

export function findPhilippinePostalCode({ province, city, barangay }: {
  province: string;
  city: string;
  barangay: string;
}): string | undefined {
  if (!province || !city) return undefined;
  const area = postalCodes[normalize(province)];
  const cityKey = normalize(city);
  return area?.[cityKey + '/' + normalize(barangay)] ?? area?.[cityKey];
}
