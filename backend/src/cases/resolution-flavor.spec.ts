import {
  resolutionVictoryText,
  resolutionFirstStrikeText,
  resolutionFinalFailureText,
} from './resolution-flavor';

function withRandom<T>(value: number, fn: () => T): T {
  const spy = jest.spyOn(Math, 'random').mockReturnValue(value);
  try {
    return fn();
  } finally {
    spy.mockRestore();
  }
}

describe('resolutionVictoryText', () => {
  it('returns the first victory line, with the witness name interpolated, when the pick lands on index 0', () => {
    const result = withRandom(0, () => resolutionVictoryText('Aiko'));
    expect(result).toBe(
      "MC8PD FIELD REPORT — CASE CLOSED, SOLVED.\n\nCross-reference confirmed: Aiko's account did not hold under scrutiny. Charges filed. Commendation logged to your record.",
    );
  });

  it('returns the second victory line when the pick lands on index 1', () => {
    const result = withRandom(1.5 / 3, () => resolutionVictoryText('Ben'));
    expect(result).toBe(
      'TRANSMISSION FROM MC8PD CENTRAL — VERDICT: CORRECT.\n\nBen broke under a second round of questioning within the hour. The discrepancy you flagged was the thread that unraveled it. Good work, detective.',
    );
  });

  it('returns the third victory line when the pick lands on index 2', () => {
    const result = withRandom(2.5 / 3, () => resolutionVictoryText('Carla'));
    expect(result).toBe(
      "MC8PD CENTRAL — CASE STATUS: SOLVED.\n\nInterrogation of Carla corroborated your accusation in full. The file is closed and your clearance stands unblemished.",
    );
  });
});

describe('resolutionFirstStrikeText', () => {
  it('returns the first strike line when the pick lands on index 0', () => {
    const result = withRandom(0, () => resolutionFirstStrikeText('Aiko'));
    expect(result).toBe(
      'MC8PD FIELD REPORT — ACCUSATION REJECTED.\n\nAiko was brought in and cleared. Conduct of this nature has repercussions, detective — accusing a citizen without airtight grounds is not a formality. You are being given one more chance to review the file before a second attempt is logged.',
    );
  });

  it('returns the second strike line when the pick lands on index 1', () => {
    const result = withRandom(0.75, () => resolutionFirstStrikeText('Ben'));
    expect(result).toBe(
      "TRANSMISSION FROM MC8PD CENTRAL — VERDICT: INCORRECT.\n\nBen's statement checked out under interrogation. This is now on record. MC8PD does not take repeated false accusations lightly. Review the evidence again before you commit to a second name.",
    );
  });
});

describe('resolutionFinalFailureText', () => {
  it('interpolates both the wrongly accused witness and the actual culprit into the only failure line', () => {
    const result = resolutionFinalFailureText('Aiko', 'Ben');
    expect(result).toBe(
      'MC8PD CENTRAL — CASE STATUS: FAILED.\n\nTwo accusations, two citizens cleared — including Aiko, again. This is inadmissible conduct and it will remain on your file permanently. The case has been reassigned to another agent effective immediately. Investigation costs incurred to date will not be reimbursed.\n\nFor the record: the account that should have been flagged belonged to Ben.',
    );
  });
});
