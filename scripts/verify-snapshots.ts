import { readFile } from "node:fs/promises";
import { DEMOS } from "../lib/demo";
import { mapSchema } from "../lib/types";
import { validateExtractions, validateSynthesis } from "../lib/analysis/pipeline";
import { parseAnswerUrl } from "../lib/input";

for (const demo of DEMOS) {
  const map = mapSchema.parse(JSON.parse(await readFile(`data/snapshots/${demo.id}.json`, "utf8")));
  if (map.question !== demo.question || map.id !== demo.id) throw new Error("Incorrect fixed demo question");
  validateExtractions({ items: map.sources }, map.sources);
  validateSynthesis(map, map.sources, map.sources);
  for (const s of map.sources) if (parseAnswerUrl(s.url)?.id !== s.id) throw new Error("Invalid official answer URL");
  console.log(`${demo.id}: PASS — ${map.sources.length} real summaries, ${map.camps.length} camps, ${map.generatedAt}`);
}
