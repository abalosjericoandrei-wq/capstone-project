import { findPhilippinePostalCode } from '../philippine-postal-code.ts';
import type { PhilippineAddressValues } from '@/components/admin/commerce/PhilippineAddressFields';

type Location = { code: string; name: string };
type LocationLists = {
  provinces: () => Promise<Location[]>;
  cities: (provinceCode: string) => Promise<Location[]>;
  barangays: (cityCode: string) => Promise<Location[]>;
  municipalities?: () => Promise<(Location & { provinceCode: string })[]>;
};

const addressLabel = /^(?:(?:permanent|residential|current|present|home|complete|mailing)\s+)?(?:address|tirahan)\b(?:[\s/.-]*(?:address|tirahan)\b)?[\s:.-]*/i;
const otherIdField = /\b(?:date of birth|birth date|petsa ng kapanganakan|place of birth|blood type|nationality|restriction codes?|signature|license no\.?|licence no\.?|id number|valid until|last name|first name|middle name|expiration date|expiry date|date issued|philippine identification card)\b/i;
const streetClue = /\b(?:phase|ph|blk|block|lot|sitio|purok|st|street|ave|avenue|rd|road|subd|subdivision|village)\b/i;
const barangayClue = /\b(?:brgy|bgy|barangay)\b/i;
const houseNumber = /^(?:#\s*|no\.?\s+)?\d{1,5}[a-z]?(?:[-/]\d+)?\s+\p{L}/iu;
const postalCode = /\b[1-9]\d{3}\b(?=[\s,.-]*(?:PH(?:ILIPPINES)?|PILIPINAS)?[\s,.-]*$)/i;
const streetSuffix = /^(?:st|street|ave|avenue|rd|road|lane|drive|blvd|highway)$/;
const aliases: Record<string, string> = { gen: 'general', sta: 'santa', sto: 'santo', brgy: 'barangay', bgy: 'barangay' };

function words(text: string) {
  return Array.from(text.matchAll(/[\p{L}\p{N}\p{M}]+/gu), (word) => {
    const value = word[0].normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    return { value: Object.hasOwn(aliases, value) ? aliases[value] : value, index: word.index, end: word.index + word[0].length };
  });
}

function matchLocation<T extends Location>(text: string, options: T[], province = false) {
  const address = words(text);
  const matches: { location: T; index: number; end: number; length: number }[] = [];
  for (const location of options) {
    const simple = location.name.replace(/\s*\([^)]*\)/g, '')
      .replace(/^(?:city|municipality|province) of /i, '').replace(/ (?:city|municipality)$/i, '');
    const names = location.code === '130000000' ? ['Metro Manila', 'NCR', 'National Capital Region'] : [simple];
    if (/^\d+$/.test(simple)) names.push('Barangay ' + simple);
    for (const name of names) {
      const phrase = words(name);
      if (!phrase.length || (phrase.length === 1 && /^\d+$/.test(phrase[0].value))) continue;
      const index = address.findLastIndex((_, start) =>
        phrase.every((word, offset) => address[start + offset]?.value === word.value) &&
        (!province || address[start - 1]?.value !== 'barangay') &&
        !streetSuffix.test(address[start + phrase.length]?.value ?? ''));
      if (index >= 0) matches.push({
        location, index: address[index].index, end: address[index + phrase.length - 1].end, length: phrase.length,
      });
    }
  }
  matches.sort((a, b) => b.length - a.length || b.index - a.index);
  const best = matches[0];
  if (!best || matches.some((match) =>
    match.length === best.length && match.location.code !== best.location.code)) return null;
  return best;
}

function addressBlocks(text: string, provinces: Location[]) {
  const lines = text.slice(0, 12000).normalize('NFKC').split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 70);
  return lines.flatMap((line, index) => {
    const labeled = addressLabel.test(line);
    const provinceOnLine = matchLocation(line, provinces, true);
    if (!labeled && (otherIdField.test(line) || !(
      streetClue.test(line) || barangayClue.test(line) || houseNumber.test(line) ||
      postalCode.test(line) || provinceOnLine
    ))) return [];

    const preceding = lines[index - 1];
    const start = !labeled && provinceOnLine && preceding && !otherIdField.test(preceding)
      ? index - 1 : index;
    const parts = [];
    for (const next of lines.slice(start, index + 5)) {
      const value = next.replace(addressLabel, '');
      const end = value.search(otherIdField);
      parts.push(end < 0 ? value : value.slice(0, end));
      if (end >= 0) break;
    }
    return [{ block: parts.filter(Boolean).join('\n'), labeled }];
  });
}

