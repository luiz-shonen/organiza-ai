import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import type {
  CollaboratorDrawerRequestData,
  CollaboratorDrawerResult,
} from '../../../../../core/models';
import {
  OrgAutocompleteFieldComponent,
  OrgButtonComponent,
  OrgIconButtonComponent,
  type OrgSelectOption,
} from '../../../../../shared/ui';

/**
 * "Convidar colaboradores": the owner picks, by name, one of the guests who confirmed with an
 * account; the invite reaches that person's bell. Below, who collaborates and who was invited.
 */
@Component({
  selector: 'app-collaborator-drawer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OrgAutocompleteFieldComponent, OrgButtonComponent, OrgIconButtonComponent],
  templateUrl: './collaborator-drawer.component.html',
  styleUrl: './collaborator-drawer.component.scss',
})
export class CollaboratorDrawerComponent {
  readonly drawerData = input.required<CollaboratorDrawerRequestData>();
  readonly action = output<CollaboratorDrawerResult>();
  readonly closed = output<void>();
  /** The account picked in the list; null while only typing. */
  readonly picked = signal<string | null>(null);

  protected readonly options = computed<OrgSelectOption[]>(() =>
    this.drawerData()
      .candidates()
      .map((person) => ({ value: person.uid, label: person.name })),
  );
  protected readonly hasCandidates = computed(() => this.options().length > 0);

  protected invite(): void {
    const uid = this.picked();
    const person = this.drawerData()
      .candidates()
      .find((candidate) => candidate.uid === uid);
    if (!person) return;
    this.action.emit({ action: 'invite', uid: person.uid, name: person.name });
    this.picked.set(null);
  }
}
