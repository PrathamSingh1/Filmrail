---
name: color-grading
description: Grade Filmrail SDR footage and match a reference while preserving faces, neutral objects and tonal detail. Use for the COLOR step, before compositing captions or graphics.
---

# Color grading

Use the numeric limits below for each source, including cutaways. Filmrail reads this block when preparing the grade. A requested original color or no-grade edit bypasses these corrections.

1. Respect the decoded range and color matrix. Compare source and target in the same display space. This workflow assumes SDR. Never guess a log transform from a low-contrast frame. Convert known log or HDR footage with its own input transform before using this workflow.
2. Sample the selected ranges across time. Inspect shadows, midtones, highlights and chroma separately. Exclude near-black borders and blown-out pixels from the measurements. Keep one correction per source to avoid pumping.
3. Balance only with evidence from near-neutral pixels. Preserve intentional lighting. Move exposure with gain and soften the highlight response. Keep black anchored. Do not raise the entire frame to match a bright backdrop.
4. Shape contrast around the pivot. Match the spread of the tonal distribution conservatively. Protect warm skin-like hues and reduce the adjustment as colors approach the gamut boundary. Keep deliberate monochrome separate.
5. Apply one look before adding text. Compare the same frames with the grade bypassed. Check dark clothing, whites, faces and shot changes. A reference graphic or colored border is not a white-balance target.

The pivot is a display signal fraction. Exposure is in stops. Balance, contrast and saturation limits are fractional changes. The skin setting is the fraction of the creative adjustment retained in warm midtones.

```json
{
  "exposureStops": 0.24,
  "balanceLimit": 0.04,
  "contrastLimit": 0.16,
  "saturationLimit": 0.18,
  "pivot": 0.43,
  "skinStrength": 0.38,
  "matchStrength": 0.55
}
```
