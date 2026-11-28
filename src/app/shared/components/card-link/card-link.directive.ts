import { Directive, inject, input } from '@angular/core';
import { Router } from '@angular/router';

/** What already does something on its own: a tap there is not a tap on the card. */
const INTERACTIVE =
  'a, button, input, select, textarea, label, [role="button"], [role="checkbox"], ' +
  'mat-expansion-panel, org-expansion-panel, mat-chip-option';

/**
 * Makes a whole event card open its page: a tap anywhere on it navigates, except on what is
 * interactive inside it (buttons, links, panels, checkboxes) or when the person was selecting
 * text. Keyboard users still reach the page through the card's own link.
 */
@Directive({
  selector: '[appCardLink]',
  host: {
    class: 'app-card-link',
    '(click)': 'open($event)',
  },
})
export class CardLinkDirective {
  public readonly appCardLink = input.required<readonly string[] | null>();
  private readonly router = inject(Router);

  protected open(event: MouseEvent): void {
    const link = this.appCardLink();
    if (!link || event.defaultPrevented) return;
    const target = event.target as Element | null;
    if (target?.closest(INTERACTIVE)) return;
    if (window.getSelection()?.toString()) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey) {
      window.open(this.router.serializeUrl(this.router.createUrlTree([...link])), '_blank');
      return;
    }
    void this.router.navigate([...link]);
  }
}
