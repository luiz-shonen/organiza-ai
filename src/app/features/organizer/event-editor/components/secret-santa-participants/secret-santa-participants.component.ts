import type { KnownPerson } from '../../../../../core/utils/known-people.utils';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import {
  SECRET_SANTA_DEFAULT_GIFT_OPTIONS,
  SECRET_SANTA_MIN_PARTICIPANTS,
  type SecretSantaParticipant,
  type SecretSantaParticipantInput,
} from '../../../../../core/models';
import { NgTemplateOutlet } from '@angular/common';
import {
  OrgAvatarComponent,
  OrgBannerComponent,
  OrgBottomSheetComponent,
  OrgButtonComponent,
  OrgCardHeaderComponent,
  OrgExpansionPanelComponent,
  OrgIconComponent,
  OrgIconButtonComponent,
  OrgMenuComponent,
  OrgTooltipComponent,
  type OrgMenuAction,
} from '../../../../../shared/ui';
import { GiftOptionsListComponent } from '../../../../../shared/components/gift-options-field/gift-options-list.component';
import { SecretSantaParticipantFormComponent } from '../secret-santa-participant-form/secret-santa-participant-form.component';
import {
  linkStatus,
  type SecretSantaShareLink,
} from '../../../../event-detail/components/secret-santa-card/secret-santa-card.component';

/** What the organizer does with someone's secret link, from their row. */
export interface SecretSantaLinkAction {
  readonly action: 'open' | 'copy' | 'send' | 'resend';
  readonly link: SecretSantaShareLink;
}

/**
 * One person in the list, by their saved `id`: every action names the participant by it, never
 * by the row, so a list shown in another order (sorted by name) still acts on the right person.
 * `joinedBy` (or a confirmed guest's `guestId`) marks the invite.
 */
export type SecretSantaListedParticipant = SecretSantaParticipantInput &
  Pick<SecretSantaParticipant, 'id' | 'joinedBy'> & {
    /** The account's photo (its public profile), shown read-only; never saved on the entry. */
    readonly photoUrl?: string | null;
  };

export interface SecretSantaParticipantUpdate {
  readonly id: string;
  readonly participant: SecretSantaParticipantInput;
}

/**
 * Who is in the amigo oculto, on the event page: the list, each one to edit or remove, and
 * "Adicionar alguém à mão" for whoever will not come in through the invite. Confirmed guests are
 * never added from here: they join from the invite, so their entry (and gift ideas) is theirs.
 */
@Component({
  selector: 'app-secret-santa-participants',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    OrgAvatarComponent,
    OrgExpansionPanelComponent,
    OrgIconComponent,
    OrgIconButtonComponent,
    OrgMenuComponent,
    OrgTooltipComponent,
    OrgBannerComponent,
    OrgBottomSheetComponent,
    OrgButtonComponent,
    OrgCardHeaderComponent,
    GiftOptionsListComponent,
    SecretSantaParticipantFormComponent,
  ],
  templateUrl: './secret-santa-participants.component.html',
  styleUrls: [
    '../event-step.scss',
    '../event-secret-santa-step/event-secret-santa-step.component.scss',
    './secret-santa-participants.component.scss',
  ],
})
export class SecretSantaParticipantsComponent {
  public readonly participants = input<readonly SecretSantaListedParticipant[]>([]);
  /** People from the organizer's other events and family, offered while typing a name. */
  public readonly knownPeople = input<readonly KnownPerson[]>([]);
  /** The event asks each participant for gift options, and how many. */
  public readonly giftOptions = input(false);
  public readonly maxGiftOptions = input(SECRET_SANTA_DEFAULT_GIFT_OPTIONS);
  /** The draw already happened: changing the list asks for a new one. */
  public readonly drawn = input(false);
  /**
   * Saves a person typed by hand; resolves true when added. With it, the form is cleared only on
   * success, so a failed save keeps what was typed. Without it, `add` is emitted.
   */
  public readonly saveNew = input<
    ((participant: SecretSantaParticipantInput) => Promise<boolean>) | null
  >(null);
  /**
   * The organizer looking at the list: offered "Participar também" while not in the draw, and
   * their own entry stays theirs to edit, with the name of their profile.
   */
  public readonly self = input<{ uid: string; name: string; phone: string } | null>(null);
  /**
   * `extras`: only "Quem não vai entrar pelo convite" and "Você também participa?", for their own
   * card beside the page on a computer; `list`: only the participants. `all` (default): both.
   */
  public readonly show = input<'all' | 'list' | 'extras'>('all');
  /**
   * Only to read: the list is locked (drawn, or the draw day came) or the event started. No
   * pencil, no bin, no adding: the organizer sees what a guest sees.
   */
  public readonly readOnly = input(false);
  /**
   * After the draw: each person's secret link, shown in their row (whether they opened it) with
   * what to do with it in "Mais opções", so the page keeps one list. Only the owner has them.
   */
  public readonly links = input<readonly SecretSantaShareLink[]>([]);
  /** Only the owner makes a new link. */
  public readonly canResend = input(false);
  /**
   * After the draw: the organizers still fix the name and phone of someone added by hand (a typo,
   * a new number); who drew whom and the gift ideas stay as drawn.
   */
  public readonly canEditContacts = input(false);
  public readonly updateContact = output<{ id: string; name: string; phone: string }>();
  public readonly linkAction = output<SecretSantaLinkAction>();
  public readonly add = output<SecretSantaParticipantInput>();
  public readonly update = output<SecretSantaParticipantUpdate>();
  /** The participant's id. */
  public readonly remove = output<string>();
  /** One gift idea of a participant (by id) changed or taken out, right in the list; the page confirms. */
  public readonly editGift = output<{ participant: string; gift: number; text: string }>();
  public readonly removeGift = output<{ participant: string; gift: number }>();
  public readonly addGift = output<{ participant: string; text: string }>();

