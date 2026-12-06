import { z } from "zod";

export const stanceSchema = z.enum(["support", "oppose", "conditional", "approach", "descriptive", "unclear"]);
export const evidenceSchema = z.enum(["experience", "research", "policy", "reasoning", "none"]);
export const qualitySchema = z.enum(["substantive", "low_signal", "promotion", "off_topic", "duplicate", "unreviewed"]);
export const sourceSchema = z.object({
  id: z.string(),
  url: z.string().url(),
  questionUrl: z.string().url(),
  questionTitle: z.string(),
  summary: z.string().min(1),
  author: z.string().optional(),
  votes: z.number().int().nonnegative().optional(),
  editedAt: z.number().int().positive().optional(),
  avatarUrl: z.string().url().optional(),
  retrievalScore: z.number().nonnegative().optional(),
  queryAngles: z.array(z.string()).optional(),
  via: z.enum(["search", "answers"])
});
export const extractionSchema = z.object({
  id: z.string(), stance: stanceSchema,
  claim: z.string().max(180), condition: z.string().max(180),
  evidenceType: evidenceSchema,
  quote: z.string().max(200),
  quality: qualitySchema, qualityReason: z.string().max(160),
  category: z.string().max(30).optional()
});
export const statementSchema = z.object({ text: z.string().max(240), sourceIds: z.array(z.string()).min(1) });
export const campSchema = z.object({
  id: z.string(), label: z.string().min(1).max(30),
  claim: z.string().max(220),
  sourceIds: z.array(z.string()).min(1),
  evidence: z.array(statementSchema).max(3),
  representativeIds: z.array(z.string()).max(2)
});
export const synthesisSchema = z.object({
  unassignedIds: z.array(z.string()).default([]),
  overview: z.string().max(280),
  camps: z.array(campSchema).max(6),
  consensus: z.array(statementSchema).max(3),
  disagreements: z.array(z.object({
    axis: z.string().max(50), text: z.string().max(240), sourceIds: z.array(z.string()).min(2)
  })).max(3),
  nextQuestions: z.array(z.string().max(100)).max(3),
  hasOpposition: z.boolean()
});
export const mapSchema = synthesisSchema.extend({
  version: z.literal(1), id: z.string(), question: z.string(),
  questionKind: z.enum(["debate", "classification", "method", "comparison", "unknown"]).optional(),
  groupingVersion: z.string().optional(),
  questionUrl: z.string().regex(/^https:\/\/www\.zhihu\.com\/question\/\d+$/).optional(),
  analysisStatus: z.enum(["complete", "partial"]).optional(),
  pendingCount: z.number().int().nonnegative().optional(),
  groupingMode: z.enum(["model", "topic_rules", "stance_rules", "content_rules"]).optional(),
  topic: z.string(), generatedAt: z.string().datetime(),
  sources: z.array(sourceSchema.extend(extractionSchema.omit({ id: true }).shape)),
  queries: z.array(z.string()), samplingNote: z.string(),
  model: z.string(), promptVersion: z.string()
});
export type Source = z.infer<typeof sourceSchema>;
export type Extraction = z.infer<typeof extractionSchema>;
export type Camp = z.infer<typeof campSchema>;
export type PrismMap = z.infer<typeof mapSchema>;
export type AnalyzedSource = PrismMap["sources"][number];
export type Synthesis = z.infer<typeof synthesisSchema>;
export type MapMode = "snapshot" | "cache" | "live" | "stale";
export type MapResponse = { map: PrismMap; mode: MapMode; notice?: string };
export type HotItem = { title: string; url: string; summary: string };
export type HotResponse = { items: HotItem[]; fetchedAt: string; mode: "live" | "cache" | "snapshot" };

export const EVIDENCE_LABELS = {
  experience: "个人经历", research: "研究或数据引用", policy: "政策引用", reasoning: "逻辑推理", none: "未见明确论据"
} as const;
export const QUALITY_LABELS = {
  unreviewed: "暂未整理",
  substantive: "有实质内容", low_signal: "论证较少", promotion: "推广或引流", off_topic: "与问题无关", duplicate: "重复内容"
} as const;
