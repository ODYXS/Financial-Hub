// Groq, OpenAI-compatible chat completions (Ask AI fallback after Gemini). UNTESTED against the live API: shapes follow its docs.
// The key travels in the Authorization header only. One attempt walks an ordered model list: it moves to the next id only when
// Groq says the model is unknown or not allowed (HTTP 404 or 400); 429, 5xx and timeouts end the attempt and go to the chain.
import { postJson, ProviderError } from '../backoff';
import type { AiProvider, Env } from '../types';

const ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
// Production text models from Groq's docs (2026-11-25), in the order tried after GROQ_MODEL.
export const GROQ_MODELS = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-20b'] as const;
// Small on purpose (free tier). The gpt-oss models reason first and can spend the whole cap before writing text: an empty answer is a failure.
const MAX_COMPLETION_TOKENS = 400;
const MODEL_RE = /^[A-Za-z0-9._/-]{1,64}$/; // ids like openai/gpt-oss-20b carry a slash

// The first model id that answered, kept for the isolate's life so later calls skip the dead ones.
let workingModel: string | null = null;
export const clearGroqModelMemory = () => {
  workingModel = null;
};

// Ordered, de-duplicated ids to try: the valid GROQ_MODEL first (an invalid one is dropped), then the built-in list.
export const groqModelList = (raw: string | undefined): string[] => {
  const own = raw && MODEL_RE.test(raw.trim()) ? [raw.trim()] : [];
  return [...new Set([...own, ...GROQ_MODELS])];
};

export const parseGroq = (body: unknown): string => {
  const choices = (body as { choices?: { message?: { content?: unknown } }[] } | null)?.choices;
  const content = Array.isArray(choices) ? choices[0]?.message?.content : undefined;
  const text = typeof content === 'string' ? content.trim() : '';
  if (!text) throw new ProviderError('empty answer');
  return text;
};

const modelMissing = (err: unknown) => err instanceof ProviderError && (err.message === 'HTTP 404' || err.message === 'HTTP 400');

export const groqProvider = (env: Env): AiProvider => ({
  id: 'groq',
  configured: !!env.GROQ_API_KEY,
  answer: async (system, user, signal) => {
    const list = groqModelList(env.GROQ_MODEL);
    const order = workingModel ? [workingModel, ...list.filter((m) => m !== workingModel)] : list;
    let last = 'HTTP 404';
    for (const model of order) {
      const body = {
        model,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        max_completion_tokens: MAX_COMPLETION_TOKENS,
        temperature: 0.2,
      };
      try {
        const text = parseGroq(await postJson(ENDPOINT, { Authorization: `Bearer ${env.GROQ_API_KEY ?? ''}` }, body, signal));
        workingModel = model;
        return text;
      } catch (err) {
        if (!modelMissing(err)) throw err;
        if (model === workingModel) workingModel = null; // the remembered model was retired: forget it
        last = (err as ProviderError).message;
      }
    }
    throw new ProviderError(`${last} (all models)`);
  },
});
