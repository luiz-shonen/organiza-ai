import { describe, expect, it } from 'vitest';
import { AllBusyError, firstAnswer, providers } from '../src/llm';
import { parseSuggestion } from '../src/suggestion';

const INPUT = { category: 'Churrasco', people: 20, items: ['Carvão'] };
const JSON_ANSWER = JSON.stringify({
  items: [{ name: 'Picanha', quantity: 6, unit: 'kg' }],
  tip: 'Compre o gelo no dia.',
});

/** A fake provider endpoint: records each request body and answers from the queue. */
function recorder(answers: Response[]) {
  const bodies: Record<string, unknown>[] = [];
  const fetcher = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return answers.shift() ?? new Response('{}', { status: 500 });
  }) as typeof fetch;
  return { bodies, fetcher };
}

const geminiText = (text: string) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }));

describe('providers', () => {
  it('asks Gemini 3 to think as little as it can, with room for the answer', async () => {
    const { bodies, fetcher } = recorder([geminiText(JSON_ANSWER), geminiText(JSON_ANSWER)]);
    const list = providers({
      GEMINI_API_KEY: 'k',
      GEMINI_MODELS: 'gemini-3.5-flash-lite,gemini-3.8-flash',
    });
    await list[0].ask('s', 'u', fetcher);
    await list[1].ask('s', 'u', fetcher);
    const config = bodies.map((b) => b['generationConfig'] as Record<string, unknown>);
    expect(config[0]['thinkingConfig']).toEqual({ thinkingLevel: 'minimal' });
    // 3.8 Flash has no "minimal".
    expect(config[1]['thinkingConfig']).toEqual({ thinkingLevel: 'low' });
    expect(config[0]['maxOutputTokens']).toBeGreaterThanOrEqual(8192);
  });

  it('asks again without the thinking setting when the model refuses it', async () => {
    const { bodies, fetcher } = recorder([
      new Response('{"error":{"message":"Invalid thinking level"}}', { status: 400 }),
      geminiText(JSON_ANSWER),
    ]);
    const [model] = providers({ GEMINI_API_KEY: 'k', GEMINI_MODELS: 'gemini-3.6-flash' });
    expect(await model.ask('s', 'u', fetcher)).toBe(JSON_ANSWER);
    const config = bodies.map((b) => b['generationConfig'] as Record<string, unknown>);
    expect(config[0]['thinkingConfig']).toBeDefined();
    expect(config[1]['thinkingConfig']).toBeUndefined();
  });

  it('keeps only the answer, not the thoughts Gemini sends along', async () => {
    const { fetcher } = recorder([
      new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: 'pensando…', thought: true }, { text: JSON_ANSWER }] } },
          ],
        }),
      ),
    ]);
    const [model] = providers({ GEMINI_API_KEY: 'k', GEMINI_MODELS: 'gemini-3.5-flash-lite' });
    expect(await model.ask('s', 'u', fetcher)).toBe(JSON_ANSWER);
  });

  it("asks Groq's reasoning models for the least reasoning", async () => {
    const ok = () =>
      new Response(JSON.stringify({ choices: [{ message: { content: JSON_ANSWER } }] }));
    const { bodies, fetcher } = recorder([ok(), ok()]);
    const list = providers({
      GROQ_API_KEY: 'k',
      GROQ_MODELS: 'openai/gpt-oss-20b,qwen/qwen3.8-27b',
    });
    await list[0].ask('s', 'u', fetcher);
    await list[1].ask('s', 'u', fetcher);
    expect(bodies.map((b) => b['reasoning_effort'])).toEqual(['low', 'none']);
  });

  it('says why each model failed, for the log', async () => {
    const { fetcher } = recorder([
      new Response('{"error":{"code":"model_decommissioned"}}', { status: 400 }),
    ]);
    const list = providers({ GROQ_API_KEY: 'k', GROQ_MODELS: 'llama-3.3-70b-versatile' });
    const error = await firstAnswer(list, 's', 'u', (t) => t, fetcher).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AllBusyError);
    expect((error as AllBusyError).message).toContain('model_decommissioned');
  });
});

describe('parseSuggestion', () => {
  it('reads the JSON when the model thinks aloud or wraps it in words or a fence', () => {
    for (const text of [
      `<think>20 pessoas, churrasco…</think>${JSON_ANSWER}`,
      `Aqui está a sugestão:\n\`\`\`json\n${JSON_ANSWER}\n\`\`\``,
    ]) {
      expect(parseSuggestion(text, INPUT).items[0]).toMatchObject({ name: 'Picanha' });
    }
  });

  it('refuses an answer with no JSON, so the next model is tried', () => {
    expect(() => parseSuggestion('Desculpe, não consigo.', INPUT)).toThrow();
  });
});
