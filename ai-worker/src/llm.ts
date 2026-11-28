/**
 * The free AI providers, tried in order within one request: each Gemini model, then each
 * Groq model. Any failure (429, 5xx, timeout, an answer that does not parse) moves on.
 */

export interface Provider {
  readonly name: string;
  /** The model's raw text answer. */
  ask(system: string, user: string, fetcher: typeof fetch): Promise<string>;
}

export class AllBusyError extends Error {
  constructor(readonly tried: string[]) {
    super(`every provider failed: ${tried.join(', ')}`);
  }
}

const TIMEOUT_MS = 12_000;
/**
 * Room for the answer. Today's models think before answering and the thinking counts against
 * this cap: at 2048 a Gemini 3.8 Flash thinking at its default level ran out before the JSON
 * ended, so every answer failed to parse and the app said "busy".
 */
const MAX_OUTPUT_TOKENS = 8192;

/** Gemini 3.x: the least thinking each model accepts; a list of items needs none. */
function geminiThinking(model: string): { thinkingLevel: string } | null {
  if (!/^gemini-3/.test(model)) return null;
  // 3.8 Flash has no "minimal"; the others (3.6 Flash, the Flash-Lites) do.
  return { thinkingLevel: /^gemini-3\.8/.test(model) ? 'low' : 'minimal' };
}

/** Groq's reasoning models: the least reasoning each accepts. */
function groqReasoning(model: string): string | null {
  if (model.startsWith('openai/gpt-oss')) return 'low';
  if (model.startsWith('qwen/')) return 'none';
  return null;
}

function models(list: string | undefined): string[] {
  return (list ?? '')
    .split(',')
    .map((model) => model.trim())
    .filter(Boolean);
}

async function postJson(
  fetcher: typeof fetch,
  url: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<unknown> {
  const response = await fetcher(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160);
    throw new HttpError(response.status, detail);
  }
  return response.json();
}

/** A provider's error, with the start of its body in the log ("model_decommissioned"…). */
class HttpError extends Error {
  constructor(
    readonly status: number,
    detail: string,
  ) {
    super(`HTTP ${status}${detail ? ` ${detail}` : ''}`);
  }
}

/**
 * Asks with the thinking setting, and once more without it if the model refuses the request
 * (400): a setting a model does not take must not cost us that model.
 */
async function withoutExtrasOn400<T>(
  ask: (extras: boolean) => Promise<T>,
  hasExtras: boolean,
): Promise<T> {
  try {
    return await ask(hasExtras);
  } catch (error) {
    if (hasExtras && error instanceof HttpError && error.status === 400) return ask(false);
    throw error;
  }
}

function gemini(model: string, apiKey: string): Provider {
  return {
    name: `gemini:${model}`,
    async ask(system, user, fetcher) {
      const thinking = geminiThinking(model);
      const body = (await withoutExtrasOn400(
        (extras) =>
          postJson(
            fetcher,
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
            { 'x-goog-api-key': apiKey },
            {
              systemInstruction: { parts: [{ text: system }] },
              contents: [{ role: 'user', parts: [{ text: user }] }],
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.4,
                maxOutputTokens: MAX_OUTPUT_TOKENS,
                ...(extras && thinking ? { thinkingConfig: thinking } : {}),
              },
            },
          ),
        !!thinking,
      )) as {
        candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
      };
      const text = body.candidates?.[0]?.content?.parts
        ?.filter((part) => !part.thought)
        .map((part) => part.text ?? '')
        .join('');
      if (!text) throw new Error('empty answer');
      return text;
    },
  };
}

function groq(model: string, apiKey: string): Provider {
  return {
    name: `groq:${model}`,
    async ask(system, user, fetcher) {
      const reasoning = groqReasoning(model);
      const body = (await withoutExtrasOn400(
        (extras) =>
          postJson(
            fetcher,
            'https://api.groq.com/openai/v1/chat/completions',
            { authorization: `Bearer ${apiKey}` },
            {
              model,
              messages: [
                { role: 'system', content: system },
                { role: 'user', content: user },
              ],
              response_format: { type: 'json_object' },
              temperature: 0.4,
              max_tokens: MAX_OUTPUT_TOKENS,
              ...(extras && reasoning ? { reasoning_effort: reasoning } : {}),
            },
          ),
        !!reasoning,
      )) as { choices?: { message?: { content?: string } }[] };
      const text = body.choices?.[0]?.message?.content;
      if (!text) throw new Error('empty answer');
      return text;
    },
  };
}

export interface ProviderEnv {
  readonly GEMINI_API_KEY?: string;
  readonly GROQ_API_KEY?: string;
  readonly GEMINI_MODELS?: string;
  readonly GROQ_MODELS?: string;
}

/** Gemini first, Groq as the fallback; a provider without a key is left out. */
export function providers(env: ProviderEnv): Provider[] {
  return [
    ...(env.GEMINI_API_KEY
      ? models(env.GEMINI_MODELS).map((m) => gemini(m, env.GEMINI_API_KEY!))
      : []),
    ...(env.GROQ_API_KEY ? models(env.GROQ_MODELS).map((m) => groq(m, env.GROQ_API_KEY!)) : []),
  ];
}

/** The first answer that `parse` accepts, and who gave it. */
export async function firstAnswer<T>(
  list: readonly Provider[],
  system: string,
  user: string,
  parse: (text: string) => T,
  fetcher: typeof fetch = fetch,
): Promise<{ value: T; provider: string }> {
  const tried: string[] = [];
  for (const provider of list) {
    try {
      const value = parse(await provider.ask(system, user, fetcher));
      return { value, provider: provider.name };
    } catch (error) {
      tried.push(`${provider.name} (${error instanceof Error ? error.message : 'error'})`);
    }
  }
  throw new AllBusyError(tried);
}
