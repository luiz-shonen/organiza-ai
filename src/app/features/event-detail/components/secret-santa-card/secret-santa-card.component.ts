import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import {
  SECRET_SANTA_MIN_PARTICIPANTS,
  type SecretSantaDuplicate,
  type SecretSantaParticipant,
} from '../../../../core/models';
import { secretSantaDrawDeadline } from '../../../../core/utils';
import {
  SecretSantaStepsComponent,
  secretSantaSteps,
} from '../secret-santa-steps/secret-santa-steps.component';
import {
  SECRET_SANTA_REVEAL_BANNER,
  SecretSantaBannerComponent,
} from '../secret-santa-banner/secret-santa-banner.component';
import {
  OrgBadgeComponent,
  OrgBannerComponent,
  OrgButtonComponent,
  OrgCardHeaderComponent,
  OrgSurfaceComponent,
  OrgToggleComponent,
} from '../../../../shared/ui';

/** One participant's secret link, ready to send. */
export interface SecretSantaShareLink {
  readonly participantId: string;
  readonly name: string;
  readonly phone: string;
  readonly url: string;
  /** When the person first opened the link; null while not opened yet. */
  readonly openedAt: string | null;
  /** The person has an account and was also told in the app. */
  readonly notifiedInApp?: boolean;
  /** The organizer's own link: they open it here, with no need to send it to themself. */
  readonly self?: boolean;
  /** The link's token, to mark it sent. */
  readonly token?: string;
  /** When the organizer sent it by WhatsApp; null or missing while not sent. */
  readonly sentAt?: string | null;
}

/** "Abriu em 16/11, às 20:49" or "Ainda não abriu". */
export function linkStatus(openedAt: string | null): string {
  const date = new Date(openedAt ?? '');
  if (!openedAt || isNaN(date.getTime())) return 'Ainda não abriu';
  const day = date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  const time = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `Abriu em ${day}, às ${time}`;
}

/**
 * "Amigo oculto" on the event page, for the organizers. The owner draws (and draws again),
 * then sends each participant their secret link by WhatsApp or copies it. Nobody sees who
 * drew whom here: each pair only exists behind its link.
 */
@Component({
  selector: 'app-secret-santa-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SecretSantaStepsComponent,
    SecretSantaBannerComponent,
    OrgBadgeComponent,
    OrgBannerComponent,
    OrgButtonComponent,
    OrgCardHeaderComponent,
    OrgSurfaceComponent,
    OrgToggleComponent,
  ],
  templateUrl: './secret-santa-card.component.html',
  styleUrl: './secret-santa-card.component.scss',
})
export class SecretSantaCardComponent {
  public readonly participants = input<readonly SecretSantaParticipant[]>([]);
  /** Only the owner draws and sends the links. */
  public readonly isOwner = input(false);
  /** The event is cancelled: the card only shows where things stand, with no action. */
  public readonly locked = input(false);
  /** The organizer's description: gift value, rules, when gifts are swapped. */
  public readonly rules = input<string | null>(null);
  /** When the latest draw happened (ISO); null before the first one. */
  public readonly drawnAt = input<string | null>(null);
  /** Cancelled ("Cancelar amigo oculto"): only the status and "Reabrir amigo oculto" remain. */
  public readonly cancelledAt = input<string | null>(null);
  /** The swap's day (`YYYY-MM-DD`), optional: the last of the steps. */
  public readonly swapDate = input<string | null>(null);
  /** Guests may still join or leave on their own (open, not drawn, the draw day not come). */
  public readonly signUpsOpen = input(false);
  /** Where it stands, as the guests see it: sign-ups, the draw, the swap. */
  protected readonly steps = computed(() =>
    secretSantaSteps({
      signUpsOpen: this.signUpsOpen(),
      drawDate: this.drawDate(),
      drawnAt: this.drawnAt(),
      swapDate: this.swapDate(),
    }),
  );
  /** "Reabrir amigo oculto": open again, then its settings in the editor. */
  public readonly reopen = output<void>();
  /**
   * The person also takes part and has their link in a notice: "Seu amigo oculto chegou!" with
   * "Ver", as the guests see it (a collaborator cannot read the draw's links).
   */
  public readonly canReveal = input(false);
  public readonly openReveal = output<void>();
  protected readonly revealBanner = SECRET_SANTA_REVEAL_BANNER;
  public readonly reopening = input(false);
  public readonly links = input<readonly SecretSantaShareLink[]>([]);
  /** Someone was added or removed after the draw. */
  public readonly outdated = input(false);
  public readonly drawing = input(false);
  /** The draw day chosen for the event (`YYYY-MM-DD`): drawing waits for it. */
  public readonly drawDate = input<string | null>(null);
  public readonly draw = output<void>();
  /** "Cancelar amigo oculto": the draw is undone and the amigo oculto turned off (the page asks first). */
  public readonly cancelDraw = output<void>();
  public readonly editParticipants = output<void>();
  /** "Participantes" opens the editor, which is closed once the event has happened. */
  public readonly canEditParticipants = input(true);
  /** Guests may still put themselves in the draw from the invite. */
  public readonly selfJoinOpen = input(true);
  public readonly selfJoinChange = output<boolean>();
  /** Possibly the same person twice (same name): the organizer decides. */
  public readonly duplicates = input<readonly SecretSantaDuplicate[]>([]);
  /** "Juntar": the two entries become one. */
  public readonly merge = output<SecretSantaDuplicate>();
  /** "São pessoas diferentes": the pair is no longer pointed out. */
  public readonly distinct = output<SecretSantaDuplicate>();
  /** The entry being merged or marked, while it saves. */
  public readonly busyDuplicateId = input<string | null>(null);

