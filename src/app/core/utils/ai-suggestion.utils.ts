import {
  AI_MENU_MAX_DAYS,
  AI_SUGGESTION_THRESHOLD,
  type AiMenuDay,
  type AiSuggestedItem,
  type AiSuggestion,
  type AiSuggestionInput,
} from '../models/ai-suggestion.model';

/** "Pão de Alho!" → "pao-de-alho". Same as `normalize` in ai-worker/src/suggestion.ts. */
export function normalizeForAi(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * The `ai_cache` document id, `churrasco_20p_d99ebc22`: category, people rounded up to 5 and
 * the list's names. Must match `suggestionKey` in ai-worker/src/suggestion.ts, which writes it.
 */
export function suggestionKey(input: AiSuggestionInput): string {
  const category = normalizeForAi(input.category).slice(0, 40) || 'evento';
  const people = Math.min(999, Math.max(5, Math.ceil(input.people / 5) * 5));
  const names = [...new Set(input.items.map(normalizeForAi).filter(Boolean))].sort();
  const days = aiMenuDays(input.days);
  const list = names.length ? fnv1a(names.join('|')) : 'vazio';
  return `${category}_${people}p_${list}${days > 1 ? `_${days}d` : ''}`;
}

/** The days the menu covers: 1 to a week (the same as ai-worker's `menuDays`). */
export function aiMenuDays(days: number | null | undefined): number {
  return Math.min(AI_MENU_MAX_DAYS, Math.max(1, Math.round(days ?? 1)));
}

/**
 * How many days the event lasts, counting both ends (23 to 27 → 5), in local days; 1 with no
 * end date or an end on the same day.
 */
export function eventDayCount(date: string, endDate?: string | null): number {
  const start = new Date(date);
  const end = new Date(endDate ?? '');
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return 1;
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.max(1, Math.round((day(end) - day(start)) / 86_400_000) + 1);
}

/**
 * The event is over: past its end (`endDate`), or past the end of its day when it has none. While
 * it runs (a camp on its 3rd day) the assistant still helps; once it is over it goes away.
 */
export function hasEventEnded(
  date: string | null | undefined,
  endDate?: string | null,
  now = new Date(),
): boolean {
  const end = new Date(endDate ?? '');
  if (!isNaN(end.getTime())) return end.getTime() < now.getTime();
  const start = new Date(date ?? '');
  if (isNaN(start.getTime())) return false;
  const endOfDay = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
  return endOfDay.getTime() <= now.getTime();
}

/**
 * The days the menu covers: from the event's first day, or from today once it is running, to its
 * last day. On the 25th of a 23-to-27 event: from the 25th, 3 days (25, 26, 27).
 */
export function aiMenuWindow(
  date: string,
  endDate?: string | null,
  now = new Date(),
): { start: string; days: number } {
  const start = new Date(date);
  if (isNaN(start.getTime())) return { start: date, days: 1 };
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const first = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const from = today > first ? today : first;
  return { start: from.toISOString(), days: eventDayCount(from.toISOString(), endDate) };
}

/** How many confirmed people bring the assistant up: 70% of the expected, rounded up. */
export function aiSuggestionThreshold(expectedGuests: number): number {
  return Math.ceil(expectedGuests * AI_SUGGESTION_THRESHOLD);
}

/** The assistant shows once enough of the expected people confirmed. */
export function isAiSuggestionDue(
  expectedGuests: number | null | undefined,
  confirmedPeople: number,
): boolean {
  return !!expectedGuests && confirmedPeople >= aiSuggestionThreshold(expectedGuests);
}

/** Compares a suggestion with the items already on the list: case, accents and spaces aside. */
export function suggestedItemKey(item: Pick<AiSuggestedItem, 'name'>): string {
  return normalizeForAi(item.name);
}

/** A cached or fresh answer, checked again on read: the cache is shared between accounts. */
export function toAiSuggestion(data: unknown): AiSuggestion | null {
  if (!data || typeof data !== 'object') return null;
  const { items, tip } = data as { items?: unknown; tip?: unknown };
  if (!Array.isArray(items)) return null;
  const clean = items
    .filter(
      (item): item is AiSuggestedItem =>
        !!item &&
        typeof item.name === 'string' &&
        !!item.name.trim() &&
        Number.isInteger(item.quantity) &&
        item.quantity >= 1 &&
        typeof item.unit === 'string',
    )
    .slice(0, 15)
    .map((item) => ({
      name: item.name.slice(0, 60),
      quantity: Math.min(999, item.quantity),
      unit: item.unit.slice(0, 20),
      reason: typeof item.reason === 'string' ? item.reason.slice(0, 120) : '',
    }));
  return {
    menu: toAiMenu((data as { menu?: unknown }).menu),
    items: clean,
    tip: typeof tip === 'string' ? tip.slice(0, 200) : '',
  };
}

/** The cached menu, checked again on read: days in order, dishes with a name. */
function toAiMenu(value: unknown): AiMenuDay[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (entry): entry is { day: number; dishes: unknown } =>
        !!entry && Number.isInteger(entry.day) && entry.day >= 1 && Array.isArray(entry.dishes),
    )
    .slice(0, AI_MENU_MAX_DAYS)
    .map((entry) => ({
      day: entry.day,
      dishes: (entry.dishes as Record<string, unknown>[])
        .filter((dish) => !!dish && typeof dish['name'] === 'string' && !!dish['name'].trim())
        .slice(0, 4)
        .map((dish) => ({
          meal: typeof dish['meal'] === 'string' ? dish['meal'].slice(0, 20) : '',
          name: String(dish['name']).slice(0, 60),
          uses: (Array.isArray(dish['uses']) ? dish['uses'] : [])
            .filter((use): use is string => typeof use === 'string')
            .slice(0, 6)
            .map((use) => use.slice(0, 60)),
        })),
    }))
    .filter((entry) => entry.dishes.length > 0)
    .sort((a, b) => a.day - b.day);
}
