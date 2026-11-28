import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

export type OrgIconName =
  | 'check_circle'
  | 'error'
  | 'info'
  | 'close'
  | 'cancel'
  | 'menu'
  | 'more_vert'
  | 'account_circle'
  | 'group_add'
  | 'how_to_reg'
  | 'share'
  | 'content_copy'
  | 'event'
  | 'place'
  | 'directions'
  | 'history'
  | 'undo'
  | 'schedule'
  | 'delete'
  | 'edit'
  | 'add'
  | 'search'
  | 'mail'
  | 'phone'
  | 'palette'
  | 'dark_mode'
  | 'light_mode'
  | 'logout'
  | 'link'
  | 'block'
  | 'send'
  | 'arrow_back'
  | 'arrow_forward'
  | 'save'
  | 'download'
  | 'print'
  | 'add_circle'
  | 'delete_outline'
  | 'edit_note'
  | 'lock'
  | 'checklist'
  | 'person'
  | 'group'
  | 'notifications_active'
  | 'arrow_forward_ios'
  | 'verified_user'
  | 'verified'
  | 'admin_panel_settings'
  | 'qr_code_2'
  | 'pix'
  | 'diversity_3'
  | 'shopping_cart'
  | 'person_add'
  | 'expand_more'
  | 'unfold_more'
  | 'unfold_less'
  | 'login'
  | 'cloud_off'
  | 'home'
  | 'calendar_month'
  | 'brightness_auto'
  | 'assignment'
  | 'auto_awesome'
  | 'remove'
  | 'lock_open'
  | 'check'
  | 'chevron_right'
  | 'event_available'
  | 'calendar_today'
  | 'redeem'
  | 'visibility'
  | 'arrow_upward'
  | 'arrow_downward'
  | 'notifications'
  | 'handshake'
  | 'link_off';

export type OrgIconSize = 'sm' | 'md' | 'lg';

export const ORG_ICON_MAP: Readonly<Record<OrgIconName, string>> = {
  check_circle: 'check_circle',
  error: 'error',
  info: 'info',
  close: 'close',
  cancel: 'cancel',
  menu: 'menu',
  more_vert: 'more_vert',
  account_circle: 'account_circle',
  group_add: 'group_add',
  how_to_reg: 'how_to_reg',
  share: 'share',
  content_copy: 'content_copy',
  event: 'event',
  place: 'place',
  directions: 'directions',
  history: 'history',
  undo: 'undo',
  schedule: 'schedule',
  delete: 'delete',
  edit: 'edit',
  add: 'add',
  search: 'search',
  mail: 'mail',
  phone: 'phone',
  palette: 'palette',
  dark_mode: 'dark_mode',
  light_mode: 'light_mode',
  logout: 'logout',
  link: 'link',
  block: 'block',
  send: 'send',
  arrow_back: 'arrow_back',
  arrow_forward: 'arrow_forward',
  save: 'save',
  download: 'download',
  print: 'print',
  add_circle: 'add_circle',
  delete_outline: 'delete_outline',
  edit_note: 'edit_note',
  lock: 'lock',
  checklist: 'checklist',
  person: 'person',
  group: 'group',
  notifications_active: 'notifications_active',
  arrow_forward_ios: 'arrow_forward_ios',
  verified_user: 'verified_user',
  verified: 'verified',
  admin_panel_settings: 'admin_panel_settings',
  qr_code_2: 'qr_code_2',
  pix: 'pix',
  diversity_3: 'diversity_3',
  shopping_cart: 'shopping_cart',
  person_add: 'person_add',
  expand_more: 'expand_more',
  unfold_more: 'unfold_more',
  unfold_less: 'unfold_less',
  login: 'login',
  cloud_off: 'cloud_off',
  home: 'home',
  calendar_month: 'calendar_month',
  brightness_auto: 'brightness_auto',
  assignment: 'assignment',
  auto_awesome: 'auto_awesome',
  remove: 'remove',
  lock_open: 'lock_open',
  check: 'check',
  chevron_right: 'chevron_right',
  event_available: 'event_available',
  calendar_today: 'calendar_today',
  redeem: 'redeem',
  visibility: 'visibility',
  arrow_upward: 'arrow_upward',
  arrow_downward: 'arrow_downward',
  notifications: 'notifications',
  handshake: 'handshake',
  link_off: 'link_off',
};

@Component({
  selector: 'org-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  templateUrl: './org-icon.component.html',
  styleUrl: './org-icon.component.scss',
})
export class OrgIconComponent {
  public readonly name = input.required<OrgIconName>();
  public readonly size = input<OrgIconSize>('md');
  public readonly color = input('var(--org-on-surface-variant)');
  protected readonly materialIcon = computed(() => ORG_ICON_MAP[this.name()]);
  protected readonly sizeToken = computed(() => `var(--org-icon-size-${this.size()})`);
}
