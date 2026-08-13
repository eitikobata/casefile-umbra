// Template pools - the "deterministic" part of the hybrid generator.
// The narrative is Gemini's job; the skeleton (who/where/what) comes from here.

export const SECTORS = [
  'Sector 7 - Industrial District',
  'Sector 12 - Harbor Zone',
  'Sector 3 - Upper Ward',
  'Sector 19 - Underground Market',
  'Sector 5 - Residential Ring',
  'Sector 21 - Rail Terminal',
];

export const CRIME_TYPES = [
  'aggravated theft',
  'equipment sabotage',
  'trespassing',
  'smuggling',
  'public assault',
  'document fraud',
];

export const WITNESS_ROLES = [
  'shopkeeper',
  'night guard',
  'neighbor',
  'delivery worker',
  'shift worker',
  'passerby',
];

const FIRST_NAMES = [
  'Mara',
  'Deion',
  'Yusuf',
  'Ines',
  'Tobias',
  'Nadia',
  'Renji',
  'Corvin',
  'Selin',
  'Amos',
];

const LAST_NAMES = [
  'Voss',
  'Kade',
  'Renner',
  'Okafor',
  'Lindqvist',
  'Marsh',
  'Duarte',
  'Kessler',
];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randomName(): string {
  return `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`;
}

export interface CaseSkeleton {
  sector: string;
  crimeType: string;
  witnesses: { name: string; role: string }[];
}

/** Rolls the case skeleton: sector, crime type, and 3 witnesses with unique names/roles. */
export function generateCaseSkeleton(): CaseSkeleton {
  const sector = pick(SECTORS);
  const crimeType = pick(CRIME_TYPES);

  const usedRoles = new Set<string>();
  const witnesses: { name: string; role: string }[] = [];
  while (witnesses.length < 3) {
    const role = pick(WITNESS_ROLES);
    if (usedRoles.has(role)) continue;
    usedRoles.add(role);
    witnesses.push({ name: randomName(), role });
  }

  return { sector, crimeType, witnesses };
}
