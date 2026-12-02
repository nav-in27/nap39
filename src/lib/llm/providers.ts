import { z } from "zod";
import {
  LlmHttpError,
  type LlmProviderName,
  type ProviderAdapter,
} from "./types.ts";

const DEFAULT_PROVIDER_ORDER: LlmProviderName[] = [
  "groq",
  "gemini",
  "openrouter",
];

const openAiCompatibleResponseSchema = z.object({
  choices: z
    .array(
      z.object({
        finish_reason: z.string().nullable().optional(),
        message: z.object({
          content: z.string().nullable().optional(),
        }),
      })
    )
    .min(1),
});

const geminiResponseSchema = z.object({
  candidates: z
    .array(
      z.object({
        finishReason: z.string().nullable().optional(),
        content: z.object({
          parts: z
            .array(
              z.object({
                text: z.string().optional(),
              })
            )
            .min(1),
        }),
      })
    )
    .min(1),
});

function isProviderName(value: string): value is LlmProviderName {
  return value === "groq" || value === "gemini" || value === "openrouter";
}

export function resolveProviderOrder(
  envValue: string | undefined
): LlmProviderName[] {
  if (!envValue || !envValue.trim()) {
    return DEFAULT_PROVIDER_ORDER;
  }

  const parsed = envValue
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(isProviderName);

  const unique = Array.from(new Set(parsed));
  return unique.length > 0 ? unique : DEFAULT_PROVIDER_ORDER;
}

async function readSafeErrorMessage(response: Response): Promise<string> {
  const fallback = `HTTP ${response.status}`;
  try {
    const text = await response.text();
    if (!text) return fallback;
    const trimmed = text.slice(0, 240).replace(/\s+/g, " ").trim();
    return `${fallback}: ${trimmed}`;
  } catch {
    return fallback;
  }
}

async function invokeOpenAiCompatible(args: {
  endpoint: string;
  apiKey: string;
  model: string;
  system: string;
  user: string;
  maxTokens: number;
  signal: AbortSignal;
  fetchImpl: typeof fetch;
}): Promise<string> {
  const response = await args.fetchImpl(args.endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${args.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: args.model,
      messages: [
        { role: "system", content: args.system },
        { role: "user", content: args.user },
      ],
      max_tokens: args.maxTokens,
      temperature: 0.2,
    }),
    signal: args.signal,
  });

  if (!response.ok) {
    throw new LlmHttpError(
      response.status,
      await readSafeErrorMessage(response)
    );
  }

  const rawJson: unknown = await response.json();
  const parsed = openAiCompatibleResponseSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new Error("Provider returned an unexpected OpenAI-format payload.");
  }

  const choice = parsed.data.choices[0];
  if (choice?.finish_reason === "length") {
    throw new Error(
      `Provider output was truncated at max_tokens (${args.maxTokens}).`
    );
  }

  const content = choice?.message.content;
  if (!content || !content.trim()) {
    throw new Error("Provider returned empty message content.");
  }

  return content;
}

async function invokeGemini(args: {
  apiKey: string;
  model: string;
  system: string;
  user: string;
  maxTokens: number;
  signal: AbortSignal;
  fetchImpl: typeof fetch;
}): Promise<string> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(args.model)}:generateContent`;

  const response = await args.fetchImpl(endpoint, {
    method: "POST",
    headers: {
      "x-goog-api-key": args.apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: args.system }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: args.user }],
        },
      ],
      generationConfig: {
        maxOutputTokens: args.maxTokens,
        temperature: 0.2,
        responseMimeType: "application/json",
      },
    }),
    signal: args.signal,
  });

  if (!response.ok) {
    throw new LlmHttpError(
      response.status,
      await readSafeErrorMessage(response)
    );
  }

  const rawJson: unknown = await response.json();
  const parsed = geminiResponseSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new Error("Gemini returned an unexpected response payload.");
  }

  const candidate = parsed.data.candidates[0];
  if (candidate?.finishReason === "MAX_TOKENS") {
    throw new Error(
      `Gemini output was truncated at max_tokens (${args.maxTokens}).`
    );
  }

  const text = candidate?.content.parts
    .map((part) => part.text ?? "")
    .join("")
    .trim();

  if (!text) {
    throw new Error("Gemini returned empty candidate text.");
  }

  return text;
}

export function buildConfiguredProviders(
  env: NodeJS.ProcessEnv
): ProviderAdapter[] {
  const order = resolveProviderOrder(env.LLM_PROVIDER_ORDER);
  const providers: ProviderAdapter[] = [];

  for (const name of order) {
    if (name === "groq") {
      const apiKey = env.GROQ_API_KEY?.trim();
      const model = env.GROQ_MODEL?.trim();
      if (!apiKey || !model) continue;

      providers.push({
        name: "groq",
        model,
        invoke: ({ system, user, maxTokens, signal, fetchImpl }) =>
          invokeOpenAiCompatible({
            endpoint: "https://api.groq.com/openai/v1/chat/completions",
            apiKey,
            model,
            system,
            user,
            maxTokens,
            signal,
            fetchImpl,
          }),
      });
    } else if (name === "gemini") {
      const apiKey = env.GEMINI_API_KEY?.trim();
      const model = env.GEMINI_MODEL?.trim();
      if (!apiKey || !model) continue;

      providers.push({
        name: "gemini",
        model,
        invoke: ({ system, user, maxTokens, signal, fetchImpl }) =>
          invokeGemini({
            apiKey,
            model,
            system,
            user,
            maxTokens,
            signal,
            fetchImpl,
          }),
      });
    } else if (name === "openrouter") {
      const apiKey = env.OPENROUTER_API_KEY?.trim();
      const model = env.OPENROUTER_MODEL?.trim();
      if (!apiKey || !model) continue;

      providers.push({
        name: "openrouter",
        model,
        invoke: ({ system, user, maxTokens, signal, fetchImpl }) =>
          invokeOpenAiCompatible({
            endpoint: "https://openrouter.ai/api/v1/chat/completions",
            apiKey,
            model,
            system,
            user,
            maxTokens,
            signal,
            fetchImpl,
          }),
      });
    }
  }

  return providers;
}
