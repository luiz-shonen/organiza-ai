import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { of } from 'rxjs';
import { ClaimService } from './claim.service';
import { FirestoreGateway } from './firestore.gateway';
import { createMockFirestoreGateway, MockFirestoreGateway } from '../../testing/mocks';

describe('ClaimService', () => {
  let service: ClaimService;
  let gateway: MockFirestoreGateway;

  beforeEach(() => {
    gateway = createMockFirestoreGateway();
    TestBed.configureTestingModule({
      providers: [ClaimService, { provide: FirestoreGateway, useValue: gateway }],
    });
    service = TestBed.inject(ClaimService);
  });

  it('streams the claims of one event', () => {
    gateway.collectionSnapshot.mockReturnValue(of([]));
    service.listClaims('evt-1').subscribe();
    expect(gateway.collectionSnapshot).toHaveBeenCalledWith('events/evt-1/claims');
  });

  it("stores the household's entries under the account holder's uid, named by it", async () => {
    const own = { itemId: 'i1', memberId: null, who: 'Ana', quantity: 2, bought: false };
    const relative = { itemId: 'i2', memberId: 'm1', who: 'Bia', quantity: 1, bought: false };
    await service.saveClaims('evt-1', 'uid-1', [own, relative]);

    const saved = gateway.setDoc.mock.calls[0][1] as Record<string, unknown>;
    expect(gateway.setDoc.mock.calls[0][0]).toBe('events/evt-1/claims/uid-1');
    // No copy of the account's name: not on the document, not on its own lines.
    expect(saved).not.toHaveProperty('name');
    expect(saved['entries']).toEqual([{ ...own, who: '' }, relative]);
  });

  it('removes the document when nothing is left', async () => {
    await service.saveClaims('evt-1', 'uid-1', []);
    expect(gateway.deleteDoc).toHaveBeenCalledWith('events/evt-1/claims/uid-1');
    expect(gateway.setDoc).not.toHaveBeenCalled();
  });
});
