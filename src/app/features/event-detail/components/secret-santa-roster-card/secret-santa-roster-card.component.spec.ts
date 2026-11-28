import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { SecretSantaRosterCardComponent } from './secret-santa-roster-card.component';

describe('SecretSantaRosterCardComponent', () => {
  let fixture: ComponentFixture<SecretSantaRosterCardComponent>;
  const el = () => fixture.nativeElement as HTMLElement;
  const editButtons = () => el().querySelectorAll('[data-testid="secret-santa-roster-edit-btn"]');

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SecretSantaRosterCardComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(SecretSantaRosterCardComponent);
    fixture.componentRef.setInput('giftOptions', true);
    fixture.componentRef.setInput('entries', [
      { id: 'rsvp_ana', name: 'Ana', giftOptions: ['Chinelo 39', 'Bíblia'] },
      { id: 'p2', name: 'Tio Zé', giftOptions: [] },
    ]);
    fixture.detectChanges();
  });

  it('shows the rules the organizer typed, and nothing without them', () => {
    const rules = () => fixture.nativeElement.querySelector('[data-testid="secret-santa-rules"]');
    fixture.detectChanges();
    expect(rules()).toBeNull();

    fixture.componentRef.setInput('rules', 'Presente de R$ 80 a R$ 100.\n\nTroca na ceia.');
    fixture.detectChanges();
    expect(rules().textContent).toBe('Presente de R$ 80 a R$ 100.\n\nTroca na ceia.');
  });

  it('lists everyone as the organizers see it: a row each, how many ideas, no pencil', () => {
    const rows = el().querySelectorAll('[data-testid="secret-santa-roster-person"]');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('2 ideias');
    // Tio Zé has nothing to open: just the row.
    expect(rows[1].textContent).toContain('Sem ideias');
    expect(rows[1].querySelector('org-expansion-panel')).toBeNull();
    expect(editButtons().length).toBe(0);
  });

  it('puts the guest own entry first, outlined as "você"', () => {
    fixture.componentRef.setInput('selfId', 'p2');
    fixture.detectChanges();
    const first = el().querySelector('[data-testid="secret-santa-roster-person"]')!;
    expect(first.textContent).toContain('Tio Zé');
    expect(first.querySelector('[data-testid="secret-santa-roster-self"]')).not.toBeNull();
  });

  it('shows where it stands: sign-ups, the draw with its day, the swap; and "Ver" once drawn', () => {
    const banner = () => el().querySelector('[data-testid="secret-santa-roster-banner"]')!;
    fixture.componentRef.setInput('signUpsOpen', true);
    fixture.componentRef.setInput('drawDate', '2026-12-20');
    fixture.componentRef.setInput('swapDate', '2026-12-24');
    fixture.detectChanges();
    const steps = el().querySelector('[data-testid="secret-santa-steps"]')!.textContent!;
    expect(steps).toContain('até 19/12');
    expect(steps).toContain('20/12');
    expect(steps).toContain('24/12');
    expect(banner().textContent).toContain('Inscrições abertas até 19/12');

    let opened = 0;
    fixture.componentInstance.openReveal.subscribe(() => opened++);
    fixture.componentRef.setInput('signUpsOpen', false);
    fixture.componentRef.setInput('drawnAt', '2026-11-28T18:27:00.000Z');
    fixture.componentRef.setInput('canReveal', true);
    fixture.detectChanges();
    expect(banner().textContent).toContain('Seu amigo oculto chegou!');
    // The day is in the steps: the subtitle says only how many.
    expect(el().textContent).not.toContain('Sorteio feito em');
    expect(el().textContent).toContain('2 pessoas no sorteio');
    // Done steps get a green check.
    expect(el().querySelectorAll('.steps__check')).toHaveLength(2);
    // Drawn: the sign-ups closed that day, whatever day had been planned.
    expect(el().querySelector('[data-testid="secret-santa-steps"]')!.textContent).toContain(
      'até 28/11',
    );
    (
      el().querySelector(
        '[data-testid="secret-santa-roster-reveal-btn"] button, button[data-testid="secret-santa-roster-reveal-btn"]',
      ) as HTMLButtonElement
    ).click();
    expect(opened).toBe(1);

    fixture.componentRef.setInput('cancelledAt', '2026-11-29T10:00:00.000Z');
    fixture.detectChanges();
    expect(banner().textContent).toContain('Amigo oculto cancelado');
  });

  it('shows the swap only when its day was set', () => {
    const steps = () => el().querySelectorAll('[data-testid="secret-santa-steps"] li.steps__step');
    expect(steps()).toHaveLength(2);
    fixture.componentRef.setInput('swapDate', '2026-12-24');
    fixture.detectChanges();
    expect(steps()).toHaveLength(3);
    expect(steps()[2].textContent).toContain('Troca');
  });

  it('puts a pencil on the guest own entries and opens the form to edit them', () => {
    const edits: string[] = [];
    fixture.componentInstance.edit.subscribe((id) => edits.push(id));
    fixture.componentRef.setInput('editableIds', ['rsvp_ana']);
    fixture.detectChanges();
    expect(editButtons().length).toBe(1);
    (editButtons()[0] as HTMLButtonElement).click();
    expect(edits).toEqual(['rsvp_ana']);

    fixture.componentRef.setInput('editing', {
      id: 'rsvp_ana',
      name: 'Ana',
      phone: '',
      giftOptions: ['Chinelo 39', 'Bíblia'],
      joinedBy: 'ana',
    });
    fixture.detectChanges();
    const sheet = document.querySelector('[data-testid="edit-own-santa-sheet"]')!;
    expect(sheet.querySelectorAll('[data-testid="own-santa-gift-item"]').length).toBe(2);
    expect(sheet.querySelector('[data-testid="own-santa-gift-input"]')).not.toBeNull();
  });

  it('shows the name of the guest and their relatives (from the profile), types a companion', () => {
    const sheet = () => document.querySelector('[data-testid="edit-own-santa-sheet"]')!;
    for (const [id, locked] of [
      ['rsvp_ana', true],
      ['rsvp_ana_f_fam1', true],
      ['rsvp_ana_c_soraya', false],
    ] as const) {
      fixture.componentRef.setInput('editing', {
        id,
        name: 'Ana',
        phone: '',
        giftOptions: [],
        joinedBy: 'ana',
      });
      fixture.detectChanges();
      expect(!!sheet().querySelector('[data-testid="own-santa-name"]'), id).toBe(locked);
      expect(!!sheet().querySelector('[data-testid="own-santa-name-input"]'), id).toBe(!locked);
    }
  });
});
