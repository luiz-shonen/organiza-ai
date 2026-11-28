import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ComponentRef, WritableSignal, signal } from '@angular/core';
import { Router } from '@angular/router';

type MockCurrentUser = Record<string, unknown> | null;

/** Lets the drawer's onComplete, which the mock does not await, run to the end. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
import { BehaviorSubject, of } from 'rxjs';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { EventDetailContainer } from './event-detail.container';
import type { GuestHousehold } from '../../core/utils';
import { FeedbackService, OrgDialogService } from '../../shared/ui';

// The organizers' share panel draws a QR code on a canvas, which the test DOM does not have.
vi.mock('qrcode', () => ({
  default: {
    toCanvas: vi.fn().mockResolvedValue(undefined),
  },
}));
import {
  EventService,
  ItemService,
  GuestService,
  AuthService,
  UserService,
  FamilyService,
  ConfettiService,
  SeasonalThemeService,
  DrawerService,
  ClaimService,
  SecretSantaService,
  InboxService,
} from '../../core/services';
import {
  PartyEvent,
  PartyItem,
  Guest,
  FamilyMember,
  EventClaims,
  SecretSantaParticipant,
  type AppNotification,
} from '../../core/models';

describe('EventDetailContainer', () => {
  let component: EventDetailContainer;
  let componentRef: ComponentRef<EventDetailContainer>;
  let fixture: ComponentFixture<EventDetailContainer>;

  let mockEventService: {
    getEvent: ReturnType<typeof vi.fn>;
    getEventById: ReturnType<typeof vi.fn>;
  };
  let mockItemService: {
    listItems: ReturnType<typeof vi.fn>;
    unclaimItem: ReturnType<typeof vi.fn>;
  };
  let mockGuestService: {
    listGuests: ReturnType<typeof vi.fn>;
    batchConfirmRsvp: ReturnType<typeof vi.fn>;
    cancelRsvp: ReturnType<typeof vi.fn>;
    getGuestByPhone: ReturnType<typeof vi.fn>;
    saveDecline: ReturnType<typeof vi.fn>;
    listDeclines: ReturnType<typeof vi.fn>;
    removeDecline: ReturnType<typeof vi.fn>;
  };
  let mockFamilyService: {
    getFamilyMembers: ReturnType<typeof vi.fn>;
  };
  let currentUserSignal: WritableSignal<MockCurrentUser>;
  let mockAuthService: {
    currentUser: WritableSignal<MockCurrentUser>;
    displayName: () => string;
    isSuperAdmin: WritableSignal<boolean>;
    loginWithGoogle: ReturnType<typeof vi.fn>;
  };
  let mockUserService: {
    upsertProfile: ReturnType<typeof vi.fn>;
    rememberInvitedEvent: ReturnType<typeof vi.fn>;
    getDeclinedEvents: ReturnType<typeof vi.fn>;
    publicProfiles: ReturnType<typeof vi.fn>;
    setDeclined: ReturnType<typeof vi.fn>;
    setAttending: ReturnType<typeof vi.fn>;
    getProfile: ReturnType<typeof vi.fn>;
    rememberCompanions: ReturnType<typeof vi.fn>;
  };
  let mockConfettiService: {
    fireSuccessConfetti: ReturnType<typeof vi.fn>;
  };
  let mockSeasonalThemeService: {
    evaluateEventTheme: ReturnType<typeof vi.fn>;
    resetToAuto: ReturnType<typeof vi.fn>;
    config: () => { activeTheme: string };
  };
  let mockFeedback: {
    success: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
    info: ReturnType<typeof vi.fn>;
  };
  let mockDialogs: {
    confirm: ReturnType<typeof vi.fn>;
    choose: ReturnType<typeof vi.fn>;
    alert: ReturnType<typeof vi.fn>;
  };
  let mockDrawerService: { open: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> };
  let rsvpResult: {
    name: string;
    phone: string;
    companions: never[];
    selectedFamilyMembers: FamilyMember[];
  };

  const mockEvent: PartyEvent = {
    id: 'evt-123',
    title: 'Churrasco da Firma',
    description: 'Comemoração de fim de ano',
    date: '2099-12-15T18:00:00.000Z',
    location: 'Espaço Gourmet',
    pixKey: 'churras@firma.com',
    pixType: 'Email',
    estimatedBudget: 800,
    status: 'active',
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-01T00:00:00.000Z',
  };

  const mockGuests: Guest[] = [
    {
      id: 'usr-1',
      uid: 'usr-1',
      name: 'Lucas Dev',
      email: 'lucas@gmail.com',
      isConfirmed: true,
      confirmedAt: '2026-08-19T00:00:00.000Z',
      companionsCount: 1,
    },
  ];

  const mockItems: PartyItem[] = [
    {
      id: 'item-1',
      name: 'Picanha',
      quantity: 2,
      claimedBy: null,
    },
  ];

  let mockClaimsSubject: BehaviorSubject<EventClaims[]>;
  let mockClaimService: {
    listClaims: ReturnType<typeof vi.fn>;
    saveClaims: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    currentUserSignal = signal(null);
    mockClaimsSubject = new BehaviorSubject<EventClaims[]>([]);
    mockClaimService = {
      listClaims: vi.fn().mockReturnValue(mockClaimsSubject.asObservable()),
      saveClaims: vi.fn().mockResolvedValue(undefined),
    };

    mockEventService = {
      getEvent: vi.fn().mockReturnValue(of(mockEvent)),
      // The notices to who organizes read the event once.
      getEventById: vi.fn().mockResolvedValue(mockEvent),
    };
    mockItemService = {
      listItems: vi.fn().mockReturnValue(of(mockItems)),
      unclaimItem: vi.fn().mockResolvedValue(undefined),
    };
    mockGuestService = {
      listGuests: vi.fn().mockReturnValue(of(mockGuests)),
      saveDecline: vi.fn().mockResolvedValue(undefined),
      listDeclines: vi.fn().mockReturnValue(of([])),
      removeDecline: vi.fn().mockResolvedValue(undefined),
      batchConfirmRsvp: vi.fn().mockResolvedValue(undefined),
      cancelRsvp: vi.fn().mockResolvedValue(undefined),
      getGuestByPhone: vi.fn().mockResolvedValue(null),
    };
    mockFamilyService = {
      getFamilyMembers: vi.fn().mockResolvedValue([]),
    };
    mockAuthService = {
      currentUser: currentUserSignal,
      displayName: () => String(currentUserSignal()?.['displayName'] ?? ''),
      isSuperAdmin: signal(false),
      loginWithGoogle: vi.fn().mockImplementation(async () => {
        currentUserSignal.set({
          uid: 'usr-1',
          displayName: 'Lucas Dev',
          email: 'lucas@gmail.com',
          photoURL: 'https://photo.jpg',
          isAnonymous: false,
        });
      }),
    };
    mockUserService = {
      upsertProfile: vi.fn().mockResolvedValue(undefined),
      rememberInvitedEvent: vi.fn().mockResolvedValue(undefined),
      getDeclinedEvents: vi.fn().mockResolvedValue([]),
      publicProfiles: vi.fn().mockResolvedValue({}),
      setDeclined: vi.fn().mockResolvedValue(undefined),
      setAttending: vi.fn().mockResolvedValue(undefined),
      getProfile: vi.fn().mockResolvedValue(null),
      rememberCompanions: vi.fn().mockResolvedValue(undefined),
    };
    mockConfettiService = {
      fireSuccessConfetti: vi.fn(),
    };
    mockSeasonalThemeService = {
      evaluateEventTheme: vi.fn(),
      resetToAuto: vi.fn(),
      config: () => ({ activeTheme: 'default' }),
    };
    mockFeedback = {
      success: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
    };
    rsvpResult = {
      name: 'Lucas Dev',
      phone: '11999998888',
      companions: [],
      selectedFamilyMembers: [],
    };
    mockDialogs = {
      confirm: vi.fn().mockReturnValue(of(true)),
      choose: vi.fn().mockReturnValue(of('confirm')),
      alert: vi.fn().mockReturnValue(of(true)),
    };
    mockDrawerService = {
      open: vi.fn((request: { onComplete?: (result: typeof rsvpResult) => void }) =>
        request.onComplete?.(rsvpResult),
      ),
      close: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [EventDetailContainer],
      providers: [
        { provide: EventService, useValue: mockEventService },
        { provide: ItemService, useValue: mockItemService },
        { provide: GuestService, useValue: mockGuestService },
        { provide: FamilyService, useValue: mockFamilyService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: UserService, useValue: mockUserService },
        { provide: ConfettiService, useValue: mockConfettiService },
        { provide: SeasonalThemeService, useValue: mockSeasonalThemeService },
        { provide: FeedbackService, useValue: mockFeedback },
        { provide: OrgDialogService, useValue: mockDialogs },
        { provide: DrawerService, useValue: mockDrawerService },
        { provide: ClaimService, useValue: mockClaimService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(EventDetailContainer);
    component = fixture.componentInstance;
    componentRef = fixture.componentRef;
    componentRef.setInput('id', 'evt-123');
  });

  it('should be created and load event, items, and guests on init', () => {
    fixture.detectChanges();

    expect(component).toBeTruthy();
    expect(mockEventService.getEvent).toHaveBeenCalledWith('evt-123');
    expect(mockItemService.listItems).toHaveBeenCalledWith('evt-123');
    expect(mockGuestService.listGuests).toHaveBeenCalledWith('evt-123');
    expect(mockSeasonalThemeService.evaluateEventTheme).toHaveBeenCalledWith(
      mockEvent.date,
      mockEvent.title,
      mockEvent.category,
    );
  });

  it('does not ask the organizer to confirm presence at their own event', () => {
    currentUserSignal.set({ uid: 'owner-1', displayName: 'Ana', isAnonymous: false });
    mockEventService.getEvent.mockReturnValue(of({ ...mockEvent, createdBy: 'owner-1' }));
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('app-rsvp-card')).toBeNull();

    currentUserSignal.set({ uid: 'guest-1', displayName: 'Bia', isAnonymous: false });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('app-rsvp-card')).toBeTruthy();
  });

  it('offers "Editar evento" to the organizer only until the event starts', () => {
    currentUserSignal.set({ uid: 'owner-1', displayName: 'Ana', isAnonymous: false });
    mockEventService.getEvent.mockReturnValue(of({ ...mockEvent, createdBy: 'owner-1' }));
    fixture.detectChanges();
    const editButton = () =>
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="edit-event-btn"]');
    expect(editButton()).toBeTruthy();

    component['event'].set({
      ...mockEvent,
      createdBy: 'owner-1',
      date: '2020-12-15T18:00:00.000Z',
    });
    fixture.detectChanges();
    expect(editButton()).toBeNull();
    expect(component['canEdit']()).toBe(true);
  });

  it("puts the event on the invited member's Início once, and never for the organizer", () => {
    currentUserSignal.set({ uid: 'owner-1', displayName: 'Ana', isAnonymous: false });
    mockEventService.getEvent.mockReturnValue(of({ ...mockEvent, createdBy: 'owner-1' }));
    fixture.detectChanges();
    expect(mockUserService.rememberInvitedEvent).not.toHaveBeenCalled();

    currentUserSignal.set({ uid: 'guest-1', displayName: 'Bia', isAnonymous: false });
    fixture.detectChanges();
    fixture.detectChanges();
    expect(mockUserService.rememberInvitedEvent).toHaveBeenCalledTimes(1);
    expect(mockUserService.rememberInvitedEvent).toHaveBeenCalledWith('guest-1', 'evt-123');
  });

  it('uses named companion arrays first and retains legacy counts in the guest total', () => {
    fixture.detectChanges();
    component['guests'].set([
      {
        id: 'named-guest',
        name: 'Ana',
        isConfirmed: true,
        confirmedAt: '2026-08-21T00:00:00.000Z',
        companions: [{ name: 'Bia' }, { name: 'Caio' }],
        companionsCount: 99,
      },
      {
        id: 'legacy-guest',
        name: 'Davi',
        isConfirmed: true,
        confirmedAt: '2026-08-21T00:00:00.000Z',
        companionsCount: 2,
      },
    ]);

    expect(component['guestCount']()).toBe(6);
  });

  it('"Participantes" opens the editor on the amigo oculto step', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component['onEditSecretSanta']();
    expect(navigate).toHaveBeenCalledWith(['/meus-eventos/evento', 'evt-123'], {
      queryParams: { passo: 'amigo-oculto' },
    });
  });

  describe('the amigo oculto for who organizes', () => {
    const santaEvent: PartyEvent = {
      ...mockEvent,
      createdBy: 'owner-1',
      secretSanta: { enabled: true, giftOptions: true, maxGiftOptions: 3 },
    };
    const participant = (id: string, name: string): SecretSantaParticipant => ({
      id,
      name,
      phone: '',
      giftOptions: ['Livro'],
    });

    beforeEach(() => {
      currentUserSignal.set({ uid: 'owner-1', displayName: 'Ana', isAnonymous: false });
    });

    it('shows no "Sorteio feito" card on the page: the link lives in the amigo oculto card', () => {
      const notice: AppNotification = {
        id: 'secret-santa_evt-123',
        kind: 'secret-santa',
        eventId: 'evt-123',
        title: 'Sorteio do amigo oculto feito!',
        body: 'O sorteio do amigo oculto de Natal foi feito.',
        actionLabel: 'Ver quem eu tirei',
        actionUrl: '/amigo-oculto/tok',
        createdAt: '2026-11-28T10:00:00.000Z',
        readAt: null,
      };
      vi.spyOn(TestBed.inject(InboxService), 'watch').mockReturnValue(of(notice));
      mockEventService.getEvent.mockReturnValue(of(santaEvent));
      fixture.detectChanges();

      expect(
        (fixture.nativeElement as HTMLElement).querySelector('app-notification-card'),
      ).toBeNull();
    });

    it('keeps the list in sight, read-only, in the one amigo oculto card once it is locked', () => {
      mockEventService.getEvent.mockReturnValue(of(santaEvent));
      fixture.detectChanges();
      component['allSecretSantaParticipants'].set([
        participant('p1', 'Bia'),
        participant('p2', 'Caio'),
      ]);
      component['event'].set({
        ...santaEvent,
        secretSanta: { ...santaEvent.secretSanta!, drawnAt: '2026-11-28T10:00:00.000Z' },
      });
      fixture.detectChanges();

      const page = fixture.nativeElement as HTMLElement;
      expect(component['secretSantaListOpen']()).toBe(false);
      expect(page.querySelectorAll('[data-testid="secret-santa-card"]').length).toBe(1);
      expect(page.querySelector('[data-testid="secret-santa-roster"]')).toBeNull();
      const list = page.querySelector('[data-testid="secret-santa-people"]');
      expect(list?.textContent).toContain('Bia');
      expect(list?.querySelector('[aria-label="Remover Bia"]')).toBeNull();
    });

    it("ties the owner's own entry to their account and shows them their link", () => {
      mockEventService.getEvent.mockReturnValue(of(santaEvent));
      fixture.detectChanges();
      component['allSecretSantaParticipants'].set([
        { ...participant('random-id', 'Jéssica Melo'), guestId: 'owner-1' },
        participant('p2', 'Caio'),
      ]);
      component['secretSantaDraw'].set({
        drawnAt: '2026-11-28T10:00:00.000Z',
        participantIds: ['random-id', 'p2'],
        links: [
          {
            participantId: 'random-id',
            name: 'Jéssica Melo',
            phone: '',
            token: 'tok-own',
            receiverId: 'p2',
          },
          { participantId: 'p2', name: 'Caio', phone: '', token: 'tok-2', receiverId: 'random-id' },
        ],
      });

      expect(component['secretSantaAccounts']()['random-id']).toBe('owner-1');
      expect(component['secretSantaLinks']().find((l) => l.self)?.participantId).toBe('random-id');
    });

    it('sends a link of an account by WhatsApp saying it opens in the account', () => {
      mockEventService.getEvent.mockReturnValue(of(santaEvent));
      fixture.detectChanges();
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      const link = {
        participantId: 'p1',
        name: 'Bia',
        phone: '',
        url: 'https://x/amigo-oculto/tok',
        openedAt: null,
      };

      component['onSendSecretSanta']({ ...link, notifiedInApp: true });
      expect(decodeURIComponent(String(open.mock.calls[0][0]))).toContain('abre só na sua conta');

      component['onSendSecretSanta'](link);
      expect(decodeURIComponent(String(open.mock.calls[1][0]))).toContain('só abre uma vez');
    });
  });

  describe('adding someone to the amigo oculto by hand', () => {
    const inDraw: SecretSantaParticipant[] = [
      {
        id: 'rsvp_g1',
        name: 'Jéssica Melo',
        phone: '(11) 98888-1111',
        giftOptions: ['Livro de receitas'],
        joinedBy: 'g1',
      },
      { id: 'typed', name: 'Vó Maria', phone: '(11) 97777-2222', giftOptions: ['Chinelo'] },
    ];
    let santa: SecretSantaService;

    beforeEach(() => {
      santa = TestBed.inject(SecretSantaService);
      vi.spyOn(santa, 'addParticipant').mockResolvedValue('new');
      vi.spyOn(santa, 'updateParticipant').mockResolvedValue(undefined);
      component['allSecretSantaParticipants'].set(inDraw);
    });

    it.each([
      ['who joined with their account', 'jessica melo', ''],
      ['who was added by hand', 'Vó Maria', ''],
      ['with the same phone and first name', 'Vó', '11977772222'],
    ])(
      'only warns about someone already in the draw (%s): nothing is saved',
      async (_, name, phone) => {
        const saved = await component['saveNewSecretSantaParticipant']({
          name,
          phone,
          giftOptions: [],
        });

        expect(saved).toBe(false);
        expect(mockDialogs.alert).toHaveBeenCalledWith(
          expect.objectContaining({ title: 'Já está no amigo oculto' }),
        );
        expect(santa.addParticipant).not.toHaveBeenCalled();
        expect(santa.updateParticipant).not.toHaveBeenCalled();
      },
    );

    it('only warns about someone who confirmed the event with their account', async () => {
      component['guests'].set([
        {
          id: 'g9',
          uid: 'g9',
          name: 'Carla Gomes',
          phone: '(31) 98888-0000',
          isConfirmed: true,
          confirmedAt: '',
          companions: [{ name: 'Beto' }],
        },
      ]);

      for (const name of ['carla gomes', 'Beto']) {
        const saved = await component['saveNewSecretSantaParticipant']({
          name,
          phone: '',
          giftOptions: [],
        });
        expect(saved).toBe(false);
      }
      expect(mockDialogs.alert).toHaveBeenCalledTimes(2);
      expect(mockDialogs.alert).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Já confirmou presença' }),
      );
      expect(santa.addParticipant).not.toHaveBeenCalled();
    });

    it('adds someone the organizers put in "Confirmados" by hand: they have no account', async () => {
      component['guests'].set([
        {
          id: 'm1',
          name: 'Tio Zé',
          phone: '',
          isConfirmed: true,
          confirmedAt: '',
          addedBy: 'org',
        },
      ]);
      const ze = { name: 'Tio Zé', phone: '', giftOptions: [] };
      expect(await component['saveNewSecretSantaParticipant'](ze)).toBe(true);
      expect(santa.addParticipant).toHaveBeenCalledWith('evt-123', ze);
    });

    it('acts on the participant named by id, whatever order the list shows', async () => {
      // Saved order: Zeca first. Shown order (by name): Ana first.
      component['allSecretSantaParticipants'].set([
        { id: 'zeca', name: 'Zeca', phone: '', giftOptions: ['Meia'] },
        { id: 'ana', name: 'Ana', phone: '', giftOptions: ['Livro'] },
      ]);
      vi.spyOn(santa, 'removeParticipant').mockResolvedValue(undefined);
      vi.spyOn(santa, 'updateGiftOptions').mockResolvedValue(undefined);

      await component['removeSecretSantaParticipant']('ana');
      expect(mockDialogs.confirm).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Ana sai do amigo oculto deste evento.' }),
      );
      expect(santa.removeParticipant).toHaveBeenCalledWith('evt-123', 'ana');

      await component['onAddSecretSantaGift']({ participant: 'zeca', text: 'Boné' });
      expect(santa.updateGiftOptions).toHaveBeenCalledWith(
        'evt-123',
        expect.objectContaining({ id: 'zeca' }),
        ['Meia', 'Boné'],
      );
    });

    it('adds a new person, even one sharing a phone with someone in the draw', async () => {
      const ana = { name: 'Ana', phone: '(11) 97777-2222', giftOptions: [] };
      expect(await component['saveNewSecretSantaParticipant'](ana)).toBe(true);
      expect(santa.addParticipant).toHaveBeenCalledWith('evt-123', ana);
      expect(mockDialogs.alert).not.toHaveBeenCalled();
    });
  });

  describe('adding someone to "Confirmados" by hand', () => {
    let guestService: {
      addManualGuest: ReturnType<typeof vi.fn>;
      updateManualGuest: ReturnType<typeof vi.fn>;
    };

    beforeEach(() => {
      guestService = mockGuestService as unknown as typeof guestService;
      guestService.addManualGuest = vi.fn().mockResolvedValue('new');
      guestService.updateManualGuest = vi.fn().mockResolvedValue(undefined);
      currentUserSignal.set({ uid: 'org', displayName: 'Org', isAnonymous: false });
      component['guests'].set([
        {
          id: 'g9',
          uid: 'g9',
          name: 'Carla Gomes',
          phone: '(31) 98888-0000',
          isConfirmed: true,
          confirmedAt: '',
        },
        {
          id: 'm1',
          name: 'Tio Zé',
          phone: '(11) 95555-0000',
          isConfirmed: true,
          confirmedAt: '',
          addedBy: 'org',
          companions: [{ name: 'Tia Lu' }],
        },
      ]);
    });

    it.each([
      ['who confirmed with their account', 'Carla Gomes', []],
      ['who was added by hand', 'tio ze', []],
      ['who comes along with someone', 'Ana', ['Tia Lu']],
    ])('only warns about someone already on the list (%s)', async (_, name, companions) => {
      const saved = await component['saveManualGuest'](
        { name, phone: '', companions, relatives: [] },
        null,
      );
      expect(saved).toBe(false);
      expect(mockDialogs.alert).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Já está na lista' }),
      );
      expect(guestService.addManualGuest).not.toHaveBeenCalled();
    });

    it('lets a hand-added person be edited without warning about themself', async () => {
      const ze = {
        name: 'Tio Zé',
        phone: '(11) 95555-0000',
        companions: ['Tia Lu', 'Nina'],
        relatives: [],
      };
      const household = { id: 'm1', members: [] } as unknown as GuestHousehold;
      expect(await component['saveManualGuest'](ze, household)).toBe(true);
      expect(guestService.updateManualGuest).toHaveBeenCalledWith('evt-123', 'm1', ze, [], 'org');
      expect(mockDialogs.alert).not.toHaveBeenCalled();
    });
  });

  describe('RSVP 1-Touch flow', () => {
    it('signs a visitor in with Google right there, then goes on to the answer', async () => {
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      fixture.detectChanges();

      await component['onConfirmRsvp']();
      await settle();

      expect(mockAuthService.loginWithGoogle).toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalledWith(['/login'], expect.anything());
      expect(mockDrawerService.open).toHaveBeenCalled();
    });

    it('stays put when the visitor closes the Google pop-up', async () => {
      mockAuthService.loginWithGoogle.mockRejectedValueOnce({ code: 'auth/popup-closed-by-user' });
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      fixture.detectChanges();

      await component['onConfirmRsvp']();
      await settle();

      expect(navigate).not.toHaveBeenCalled();
      expect(mockDrawerService.open).not.toHaveBeenCalled();
    });

    it('falls back to the sign-in page when the pop-up cannot open', async () => {
      mockAuthService.loginWithGoogle.mockRejectedValueOnce({ code: 'auth/popup-blocked' });
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      fixture.detectChanges();

      await component['onConfirmRsvp']();
      await settle();

      expect(navigate).toHaveBeenCalledWith(['/login'], {
        queryParams: { redirect: '/evento/evt-123' },
      });
      expect(mockDrawerService.open).not.toHaveBeenCalled();
    });

    it('opens the RSVP drawer and persists the verified attendee through the batch contract', async () => {
      currentUserSignal.set({
        uid: 'usr-google-99',
        displayName: 'Mariana',
        email: 'mariana@gmail.com',
        photoURL: '',
        isAnonymous: false,
      });
      fixture.detectChanges();

      mockUserService.getProfile.mockResolvedValueOnce({ name: 'Mariana Souza', phone: '' });

      await component['onConfirmRsvp']();
      await settle();

      expect(mockAuthService.loginWithGoogle).not.toHaveBeenCalled();
      expect(mockDrawerService.open).toHaveBeenCalled();
      // The profile name wins over anything the drawer returns: the RSVP never renames.
      expect(mockGuestService.batchConfirmRsvp).toHaveBeenCalledWith(
        'evt-123',
        expect.objectContaining({
          uid: 'usr-google-99',
          companions: [],
        }),
        [],
        [],
      );
      // Named by the account's profile: the answer carries no copied e-mail or photo.
      const [, primary] = mockGuestService.batchConfirmRsvp.mock.calls[0];
      expect(primary).not.toHaveProperty('email');
      expect(primary).not.toHaveProperty('photoUrl');
      expect(mockConfettiService.fireSuccessConfetti).toHaveBeenCalled();
    });

    it('uses the profile phone and asks before the RSVP changes it', async () => {
      currentUserSignal.set({ uid: 'usr-1', displayName: 'Lucas', isAnonymous: false });
      mockUserService.getProfile.mockResolvedValue({ name: 'Lucas Dev', phone: '(11) 99999-8888' });
      fixture.detectChanges();

      rsvpResult = { ...rsvpResult, phone: '(11) 99999-8888' };
      await component['onConfirmRsvp']();
      await settle();
      expect(mockDialogs.confirm).not.toHaveBeenCalled();
      expect(mockUserService.upsertProfile).not.toHaveBeenCalled();

      mockDialogs.confirm.mockReturnValueOnce(of(false));
      rsvpResult = { ...rsvpResult, phone: '(31) 93434-8433' };
      mockGuestService.batchConfirmRsvp.mockClear();
      await component['onConfirmRsvp']();
      await settle();
      expect(mockDialogs.confirm).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Atualizar seu telefone?' }),
      );
      expect(mockGuestService.batchConfirmRsvp).not.toHaveBeenCalled();

      await component['onConfirmRsvp']();
      await settle();
      expect(mockGuestService.batchConfirmRsvp).toHaveBeenCalledWith(
        'evt-123',
        expect.objectContaining({ phone: '(31) 93434-8433' }),
        [],
        [],
      );
      expect(mockUserService.upsertProfile).toHaveBeenCalledWith('usr-1', {
        phone: '(31) 93434-8433',
      });
    });

    it('opens the RSVP drawer and performs batchConfirmRsvp when family members are present', async () => {
      const mockFamily: FamilyMember[] = [
        { id: 'f-1', name: 'Carla', relationship: 'spouse', createdAt: '' },
      ];
      mockFamilyService.getFamilyMembers.mockResolvedValue(mockFamily);

      rsvpResult = {
        name: 'Lucas Dev',
        phone: '11999998888',
        companions: [],
        selectedFamilyMembers: mockFamily,
      };

      currentUserSignal.set({
        uid: 'usr-1',
        displayName: 'Lucas Dev',
        email: 'lucas@gmail.com',
        photoURL: '',
        isAnonymous: false,
      });
      fixture.detectChanges();

      await component['onConfirmRsvp']();
      await settle();

      expect(mockDrawerService.open).toHaveBeenCalled();
      expect(mockGuestService.batchConfirmRsvp).toHaveBeenCalledWith(
        'evt-123',
        expect.objectContaining({ uid: 'usr-1' }),
        mockFamily,
        [],
      );
      expect(mockConfettiService.fireSuccessConfetti).toHaveBeenCalled();
    });
  });

  describe('Cancellation flow', () => {
    it('opens confirm dialog and invokes GuestService.cancelRsvp atomically when confirmed', async () => {
      currentUserSignal.set({
        uid: 'usr-1',
        isAnonymous: false,
      });
      fixture.detectChanges();

      await component['onCancelRsvp']();

      expect(mockDialogs.confirm).toHaveBeenCalled();
      expect(mockGuestService.cancelRsvp).toHaveBeenCalledWith(
        'evt-123',
        'usr-1',
        'usr-1',
        'usr-1',
      );
      await vi.waitFor(() =>
        expect(mockFeedback.success).toHaveBeenCalledWith('Sua presença foi cancelada.'),
      );
      expect(mockUserService.setDeclined).toHaveBeenCalledWith('usr-1', 'evt-123', true);
    });
  });

  describe('Item claiming with household claims', () => {
    const lucas = { uid: 'usr-1', displayName: 'Lucas Dev', isAnonymous: false };

    it('opens the "Eu levo" sheet with only the relatives confirmed for this event', async () => {
      currentUserSignal.set(lucas);
      mockFamilyService.getFamilyMembers.mockResolvedValue([
        { id: 'f1', name: 'Marta', relationship: 'child', createdAt: '' },
        { id: 'f2', name: 'Fernanda', relationship: 'sibling', createdAt: '' },
      ]);
      fixture.detectChanges();
      // Marta was confirmed with Lucas; Fernanda is in the family but not going.
      component['guests'].set([
        ...mockGuests,
        { id: 'usr-1_f1', name: 'Marta', primaryGuestId: 'usr-1', isConfirmed: true } as Guest,
      ]);

      await component['onClaimItemById']('item-1');

      expect(component['claimingEntry']()?.item.id).toBe('item-1');
      expect(component['claimPeople']()).toEqual([
        { id: null, name: 'Você' },
        { id: 'f1', name: 'Marta' },
      ]);
    });

    it('reads the family list only once, even when it is empty', async () => {
      currentUserSignal.set(lucas);
      fixture.detectChanges();

      await component['onClaimItemById']('item-1');
      component['closeClaimSheet']();
      await component['onClaimItemById']('item-1');

      expect(mockFamilyService.getFamilyMembers).toHaveBeenCalledTimes(1);
    });

    it('prompts to confirm presence first when user is not confirmed', async () => {
      currentUserSignal.set(null);
      fixture.detectChanges();

      await component['onClaimItemById']('item-1');

      expect(component['claimingEntry']()).toBeNull();
      expect(mockFeedback.info).toHaveBeenCalledWith('Por favor, confirme sua presença primeiro.');
    });

    it('adds to what the same person already brings and saves the household document', async () => {
      currentUserSignal.set(lucas);
      fixture.detectChanges();
      mockClaimsSubject.next([
        {
          id: 'usr-1',
          name: 'Lucas Dev',
          updatedAt: '',
          entries: [{ itemId: 'item-1', memberId: 'f1', who: 'Marta', quantity: 1, bought: false }],
        },
      ]);

      await component['onConfirmClaim']({
        itemId: 'item-1',
        quantity: 1,
        memberId: 'f1',
        who: 'Marta',
      });

      expect(mockClaimService.saveClaims).toHaveBeenCalledWith('evt-123', 'usr-1', [
        { itemId: 'item-1', memberId: 'f1', who: 'Marta', quantity: 2, bought: false },
      ]);
      expect(mockConfettiService.fireSuccessConfetti).toHaveBeenCalled();
    });

    it('removes a line from the family checklist', async () => {
      currentUserSignal.set(lucas);
      fixture.detectChanges();
      mockClaimsSubject.next([
        {
          id: 'usr-1',
          name: 'Lucas Dev',
          updatedAt: '',
          entries: [
            { itemId: 'item-1', memberId: null, who: 'Lucas Dev', quantity: 2, bought: false },
          ],
        },
      ]);

      await component['onRemoveClaim']({
        itemId: 'item-1',
        memberId: null,
        name: 'Picanha',
        quantityLabel: '2',
        who: 'Você',
        bought: false,
      });

      expect(mockClaimService.saveClaims).toHaveBeenCalledWith('evt-123', 'usr-1', []);
      expect(mockFeedback.success).toHaveBeenCalledWith('Item liberado.');
    });

    it('publishes the shared error when saving a claim fails', async () => {
      currentUserSignal.set(lucas);
      mockClaimService.saveClaims.mockRejectedValue(new Error('Claim failed'));
      fixture.detectChanges();

      await component['onConfirmClaim']({ itemId: 'item-1', quantity: 1, memberId: null, who: '' });

      expect(mockFeedback.error).toHaveBeenCalledWith(
        'Não foi possível assumir o item: erro inesperado (Claim failed).',
      );
    });
  });
});
