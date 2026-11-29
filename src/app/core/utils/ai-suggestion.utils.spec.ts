import { describe, expect, it } from 'vitest';
import {
  aiSuggestionThreshold,
  aiMenuWindow,
  eventDayCount,
  hasEventEnded,
  isAiSuggestionDue,
  suggestionKey,
  toAiSuggestion,
} from './ai-suggestion.utils';

// The same cases as ai-worker/test/suggestion.test.ts: the Worker writes the cache under this
// key and the app reads it, so both must agree.
const KEY_CASES = [
  [{ category: 'Churrasco', people: 18, items: [] }, 'churrasco_20p_vazio'],
  [
    { category: 'Churrasco', people: 20, items: ['Carvão', 'Pão de alho'] },
    'churrasco_20p_d99ebc22',
  ],
  [
    { category: 'Churrasco', people: 20, items: ['pao de ALHO', 'carvao', 'Carvão'] },
    'churrasco_20p_d99ebc22',
  ],
  [{ category: 'Festa Junina', people: 3, items: ['Pipoca'] }, 'festa-junina_5p_f3b5c6fb'],
  // Several days: the menu covers each one, so they are part of the key (a week at most).
  [{ category: 'Acampamento', people: 10, items: [], days: 5 }, 'acampamento_10p_vazio_5d'],
  [{ category: 'Acampamento', people: 10, items: [], days: 12 }, 'acampamento_10p_vazio_7d'],
  [{ category: 'Acampamento', people: 10, items: [], days: 1 }, 'acampamento_10p_vazio'],
] as const;

describe('suggestionKey', () => {
  it.each(KEY_CASES)('%o → %s', (input, key) => {
    expect(suggestionKey(input)).toBe(key);
  });
});

describe('eventDayCount', () => {
  it('counts both ends, and 1 with no end date', () => {
    expect(eventDayCount('2026-12-23T19:00:00', '2026-12-27T12:00:00')).toBe(5);
    expect(eventDayCount('2026-12-23T19:00:00', '2026-12-23T23:00:00')).toBe(1);
    expect(eventDayCount('2026-12-23T19:00:00', null)).toBe(1);
  });
});

describe('hasEventEnded', () => {
  const at = (iso: string) => new Date(iso);

  it('is over after its end date, and runs until then', () => {
    const start = '2026-12-23T19:00:00';
    const end = '2026-12-27T12:00:00';
    expect(hasEventEnded(start, end, at('2026-12-25T10:00:00'))).toBe(false);
    expect(hasEventEnded(start, end, at('2026-12-27T13:00:00'))).toBe(true);
  });

  it('without an end date, is over once its day ends', () => {
    expect(hasEventEnded('2026-12-24T20:00:00', null, at('2026-12-24T23:30:00'))).toBe(false);
    expect(hasEventEnded('2026-12-24T20:00:00', null, at('2026-12-25T00:10:00'))).toBe(true);
  });
});

describe('aiMenuWindow', () => {
  const start = '2026-12-23T19:00:00';
  const end = '2026-12-27T12:00:00';

  it('covers the whole event before it starts', () => {
    const window = aiMenuWindow(start, end, new Date('2026-12-20T09:00:00'));
    expect(window.days).toBe(5);
    expect(new Date(window.start).getDate()).toBe(23);
  });

  it('covers only the days left once it is running', () => {
    const window = aiMenuWindow(start, end, new Date('2026-12-25T09:00:00'));
    expect(window.days).toBe(3);
    expect(new Date(window.start).getDate()).toBe(25);
  });
});

describe('toAiSuggestion menu', () => {
  it('reads the cached menu in day order and an older answer without one', () => {
    const suggestion = toAiSuggestion({
      items: [],
      tip: '',
      menu: [
        { day: 2, dishes: [{ meal: 'Jantar', name: 'Arroz carreteiro', uses: ['Arroz'] }] },
        { day: 1, dishes: [{ meal: 'Almoço', name: 'Feijoada', uses: [] }, { name: '' }] },
      ],
    });
    expect(suggestion?.menu).toEqual([
      { day: 1, dishes: [{ meal: 'Almoço', name: 'Feijoada', uses: [] }] },
      { day: 2, dishes: [{ meal: 'Jantar', name: 'Arroz carreteiro', uses: ['Arroz'] }] },
    ]);
    expect(toAiSuggestion({ items: [], tip: '' })?.menu).toEqual([]);
  });
});

describe('isAiSuggestionDue', () => {
  it('shows once 70% of the expected people confirmed, rounded up', () => {
    expect(aiSuggestionThreshold(20)).toBe(14);
    expect(aiSuggestionThreshold(7)).toBe(5);
    expect(isAiSuggestionDue(20, 13)).toBe(false);
    expect(isAiSuggestionDue(20, 14)).toBe(true);
  });

  it('never shows without an expected number', () => {
    expect(isAiSuggestionDue(null, 50)).toBe(false);
    expect(isAiSuggestionDue(undefined, 50)).toBe(false);
  });
});

describe('toAiSuggestion', () => {
  it('keeps only complete items from the shared cache', () => {
    expect(
      toAiSuggestion({
        items: [
          { name: 'Carvão', quantity: 3, unit: 'sacos', reason: 'para a churrasqueira' },
          { name: '', quantity: 1, unit: 'un.' },
          { name: 'Gelo', quantity: 0, unit: 'sacos' },
          { name: 'Farofa', quantity: 2, unit: 'potes' },
        ],
        tip: 'Gelo no dia.',
      }),
    ).toEqual({
      menu: [],
      items: [
        { name: 'Carvão', quantity: 3, unit: 'sacos', reason: 'para a churrasqueira' },
        { name: 'Farofa', quantity: 2, unit: 'potes', reason: '' },
      ],
      tip: 'Gelo no dia.',
    });
    expect(toAiSuggestion(null)).toBeNull();
    expect(toAiSuggestion({ tip: 'sem itens' })).toBeNull();
  });
});
