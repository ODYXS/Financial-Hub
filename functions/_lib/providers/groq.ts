// Groq, OpenAI-compatible chat completions (Ask AI fallback after Gemini). UNTESTED against the live API: shapes follow its docs.
// The key travels in the Authorization header only.
import { postJson, ProviderError } from '../backoff';
import type { AiProvider, Env } from '../types';

const ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
export const GROQ_DEFAULT_MODEL = 'llama-3.1-8b-instant';
// Small on purpose (free tier). The default model does not reason, so the whole cap is answer text; a reasoning model set through
// GROQ_MODEL may spend it on reasoning and come back empty.
const MAX_COMPLETION_TOKENS = 400;
const MODEL_RE = /^[A-Za-z0-9._/-]{1,64}$/; // ids like openai/gpt-oss-20b carry a slash

export const groqModel = (raw: string | undefined): string => (raw && MODEL_RE.test(raw.trim()) ? raw.trim() : GROQ_DEFAULT_MODEL);

export const parseGroq = (body: unknown): string => {
  const choices = (body as { choices?: { message?: { content?: unknown } }[] } | null)?.choices;
  const content = Array.isArray(choices) ? choices[0]?.message?.content : undefined;
  const text = typeof content === 'string' ? content.trim() : '';
  if (!text) throw new ProviderError('empty answer');
  return text;
};

export const groqProvider = (env: Env): AiProvider => ({
  id: 'groq',
  configured: !!env.GROQ_API_KEY,
  answer: async (system, user, signal) => {
    const body = {
      model: groqModel(env.GROQ_MODEL),
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      max_completion_tokens: MAX_COMPLETION_TOKENS,
      temperature: 0.2,
    };
    return parseGroq(await postJson(ENDPOINT, { Authorization: `Bearer ${env.GROQ_API_KEY ?? ''}` }, body, signal));
  },
});
