import json
from pathlib import Path
import unittest

from scripts.model_source_parsers import release_topic_items

ROOT = Path(__file__).resolve().parents[1]
SOURCE = next(s for s in json.loads((ROOT / "config/model-sources.json").read_text(encoding="utf-8"))
              if s["id"] == "topaz-api-releases")
META = '<meta property="article:published_time" content="2026-12-10T23:48:04+00:00" />'


class TopazReleaseTests(unittest.TestCase):
    def names(self, body, meta=META):
        return [(i["title"], i["modelId"], i["publishedAt"][:10]) for i in release_topic_items(meta + body, SOURCE)]

    def test_only_models_under_new_models_heading_count(self):
        body = """<p>Hi</p><li>Starlight 2.7: latest</li><h3>New Models</h3>
          <p><strong>Starlight 2.7</strong> (<code>sl-2.7</code>)</p><p>Our highest-quality model.</p>
          <p>Hyperion 3 HDR (hyp-3)</p><p>Faster than Hyperion 2.5.</p>
          <p>Hyperion 3 Bit-Depth (hbd-1)</p><p>Converts 8-bit video.</p>
          <h3>Moving to Legacy</h3><p>Starlight Precise 2.6 (slp-2.6)</p>
          <div itemprop='comment'><h3>New Models</h3><p>Starlight 9</p></div>"""
        self.assertEqual(self.names(body), [
            ("Starlight 2.7", "topaz-starlight", "2026-12-10"),
            ("Hyperion 3 HDR", "topaz-hyperion", "2026-12-10"),
            ("Hyperion 3 Bit-Depth", "topaz-hyperion", "2026-12-10")])

    def test_dash_form_is_read_and_image_models_are_left_out(self):
        body = "<h3>New Models</h3><p>Wonder 3 — Upscaling images</p><p>Astra 2 — Creative video upscaling</p><h3>Changelog</h3>"
        self.assertEqual(self.names(body), [("Astra 2", "topaz-astra", "2026-12-10")])

    def test_preview_missing_heading_or_missing_date_is_not_a_release(self):
        self.assertEqual(self.names("<h3>New Models</h3><p>Starlight 3</p><p>Coming soon to the API.</p>"), [])
        self.assertEqual(self.names("<p>Starlight 3</p><p>Tips</p>"), [])
        self.assertEqual(self.names("<h3>New Models</h3><p>Starlight 3</p><p>Ready.</p>", meta=""), [])


if __name__ == "__main__":
    unittest.main()
