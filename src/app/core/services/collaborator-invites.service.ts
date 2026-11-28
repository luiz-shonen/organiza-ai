import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { skip, type Observable, type Subscription } from 'rxjs';
import type { EventInvitation } from '../models';
import { AuthService } from './auth.service';
import { EventService } from './event.service';
import { InboxService } from './inbox.service';
import { PeopleNoticesService } from './people-notices.service';
import { collaboratorNotificationId } from '../models';

/**
 * The invites to help organise an event that the signed-in person received (by e-mail, or by
 * account when the owner picked them by name) and has not answered. They show in the notifications bell; on the event's page the person accepts
 * (and becomes a collaborator) or declines.
 */
@Injectable({ providedIn: 'root' })
export class CollaboratorInvitesService {
  private readonly auth = inject(AuthService);
  private readonly events = inject(EventService);
  private readonly inbox = inject(InboxService);
  private readonly notices = inject(PeopleNoticesService);

  private readonly list = signal<EventInvitation[]>([]);
  readonly invites = this.list.asReadonly();
  /**
   * While the app is open the invites follow the database live: one sent now shows in the bell
   * (and on the event page) at once, like the phone notice. Coming back to the app reads again.
   * An invite counts on the bell until it is answered: it waits for the person.
   */
  private readonly watching = signal(false);
  private live: Subscription[] = [];
  watch(): void {
    if (this.watching() || typeof window === 'undefined') return;
    this.watching.set(true);
    const again = () => {
      if (document.visibilityState === 'visible') void this.refresh();
    };
    window.addEventListener('focus', again);
    document.addEventListener('visibilitychange', again);
  }

  /** Whoever is signed in: their invites are followed (once `watch` started). */
  private readonly followUser = effect(() => {
    if (!this.watching()) return;
    const user = this.auth.currentUser();
    untracked(() => this.follow(user?.email ?? '', user?.uid ?? ''));
  });

  /** Any change to this person's invites (new, withdrawn) reads the list again. */
  private follow(email: string, uid: string): void {
    this.live.forEach((sub) => sub.unsubscribe());
    this.live = [];
    const normalizedEmail = email.toLowerCase().trim();
    const sources = [
      normalizedEmail && this.events.invitationsChanges('invitedEmail', normalizedEmail),
      uid && this.events.invitationsChanges('invitedUid', uid),
    ].filter((source): source is Observable<unknown[]> => !!source);
    for (const source of sources) {
      this.live.push(
        source.pipe(skip(1)).subscribe({ next: () => void this.refresh(), error: () => undefined }),
      );
    }
  }

  async refresh(): Promise<void> {
    const user = this.auth.currentUser();
    if (!user?.email && !user?.uid) {
      this.list.set([]);
      return;
    }
    try {
      this.list.set(await this.events.invitationsFor(user.email ?? '', user.uid));
    } catch {
      this.list.set([]);
    }
  }

  forEvent(eventId: string): EventInvitation | null {
    return this.list().find((invite) => invite.eventId === eventId) ?? null;
  }

  async accept(invite: EventInvitation): Promise<void> {
    const uid = this.auth.currentUser()?.uid;
    if (!uid) return;
    const me = this.auth.currentUser();
    await this.events.acceptInvitation(
      invite.eventId,
      invite.id || invite.invitedEmail,
      uid,
      me?.email || invite.invitedEmail,
    );
    this.drop(invite);
    await this.remember(invite, true);
    void this.notices.collaboration(
      invite.eventId,
      me?.displayName || me?.email?.split('@')[0] || '',
      true,
    );
  }

  async decline(invite: EventInvitation): Promise<void> {
    await this.events.declineInvitation(invite.eventId, invite.id || invite.invitedEmail);
    this.drop(invite);
    await this.remember(invite, false);
    // Who organizes hears the answer, as they do when someone accepts.
    const me = this.auth.currentUser();
    void this.notices.collaborationDeclined(
      invite.eventId,
      me?.displayName || me?.email?.split('@')[0] || '',
    );
  }

  /**
   * Events the person already helps organise, joined before the history existed (or when it
   * could not be saved): each gets its line in the bell's history, once.
   */
  async backfillHistory(): Promise<void> {
    const uid = this.auth.currentUser()?.uid;
    if (!uid) return;
    const events = await this.events.collaboratingOn(uid).catch(() => []);
    for (const event of events) {
      const id = collaboratorNotificationId(event.id);
      if (await this.inbox.has(uid, id)) continue;
      const by = event.organizerName ? ` · por ${event.organizerName}` : '';
      await this.inbox
        .record(uid, {
          id,
          kind: 'collaborator',
          eventId: event.id,
          title: 'Você colabora neste evento',
          body: `${event.title || 'Um evento'}${by}`,
          actionLabel: 'Ver evento',
          actionUrl: `/evento/${event.id}`,
          createdAt: new Date().toISOString(),
        })
        .catch(() => undefined);
    }
  }

  /** The answered invite stays in the bell's history; best effort, never undoing the answer. */
  private async remember(invite: EventInvitation, accepted: boolean): Promise<void> {
    const uid = this.auth.currentUser()?.uid;
    if (!uid) return;
    const by = invite.invitedByName ? ` · por ${invite.invitedByName}` : '';
    await this.inbox
      .record(uid, {
        id: collaboratorNotificationId(invite.eventId),
        kind: 'collaborator',
        eventId: invite.eventId,
        title: accepted ? 'Você aceitou colaborar' : 'Você recusou o convite para colaborar',
        body: `${invite.eventTitle || 'Um evento'}${by}`,
        actionLabel: 'Ver evento',
        actionUrl: `/evento/${invite.eventId}`,
        createdAt: new Date().toISOString(),
      })
      .catch(() => undefined);
  }

  private drop(invite: EventInvitation): void {
    this.list.update((list) => list.filter((i) => i.eventId !== invite.eventId));
  }
}
