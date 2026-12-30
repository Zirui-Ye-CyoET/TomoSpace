import unittest
import numpy as np
from mask_distance import signed_field


class Foreground(unittest.TestCase):
    def test_positive_only(self):
        v = np.array([[[-1., 0., 2.]]])
        np.testing.assert_allclose(signed_field(v, [2, 3, 4]), [[[4, 2, -2]]])
        with self.assertRaises(ValueError):
            signed_field(v - 2, [2, 3, 4])
