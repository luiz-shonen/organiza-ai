import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import type { GuestDecline, ManualGuestInput } from '../../../../core/models';
import type { KnownPerson } from '../../../../core/utils/known-people.utils';
import {
  householdPeople,
  petsLabel,
  type GuestHousehold,
  type PendingGuest,
} from '../../../../core/utils';
import { Phone } from '../../../../core/value-objects';
import {
  OrgAvatarComponent,
  OrgBottomSheetComponent,
  OrgButtonComponent,
  OrgCardHeaderComponent,
  OrgExpansionPanelComponent,
  OrgIconButtonComponent,
  OrgIconComponent,
  OrgMenuComponent,
  OrgSurfaceComponent,
  type OrgMenuAction,
  OrgTooltipComponent,
} from '../../../../shared/ui';
import {
  ManualGuestFormComponent,
  type ManualGuestSantaSettings,
} from '../manual-guest-form/manual-guest-form.component';

/**
 * "Quem vai" on the event page: one panel per confirmed household, like "Levar familiares?",
 * with each person (the guest, their family, their companions) and what they bring. Organizers
 * also see phones, the declines, and the PDF / print actions in the header, and put people on the
 * list by hand ("Adicionar alguém à mão"), who they edit and remove from icons beside the name.
 */
@Component({
  selector: 'app-guest-list-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    OrgAvatarComponent,
    OrgBottomSheetComponent,
    OrgButtonComponent,
    OrgCardHeaderComponent,
    OrgExpansionPanelComponent,
    OrgIconButtonComponent,
    OrgIconComponent,
    OrgMenuComponent,
    OrgSurfaceComponent,
    OrgTooltipComponent,
    ManualGuestFormComponent,
  ],
  templateUrl: './guest-list-card.component.html',
  styleUrl: './guest-list-card.component.scss',
})
export class GuestListCardComponent {
  readonly households = input.required<readonly GuestHousehold[]>();
  /** How many people the organizer expects (the event's "Convidados esperados"), if set. */
  readonly expected = input<number | null>(null);
  /** Organizers only: phones, "Não poderão ir", PDF and print. */
  readonly forOrganizer = input(false);
  readonly declines = input<readonly GuestDecline[]>([]);
  /** The event has a list of things to bring: without one, "Não leva nada da lista" is not said. */
  readonly hasItems = input(true);
  /** "Jéssica Melo" → "Jéssica": whom the family and companions come with. */
  protected firstName(name: string): string {
    return name.trim().split(/\s+/)[0] ?? name;
  }
  /** Organizers only: confirmations waiting for approval ("Aprovar presenças"). */
  readonly pending = input<readonly PendingGuest[]>([]);
  /** The waiting guest being approved or refused, while it saves. */
  readonly busyGuestId = input<string | null>(null);
  readonly approve = output<PendingGuest>();
  readonly refuse = output<PendingGuest>();

  /** "Baixar": the list as a PDF. */
  readonly download = output<void>();
  readonly print = output<void>();

  /**
   * Organizers only: saves someone added by hand (`id` null) or changes them, and resolves true
   * when it worked; the drawer then closes.
   */
  /** People added by hand before (no account), offered in "Adicionar alguém à mão". */
  readonly knownPeople = input<readonly KnownPerson[]>([]);
  readonly saveManual = input<
    ((guest: ManualGuestInput, household: GuestHousehold | null) => Promise<boolean>) | null
  >(null);
  /** "Remover" on someone added by hand; the page asks before taking them off the list. */
  readonly removeManual = output<GuestHousehold>();
  /** The amigo oculto offered when adding someone by hand; null when there is none to join. */
  readonly manualSecretSanta = input<ManualGuestSantaSettings | null>(null);

  /** The drawer: 'new' to add someone, or the hand-added household being edited. */
  protected readonly manualSheet = signal<'new' | GuestHousehold | null>(null);

  /** "Mais opções" (⋮) on someone added by hand. */
  protected readonly manualMenu: readonly OrgMenuAction[] = [
    { id: 'edit', label: 'Editar', icon: 'edit', testId: 'guest-manual-edit-btn' },
    {
      id: 'remove',
      label: 'Remover da lista',
      icon: 'delete_outline',
      tone: 'danger',
      testId: 'guest-manual-remove-btn',
    },
  ];