  protected readonly openedCount = computed(() => this.links().filter((l) => l.openedAt).length);
  protected readonly canDraw = computed(
    () => this.participants().length >= SECRET_SANTA_MIN_PARTICIPANTS,
  );
  /** "20 de dezembro" while the draw day has not come; '' once drawing is allowed. */
  /** The draw day came: the sign-ups closed by themselves, whatever the switch said. */
  protected readonly drawDayReached = computed(() => {
    const day = secretSantaDrawDeadline(this.drawDate());
    return !!day && Date.now() >= day.getTime();
  });
  protected readonly drawOpensLabel = computed(() => {
    const opens = secretSantaDrawDeadline(this.drawDate());
    if (!opens || Date.now() >= opens.getTime()) return '';
    return opens.toLocaleDateString('pt-BR', {
      day: 'numeric',
      month: 'long',
      timeZone: 'America/Sao_Paulo',
    });
  });

  /** "Possível repetido", with each one's phone, so the organizer sees what differs. */
  protected duplicateMessage(pair: SecretSantaDuplicate): string {
    const who = (p: SecretSantaParticipant, how: string) =>
      `${p.name} (${how}${p.phone ? ', ' + p.phone : ''})`;
    return (
      `Possível repetido: ${who(pair.drop, 'adicionado à mão')} e ` +
      `${who(pair.keep, 'entrou pelo convite')}. Se for a mesma pessoa, junte as duas.`
    );
  }

  /** Everyone in the draw (who joined from the invitation plus who was added by hand): the tag. */
  protected readonly countLabel = computed(() => {
    const count = this.participants().length;
    return count === 1 ? '1 no sorteio' : `${count} no sorteio`;
  });
  /** Under the title: how many of them joined from the invite themselves. */
  protected readonly subheading = computed(() => {
    if (!this.participants().length) return 'Ninguém no sorteio ainda';
    const joined = this.participants().filter((p) => p.joinedBy).length;
    if (!joined) return 'Ninguém entrou pelo convite ainda';
    return joined === 1 ? '1 entrou pelo convite' : `${joined} entraram pelo convite`;
  });
  protected readonly joinedCount = computed(() => this.participants().length);
  protected readonly cancelledLabel = computed(() => {
    const date = new Date(this.cancelledAt() ?? '');
    if (isNaN(date.getTime())) return 'Amigo oculto cancelado.';
    const day = date.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
    return `Amigo oculto cancelado em ${day}. Quem participa e as ideias de presente estão guardados.`;
  });
}
