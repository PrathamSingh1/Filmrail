import { provider, reasoningEffort, gptModel } from "../services/accounts.js";
import { z } from "zod";

export const id = z.uuid();
export const named = z.object({ name: z.string().trim().min(1).max(80) });
export const projectEdit = named
  .partial()
  .extend({ folderId: id.nullable().optional() });
const unit = z.number().min(0).max(1);
export const editOptions = z.object({
  gptModel: gptModel.optional(),
  reasoningEffort: reasoningEffort.or(z.literal("auto")).optional(),
  parentId: id.optional(),
  referenceStyle: z
    .object({
      mode: z.enum(["auto", "graphic", "footage", "grade"]),
      board: z
        .object({
          time: z.number().min(0).max(3600),
          count: z.number().int().min(1).max(12),
          x: unit,
          y: unit,
          width: unit.min(0.05),
          height: unit.min(0.05),
        })
        .refine(
          (row) =>
            row.x + row.width <= 1.000001 && row.y + row.height <= 1.000001,
        )
        .optional(),
    })
    .refine((style) => style.mode !== "grade" || !style.board)
    .optional(),
  stylePad: z.object({ pace: unit, effects: unit }).optional(),
  brand: z
    .object({
      color: z.string().regex(/^#[0-9a-f]{6}$/i),
      font: z.enum(["Arial", "SF Pro Display", "Verdana"]),
      uppercase: z.boolean(),
    })
    .optional(),
  soundtrackId: id.optional(),
  marks: z
    .array(
      z
        .object({
          time: z.number().min(0).max(3600),
          end: z.number().min(0).max(3600).optional(),
          x: unit.optional(),
          y: unit.optional(),
          width: unit.optional(),
          height: unit.optional(),
        })
        .refine(
          (m) =>
            (m.end === undefined || m.end > m.time) &&
            (m.x === undefined) === (m.y === undefined),
        ),
    )
    .max(8)
    .optional(),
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
