import { readFile } from "node:fs/promises";
import path from "node:path";
import { DEMOS } from "./demo";
import { mapSchema, type HotResponse, type PrismMap } from "./types";
import { prepareMap } from "./grouping";

export async function getSnapshot(id: string): Promise<PrismMap | null> {
  if (!DEMOS.some(d => d.id === id)) return null;
  try { return prepareMap(mapSchema.parse(JSON.parse(await readFile(path.join(process.cwd(), "data", "snapshots", `${id}.json`), "utf8")))); }
  catch { return null; }
}
export async function getHotSnapshot(): Promise<HotResponse> {
  try {
    const data = JSON.parse(await readFile(path.join(process.cwd(), "data", "hot.json"), "utf8")) as HotResponse;
    return { ...data, mode: "snapshot" };
  } catch { return { items: [], fetchedAt: "", mode: "snapshot" }; }
}
