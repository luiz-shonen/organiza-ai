import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import {
  SECRET_SANTA_DEFAULT_GIFT_OPTIONS,
  type SecretSantaParticipant,
  type SecretSantaParticipantInput,
  type SecretSantaRosterEntry,
} from '../../../../core/models';
import { NgTemplateOutlet } from '@angular/common';
import {
  OrgAvatarComponent,
  OrgBottomSheetComponent,
  OrgButtonComponent,
  OrgCardHeaderComponent,
  OrgExpansionPanelComponent,
  OrgIconButtonComponent,
  OrgIconComponent,
  OrgSurfaceComponent,
  type OrgIconName,
} from '../../../../shared/ui';

/** A roster entry as the page shows it: with the account's photo, when it has one. */
export type SecretSantaRosterRow = SecretSantaRosterEntry & { readonly photoUrl?: string | null };

const dayMonth = secretSantaDayMonth;
import { GiftOptionsListComponent } from '../../../../shared/components/gift-options-field/gift-options-list.component';
import {
  SecretSantaStepsComponent,
  secretSantaDayMonth,
  secretSantaSteps,
} from '../secret-santa-steps/secret-santa-steps.component';
import { SecretSantaParticipantFormComponent } from '../../../organizer/event-editor/components/secret-santa-participant-form/secret-santa-participant-form.component';

/**
 * The amigo oculto as a guest sees it: who takes part and, when the event asks for them, each
 * one's gift ideas, no phones. The guest's own entries (`editableIds`) get a pencil that opens
 * the same form the organizers use, to change their phone and gift ideas right here (a name
 * from a profile is only shown).
 */
@Component({
  selector: 'app-secret-santa-roster-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    GiftOptionsListComponent,
    NgTemplateOutlet,
    OrgAvatarComponent,
    OrgBottomSheetComponent,
    OrgButtonComponent,
    OrgCardHeaderComponent,
    OrgExpansionPanelComponent,
    OrgIconButtonComponent,
    OrgIconComponent,
    OrgSurfaceComponent,
    SecretSantaParticipantFormComponent,
    SecretSantaStepsComponent,
  ],
  templateUrl: './secret-santa-roster-card.component.html',
  // The same rows as the organizers' list, then this card's own parts.
  styleUrls: [
    '../../../organizer/event-editor/components/secret-santa-participants/secret-santa-participants.component.scss',
    './secret-santa-roster-card.component.scss',
  ],
})
export class SecretSantaRosterCardComponent {
  public readonly entries = input.required<readonly SecretSantaRosterRow[]>();
  /** The guest's own entry (`rsvp_{uid}`): first in the list, outlined, "você". */
  public readonly selfId = input<string | null>(null);
  /** Guests may still join or leave (the sign-ups are open). */
  public readonly signUpsOpen = input(false);
  /** The draw day chosen for the event (`YYYY-MM-DD`): the sign-ups close when it starts. */
  public readonly drawDate = input<string | null>(null);
  public readonly drawnAt = input<string | null>(null);
  public readonly cancelledAt = input<string | null>(null);
  /** The day the gifts are swapped (`YYYY-MM-DD`), optional: without it, no "Troca" step. */
  public readonly swapDate = input<string | null>(null);
  /** The guest has their own secret link (an account in the draw): "Ver" opens it. */
  public readonly canReveal = input(false);
  public readonly openReveal = output<void>();
  /** The event asks each participant for gift ideas, and how many. */
  public readonly giftOptions = input(false);
  /** "Expandir tudo" / "Recolher tudo" of everyone's gift ideas; folded when the page opens. */
  protected readonly giftsOpen = signal(false);
  protected readonly anyGifts = computed(
    () => this.giftOptions() && this.entries().some((entry) => entry.giftOptions.length > 0),
  );
  /** One of the guest's own gift ideas changed or taken out, right in the card. */
  public readonly editGift = output<{ id: string; gift: number; text: string }>();
  public readonly removeGift = output<{ id: string; gift: number }>();
  public readonly addGift = output<{ id: string; text: string }>();
  /** The organizer's description: gift value, rules, when gifts are swapped. */
  public readonly rules = input<string | null>(null);
  public readonly maxGiftOptions = input(SECRET_SANTA_DEFAULT_GIFT_OPTIONS);
  /** The entries this guest put in the draw, editable while the sign-ups are open. */
  public readonly editableIds = input<readonly string[]>([]);
  /** A word for this guest under the title, e.g. while their presence waits for approval. */
  public readonly notice = input('');
  /** The guest may join and is not in yet: "Participar do amigo oculto" opens the form. */
  public readonly canJoin = input(false);
  public readonly join = output<void>();
  /** The entry being edited, loaded by the page; null keeps the sheet closed. */
  public readonly editing = input<SecretSantaParticipant | null>(null);
  /** Saves the edited entry; resolves true when it worked. */
  public readonly save = input<
    ((participant: SecretSantaParticipantInput) => Promise<boolean>) | null
  >(null);
  public readonly edit = output<string>();
  /** "Sair do amigo oculto" in the sheet, for an entry already in the draw. */
  public readonly leave = output<string>();
  public readonly cancelEdit = output<void>();

