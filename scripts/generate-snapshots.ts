import { loadEnvFile } from "node:process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { DEMOS } from "../lib/demo";
import { ZhihuClient } from "../lib/zhihu/client";
import { analyzeSources, collectSources, validateSynthesis, validateExtractions, parseJson } from "../lib/analysis/pipeline";
import { mapSchema, type Extraction } from "../lib/types";

try { loadEnvFile(".env.local"); } catch { /* environment variables can be provided by the caller */ }
const selected = process.argv.slice(2).filter(x => !x.startsWith("--"));
const directory = path.join(process.cwd(), "data", "snapshots");
const scratch = path.join(process.cwd(), ".local", "snapshot-probes");
await mkdir(directory, { recursive: true }); await mkdir(scratch, { recursive: true });
const client = new ZhihuClient(process.env.ZHIHU_ACCESS_SECRET || "");
for (const demo of DEMOS) {
  if (selected.length && !selected.includes(demo.id)) continue;
  const target = path.join(directory, `${demo.id}.json`);
  try { mapSchema.parse(JSON.parse(await readFile(target, "utf8"))); console.log(`${demo.id}: validated snapshot already exists`); continue; } catch { /* generate missing snapshots */ }
  let sources, queries;
  const samplesFile = path.join(scratch, `${demo.id}-sources.json`);
  try { const sampled = JSON.parse(await readFile(samplesFile, "utf8")); sources = sampled.sources; queries = sampled.queries; }
  catch { const sampled = await collectSources(client, demo.question, (stage, message) => console.log(`${demo.id}: ${stage}: ${message}`), demo.queries); sources = sampled.sources; queries = sampled.queries; await writeFile(samplesFile, JSON.stringify(sampled, null, 2)); }
  // Keep a representative mix of the round-robin sampling in the bounded prototype context.
  sources = sources.slice(0, 30);
  let call = 0;
  let reusedExtraction: Extraction[] | undefined;
  const modelClient = new ZhihuClient(process.env.ZHIHU_ACCESS_SECRET || "");
  const model = modelClient.model.bind(modelClient);
  modelClient.model = async prompt => {
    const index = ++call;
    if (index === 1) {
      for (const previous of ["validated-extraction", "model-2", "model-1"]) {
        try {
          const text = await readFile(path.join(scratch, `${demo.id}-${previous}.json`), "utf8");
          const parsed = parseJson(text) as { items?: unknown[] };
          if (!Array.isArray(parsed.items) || parsed.items.length < sources.length * 0.8) continue;
          try { reusedExtraction = validateExtractions(parsed, sources); } catch { /* pipeline repairs invalid items before they can be used */ }
          console.log(`${demo.id}: resuming extraction verification from the same official sample`);
          return text;
        } catch { /* only reuse a complete, literal, validated extraction */ }
      }
    }
    if (index === 2 && reusedExtraction) {
      try {
        const text = await readFile(path.join(scratch, `${demo.id}-synthesis-probe.json`), "utf8");
        validateSynthesis(parseJson(text), sources, reusedExtraction);
        console.log(`${demo.id}: reusing a validated synthesis from the same official sample`);
        return text;
      } catch { /* fresh synthesis still has to pass all grounding checks */ }
    }
    const text = await model(prompt);
    await writeFile(path.join(scratch, `${demo.id}-model-${index}.json`), text);
    return text;
  };
  console.log(`${demo.id}: analyzing ${sources.length} real public answer summaries`);
  const map = await analyzeSources(modelClient, demo.question, sources, queries,
    (stage, message) => console.log(`${demo.id}: ${stage}: ${message}`),
    async items => { await writeFile(path.join(scratch, `${demo.id}-validated-extraction.json`), JSON.stringify({ items }, null, 2)); });
  validateExtractions({ items: map.sources }, map.sources);
  validateSynthesis(map, map.sources, map.sources);
  await writeFile(target, JSON.stringify(map, null, 2) + "\n");
  console.log(`${demo.id}: saved; ${map.sources.length} sources; ${map.camps.length} camps`);
}
const hotFile = path.join(process.cwd(), "data", "hot.json");
try { await readFile(hotFile); } catch {
  const items = await client.hot();
  await writeFile(hotFile, JSON.stringify({ items, fetchedAt: new Date().toISOString(), mode: "snapshot" }, null, 2) + "\n");
  console.log(`hot: saved ${items.length} public questions`);
}
// A snapshot revision also updates the worker, so returning visitors can get fresh offline assets.
try {
  const contents = await Promise.all(DEMOS.map(d => readFile(path.join(directory, `${d.id}.json`), "utf8")));
  const revision = createHash("sha256").update(contents.join("\n")).digest("hex").slice(0, 12);
  const worker = path.join(process.cwd(), "public", "sw.js");
  const script = await readFile(worker, "utf8");
  await writeFile(worker, script.replace(/const CACHE = "prism-offline-[^"]+";/, `const CACHE = "prism-offline-${revision}";`));
} catch { /* missing snapshots are reported by the verification command */ }
