import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import {
  SECRET_SANTA_DEFAULT_GIFT_OPTIONS,
  SECRET_SANTA_MAX_GIFT_OPTIONS,
  SECRET_SANTA_RULES_MAX,
} from '../../../../../core/models';
import {
  OrgBannerComponent,
  OrgButtonComponent,
  OrgCardHeaderComponent,
  OrgDateFieldComponent,
  OrgSurfaceComponent,
  OrgToggleComponent,
  OrgQuantityStepperComponent,
  OrgTextareaFieldComponent,
} from '../../../../../shared/ui';

export type { SecretSantaParticipantUpdate } from '../secret-santa-participants/secret-santa-participants.component';

/**
 * "Amigo oculto" step: whether the event has one and whether participants list gift options.
 * Who takes part is handled on the event page (`app-secret-santa-participants`): the guests join
 * from the invite, and the organizer adds anyone else by hand there.
 */
@Component({
  selector: 'app-event-secret-santa-step',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    OrgBannerComponent,
    OrgButtonComponent,
    OrgCardHeaderComponent,
    OrgDateFieldComponent,
    OrgSurfaceComponent,
    OrgToggleComponent,
    OrgQuantityStepperComponent,
    OrgTextareaFieldComponent,
  ],
  templateUrl: './event-secret-santa-step.component.html',
  styleUrls: ['../event-step.scss', './event-secret-santa-step.component.scss'],
})
export class EventSecretSantaStepComponent {
  public readonly enabled = model(false);
  public readonly giftOptions = model(false);
  /** How many gift options each participant may list. */
  public readonly maxGiftOptions = model(SECRET_SANTA_DEFAULT_GIFT_OPTIONS);
  protected readonly giftLimit = SECRET_SANTA_MAX_GIFT_OPTIONS;
  /** The day of the draw: until then each guest joins or leaves on their own. Optional. */
  public readonly drawDate = model<Date | null>(null);
  /** The day the gifts are swapped, optional: the last step guests see on their card. */
  public readonly swapDate = model<Date | null>(null);
  /** "Regras do amigo oculto": the gift value, the rules, when gifts are swapped. */
  public readonly rules = model('');
  protected readonly rulesMax = SECRET_SANTA_RULES_MAX;
  protected readonly today = new Date();
  /** Only the owner turns the amigo oculto on or off. */
  public readonly canConfigure = input(true);
  /**
   * Drawn already: how many ideas and the day stay as drawn (the rules say the same). Turning the
   * amigo oculto or the gift ideas off and on still works, and deletes nothing: the ideas people
   * wrote stay saved for when it is turned on again.
   */
  public readonly drawn = input(false);
  protected readonly settingsLocked = computed(() => !this.canConfigure() || this.drawn());
  public readonly back = output<void>();
  public readonly next = output<void>();
}
