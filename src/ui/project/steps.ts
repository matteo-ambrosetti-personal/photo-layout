/** The four steps of an album, in the order a first-time user goes through them. */
export type Step = 'photos' | 'book' | 'layout' | 'print';

export const STEPS: { id: Step; label: string }[] = [
  { id: 'photos', label: 'Photos' },
  { id: 'book', label: 'Book' },
  { id: 'layout', label: 'Layout' },
  { id: 'print', label: 'Print & make' },
];

export function isStep(s: string | undefined): s is Step {
  return s === 'photos' || s === 'book' || s === 'layout' || s === 'print';
}

export function stepPath(projectId: string, step: Step): string {
  return `/p/${projectId}/${step}`;
}
