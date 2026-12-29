import { provider } from "../service/accounts.js";
import { z } from "zod";

export const id = z.uuid();
export const named = z.object({ name: z.string().trim().min(1).max(80) });
export const projectEdit = named
  .partial()
  .extend({ folderId: id.nullable().optional() });
export const editOptions = z.object({
  ranges: z
    .array(
      z
        .object({
          assetId: id,
          start: z.number().min(0),
          end: z.number().positive(),
        })
        .refine((range) => range.end - range.start >= 0.0499),
    )
    .min(1)
    .max(120)
    .optional(),
  priority: z.enum(["auto", "global", "style", "off"]).default("auto"),
  platform: z.enum(["auto", "reels", "shorts", "original"]).default("auto"),
  zoom: z.enum(["auto", "in", "out", "cycle", "impact", "off"]).default("auto"),
  captions: z.enum(["auto", "one", "two", "off"]).default("auto"),
});
export const instruction = z.object({
  options: editOptions.prefault({}),
  prompt: z.string().trim().min(1).max(2000),
  sourceIds: z.array(id).min(1).max(12),
  referenceId: id.nullable(),
  model: provider,
  effort: z.enum(["Low", "Medium", "High"]),
});
export type Instruction = z.infer<typeof instruction>;