  // The draw's day is in the steps below: here only how many take part.
  protected readonly subheading = computed(() => {
    const count = this.entries().length;
    return count === 1 ? '1 pessoa no sorteio' : `${count} pessoas no sorteio`;
  });

  /** Sign-ups, the draw, the swap: each with its day, and which one it is now. */
  protected readonly steps = computed(() =>
    secretSantaSteps({
      signUpsOpen: this.signUpsOpen(),
      drawDate: this.drawDate(),
      drawnAt: this.drawnAt(),
      swapDate: this.swapDate(),
    }),
  );

  /**
   * The current step in words, with what the guest can do now, and its picture: the envelope
   * sealed until the draw, opening once their amigo oculto is in it; an icon when cancelled.
   */
  protected readonly banner = computed<{
    art: 'open' | 'sealed' | 'icon';
    icon: OrgIconName;
    title: string;
    text: string;
    action: 'reveal' | 'join' | null;
  }>(() => {
    const sealed = { art: 'sealed' as const, icon: 'mail' as OrgIconName };
    if (this.cancelledAt()) {
      return {
        art: 'icon',
        icon: 'block',
        title: 'Amigo oculto cancelado',
        text: 'Quem organiza pode reabrir; as ideias de presente continuam guardadas.',
        action: null,
      };
    }
    if (this.drawnAt()) {
      return this.canReveal()
        ? {
            art: 'open',
            icon: 'mail',
            title: 'Seu amigo oculto chegou!',
            text: 'Só você vê, na sua conta.',
            action: 'reveal',
          }
        : {
            ...sealed,
            title: 'Sorteio feito',
            text: `em ${dayMonth(this.drawnAt())}.`,
            action: null,
          };
    }
    const inIt = !!this.selfId() && this.entries().some((entry) => entry.id === this.selfId());
    if (this.signUpsOpen()) {
      const first = this.steps()[0].date;
      const title = `Inscrições abertas${first.startsWith('até') ? ' ' + first : ''}`;
      if (this.canJoin()) {
        return { ...sealed, title, text: 'Quer participar do sorteio?', action: 'join' };
      }
      return inIt
        ? {
            ...sealed,
            title: 'Envelope lacrado até o sorteio',
            text: 'Você está participando: mude suas ideias até lá.',
            action: null,
          }
        : { ...sealed, title, text: 'Quem confirmou presença pode participar.', action: null };
    }
    return {
      ...sealed,
      title: 'Inscrições encerradas',
      text: this.drawDate()
        ? `O sorteio será em ${this.steps()[1].date}.`
        : 'Agora é aguardar o sorteio.',
      action: null,
    };
  });

  /** The guest's own entry, inside their section at the top. */
  protected readonly selfEntry = computed(
    () => this.entries().find((entry) => entry.id === this.selfId()) ?? null,
  );
  /** Everyone else: the guest's relatives and companions first, then the others as listed. */
  protected readonly others = computed(() =>
    this.ordered().filter((entry) => entry.id !== this.selfId()),
  );

  /** The guest's own entries first (theirs at the top), then everyone else as listed. */
  protected readonly ordered = computed(() => {
    const self = this.selfId();
    const rank = (entry: SecretSantaRosterRow) =>
      entry.id === self ? 0 : this.isEditable(entry.id) ? 1 : 2;
    return [...this.entries()].sort((a, b) => rank(a) - rank(b));
  });

  /** Some row opens: the rows that do not keep the arrow's room, so the pencils line up. */
  protected readonly anyPanel = computed(() => this.others().some((entry) => this.hasPanel(entry)));

  /** Something to open: their ideas (or note), or the place to add the first one. */
  protected hasPanel(entry: SecretSantaRosterRow): boolean {
    return (
      this.giftOptions() &&
      (entry.giftOptions.length > 0 || !!entry.note || this.isEditable(entry.id))
    );
  }

  protected ideasLabel(entry: SecretSantaRosterRow): string {
    const count = entry.giftOptions.length;
    return count === 0 ? 'Sem ideias' : count === 1 ? '1 ideia' : `${count} ideias`;
  }

  protected isEditable(id: string): boolean {
    return this.editableIds().includes(id);
  }

  /**
   * The guest's own entry and a relative's (`rsvp_{uid}`, `rsvp_{uid}_f_…`) take their name from
   * the profile, which renames them everywhere; only a companion's name is typed here.
   */
  protected nameFromProfile(id: string): boolean {
    return id.startsWith('rsvp_') && !id.includes('_c_');
  }

  /** The guest's own entry (`rsvp_{uid}`), not a relative's or a companion's. */
  protected isOwnSelf(id: string): boolean {
    return id.startsWith('rsvp_') && !id.includes('_f_') && !id.includes('_c_');
  }
}
