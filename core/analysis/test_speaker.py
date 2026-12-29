import unittest
import numpy as np
from analyze import subject_bounds


class SpeakerTest(unittest.TestCase):
    def test_speaker_switch_and_ambiguity(self):
        quiet = np.zeros((24, 24))
        moving = quiet.copy()
        moving[14:22, 6:18] = 80
        for speaker in [0, 1, None]:
            samples = [[(x, x+.2, moving if speaker == i and t % 2 else quiet)
                        for i, x in enumerate([.1, .7])] for t in range(8)]
            left, right = subject_bounds(samples)[0]
            self.assertAlmostEqual(left, .7 if speaker == 1 else .1)
            self.assertAlmostEqual(right, .3 if speaker == 0 else .9)


if __name__ == "__main__":
    unittest.main()
