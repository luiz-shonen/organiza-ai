import { TestBed } from '@angular/core/testing';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { firstValueFrom, of } from 'rxjs';
import { EventService } from './event.service';
import { FirestoreGateway } from './firestore.gateway';
import { EventNotificationService } from './event-notification.service';
import { createMockFirestoreGateway, MockFirestoreGateway } from '../../testing/mocks';
import type { EventInvitation, PartyEvent } from '../models';

describe('EventService', () => {
  let service: EventService;
  let mockGateway: MockFirestoreGateway;
  let mockNotificationService: {
    notifyGuestsOfEventChange: ReturnType<typeof vi.fn>;
    notifyGuestsOfCancellation: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockGateway = createMockFirestoreGateway();
    mockNotificationService = {
      notifyGuestsOfEventChange: vi.fn().mockResolvedValue(undefined),
      notifyGuestsOfCancellation: vi.fn().mockResolvedValue(undefined),
    };

    TestBed.configureTestingModule({
      providers: [
        EventService,
        {
          provide: FirestoreGateway,
          useValue: mockGateway,
        },
        {
          provide: EventNotificationService,
          useValue: mockNotificationService,
        },
      ],
    });

    service = TestBed.inject(EventService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('listEvents', () => {
    it('returns observable of party events sorted by date', () => {
      const mockDocs = [
        {
          id: 'event-1',
          title: 'Festa 1',
          date: '2026-10-01T00:00:00.000Z',
          category: 'Party',
        },
      ];
      mockGateway.collectionSnapshot.mockReturnValue(of(mockDocs));

      let result = null as PartyEvent[] | null;
      service.listEvents().subscribe((events) => {
        result = events;
      });

      expect(result).toHaveLength(1);
      expect(result?.[0].title).toBe('Festa 1');
      expect(mockGateway.collectionSnapshot).toHaveBeenCalledWith('events', expect.anything());
    });
  });

  describe('getUserEvents', () => {
    it('returns empty array when uid is not provided', () => {
      let result: unknown = null;
      service.getUserEvents('').subscribe((events) => {
        result = events;
      });
      expect(result).toEqual([]);
    });

    it('combines owned and collaborated events without duplicates', async () => {
      const owned = [
        { id: 'e1', title: 'Owned Event', date: '2026-06-01T00:00:00.000Z' },
        { id: 'shared', title: 'Shared Event', date: '2026-08-01T00:00:00.000Z' },
      ];
      const collaborated = [
        { id: 'shared', title: 'Shared Event', date: '2026-08-01T00:00:00.000Z' },
        { id: 'e2', title: 'Collab Event', date: '2026-07-01T00:00:00.000Z' },
      ];

      mockGateway.collectionSnapshot.mockReturnValueOnce(of(owned));
      mockGateway.collectionSnapshot.mockReturnValueOnce(of(collaborated));

      const result: PartyEvent[] = await firstValueFrom(service.getUserEvents('user-123'));

      expect(result).toHaveLength(3);
      expect(result[0].id).toBe('e1');
      expect(result[1].id).toBe('e2');
      expect(result[2].id).toBe('shared');
    });

    it("names each event by its organizer's current profile name", async () => {
      mockGateway.collectionSnapshot.mockReturnValueOnce(
        of([
          {
            id: 'e1',
            title: 'Natal',
            date: '2026-12-24T00:00:00.000Z',
            createdBy: 'org-1',
            creatorName: 'Nome antigo',
          },
        ]),
      );
      mockGateway.collectionSnapshot.mockReturnValueOnce(of([]));
      // The organizers' public profiles, read in one batch by document id.
      mockGateway.collectionSnapshot.mockReturnValueOnce(
        of([{ id: 'org-1', name: 'Jéssica Araújo' }]),
      );

      const [event] = await firstValueFrom(service.getUserEvents('org-1'));

      expect(mockGateway.collectionSnapshot).toHaveBeenCalledWith('publicProfiles', {
        type: 'whereIdIn',
        ids: ['org-1'],
      });
      expect(event.creatorName).toBe('Jéssica Araújo');
    });
  });

  describe('getEvent', () => {
    it('returns observable of single event', () => {
      mockGateway.docSnapshot.mockReturnValue(
        of({ id: 'evt-1', title: 'Single Event', date: '2026-10-01T00:00:00.000Z' }),
      );

      let result = null as PartyEvent | null;
      service.getEvent('evt-1').subscribe((event) => {
        result = event;
      });

      expect(result?.id).toBe('evt-1');
      expect(result?.title).toBe('Single Event');
    });

    it('keeps the amigo oculto setting', () => {
      mockGateway.docSnapshot.mockReturnValue(
        of({ id: 'evt-1', title: 'Natal', secretSanta: { enabled: true, giftOptions: false } }),
      );

      let result = null as PartyEvent | null;
      service.getEvent('evt-1').subscribe((event) => {
        result = event;
      });

      expect(result?.secretSanta).toEqual({ enabled: true, giftOptions: false });
    });

    it('keeps "Aprovar presenças" only when it is on', () => {
      mockGateway.docSnapshot.mockReturnValue(of({ id: 'evt-1', requireApproval: true }));
      let result = null as PartyEvent | null;
      service.getEvent('evt-1').subscribe((event) => (result = event));
      expect(result?.requireApproval).toBe(true);

      mockGateway.docSnapshot.mockReturnValue(of({ id: 'evt-1' }));
      service.getEvent('evt-1').subscribe((event) => (result = event));
      expect(result).not.toHaveProperty('requireApproval');
    });

    it('returns null when document does not exist', () => {
      mockGateway.docSnapshot.mockReturnValue(of(null));

      let result: unknown = undefined;
      service.getEvent('evt-none').subscribe((event) => {
        result = event;
      });

      expect(result).toBeNull();
    });
  });

  describe('getEventById', () => {
    it('returns mapped PartyEvent when document exists', async () => {
      mockGateway.getDocWithId.mockResolvedValue({
        id: 'evt-1',
        title: 'Single Event',
        date: '2026-10-01T00:00:00.000Z',
        category: 'Party',
        status: 'active',
      });

      const result = await service.getEventById('evt-1');

      expect(result).not.toBeNull();
      expect(result?.id).toBe('evt-1');
      expect(result?.title).toBe('Single Event');
      expect(mockGateway.getDocWithId).toHaveBeenCalledWith('events/evt-1');
    });

    it('returns null when document does not exist', async () => {
      mockGateway.getDocWithId.mockResolvedValue(null);

      const result = await service.getEventById('evt-missing');

      expect(result).toBeNull();
    });

    it('returns null when getDocWithId throws an error', async () => {
      mockGateway.getDocWithId.mockRejectedValue(new Error('Firestore error'));

      const result = await service.getEventById('evt-error');

      expect(result).toBeNull();
    });
  });

  describe('createEvent', () => {
    it('adds new document to events collection with timestamps and active status', async () => {
      mockGateway.addDoc.mockResolvedValue('new-evt-id');

      const id = await service.createEvent({
        title: 'New Birthday',
        category: 'Birthday',
        description: 'Fun party',
        date: '2026-12-01T20:00:00.000Z',
        location: 'Club',
        pixKey: null,
        createdBy: 'user-123',
        creatorEmail: 'user@example.com',
      });

      expect(mockGateway.addDoc).toHaveBeenCalledWith(
        'events',
        expect.objectContaining({
          title: 'New Birthday',
          status: 'active',
          collaborators: [],
          createdAt: expect.any(String),
        }),
      );
      expect(id).toBe('new-evt-id');
    });
  });

  describe('updateEvent', () => {
    it('updates event and notifies guests when date or location changes', async () => {
      mockGateway.getDocWithId.mockResolvedValue({
        id: 'evt-1',
        title: 'Old Title',
        date: '2026-05-01T00:00:00.000Z',
        location: 'Old Location',
      });

      await service.updateEvent('evt-1', {
        date: '2026-06-01T00:00:00.000Z',
        location: 'New Location',
      });

      expect(mockGateway.updateDoc).toHaveBeenCalledWith(
        'events/evt-1',
        expect.objectContaining({
          date: '2026-06-01T00:00:00.000Z',
          location: 'New Location',
          updatedAt: expect.any(String),
        }),
      );

      expect(mockNotificationService.notifyGuestsOfEventChange).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'evt-1',
          date: '2026-06-01T00:00:00.000Z',
          location: 'New Location',
        }),
        'Data: 2026-06-01T00:00:00.000Z, Local: New Location',
      );
    });

    it('does not send notification when date and location remain unchanged', async () => {
      mockGateway.getDocWithId.mockResolvedValue({
        id: 'evt-1',
        title: 'Old Title',
        date: '2026-05-01T00:00:00.000Z',
        location: 'Same Location',
      });

      await service.updateEvent('evt-1', {
        description: 'New Description',
      });

      expect(mockNotificationService.notifyGuestsOfEventChange).not.toHaveBeenCalled();
    });

    it('handles notification dispatch error gracefully without failing update', async () => {
      mockGateway.getDocWithId.mockResolvedValue({
        id: 'evt-1',
        date: '2026-05-01T00:00:00.000Z',
      });
      mockNotificationService.notifyGuestsOfEventChange.mockRejectedValue(
        new Error('Push service failed'),
      );

      await expect(
        service.updateEvent('evt-1', { date: '2026-07-01T00:00:00.000Z' }),
      ).resolves.not.toThrow();
    });
  });

  describe('cancelEvent', () => {
    it('sets status to cancelled and sends cancellation notification', async () => {
      mockGateway.getDocWithId.mockResolvedValue({
        id: 'evt-1',
        title: 'Cancelled Party',
        status: 'active',
      });

      await service.cancelEvent('evt-1');

      expect(mockGateway.updateDoc).toHaveBeenCalledWith('events/evt-1', {
        status: 'cancelled',
        updatedAt: expect.any(String),
      });

      expect(mockNotificationService.notifyGuestsOfCancellation).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'evt-1',
          title: 'Cancelled Party',
          status: 'cancelled',
        }),
      );
    });
  });

  describe('deleteEvent', () => {
    it('deletes event document', async () => {
      await service.deleteEvent('evt-1');
      expect(mockGateway.deleteDoc).toHaveBeenCalledWith('events/evt-1');
    });
  });

  describe('collaborator management', () => {
    it('inviteCollaborator creates invitation document', async () => {
      await service.inviteCollaborator('evt-1', 'Collab@Test.com', 'host-uid');

      // Only ids: the bell names who invites by their profile, and the event by its own title.
      expect(mockGateway.setDoc).toHaveBeenCalledWith('events/evt-1/invitations/collab@test.com', {
        id: 'collab@test.com',
        eventId: 'evt-1',
        invitedEmail: 'collab@test.com',
        invitedBy: 'host-uid',
        createdAt: expect.any(String),
      });
    });

    it('removeCollaborator removes the UID, then their saved e-mail apart', async () => {
      mockGateway.deleteDoc.mockRejectedValueOnce(new Error('permission-denied'));
      await service.removeCollaborator('evt-1', 'user-collab-1');

      expect(mockGateway.arrayRemove).toHaveBeenCalledWith('user-collab-1');
      expect(mockGateway.updateDoc).toHaveBeenCalledWith('events/evt-1', {
        collaborators: expect.anything(),
        updatedAt: expect.any(String),
      });
      expect(mockGateway.deleteDoc).toHaveBeenCalledWith(
        'events/evt-1/collaborators/user-collab-1',
      );
    });

    it('removeCollaborator tells them once out, before their record goes, and never fails on it', async () => {
      const order: string[] = [];
      mockGateway.updateDoc.mockImplementationOnce(async () => void order.push('out'));
      mockGateway.deleteDoc.mockImplementationOnce(async () => void order.push('record'));
      await service.removeCollaborator('evt-1', 'user-collab-1', async () => {
        order.push('tell');
        throw new Error('permission-denied');
      });
      expect(order).toEqual(['out', 'tell', 'record']);
    });

    it('listPendingInvitations returns mapped invitations observable', () => {
      mockGateway.collectionSnapshot.mockReturnValue(
        of([
          {
            id: 'invited@test.com',
            eventId: 'evt-1',
            eventTitle: 'Party',
            invitedEmail: 'invited@test.com',
            invitedBy: 'Host',
            createdAt: '2026-01-01T00:00:00.000Z',
          },
        ]),
      );

      let result = null as EventInvitation[] | null;
      service.listPendingInvitations('evt-1').subscribe((invites) => {
        result = invites;
      });

      expect(result).toHaveLength(1);
      expect(result?.[0].invitedEmail).toBe('invited@test.com');
    });

    it('accepting an invite adds the account and removes the invite in one batch', async () => {
      await service.acceptInvitation('evt-100', 'User@Test.com', 'uid-999');

      expect(mockGateway.batchOps.update).toHaveBeenCalledWith('events/evt-100', {
        collaborators: expect.anything(),
        updatedAt: expect.any(String),
      });
      expect(mockGateway.batchOps.delete).toHaveBeenCalledWith(
        'events/evt-100/invitations/user@test.com',
      );
    });
  });
});
