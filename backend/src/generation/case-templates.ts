// Template pools - the "deterministic" part of the hybrid generator.
// The narrative is Gemini's job; the skeleton (who/where/what) comes from here.

import type { WitnessGender } from '../gemini/voices';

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

// Gender tagged so the generator can pick a fitting Gemini TTS voice per
// witness without an extra API call - see gemini/voices.ts.
const FEMALE_FIRST_NAMES = ['Mara', 'Ines', 'Nadia', 'Selin', 'Amara', 'Yuki'];
const MALE_FIRST_NAMES = ['Deion', 'Yusuf', 'Tobias', 'Renji', 'Corvin', 'Amos'];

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

function randomWitnessName(): { name: string; gender: WitnessGender } {
  const gender: WitnessGender = Math.random() < 0.5 ? 'female' : 'male';
  const first = pick(gender === 'female' ? FEMALE_FIRST_NAMES : MALE_FIRST_NAMES);
  return { name: `${first} ${pick(LAST_NAMES)}`, gender };
}

export interface CaseSkeleton {
  sector: string;
  crimeType: string;
  witnesses: { name: string; role: string; gender: WitnessGender }[];
}

/** Rolls the case skeleton: sector, crime type, and 3 witnesses with unique names/roles. */
export function generateCaseSkeleton(): CaseSkeleton {
  const sector = pick(SECTORS);
  const crimeType = pick(CRIME_TYPES);

  const usedRoles = new Set<string>();
  const witnesses: { name: string; role: string; gender: WitnessGender }[] = [];
  while (witnesses.length < 3) {
    const role = pick(WITNESS_ROLES);
    if (usedRoles.has(role)) continue;
    usedRoles.add(role);
    const { name, gender } = randomWitnessName();
    witnesses.push({ name, role, gender });
  }

  return { sector, crimeType, witnesses };
}
