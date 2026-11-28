import type { EventClaims, FamilyRelationship, Guest, PartyItem } from '../models';
import { formatQuantity } from './item-progress.utils';
import { getRelationshipLabel, isPet, sortByKinship } from './relationship.utils';

/** Who the person is to the guest: themself, their family, or someone they bring along. */
export type GuestRole = 'Convidado(a)' | 'Família' | 'Acompanhante';

/** One person going: the account holder, a relative or a companion, and what they bring. */
export interface GuestPerson {
  name: string;
  role: GuestRole;
  /**
   * The tag beside the name: a relative's kinship ("Cônjuge", "Pet"), or "Acompanhante" for
   * someone the guest brings; none for the guest, or a relative confirmed before kinships.
   */
  kinship?: string;
  /** A relative's WhatsApp, from the family on the guest's profile (organizers see it). */
  phone?: string;
  /** A pet of the family: listed, but not counted as a person. */
  pet?: boolean;
  /** A relative's own guest entry and kinship, for editing someone added by hand. */
  guestId?: string;
  relationship?: FamilyRelationship;
  /** "2 kg de Carne" or "1 Bolo", one line per item. */
  bring: string[];
}

/** One confirmed household on the event page: who comes and what they bring. */
export interface GuestHousehold {
  id: string;
  name: string;
  phone: string;
  /** The account holder's photo (their Google account's, saved with the answer). */
  photoUrl?: string | null;
  /** Companions and family members coming with the account holder. */
  people: string[];
  /** Everything the household brings, all people together. */
  bring: string[];
  /** The account holder first, then the family, then the companions. */
  members: GuestPerson[];
  /** How many of the members are pets; missing means none. */
  pets?: number;
  /** Put on the list by an organizer ("Adicionar alguém à mão"), not by answering the invite. */
  manual?: boolean;
  /** The event's owner: always going, listed first with a crown on the avatar, never an answer. */
  host?: boolean;
  /** Helps organise the event (a collaborator who answered): a handshake on the avatar. */
  collaborator?: boolean;
  /** When the guest confirmed (ISO). */
  confirmedAt?: string;
}

/** People in a household, pets left out. */
export function householdPeople(household: GuestHousehold): number {
  return household.members.length - (household.pets ?? 0);
}

/** Everyone going and the pets, apart: "30 pessoas confirmadas · 2 pets". */
export function countGuests(guests: readonly Guest[]): { people: number; pets: number } {
  return guests.reduce(
    (total, guest) =>
      isPet(guest.relationship)
        ? { ...total, pets: total.pets + 1 }
        : {
            ...total,
            people: total.people + 1 + (guest.companions?.length ?? guest.companionsCount ?? 0),
          },
    { people: 0, pets: 0 },
  );
}

function bringLine(item: PartyItem, quantity: number): string {
  return item.unit
    ? `${formatQuantity(quantity, item.unit)} de ${item.name}`
    : `${quantity} ${item.name}`;
}

/** Adds up the quantity per item and writes one line per item. */
function linesFor(
  totals: ReadonlyMap<string, number>,
  itemsById: ReadonlyMap<string, PartyItem>,
): string[] {
  return [...totals]
    .map(([itemId, quantity]) => {
      const item = itemsById.get(itemId);
      return item ? bringLine(item, quantity) : '';
    })
    .filter(Boolean);
}

function add(totals: Map<string, number>, itemId: string, quantity: number): void {
  totals.set(itemId, (totals.get(itemId) ?? 0) + quantity);
}

/**
 * Groups the guest list by household: the account holder, the family members confirmed
 * with them (`primaryGuestId`) and their companions, and what each person claimed.
 */
export function buildGuestHouseholds(
  guests: readonly Guest[],
  items: readonly PartyItem[],
  claims: readonly EventClaims[],
): GuestHousehold[] {
  const itemsById = new Map(items.map((item) => [item.id, item]));

  return guests
    .filter((guest) => !guest.primaryGuestId)
    .map((guest) => {
      const uid = guest.uid || guest.id;
      // Relatives in kinship order (cônjuge, filhos, pai/mãe…); companions come after them.
      const familyGuests = sortByKinship(guests.filter((member) => member.primaryGuestId === uid));
      const entries = claims.find((claim) => claim.id === uid)?.entries ?? [];

      // memberId null is the account holder; any other id is a relative.
      const byMember = new Map<string | null, Map<string, number>>();
      const names = new Map<string | null, string>();
      for (const entry of entries) {
        if (!byMember.has(entry.memberId)) byMember.set(entry.memberId, new Map());
        add(byMember.get(entry.memberId)!, entry.itemId, entry.quantity);
        names.set(entry.memberId, entry.who);
      }
      // Claims made before households existed: the whole item, by the account holder.
      for (const item of items) {
        if (item.claimedBy?.uid === uid && !entries.some((entry) => entry.itemId === item.id)) {
          if (!byMember.has(null)) byMember.set(null, new Map());
          add(byMember.get(null)!, item.id, item.quantity);
        }
      }

      const holder: GuestPerson = {
        name: guest.name,
        role: 'Convidado(a)',
        bring: linesFor(byMember.get(null) ?? new Map(), itemsById),
      };
      const familyIds = familyGuests.map((member) => member.id.replace(`${uid}_`, ''));
      const family: GuestPerson[] = familyGuests.map((member, index) => ({
        name: member.name,
        role: 'Família',
        guestId: member.id,
        ...(member.relationship
          ? {
              kinship: getRelationshipLabel(member.relationship),
              relationship: member.relationship,
            }
          : {}),
        ...(member.phone ? { phone: member.phone } : {}),
        ...(isPet(member.relationship) ? { pet: true } : {}),
        bring: linesFor(byMember.get(familyIds[index]) ?? new Map(), itemsById),
      }));
      // A relative who brings something but is no longer on the guest list still shows.
      for (const [memberId, totals] of byMember) {
        if (memberId !== null && !familyIds.includes(memberId)) {
          family.push({
            name: names.get(memberId) ?? 'Familiar',
            role: 'Família',
            bring: linesFor(totals, itemsById),
          });
        }
      }
      const named = guest.companions?.map((companion) => companion.name) ?? [];
      const unnamed = named.length ? 0 : (guest.companionsCount ?? 0);
      const companions: GuestPerson[] = [
        ...named,
        ...(unnamed ? [unnamed === 1 ? '1 acompanhante' : `${unnamed} acompanhantes`] : []),
      ].map((name) => ({ name, role: 'Acompanhante', kinship: 'Acompanhante', bring: [] }));

      const allTotals = new Map<string, number>();
      for (const totals of byMember.values()) {
        for (const [itemId, quantity] of totals) add(allTotals, itemId, quantity);
      }

      return {
        id: guest.id,
        name: guest.name,
        phone: guest.phone ?? '',
        ...(guest.photoUrl ? { photoUrl: guest.photoUrl } : {}),
        ...(guest.confirmedAt ? { confirmedAt: guest.confirmedAt } : {}),
        people: [...family, ...companions].map((person) => person.name),
        bring: linesFor(allTotals, itemsById),
        members: [holder, ...family, ...companions],
        ...(family.some((person) => person.pet)
          ? { pets: family.filter((person) => person.pet).length }
          : {}),
        ...(guest.addedBy ? { manual: true } : {}),
      };
    });
}
