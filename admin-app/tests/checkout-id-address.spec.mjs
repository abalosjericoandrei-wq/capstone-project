import assert from 'node:assert/strict';
import test from 'node:test';
import { findPhilippinePostalCode } from '../data/philippine-postal-code.ts';
import { mergeCheckoutIdAddress, resolveCheckoutIdAddress } from '../data/commerce/checkout-id-address.ts';

const locations = {
  provinces: async () => [
    { code: '042100000', name: 'Cavite' },
    { code: '043400000', name: 'Laguna' },
    { code: '130000000', name: 'Metro Manila (NCR)' },
  ],
  cities: async (province) => {
    if (province === '130000000') return [{ code: '137404000', name: 'Quezon City' }];
    assert.equal(province, '042100000');
    return [{ code: '042106000', name: 'City of Dasmariñas' }];
  },
  barangays: async (city) => {
    if (city === '137404000') return [{ code: '137404001', name: 'Barangay 1 (Pob.)' }];
    assert.equal(city, '042106000');
    return [{ code: '042106058', name: 'Salawag' }];
  },
};
const blank = { addressLine1: '', province: '', city: '', barangay: '', postalCode: '' };
const caviteId = [
  'SAMPLE ID',
  'ADDRESS: 123 Phase 2 Mabini St.',
  'Brgy. Salawag, Dasmarinas City, Cavite',
  'Date of Birth: TEST',
].join('\n');

test('matches an ID address to the Philippine location hierarchy and excludes other ID fields', async () => {
  assert.deepEqual(await resolveCheckoutIdAddress(caviteId, locations), {
    addressLine1: '123 Phase 2 Mabini St.',
    province: 'Cavite',
    provinceCode: '042100000',
    city: 'City of Dasmariñas',
    cityCode: '042106000',
    barangay: 'Salawag',
    barangayCode: '042106058',
  });
});

test('handles NCR and numbered barangays without confusing them with street numbers', async () => {
  const scanned = await resolveCheckoutIdAddress('ADDRESS: 1 Example St., Brgy. 1, Quezon City, NCR', locations);
  assert.equal(scanned.addressLine1, '1 Example St.');
  assert.equal(scanned.provinceCode, '130000000');
  assert.equal(scanned.barangayCode, '137404001');
});

test('applies scanned values and keeps fields absent from the scan', async () => {
  const scan = await resolveCheckoutIdAddress(caviteId, locations);
  const edited = { ...blank, addressLine1: '999 Manual Street', postalCode: '4114' };
  const merged = mergeCheckoutIdAddress(edited, scan);
  assert.equal(merged.addressLine1, scan.addressLine1);
  assert.equal(merged.postalCode, edited.postalCode);
  assert.equal(merged.barangayCode, scan.barangayCode);

  const differentProvince = { ...blank, province: 'Laguna', provinceCode: '043400000' };
  assert.deepEqual(mergeCheckoutIdAddress(differentProvince, scan), { ...blank, ...scan, postalCode: '4114' });
});

test('leaves manual entry available for unreadable or ambiguous scans', async () => {
  assert.equal(await resolveCheckoutIdAddress('NAME: SAMPLE\nDATE OF BIRTH: SAMPLE', locations), null);
  assert.equal(await resolveCheckoutIdAddress('ADDRESS: Example St., Cavite or Laguna', locations), null);
});

const formats = {
  ...locations,
  cities: async (province) => province === '042100000' ? [
    { code: '042108000', name: 'City of General Trias' },
    { code: '042117000', name: 'Tanza' },
    { code: '042112000', name: 'Naic' },
  ] : locations.cities(province),
  barangays: async () => [{ code: '042108001', name: 'San Juan' }],
  municipalities: async () => [{ code: '042117000', name: 'Tanza', provinceCode: '042100000' }],
};

test('reads PhilSys front and back address layouts, with or without a label', async () => {
  const front = await resolveCheckoutIdAddress('TIRAHAN / ADDRESS\nBLOCK 7 LOT 12 PHASE 2\nBARANGAY SAN JUAN, GENERAL TRIAS, CAVITE 4107', formats);
  assert.equal(front.addressLine1, 'BLOCK 7 LOT 12 PHASE 2');
  assert.equal(front.postalCode, '4107');

  const back = await resolveCheckoutIdAddress('PHILIPPINE IDENTIFICATION CARD\n45 Amaya Village\nSan Juan\nNAIC CAVITE\nDATE ISSUED: SAMPLE', formats);
  assert.equal(back.addressLine1, '45 Amaya Village');
  assert.equal(back.barangay, 'San Juan');
  assert.equal(back.city, 'Naic');
});

test('reads wrapped driver’s license addresses and ZIP codes before the province', async () => {
  const scanned = await resolveCheckoutIdAddress('DRIVER LICENSE\nBLK 1 LOT 9 PH 2 RIZAL ST.\nBRGY SAN JUAN\nGEN. TRIAS 4107 CAVITE\nEXPIRATION DATE: SAMPLE', formats);
  assert.equal(scanned.addressLine1, 'BLK 1 LOT 9 PH 2 RIZAL ST.');
  assert.equal(scanned.city, 'City of General Trias');
  assert.equal(scanned.postalCode, '4107');
});

