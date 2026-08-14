// Hand-written flavor text for the case resolution game. No Gemini call here
// on purpose - this is the most dramatic beat in the flow, and depending on
// an API that's already shown itself to be flaky on the free tier isn't
// worth the risk right at the payoff moment.

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

const VICTORY_LINES = [
  (witness: string) =>
    `MC8PD FIELD REPORT — CASE CLOSED, SOLVED.\n\nCross-reference confirmed: ${witness}'s account did not hold under scrutiny. Charges filed. Commendation logged to your record.`,
  (witness: string) =>
    `TRANSMISSION FROM MC8PD CENTRAL — VERDICT: CORRECT.\n\n${witness} broke under a second round of questioning within the hour. The discrepancy you flagged was the thread that unraveled it. Good work, detective.`,
  (witness: string) =>
    `MC8PD CENTRAL — CASE STATUS: SOLVED.\n\nInterrogation of ${witness} corroborated your accusation in full. The file is closed and your clearance stands unblemished.`,
];

const FIRST_STRIKE_LINES = [
  (witness: string) =>
    `MC8PD FIELD REPORT — ACCUSATION REJECTED.\n\n${witness} was brought in and cleared. Conduct of this nature has repercussions, detective — accusing a citizen without airtight grounds is not a formality. You are being given one more chance to review the file before a second attempt is logged.`,
  (witness: string) =>
    `TRANSMISSION FROM MC8PD CENTRAL — VERDICT: INCORRECT.\n\n${witness}'s statement checked out under interrogation. This is now on record. MC8PD does not take repeated false accusations lightly. Review the evidence again before you commit to a second name.`,
];

const FINAL_FAILURE_LINES = [
  (witness: string, correctWitness: string) =>
    `MC8PD CENTRAL — CASE STATUS: FAILED.\n\nTwo accusations, two citizens cleared — including ${witness}, again. This is inadmissible conduct and it will remain on your file permanently. The case has been reassigned to another agent effective immediately. Investigation costs incurred to date will not be reimbursed.\n\nFor the record: the account that should have been flagged belonged to ${correctWitness}.`,
];

export function resolutionVictoryText(witnessName: string): string {
  return pick(VICTORY_LINES)(witnessName);
}

export function resolutionFirstStrikeText(witnessName: string): string {
  return pick(FIRST_STRIKE_LINES)(witnessName);
}

export function resolutionFinalFailureText(wrongWitnessName: string, correctWitnessName: string): string {
  return pick(FINAL_FAILURE_LINES)(wrongWitnessName, correctWitnessName);
}
