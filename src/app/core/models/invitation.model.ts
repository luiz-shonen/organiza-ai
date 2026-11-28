/**
 * An invite to help organise an event, at `events/{eventId}/invitations/{id}`. The id is the
 * invited person's account (`invitedUid`), when the owner picked them by name among the guests
 * who confirmed; or the e-mail (`invitedEmail`), for invites sent before that.
 */
export interface EventInvitation {
  id: string;
  eventId: string;
  eventTitle: string;
  /** Empty on an invite by account. */
  invitedEmail: string;
  /** The invited account, on an invite by name. */
  invitedUid?: string;
  invitedBy: string;
  /** Who invites, as shown in the bell: their name and photo. */
  invitedByName?: string;
  invitedByPhoto?: string | null;
  createdAt: string;
}