test('reads UMID street lines and Postal ID addresses that omit the province', async () => {
  const umid = await resolveCheckoutIdAddress('UNIFIED MULTI-PURPOSE ID\n44 Mabini Extension\nSAN JUAN\nNAIC CAVITE', formats);
  assert.equal(umid.addressLine1, '44 Mabini Extension');
  assert.equal(umid.barangay, 'San Juan');

  const postal = await resolveCheckoutIdAddress('POSTAL ID\nPUROK 4, SAN JUAN, TANZA\n4108', formats);
  assert.equal(postal.province, 'Cavite');
  assert.equal(postal.city, 'Tanza');
  assert.equal(postal.postalCode, '4108');
  assert.equal(mergeCheckoutIdAddress(blank, postal).postalCode, '4108');
  assert.equal(mergeCheckoutIdAddress({ ...blank, postalCode: '9999' }, postal).postalCode, '4108');
});

test('a ZIP code by itself does not establish a delivery address', async () => {
  assert.equal(await resolveCheckoutIdAddress('POSTAL IDENTIFICATION CARD\n4108', formats), null);
});

test('ignores street casing and whitespace differences and clears child regions that no longer match', async () => {
  const scan = await resolveCheckoutIdAddress(caviteId, locations);
  const current = { ...blank, ...scan, postalCode: '4114', addressLine1: '  ' + scan.addressLine1.toUpperCase() + '  ' };
  assert.deepEqual(mergeCheckoutIdAddress(current, scan), current);

  const partial = { ...scan, province: 'Laguna', provinceCode: '043400000', city: '', cityCode: '', barangay: '', barangayCode: '' };
  const updated = mergeCheckoutIdAddress(current, partial);
  assert.equal(updated.province, 'Laguna');
  assert.equal(updated.cityCode, '');
  assert.equal(updated.barangayCode, '');
});

test('resolves Cavite ZIPs and district codes without matching districts in the wrong city', () => {
  const expected = {
    Tanza: '4108', 'Trece Martires City': '4109', 'City of General Trias': '4107',
    Naic: '4110', Indang: '4122', 'City of Dasmariñas': '4114', Imus: '4103', Bacoor: '4102',
  };
  for (const [city, zip] of Object.entries(expected)) {
    assert.equal(findPhilippinePostalCode({ province: 'Cavite', city, barangay: '' }), zip);
  }
  assert.equal(findPhilippinePostalCode({ province: 'Cavite', city: 'City of Bacoor', barangay: 'Molino III' }), '4135');
  assert.equal(findPhilippinePostalCode({ province: 'Cavite', city: 'Imus', barangay: 'Molino III' }), '4103');
  assert.equal(findPhilippinePostalCode({ province: 'Metro Manila (NCR)', city: 'Quezon City', barangay: 'Diliman' }), '1101');
  assert.equal(findPhilippinePostalCode({ province: 'Cebu', city: 'City of Cebu', barangay: '' }), '6000');
  assert.equal(findPhilippinePostalCode({ province: 'Laguna', city: 'Tanza', barangay: '' }), undefined);
});

test('fills or corrects the ZIP even when a scan leaves the city unchanged, and preserves an explicit ZIP', async () => {
  const scanned = await resolveCheckoutIdAddress(caviteId, locations);
  for (const postalCode of ['', '4108']) {
    const current = { ...blank, ...scanned, postalCode };
    assert.equal(mergeCheckoutIdAddress(current, scanned).postalCode, '4114');
    assert.equal(mergeCheckoutIdAddress(current, { ...scanned, postalCode: '4115' }).postalCode, '4115');
  }
});

test('resolves current municipality names and postal areas across the Philippines', () => {
  const fixtures = [
    ['Batanes', 'Itbayat', '', '3905'],
    ['Nueva Ecija', 'Science City of Munoz', '', '3119'],
    ['Palawan', 'Bataraza', '', '5306'],
    ['Iloilo', 'City of Iloilo', '', '5000'],
    ['Cebu', 'San Remigio', '', '6011'],
    ['Samar', 'Paranas', '', '6703'],
    ['Zamboanga del Sur', 'Sominot', '', '7022'],
    ['Basilan', 'City of Isabela', '', '7300'],
    ['Maguindanao', 'City of Cotabato', '', '9600'],
    ['Maguindanao', 'Pagalungan', '', '9610'],
    ['Maguindanao del Sur', 'Pagalungan', '', '9610'],
    ['Maguindanao del Norte', 'Talitay', '', '9637'],
    ['Sulu', 'Banguingui', '', '7406'],
    ['Tawi-Tawi', 'Turtle Islands', '', '7507'],
    ['Metro Manila (NCR)', 'City of Manila', 'Pandacan', '1011'],
  ];
  for (const [province, city, barangay, zip] of fixtures) {
    assert.equal(findPhilippinePostalCode({ province, city, barangay }), zip, province + '/' + city);
  }
  assert.equal(findPhilippinePostalCode({
    province: 'Metro Manila (NCR)', city: 'City of Manila', barangay: '',
  }), undefined);
});