export async function resolveCheckoutIdAddress(text: string, locations: LocationLists) {
  if (!text.trim()) return null;
  const provinces = await locations.provinces();
  let best: (Partial<PhilippineAddressValues> & Pick<PhilippineAddressValues, 'addressLine1' | 'province' | 'city' | 'barangay'>) | null = null;
  let bestScore = 0;

  for (const { block, labeled } of addressBlocks(text, provinces)) {
    if (!block) continue;
    const provinceMatch = matchLocation(block, provinces, true);
    let province = provinceMatch?.location;
    const withoutProvince = provinceMatch
      ? block.slice(0, provinceMatch.index) + ' '.repeat(provinceMatch.end - provinceMatch.index) + block.slice(provinceMatch.end)
      : block;
    let city = province
      ? matchLocation(withoutProvince, await locations.cities(province.code))
      : null;
    // An unambiguous PSGC city can supply the province when it is omitted.
    // A ZIP alone is useful for autofill, but does not establish a location.
    if (!province && locations.municipalities && (labeled || streetClue.test(block) || barangayClue.test(block) || postalCode.test(block))) {
      const municipality = matchLocation(block, await locations.municipalities());
      if (municipality) {
        const inferredProvince = provinces.find(({ code }) => code === municipality.location.provinceCode);
        if (inferredProvince) {
          province = inferredProvince;
          city = municipality;
        }
      }
    }
    if (!province || (!city && !labeled)) continue;

    const beforeCity = city ? block.slice(0, Math.min(city.index, provinceMatch?.index ?? city.index)) : '';
    const barangay = city
      ? matchLocation(beforeCity, await locations.barangays(city.location.code))
      : null;
    const street = beforeCity.slice(0, barangay?.index ?? beforeCity.length)
      .replace(/\s*(?:brgy\.?|bgy\.?|barangay|city of|municipality of|province of)\s*$/i, '')
      .replace(/\b(?:brgy\.?|bgy\.?|barangay)\b[\s\S]*$/i, '')
      .replace(/[\s,;:-]+$/, '');
    const streetLines = street.split('\n').map((line) => line.trim()).filter(Boolean);
    const firstStreet = streetLines.findIndex((line) => streetClue.test(line) || houseNumber.test(line));
    const addressLine1 = (labeled ? streetLines : firstStreet < 0 ? [] : streetLines.slice(firstStreet))
      .join(' ').replace(/^[\s,;:-]+/, '').slice(0, 200).trim();
    const localityEnd = Math.max(provinceMatch?.end ?? 0, city?.end ?? 0);
    const zip = block.slice(localityEnd).match(postalCode)?.[0] ??
      (city && provinceMatch && city.end < provinceMatch.index
        ? block.slice(city.end, provinceMatch.index).match(postalCode)?.[0] : undefined);
    const score = (labeled ? 1 : 0) + (city ? 4 : 0) + (barangay ? 2 : 0) + (addressLine1 ? 2 : 0) + (zip ? 1 : 0) + 1;
    if (score <= bestScore) continue;

    bestScore = score;
    best = {
      addressLine1, province: province.name, provinceCode: province.code,
      city: city?.location.name ?? '', cityCode: city?.location.code ?? '',
      barangay: barangay?.location.name ?? '', barangayCode: barangay?.location.code ?? '',
      ...(zip ? { postalCode: zip } : {}),
    };
  }
  return best;
}

export function mergeCheckoutIdAddress(
  current: PhilippineAddressValues,
  scanned: NonNullable<Awaited<ReturnType<typeof resolveCheckoutIdAddress>>>,
): PhilippineAddressValues {
  const normalize = (value: string) => value.trim().toLowerCase();
  const next = { ...current };
  const street = scanned.addressLine1?.trim();
  if (street && normalize(street) !== normalize(current.addressLine1)) next.addressLine1 = street;

  let parentChanged = false;
  for (const name of ['province', 'city', 'barangay'] as const) {
    const code = `${name}Code` as const;
    const value = scanned[name]?.trim();
    const scannedCode = scanned[code];
    if (!value || !scannedCode) {
      if (parentChanged) {
        next[name] = '';
        next[code] = '';
      }
      continue;
    }
    if (normalize(value) !== normalize(current[name])) next[name] = value;
    next[code] = scannedCode;
    parentChanged ||= current[code] !== scannedCode && (
      Boolean(current[code]) || normalize(value) !== normalize(current[name])
    );
  }
  const scannedZip = scanned.postalCode?.trim();
  const zip = scannedZip && /^[1-9]\d{3}$/.test(scannedZip)
    ? scannedZip
    : scanned.city ? findPhilippinePostalCode(next) : undefined;
  if (zip) next.postalCode = zip;
  return next;
}
