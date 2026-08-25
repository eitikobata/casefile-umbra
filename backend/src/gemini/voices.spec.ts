import { pickRandomVoice, pickVoiceForGender } from './voices';

// Hardcoded on purpose, copied once from voices.ts - do NOT import
// FEMALE_VOICES/MALE_VOICES here to build the expected values. If the
// "expected" side of an assertion comes from the same module Stryker is
// mutating, a mutant that corrupts an array entry corrupts both the
// production code's output AND the test's expectation identically, and the
// assertion passes either way. This list is the independent oracle.
const EXPECTED_FEMALE = [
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

const EXPECTED_MALE = [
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

function withRandom<T>(value: number, fn: () => T): T {
  const spy = jest.spyOn(Math, 'random').mockReturnValue(value);
  try {
    return fn();
  } finally {
    spy.mockRestore();
  }
}

describe('pickVoiceForGender - female', () => {
  it.each(EXPECTED_FEMALE.map((voice, index) => [index, voice] as const))(
    'picks %s at index %i exactly',
    (index, voice) => {
      const result = withRandom((index + 0.5) / EXPECTED_FEMALE.length, () => pickVoiceForGender('female'));
      expect(result).toBe(voice);
    },
  );

  it('only ever returns a name from the female list, never a male one', () => {
    const result = withRandom(0.999, () => pickVoiceForGender('female'));
    expect(EXPECTED_MALE).not.toContain(result);
  });
});

describe('pickVoiceForGender - male', () => {
  it.each(EXPECTED_MALE.map((voice, index) => [index, voice] as const))(
    'picks %s at index %i exactly',
    (index, voice) => {
      const result = withRandom((index + 0.5) / EXPECTED_MALE.length, () => pickVoiceForGender('male'));
      expect(result).toBe(voice);
    },
  );

  it('only ever returns a name from the male list, never a female one', () => {
    const result = withRandom(0.001, () => pickVoiceForGender('male'));
    expect(EXPECTED_FEMALE).not.toContain(result);
  });
});

describe('pickRandomVoice', () => {
  const combined = [...EXPECTED_FEMALE, ...EXPECTED_MALE];

  it.each(combined.map((voice, index) => [index, voice] as const))(
    'picks %s at combined index %i exactly, covering the female/male boundary and both full ranges',
    (index, voice) => {
      const result = withRandom((index + 0.5) / combined.length, () => pickRandomVoice());
      expect(result).toBe(voice);
    },
  );
});
