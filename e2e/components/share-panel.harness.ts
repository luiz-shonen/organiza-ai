import { Locator, Page } from '@playwright/test';

/**
 * Component harness for interacting with the Share Panel and Collaborator Invitations in E2E tests.
 */
export class SharePanelHarness {
  readonly page: Page;
  readonly panelRoot: Locator;
  readonly qrCanvas: Locator;
  readonly whatsappBtn: Locator;
  readonly copyLinkBtn: Locator;
  readonly inviteNameInput: Locator;
  readonly sendInviteBtn: Locator;

  constructor(page: Page, rootLocator?: Locator) {
    this.page = page;
    this.panelRoot =
      rootLocator ??
      page
        .getByTestId('share-panel')
        .or(page.locator('app-share-panel, .share-panel, mat-card.share-panel'));

    this.qrCanvas = page
      .getByTestId('qr-canvas')
      .or(this.panelRoot.locator('canvas'))
      .or(page.locator('canvas.share-panel__qr, canvas[aria-label*="QR Code"], canvas'));

    this.whatsappBtn = page
      .getByTestId('whatsapp-share-btn')
      .or(this.panelRoot.getByRole('button', { name: /WhatsApp/i }))
      .or(
        page.locator(
          'button.share-panel__whatsapp-btn, button[aria-label*="WhatsApp"], a[href*="whatsapp"], a[href*="wa.me"], button:has-text("WhatsApp")',
        ),
      );

    this.copyLinkBtn = page
      .getByTestId('copy-link-btn')
      .or(this.panelRoot.getByRole('button', { name: /Copiar Link/i }))
      .or(page.locator('button[aria-label*="Copiar link"], button:has-text("Copiar Link")'));

    // "Convidar colaboradores" picks, by name, a guest who confirmed with an account.
    this.inviteNameInput = page.getByTestId('collaborator-name-input');

    this.sendInviteBtn = page
      .getByTestId('collaborator-invite-submit')
      .or(page.getByTestId('send-invite-btn'))
      .or(page.getByTestId('collaborator-submit-btn'))
      .or(page.getByRole('button', { name: /Enviar convite|Convidar/i }))
      .or(
        page.locator(
          '.collaborator-dialog__submit-btn, button[aria-label*="Enviar convite"], button:has-text("Convidar")',
        ),
      );
  }

  /**
   * Asserts that the share panel root element is visible.
   */
  async assertLoaded(): Promise<void> {
    await this.panelRoot.first().waitFor({ state: 'visible' });
  }

  /**
   * Gets the href or target URL of the WhatsApp share button.
   */
  /** Clicks the WhatsApp button and returns the URL the app tried to open (window.open is stubbed). */
  async captureWhatsAppShareUrl(): Promise<string> {
    await this.page.evaluate(() => {
      const opened: string[] = [];
      Object.assign(window, { __openedUrls: opened });
      window.open = (url?: string | URL) => {
        opened.push(String(url));
        return null;
      };
    });
    await this.whatsappBtn.first().click();
    return this.page.evaluate(
      () => (window as unknown as { __openedUrls: string[] }).__openedUrls[0] ?? '',
    );
  }

  /**
   * Triggers the copy link action.
   */
  async copyLink(): Promise<void> {
    await this.copyLinkBtn.click();
  }

  /**
   * Invites a collaborator by typing their name and picking them among the confirmed guests.
   * If the collaborator drawer is not yet open, attempts to trigger it via the collaborator button.
   */
  async inviteCollaborator(name: string): Promise<void> {
    if (!(await this.inviteNameInput.isVisible())) {
      const triggerBtn = this.page
        .getByTestId('open-collaborators-btn')
        .or(this.page.locator('.editor__collab-btn, button:has-text("Colaboradores")'));
      if (await triggerBtn.isVisible()) {
        await triggerBtn.click();
      }
    }
    await this.inviteNameInput.fill(name);
    await this.page.getByRole('option', { name }).click();
    await this.sendInviteBtn.click();
  }
}
