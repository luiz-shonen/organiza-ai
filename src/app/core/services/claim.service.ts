import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { FirestoreGateway } from './firestore.gateway';
import type { EventClaims, ItemClaimEntry } from '../models';

/**
 * What each household brings to an event. One document per account holder at
 * `events/{eventId}/claims/{uid}`, so only that person can change it (see firestore.rules).
 */
@Injectable({ providedIn: 'root' })
export class ClaimService {
  private readonly gateway = inject(FirestoreGateway);

  private claimsPath(eventId: string): string {
    return `events/${eventId}/claims`;
  }

  listClaims(eventId: string): Observable<EventClaims[]> {
    return this.gateway.collectionSnapshot<Omit<EventClaims, 'id'>>(this.claimsPath(eventId));
  }

  async getClaims(eventId: string, uid: string): Promise<EventClaims | null> {
    return this.gateway.getDocWithId<Omit<EventClaims, 'id'>>(`${this.claimsPath(eventId)}/${uid}`);
  }

  /**
   * Replaces the household's entries; an empty list removes the document. The household is
   * named by its account (the document id is the uid), so no name is kept: neither on the
   * document nor on the account holder's own lines (`memberId` null). A relative has no account,
   * so their line keeps their name (`who`).
   */
  async saveClaims(
    eventId: string,
    uid: string,
    entries: readonly ItemClaimEntry[],
  ): Promise<void> {
    const path = `${this.claimsPath(eventId)}/${uid}`;
    if (entries.length === 0) {
      await this.gateway.deleteDoc(path);
      return;
    }
    await this.gateway.setDoc(path, {
      entries: entries.map((entry) =>
        entry.memberId === null ? { ...entry, who: '' } : { ...entry },
      ),
      updatedAt: new Date().toISOString(),
    });
  }
}
