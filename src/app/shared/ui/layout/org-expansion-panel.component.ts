import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { MatExpansionModule } from '@angular/material/expansion';
import { OrgIconComponent, OrgIconName } from '../actions/org-icon.component';

/**
 * Collapsible section with a heading row. Project a summary with
 * `[orgExpansionSummary]` and the body as default content.
 */
@Component({
  selector: 'org-expansion-panel',
  imports: [MatExpansionModule, OrgIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './org-expansion-panel.component.html',
  styleUrl: './org-expansion-panel.component.scss',
})
export class OrgExpansionPanelComponent {
  public readonly heading = input.required<string>();
  public readonly icon = input<OrgIconName | null>(null);
  public readonly ariaLabel = input<string | null>(null);
  /** A larger title, for a panel that names a person. Extra detail beside it: `[orgExpansionTitleMeta]`; before it (a face): `[orgExpansionTitleLead]`. */
  public readonly prominent = input(false);
  /** No frame: a row in a list split by fine rules, not a box of its own. */
  public readonly plain = input(false);
  /**
   * The title grows to hold what is in it (e.g. a name with a line under it), with the same air
   * above and below, instead of Material's fixed height.
   */
  public readonly fitContent = input(false);
  public readonly expanded = model(false);
}
