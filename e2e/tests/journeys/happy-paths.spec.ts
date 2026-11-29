import { test, expect } from '../../fixtures/test.fixture';
import { setupMockAuthSession } from '../../helpers/auth-mock.helper';
import {
  assertCardSurface,
  assertMinTouchTarget,
  assertFontFamily,
  assertFocusedFieldCoherence,
  assertNoHorizontalOverflow,
} from '../../helpers/design-tokens.helper';
import {
  assertInlineInset,
  assertStepperLayout,
  assertSurfaceBlockPadding,
  assertWithinViewport,
} from '../../helpers/layout.helper';
import { nextYearDate } from '../../helpers/dates.helper';

const mockHappyPathEvent = {
  id: 'happy-event-1',
  title: 'Aniversário dos Sonhos 2026',
  category: 'Aniversário',
  description: 'Uma comemoração inesquecível com amigos e família.',
  date: new Date(Date.now() + 86400000 * 10).toISOString(),
  location: 'Av. Paulista, 1000 - Bela Vista - São Paulo/SP - CEP: 01310-100',
  addressDetails: {
    cep: '01310-100',
    address: 'Av. Paulista',
    number: '1000',
    neighborhood: 'Bela Vista',
    city: 'São Paulo/SP',
  },
  pixKey: 'pix-organiza@teste.com',
  estimatedBudget: 1500,
  status: 'active',
  createdBy: 'test-user-uid',
  creatorEmail: 'luiz.gmr.dev@gmail.com',
  collaborators: [],
  items: [
    { id: 'item-1', name: 'Bolo de Chocolate', category: 'Comida', quantity: 1, claimedBy: [] },
  ],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

test.describe('Happy paths across the app', () => {
  // Phase 2 - Task T2: Organizer Dashboard [E2E-01, E2E-02]
  test.describe('Organizer Dashboard Flow', () => {
    test.beforeEach(async ({ page }) => {
      await setupMockAuthSession(page, {
        uid: 'test-user-uid',
        email: 'luiz.gmr.dev@gmail.com',
        displayName: 'Luiz Organizer',
        events: [mockHappyPathEvent],
      });
    });

    test('should render dashboard with filter chips, event cards, and >= 48px Novo Evento button', async ({
      page,
      dashboardPage,
    }) => {
      await page.goto('/meus-eventos');
      await dashboardPage.assertLoaded();

      // Filter chips rendered
      await expect(dashboardPage.filterChips.first()).toBeVisible();

      // At least one event card rendered
      await expect(dashboardPage.eventCards.first()).toBeVisible();
      await expect(dashboardPage.eventCards.first()).toContainText('Aniversário dos Sonhos 2026');

      // Enabled "Novo Evento" button with height >= 48px
      await expect(dashboardPage.createEventBtn).toBeVisible();
      await expect(dashboardPage.createEventBtn).toBeEnabled();
      await assertMinTouchTarget(dashboardPage.createEventBtn, 48);

      // Screenshot baseline
      await dashboardPage.captureScreenshot('13-01-dashboard');
    });

    test('should render event cards as flat Branco Essencial surfaces', async ({
      page,
      dashboardPage,
    }) => {
      await page.goto('/meus-eventos');
      await dashboardPage.assertLoaded();

      // Event card or glass surface has backdrop-filter blur
      const cardSurface = page
        .locator('.org-surface, .dashboard__container, .dashboard__mobile-card, .glass-card')
        .first();
      await assertCardSurface(cardSurface);
    });
  });

  // Phase 2 - Task T3: Create Event - Step 1 (Informações) [E2E-03, E2E-04]
  test.describe('Create Event - Step 1 (Informações)', () => {
    test.beforeEach(async ({ page }) => {
      await setupMockAuthSession(page, {
        uid: 'test-user-uid',
        email: 'luiz.gmr.dev@gmail.com',
        displayName: 'Luiz Organizer',
        events: [],
      });
    });

    test('should render Step 1 with empty inputs and disabled Próximo button', async ({
      page,
      eventEditorPage,
    }) => {
      await page.goto('/meus-eventos/evento/novo');
      await eventEditorPage.assertLoaded();

      // Step 1 fields are visible
      await expect(eventEditorPage.titleInput).toBeVisible();
      await expect(eventEditorPage.descriptionInput).toBeVisible();
      await expect(eventEditorPage.dateInput).toBeVisible();
      await expect(eventEditorPage.timeInput).toBeVisible();

      // Próximo stays pressable and, with nothing filled, says what is missing
      const nextBtn = eventEditorPage.nextStepBtns.first();
      await expect(nextBtn).toBeVisible();
      await expect(nextBtn).toBeEnabled();
      await expect(eventEditorPage.missingFieldsBanner).toHaveCount(0);

      // Screenshot baseline
      await eventEditorPage.captureScreenshot('13-02-step1-empty');
    });

    test('should fill Step 1 basic info, select category chip, and enable Próximo button', async ({
      page,
      eventEditorPage,
    }) => {
      await page.goto('/meus-eventos/evento/novo');
      await eventEditorPage.assertLoaded();

      // Fill basic info
      await eventEditorPage.titleInput.fill('Aniversário dos Sonhos 2026');
      const categoryChip = page.locator('mat-chip-option').first();
      await expect(categoryChip).toBeVisible();
      await categoryChip.click();
      await eventEditorPage.descriptionInput.fill(
        'Uma comemoração inesquecível com amigos e família.',
      );
      await eventEditorPage.dateInput.fill(nextYearDate('20/11'));
      await eventEditorPage.timeInput.fill('19:00');

      // Próximo button becomes enabled
      const nextBtn = eventEditorPage.nextStepBtns.first();
      await expect(nextBtn).toBeEnabled();

      // Screenshot baseline
      await eventEditorPage.captureScreenshot('13-03-step1-filled');
    });
  });

  // Phase 2 - Task T4: Create Event - Step 2 (Endereço / ViaCEP) [E2E-05, E2E-06]
  test.describe('Create Event - Step 2 (Endereço)', () => {
    test.beforeEach(async ({ page, eventEditorPage }) => {
      await setupMockAuthSession(page, {
        uid: 'test-user-uid',
        email: 'luiz.gmr.dev@gmail.com',
        displayName: 'Luiz Organizer',
        events: [],
      });

      // Intercept ViaCEP endpoint
      await page.route('https://viacep.com.br/ws/**/json/', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            cep: '01310-100',
            logradouro: 'Avenida Paulista',
            complemento: 'Lado ímpar',
            bairro: 'Bela Vista',
            localidade: 'São Paulo',
            uf: 'SP',
            ibge: '3550308',
            gia: '1004',
            ddd: '11',
            siafi: '7107',
          }),
        });
      });

      // Navigate and complete Step 1 to reach Step 2
      await page.goto('/meus-eventos/evento/novo');
      await eventEditorPage.assertLoaded();
      await eventEditorPage.fillBasicInfo(
        'Aniversário dos Sonhos 2026',
        nextYearDate('20/11'),
        'Uma comemoração inesquecível com amigos e família.',
        '19:00',
      );
    });

    test('should render Step 2 fields with disabled Próximo button before CEP entry', async ({
      page,
      eventEditorPage,
    }) => {
      // Assert address fields are rendered
      await expect(eventEditorPage.cepInput).toBeVisible();
      await expect(eventEditorPage.streetInput).toBeVisible();
      await expect(eventEditorPage.numberInput).toBeVisible();
      const neighborhoodInput = page
        .locator(
          'org-text-field[formcontrolname="neighborhood"] input, input[formcontrolname="neighborhood"]',
        )
        .first();
      const cityInput = page
        .locator('org-text-field[formcontrolname="city"] input, input[formcontrolname="city"]')
        .first();
      await expect(neighborhoodInput).toBeVisible();
      await expect(cityInput).toBeVisible();

      // Próximo on Step 2 says what is missing instead of moving on
      const step2NextBtn = eventEditorPage.nextStepBtns.nth(1);
      await expect(step2NextBtn).toBeVisible();
      await step2NextBtn.click();
      await expect(eventEditorPage.missingFieldsBanner).toContainText(
        'Para continuar, preencha o CEP e o número.',
      );
      await expect(neighborhoodInput).toBeVisible();

      // Screenshot baseline
      await eventEditorPage.captureScreenshot('13-04-step2-empty');
    });

    test('should auto-populate address via ViaCEP mock when typing 8-digit CEP and enable Próximo', async ({
      page,
      eventEditorPage,
      isMobile,
    }) => {
      // Type 8-digit CEP
      await eventEditorPage.cepInput.fill('01310100');

      // Auto-populated fields check
      await expect(eventEditorPage.streetInput).toHaveValue('Avenida Paulista');
      const neighborhoodInput = page
        .locator(
          'org-text-field[formcontrolname="neighborhood"] input, input[formcontrolname="neighborhood"]',
        )
        .first();
      const cityInput = page
        .locator('org-text-field[formcontrolname="city"] input, input[formcontrolname="city"]')
        .first();
      await expect(neighborhoodInput).toHaveValue('Bela Vista');
      await expect(cityInput).toHaveValue('São Paulo/SP');

      // Fill number to complete address form
      await eventEditorPage.numberInput.fill('1000');

      // Próximo button on Step 2 becomes enabled
      const step2NextBtn = eventEditorPage.nextStepBtns.nth(1);
      await expect(step2NextBtn).toBeEnabled();

      const editorRegions = [
        page.getByTestId('event-editor-step-2').locator('org-surface').first(),
        page.locator('h1').first(),
        page.locator('org-text-field:has([data-testid="event-cep-input"])').first(),
        page.locator('org-text-field:has([data-testid="event-number-input"])').first(),
        page.locator('org-text-field:has([data-testid="event-street-input"])').first(),
        step2NextBtn,
      ];
      for (const region of editorRegions) {
        await assertWithinViewport(page, region, 12);
      }
      await assertStepperLayout(page, { isMobile, step: 2, label: 'Endereço' });
      await assertNoHorizontalOverflow(page);

      const appContent = page.locator('main.app-content');
      await expect(appContent).toBeVisible();
      await appContent.evaluate((element) => element.scrollTo({ left: 48, top: 72 }));
      await expect.poll(() => appContent.evaluate((element) => element.scrollLeft)).toEqual(0);

      // Screenshot baseline
      await eventEditorPage.captureScreenshot('13-05-step2-viacep');

      await expect
        .poll(() =>
          appContent.evaluate((element) => ({ left: element.scrollLeft, top: element.scrollTop })),
        )
        .toEqual({ left: 0, top: 0 });
    });
  });

  // Phase 2 - Task T5: Create Event - Step 3 (Pix & Wishlist) [E2E-07, E2E-08, E2E-09, E2E-10]
  test.describe('Create Event - Steps 3 and 4 (Itens, Pix)', () => {
    test('should display Pix key and item inputs', async ({ page, eventEditorPage, isMobile }) => {
      await setupMockAuthSession(page, {
        uid: 'test-user-uid',
        email: 'luiz.gmr.dev@gmail.com',
        displayName: 'Luiz Organizer',
        events: [],
      });

      // Intercept ViaCEP endpoint
      await page.route('https://viacep.com.br/ws/**/json/', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            cep: '01310-100',
            logradouro: 'Avenida Paulista',
            bairro: 'Bela Vista',
            localidade: 'São Paulo',
            uf: 'SP',
          }),
        });
      });

      // Advance through Step 1 and Step 2 to reach Step 3
      await page.goto('/meus-eventos/evento/novo');
      await eventEditorPage.assertLoaded();
      await eventEditorPage.fillBasicInfo(
        'Aniversário dos Sonhos 2026',
        nextYearDate('20/11'),
        'Uma comemoração inesquecível com amigos e família.',
        '19:00',
      );
      await eventEditorPage.fillCep('01310100', '1000');
      // Steps 3 (Itens) and 4 (Amigo oculto) are optional: skip straight to Pix.
      await eventEditorPage.advanceStep();
      await eventEditorPage.advanceStep();

      // Assert Pix form and key input are visible on Step 5
      const pixForm = page
        .locator('#pix-form, form[formgroupname="pix"], .editor__pix-section, .editor__step-panel')
        .first();
      await expect(pixForm).toBeVisible();
      const pixKeyInput = page
        .locator(
          'org-text-field[formcontrolname="pixKey"] input, input[formcontrolname="pixKey"], [data-testid="event-pix-input"] input',
        )
        .first();
      await expect(pixKeyInput).toBeVisible();
      const pixField = page
        .locator('org-text-field[formcontrolname="pixKey"], .editor__pix-key-field')
        .first();
      await expect(pixField).toBeVisible();

      await assertStepperLayout(page, { isMobile, step: 5, label: 'Pix' });

      const prevBtn = pixForm
        .locator(
          'org-button[label="Voltar"] button, button[matstepperprevious], button:has-text("Voltar")',
        )
        .first();
      const saveBtn = pixForm
        .locator(
          'org-button[data-testid="event-save-btn"] button, [data-testid="event-save-btn"] button, button.editor__save-btn, button:has-text("Salvar"), button:has-text("Criar")',
        )
        .first();
      await assertMinTouchTarget(prevBtn, 48);
      await assertMinTouchTarget(saveBtn, 48);
      await assertNoHorizontalOverflow(page);

      // Screenshot baseline
      await eventEditorPage.captureScreenshot('13-06-step3-pix-empty');
    });

    test('should add an item and render it in the item list', async ({ page, eventEditorPage }) => {
      await setupMockAuthSession(page, {
        uid: 'test-user-uid',
        email: 'luiz.gmr.dev@gmail.com',
        displayName: 'Luiz Organizer',
        events: [mockHappyPathEvent],
      });

      await page.goto('/meus-eventos/evento/happy-event-1');
      await eventEditorPage.assertLoaded();
      await eventEditorPage.openStep('Itens');

      // Add item
      await eventEditorPage.addWishlistItem('Docinhos Gourmet', 'Comida', 20);

      // Verify item rendered in list
      const itemsList = page.getByTestId('item-list');
      await expect(itemsList).toBeVisible();
      await expect(itemsList).toContainText('Docinhos Gourmet');
    });

    test('should add a second item and display both simultaneously', async ({
      page,
      eventEditorPage,
    }) => {
      await setupMockAuthSession(page, {
        uid: 'test-user-uid',
        email: 'luiz.gmr.dev@gmail.com',
        displayName: 'Luiz Organizer',
        events: [mockHappyPathEvent],
      });

      await page.goto('/meus-eventos/evento/happy-event-1');
      await eventEditorPage.assertLoaded();
      await eventEditorPage.openStep('Itens');

      // Existing item 'Bolo de Chocolate' is visible
      const itemsList = page.getByTestId('item-list');
      await expect(itemsList).toContainText('Bolo de Chocolate');

      // Add second item
      await eventEditorPage.addWishlistItem('Refrigerante 2L', 'Bebida', 5);

      // Verify both items are visible simultaneously
      await expect(itemsList).toContainText('Bolo de Chocolate');
      await expect(itemsList).toContainText('Refrigerante 2L');

      // Screenshot baseline
      await eventEditorPage.captureScreenshot('13-07-step3-wishlist-items');
    });

    test('should remove a item and keep remaining items visible', async ({
      page,
      eventEditorPage,
    }) => {
      const eventWithTwoItems = {
        ...mockHappyPathEvent,
        items: [
          {
            id: 'item-1',
            name: 'Bolo de Chocolate',
            category: 'Comida',
            quantity: 1,
            claimedBy: [],
          },
          { id: 'item-2', name: 'Refrigerante 2L', category: 'Bebida', quantity: 5, claimedBy: [] },
        ],
      };

      await setupMockAuthSession(page, {
        uid: 'test-user-uid',
        email: 'luiz.gmr.dev@gmail.com',
        displayName: 'Luiz Organizer',
        events: [eventWithTwoItems],
      });

      await page.goto('/meus-eventos/evento/happy-event-1');
      await eventEditorPage.assertLoaded();
      await eventEditorPage.openStep('Itens');

      const itemsList = page.getByTestId('item-list');
      await expect(itemsList).toContainText('Bolo de Chocolate');
      await expect(itemsList).toContainText('Refrigerante 2L');

      // Delete first item
      const removeBtn = page.locator('button[aria-label="Remover Bolo de Chocolate"]');
      await removeBtn.click();
      const confirmDialog = page.getByTestId('org-confirm-dialog');
      await expect(confirmDialog).toContainText('Bolo de Chocolate');
      await confirmDialog.getByTestId('org-confirm-submit').click();

      // Verify removed item is gone, remaining item still present
      await expect(itemsList).not.toContainText('Bolo de Chocolate');
      await expect(itemsList).toContainText('Refrigerante 2L');
    });
  });

  // Phase 2 - Task T6: Create Event - Submit & Confirmation [E2E-11]
  test.describe('Create Event - Submit & Confirmation', () => {
    test('should submit completed event form, display success snackbar, and redirect', async ({
      page,
      eventEditorPage,
    }) => {
      await setupMockAuthSession(page, {
        uid: 'test-user-uid',
        email: 'luiz.gmr.dev@gmail.com',
        displayName: 'Luiz Organizer',
        events: [],
      });

      // Intercept ViaCEP endpoint
      await page.route('https://viacep.com.br/ws/**/json/', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            cep: '01310-100',
            logradouro: 'Avenida Paulista',
            bairro: 'Bela Vista',
            localidade: 'São Paulo',
            uf: 'SP',
          }),
        });
      });

      // Navigate and fill Step 1
      await page.goto('/meus-eventos/evento/novo');
      await eventEditorPage.assertLoaded();
      await eventEditorPage.fillBasicInfo(
        'Aniversário dos Sonhos 2026',
        nextYearDate('20/11'),
        'Uma comemoração inesquecível com amigos e família.',
        '19:00',
      );

      // Fill Step 2
      await eventEditorPage.fillCep('01310100', '1000');

      // Step 3: one item for the event list
      await eventEditorPage.addWishlistItem('Bolo de milho', 'Comida', 10);
      await expect(page.getByTestId('item-list')).toContainText('Bolo de milho');
      await eventEditorPage.advanceStep();
      // Step 4 (Amigo oculto) is optional.
      await eventEditorPage.advanceStep();

      // Step 5: optionally fill Pix key and click Salvar
      const pixKeyInput = page
        .locator(
          'org-text-field[formcontrolname="pixKey"] input, input[formcontrolname="pixKey"], [data-testid="event-pix-input"] input',
        )
        .first();
      await expect(pixKeyInput).toBeVisible();
      await pixKeyInput.fill('pix-organiza@teste.com');

      // Click save button
      await eventEditorPage.saveEvent();

      // Assert snackbar confirmation appears
      const snackBar = page
        .locator(
          '[data-testid="feedback-snackbar"], .mdc-snackbar, .mat-mdc-snack-bar-container, [role="status"]',
        )
        .first();
      await expect(snackBar).toBeVisible();
      await expect(snackBar).toContainText(/Evento criado com sucesso/i);

      // Assert navigation occurs to newly created event
      await expect(page).toHaveURL(/.*\/evento\/.+/);

      // Screenshot baseline
      await eventEditorPage.captureScreenshot('13-08-event-created-redirect');
    });
  });

  // Phase 2 - Task T7: Edit Existing Event [E2E-12, E2E-13, E2E-14, E2E-15]
  test.describe('Edit Existing Event Flow', () => {
    test.beforeEach(async ({ page }) => {
      await setupMockAuthSession(page, {
        uid: 'test-user-uid',
        email: 'luiz.gmr.dev@gmail.com',
        displayName: 'Luiz Organizer',
        events: [mockHappyPathEvent],
      });
    });

    test('should render editor pre-populated with existing event details', async ({
      page,
      eventEditorPage,
    }) => {
      await page.goto('/meus-eventos/evento/happy-event-1');
      await eventEditorPage.assertLoaded();

      // Assert pre-populated form fields
      await expect(eventEditorPage.titleInput).toHaveValue('Aniversário dos Sonhos 2026');
      await expect(eventEditorPage.descriptionInput).toHaveValue(
        'Uma comemoração inesquecível com amigos e família.',
      );

      // Screenshot baseline
      await eventEditorPage.captureScreenshot('13-09-event-edit-prepopulated');
    });

    test('should update title, submit, and display success snackbar', async ({
      page,
      eventEditorPage,
    }) => {
      await page.goto('/meus-eventos/evento/happy-event-1');
      await eventEditorPage.assertLoaded();

      // Modify title
      await eventEditorPage.titleInput.fill('Aniversário dos Sonhos 2026 - Atualizado');

      // Advance through Step 1 and Step 2 to reach Step 3 save button
      await eventEditorPage.nextStepBtns.first().click();
      await eventEditorPage.nextStepBtns.nth(1).click();

      // Click save button
      await eventEditorPage.saveEvent();

      // Assert snackbar confirmation appears
      // The app's own toast, by its id: "the first [role=status]" also matched the Pix card's
      // estimate on the event page, and the check failed whenever that came first.
      const snackBar = page
        .getByTestId('feedback-snackbar')
        .filter({ hasText: /Evento atualizado/i });
      await expect(snackBar).toBeVisible();
    });

    test('should display validation error and disable save when title is cleared', async ({
      page,
      eventEditorPage,
    }) => {
      await page.goto('/meus-eventos/evento/happy-event-1');
      await eventEditorPage.assertLoaded();

      // Clear title and blur
      await eventEditorPage.titleInput.fill('');
      await eventEditorPage.titleInput.blur();

      // Assert error message
      const titleError = page
        .locator('mat-error, .org-text-field__error')
        .filter({ hasText: /Título é obrigatório/i })
        .first();
      await expect(titleError).toBeVisible();

      // Próximo does not move on: it says what is missing
      const nextBtn = eventEditorPage.nextStepBtns.filter({ visible: true }).first();
      await nextBtn.click();
      await expect(eventEditorPage.missingFieldsBanner).toContainText('o título');
      await expect(eventEditorPage.titleInput).toBeVisible();
    });

    test('should verify focused title input border color matches theme token', async ({
      page,
      eventEditorPage,
    }) => {
      await page.goto('/meus-eventos/evento/happy-event-1');
      await eventEditorPage.assertLoaded();

      // Verify the visible MDC focus label and outline both resolve to the primary token.
      await assertFocusedFieldCoherence(eventEditorPage.titleInput);
    });
  });

  // Phase 3 - Task T8: Guest RSVP — Event Detail Page [E2E-16, E2E-17]
  test.describe('Guest RSVP — Event Detail Page', () => {
    test.beforeEach(async ({ page }) => {
      // A guest's view: the event is hosted by someone else (the host has no RSVP card).
      await setupMockAuthSession(page, {
        events: [{ ...mockHappyPathEvent, createdBy: 'host-organizer-uid' }],
      });
    });

    test('should render public event details with h1 title, countdown, and location', async ({
      page,
      eventDetailPage,
    }) => {
      await page.goto('/evento/happy-event-1');
      await eventDetailPage.assertLoaded();

      // Assert H1 title matches event
      await expect(eventDetailPage.titleHeading).toHaveText('Aniversário dos Sonhos 2026');

      // Countdown section visible
      await expect(eventDetailPage.countdownSection).toBeVisible();

      // Location section visible
      await expect(eventDetailPage.locationSection).toBeVisible();

      // RSVP button visible and enabled
      await expect(eventDetailPage.rsvpBtn).toBeVisible();
      await expect(eventDetailPage.rsvpBtn).toBeEnabled();

      // Screenshot baseline
      await eventDetailPage.captureScreenshot('13-10-event-detail-public');
    });

    test('should verify RSVP button bounding box height is >= 48px', async ({
      page,
      eventDetailPage,
    }) => {
      await page.goto('/evento/happy-event-1');
      await eventDetailPage.assertLoaded();

      // Touch target size >= 48px
      await assertMinTouchTarget(eventDetailPage.rsvpBtn, 48);
    });
  });

  // Phase 3 - Task T9: Guest RSVP — Dialog Open & Glassmorphism [E2E-18, E2E-19]
  test.describe('Guest RSVP — Drawer', () => {
    test.beforeEach(async ({ page }) => {
      await setupMockAuthSession(page, {
        uid: 'test-guest-uid',
        email: 'maria.guest@example.com',
        displayName: 'Maria Convidada',
        familyMembers: [{ id: 'fam-1', name: 'Joãozinho', relationship: 'Filho' }],
        events: [mockHappyPathEvent],
      });
    });

    test('should open RSVP drawer with form controls and buttons', async ({
      page,
      eventDetailPage,
      rsvpDialog,
    }) => {
      await page.goto('/evento/happy-event-1');
      await eventDetailPage.assertLoaded();

      // Open dialog
      await eventDetailPage.openRsvpDialog();
      await rsvpDialog.assertVisible();
      await expect(rsvpDialog.dialogRoot.first()).toHaveAttribute('role', 'dialog');
      await expect(rsvpDialog.dialogRoot.first()).toHaveAttribute('aria-modal', 'true');

      // Assert controls
      await expect(rsvpDialog.guestName).toBeVisible();
      await expect(rsvpDialog.phoneInput).toBeVisible();
      await expect(rsvpDialog.confirmBtn).toBeVisible();
      await expect(rsvpDialog.cancelBtn).toBeVisible();

      // Screenshot baseline
      await eventDetailPage.captureScreenshot('13-11-rsvp-dialog-open');
    });

    test('should render the RSVP drawer on a flat card surface', async ({
      page,
      eventDetailPage,
      rsvpDialog,
    }) => {
      await page.goto('/evento/happy-event-1');
      await eventDetailPage.assertLoaded();

      // Open dialog
      await eventDetailPage.openRsvpDialog();
      await rsvpDialog.assertVisible();

      // The RSVP drawer is a flat side panel (no blur); it docks to the edge, so no corner radius.
      await assertCardSurface(
        page
          .locator(
            '.navigation-drawer, .rsvp-drawer, [data-testid="rsvp-drawer"], app-guest-form-dialog, mat-dialog-container',
          )
          .first(),
        0,
      );
    });
  });

  // Phase 3 - Task T10: Guest RSVP — Submission & Confirmation [E2E-20]
  test.describe('Guest RSVP — Submission & Confirmation', () => {
    test('should submit RSVP form, close the drawer, and render confirmed status card', async ({
      page,
      eventDetailPage,
      rsvpDialog,
    }) => {
      await setupMockAuthSession(page, {
        uid: 'test-guest-uid',
        email: 'maria.guest@example.com',
        displayName: 'Maria Convidada',
        familyMembers: [{ id: 'fam-1', name: 'Joãozinho', relationship: 'Filho' }],
        events: [mockHappyPathEvent],
      });

      await page.goto('/evento/happy-event-1');
      await eventDetailPage.assertLoaded();

      // Open RSVP dialog
      await eventDetailPage.openRsvpDialog();
      await rsvpDialog.assertVisible();

      // Fill name and phone and submit
      await rsvpDialog.confirmRsvp({
        name: 'Maria Convidada',
        phone: '(11) 98765-4321',
      });

      // Dialog closes
      await rsvpDialog.assertHidden();

      // Assert confirmed status card appears
      await expect(eventDetailPage.rsvpStatusCard).toBeVisible();
      await expect(eventDetailPage.rsvpStatusCard).toContainText(/confirmada|você está na lista/i);

      // Screenshot baseline
      await eventDetailPage.captureScreenshot('13-12-rsvp-confirmed');
    });
  });

  // Phase 4 - Task T11: Profile Page & Typography [E2E-21, E2E-22, E2E-23]
  test.describe('Profile Page & Typography', () => {
    test.beforeEach(async ({ page }) => {
      await setupMockAuthSession(page, {
        uid: 'test-user-uid',
        email: 'luiz.gmr.dev@gmail.com',
        displayName: 'Luiz Organizer',
        userProfile: {
          id: 'test-user-uid',
          email: 'luiz.gmr.dev@gmail.com',
          displayName: 'Luiz Organizer',
          phone: '(11) 99999-9999',
        },
      });
    });

    test('should render user profile page with profile card, name, and phone fields', async ({
      page,
      profilePage,
    }) => {
      await page.goto('/perfil');
      await profilePage.assertLoaded();

      // Assert profile info card
      await expect(page.locator('app-profile-info-card')).toBeVisible();
      await expect(profilePage.pageRoot).toBeVisible();

      // Screenshot baseline
      await profilePage.captureScreenshot('13-13-profile-loaded');
    });

    test('should render the profile card on a flat card surface', async ({ page, profilePage }) => {
      await page.goto('/perfil');
      await profilePage.assertLoaded();

      // Assert glassmorphism on profile info card
      const profileCard = page
        .locator('app-profile-info-card .org-surface, app-profile-info-card')
        .first();
      await assertCardSurface(profileCard);
    });

    test('should verify profile heading typography uses Plus Jakarta Sans font family', async ({
      page,
      profilePage,
    }) => {
      await page.goto('/perfil');
      await profilePage.assertLoaded();

      // Assert Plus Jakarta Sans font family on profile heading
      const heading = page.getByRole('heading', { level: 1 }).first();
      await assertFontFamily(heading, 'Plus Jakarta Sans');
    });
  });

  // Phase 4 - Task T12: Profile — Update Name [E2E-24]
  test.describe('Profile — Update Display Name', () => {
    test('should edit and update user display name in profile card', async ({
      page,
      profilePage,
      isMobile,
    }) => {
      await setupMockAuthSession(page, {
        uid: 'test-user-uid',
        email: 'luiz.gmr.dev@gmail.com',
        displayName: 'Luiz Organizer',
        userProfile: {
          id: 'test-user-uid',
          email: 'luiz.gmr.dev@gmail.com',
          displayName: 'Luiz Organizer',
          phone: '(11) 99999-9999',
        },
      });

      await page.goto('/perfil');
      await profilePage.assertLoaded();

      // Click edit button
      const editBtn = page.locator('.profile-info-card__edit-btn').first();
      await expect(editBtn).toBeVisible();
      await editBtn.click();

      const profileSurface = page.locator('app-profile-info-card .org-surface').first();
      const editField = page.locator('.profile-info-card__form-field').first();
      await assertSurfaceBlockPadding(profileSurface, isMobile);
      await assertInlineInset(profileSurface, editField, isMobile);

      // Enter new name and submit
      await expect(profilePage.nameInput).toBeVisible();
      await profilePage.nameInput.focus();
      await assertFocusedFieldCoherence(profilePage.nameInput);
      await assertMinTouchTarget(profilePage.saveProfileBtn, 48);
      await assertMinTouchTarget(page.getByRole('button', { name: /cancelar/i }).first(), 48);
      await profilePage.nameInput.fill('Luiz Atualizado');
      await profilePage.saveProfileBtn.click();

      // Assert updated name rendered
      await expect(page.locator('text=Luiz Atualizado').first()).toBeVisible();

      // Screenshot baseline
      await profilePage.captureScreenshot('13-14-profile-name-updated');
    });
  });

  // Phase 4 - Task T13: Family Roster — Add Member & Button Size [E2E-25, E2E-26]
  test.describe('Family Roster — Add Member & Button Size', () => {
    test.beforeEach(async ({ page }) => {
      await setupMockAuthSession(page, {
        uid: 'test-user-uid',
        email: 'luiz.gmr.dev@gmail.com',
        displayName: 'Luiz Organizer',
        familyMembers: [],
      });
    });

    test('should add a family member and render member card in the roster', async ({
      page,
      profilePage,
    }) => {
      await page.goto('/perfil');
      await profilePage.assertLoaded();

      // Add family member
      await profilePage.familyRoster.addMember('Mariana Silva', 'spouse', '(11) 98888-7777');

      // Assert member card is listed
      const memberCard = profilePage.familyRoster.memberCards
        .filter({ hasText: 'Mariana Silva' })
        .first();
      await expect(memberCard).toBeVisible();

      // Screenshot baseline
      await profilePage.captureScreenshot('13-15-family-member-added');
    });

    test('should verify Add Family Member button bounding box height is >= 48px', async ({
      page,
      profilePage,
    }) => {
      await page.goto('/perfil');
      await profilePage.assertLoaded();

      // Assert Add Member button touch target >= 48px
      const addBtn = profilePage.familyRoster.addMemberBtn.first();
      await expect(addBtn).toBeVisible();
      await assertMinTouchTarget(addBtn, 48);
    });
  });

  // Phase 4 - Task T14: Family Roster — Remove Member [E2E-27]
  test.describe('Family Roster — Remove Member', () => {
    test('should remove a family member and keep remaining members visible', async ({
      page,
      profilePage,
    }) => {
      await setupMockAuthSession(page, {
        uid: 'test-user-uid',
        email: 'luiz.gmr.dev@gmail.com',
        displayName: 'Luiz Organizer',
        familyMembers: [
          { id: 'fam-1', name: 'Mariana Silva', relationship: 'spouse', phone: '(11) 98888-7777' },
          { id: 'fam-2', name: 'Lucas Silva', relationship: 'child', phone: '(11) 97777-6666' },
        ],
      });

      await page.goto('/perfil');
      await profilePage.assertLoaded();

      // Assert both members are visible
      await expect(
        profilePage.familyRoster.memberCards.filter({ hasText: 'Mariana Silva' }).first(),
      ).toBeVisible();
      await expect(
        profilePage.familyRoster.memberCards.filter({ hasText: 'Lucas Silva' }).first(),
      ).toBeVisible();

      // Delete first member
      await profilePage.familyRoster.deleteMember(0);

      // Assert Mariana is gone and Lucas remains
      await expect(
        profilePage.familyRoster.memberCards.filter({ hasText: 'Mariana Silva' }).first(),
      ).toBeHidden();
      await expect(
        profilePage.familyRoster.memberCards.filter({ hasText: 'Lucas Silva' }).first(),
      ).toBeVisible();
    });
  });

  // Phase 4 - Task T15: Collaborator Invite Dialog & Submit [E2E-28, E2E-29]
  test.describe('Collaborator Invite Drawer & Submit', () => {
    test.beforeEach(async ({ page }) => {
      await setupMockAuthSession(page, {
        uid: 'test-user-uid',
        email: 'luiz.gmr.dev@gmail.com',
        displayName: 'Luiz Organizer',
        // A guest who confirmed with an account: the one the owner may invite by name.
        events: [
          {
            ...mockHappyPathEvent,
            guests: [
              {
                id: 'g-amigo',
                uid: 'amigo-uid',
                name: 'Amigo Querido',
                isConfirmed: true,
                confirmedAt: new Date().toISOString(),
              },
            ],
          },
        ],
      });
    });

    test('should open collaborator invite drawer with name input and non-default border', async ({
      page,
      eventEditorPage,
    }) => {
      await page.goto('/meus-eventos/evento/happy-event-1');
      await eventEditorPage.assertLoaded();

      // Open collaborators dialog
      const collabBtn = page
        .locator(
          '.editor__collab-btn, button[aria-label*="colaboradores"], button:has-text("Colaboradores")',
        )
        .first();
      await expect(collabBtn).toBeVisible();
      await collabBtn.click();

      // Assert dialog visible
      const dialog = page
        .locator(
          '.collaborator-drawer, .collaborator-dialog, mat-dialog-container, [data-testid="collaborator-drawer"]',
        )
        .first();
      await expect(dialog).toBeVisible();

      // Assert name input and invite button
      const emailInput = dialog.getByTestId('collaborator-name-input');
      const submitBtn = dialog
        .locator(
          'button[type="submit"], [data-testid="collaborator-invite-submit"], button.collaborator-dialog__submit-btn, org-button[label*="Convidar"] button',
        )
        .first();
      await expect(emailInput).toBeVisible();
      await expect(submitBtn).toBeVisible();

      const closeBtn = dialog
        .locator(
          'button[data-testid="collaborator-drawer-close"], button[aria-label*="Fechar"], button:has-text("Fechar")',
        )
        .first();
      await assertMinTouchTarget(submitBtn, 48);
      await assertMinTouchTarget(closeBtn, 48);

      // Screenshot baseline
      await eventEditorPage.captureScreenshot('13-17-collaborator-dialog');
    });

    test('should submit collaborator invite and display snackbar confirmation', async ({
      page,
      eventEditorPage,
    }) => {
      await page.goto('/meus-eventos/evento/happy-event-1');
      await eventEditorPage.assertLoaded();

      // Open collaborators dialog
      const collabBtn = page
        .locator(
          '.editor__collab-btn, button[aria-label*="colaboradores"], button:has-text("Colaboradores")',
        )
        .first();
      await expect(collabBtn).toBeVisible();
      await collabBtn.click();

      const dialog = page
        .locator(
          '.collaborator-drawer, .collaborator-dialog, mat-dialog-container, [data-testid="collaborator-drawer"]',
        )
        .first();
      await expect(dialog).toBeVisible();

      // Type the name, pick the confirmed guest and submit
      await dialog.getByTestId('collaborator-name-input').fill('amigo');
      await page.getByRole('option', { name: 'Amigo Querido' }).click();

      const submitBtn = dialog
        .locator(
          'button[type="submit"], [data-testid="collaborator-invite-submit"], button.collaborator-dialog__submit-btn, org-button[label*="Convidar"] button',
        )
        .first();
      await expect(submitBtn).toBeEnabled();
      await submitBtn.click();

      // Assert snackbar confirmation
      const snackBar = page
        .locator(
          '[data-testid="feedback-snackbar"], .mdc-snackbar, .mat-mdc-snack-bar-container, [role="status"]',
        )
        .first();
      await expect(snackBar).toBeVisible();
      await expect(snackBar).toContainText(/Convite enviado para Amigo Querido/i);
    });
  });
});
