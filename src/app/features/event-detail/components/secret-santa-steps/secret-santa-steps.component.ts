import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { OrgIconComponent } from '../../../../shared/ui';

export type SecretSantaStepState = 'done' | 'current' | 'pending';

export interface SecretSantaStep {
  readonly label: string;
  readonly date: string;
  readonly state: SecretSantaStepState;
}

/** "24/12" in Brasília time; empty for no date. */
export function secretSantaDayMonth(value: string | Date | null | undefined): string {
  const date = value instanceof Date ? value : new Date(value ?? '');
  return isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        timeZone: 'America/Sao_Paulo',
      });
}

/**
 * Where the amigo oculto stands, the same for the guest and for who organizes: the sign-ups (until
 * the eve of the draw day, or the day it was drawn), the draw, and the swap when its day was set.
 */
export function secretSantaSteps(settings: {
  readonly signUpsOpen: boolean;
  readonly drawDate: string | null;
  readonly drawnAt: string | null;
  readonly swapDate: string | null;
}): SecretSantaStep[] {
  const { drawDate, drawnAt, swapDate } = settings;
  // The sign-ups close when the draw day starts: the last day is the one before.
  const lastSignUpDay = drawDate ? new Date(`${drawDate}T12:00:00-03:00`) : null;
  lastSignUpDay?.setDate(lastSignUpDay.getDate() - 1);
  const swap = swapDate ? `${swapDate}T12:00:00-03:00` : null;
  const swapped = !!swap && new Date(`${swapDate}T23:59:59-03:00`).getTime() < Date.now();
  const drawn = !!drawnAt;
  const states: [SecretSantaStepState, SecretSantaStepState, SecretSantaStepState] = swapped
    ? ['done', 'done', 'done']
    : drawn
      ? ['done', 'done', 'current']
      : settings.signUpsOpen
        ? ['current', 'pending', 'pending']
        : ['done', 'current', 'pending'];
  const steps: SecretSantaStep[] = [
    {
      label: 'Inscrições',
      // Drawn: the sign-ups closed at the draw, whatever day had been planned.
      date: drawn
        ? `até ${secretSantaDayMonth(drawnAt)}`
        : lastSignUpDay
          ? `até ${secretSantaDayMonth(lastSignUpDay)}`
          : settings.signUpsOpen
            ? 'abertas'
            : 'encerradas',
      state: states[0],
    },
    {
      label: 'Sorteio',
      date: drawn
        ? secretSantaDayMonth(drawnAt)
        : drawDate
          ? secretSantaDayMonth(`${drawDate}T12:00:00-03:00`)
          : 'a definir',
      state: states[1],
    },
  ];
  // The swap only when its day was set.
  return swap
    ? [...steps, { label: 'Troca', date: secretSantaDayMonth(swap), state: states[2] }]
    : steps;
}

/**
 * The amigo oculto's steps on a line: a mark each (a green check once done, a ringed dot for the
 * current one), with its name and day under it, across the whole width it is given.
 */
@Component({
  selector: 'app-secret-santa-steps',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OrgIconComponent],
  templateUrl: './secret-santa-steps.component.html',
  styleUrl: './secret-santa-steps.component.scss',
})
export class SecretSantaStepsComponent {
  public readonly steps = input.required<readonly SecretSantaStep[]>();
}
