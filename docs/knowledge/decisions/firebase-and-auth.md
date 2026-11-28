---
type: decision
title: Firebase, auth and permissions
status: active
supersedes: [AD-004, AD-005, AD-016, AD-017, AD-019, AD-022, AD-023, AD-024]
enforced_by:
  - firestore.rules
  - e2e/rules/*.rules.test.ts
related: [routes-and-domains.md, events-and-invites.md]
---

# Firebase, auth and permissions

What the screens do with this data (invite states, filters, "Quem vai") is in
[events-and-invites](events-and-invites.md).

- Firebase modular SDK used directly; no `@angular/fire`.
- Super admins are hardcoded in `AuthService.isSuperAdmin` and `firestore.rules`: `luiz.gmr.dev@gmail.com`, `jessica.calm.dev@gmail.com`.
- Open registration: any account signed in with Google or e-mail creates events it owns (`createdBy` must be its uid); anonymous RSVP accounts cannot. `/admins` keeps full write access on top of that.
- `firestore.rules` enforces the roles: the owner edits, cancels and deletes the event (and never changes `createdBy`) and invites; owner and collaborators manage items and guests; an invited account adds only its own uid to `collaborators`, while its invitation exists.
- Rules deploy only from `main` (`cd.yml`), so a PR preview runs against the rules already in production.
- The CD service account needs **Cloud Datastore Index Admin** to deploy `firestore.indexes.json`; without it the deploy fails with 403 and Hosting is not published ([gotcha](../gotchas/index-deploy-needs-index-admin.md)).
- Manual testing on the real project uses an e-mail test account (a regular user, not a super admin). Its e-mail and password live only in the gitignored `.env.local` (`TEST_ACCOUNT_EMAIL`, `TEST_ACCOUNT_PASSWORD`; names in `.env.example`), because the repository is public. E2E tests never use it; they mock auth.
- The editor shows "Sua conta não tem permissão para salvar este evento." when Firestore refuses a save.
- Signing in locally needs `public/runtime-config.js` (gitignored, copied from `runtime-config.example.js`) with the real web API key; without it the app falls back to the E2E placeholder key and every sign-in returns 400.
- `runtime-config.js` stays out of the service worker cache and is served with `Cache-Control: no-cache`; when it fails to load, `ensureRuntimeConfig` (in `main.ts`) loads it again before the app starts, so the first sign-in never goes out with the placeholder key.
- Sent to sign in by an invite (`/login?redirect=/evento/{id}`), the login page shows that invite's envelope (events are readable signed out), "{organizer} convida você" and the Google button.
- For now the login page offers Google only. The e-mail and password form is hidden, not removed: `/login?senha` shows it (the manual test account signs in there).
- The login page turns Firebase error codes into plain messages: "E-mail ou senha incorretos." (wrong password, or an e-mail that already has an account), too many attempts, no connection, and a missing API key.
- Each event has one owner (creator) and zero or more collaborators. Owners edit core data, cancel and delete; collaborators manage items and see guests.
- Collaborators are invited by name: the owner picks, in "Convidar colaboradores", a guest who confirmed with an account (not the owner, a collaborator or someone already invited). The invite lives at `events/{id}/invitations/{uid}` (`invitedUid`), read and claimed by that account whatever e-mail it signs in with; older invites by e-mail (`invitations/{email}`) still work. The bell follows the invites live and counts each one until it is answered (accepted or declined), even after its event page was opened.
- E-mail/password accounts get a non-blocking verification banner.
- The rules check the fields people write, because a client can skip the app's value objects. The limits are looser than the app's, so they stop abuse without rejecting anything the app saves:
  - Names on profiles, family members, guests, claims and item claims have at most 120 characters and no `< > { }`.
  - Phones are empty, or 10 to 20 digits and phone punctuation.
  - A family relationship must be one of the eight options (Avô/Avó and Pet included); a relative confirmed to an event carries it too.
  - A theme must be `light`, `dark` or `system`.
  - Events only have size limits: a title of up to 200 characters, a description of up to 2000, and a location of up to 500.
- On an update, the rules check only the fields that change. That way an older document with a value outside the rules can still be edited.
- There are no anonymous sessions (no `signInAnonymously`, no guest session in local storage): answering an invite needs an account, and the rules accept RSVPs from account holders only. A visitor signs in at `/login?redirect=/evento/{id}`; the login only follows app paths.
- **Data by reference: each fact lives once, read by its id.** The RSVP saves the guest by account (`uid`) with no name, phone, e-mail or photo (the guest list is public: a phone there would be too); the rules still accept an older answer that has them. A household's `claims` keep no name, and the account holder's own lines (`memberId` null) no `who`. A collaborator invite keeps only ids (`eventId`, `invitedBy`, `invitedUid` or `invitedEmail`): the event's title and the inviter's name are read when shown, in the app and in the push relay. The person's own phone lives only in `contacts/{uid}`, not in `users/{uid}`. Older documents still holding copies are only a fallback, and `scripts/migrate-referencia.mjs` takes them out.
- **What is still copied, on purpose:** a relative (family member) has no account, and `users/{uid}/family` is private, so their name, kinship and phone are copied into each event they go to (their guest entry, their claim lines' `who`, their amigo oculto entry); `NameSyncService` follows a rename on the profile into the open events. Someone added by hand, a companion and a typed amigo oculto participant have no other record, so their entry _is_ the record. `collaborators/{uid}.email` exists because organizers cannot read `users/{uid}`. A notification's title and body are a message, written once, like an e-mail.
- **Phones of people with an account live in `contacts/{uid}`** (`ContactService`): `phone` and `phoneVisibleTo`, the uids of who organizes an event the person confirmed (permissions, never data). The owner reads and writes it; uids on the list read it. Confirming adds the event's organizers; a collaborator who joins adds themself to the lists of the event's guests (`grantedVia` names the event, the rules check they organize it and the person answered it); a collaborator removed is taken out by the owner, one who leaves takes themself out. If a change fails the phone only does not show; an older answer's stored phone is the fallback. E-mail stays only in `users/{uid}`.
- **Names come from the profile, by account.** `publicProfiles/{uid}` (`name`, `photoURL`, readable by anyone, written by `UserService.publishName`, kept in step at each sign-in by `syncPublicName`, profile name first) is where every screen reads a person's name, through `PublicProfileService` (up to 30 per `documentId in` query, one live listener per person shared by all screens; the person's own save shows at once); a `name` stored on a guest, decline, claim, participant, event (`creatorName`) or draw link is only a fallback. `AuthService.displayName` is the signed-in person's own name (`users/{uid}.name`, then the Google name): use it, never `currentUser().displayName`, which is the Google account's. Saving a new name on the profile calls `setProfileName` only: nothing is rewritten in the events (see [events-and-invites](events-and-invites.md#names-follow-the-profile)).
- Companions outside the family are picked in "Levar acompanhantes?", the same panel as "Levar familiares?": names the member brought before come from `users/{uid}.savedCompanions` (up to 50), "Novo acompanhante" adds one, and up to 10 go with one RSVP. Confirming adds the chosen names to that history. The profile page manages the same list in "Meus acompanhantes" (add, rename, remove), like "Minha família"; a rename or removal changes the history only, not RSVPs already made.
- Each user keeps a private family roster at `users/{uid}/family`, used for batch RSVP.
- A member added with "Novo membro" in the RSVP drawer is saved to that roster at once (the page passes `addFamilyMember` in the drawer data) and selected; the drawer closes only on "Confirmar". The quick form is a group, not a `<form>`, because it sits inside the RSVP form.
- An invite is pending, confirmed or declined. Confirming adds the event to `users/{uid}.rsvpEvents` (Início reads it first; an older confirmation is added when the member opens the event), cancelling removes it.
- "Não poderei ir" (on a pending invite, or cancelling a confirmed one) opens an optional message for the organizer (`DeclineMessage`, up to 300 characters). It saves `events/{id}/declines/{uid}` ({name, message, declinedAt}), read only by that account and the event's owner and collaborators, who see it under "Não poderão ir" in "Quem vai" on the event page; and it adds the event to `users/{uid}.declinedEvents`, so Início tags it "Recusado", lists it under "Recusados" and leaves it out of "Pendentes". Confirming removes both.
- The amigo oculto roster (`secretSantaRoster`, names and gift options, no phones) is readable by any signed-in account; see [secret-santa](secret-santa.md).
- Amigo oculto (see [secret-santa](secret-santa.md)): participants are read and written by the owner and collaborators, except that an entry a guest made from the invite (`joinedBy`/`guestId`) is changed only by that guest; the draw (`events/{id}/secretSanta/draw`, with every link) by the owner only, created or redrawn only from the event's draw day; `secretSantaReveals/{token}` is `get` for anyone, signed in or not, never `list`, and only the owner of `eventId` creates or deletes it.
- In-app notifications live in `users/{uid}/notifications`: the member reads, marks read and deletes them; the only notice someone else may write is the amigo oculto one, by the event owner (see [secret-santa](secret-santa.md)).
- The collection group lookups (`guests.uid`, `invitations.invitedEmail`) need the single-field overrides in `firestore.indexes.json`; Firestore does not index collection group scope by default.
