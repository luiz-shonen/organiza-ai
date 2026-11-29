import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SecretSantaRevealContainer } from './secret-santa-reveal.container';
import {
  EventService,
  AuthService,
  ConfettiService,
  InboxService,
  SecretSantaService,
  UserService,
} from '../../core/services';
import type { SecretSantaReveal } from '../../core/models';

describe('SecretSantaRevealContainer', () => {
  let fixture: ComponentFixture<SecretSantaRevealContainer>;
  const getReveal = vi.fn();
  const openReveal = vi.fn();
  const renewLink = vi.fn();
  const markRead = vi.fn();
  const publicName = vi.fn();
  const getEventById = vi.fn(() => Promise.resolve<{ id: string; createdBy: string } | null>(null));
  const currentUser = vi.fn();
  const confetti = { fireCelebration: vi.fn() };
  const el = () => fixture.nativeElement as HTMLElement;
  const byTestId = (id: string) => el().querySelector(`[data-testid="${id}"]`);

  const reveal: SecretSantaReveal = {
    eventId: 'evt-1',
    eventTitle: 'Natal 2026 da família',
    eventDate: '2026-12-24T20:00:00.000Z',
    giverName: 'Jéssica Melo',
    receiverName: 'Luiz',
    receiverGiftOptions: ['Chinelo, cor verde, tamanho 36'],
    createdAt: '2026-11-16T20:00:00.000Z',
  };

  async function open(token: string): Promise<void> {
    fixture = TestBed.createComponent(SecretSantaRevealContainer);
    fixture.componentRef.setInput('token', token);
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  beforeEach(async () => {
    getReveal.mockReset();
    openReveal.mockReset().mockResolvedValue(undefined);
    renewLink.mockReset();
    markRead.mockReset().mockResolvedValue(undefined);
    publicName.mockReset().mockResolvedValue('');
    currentUser.mockReset().mockReturnValue(null);
    confetti.fireCelebration.mockReset();
    await TestBed.configureTestingModule({
      imports: [SecretSantaRevealContainer],
      providers: [
        provideRouter([]),
        {
          provide: SecretSantaService,
          // Older links carry names already: described as they are.
          useValue: {
            getReveal,
            openReveal,
            renewLink,
            describeReveal: (r: unknown) => Promise.resolve(r),
          },
        },
        { provide: ConfettiService, useValue: confetti },
        { provide: AuthService, useValue: { currentUser, loading: () => false } },
        { provide: InboxService, useValue: { markRead } },
        { provide: UserService, useValue: { publicName } },
        { provide: EventService, useValue: { getEventById } },
      ],
    }).compileComponents();
  });

  const press = (testId: string) =>
    (
      el().querySelector(
        `[data-testid="${testId}"] button, button[data-testid="${testId}"]`,
      ) as HTMLButtonElement
    ).click();

  /** Opens the link and answers "Sou a Jéssica, mostrar". */
  async function openAsGiver(token: string): Promise<void> {
    await open(token);
    press('secret-santa-confirm-btn');
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  it('first says whose link it is, and shows or spends nothing before they confirm', async () => {
    getReveal.mockResolvedValue(reveal);
    await open('tok-1');
    expect(byTestId('secret-santa-confirm')?.textContent).toContain('Este link é de');
    expect(byTestId('secret-santa-owner')?.textContent?.trim()).toBe('Jéssica Melo');
    expect(byTestId('secret-santa-confirm')?.textContent).toContain(
      'Se você não é Jéssica, não abra: devolva o link para quem enviou.',
    );
    expect(byTestId('secret-santa-confirm-btn')?.textContent).toContain('Sou Jéssica, mostrar');
    expect(openReveal).not.toHaveBeenCalled();
    expect(byTestId('secret-santa-receiver')).toBeNull();
    expect(el().textContent).not.toContain('Luiz');
  });

  it('does not ask the giver signed in to their own account', async () => {
    currentUser.mockReturnValue({ uid: 'jessica-uid', isAnonymous: false });
    getReveal.mockResolvedValue({ ...reveal, giverUid: 'jessica-uid' });
    await open('tok-1');
    expect(byTestId('secret-santa-confirm')).toBeNull();
    expect(byTestId('secret-santa-receiver')?.textContent).toContain('Luiz');
  });

  it('says a link of another account is personal, and offers to sign in', async () => {
    getReveal.mockRejectedValue(new Error('Missing or insufficient permissions.'));
    await open('tok-1');
    expect(byTestId('secret-santa-locked')?.textContent).toContain('Este link é pessoal');
    expect(byTestId('secret-santa-sign-in-btn')).not.toBeNull();
    expect(el().textContent).not.toContain('Link não encontrado');

    currentUser.mockReturnValue({ uid: 'other-uid', isAnonymous: false });
    await open('tok-1');
    expect(byTestId('secret-santa-locked')?.textContent).toContain('você entrou com outra conta');
    expect(byTestId('secret-santa-sign-in-btn')).toBeNull();
  });

  it('opening the link celebrates and shows whom they drew, with the gift options below', async () => {
    getReveal.mockResolvedValue(reveal);
    await openAsGiver('tok-1');
    expect(getReveal).toHaveBeenCalledWith('tok-1');
    expect(byTestId('secret-santa-greeting')?.textContent).toContain('Salve, Jéssica!');
    expect(el().textContent).toContain('Natal 2026 da família');
    expect(byTestId('secret-santa-receiver')?.textContent).toContain('Luiz');
    expect(byTestId('secret-santa-gifts')?.textContent).toContain('Chinelo, cor verde, tamanho 36');
    // Each idea is numbered; its magnifier opens "Onde procurar?" with six stores, new tab each.
    const search = byTestId('secret-santa-gift-search') as HTMLButtonElement;
    expect(search.getAttribute('aria-label')).toBe(
      'Buscar Chinelo, cor verde, tamanho 36 nas lojas',
    );
    expect(byTestId('secret-santa-stores')).toBeNull();
    search.click();
    fixture.detectChanges();
    const stores = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>(
        '[data-testid="secret-santa-store"]',
      ),
    );
    expect(
      stores.map((link) => link.querySelector('.reveal-stores__name')?.textContent?.trim()),
    ).toEqual(['Mercado Livre', 'Amazon', 'Shopee', 'Magalu', 'AliExpress', 'Google']);
    expect(stores[0].href).toContain('lista.mercadolivre.com.br/Chinelo');
    expect(stores[2].href).toContain('shopee.com.br/search?keyword=Chinelo');
    expect(stores[2].target).toBe('_blank');

    // The chosen store opens in a new tab, closes the sheet and leads the list next time.
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    stores[2].click();
    fixture.detectChanges();
    expect(open).toHaveBeenCalledWith(
      expect.stringContaining('shopee.com.br/search?keyword=Chinelo'),
      '_blank',
      'noopener,noreferrer',
    );
    open.mockRestore();
    expect(byTestId('secret-santa-stores')).toBeNull();
    search.click();
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('[data-testid="secret-santa-store"]')
        ?.textContent?.trim(),
    ).toContain('Shopee');
    localStorage.removeItem('organizaai.giftStore');
    expect(confetti.fireCelebration).toHaveBeenCalledTimes(1);
  });

  it('hides the name when someone is looking, and shows it again with another party', async () => {
    getReveal.mockResolvedValue(reveal);
    await openAsGiver('tok-1');
    press('secret-santa-hide-btn');
    fixture.detectChanges();
    expect(byTestId('secret-santa-receiver')).toBeNull();

    press('secret-santa-reveal-btn');
    fixture.detectChanges();
    expect(byTestId('secret-santa-receiver')?.textContent).toContain('Luiz');
    expect(confetti.fireCelebration).toHaveBeenCalledTimes(2);
  });

  it('explains when the link no longer exists (the draw was redone)', async () => {
    getReveal.mockResolvedValue(null);
    await open('old-token');
    expect(el().textContent).toContain('Link não encontrado');
  });

  it('spends the link on the first visit and warns to write the name down', async () => {
    getReveal.mockResolvedValue(reveal);
    await openAsGiver('tok-1');
    expect(openReveal).toHaveBeenCalledWith('tok-1', false, false);
    expect(byTestId('secret-santa-once-warning')?.textContent).toContain(
      'Este link só abre uma vez.',
    );
  });

  it("names the link's owner as their profile is now, when the link is tied to an account", async () => {
    getReveal.mockResolvedValue({ ...reveal, giverUid: 'u-jessica' });
    publicName.mockResolvedValue('Jéssica Araújo');
    currentUser.mockReturnValue({ uid: 'someone-else', isAnonymous: false });
    await open('tok-1');
    expect(publicName).toHaveBeenCalledWith('u-jessica');
    expect(byTestId('secret-santa-owner')?.textContent?.trim()).toBe('Jéssica Araújo');
  });

  it('says the link expired when it was opened before, without the name', async () => {
    getReveal.mockResolvedValue({
      ...reveal,
      receiverName: '',
      receiverGiftOptions: [],
      openedAt: '2026-11-16T23:49:00.000Z',
    });
    await open('tok-1');
    expect(openReveal).not.toHaveBeenCalled();
    expect(byTestId('secret-santa-expired')?.textContent).toContain('Este link já foi aberto');
    expect(byTestId('secret-santa-expired')?.textContent).toContain('Gere um novo link');
    expect(byTestId('secret-santa-not-me')?.textContent).toContain(
      'o sorteio precisa ser feito de novo',
    );
    expect(byTestId('secret-santa-greeting')?.textContent).toContain('Olá, Jéssica!');
    expect(byTestId('secret-santa-receiver')).toBeNull();
    expect(confetti.fireCelebration).not.toHaveBeenCalled();
  });

  it('opens a link of the account again in it, as often as they like', async () => {
    currentUser.mockReturnValue({ uid: 'jessica-uid', isAnonymous: false });
    getReveal.mockResolvedValue({
      ...reveal,
      giverUid: 'jessica-uid',
      openedAt: '2026-11-16T23:49:00.000Z',
    });
    await open('tok-1');
    expect(byTestId('secret-santa-expired')).toBeNull();
    expect(byTestId('secret-santa-receiver')?.textContent).toContain('Luiz');
    expect(openReveal).not.toHaveBeenCalled();
    expect(byTestId('secret-santa-once-warning')?.textContent).toContain('Este link é só seu');
  });

  it('makes a new link with the same person from a spent link without an account', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    renewLink.mockResolvedValue('tok-2');
    getReveal.mockResolvedValue({
      ...reveal,
      receiverName: '',
      receiverGiftOptions: [],
      openedAt: '2026-11-16T23:49:00.000Z',
    });
    await open('tok-1');
    press('secret-santa-renew-btn');
    await fixture.whenStable();
    expect(renewLink).toHaveBeenCalledWith('tok-1');
    expect(navigate).toHaveBeenCalledWith(['/amigo-oculto', 'tok-2']);
  });

  it('offers no new link for an account link spent before (its result was erased)', async () => {
    currentUser.mockReturnValue({ uid: 'jessica-uid', isAnonymous: false });
    getReveal.mockResolvedValue({
      ...reveal,
      giverUid: 'jessica-uid',
      receiverName: '',
      receiverGiftOptions: [],
      openedAt: '2026-11-16T23:49:00.000Z',
    });
    await open('tok-1');
    expect(byTestId('secret-santa-expired')?.textContent).toContain('peça um novo link');
    expect(byTestId('secret-santa-renew-btn')).toBeNull();
  });

  it('never offers the organizer a new link here (they cannot read who drew whom): the eye on their row', async () => {
    currentUser.mockReturnValue({ uid: 'jessica-uid', isAnonymous: false });
    getEventById.mockResolvedValueOnce({ id: 'evt-1', createdBy: 'jessica-uid' });
    getReveal.mockResolvedValue({ ...reveal, openedAt: '2026-11-16T23:49:00.000Z' });
    await open('tok-1');
    expect(byTestId('secret-santa-expired')?.textContent).toContain('Você organiza este evento');
    expect(byTestId('secret-santa-renew-btn')).toBeNull();
  });

  it('says the link expired when it was opened elsewhere a moment ago', async () => {
    getReveal.mockResolvedValue(reveal);
    openReveal.mockRejectedValue(new Error('Missing or insufficient permissions.'));
    await openAsGiver('tok-1');
    expect(byTestId('secret-santa-expired')).not.toBeNull();
    expect(byTestId('secret-santa-receiver')).toBeNull();
  });

  it('marks the in-app notice of the event as read when a signed-in member opens the link', async () => {
    currentUser.mockReturnValue({ uid: 'jessica-uid', isAnonymous: false });
    getReveal.mockResolvedValue(reveal);
    await openAsGiver('tok-1');
    expect(markRead).toHaveBeenCalledWith('jessica-uid', 'secret-santa_evt-1');
  });

  it('opens the same way for a visitor who is not signed in', async () => {
    getReveal.mockResolvedValue(reveal);
    await openAsGiver('tok-1');
    expect(byTestId('secret-santa-receiver')?.textContent).toContain('Luiz');
    expect(markRead).not.toHaveBeenCalled();
  });
});
