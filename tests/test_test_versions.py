import unittest

from scripts.model_observation_normalization import is_test_version


class TestVersionTests(unittest.TestCase):
    def test_only_bare_test_build_numbers_are_left_out(self):
        for title in ("0.181.0-alpha.32", "rust-v0.181.0-alpha.32", "v2.0.0-rc1", "1.4.0-beta", "3.1.0.dev4"):
            self.assertTrue(is_test_version({"title": title}), title)
        for title in ("0.180.0", "rust-v0.180.0", "v2.0", "Kling 5.0 Beta 开放", "GPT-6 preview", "Midjourney V9 alpha is here",
                      "Seedance 2.6", "", None):
            self.assertFalse(is_test_version({"title": title}), title)


if __name__ == "__main__":
    unittest.main()
