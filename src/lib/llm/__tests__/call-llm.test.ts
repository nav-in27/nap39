import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import type { Json } from "../../db/types.ts";
import {
  callLLM,
  computePromptHash,
  LlmExhaustedError,
  type LlmCacheStore,
} from "../index.ts";

const sampleSchema = z.object({
  topic: z.string().min(1),
  difficulty: z.number().int().min(1).max(5),
});

function createMemoryCache(
  initial: Record<string, Json> = {}
): LlmCacheStore & { data: Map<string, Json> } {
  const data = new Map<string, Json>(Object.entries(initial));
  return {
    data,
    async get(key: string) {
      return data.get(key) ?? null;
    },
    async set(key: string, response: Json) {
      data.set(key, response);
    },
  };
}

function makeEnv(overrides: Partial<NodeJS.ProcessEnv> = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "test",
    LLM_PROVIDER_ORDER: "groq,gemini,openrouter",
    GROQ_API_KEY: "test-groq-key",
    GROQ_MODEL: "test-groq-model",
    GEMINI_API_KEY: "test-gemini-key",
    GEMINI_MODEL: "test-gemini-model",
    OPENROUTER_API_KEY: "test-or-key",
    OPENROUTER_MODEL: "test-or-model",
    ...overrides,
  };
}

const noSleep = async () => {};

test("callLLM succeeds on primary provider, strips markdown fences, and caches result", async () => {
  const cache = createMemoryCache();
  let calls = 0;

  const mockFetch: typeof fetch = async (input) => {
    calls += 1;
    assert.equal(
      String(input),
      "https://api.groq.com/openai/v1/chat/completions"
    );
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content:
                '```json\n{"topic":"Backpropagation","difficulty":4}\n```',
            },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  const result = await callLLM(
    {
      task: "topic_difficulty",
      system: "Rate topic difficulty.",
      user: "Backpropagation",
      schema: sampleSchema,
      maxTokens: 200,
    },
    {
      fetchImpl: mockFetch,
      cache,
      env: makeEnv(),
      sleep: noSleep,
    }
  );

  assert.deepEqual(result, { topic: "Backpropagation", difficulty: 4 });
  assert.equal(calls, 1);

  const hash = computePromptHash(
    "topic_difficulty",
    "Rate topic difficulty.",
    "Backpropagation"
  );
  assert.deepEqual(cache.data.get(hash), {
    topic: "Backpropagation",
    difficulty: 4,
  });
});

test("callLLM falls back to Gemini after max 2 retries on Groq 429", async () => {
  const cache = createMemoryCache();
  const seenUrls: string[] = [];

  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    seenUrls.push(url);

    if (url.includes("api.groq.com")) {
      return new Response(JSON.stringify({ error: "rate limited" }), {
        status: 429,
      });
    }

    if (url.includes("generativelanguage.googleapis.com")) {
      const headers = new Headers(init?.headers);
      assert.equal(headers.get("x-goog-api-key"), "test-gemini-key");
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { text: '{"topic":"Graph Traversal","difficulty":3}' },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );
    }

    throw new Error(`Unexpected provider URL: ${url}`);
  };

  const result = await callLLM(
    {
      task: "topic_difficulty",
      system: "Rate topic difficulty.",
      user: "Graph Traversal",
      schema: sampleSchema,
    },
    {
      fetchImpl: mockFetch,
      cache,
      env: makeEnv(),
      sleep: noSleep,
    }
  );

  assert.deepEqual(result, { topic: "Graph Traversal", difficulty: 3 });
  assert.equal(
    seenUrls.filter((u) => u.includes("api.groq.com")).length,
    3
  );
  assert.equal(
    seenUrls.filter((u) => u.includes("generativelanguage.googleapis.com"))
      .length,
    1
  );
});

test("callLLM retries once with validation error appended on bad JSON/schema output", async () => {
  const cache = createMemoryCache();
  const sentPrompts: string[] = [];
  let attempt = 0;

  const mockFetch: typeof fetch = async (_input, init) => {
    attempt += 1;
    const body = JSON.parse(String(init?.body ?? "{}")) as {
      messages?: { role: string; content: string }[];
    };
    const userMsg = body.messages?.find((m) => m.role === "user")?.content ?? "";
    sentPrompts.push(userMsg);

    if (attempt === 1) {
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"topic":"Trees","difficulty":99}' } }],
        }),
        { status: 200 }
      );
    }

    return new Response(
      JSON.stringify({
        choices: [{ message: { content: '{"topic":"Trees","difficulty":2}' } }],
      }),
      { status: 200 }
    );
  };

  const result = await callLLM(
    {
      task: "topic_difficulty",
      system: "Rate topic difficulty.",
      user: "Trees",
      schema: sampleSchema,
    },
    {
      fetchImpl: mockFetch,
      cache,
      env: makeEnv(),
      sleep: noSleep,
    }
  );

  assert.deepEqual(result, { topic: "Trees", difficulty: 2 });
  assert.equal(attempt, 2);
  assert.match(sentPrompts[1] ?? "", /Previous JSON failed schema validation/i);
});