  protected readonly minParticipants = SECRET_SANTA_MIN_PARTICIPANTS;
  private readonly linkById = computed(
    () => new Map(this.links().map((link) => [link.participantId, link])),
  );
  protected readonly drawnWithLinks = computed(() => this.links().length > 0);
  /** The id of the participant open in "Editar participante". */
  protected readonly editingId = signal<string | null>(null);
  /** "Adicionar alguém à mão" opens the form in a drawer (a bottom sheet on a phone). */
  protected readonly manualOpen = signal(false);
  /** "Expandir tudo" / "Recolher tudo" of everyone's gift ideas; folded when the page opens. */
  protected readonly giftsOpen = signal(false);
  protected readonly anyGifts = computed(
    () => this.giftOptions() && this.participants().some((p) => p.giftOptions.length > 0),
  );
  /** "Participar também": the same drawer, filled with the organizer's profile. */
  protected readonly joiningSelf = signal(false);
  /** The id of the organizer's own entry in the list, if they are in the draw. */
  protected readonly selfId = computed(() => {
    const uid = this.self()?.uid;
    if (!uid) return null;
    return this.participants().find((p) => p.guestId === uid || p.joinedBy === uid)?.id ?? null;
  });
  protected readonly selfDraft = computed<SecretSantaParticipantInput | null>(() => {
    const self = this.self();
    return self ? { name: self.name, phone: self.phone, giftOptions: [], guestId: self.uid } : null;
  });
  /** The organizer's own entry first (outlined, "você"), as the guests see theirs; then A to Z. */
  protected readonly ordered = computed(() => {
    const self = this.selfId();
    return self
      ? [...this.participants()].sort((a, b) => Number(b.id === self) - Number(a.id === self))
      : this.participants();
  });
  protected readonly editingParticipant = computed(() => {
    const id = this.editingId();
    return id === null ? null : (this.participants().find((p) => p.id === id) ?? null);
  });
  protected readonly missing = computed(() =>
    Math.max(0, SECRET_SANTA_MIN_PARTICIPANTS - this.participants().length),
  );

  /**
   * Entries tied to a guest (who joined from the invite, or was a confirmed guest) are that
   * person's: the organizers do not edit them, only take them out of the draw.
   */
  protected isFromInvite(participant: SecretSantaListedParticipant): boolean {
    return !!participant.joinedBy || !!participant.guestId;
  }

  protected isSelf(participant: Pick<SecretSantaListedParticipant, 'id'> | null): boolean {
    return !!participant && participant.id === this.selfId();
  }

  /** The organizer edits an entry typed by hand, and their own; a guest's is theirs. */
  protected canEdit(participant: SecretSantaListedParticipant): boolean {
    return !this.readOnly() && (!this.isFromInvite(participant) || this.isSelf(participant));
  }

  protected canEditGifts(participant: SecretSantaListedParticipant): boolean {
    return this.canEdit(participant);
  }

  /** Something to open: their ideas (or note), or the place to add the first one. */
  protected hasPanel(participant: SecretSantaListedParticipant): boolean {
    return (
      this.giftOptions() &&
      (participant.giftOptions.length > 0 || !!participant.note || this.canEditGifts(participant))
    );
  }

  protected ideasLabel(participant: SecretSantaListedParticipant): string {
    const count = participant.giftOptions.length;
    return count === 0 ? 'Sem ideias' : count === 1 ? '1 ideia' : `${count} ideias`;
  }

  private readonly editAction: OrgMenuAction = {
    id: 'edit',
    label: 'Editar',
    icon: 'edit',
    testId: 'secret-santa-edit-btn',
  };
  private readonly removeAction: OrgMenuAction = {
    id: 'remove',
    label: 'Remover do amigo oculto',
    icon: 'delete_outline',
    tone: 'danger',
    testId: 'secret-santa-remove-btn',
  };

