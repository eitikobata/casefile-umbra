// 30 prebuilt Gemini TTS voices, grouped by gender so we can pick a fitting
// one per witness without an extra API call - this is picked locally from a
// static list, not asked to the model, so it costs zero tokens.

export const FEMALE_VOICES = [
  'Achernar',
  'Aoede',
  'Autonoe',
  'Callirrhoe',
  'Despina',
  'Erinome',
  'Gacrux',
  'Kore',
  'Laomedeia',
  'Leda',
  'Pulcherrima',
  'Sulafat',
  'Vindemiatrix',
  'Zephyr',
];

export const MALE_VOICES = [
  'Achird',
  'Algenib',
  'Algieba',
  'Alnilam',
  'Charon',
  'Enceladus',
  'Fenrir',
  'Iapetus',
  'Orus',
  'Puck',
  'Rasalgethi',
  'Sadachbia',
  'Sadaltager',
  'Schedar',
  'Umbriel',
  'Zubenelgenubi',
];

export type WitnessGender = 'female' | 'male';

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function pickVoiceForGender(gender: WitnessGender): string {
  return gender === 'female' ? pick(FEMALE_VOICES) : pick(MALE_VOICES);
}

export function pickRandomVoice(): string {
  return pick([...FEMALE_VOICES, ...MALE_VOICES]);
}
