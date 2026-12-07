"""Ideogram 4 caption format and FontBox layout state."""

import json
import logging
import math
import re

PALETTE_LIMIT = 16
ELEMENT_PALETTE_LIMIT = 5
EMPTY_STATE = {"version": 3, "revision": 0, "boxes": [], "guides": []}
HEX = re.compile(r"#[0-9a-fA-F]{6}")
JSON_FRAGMENTS = re.compile(r'("(?:[^"\\]|\\.)*")|,(\s*[}\]])')


def text(value):
    return value if isinstance(value, str) else ""


def number(value, default=0):
    try:
        value = float(value)
        return value if math.isfinite(value) else default
    except (TypeError, ValueError, OverflowError):
        return default


def clamp(value, maximum=1):
    return max(0, min(maximum, value))


def palette(value, limit):
    if not isinstance(value, list):
        return []
    return [c.upper() for c in value if isinstance(c, str) and HEX.fullmatch(c)][:limit]


def geometry(box):
    x, y, w, h = (number(box.get(key)) for key in ("x", "y", "w", "h"))
    left, right = sorted((clamp(x), clamp(x + w)))
    top, bottom = sorted((clamp(y), clamp(y + h)))
    return {"x": left, "y": top, "w": right - left, "h": bottom - top}


def clean_box(box, index):
    if not isinstance(box, dict):
        return None

    # Recover useful layout and text from FontBox's earlier editor state.
    legacy = "mode" in box
    if legacy and (box.get("action") == "remove" or box.get("object_id") == "obj_1"):
        return None
    literal = text(box.get("text"))
    description = text(box.get("desc"))
    if legacy:
        literal = text(box.get("replacement")) or text(box.get("content")) or text(box.get("source")) or literal
        description = " ".join(filter(None, (text(box.get("free_instruction")), text(box.get("extra_instruction")))))
    kind = "text" if box.get("type") == "text" or (legacy and literal) else "obj"
    return {
        **geometry(box), "id": str(box.get("id") or f"region-{index}"), "type": kind,
        "text": literal, "desc": description, "palette": palette(box.get("palette"), ELEMENT_PALETTE_LIMIT),
        "nobbox": box.get("nobbox") is True, "locked": box.get("locked") is True,
    }


def parse_state(value):
    if isinstance(value, str):
        value = json.loads(value or "{}")
    if value is None:
        value = {}
    if not isinstance(value, dict):
        raise ValueError("FontBox editor state must be an object.")
    regions = value.get("boxes", [])
    if not isinstance(regions, list):
        raise ValueError("FontBox regions must be a list.")
    return {
        **EMPTY_STATE,
        "revision": value.get("revision", 0),
        "boxes": [box for index, region in enumerate(regions) if (box := clean_box(region, index)) is not None],
        "style_palette": palette(value.get("style_palette"), PALETTE_LIMIT),
        "brightness": round(clamp(number(value.get("brightness"), 25), 100)),
        "format": "pretty" if value.get("format") == "pretty" else "compact",
        "coordinates": "absolute" if value.get("coordinates") == "absolute" else "normalized",
        "order": "xy" if value.get("order") == "xy" else "yx",
    }


def bbox_edges(box, width=1000, height=1000):
    return [round(box["y"] * height), round(box["x"] * width),
            round((box["y"] + box["h"]) * height), round((box["x"] + box["w"]) * width)]


def layout_from_pixels(bboxes, width, height):
    if isinstance(bboxes, dict):
        bboxes = [bboxes]
    if not isinstance(bboxes, (list, tuple)) or not bboxes:
        return []
    frame = bboxes[0] if isinstance(bboxes[0], (list, tuple)) else bboxes
    regions = [{"x": number(box.get("x")) / width, "y": number(box.get("y")) / height,
                "w": number(box.get("width")) / width, "h": number(box.get("height")) / height}
               for box in frame if isinstance(box, dict)]
    return [clean_box(box, index) for index, box in enumerate(regions)]


def pixel_boxes(boxes, width, height):
    frame = [
        {"x": round(b["x"] * width), "y": round(b["y"] * height),
         "width": round(b["w"] * width), "height": round(b["h"] * height)}
        for b in boxes if not b["nobbox"]
    ]
    return [frame] if frame else []


