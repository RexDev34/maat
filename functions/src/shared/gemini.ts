import { applicationDefault, getApps } from "firebase-admin/app";

export interface GeminiRequest {
  model: string;
  systemText?: string;
  contents: Array<{ role: "user" | "model"; parts: Array<Record<string, unknown>> }>;
  /**
   * Tool declarations in the Vertex (camelCase) shape, e.g. `[{ googleSearch: {} }]`.
   * On the Developer API path `googleSearch` is rewritten to `google_search`.
   */
  tools?: unknown[];
  temperature: number;
  maxOutputTokens: number;
  timeoutMs: number;
}

export interface GeminiResult {
  text: string;
  finishReason: string | null;
  promptTokens: number;
  completionTokens: number;
  raw: unknown;
}

export interface GeminiDeps {
  fetchImpl?: typeof fetch;
  env?: NodeJS.ProcessEnv;
}

export async function resolveVertexAccessToken(
  env: NodeJS.ProcessEnv = process.env
): Promise<{ token: string; projectId: string } | null> {
  const projectId =
    env.GCLOUD_PROJECT ||
    env.GOOGLE_CLOUD_PROJECT ||
    env.GCP_PROJECT ||
    (getApps()[0]?.options?.projectId as string | undefined) ||
    "maat-business-platform";

  try {
    const cred = applicationDefault();
    const tokenObj = await cred.getAccessToken();
    if (tokenObj?.access_token) {
      return { token: tokenObj.access_token, projectId };
    }
  } catch {
    // Fall through to metadata server
  }

  try {
    const resp = await fetch(
      "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
      {
        headers: { "Metadata-Flavor": "Google" },
        signal: AbortSignal.timeout(3000),
      }
    );
    if (resp.ok) {
      const json = (await resp.json()) as { access_token?: string };
      if (json.access_token) {
        return { token: json.access_token, projectId };
      }
    }
  } catch {
    // Not on GCP or metadata unreachable
  }

  return null;
}

function toDeveloperApiTools(tools: unknown[]): unknown[] {
  return tools.map((tool) => {
    if (tool && typeof tool === "object" && "googleSearch" in (tool as object)) {
      const { googleSearch, ...rest } = tool as Record<string, unknown>;
      return { ...rest, google_search: googleSearch };
    }
    return tool;
  });
}

function extractResult(raw: any): GeminiResult {
  const candidate = raw?.candidates?.[0];
  const parts: any[] = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
  const text = parts.map((p) => (typeof p?.text === "string" ? p.text : "")).join("");
  const usage = raw?.usageMetadata;
  return {
    text,
    finishReason: typeof candidate?.finishReason === "string" ? candidate.finishReason : null,
    promptTokens: typeof usage?.promptTokenCount === "number" ? usage.promptTokenCount : 0,
    completionTokens: typeof usage?.candidatesTokenCount === "number" ? usage.candidatesTokenCount : 0,
    raw,
  };
}

/**
 * Calls Gemini generateContent. Uses the Developer API when GEMINI_API_KEY /
 * GOOGLE_AI_API_KEY is set, otherwise Vertex AI via ADC. Rejects on HTTP errors
 * and when `timeoutMs` elapses (even if the fetch ignores the abort signal).
 */
export async function callGemini(
  req: GeminiRequest,
  deps: GeminiDeps = {}
): Promise<GeminiResult> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const env = deps.env ?? process.env;

  const apiKey = (env.GEMINI_API_KEY || env.GOOGLE_AI_API_KEY || "").trim();

  const baseBody: Record<string, unknown> = {
    contents: req.contents,
    generationConfig: {
      temperature: req.temperature,
      maxOutputTokens: req.maxOutputTokens,
    },
  };
  if (req.systemText) {
    baseBody.systemInstruction = { parts: [{ text: req.systemText }] };
  }

  const signal = AbortSignal.timeout(req.timeoutMs);
  const aborted = new Promise<never>((_, reject) => {
    const fail = () => reject(new Error(`Gemini timeout tras ${req.timeoutMs} ms`));
    if (signal.aborted) fail();
    else signal.addEventListener("abort", fail, { once: true });
  });
  aborted.catch(() => {});

  const run = async (): Promise<unknown> => {
    let endpoint: string;
    let headers: Record<string, string> = { "Content-Type": "application/json" };
    let body: Record<string, unknown> = baseBody;
    let label: string;

    if (apiKey) {
      endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${req.model}:generateContent?key=${encodeURIComponent(
        apiKey
      )}`;
      label = "Gemini API";
      if (req.tools?.length) body = { ...baseBody, tools: toDeveloperApiTools(req.tools) };
    } else {
      const auth = await resolveVertexAccessToken(env);
      if (!auth) {
        throw new Error("No hay credenciales configuradas para Gemini API ni Vertex AI.");
      }
      const location = (env.VERTEX_AI_LOCATION || "global").trim() || "global";
      const host =
        location === "global"
          ? "aiplatform.googleapis.com"
          : `${encodeURIComponent(location)}-aiplatform.googleapis.com`;
      endpoint = `https://${host}/v1/projects/${encodeURIComponent(
        auth.projectId
      )}/locations/${encodeURIComponent(location)}/publishers/google/models/${req.model}:generateContent`;
      headers = { ...headers, Authorization: `Bearer ${auth.token}` };
      label = "Vertex AI";
      if (req.tools?.length) body = { ...baseBody, tools: req.tools };
    }

    const resp = await fetchImpl(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal,
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      throw new Error(`${label} HTTP ${resp.status}: ${errText.slice(0, 240)}`);
    }
    return await resp.json();
  };

  const raw = await Promise.race([run(), aborted]);
  return extractResult(raw);
}
