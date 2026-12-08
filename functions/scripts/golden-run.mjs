#!/usr/bin/env node
// Manual check of the redactor against the golden set (spec section 8).
// Calls the real model. With GEMINI_API_KEY (or GOOGLE_AI_API_KEY) it uses the
// Developer API; without a key it uses Vertex AI through your gcloud session
// (same path as production Cloud Functions):
//
//   gcloud auth application-default login   # once
//   pnpm --filter functions build
//   node functions/scripts/golden-run.mjs [caseId ...]
//
// Writes functions/test/fixtures/golden-output.md for human review.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(here, "..", "test", "fixtures");
const { redactReply, REDACTION_MODEL } = await import(join(here, "..", "lib", "chat", "replyRedactor.js"));

if (!(process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY)) {
  const { resolveVertexAccessToken } = await import(join(here, "..", "lib", "shared", "gemini.js"));
  const auth = await resolveVertexAccessToken();
  if (!auth) {
    console.error(
      "Sin GEMINI_API_KEY y sin sesion de gcloud. Corre: gcloud auth application-default login. No se llamo al modelo."
    );
    process.exit(1);
  }
  console.log(`Usando Vertex AI (proyecto ${auth.projectId}) con tu sesion de gcloud.`);
}

const golden = JSON.parse(readFileSync(join(fixturesDir, "golden-conversations.json"), "utf8"));
const only = new Set(process.argv.slice(2));
const cases = golden.cases.filter((c) => only.size === 0 || only.has(c.id));

const quote = (text) => text.split("\n").map((l) => `> ${l}`).join("\n");
const lines = [
  "# Conjunto dorado — salida del redactor",
  "",
  `Generado: ${new Date().toISOString()} · modelo: ${REDACTION_MODEL}`,
  "",
];
const tally = { ai: 0, template: 0 };
let promptTokens = 0;
let completionTokens = 0;

for (const c of cases) {
  const input = {
    ...golden.businesses[c.business],
    recentTurns: c.recentTurns,
    customerMessage: c.customerMessage,
    facts: c.facts,
    templateText: c.templateText,
  };
  const started = Date.now();
  const res = await redactReply(input);
  const ms = Date.now() - started;
  tally[res.source] += 1;
  promptTokens += res.promptTokens;
  completionTokens += res.completionTokens;
  console.log(`${c.id}: ${res.source}${res.reason ? ` (${res.reason})` : ""} ${ms} ms`);

  lines.push(`## ${c.id}`, "", `_${c.note}_ · negocio: ${c.business} · intent: ${c.facts.intent}`, "");
  if (c.recentTurns.length) {
    lines.push("Turnos previos:", "");
    for (const t of c.recentTurns) lines.push(`- **${t.role}**: ${t.text.replace(/\n/g, " ")}`);
    lines.push("");
  }
  lines.push(`**Cliente:** ${c.customerMessage}`, "", "**Plantilla:**", "", quote(c.templateText), "");
  lines.push(
    `**Redactor** (${res.source}${res.reason ? `, motivo: ${res.reason}` : ""}, ${ms} ms, tokens ${res.promptTokens}/${res.completionTokens}):`,
    "",
    quote(res.text),
    ""
  );
}

lines.push(
  "## Resumen",
  "",
  `- Casos: ${cases.length} · ai: ${tally.ai} · plantilla: ${tally.template}`,
  `- Tokens: entrada ${promptTokens}, salida ${completionTokens}`,
  ""
);
const outPath = join(fixturesDir, "golden-output.md");
writeFileSync(outPath, lines.join("\n"));
console.log(`Escrito ${outPath}`);