def assemble_caption(state, width, height, background, high_level_description, style, aesthetics, lighting, medium):
    caption = {}
    if high_level_description.strip():
        caption["high_level_description"] = high_level_description

    kind = style.get("style", "none")
    if kind in ("photo", "art_style"):
        style_caption = {"aesthetics": aesthetics, "lighting": lighting}
        if kind == "photo":
            style_caption.update(photo=style.get("photo", ""), medium=medium)
        else:
            style_caption.update(medium=medium, art_style=style.get("art_style", ""))
        if state["style_palette"]:
            style_caption["color_palette"] = state["style_palette"]
        caption["style_description"] = style_caption

    size = (width, height) if state["coordinates"] == "absolute" else (1000, 1000)
    elements = []
    for box in state["boxes"]:
        element = {"type": box["type"]}
        if not box["nobbox"]:
            top, left, bottom, right = bbox_edges(box, *size)
            element["bbox"] = [left, top, right, bottom] if state["order"] == "xy" else [top, left, bottom, right]
        if box["type"] == "text":
            element["text"] = box["text"]
        element["desc"] = box["desc"]
        if box["palette"]:
            element["color_palette"] = box["palette"]
        elements.append(element)
    caption["compositional_deconstruction"] = {"background": background, "elements": elements}
    return caption


def dump_caption(value, pretty=False, depth=0):
    if pretty and isinstance(value, (dict, list)) and value:
        indent = "    " * (depth + 1)
        if isinstance(value, dict):
            entries = [f"{json.dumps(key, ensure_ascii=False)}: {dump_caption(item, True, depth + 1)}"
                       for key, item in value.items()]
            start, end = "{", "}"
        elif any(isinstance(item, (list, dict)) for item in value):
            entries = [dump_caption(item, True, depth + 1) for item in value]
            start, end = "[", "]"
        else:
            return json.dumps(value, ensure_ascii=False, allow_nan=False)
        return start + "\n" + indent + (",\n" + indent).join(entries) + "\n" + "    " * depth + end
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def _repair_json(value):
    value = value.strip()
    if value.startswith('"'):
        outside_strings = re.sub(r'"(?:[^"\\]|\\.)*"', "", value)
        value = "{" + value + ("}" if outside_strings.count("{") >= outside_strings.count("}") else "")
    first, last = value.find("{"), value.rfind("}")
    if 0 <= first < last:
        value = value[first:last + 1]
    return JSON_FRAGMENTS.sub(lambda m: m[1] or m[2], value)


def _valid_caption(value):
    composition = value.get("compositional_deconstruction") if isinstance(value, dict) else None
    if not isinstance(composition, dict) or not isinstance(composition.get("background"), str):
        return False
    elements = composition.get("elements")
    if not isinstance(elements, list):
        return False
    for element in elements:
        if not isinstance(element, dict) or element.get("type") not in ("obj", "text"):
            return False
        if not isinstance(element.get("desc"), str):
            return False
        if element["type"] == "text" and not isinstance(element.get("text"), str):
            return False
        bbox = element.get("bbox")
        if bbox is not None and (not isinstance(bbox, list) or len(bbox) != 4 or
                                 any(not isinstance(n, (int, float)) or isinstance(n, bool) or not math.isfinite(n) for n in bbox)):
            return False
    return True


def _reject_constant(value):
    raise ValueError(f"Invalid JSON constant: {value}")


def load_caption(value):
    if not isinstance(value, str) or not value.strip():
        return None
    for index, candidate in enumerate((value, _repair_json(value))):
        try:
            caption = json.loads(candidate, parse_constant=_reject_constant)
        except (ValueError, RecursionError):
            continue
        if _valid_caption(caption):
            if index:
                logging.info("[FontBox] Recovered Ideogram caption from wrapped or trailing-comma JSON.")
            return caption
    return None


def caption_boxes(caption):
    boxes = []
    for index, element in enumerate(caption["compositional_deconstruction"]["elements"]):
        bbox = element.get("bbox")
        if bbox is not None:
            top, left, bottom, right = (coordinate / 1000 for coordinate in bbox)
            bounds = {"x": left, "y": top, "w": right - left, "h": bottom - top}
        else:
            offset = 0.03 + (index % 6) * 0.035
            bounds = {"x": offset, "y": offset, "w": 0.22, "h": 0.14, "nobbox": True}
        boxes.append(clean_box({**element, **bounds, "palette": element.get("color_palette")}, index))
    return boxes
