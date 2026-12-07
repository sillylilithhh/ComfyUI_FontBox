"""Node and caption regression tests using ComfyUI's Python environment."""

import importlib.util
import json
from pathlib import Path
import sys
import unittest

import torch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("fontbox_tests_package", ROOT / "__init__.py",
                                              submodule_search_locations=[str(ROOT)])
package = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = package
spec.loader.exec_module(package)

from fontbox_tests_package.model import load_caption
from fontbox_tests_package.nodes import FontBoxIdeogram4


class BackendTests(unittest.TestCase):
    def run_node(self, **kwargs):
        return FontBoxIdeogram4.execute(width=160, height=80, **kwargs)

    def test_node_and_bundle(self):
        schema = FontBoxIdeogram4.define_schema()
        self.assertEqual(schema.node_id, "FontBoxIdeogram4")
        self.assertEqual([output.display_name for output in schema.outputs],
                         ["prompt", "preview", "bboxes", "width", "height"])
        self.assertEqual([p.name for p in (ROOT / package.WEB_DIRECTORY).glob("*.js")],
                         [f"fontbox-{package.VERSION}.js"])

    def test_ideogram_prompt_contract_with_unicode_and_region_order(self):
        state = {"style_palette": ["#ff00aa"], "boxes": [
            {"x": .2, "y": .1, "w": .4, "h": .3, "type": "text", "text": 'Café "東京"\nopen',
             "desc": "A headline", "palette": ["#99ffaa"] * 6},
            {"x": .3, "y": .4, "w": .5, "h": .2, "type": "obj", "desc": "A cup"},
            {"type": "obj", "desc": "A small detail", "nobbox": True},
        ]}
        output = self.run_node(editor_state=json.dumps(state), background="Navy paper", high_level_description="A poster",
                               style={"style": "photo", "photo": "Product"}, medium="Film")
        prompt, preview, boxes, width, height = output.result
        self.assertNotIn("\n", prompt)
        caption = json.loads(prompt)
        self.assertEqual(list(caption), ["high_level_description", "style_description", "compositional_deconstruction"])
        self.assertEqual(list(caption["style_description"]), ["aesthetics", "lighting", "photo", "medium", "color_palette"])
        self.assertEqual(caption["style_description"]["color_palette"], ["#FF00AA"])
        headline, cup, detail = caption["compositional_deconstruction"]["elements"]
        self.assertEqual(list(headline), ["type", "bbox", "text", "desc", "color_palette"])
        self.assertEqual(headline["bbox"], [100, 200, 400, 600])
        self.assertEqual(headline["text"], 'Café "東京"\nopen')
        self.assertEqual(len(headline["color_palette"]), 5)
        self.assertNotIn("text", cup)
        self.assertNotIn("bbox", detail)
        self.assertEqual((width, height), (160, 80))
        self.assertEqual(tuple(preview.shape), (1, 80, 160, 3))
        self.assertEqual(boxes[0][0], {"x": 32, "y": 8, "width": 64, "height": 24})
        self.assertEqual(len(boxes[0]), 2)

    def test_empty_prompt_and_optional_style(self):
        prompt, _, boxes, *_ = self.run_node().result
        self.assertEqual(prompt, '{"compositional_deconstruction":{"background":"","elements":[]}}')
        self.assertEqual(boxes, [])
        caption = json.loads(self.run_node(style={"style": "art_style", "art_style": "Ink"}).result[0])
        self.assertEqual(list(caption["style_description"]), ["aesthetics", "lighting", "medium", "art_style"])

    def test_alternate_export_settings(self):
        state = {"format": "pretty", "coordinates": "absolute", "order": "xy",
                 "boxes": [{"x": .2, "y": .1, "w": .4, "h": .3, "type": "obj", "desc": "A cup"}]}
        prompt = self.run_node(editor_state=state).result[0]
        self.assertIn('"bbox": [32, 8, 96, 32]', prompt)

    def test_wired_caption_precedence_and_lenient_parse(self):
        caption = {"compositional_deconstruction": {"background": "Blue", "elements": [
            {"type": "text", "text": "Hello, }", "desc": "Imported", "bbox": [100, 200, 400, 600]},
            {"type": "obj", "desc": "Unplaced"},
        ]}}
        wrapped = "Here is the caption.\n```json\n" + json.dumps(caption)[:-1] + ",}\n```"
        self.assertEqual(load_caption(wrapped), caption)
        self.assertIsNone(load_caption('{"compositional_deconstruction": []}'))
        local = {"revision": 2, "boxes": [{"type": "obj", "desc": "Local", "w": .2, "h": .5}]}
        local_result = self.run_node(import_json=wrapped, editor_state=local)
        self.assertNotIn("fontbox_caption", local_result.ui)
        self.assertIn("Local", local_result.result[0])
        for state, mode in [(None, "when empty"), (local, "always")]:
            result = self.run_node(import_json=wrapped, import_mode=mode, editor_state=state)
            self.assertEqual(json.loads(result.result[0]), caption)
            self.assertEqual(result.result[2], [[{"x": 32, "y": 8, "width": 64, "height": 24}]])
            self.assertEqual(json.loads(result.ui["fontbox_caption"][0]), caption)

    def test_bbox_input_seeds_first_frame_and_only_when_empty(self):
        bbox = {"x": 24, "y": 10, "width": 32, "height": 20}
        for source in (bbox, [bbox], [[bbox], [bbox, bbox]]):
            result = self.run_node(bboxes=source)
            self.assertEqual(result.result[2], [[bbox]])
            self.assertEqual(json.loads(result.result[0])["compositional_deconstruction"]["elements"][0]["bbox"],
                             [125, 150, 375, 350])
            self.assertIn("fontbox_boxes", result.ui)
        result = self.run_node(bboxes=bbox, editor_state={"boxes": [{"type": "obj", "nobbox": True}]})
        self.assertEqual(result.result[2], [])
        self.assertNotIn("fontbox_boxes", result.ui)

    def test_reference_preview_uses_native_dimensions_and_first_frame(self):
        import folder_paths
        from tempfile import TemporaryDirectory

        original = folder_paths.get_temp_directory()
        with TemporaryDirectory(dir=ROOT.parent) as folder:
            folder_paths.set_temp_directory(folder)
            try:
                for width, height in ((41, 79), (221, 83), (160, 80)):
                    with self.subTest(width=width, height=height):
                        frame = torch.ones((height, width, 3))
                        image = torch.stack([frame, torch.zeros_like(frame)])
                        output = self.run_node(image=image, editor_state={"brightness": 100})
                        preview = output.result[1]
                        self.assertEqual(tuple(preview.shape), (1, height, width, 3))
                        self.assertTrue(torch.equal(preview[0], frame))
                        self.assertEqual(output.result[3:], (width, height))
                        self.assertEqual(output.ui["fontbox_dims"], [width, height])
                        self.assertEqual(output.ui["fontbox_input_dims"], [160, 80])
                        self.assertEqual(len(output.ui["background_images"]), 1)
            finally:
                folder_paths.set_temp_directory(original)

    def test_reference_dimensions_drive_bbox_seeding_and_pixel_output(self):
        from unittest.mock import patch

        image = torch.zeros((1, 57, 123, 3))
        bbox = {"x": 15, "y": 10, "width": 45, "height": 20}
        with patch("fontbox_tests_package.nodes.ui.PreviewImage") as preview:
            preview.return_value.as_dict.return_value = {"images": []}
            output = self.run_node(image=image, bboxes=bbox, editor_state={"coordinates": "absolute"})

        caption = json.loads(output.result[0])
        element, = caption["compositional_deconstruction"]["elements"]
        self.assertEqual(element["bbox"], [10, 15, 30, 60])
        self.assertEqual(output.result[2], [[bbox]])
        region, = json.loads(output.ui["fontbox_boxes"][0])
        self.assertAlmostEqual(region["x"], 15 / 123)
        self.assertAlmostEqual(region["y"], 10 / 57)
        self.assertAlmostEqual(region["w"], 45 / 123)
        self.assertAlmostEqual(region["h"], 20 / 57)
