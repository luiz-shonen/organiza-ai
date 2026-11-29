import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  input,
  output,
} from '@angular/core';
import {
  OrgButtonComponent,
  OrgIconButtonComponent,
  OrgIconComponent,
  type OrgIconName,
} from '../../../../shared/ui';

/** Where someone's amigo oculto stands: the art, the words and what they can do now. */
export interface SecretSantaBanner {
  readonly art: 'open' | 'sealed' | 'icon';
  readonly icon: OrgIconName;
  readonly title: string;
  readonly text: string;
  readonly action: 'reveal' | 'join' | null;
}

/** Their amigo oculto is in the envelope: "Ver" opens it. */
export const SECRET_SANTA_REVEAL_BANNER: SecretSantaBanner = {
  art: 'open',
  icon: 'mail',
  title: 'Seu amigo oculto chegou!',
  text: 'Só você vê, na sua conta.',
  action: 'reveal',
};

/**
 * The amigo oculto strip: an envelope (sealed until the draw, opening once the result is in it,
 * an icon when cancelled), the step in words and the action ("Ver", "Participar"). One strip for
 * both cards: the guests' and the organizers' (who may take part too).
 */
@Component({
  selector: 'app-secret-santa-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped, every class `santa-banner__`: a scoped component renames its @keyframes, and the
  // production build does not rename a use inside @media (prefers-reduced-motion), so the
  // envelope stood still on the site while it moved on localhost.
  encapsulation: ViewEncapsulation.None,
  imports: [OrgButtonComponent, OrgIconButtonComponent, OrgIconComponent],
  templateUrl: './secret-santa-banner.component.html',
  styleUrl: './secret-santa-banner.component.scss',
})
export class SecretSantaBannerComponent {
  public readonly banner = input.required<SecretSantaBanner>();
  public readonly openReveal = output<void>();
  public readonly join = output<void>();
}
