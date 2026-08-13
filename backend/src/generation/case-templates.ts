// Pools de template - parte "deterministica" do gerador hibrido.
// A narrativa fica por conta do Gemini, mas o esqueleto (quem/onde/o que) sai daqui.

export const SECTORS = [
  'Setor 7 - Distrito Industrial',
  'Setor 12 - Zona Portuaria',
  'Setor 3 - Bairro Alto',
  'Setor 19 - Mercado Subterraneo',
  'Setor 5 - Anel Residencial',
  'Setor 21 - Terminal de Trens',
];

export const CRIME_TYPES = [
  'furto qualificado',
  'sabotagem de equipamento',
  'invasao de propriedade',
  'contrabando',
  'agressao em via publica',
  'fraude documental',
];

export const WITNESS_ROLES = [
  'lojista',
  'segurança noturno',
  'vizinho',
  'entregador',
  'operário de turno',
  'passante',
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

/** Sorteia o esqueleto do caso: setor, tipo de crime e 3 testemunhas com nomes/papeis unicos. */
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