  protected linkOf(participant: SecretSantaListedParticipant): SecretSantaShareLink | null {
    return this.linkById().get(participant.id) ?? null;
  }

  /** Under the name, after the draw: "Ainda não abriu" or "Abriu em 27/11, às 21:01", and how they were told. */
  protected linkLine(participant: SecretSantaListedParticipant): string {
    const link = this.linkOf(participant);
    if (!link) return 'Fora do sorteio: sorteie de novo';
    const extra = link.self
      ? ''
      : link.notifiedInApp
        ? ' · avisado(a) no app'
        : link.phone
          ? ''
          : ' · sem telefone';
    return linkStatus(link.openedAt) + extra;
  }

  /**
   * "Enviado" beside the status once the organizer sent the link by WhatsApp; its full text
   * ("Enviado no WhatsApp em 28/11, às 21:30") for the tooltip and screen readers.
   */
  protected sentLabel(participant: SecretSantaListedParticipant): string | null {
    const link = this.linkOf(participant);
    const date = new Date(link?.sentAt ?? '');
    if (!link || link.self || !link.sentAt || isNaN(date.getTime())) return null;
    const day = date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    const time = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return `Enviado no WhatsApp em ${day}, às ${time}`;
  }

  private readonly copyAction: OrgMenuAction = {
    id: 'copy',
    label: 'Copiar link',
    icon: 'content_copy',
    testId: 'secret-santa-copy-btn',
  };
  private readonly sendAction: OrgMenuAction = {
    id: 'send',
    label: 'Enviar no WhatsApp',
    imageSrc: '/icons/whatsapp.svg',
    testId: 'secret-santa-whatsapp-btn',
  };
  private readonly resendAction: OrgMenuAction = {
    id: 'resend',
    label: 'Novo link',
    icon: 'link',
    testId: 'secret-santa-new-link-btn',
  };

  /**
   * "Mais opções": only what this account may do with this entry (the rules say the same). After
   * the draw, the link: copy it, send it, and a new one only for someone added by hand (their
   * link opens once; an account opens its own as often as it likes).
   */
  private readonly menus = computed(() => {
    const menus = new Map<string, readonly OrgMenuAction[]>();
    for (const participant of this.participants()) {
      const link = this.linkOf(participant);
      const actions: OrgMenuAction[] = [];
      // "Editar" first, then the link, and "Remover" last.
      const editable = this.readOnly()
        ? this.canEditContacts() && !this.isFromInvite(participant)
        : this.canEdit(participant);
      if (editable) actions.push(this.editAction);
      if (link && !link.self) {
        actions.push(this.copyAction, this.sendAction);
        if (this.canResend() && !link.notifiedInApp) actions.push(this.resendAction);
      }
      if (!this.readOnly()) actions.push(this.removeAction);
      menus.set(participant.id, actions);
    }
    return menus;
  });

  /** Some row opens (an arrow at its end): the rows that do not keep its room. */
  protected readonly anyPanel = computed(() =>
    this.participants().some((participant) => this.hasPanel(participant)),
  );

  protected menuFor(participant: SecretSantaListedParticipant): readonly OrgMenuAction[] {
    return this.menus().get(participant.id) ?? [];
  }

  protected onMenu(action: string, participant: SecretSantaListedParticipant): void {
    if (action === 'edit') this.editingId.set(participant.id);
    else if (action === 'remove') this.remove.emit(participant.id);
    else if (action === 'copy' || action === 'send' || action === 'resend') {
      const link = this.linkOf(participant);
      if (link) this.linkAction.emit({ action, link });
    }
  }

  protected openOwn(participant: SecretSantaListedParticipant): void {
    const link = this.linkOf(participant);
    if (link) this.linkAction.emit({ action: 'open', link });
  }

  /** Saves the person typed by hand; the drawer closes once it worked. */
  protected readonly saveNewAndClose = async (
    participant: SecretSantaParticipantInput,
  ): Promise<boolean> => {
    const save = this.saveNew();
    const saved = save ? await save(participant) : (this.add.emit(participant), true);
    if (saved) {
      this.manualOpen.set(false);
      this.joiningSelf.set(false);
    }
    return saved;
  };

  protected closeManual(): void {
    this.manualOpen.set(false);
    this.joiningSelf.set(false);
  }

  protected saveEdit(participant: SecretSantaParticipantInput): void {
    const id = this.editingId();
    if (id === null) return;
    if (this.readOnly()) {
      // Drawn: only the name and phone change; the ideas stay as they were.
      this.updateContact.emit({ id, name: participant.name, phone: participant.phone });
    } else {
      this.update.emit({ id, participant });
    }
    this.editingId.set(null);
  }
}
