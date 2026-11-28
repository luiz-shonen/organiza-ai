import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  input,
  output,
} from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import { OrgIconButtonComponent } from '../actions/org-icon-button.component';
import { OrgIconComponent, type OrgIconName } from '../actions/org-icon.component';

export interface OrgMenuAction {
  readonly id: string;
  readonly label: string;
  readonly disabled?: boolean;
  /** Before the label. */
  readonly icon?: OrgIconName;
  /** A brand mark before the label instead of an icon (e.g. WhatsApp's, in its own green). */
  readonly imageSrc?: string;
  /** "danger": an action that takes something away (Remover), in the error colour. */
  readonly tone?: 'danger';
  readonly testId?: string;
}

@Component({
  selector: 'org-menu',
  standalone: true,
  imports: [MatMenuModule, OrgIconButtonComponent, OrgIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: './org-menu.component.html',
  styleUrl: './org-menu.component.scss',
})
export class OrgMenuComponent {
  /** The trigger's text; with `triggerIcon`, its accessible name and tooltip. */
  public readonly triggerLabel = input.required<string>();
  /** A round icon button instead of the text one (e.g. `more_vert` at the end of a row). */
  public readonly triggerIcon = input<OrgIconName | null>(null);
  public readonly triggerTestId = input<string | null>(null);
  public readonly actions = input<readonly OrgMenuAction[]>([]);
  public readonly actionSelected = output<string>();

  public select(action: OrgMenuAction): void {
    if (!action.disabled) {
      this.actionSelected.emit(action.id);
    }
  }
}
