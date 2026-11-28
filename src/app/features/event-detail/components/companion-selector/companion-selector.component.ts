import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { PersonName } from '../../../../core/value-objects';
import type { WritableSignal } from '@angular/core';
import type { RsvpSecretSantaKey } from '../../../../core/models';
import {
  OrgButtonComponent,
  OrgCheckboxComponent,
  OrgExpansionPanelComponent,
  OrgIconButtonComponent,
  OrgTextFieldComponent,
} from '../../../../shared/ui';

/** Most companions one RSVP may bring, as the rules allow. */
export const MAX_COMPANIONS = 10;

/** A companion renamed in the form ("Editar"), from one name to another. */
export interface CompanionRename {
  readonly from: string;
  readonly to: string;
}

/** What a form keeps about its companions, by name: the list, who goes, their amigo oculto. */
export interface CompanionFormState {
  readonly companionNames: WritableSignal<string[]>;
  readonly selectedCompanions: WritableSignal<string[]>;
  readonly santaChecked: WritableSignal<readonly RsvpSecretSantaKey[]>;
  readonly santaGifts: WritableSignal<Readonly<Record<RsvpSecretSantaKey, readonly string[]>>>;
  readonly santaPhones: WritableSignal<Readonly<Record<RsvpSecretSantaKey, string>>>;
}

/**
 * The companion keeps everything under the new name: being selected, and their amigo oculto
 * choice, gift ideas and phone (kept by `c:{name}`).
 */
export function renameCompanion(state: CompanionFormState, { from, to }: CompanionRename): void {
  const swap = (name: string) => (name === from ? to : name);
  const oldKey = `c:${from}` as RsvpSecretSantaKey;
  const newKey = `c:${to}` as RsvpSecretSantaKey;
  const moveKey = <T>(record: Readonly<Record<RsvpSecretSantaKey, T>>) => {
    if (!(oldKey in record)) return record;
    const { [oldKey]: value, ...rest } = record;
    return { ...rest, [newKey]: value } as Readonly<Record<RsvpSecretSantaKey, T>>;
  };
  state.companionNames.update((names) => names.map(swap));
  state.selectedCompanions.update((names) => names.map(swap));
  state.santaChecked.update((keys) => keys.map((key) => (key === oldKey ? newKey : key)));
  state.santaGifts.update(moveKey);
  state.santaPhones.update(moveKey);
}

/**
 * "Levar acompanhantes?": the same panel as "Levar familiares?", for people outside the family.
 * The names come from the guest's history (saved on the profile); "Novo acompanhante" adds one,
 * which the page saves to that history, and selects it. "Editar" beside a name turns it into a
 * field in place, like the amigo oculto gift ideas: ✓ or Enter keeps it, Esc leaves it.
 */
@Component({
  selector: 'app-companion-selector',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    OrgButtonComponent,
    OrgCheckboxComponent,
    OrgExpansionPanelComponent,
    OrgIconButtonComponent,
    OrgTextFieldComponent,
  ],
  templateUrl: './companion-selector.component.html',
  styleUrl: './companion-selector.component.scss',
})
export class CompanionSelectorComponent {
  readonly names = input<readonly string[]>([]);
  readonly selected = input<readonly string[]>([]);
  /** Shown while nobody is on the list yet. */
  readonly emptyText = input('Quem você levar fica guardado para os próximos eventos.');

  readonly toggleCompanion = output<string>();
  readonly add = output<string>();
  readonly rename = output<CompanionRename>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly expanded = signal(false);
  protected readonly showForm = signal(false);
  protected readonly newName = signal('');
  protected readonly nameMaxLength = PersonName.MAX;
  private readonly attempted = signal(false);

  protected readonly full = computed(() => this.selected().length >= MAX_COMPANIONS);
  protected readonly summary = computed(() => {
    const count = this.selected().length;
    if (count === 0) return 'Nenhum';
    // Short, so 'Levar acompanhantes?' fits beside it in the narrow drawer.
    return `+${count}`;
  });
  protected readonly nameError = computed(() => {
    if (!this.attempted()) return '';
    return this.problemWith(this.newName());
  });

  /** The name being fixed in place ("Editar"), what is typed, and why it cannot be kept. */
  protected readonly editing = signal<string | null>(null);
  protected readonly editingText = signal('');
  protected readonly editingError = signal('');

  /** Empty, already on the list (another person) or not a name: what to say; '' when fine. */
  private problemWith(raw: string, except?: string): string {
    const name = raw.trim();
    if (!name) return 'Nome é obrigatório';
    const taken = this.names().some(
      (known) =>
        known.toLowerCase() === name.toLowerCase() && known.toLowerCase() !== except?.toLowerCase(),
    );
    if (taken) return 'Essa pessoa já está na lista';
    return PersonName.validate(name) ?? '';
  }

  protected isSelected(name: string): boolean {
    return this.selected().includes(name);
  }

  protected onToggle(name: string): void {
    if (!this.isSelected(name) && this.full()) return;
    this.toggleCompanion.emit(name);
  }

  protected submitNew(): void {
    this.attempted.set(true);
    if (this.nameError()) return;
    const name = PersonName.create(this.newName())?.value;
    if (!name) return;
    this.add.emit(name);
    this.cancelNew();
  }

  /** "Editar": the name becomes a field in its own row, with the cursor in it. */
  protected startEdit(name: string): void {
    this.editing.set(name);
    this.editingText.set(name);
    this.editingError.set('');
    setTimeout(() =>
      this.host.nativeElement
        .querySelector<HTMLInputElement>('.companion-selector__edit input')
        ?.focus(),
    );
  }

  protected setEditingText(value: string): void {
    this.editingText.set(value);
    if (this.editingError()) this.editingError.set('');
  }

  /** ✓ or Enter keeps the new name; the same name just closes the field. */
  protected saveEdit(): void {
    const from = this.editing();
    if (from === null) return;
    const problem = this.problemWith(this.editingText(), from);
    if (problem) {
      this.editingError.set(problem);
      return;
    }
    const to = PersonName.create(this.editingText())?.value;
    if (to && to !== from) this.rename.emit({ from, to });
    this.cancelEdit();
  }

  /** Esc leaves the name as it was. */
  protected cancelEdit(): void {
    this.editing.set(null);
    this.editingText.set('');
    this.editingError.set('');
  }

  protected cancelNew(): void {
    this.showForm.set(false);
    this.newName.set('');
    this.attempted.set(false);
  }
}
