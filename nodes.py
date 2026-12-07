import json

import numpy as np
import torch
from PIL import Image, ImageDraw, ImageEnhance, ImageFont

from comfy_api.latest import io, ui

from .model import assemble_caption, bbox_edges, caption_boxes, dump_caption, layout_from_pixels, load_caption, parse_state, pixel_boxes

EDITOR = io.Custom("FONTBOX_IDEOGRAM_EDITOR")
REGION_COLORS = ("#79c8ff", "#ffbd73", "#bc9bff", "#7ee0b8", "#ff90b5")


def first_frame(image):
    frame = image[0].detach().cpu().float().numpy()
    if frame.shape[-1] == 1:
        frame = np.repeat(frame, 3, axis=-1)
    pixels = (np.clip(frame, 0, 1) * 255).astype(np.uint8)
    return Image.fromarray(pixels).convert("RGB")


def render_preview(boxes, width, height, reference, brightness):
    base = reference if reference is not None else Image.new("RGB", (width, height), "#2b2c2f")
    base = ImageEnhance.Brightness(base).enhance(brightness / 100)
    font_size = max(11, min(32, round(height / 55)))
    try:
        font = ImageFont.truetype("DejaVuSans.ttf", font_size)
    except OSError:
        font = ImageFont.load_default()

    for index in range(len(boxes) - 1, -1, -1):
        box = boxes[index]
        if box["nobbox"]:
            continue
        top, left, bottom, right = bbox_edges(box, width, height)
        w, h = right - left, bottom - top
        if w <= 0 or h <= 0:
            continue
        color = box["palette"][0] if box["palette"] else REGION_COLORS[index % len(REGION_COLORS)]
        region = base.crop((left, top, right, bottom))
        region = Image.blend(region, Image.new("RGB", (w, h), color), 0.16)
        draw = ImageDraw.Draw(region)
        draw.rectangle((0, 0, w - 1, h - 1), outline=color, width=max(1, width // 500))
        label = box["text"] if box["type"] == "text" and box["text"] else box["desc"]
        for row, line in enumerate(label.splitlines()):
            y = 3 + row * (font_size + 3)
            if y >= h:
                break
            draw.text((4, y), line, font=font, fill="white", stroke_width=1, stroke_fill="black")
        base.paste(region, (left, top))
    return torch.from_numpy(np.asarray(base, dtype=np.float32)[None, ...] / 255)


class FontBoxIdeogram4(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id="FontBoxIdeogram4",
            display_name="FontBox · Ideogram 4 Prompt Builder",
            category="FontBox",
            search_aliases=["ideogram", "caption", "bbox", "prompt builder", "json prompt"],
            description="Build an Ideogram 4 JSON caption with FontBox's visual layout editor.",
            is_output_node=True,
            inputs=[
                io.Int.Input("width", default=1024, min=64, max=16384, step=16,
                             tooltip="Canvas width when no reference image is attached."),
                io.Int.Input("height", default=1024, min=64, max=16384, step=16,
                             tooltip="Canvas height when no reference image is attached."),
                io.String.Input("high_level_description", default="", multiline=True),
                io.String.Input("background", default="", multiline=True),
                io.DynamicCombo.Input("style", options=[
                    io.DynamicCombo.Option("none", []),
                    io.DynamicCombo.Option("photo", [io.String.Input("photo", default="")]),
                    io.DynamicCombo.Option("art_style", [io.String.Input("art_style", default="")]),
                ]),
                io.String.Input("aesthetics", default=""),
                io.String.Input("lighting", default=""),
                io.String.Input("medium", default=""),
                io.Combo.Input("import_mode", options=["when empty", "always"], default="when empty"),
                io.Image.Input("image", optional=True, tooltip="Uses the reference image’s exact width and height for the canvas, preview, and dimension outputs."),
                io.String.Input("import_json", default="", optional=True, force_input=True),
                io.BoundingBox.Input("bboxes", optional=True, force_input=True, socketless=False),
                EDITOR.Input("editor_state", optional=True, extra_dict={"default": "{}"}),
            ],
            outputs=[
                io.String.Output(display_name="prompt"),
                io.Image.Output(display_name="preview"),
                io.BoundingBox.Output(display_name="bboxes"),
                io.Int.Output(display_name="width"),
                io.Int.Output(display_name="height"),
            ],
        )

    @classmethod
    def execute(cls, width, height, background="", style=None, high_level_description="",
                aesthetics="", lighting="", medium="", import_mode="when empty", image=None,
                import_json="", bboxes=None, editor_state=None):
        input_dims = [width, height]
        reference = first_frame(image) if image is not None else None
        if reference is not None:
            width, height = reference.size

        state = parse_state(editor_state)
        metadata = {
            "fontbox_dims": [width, height], "fontbox_input_dims": input_dims,
            "fontbox_revision": [state["revision"]], "background_images": [],
        }
        if not state["boxes"] and bboxes:
            state["boxes"] = layout_from_pixels(bboxes, width, height)
            if state["boxes"]:
                metadata["fontbox_boxes"] = [json.dumps(state["boxes"])]

        imported = load_caption(import_json)
        if imported is not None and (import_mode == "always" or not state["boxes"]):
            caption = imported
            state["boxes"] = caption_boxes(caption)
            metadata.pop("fontbox_boxes", None)
            metadata["fontbox_caption"] = [dump_caption(caption)]
        else:
            caption = assemble_caption(state, width, height, background, high_level_description, style or {},
                                       aesthetics, lighting, medium)
            if import_json and imported is None:
                metadata["fontbox_notice"] = ["The wired input did not contain a valid Ideogram 4 caption. Used the editor caption."]

        preview = render_preview(state["boxes"], width, height, reference, state["brightness"])
        if reference is not None:
            reference_tensor = torch.from_numpy(np.asarray(reference, dtype=np.float32)[None, ...] / 255)
            metadata["background_images"] = ui.PreviewImage(reference_tensor).as_dict()["images"]
        return io.NodeOutput(dump_caption(caption, state["format"] == "pretty"), preview,
                             pixel_boxes(state["boxes"], width, height), width, height, ui=metadata)
