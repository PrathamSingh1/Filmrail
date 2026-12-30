"""Exercise the actual Python analyzer and compositor with deterministic local frames."""
import sys
import unittest
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path('analysis').resolve()))
from compose import CaptionPlacement, draw_caption
from style import caption_candidate, caption_style

ZONE = dict(left=.08, right=.08, top=.08, bottom=.12)


class ReferencePixels(unittest.TestCase):
    def test_recurring_caption_wins_over_outliers_and_static_marks(self):
        rows = []
        for i, word in enumerate(['HELLO', 'PRODUCTION', 'SHOW', 'STYLE', 'MATCH', 'EDITING', 'END']):
            frame = np.full((576, 324, 3), 73, np.uint8)
            y = 100 if i == 0 else 330
            width = cv2.getTextSize(word, cv2.FONT_HERSHEY_SIMPLEX, .72, 2)[0][0]
            cv2.putText(frame, word, ((324-width)//2, y), cv2.FONT_HERSHEY_SIMPLEX,
                        .72, (255, 255, 255), 2, cv2.LINE_AA)
            row = caption_candidate(frame)
            self.assertIsNotNone(row)
            rows.append(row)
        profile = caption_style(rows, len(rows))
        self.assertAlmostEqual(profile['line'], .56, delta=.01)
        self.assertAlmostEqual(profile['center'], .5, delta=.015)
        self.assertTrue(profile['caps'])
        self.assertTrue(profile['light'])
        self.assertIsNone(caption_style([rows[1]]*12, 12))
        self.assertIsNone(caption_style(rows, 180))

    def test_glyph_mask_leaves_every_background_pixel_outside_the_row_intact(self):
        frame = np.full((576,324,3),(92,74,56),np.uint8)
        original = frame.copy()
        settings = dict(zone=ZONE)
        draw_caption(frame, {}, dict(text="TWO WORDS",start=0), 1, settings)
        changed = np.any(frame != original,axis=2)
        ys,xs = np.where(changed)
        self.assertGreater(len(xs), 100)
        self.assertLess(len(xs), frame.shape[0]*frame.shape[1]*.03)
        self.assertLess(np.ptp(ys), 30)
        self.assertGreater(ys.min(), .66*len(frame))
        self.assertTrue(np.any(frame[ys.min():ys.max(),xs.min():xs.max()] == original[0,0]))

    def test_safe_caption_holds_through_head_movement(self):
        placement = CaptionPlacement()
        placement.next_sample = 10
        placement.blocked = [(.3,.63)]
        first = placement.position(None,.559,.028,ZONE,1)
        self.assertGreater(first,.65)
        placement.blocked = [(.27,.48)]
        self.assertEqual(first, placement.position(None,.559,.028,ZONE,2))
        placement.blocked = [(.3,.63)]
        reels = dict(left=.21,right=.21,top=.14,bottom=.39)
        top = placement.position(None,.559,.028,reels,3)
        self.assertLess(top,.3)
        self.assertGreater(top,.14)


if __name__ == '__main__':
    unittest.main()
