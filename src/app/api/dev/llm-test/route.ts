import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { callLLM, LlmExhaustedError } from "@/lib/llm";

const providerSchema = z.enum(["groq", "gemini", "openrouter"]);

const llmTestOutputSchema = z.object({
  ok: z.boolean(),
  topic: z.string().min(1),
  difficulty: z.number().int().min(1).max(5),
  summary: z.string().min(1),
});

const llmTestRequestSchema = z.object({
  prompt: z.string().trim().min(1).max(1000).optional(),
  provider: providerSchema.optional(),
});

function productionGuard(): NextResponse | null {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return null;
}

async function runLlmTest(
  prompt: string,
  provider?: z.infer<typeof providerSchema>
) {
  const envOverride: NodeJS.ProcessEnv | undefined = provider
    ? { ...process.env, LLM_PROVIDER_ORDER: provider }
    : undefined;

  return callLLM(
    {
      task: "dev_llm_smoke_test",
      system:
        "You are a study assistant. Return a JSON object with fields: ok (boolean true), topic (string), difficulty (integer 1-5), summary (one short sentence).",
      user: prompt,
      schema: llmTestOutputSchema,
      maxTokens: 256,
    },
    envOverride ? { env: envOverride } : undefined
  );
}

export async function GET(request: NextRequest) {
  const blocked = productionGuard();
  if (blocked) return blocked;

  const rawProvider = request.nextUrl.searchParams.get("provider");
  let selectedProvider: z.infer<typeof providerSchema> | undefined;

  if (rawProvider) {
    const parsedProvider = providerSchema.safeParse(rawProvider);
    if (!parsedProvider.success) {
      return NextResponse.json(
        { error: "Invalid provider. Use groq, gemini, or openrouter." },
        { status: 400 }
      );
    }
    selectedProvider = parsedProvider.data;
  }

  const prompt =
    request.nextUrl.searchParams.get("prompt")?.trim() ||
    "Classify the topic 'Scaled Dot-Product Attention' for a college NLP exam.";

  try {
    const result = await runLlmTest(prompt, selectedProvider);
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    if (error instanceof LlmExhaustedError) {
      return NextResponse.json(
        { ok: false, error: error.message, failures: error.failures },
        { status: 502 }
      );
    }
    const message =
      error instanceof Error ? error.message : "LLM test invocation failed.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const blocked = productionGuard();
  if (blocked) return blocked;

  let rawBody: unknown = {};
  try {
    const text = await request.text();
    rawBody = text ? JSON.parse(text) : {};
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsed = llmTestRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues.map((i) => i.message).join(" ") },
      { status: 400 }
    );
  }

  const prompt =
    parsed.data.prompt ??
    "Classify the topic 'Scaled Dot-Product Attention' for a college NLP exam.";

  try {
    const result = await runLlmTest(prompt, parsed.data.provider);
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    if (error instanceof LlmExhaustedError) {
      return NextResponse.json(
        { ok: false, error: error.message, failures: error.failures },
        { status: 502 }
      );
    }
    const message =
      error instanceof Error ? error.message : "LLM test invocation failed.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