test("callLLM returns cached response on sha256(task + system + user) hit without calling fetch", async () => {
  const task = "topic_difficulty";
  const system = "Rate topic difficulty.";
  const user = "Dynamic Programming";
  const key = computePromptHash(task, system, user);

  const cache = createMemoryCache({
    [key]: { topic: "Dynamic Programming", difficulty: 5 },
  });

  let fetchCalled = false;
  const mockFetch: typeof fetch = async () => {
    fetchCalled = true;
    throw new Error("Fetch should not be called on cache hit");
  };

  const result = await callLLM(
    { task, system, user, schema: sampleSchema },
    {
      fetchImpl: mockFetch,
      cache,
      env: makeEnv(),
      sleep: noSleep,
    }
  );

  assert.equal(fetchCalled, false);
  assert.deepEqual(result, { topic: "Dynamic Programming", difficulty: 5 });
});

test("callLLM skips providers with missing keys and falls back on timeout/5xx", async () => {
  const cache = createMemoryCache();
  const seenUrls: string[] = [];

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    seenUrls.push(url);

    if (url.includes("generativelanguage.googleapis.com")) {
      return new Response("Server busy", { status: 503 });
    }

    if (url.includes("openrouter.ai")) {
      return new Response(
        JSON.stringify({
          choices: [
            { message: { content: '{"topic":"Virtual Memory","difficulty":4}' } },
          ],
        }),
        { status: 200 }
      );
    }

    throw new Error(`Unexpected URL: ${url}`);
  };

  const result = await callLLM(
    {
      task: "topic_difficulty",
      system: "Rate topic difficulty.",
      user: "Virtual Memory",
      schema: sampleSchema,
    },
    {
      fetchImpl: mockFetch,
      cache,
      env: makeEnv({ GROQ_API_KEY: "" }),
      sleep: noSleep,
    }
  );

  assert.deepEqual(result, { topic: "Virtual Memory", difficulty: 4 });
  assert.equal(seenUrls.some((u) => u.includes("api.groq.com")), false);
  assert.equal(
    seenUrls.filter((u) => u.includes("generativelanguage.googleapis.com"))
      .length,
    3
  );
  assert.equal(seenUrls.filter((u) => u.includes("openrouter.ai")).length, 1);
});

test("callLLM throws LlmExhaustedError when all providers fail", async () => {
  const cache = createMemoryCache();

  const mockFetch: typeof fetch = async () => {
    return new Response("Down", { status: 500 });
  };

  await assert.rejects(
    () =>
      callLLM(
        {
          task: "topic_difficulty",
          system: "Rate topic difficulty.",
          user: "Paging",
          schema: sampleSchema,
        },
        {
          fetchImpl: mockFetch,
          cache,
          env: makeEnv({
            GEMINI_API_KEY: "",
            OPENROUTER_API_KEY: "",
          }),
          sleep: noSleep,
        }
      ),
    (err: unknown) => err instanceof LlmExhaustedError
  );
});

test("callLLM rejects truncated finish_reason='length' output and falls back cleanly", async () => {
  const cache = createMemoryCache();
  let sawGemini = false;

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes("api.groq.com")) {
      return new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: "length",
              message: { content: '{"topic":"Partial' },
            },
          ],
        }),
        { status: 200 }
      );
    }

    if (url.includes("generativelanguage.googleapis.com")) {
      sawGemini = true;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: "STOP",
              content: {
                parts: [{ text: '{"topic":"B-Trees","difficulty":4}' }],
              },
            },
          ],
        }),
        { status: 200 }
      );
    }

    throw new Error(`Unexpected URL: ${url}`);
  };

  const result = await callLLM(
    {
      task: "topic_difficulty",
      system: "Rate topic difficulty.",
      user: "B-Trees",
      schema: sampleSchema,
      maxTokens: 512,
    },
    {
      fetchImpl: mockFetch,
      cache,
      env: makeEnv(),
      sleep: noSleep,
    }
  );

  assert.equal(sawGemini, true);
  assert.deepEqual(result, { topic: "B-Trees", difficulty: 4 });
});
