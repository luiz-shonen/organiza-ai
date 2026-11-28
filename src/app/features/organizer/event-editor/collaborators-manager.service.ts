import { Injectable, computed, inject, signal } from '@angular/core';
import { combineLatest, firstValueFrom, map, of, switchMap, type Subscription } from 'rxjs';
import type { EventInvitation, Guest, PartyEvent } from '../../../core/models';
import {
  AuthService,
  DrawerService,
  EventService,
  GuestService,
  PeopleNoticesService,
  PublicProfileService,
  UserService,
} from '../../../core/services';
import { explainError } from '../../../core/utils/error.utils';
import { FeedbackService, OrgDialogService } from '../../../shared/ui';

interface CollaboratorRow {
  id: string;
  label: string;
}

/**
 * "Colaboradores": the drawer where the owner invites, by name, one of the guests who confirmed
 * with an account to help organise the event. The name shows at once under "Convites pendentes"
 * (and can be withdrawn); when that person accepts, they are listed under "Colaboradores ativos".
 * The drawer follows all of it live while open. Opened from the editor and the event page.
 */
@Injectable({ providedIn: 'root' })
export class CollaboratorsManagerService {
  private readonly drawerService = inject(DrawerService);
  private readonly eventService = inject(EventService);
  private readonly userService = inject(UserService);
  private readonly authService = inject(AuthService);
  private readonly peopleNotices = inject(PeopleNoticesService);
  private readonly guestService = inject(GuestService);
  private readonly profiles = inject(PublicProfileService);
  private readonly feedback = inject(FeedbackService);
  private readonly dialogs = inject(OrgDialogService);

  open(event: Pick<PartyEvent, 'id' | 'title'>): void {
    if (!event.id) return;
    const eventId = event.id;
    const collaborators = signal<readonly CollaboratorRow[]>([]);
    const invitations = signal<readonly EventInvitation[]>([]);
    /** The guests who confirmed with an account, by uid, with the name their profile shows. */
    const confirmed = signal<readonly { uid: string; name: string }[]>([]);
    const ownerUid = signal('');
    const names = new Map<string, string>();
    const nameOf = (uid: string) =>
      confirmed().find((person) => person.uid === uid)?.name || names.get(uid) || 'Convidado(a)';
    const pendingInvites = computed(() =>
      invitations().map((invite) => ({
        id: invite.id,
        label: invite.invitedUid ? nameOf(invite.invitedUid) : invite.invitedEmail || invite.id,
      })),
    );
    const candidates = computed(() => {
      const taken = new Set([
        ownerUid(),
        ...collaborators().map((c) => c.id),
        ...invitations().map((invite) => invite.invitedUid ?? ''),
      ]);
      return confirmed()
        .filter((person) => !taken.has(person.uid))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    });

    const live: Subscription[] = [
      // Who collaborates (the event), each with the e-mail they saved on accepting the invite.
      combineLatest([
        this.eventService.getEvent(eventId).pipe(
          map((ev) => {
            ownerUid.set(ev?.createdBy ?? '');
            return ev?.collaborators ?? [];
          }),
        ),
        this.eventService.collaboratorEmails$(eventId),
      ]).subscribe({
        next: ([ids, emails]) => {
          collaborators.set(ids.map((id) => ({ id, label: emails[id] || names.get(id) || '…' })));
          // Someone who accepted before e-mails were kept shows their name until they sign in.
          for (const id of ids.filter((id) => !emails[id] && !names.has(id))) {
            names.set(id, '');
            void this.userService
              .publicName(id)
              .catch(() => '')
              .then((name) => {
                names.set(id, name || 'Colaborador(a)');
                collaborators.update((list) =>
                  list.map((c) =>
                    c.id === id && c.label === '…' ? { ...c, label: names.get(id)! } : c,
                  ),
                );
              });
          }
        },
        error: () => undefined,
      }),
      this.eventService.listPendingInvitations(eventId).subscribe({
        next: (invites) => invitations.set(invites),
        error: () => undefined,
      }),
      // Who may be invited: the guests who confirmed with an account, named by their profile.
      this.guestService
        .listGuests(eventId)
        .pipe(
          map((guests) => confirmedAccounts(guests)),
          switchMap((guests) =>
            guests.length
              ? this.profiles.profilesOf$(guests.map((guest) => guest.uid)).pipe(
                  map((found) =>
                    guests.map((guest) => ({
                      uid: guest.uid,
                      name: found[guest.uid]?.name || guest.name || 'Convidado(a)',
                    })),
                  ),
                )
              : of([]),
          ),
        )
        .subscribe({ next: (people) => confirmed.set(people), error: () => undefined }),
    ];

    this.drawerService.open({
      kind: 'collaborator',
      data: { collaborators, pendingInvites, candidates },
      onClose: () => live.forEach((sub) => sub.unsubscribe()),
      onAction: async (action) => {
        if (action.action === 'invite') {
          if (invitations().some((invite) => invite.invitedUid === action.uid)) {
            this.feedback.success(`${action.name} já está em Convites pendentes`);
            return;
          }
          try {
            // Who invites goes by account: the bell names them from their profile.
            await this.eventService.invitePersonToCollaborate(
              eventId,
              action.uid,
              this.authService.currentUser()?.uid ?? '',
            );
            this.peopleNotices.collaboratorInvited(eventId, action.uid);
            this.feedback.success(`Convite enviado para ${action.name}`);
          } catch (error) {
            this.feedback.error(explainError('Não foi possível enviar o convite', error));
          }
          return;
        }
        if (action.action === 'cancelInvite') {
          try {
            await this.eventService.cancelInvitation(eventId, action.invitationId);
            this.feedback.success(`Convite para ${action.label} removido`);
          } catch (error) {
            this.feedback.error(explainError('Não foi possível remover o convite', error));
          }
          return;
        }
        const label =
          collaborators().find((c) => c.id === action.collaboratorId)?.label ?? 'Essa pessoa';
        const confirmed = await firstValueFrom(
          this.dialogs.confirm({
            title: 'Remover colaborador',
            message: `${label} deixa de poder editar os itens e ver a lista de convidados deste evento.`,
            confirmLabel: 'Remover',
            tone: 'danger',
            icon: 'block',
          }),
        );
        if (!confirmed) return;
        try {
          // They hear it in the bell (and on the phone), right as they are out.
          const removed = action.collaboratorId;
          await this.eventService.removeCollaborator(eventId, removed, () =>
            this.peopleNotices.collaboratorRemoved(event, removed),
          );
          this.feedback.success('Colaborador removido');
        } catch (error) {
          this.feedback.error(explainError('Não foi possível remover o colaborador', error));
        }
      },
    });
  }
}

/** Each guest who confirmed with an account, once (their relatives have no account of their own). */
function confirmedAccounts(guests: readonly Guest[]): { uid: string; name: string }[] {
  const seen = new Set<string>();
  return guests
    .filter((guest): guest is Guest & { uid: string } => guest.isConfirmed && !!guest.uid)
    .filter((guest) => !guest.primaryGuestId && !seen.has(guest.uid) && !!seen.add(guest.uid))
    .map((guest) => ({ uid: guest.uid, name: guest.name }));
}