  protected onManualAction(action: string, household: GuestHousehold): void {
    if (action === 'edit') this.manualSheet.set(household);
    else if (action === 'remove') this.removeManual.emit(household);
  }
  protected readonly editingManual = computed(() => {
    const sheet = this.manualSheet();
    return sheet && sheet !== 'new' ? sheet : null;
  });
  /** What the edit form starts with: the name, WhatsApp and companions saved. */
  protected readonly manualDraft = computed<ManualGuestInput | null>(() => {
    const household = this.editingManual();
    if (!household) return null;
    return {
      name: household.name,
      phone: household.phone,
      companions: household.members
        .filter((person) => person.role === 'Acompanhante')
        .map((person) => person.name),
      relatives: household.members.flatMap(({ role, guestId, name, relationship, phone }) =>
        role === 'Família' && guestId && relationship
          ? [{ id: guestId, name, relationship, phone: phone ?? '' }]
          : [],
      ),
    };
  });
  protected readonly saveManualAndClose = async (guest: ManualGuestInput): Promise<boolean> => {
    const save = this.saveManual();
    if (!save) return false;
    const saved = await save(guest, this.editingManual());
    if (saved) this.manualSheet.set(null);
    return saved;
  };

  protected readonly displayPhone = Phone.display;

  /** "5 confirmados": everyone going, the guests and the people coming with them. */
  /** Everyone going: the guests and the people coming with them. */
  protected readonly people = computed(() =>
    this.households().reduce((total, household) => total + householdPeople(household), 0),
  );
  /** Pets go too, but are counted apart from people. */
  protected readonly pets = computed(() =>
    this.households().reduce((total, household) => total + (household.pets ?? 0), 0),
  );
  /**
   * Under the heading, something the count does not say: how far it is from the people the
   * organizer expects ("Faltam 14 dos 30 esperados"), or, with no number expected, when the
   * last answer came ("Última confirmação ontem"); and the pets, which go too.
   */
  protected readonly summary = computed(() => {
    const parts = [this.expectedLine() || this.lastAnswerLine()];
    if (this.pets()) parts.push(petsLabel(this.pets()));
    return parts.filter(Boolean).join(' · ');
  });

  private expectedLine(): string {
    const expected = this.expected();
    if (!expected || expected <= 0) return '';
    const people = this.people();
    if (people < expected) {
      const missing = expected - people;
      return `${missing === 1 ? 'Falta 1' : `Faltam ${missing}`} dos ${expected} esperados`;
    }
    return people === expected
      ? `Os ${expected} esperados confirmaram`
      : `${people - expected} além dos ${expected} esperados`;
  }

  /** "Última confirmação hoje / ontem / há 3 dias / em 02/11": the newest answer. */
  private lastAnswerLine(): string {
    const latest = this.households()
      .filter((household) => !household.host && household.confirmedAt)
      .map((household) => new Date(household.confirmedAt!))
      .filter((date) => !isNaN(date.getTime()))
      .sort((a, b) => b.getTime() - a.getTime())[0];
    if (!latest) return '';
    const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const days = Math.round((day(new Date()).getTime() - day(latest).getTime()) / 86_400_000);
    const when =
      days <= 0
        ? 'hoje'
        : days === 1
          ? 'ontem'
          : days < 30
            ? `há ${days} dias`
            : `em ${latest.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`;
    return `Última confirmação ${when}`;
  }

  /** Beside the guest's name: "+2 · 3 itens", short enough for a phone. */
  /** Something to open: who comes with them, or what they bring (or not) from the list. */
  protected hasDetails(household: GuestHousehold): boolean {
    return household.members.length > 1 || household.bring.length > 0 || this.hasItems();
  }

  /** The mark on the avatar of who organizes: a crown for the owner, a handshake for a helper. */
  protected roleOf(household: GuestHousehold): { label: string; host: boolean } | null {
    if (household.host) return { label: 'Organizador(a) do evento', host: true };
    if (household.collaborator) return { label: 'Ajuda a organizar o evento', host: false };
    return null;
  }

  /** Someone added by hand: the organizers edit and remove them from icons beside the name. */
  protected canManage(household: GuestHousehold): boolean {
    return this.forOrganizer() && !!household.manual && !!this.saveManual();
  }

  /** "Expandir tudo" / "Recolher tudo": every family at once. Folded when the page opens. */
  protected readonly allOpen = signal(false);
  protected readonly hasAnyDetails = computed(() =>
    this.households().some((household) => this.hasDetails(household)),
  );

  protected householdSummary(household: GuestHousehold): string {
    // Only what the line does not already say: one person alone needs no "1 pessoa".
    const people = householdPeople(household);
    const items = household.bring.length;
    return [
      ...(people > 1 ? [`${people} pessoas`] : []),
      ...(household.pets ? [petsLabel(household.pets)] : []),
      ...(items ? [items === 1 ? '1 item' : `${items} itens`] : []),
    ].join(' · ');
  }
}
