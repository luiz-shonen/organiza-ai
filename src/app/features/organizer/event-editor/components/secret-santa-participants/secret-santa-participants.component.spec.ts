import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { SecretSantaParticipantsComponent } from './secret-santa-participants.component';
import type { SecretSantaParticipantInput } from '../../../../../core/models';

describe('SecretSantaParticipantsComponent', () => {
  let fixture: ComponentFixture<SecretSantaParticipantsComponent>;
  const el = () => fixture.nativeElement as HTMLElement;
  const byTestId = (id: string) => el().querySelector(`[data-testid="${id}"]`);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SecretSantaParticipantsComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(SecretSantaParticipantsComponent);
    fixture.detectChanges();
  });

  it('adds by hand in a drawer (a bottom sheet on a phone), behind a button', () => {
    fixture.detectChanges();
    const form = () =>
      document.querySelector(
        '[data-testid="add-participant-sheet"] app-secret-santa-participant-form',
      );
    expect(form()).toBeNull();

    (byTestId('secret-santa-manual-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(form()).toBeTruthy();

    (document.querySelector('[data-testid="santa-cancel-btn"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(form()).toBeNull();
  });

  it('lets the organizer join their own draw with the name of their profile, locked', async () => {
    const saved: SecretSantaParticipantInput[] = [];
    fixture.componentRef.setInput('self', { uid: 'owner', name: 'Luiz', phone: '(31) 99267-7624' });
    fixture.componentRef.setInput('saveNew', async (p: SecretSantaParticipantInput) => {
      saved.push(p);
      return true;
    });
    fixture.detectChanges();

    (byTestId('secret-santa-self-join-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    const sheet = document.querySelector('[data-testid="add-participant-sheet"]')!;
    // The name of the profile is shown, not typed.
    expect(sheet.querySelector('[data-testid="santa-name"]')?.textContent).toContain('Luiz');
    expect(sheet.querySelector('[data-testid="santa-name-input"]')).toBeNull();

    (
      document.querySelector(
        '[data-testid="add-participant-sheet"] [data-testid="santa-submit-btn"] button, [data-testid="add-participant-sheet"] button[type="submit"]',
      ) as HTMLButtonElement
    ).click();
    await fixture.whenStable();
    expect(saved).toEqual([
      { name: 'Luiz', phone: '(31) 99267-7624', giftOptions: [], guestId: 'owner' },
    ]);

    fixture.componentRef.setInput('participants', [
      { id: 'p1', name: 'Luiz', phone: '', giftOptions: [], guestId: 'owner' },
    ]);
    fixture.detectChanges();
    expect(byTestId('secret-santa-self-join-btn')).toBeNull();
    expect(byTestId('secret-santa-self')).toBeTruthy();
    expect(byTestId('secret-santa-menu-btn')).toBeTruthy();
  });

  it('says how many people are still missing for a draw', () => {
    fixture.componentRef.setInput('participants', [
      { id: 'p-ana', name: 'Ana', phone: '', giftOptions: [] },
    ]);
    fixture.detectChanges();
    expect(byTestId('secret-santa-missing')?.textContent).toContain('Faltam');
    expect(byTestId('secret-santa-missing')?.textContent).toContain('2');
  });

  it('never offers confirmed guests to add: they join from the invite themselves', () => {
    expect(el().textContent).not.toContain('Confirmados no evento');
    expect(byTestId('secret-santa-suggestions')).toBeNull();
    expect(byTestId('secret-santa-manual-btn')).not.toBeNull();
  });

  interface ListInternals {
    menuFor(p: unknown): readonly { id: string }[];
    onMenu(action: string, p: unknown): void;
  }
  const list = () => fixture.componentInstance as unknown as ListInternals;
  const menuIds = (p: unknown) =>
    list()
      .menuFor(p)
      .map((action) => action.id);
  const link = (participantId: string) => ({
    participantId,
    name: participantId,
    phone: '',
    url: `https://organiza.app/amigo-oculto/tok-${participantId}`,
    openedAt: null as string | null,
  });

  it('lists one row per person, with how many ideas, and removes by id', () => {
    const removed: string[] = [];
    fixture.componentInstance.remove.subscribe((id) => removed.push(id));
    fixture.componentRef.setInput('giftOptions', true);
    const ana = {
      id: 'p-ana',
      name: 'Ana',
      phone: '(11) 98888-1111',
      giftOptions: ['Livro', 'Chinelo'],
    };
    fixture.componentRef.setInput('participants', [ana]);
    fixture.detectChanges();
    const rows = byTestId('secret-santa-participants')!;
    expect(rows.textContent).toContain('Ana');
    expect(byTestId('secret-santa-gift-count')?.textContent?.trim()).toBe('2 ideias');
    // The ideas open under the row: the same cards the form shows, each with ✏️ and 🗑.
    const cards = rows.querySelectorAll('[data-testid="gift-options-list-item"] .gift-list__text');
    expect([...cards].map((card) => card.textContent?.trim())).toEqual(['Livro', 'Chinelo']);
    expect(rows.querySelectorAll('[data-testid="gift-options-list-edit-btn"]')).toHaveLength(2);
    expect(byTestId('secret-santa-menu-btn')).not.toBeNull();
    list().onMenu('remove', ana);
    // By the participant's id, never by the row.
    expect(removed).toEqual(['p-ana']);
  });

  it('after the draw, says under each name whether they opened their link', () => {
    fixture.componentRef.setInput('readOnly', true);
    fixture.componentRef.setInput('participants', [
      { id: 'p-ana', name: 'Ana', phone: '' },
      { id: 'p-bia', name: 'Bia', phone: '', joinedBy: 'bia' },
      { id: 'p-novo', name: 'Novo', phone: '' },
    ]);
    fixture.componentRef.setInput('links', [
      { ...link('p-ana'), openedAt: null },
      { ...link('p-bia'), openedAt: '2026-11-27T21:01:00.000Z', notifiedInApp: true },
    ]);
    fixture.detectChanges();
    const statuses = [...el().querySelectorAll('[data-testid="secret-santa-link-status"]')].map(
      (s) => s.textContent?.trim(),
    );
    expect(statuses[0]).toBe('Ainda não abriu · sem telefone');
    expect(statuses[1]).toMatch(/^Abriu em \d{2}\/\d{2}, às .* · avisado\(a\) no app$/);
    // Added after the draw: no link yet.
    expect(statuses[2]).toBe('Fora do sorteio: sorteie de novo');
  });

  it('shows "Enviado" with the WhatsApp mark beside the status once the link was sent', () => {
    fixture.componentRef.setInput('readOnly', true);
    fixture.componentRef.setInput('participants', [
      { id: 'p-ana', name: 'Ana', phone: '11988887777' },
      { id: 'p-bia', name: 'Bia', phone: '11977776666' },
    ]);
    fixture.componentRef.setInput('links', [
      { ...link('p-ana'), phone: '11988887777', sentAt: '2026-11-28T21:30:00.000Z' },
      { ...link('p-bia'), phone: '11977776666', sentAt: null },
    ]);
    fixture.detectChanges();
    const sent = [...el().querySelectorAll('[data-testid="secret-santa-link-sent"]')];
    expect(sent).toHaveLength(1);
    expect(sent[0].textContent?.trim()).toBe('Enviado');
    expect(sent[0].getAttribute('aria-label')).toMatch(/^Enviado no WhatsApp em \d{2}\/\d{2}, às /);
    expect(sent[0].querySelector('img')?.getAttribute('src')).toBe('/icons/whatsapp.svg');
  });

  it('keeps the link in "Mais opções": a new one only for someone added by hand, by the owner', () => {
    const done: string[] = [];
    fixture.componentInstance.linkAction.subscribe(({ action, link: l }) =>
      done.push(`${action}:${l.participantId}`),
    );
    const ana = { id: 'p-ana', name: 'Ana', phone: '' };
    const bia = { id: 'p-bia', name: 'Bia', phone: '', joinedBy: 'bia' };
    fixture.componentRef.setInput('readOnly', true);
    fixture.componentRef.setInput('canResend', true);
    fixture.componentRef.setInput('participants', [ana, bia]);
    fixture.componentRef.setInput('links', [
      link('p-ana'),
      { ...link('p-bia'), notifiedInApp: true },
    ]);
    fixture.detectChanges();
    expect(menuIds(ana)).toEqual(['copy', 'send', 'resend']);
    // An account opens its link as often as it likes: nothing to renew.
    expect(menuIds(bia)).toEqual(['copy', 'send']);
    list().onMenu('send', bia);
    list().onMenu('resend', ana);
    expect(done).toEqual(['send:p-bia', 'resend:p-ana']);

    fixture.componentRef.setInput('canResend', false);
    fixture.detectChanges();
    expect(menuIds(ana)).toEqual(['copy', 'send']);
  });

  it('after the draw, edits only the name and phone of someone added by hand, no ideas', () => {
    const saved: { id: string; name: string; phone: string }[] = [];
    fixture.componentInstance.updateContact.subscribe((c) => saved.push(c));
    const ana = { id: 'p-ana', name: 'Ana', phone: '', giftOptions: ['Livro'] };
    const bia = { id: 'p-bia', name: 'Bia', phone: '', joinedBy: 'bia', giftOptions: [] };
    fixture.componentRef.setInput('readOnly', true);
    fixture.componentRef.setInput('giftOptions', true);
    fixture.componentRef.setInput('canEditContacts', true);
    fixture.componentRef.setInput('participants', [ana, bia]);
    fixture.detectChanges();
    expect(menuIds(ana)).toEqual(['edit']);
    expect(menuIds(bia)).toEqual([]);
    // "Editar" comes first, then the link.
    fixture.componentRef.setInput('links', [link('p-ana')]);
    fixture.detectChanges();
    expect(menuIds(ana)).toEqual(['edit', 'copy', 'send']);

    list().onMenu('edit', ana);
    fixture.detectChanges();
    const internals = fixture.componentInstance as unknown as {
      saveEdit(p: { name: string; phone: string; giftOptions: string[] }): void;
    };
    internals.saveEdit({ name: 'Ana Souza', phone: '(11) 98888-1111', giftOptions: [] });
    expect(saved).toEqual([{ id: 'p-ana', name: 'Ana Souza', phone: '(11) 98888-1111' }]);
  });

  it("puts the organizer's own row first, outlined, as the guests see theirs", () => {
    fixture.componentRef.setInput('self', { uid: 'me', name: 'Jéssica', phone: '' });
    fixture.componentRef.setInput('participants', [
      { id: 'p-ana', name: 'Ana', phone: '' },
      { id: 'p-me', name: 'Jéssica', phone: '', guestId: 'me' },
    ]);
    fixture.detectChanges();
    const first = el().querySelector('[data-testid="secret-santa-participant"]')!;
    expect(first.textContent).toContain('Jéssica');
    expect(first.classList).toContain('santa-people__mine');
  });

  it("gives the organizer's own row only the eye that opens their link", () => {
    const opened: string[] = [];
    fixture.componentInstance.linkAction.subscribe(({ action }) => opened.push(action));
    fixture.componentRef.setInput('readOnly', true);
    fixture.componentRef.setInput('self', { uid: 'me', name: 'Jéssica', phone: '' });
    const me = { id: 'p-me', name: 'Jéssica', phone: '', guestId: 'me' };
    fixture.componentRef.setInput('participants', [me]);
    fixture.componentRef.setInput('links', [{ ...link('p-me'), self: true }]);
    fixture.detectChanges();
    expect(menuIds(me)).toEqual([]);
    expect(byTestId('secret-santa-menu-btn')).toBeNull();
    (
      el().querySelector(
        '[data-testid="secret-santa-open-own-btn"] button, button[data-testid="secret-santa-open-own-btn"]',
      ) as HTMLButtonElement
    ).click();
    expect(opened).toEqual(['open']);
  });

  it('shows the account photo as in "Confirmados", the initial otherwise', () => {
    fixture.componentRef.setInput('participants', [
      { id: 'rsvp_ana', name: 'Ana', phone: '', photoUrl: 'https://foto/ana.jpg' },
      { id: 'p-ze', name: 'Zé', phone: '' },
    ]);
    fixture.detectChanges();
    const photos = el().querySelectorAll<HTMLImageElement>('.org-avatar__image');
    expect([...photos].map((img) => img.getAttribute('src'))).toEqual(['https://foto/ana.jpg']);
  });

  it('changes the gift ideas only of people typed by hand and of the organizer', () => {
    fixture.componentRef.setInput('giftOptions', true);
    fixture.componentRef.setInput('self', { uid: 'owner', name: 'Dona', phone: '' });
    fixture.componentRef.setInput('participants', [
      { id: 'p-maria', name: 'Maria', phone: '', giftOptions: ['Livro'], joinedBy: 'maria' },
      { id: 'p-dona', name: 'Dona', phone: '', giftOptions: ['Vinho'], guestId: 'owner' },
      { id: 'p-tioze', name: 'Tio Zé', phone: '', giftOptions: ['Meia'] },
    ]);
    fixture.detectChanges();
    const editable = [...el().querySelectorAll('app-gift-options-list')].map(
      (gifts) => !!gifts.querySelector('[data-testid="gift-options-list-edit-btn"]'),
    );
    // The organizer's own row comes first: Dona, Maria, Tio Zé.
    expect(editable).toEqual([true, false, true]);
  });

  it('offers in "Mais opções" only what the rules allow: a guest entry is only taken out', () => {
    const ana = {
      id: 'p-ana',
      name: 'Ana',
      phone: '',
      giftOptions: ['Livro'],
      joinedBy: 'ana-uid',
    };
    const bia = { id: 'p-bia', name: 'Bia', phone: '', giftOptions: [], guestId: 'bia-uid' };
    const ze = { id: 'p-tioze', name: 'Tio Zé', phone: '', giftOptions: [] };
    fixture.componentRef.setInput('participants', [ana, bia, ze]);
    fixture.detectChanges();
    expect(menuIds(ana)).toEqual(['remove']);
    expect(menuIds(bia)).toEqual(['remove']);
    // Someone typed by hand is the organizers' to change, and carries a mark saying so.
    expect(menuIds(ze)).toEqual(['edit', 'remove']);
    expect(el().querySelectorAll('[data-testid="secret-santa-manual-mark"]')).toHaveLength(1);
  });

  it('shows no "Mais opções" when the list is only to read', () => {
    fixture.componentRef.setInput('readOnly', true);
    fixture.componentRef.setInput('participants', [
      { id: 'p-tioze', name: 'Tio Zé', phone: '', giftOptions: [] },
    ]);
    fixture.detectChanges();
    expect(byTestId('secret-santa-menu-btn')).toBeNull();
  });
});
