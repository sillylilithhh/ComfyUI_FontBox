// FontBox 3.0.5: self-contained frontend and embedded styles.

// frontend/comfy.js
import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

// frontend/model.js
var EMPTY = {
  version: 3,
  revision: 0,
  boxes: [],
  guides: [],
  style_palette: [],
  brightness: 25,
  format: "compact",
  coordinates: "normalized",
  order: "yx",
  appearance: {
    guide: "none",
    gridSize: 10,
    gridSnap: false,
    guideColor: "#ffffff",
    guideOpacity: 55,
    textSize: 11,
    boxOpacity: 9,
    textOutline: true,
    avoidOverlap: false,
    live: false
  }
};
var STYLE_COLORS = 16;
var REGION_COLORS = 5;
var clone = (value) => JSON.parse(JSON.stringify(value));
var clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
var uid = () => {
  var _a, _b, _c;
  return (_c = (_b = (_a = globalThis.crypto) == null ? void 0 : _a.randomUUID) == null ? void 0 : _b.call(_a)) != null ? _c : `region-${Date.now()}-${Math.random()}`;
};
var string = (value) => typeof value === "string" ? value : "";
var number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
var hex = /^#[0-9a-f]{6}$/i;
function cleanPalette(value, limit) {
  return Array.isArray(value) ? value.filter((color) => typeof color === "string" && hex.test(color)).slice(0, limit).map((color) => color.toUpperCase()) : [];
}
function geometry(box) {
  const [x, y, w, h] = ["x", "y", "w", "h"].map((key) => number(box[key]));
  const [left, right] = [clamp(x), clamp(x + w)].sort((a, b) => a - b);
  const [top, bottom] = [clamp(y), clamp(y + h)].sort((a, b) => a - b);
  return { x: left, y: top, w: right - left, h: bottom - top };
}
function roundEdge(value) {
  const base = Math.floor(value);
  return value - base === 0.5 ? base + base % 2 : Math.round(value);
}
function edges(box, width = 1e3, height = 1e3) {
  return [box.y * height, box.x * width, (box.y + box.h) * height, (box.x + box.w) * width].map(roundEdge);
}
function fromEdges(values, width = 1e3, height = 1e3) {
  if (!Array.isArray(values) || values.length !== 4 || !values.every((value) => typeof value === "number" && Number.isFinite(value))) {
    throw new Error("Enter four coordinates in top, left, bottom, right order.");
  }
  const [top, left, bottom, right] = values;
  return geometry({ x: left / width, y: top / height, w: (right - left) / width, h: (bottom - top) / height });
}
function cleanBox(box, index = 0) {
  if (!box || typeof box !== "object") return null;
  const legacy = "mode" in box;
  if (legacy && (box.action === "remove" || box.object_id === "obj_1")) return null;
  const text = legacy ? string(box.replacement) || string(box.content) || string(box.source) || string(box.text) : string(box.text);
  const desc = legacy ? [string(box.free_instruction), string(box.extra_instruction)].filter(Boolean).join(" ") : string(box.desc);
  return {
    ...geometry(box),
    id: String(box.id || `region-${index}`),
    type: box.type === "text" || legacy && text ? "text" : "obj",
    text,
    desc,
    palette: cleanPalette(box.palette, REGION_COLORS),
    nobbox: box.nobbox === true,
    locked: box.locked === true
  };
}
function parseState(value) {
  var _a, _b;
  const data = (_a = typeof value === "string" ? JSON.parse(value || "{}") : value) != null ? _a : {};
  if (typeof data !== "object" || Array.isArray(data) || data.boxes != null && !Array.isArray(data.boxes)) {
    throw new Error("Invalid FontBox editor state.");
  }
  const ids = /* @__PURE__ */ new Set();
  const boxes = ((_b = data.boxes) != null ? _b : []).map(cleanBox).filter(Boolean);
  for (const box of boxes) {
    if (ids.has(box.id)) box.id = uid();
    ids.add(box.id);
  }
  const guides = Array.isArray(data.guides) ? data.guides.filter((guide) => ["x", "y"].includes(guide == null ? void 0 : guide.axis) && Number.isFinite(guide.position) && guide.position >= 0 && guide.position <= 1).map((guide) => ({ ...guide })) : [];
  const appearance = { ...EMPTY.appearance, ...data.appearance };
  appearance.guide = ["thirds", "grid", "golden", "spiral"].includes(appearance.guide) ? appearance.guide : "none";
  appearance.gridSize = Math.round(clamp(number(appearance.gridSize, 10), 2, 128));
  appearance.guideColor = cleanPalette([appearance.guideColor], 1)[0] || EMPTY.appearance.guideColor;
  appearance.guideOpacity = clamp(number(appearance.guideOpacity, 55), 0, 100);
  appearance.textSize = clamp(number(appearance.textSize, 11), 8, 22);
  appearance.boxOpacity = clamp(number(appearance.boxOpacity, 9), 0, 100);
  return {
    ...clone(EMPTY),
    revision: number(data.revision),
    boxes,
    guides,
    appearance,
    style_palette: cleanPalette(data.style_palette, STYLE_COLORS),
    brightness: roundEdge(clamp(number(data.brightness, 25), 0, 100)),
    format: data.format === "pretty" ? "pretty" : "compact",
    coordinates: data.coordinates === "absolute" ? "absolute" : "normalized",
    order: data.order === "xy" ? "xy" : "yx"
  };
}
function buildCaption(state, scene, width, height) {
  var _a;
  const caption = {};
  if (string(scene.high_level_description).trim()) caption.high_level_description = scene.high_level_description;
  const kind = (_a = scene.style) == null ? void 0 : _a.style;
  if (kind === "photo" || kind === "art_style") {
    const style = { aesthetics: string(scene.aesthetics), lighting: string(scene.lighting) };
    if (kind === "photo") style.photo = string(scene.style.photo);
    style.medium = string(scene.medium);
    if (kind === "art_style") style.art_style = string(scene.style.art_style);
    if (state.style_palette.length) style.color_palette = state.style_palette;
    caption.style_description = style;
  }
  const elements = state.boxes.map((box) => {
    const element2 = { type: box.type };
    if (!box.nobbox) {
      const size = state.coordinates === "absolute" ? [width, height] : [1e3, 1e3];
      const [top, left, bottom, right] = edges(box, ...size);
      element2.bbox = state.order === "xy" ? [left, top, right, bottom] : [top, left, bottom, right];
    }
    if (box.type === "text") element2.text = box.text;
    element2.desc = box.desc;
    if (box.palette.length) element2.color_palette = box.palette;
    return element2;
  });
  caption.compositional_deconstruction = { background: string(scene.background), elements };
  return caption;
}
function formatCaption(value, format = "compact", depth = 0) {
  if (format !== "pretty" || value === null || typeof value !== "object") return JSON.stringify(value);
  const array = Array.isArray(value);
  if (array && value.every((item) => item === null || typeof item !== "object")) {
    return `[${value.map((item) => JSON.stringify(item)).join(", ")}]`;
  }
  const entries = array ? value.map((item) => formatCaption(item, format, depth + 1)) : Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}: ${formatCaption(item, format, depth + 1)}`);
  const [start, end] = array ? ["[", "]"] : ["{", "}"];
  const indent = "    ".repeat(depth + 1);
  return entries.length ? `${start}
${indent}${entries.join(`,
${indent}`)}
${"    ".repeat(depth)}${end}` : start + end;
}
function repairCaption(raw) {
  let value = raw.trim();
  if (value.startsWith('"')) {
    const unquoted = value.replace(/"(?:[^"\\]|\\.)*"/g, "");
    const closes = (unquoted.match(/}/g) || []).length;
    const opens = (unquoted.match(/{/g) || []).length;
    value = "{" + value + (opens >= closes ? "}" : "");
  }
  const start = value.indexOf("{"), end = value.lastIndexOf("}");
  if (start >= 0 && end > start) value = value.slice(start, end + 1);
  return value.replace(/("(?:[^"\\]|\\.)*")|,(\s*[}\]])/g, (_, quoted, tail) => quoted != null ? quoted : tail);
}
function readCaption(raw) {
  for (const candidate of typeof raw === "string" ? [raw, repairCaption(raw)] : []) {
    let caption;
    try {
      caption = JSON.parse(candidate);
    } catch {
      continue;
    }
    const composition = caption == null ? void 0 : caption.compositional_deconstruction;
    if (typeof (composition == null ? void 0 : composition.background) === "string" && Array.isArray(composition.elements) && composition.elements.every((element2) => element2 && ["obj", "text"].includes(element2.type) && typeof element2.desc === "string" && (element2.type !== "text" || typeof element2.text === "string") && (element2.bbox == null || Array.isArray(element2.bbox) && element2.bbox.length === 4 && element2.bbox.every(Number.isFinite)))) {
      return caption;
    }
  }
  throw new Error("Expected Ideogram 4 caption JSON with a background and an elements array.");
}
function captionLayout(caption, width = 1e3, height = 1e3, order = "yx") {
  var _a;
  const style = (_a = caption.style_description) != null ? _a : {};
  const scene = {
    high_level_description: string(caption.high_level_description),
    background: caption.compositional_deconstruction.background,
    aesthetics: string(style.aesthetics),
    lighting: string(style.lighting),
    medium: string(style.medium),
    style: typeof style.photo === "string" ? { style: "photo", photo: style.photo } : typeof style.art_style === "string" ? { style: "art_style", art_style: style.art_style } : { style: "none" }
  };
  const boxes = caption.compositional_deconstruction.elements.map((element2, index) => {
    const offset = 0.03 + index % 6 * 0.035;
    let bounds2 = { x: offset, y: offset, w: 0.22, h: 0.14, nobbox: true };
    if (element2.bbox) {
      const [a, b, c, d] = element2.bbox;
      bounds2 = fromEdges(order === "xy" ? [b, a, d, c] : element2.bbox, width, height);
    }
    return cleanBox({ ...element2, ...bounds2, id: uid(), palette: element2.color_palette });
  });
  return { scene, boxes, style_palette: cleanPalette(style.color_palette, STYLE_COLORS) };
}

// frontend/icons.js
var ICONS = {
  select: '<path d="m5 3 13 9-6 1-3 6z"/>',
  draw: '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M12 8v8m-4-4h8"/>',
  plain: '<path d="M4 5h16M12 5v15m-4 0h8"/>',
  labels: '<path d="m3 3 18 18M10 5a11 11 0 0 1 11 7 16 16 0 0 1-4 5M6 6a15 15 0 0 0-5 6c2 5 7 8 12 7M10 10a3 3 0 0 0 4 4"/>',
  grip: '<path d="M8 5h.01M16 5h.01M8 12h.01M16 12h.01M8 19h.01M16 19h.01" stroke-width="3"/>',
  resetTaskbar: '<path d="M4 9a8 8 0 1 1 0 7M4 9V3m0 6h6"/>',
  trash: '<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
  undo: '<path d="M4 10h10a6 6 0 0 1 0 12M4 10l5-5m-5 5 5 5"/>',
  redo: '<path d="M20 10H10a6 6 0 0 0 0 12m14-12-5-5m5 5-5 5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5"/>',
  expand: '<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
  pan: '<path d="M8 12V5a2 2 0 0 1 4 0v7m0-6a2 2 0 0 1 4 0v6m0-4a2 2 0 0 1 4 0v7c0 4-3 7-7 7h-1c-2 0-4-2-5-4l-4-6a2 2 0 0 1 3-2l2 2"/>',
  zoomIn: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M7 10h6m-3-3v6"/>',
  zoomOut: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M7 10h6"/>',
  fit: '<path d="M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M8 8h8v8H8z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>'
};
Object.assign(ICONS, {
  object: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 1.4-3.4 1.6 1.6 0 0 1 1.1-2.6H18a3 3 0 0 0 3-3c0-5-4-9-9-9zM7 10h.01M10 6h.01M15 7h.01M18 10h.01"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  background: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 16 5-5 4 4 3-3 6 6M16 8h.01"/>',
  output: '<path d="M8 4H6l-2 2v4l-2 2 2 2v4l2 2h2m8-16h2l2 2v4l2 2-2 2v4l-2 2h-2"/>',
  templates: '<rect x="7" y="6" width="14" height="15" rx="1"/><path d="M17 6V3H3v14h4m4-6h6m-6 4h6"/>',
  snap: '<path d="M5 3v9a7 7 0 0 0 14 0V3h-4v9a3 3 0 0 1-6 0V3zM5 7h4m6 0h4"/>',
  cloneBox: '<rect x="8" y="8" width="13" height="13" rx="1"/><path d="M16 8V3H3v13h5"/>',
  clearBoxes: '<path d="M3 15V3h12M8 8h13v13H8zM12 12l5 5m0-5-5 5"/>',
  addPrompt: '<path d="M4 4h16v12H9l-5 4zM8 10h8m-4-4v8"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>'
});
var svg = (name, cls = "") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ICONS.plain}</svg>`;

// frontend/positioning.js
function placeTaskbar(box, width, height, barWidth, barHeight, margin = 8, gap = 8) {
  if (width <= 0 || height <= 0 || box.right <= 0 || box.bottom <= 0 || box.left >= width || box.top >= height)
    return { visible: false };
  const above = box.top - gap - barHeight, below = box.bottom + gap;
  let top, side;
  if (above >= margin) {
    top = above;
    side = "above";
  } else if (below + barHeight <= height - margin) {
    top = below;
    side = "below";
  } else {
    const aboveSpace = clamp(box.top, 0, height) - margin;
    const belowSpace = height - margin - clamp(box.bottom, 0, height);
    side = aboveSpace >= belowSpace ? "above" : "below";
    top = side === "above" ? above : below;
  }
  return {
    visible: true,
    side,
    left: clamp((box.left + box.right - barWidth) / 2, margin, Math.max(margin, width - barWidth - margin)),
    top: clamp(top, margin, Math.max(margin, height - barHeight - margin))
  };
}

// frontend/geometry.js
var clamp2 = (value, min, max) => Math.max(min, Math.min(max, value));
var AXES = { x: "w", y: "h" };
var FRACTIONS = [0, 0.5, 1];
var EPSILON = 1e-9;
var PRIORITY = { guide: 0, box: 1, spacing: 2, grid: 3 };
var regionKey = (id, part = "target") => `${id}|${part}`;
function regions(boxes) {
  return boxes.map((box) => ({ id: box.id, part: "target", g: box, key: regionKey(box.id) }));
}
function targetsFor(all, selected, guides, settings) {
  const result = { x: [], y: [] };
  const stationary = all.filter((region) => !selected.has(region.key) && !region.g.nobbox);
  if (settings.guides) {
    for (const guide of guides) result[guide.axis].push({ ...guide, kind: "guide" });
  }
  for (const [axis, length] of Object.entries(AXES)) {
    if (settings.boxes) {
      for (const { g, key } of stationary) {
        FRACTIONS.forEach((fraction, anchor) => {
          result[axis].push({ axis, position: g[axis] + g[length] * fraction, kind: "box", id: key, anchor });
        });
      }
    }
    if (settings.gridSize) {
      for (let index = 0; index <= settings.gridSize; index++) {
        result[axis].push({ axis, position: index / settings.gridSize, kind: "grid" });
      }
    }
  }
  if (settings.spacing) {
    result.spacing = Object.fromEntries(Object.keys(AXES).map((axis) => [
      axis,
      stationary.map((region) => region.g).sort((a, b) => a[axis] - b[axis])
    ]));
  }
  return result;
}
function bestSnap(best, target, value, distance, tolerance, anchorPenalty = 0) {
  var _a, _b;
  if (distance > tolerance + EPSILON) return best;
  if (best) {
    const difference = distance - best.distance;
    const priority = ((_a = PRIORITY[target.kind]) != null ? _a : 0) - ((_b = PRIORITY[best.target.kind]) != null ? _b : 0);
    if (difference > EPSILON || Math.abs(difference) <= EPSILON && (priority > 0 || priority === 0 && anchorPenalty >= best.anchorPenalty)) return best;
  }
  return { target, value, distance, anchorPenalty };
}
function within(value, [min, max]) {
  return value >= min - EPSILON && value <= max + EPSILON;
}
function bounds(boxes) {
  const x = Math.min(...boxes.map((box) => box.x)), y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    w: Math.max(...boxes.map((box) => box.x + box.w)) - x,
    h: Math.max(...boxes.map((box) => box.y + box.h)) - y
  };
}
function snapPoint(point, targets, screen, tolerance = 6) {
  var _a;
  const result = { ...point }, snaps = [];
  for (const axis of Object.keys(AXES)) {
    let best = null;
    for (const target of (_a = targets[axis]) != null ? _a : []) {
      best = bestSnap(best, target, target.position, Math.abs(target.position - point[axis]) * screen[axis], tolerance);
    }
    if (best) {
      result[axis] = best.value;
      snaps.push(best.target);
    }
  }
  return { point: result, snaps };
}
function spacingTargets(boxes, group, delta, axis) {
  const crossAxis = axis === "x" ? "y" : "x";
  const length = AXES[axis], crossLength = AXES[crossAxis];
  const crossStart = group[crossAxis] + delta[crossAxis], crossEnd = crossStart + group[crossLength];
  const row2 = boxes.filter((box) => box[crossAxis] < crossEnd && box[crossAxis] + box[crossLength] > crossStart);
  const candidates = [];
  for (let index = 1; index < row2.length; index++) {
    const first = row2[index - 1], second = row2[index];
    const end = first[axis] + first[length], start = second[axis];
    const commonStart = Math.max(crossStart, first[crossAxis], second[crossAxis]);
    const commonEnd = Math.min(crossEnd, first[crossAxis] + first[crossLength], second[crossAxis] + second[crossLength]);
    if (commonStart >= commonEnd || end >= start) continue;
    const cross = (commonStart + commonEnd) / 2, gap = start - end;
    const size = group[length];
    if (size < gap - EPSILON) {
      const position = (end + start - size) / 2;
      candidates.push({ axis, position, cross, kind: "spacing", gaps: [[end, position], [position + size, start]] });
    }
    const before = first[axis] - gap - size;
    const previous = row2[index - 2];
    if (!previous || before >= previous[axis] + previous[length] - EPSILON) {
      candidates.push({ axis, position: before, cross, kind: "spacing", gaps: [[before + size, first[axis]], [end, start]] });
    }
    const secondEnd = second[axis] + second[length], after = secondEnd + gap;
    const next = row2[index + 1];
    if (!next || after + size <= next[axis] + EPSILON) {
      candidates.push({ axis, position: after, cross, kind: "spacing", gaps: [[end, start], [secondEnd, after]] });
    }
  }
  return candidates;
}
function moveGroup(before, dx, dy, targets, screen, tolerance = 6) {
  var _a, _b, _c, _d, _e;
  const group = bounds(before);
  const requested = { x: dx, y: dy }, delta = {}, limits = {};
  const matches = {}, alignment = {};
  for (const [axis, length] of Object.entries(AXES)) {
    const range = [-group[axis], Math.max(-group[axis], 1 - group[axis] - group[length])];
    const distance = clamp2(requested[axis], ...range);
    limits[axis] = range;
    let best = null;
    for (const box of before) {
      FRACTIONS.forEach((fraction, anchor) => {
        var _a2;
        const position = box[axis] + box[length] * fraction;
        for (const target of (_a2 = targets[axis]) != null ? _a2 : []) {
          const candidate = target.position - position;
          if (within(candidate, range)) {
            best = bestSnap(
              best,
              target,
              candidate,
              Math.abs(candidate - distance) * screen[axis],
              tolerance,
              target.anchor === void 0 || target.anchor === anchor ? 0 : 1
            );
          }
        }
      });
    }
    alignment[axis] = matches[axis] = best;
    delta[axis] = clamp2((_a = best == null ? void 0 : best.value) != null ? _a : distance, ...range);
  }
  if (targets.spacing) {
    for (const axis of Object.keys(AXES)) {
      const range = limits[axis], distance = clamp2(requested[axis], ...range);
      for (const target of spacingTargets(targets.spacing[axis], group, delta, axis)) {
        const candidate = target.position - group[axis];
        if (within(candidate, range)) {
          matches[axis] = bestSnap(
            matches[axis],
            target,
            candidate,
            Math.abs(candidate - distance) * screen[axis],
            tolerance
          );
        }
      }
      delta[axis] = clamp2((_c = (_b = matches[axis]) == null ? void 0 : _b.value) != null ? _c : distance, ...range);
    }
    for (const axis of Object.keys(AXES)) {
      const match = matches[axis];
      if ((match == null ? void 0 : match.target.kind) !== "spacing") continue;
      const valid = spacingTargets(targets.spacing[axis], group, delta, axis).find((target) => Math.abs(target.position - match.target.position) <= EPSILON);
      if (valid) match.target = valid;
      else {
        matches[axis] = alignment[axis];
        delta[axis] = clamp2((_e = (_d = alignment[axis]) == null ? void 0 : _d.value) != null ? _e : requested[axis], ...limits[axis]);
      }
    }
  }
  return {
    geometries: before.map((box) => ({ ...box, x: box.x + delta.x, y: box.y + delta.y })),
    snaps: Object.values(matches).filter(Boolean).map((match) => match.target)
  };
}
var active = (handle, axis) => axis === "x" ? /[we]/.test(handle) : /[ns]/.test(handle);
var negative = (handle, axis) => handle.includes(axis === "x" ? "w" : "n");
function resizeLimits(before, handle, axis, minimum) {
  const length = AXES[axis], leading = negative(handle, axis);
  return [
    Math.max(...before.map((box) => leading ? -box[axis] : Math.min(minimum, box[length]) - box[length])),
    Math.min(...before.map((box) => leading ? box[length] - Math.min(minimum, box[length]) : 1 - box[axis] - box[length]))
  ];
}
function resizeFree(before, handle, dx, dy, targets, screen, min, tolerance) {
  var _a, _b;
  const request = { x: dx, y: dy }, delta = { x: 0, y: 0 }, snaps = [];
  for (const [axis, length] of Object.entries(AXES)) {
    if (!active(handle, axis)) continue;
    const leading = negative(handle, axis);
    const range = resizeLimits(before, handle, axis, min[length]);
    const distance = clamp2(request[axis], ...range);
    let best = null;
    for (const box of before) {
      const edge = box[axis] + (leading ? 0 : box[length]);
      for (const target of (_a = targets[axis]) != null ? _a : []) {
        const candidate = target.position - edge;
        if (within(candidate, range)) {
          best = bestSnap(
            best,
            target,
            candidate,
            Math.abs(candidate - distance) * screen[axis],
            tolerance,
            target.anchor === void 0 || target.anchor === (leading ? 0 : 2) ? 0 : 1
          );
        }
      }
    }
    delta[axis] = clamp2((_b = best == null ? void 0 : best.value) != null ? _b : distance, ...range);
    if (best) snaps.push(best.target);
  }
  const geometries = before.map((box) => {
    const resized = { ...box };
    for (const [axis, length] of Object.entries(AXES)) {
      if (negative(handle, axis)) {
        resized[axis] += delta[axis];
        resized[length] -= delta[axis];
      } else resized[length] += delta[axis];
    }
    return resized;
  });
  return { geometries, snaps };
}
function axisAnchor(box, handle, axis) {
  const fraction = negative(handle, axis) ? 1 : active(handle, axis) ? 0 : 0.5;
  return { fraction, position: box[axis] + box[AXES[axis]] * fraction };
}
function scaleLimits(boxes, handle, min) {
  let low = 0, high = Infinity;
  for (const box of boxes) {
    for (const [axis, length] of Object.entries(AXES)) {
      const { position, fraction } = axisAnchor(box, handle, axis);
      if (box[length] <= 0) continue;
      low = Math.max(low, Math.min(min[length], box[length]) / box[length]);
      if (fraction > 0) high = Math.min(high, position / (box[length] * fraction));
      if (fraction < 1) high = Math.min(high, (1 - position) / (box[length] * (1 - fraction)));
    }
  }
  return [low, Math.max(low, high)];
}
function resizeLocked(before, handle, dx, dy, targets, screen, min, tolerance) {
  var _a, _b;
  const primary = before[0];
  const dragX = active(handle, "x") ? primary.w * screen.x * (negative(handle, "x") ? -1 : 1) : 0;
  const dragY = active(handle, "y") ? primary.h * screen.y * (negative(handle, "y") ? -1 : 1) : 0;
  const magnitude = Math.hypot(dragX, dragY);
  const range = scaleLimits(before, handle, min);
  const request = 1 + (dx * screen.x * dragX + dy * screen.y * dragY) / Math.max(magnitude ** 2, EPSILON);
  const initial = clamp2(request, ...range);
  let best = null;
  for (const box of before) {
    for (const [axis, length] of Object.entries(AXES)) {
      if (!active(handle, axis) || box[length] <= 0) continue;
      const { position } = axisAnchor(box, handle, axis), leading = negative(handle, axis);
      const derivative = leading ? -box[length] : box[length];
      for (const target of (_a = targets[axis]) != null ? _a : []) {
        const factor2 = (target.position - position) / derivative;
        if (within(factor2, range)) {
          const difference = Math.abs(factor2 - initial);
          if (difference * Math.abs(derivative) * screen[axis] > tolerance + EPSILON) continue;
          best = bestSnap(
            best,
            target,
            factor2,
            difference * magnitude,
            tolerance,
            target.anchor === void 0 || target.anchor === (leading ? 0 : 2) ? 0 : 1
          );
        }
      }
    }
  }
  const factor = clamp2((_b = best == null ? void 0 : best.value) != null ? _b : initial, ...range);
  const geometries = before.map((box) => {
    const resized = { ...box };
    for (const [axis, length] of Object.entries(AXES)) {
      const { position, fraction } = axisAnchor(box, handle, axis);
      resized[length] *= factor;
      resized[axis] = position - resized[length] * fraction;
    }
    return resized;
  });
  return { geometries, snaps: best ? [best.target] : [] };
}
function resizeGroup(before, handle, dx, dy, locked, targets, screen, min = { w: 1e-3, h: 1e-3 }, tolerance = 6) {
  return locked ? resizeLocked(before, handle, dx, dy, targets, screen, min, tolerance) : resizeFree(before, handle, dx, dy, targets, screen, min, tolerance);
}

// frontend/guides.js
var el = (tag, cls) => {
  const n = document.createElement(tag);
  n.className = cls;
  return n;
};
function rulerTicks(dimension, origin, extent, visible) {
  if (!(dimension > 0 && extent > 0 && visible > 0)) return [];
  const ideal = 70 * dimension / extent, p = 10 ** Math.floor(Math.log10(ideal)), major = Math.max(1, ([1, 2, 5, 10].find((n) => n * p >= ideal) || 10) * p), minor = Math.max(1, major / 5), ticks = [];
  const start = Math.max(0, Math.ceil(-origin * dimension / extent / minor)), end = Math.min(Math.floor(dimension / minor), Math.floor((visible - origin) * dimension / extent / minor));
  for (let i = start; i <= end && ticks.length < 500; i++) {
    const value = Math.round(i * minor * 1e6) / 1e6;
    ticks.push({ value, offset: origin + value / dimension * extent, major: Math.abs(value / major - Math.round(value / major)) < 1e-6 });
  }
  return ticks;
}
var Guides = class {
  constructor(e) {
    this.e = e;
    const area = el("div", "canvas-area");
    e.viewport.replaceWith(area);
    e.canvasArea = area;
    const corner = el("div", "ruler-corner");
    corner.textContent = "px";
    area.append(corner);
    this.rulers = {};
    for (const axis of ["y", "x"]) {
      const r = el("div", `ruler ruler-${axis}`);
      r.title = axis === "y" ? "Drag a horizontal guide" : "Drag a vertical guide";
      r.setAttribute("aria-label", r.title);
      r.addEventListener("pointerdown", (event) => {
        if (event.button === 0) this.start(event, axis);
      });
      this.rulers[axis] = r;
      area.append(r);
    }
    area.append(e.viewport);
    this.layer = el("div", "guide-layer");
    e.viewport.insertBefore(this.layer, e.taskbar);
  }
  metrics() {
    const e = this.e, v = e.viewport.getBoundingClientRect(), s = e.stage.getBoundingClientRect(), sx = e.viewport.clientWidth / (v.width || 1), sy = e.viewport.clientHeight / (v.height || 1);
    return { left: (s.left - v.left) * sx, top: (s.top - v.top) * sy, width: s.width * sx, height: s.height * sy };
  }
  start(event, axis, g = null) {
    const e = this.e;
    event.preventDefault();
    event.stopPropagation();
    e.closePopovers();
    e.checkpoint();
    if (!g) {
      g = { id: uid(), axis, position: 0 };
      e.state.guides.push(g);
    }
    e.drag = { kind: "guide", id: g.id, pointerId: event.pointerId };
    e.viewport.setPointerCapture(event.pointerId);
    this.move(event);
  }
  pointerDown(event) {
    const line = event.target.closest(".guide");
    if (!line || event.button !== 0 || event.altKey) return false;
    const g = this.e.state.guides.find((g2) => g2.id === line.dataset.guideId);
    if (g) this.start(event, g.axis, g);
    return true;
  }
  move(event) {
    const e = this.e, g = e.state.guides.find((g2) => g2.id === e.drag.id);
    if (!g) return;
    const p = e.point(event, false), v = e.localPoint(event);
    e.drag.remove = p[g.axis] < 0 || p[g.axis] > 1 || v.x < 0 || v.y < 0 || v.x > e.viewport.clientWidth || v.y > e.viewport.clientHeight;
    g.position = clamp(p[g.axis]);
    this.render();
  }
  remove(id) {
    const e = this.e;
    e.checkpoint();
    e.state.guides = e.state.guides.filter((g) => g.id !== id);
    e.changed();
    this.render();
  }
  clear() {
    if (!this.e.state.guides.length) return;
    this.e.checkpoint();
    this.e.state.guides = [];
    this.e.changed();
    this.render();
  }
  render() {
    var _a, _b, _c;
    const e = this.e, m = this.metrics();
    for (const axis of ["x", "y"]) {
      const h = axis === "y", ticks = rulerTicks(h ? e.width : e.height, h ? m.left : m.top, h ? m.width : m.height, h ? e.viewport.clientWidth : e.viewport.clientHeight);
      this.rulers[axis].innerHTML = `<svg aria-hidden="true">${ticks.map((t) => h ? `<path d="M${t.offset} 22v-${t.major ? 9 : 4}"/>${t.major ? `<text x="${t.offset + 3}" y="10">${t.value}</text>` : ""}` : `<path d="M22 ${t.offset}h-${t.major ? 9 : 4}"/>${t.major ? `<text transform="translate(10 ${t.offset - 3}) rotate(-90)">${t.value}</text>` : ""}`).join("")}</svg>`;
    }
    const focused = (_b = (_a = e.root.getRootNode().activeElement) == null ? void 0 : _a.dataset) == null ? void 0 : _b.guideId;
    this.layer.replaceChildren();
    for (const g of e.state.guides) {
      const vertical = g.axis === "x", line = el("div", `guide guide-${g.axis}`), pixels = Math.round(g.position * (vertical ? e.width : e.height));
      line.style[vertical ? "left" : "top"] = `${(vertical ? m.left : m.top) + g.position * (vertical ? m.width : m.height) - 4}px`;
      line.dataset.guideId = g.id;
      line.tabIndex = 0;
      line.title = `${vertical ? "Vertical" : "Horizontal"} guide: ${pixels} px \xB7 double-click to remove`;
      line.setAttribute("role", "slider");
      line.setAttribute("aria-label", vertical ? "Vertical guide" : "Horizontal guide");
      line.setAttribute("aria-orientation", vertical ? "horizontal" : "vertical");
      line.setAttribute("aria-valuemin", "0");
      line.setAttribute("aria-valuemax", String(vertical ? e.width : e.height));
      line.setAttribute("aria-valuenow", String(pixels));
      line.classList.toggle("snapped", e.snapIndicators.some((s) => s.kind === "guide" && s.id === g.id));
      const dragging = ((_c = e.drag) == null ? void 0 : _c.kind) === "guide" && e.drag.id === g.id;
      line.classList.toggle("dragging", dragging);
      line.classList.toggle("remove", dragging && e.drag.remove);
      const readout = el("span", "guide-readout");
      readout.textContent = dragging && e.drag.remove ? "Release to remove" : `${pixels} px`;
      line.append(readout);
      line.addEventListener("dblclick", (ev) => {
        ev.stopPropagation();
        this.remove(g.id);
      });
      line.addEventListener("keydown", (ev) => {
        if (["Delete", "Backspace"].includes(ev.key)) {
          ev.preventDefault();
          ev.stopPropagation();
          this.remove(g.id);
        } else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(ev.key)) {
          ev.preventDefault();
          ev.stopPropagation();
          const d = vertical ? ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : 0 : ev.key === "ArrowDown" ? 1 : ev.key === "ArrowUp" ? -1 : 0;
          if (d) {
            e.checkpoint();
            g.position = clamp(g.position + d * (ev.shiftKey ? 10 : 1) / (vertical ? e.width : e.height));
            e.changed();
            this.render();
          }
        }
      });
      this.layer.append(line);
      if (focused === g.id) line.focus({ preventScroll: true });
    }
    for (const snap of e.snapIndicators) {
      const vertical = snap.axis === "x";
      if (snap.kind === "spacing") {
        for (const [start, end] of snap.gaps) {
          const line = el("div", `spacing-indicator spacing-${snap.axis}`);
          Object.assign(line.style, vertical ? { left: `${m.left + start * m.width}px`, top: `${m.top + snap.cross * m.height}px`, width: `${(end - start) * m.width}px` } : { left: `${m.left + snap.cross * m.width}px`, top: `${m.top + start * m.height}px`, height: `${(end - start) * m.height}px` });
          this.layer.append(line);
        }
      } else if (snap.kind === "box" || snap.kind === "grid") {
        const line = el("div", `snap-indicator snap-${snap.axis}`);
        line.style[vertical ? "left" : "top"] = `${(vertical ? m.left : m.top) + snap.position * (vertical ? m.width : m.height)}px`;
        this.layer.append(line);
      }
    }
  }
};

// frontend/styles.js
var EDITOR_STYLES = ':host{display:block;width:100%;height:100%;min-width:300px;color:#e4e5e7;font:12px/1.4 system-ui,sans-serif;color-scheme:dark}\n*{box-sizing:border-box}[hidden]{display:none!important}button,input,textarea,select{font:inherit}button{cursor:pointer}button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible{outline:2px solid #b8bec7;outline-offset:1px}\n.editor{height:100%;min-height:380px;display:flex;flex-direction:column;background:#202121;border:0;border-radius:8px;overflow:hidden}\n.toolbar{display:flex;align-items:center;gap:2px;flex-wrap:wrap;padding:5px 7px;border-bottom:0;position:relative;z-index:10;flex:none}\n.context-taskbar{position:absolute;display:flex;align-items:center;flex-wrap:nowrap;gap:1px;width:max-content;max-width:calc(100% - 16px);height:38px;padding:4px 6px;border:0;border-radius:8px;background:#262729f5;box-shadow:0 5px 16px #0007;z-index:12;overflow-x:auto;overflow-y:hidden;overscroll-behavior:contain;scrollbar-width:none;touch-action:manipulation}.context-taskbar::-webkit-scrollbar{display:none}.context-taskbar .divider{flex:none;margin:3px 1px}.context-taskbar .icon{flex:none;width:23px}.context-taskbar .taskbar-grip{width:16px;padding:0;cursor:grab;touch-action:none}.context-taskbar .taskbar-grip svg{width:12px;pointer-events:none}.context-taskbar.dragging,.context-taskbar.dragging *{cursor:grabbing!important}\n.icon{width:27px;height:28px;display:inline-flex;align-items:center;justify-content:center;background:transparent;color:#d0d2d6;border:0;border-radius:5px;padding:4px;flex:none}.icon:hover:not(:disabled){background:#3b3c3f}.icon.active{color:#fff;background:#62656b}.icon.active:hover:not(:disabled){color:#fff;background:#6b6f76}.icon:disabled{opacity:.3;cursor:default}.icon svg,.menu-item svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;flex:none}.divider{height:19px;width:1px;background:#45474b;margin:3px}\n.menu-wrap{position:relative;margin-left:auto;display:flex}.file-menu{position:absolute;right:0;top:32px;min-width:190px;background:#262729;border:0;border-radius:6px;box-shadow:0 6px 20px #0008;padding:4px;z-index:20}.menu-item{display:flex;align-items:center;gap:9px;width:100%;text-align:left;border:0;background:transparent;color:#e4e5e7;border-radius:4px;padding:8px}.menu-item:hover,.menu-item:focus-visible{background:#3b3c3f}\n.inspector{padding:4px 8px;background:#262729;border-bottom:0;flex:0 0 52px;height:52px;min-width:0;overflow:hidden}.inspector-head{display:flex;align-items:center;gap:7px;height:25px;margin-bottom:1px}.setting-summary{color:#bfc1c6;font-size:11px}.fields{display:flex;gap:5px;flex:1;min-width:0}.field{display:block;flex:1;min-width:0}.field textarea{display:block;resize:none;height:24px;min-height:24px;width:100%;color:#f0f1f2;background:#313235;border:0;border-radius:4px;padding:3px 5px;line-height:16px;font-size:11px;white-space:pre;overflow:auto}.generated{display:block;font-size:10px;line-height:16px;max-height:16px;overflow:hidden;text-overflow:ellipsis;color:#c7cbd2;white-space:nowrap}.hint{display:block;color:#9da0a6;font-size:10px;line-height:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.viewport{flex:1;min-height:220px;position:relative;overflow:hidden;touch-action:none;overscroll-behavior:contain;background-color:#1c1d1f;background-image:linear-gradient(45deg,#27282a 25%,transparent 25%),linear-gradient(-45deg,#27282a 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#27282a 75%),linear-gradient(-45deg,transparent 75%,#27282a 75%);background-size:20px 20px;background-position:0 0,0 10px,10px -10px,-10px 0}\n.stage{position:absolute;left:50%;top:50%;transform-origin:center center;background:#2b2c2f;touch-action:none;overflow:hidden;box-shadow:none}.stage.draw{cursor:crosshair}.viewport.pan,.stage.pan,.stage.pan .box,.stage.pan .tag{cursor:grab}.viewport.panning,.viewport.panning *{cursor:grabbing!important}.stage.pan .body *{pointer-events:none}.stage.pan .handle{display:none}.background{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#2b2c2f;pointer-events:none;user-select:none}.empty{position:absolute;inset:0;display:grid;place-content:center;text-align:center;color:#a8abb1;pointer-events:none;padding:14px}.empty strong{display:block;color:#e0e2e5;font-size:14px}\n.box{position:absolute;border:1.5px solid var(--box);background:color-mix(in srgb,var(--box) 9%,transparent);color:white;min-width:2px;min-height:2px;cursor:default}.box.selected{border-width:2px;z-index:3;box-shadow:0 0 0 1px #111}.box .tag{position:absolute;left:-1px;top:-1px;max-width:100%;height:20px;padding:1px 5px;background:var(--box);color:#1c1d1f;font-size:10px;font-weight:750;white-space:nowrap;overflow:hidden;cursor:grab;user-select:none}.box .body{position:absolute;inset:22px 3px 3px;overflow:hidden}.box p{margin:0;font-size:11px;text-shadow:0 1px 3px #000;white-space:pre-wrap;word-break:break-word;pointer-events:none}.box textarea,.box input{width:100%;min-height:23px;resize:none;background:#313235e6;color:#fff;border:0;border-radius:3px;padding:3px;font-size:11px}.box textarea{height:100%}\n.handle{position:absolute;width:8px;height:8px;background:#fff;border:1px solid #46484d;z-index:5}.handle[data-h*=n]{top:-5px}.handle[data-h*=s]{bottom:-5px}.handle[data-h*=w]{left:-5px}.handle[data-h*=e]{right:-5px}.handle[data-h=n],.handle[data-h=s]{left:calc(50% - 4px)}.handle[data-h=e],.handle[data-h=w]{top:calc(50% - 4px)}.draft,.box.adjusting{border:2px dashed #d0d3d8;background:#c8ccd022;box-shadow:none}.draft{position:absolute;pointer-events:none;z-index:6}\n.box .tag{display:inline-flex;align-items:center;gap:3px;padding:2px 4px}.option-icon{display:inline-flex;pointer-events:none}.option-icon svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}.stage.draw .box{pointer-events:none}.stage.labels-hidden .box .body{top:3px}\n.notice{position:absolute;bottom:8px;left:8px;right:8px;width:fit-content;max-width:calc(100% - 16px);padding:5px 8px;border:0;background:#262729ed;color:#e4e5e7;font-size:11px;border-radius:5px;pointer-events:none;z-index:15}.notice.error{color:#ffb9b9;border-color:#a85e5e}.modal{position:fixed;inset:3vh 4vw;background:#202121;border:0;border-radius:10px;padding:5px;z-index:100000;box-shadow:0 0 0 100vmax #000b}.modal .editor{min-height:0;height:100%}.modal .viewport{min-height:180px}\n.canvas-area{flex:1;min-height:242px;min-width:0;display:grid;grid-template-columns:22px minmax(0,1fr);grid-template-rows:22px minmax(0,1fr);overflow:hidden}.canvas-area .viewport{grid-column:2;grid-row:2;min-width:0;min-height:0}.ruler-corner{grid-column:1;grid-row:1;background:#262729;color:#bfc1c6;font-size:9px;display:grid;place-items:center;user-select:none}.ruler{background:#262729;color:#aeb2ba;overflow:hidden;touch-action:none;user-select:none}.ruler-y{grid-column:2;grid-row:1;cursor:row-resize}.ruler-x{grid-column:1;grid-row:2;cursor:col-resize}.ruler svg{width:100%;height:100%;display:block;pointer-events:none}.ruler path{stroke:#8e939b;fill:none;stroke-width:1}.ruler text{fill:currentColor;font:9px system-ui,sans-serif}.guide-layer{position:absolute;inset:0;pointer-events:none;z-index:8;overflow:hidden}.guide{position:absolute;pointer-events:auto;touch-action:none;outline:none}.guide-x{top:0;bottom:0;width:9px;cursor:col-resize}.guide-y{left:0;right:0;height:9px;cursor:row-resize}.guide::after{content:"";position:absolute;background:#65d5ed;pointer-events:none;opacity:.8}.guide-x::after{top:0;bottom:0;left:4px;width:1px}.guide-y::after{left:0;right:0;top:4px;height:1px}.guide:hover::after,.guide:focus-visible::after,.guide.dragging::after,.guide.snapped::after{background:#c2f7ff;opacity:1;box-shadow:0 0 3px #65d5ed}.guide.remove::after{background:#ff9292}.guide-readout{display:none;position:absolute;top:8px;left:8px;white-space:nowrap;padding:2px 5px;border-radius:3px;background:#262729;color:#dcf9ff;font-size:10px;pointer-events:none}.guide.dragging .guide-readout{display:block}.snap-indicator{position:absolute;background:#ff9ed8;pointer-events:none;opacity:.85}.snap-x{width:1px;top:0;bottom:0}.snap-y{height:1px;left:0;right:0}.modal .canvas-area{min-height:202px}\n.box{z-index:2}.box.multi-selected{border-width:2px;z-index:3;box-shadow:0 0 0 1px #111}.box.selected{z-index:4}.inspector-head{gap:4px}\n.popover-layer{position:absolute;inset:0;z-index:30;pointer-events:none}.editor-popover{position:absolute;pointer-events:auto;background:#262729;border:0;border-radius:8px;box-shadow:0 6px 22px #0008;padding:5px;overflow:auto;overscroll-behavior:contain;min-width:150px}.editor-popover .menu-item{padding:7px 8px;gap:9px}.editor-popover .menu-item.active{color:#fff;background:#62656b}.editor-popover .menu-item:disabled{opacity:.3;cursor:default}.context-taskbar{gap:2px}.switch-row{display:flex;align-items:center;justify-content:space-between;gap:15px;width:100%;border:0;border-radius:4px;background:transparent;color:#e4e5e7;padding:9px 6px;text-align:left;font-size:11px}.switch-row:hover{background:#3b3c3f}.switch-track{width:28px;height:16px;border-radius:9px;background:#414348;position:relative;flex:none}.switch-thumb{position:absolute;left:2px;top:2px;width:12px;height:12px;border-radius:50%;background:#bfc1c6;transition:transform .1s}.switch-row[aria-checked=true] .switch-track{background:#75818e}.switch-row[aria-checked=true] .switch-thumb{background:#fff;transform:translateX(12px)}\n.stage{background:rgb(calc(43 * var(--blank-brightness,1)) calc(44 * var(--blank-brightness,1)) calc(47 * var(--blank-brightness,1)))}\n.composition-guide{position:absolute;inset:0;width:100%;height:100%;fill:none;stroke-width:1;pointer-events:none;z-index:1}\n.box{background:color-mix(in srgb,var(--box) var(--box-opacity,9%),transparent)}\n.box.unplaced{border-style:dashed}.box p,.box textarea{font-size:var(--label-size,11px);text-shadow:var(--label-shadow,none)}\n.box .body{display:flex;flex-direction:column;gap:2px}.box textarea{min-height:18px;height:50%}.box textarea:only-child{height:100%}\n.coordinates{display:flex;gap:8px;align-items:center;min-height:19px}.coord-field{display:flex;gap:4px;align-items:center;color:#bfc1c6;font-size:10px;white-space:nowrap}\n.coord-field input,.editor-popover input[type=text],.editor-popover textarea,.editor-popover select{min-width:0;border:0;border-radius:4px;background:#313235;color:inherit;padding:2px 4px}\n.coord-field input{width:112px;height:17px}.coord-field input:disabled{opacity:.6}\n.option-row{display:flex;gap:6px;justify-content:space-between;align-items:center;padding:4px;font-size:11px}.option-row input[type=range]{width:90px}.option-row select{max-width:135px}\n.token-estimate{margin-left:auto;padding:0 4px;color:#bfc1c6;font-size:10px;white-space:nowrap}.token-estimate.over-limit{color:#ff9d9d}.toolbar .menu-wrap{margin-left:0}\n.paste-caption{width:100%;min-height:65px;resize:vertical}.swatches{display:flex;flex-wrap:wrap;gap:5px;padding:4px}\n.swatch{display:inline-flex;align-items:center;cursor:grab}.swatch input[type=color]{padding:0;border:0;width:27px;height:24px;cursor:pointer;background:none}\n.palette-add,.layer-row,.template-row{display:flex;gap:3px;align-items:center}.palette-add input{flex:1;width:65px}\n.layer-row .menu-item,.template-row .menu-item,.palette-add .menu-item{width:auto;padding:4px;white-space:nowrap;font-size:11px}\n.layer-row .menu-item:first-child,.template-row .menu-item:first-child{flex:1;min-width:0;display:block;overflow:hidden;text-overflow:ellipsis}\n.layer-row .menu-item:disabled{opacity:.35}\n\n.snap-controls,.region-types{display:inline-flex;align-items:center;flex:none}\n.snap-controls .snap-options{width:17px;padding:2px}.snap-controls .snap-options svg{width:12px;height:12px}\n.region-types{gap:2px}.region-type{position:relative;width:26px;height:24px;cursor:pointer}\n.region-type input{position:absolute;inset:0;margin:0;width:100%;height:100%;opacity:0;cursor:pointer}\n.region-type:has(input:checked){color:#fff;background:#62656b}.region-type:has(input:focus-visible){outline:2px solid #b8bec7;outline-offset:1px}\n.draft.marquee{border-width:1px;border-color:#79c8ff;background:#79c8ff22}\n.spacing-indicator{position:absolute;pointer-events:none;border-color:#ff9ed8;border-style:solid;border-width:0;filter:drop-shadow(0 0 1px #38172a)}\n.spacing-x{height:7px;border-left-width:1px;border-right-width:1px;background:linear-gradient(#ff9ed8,#ff9ed8) center/100% 1px no-repeat;transform:translateY(-50%)}\n.spacing-y{width:7px;border-top-width:1px;border-bottom-width:1px;background:linear-gradient(#ff9ed8,#ff9ed8) center/1px 100% no-repeat;transform:translateX(-50%)}\n\n/* Keep focus and native clipboard selection in an inline field while Ctrl hides it. */\n.stage.control-overlays-hidden .box .body{opacity:0;pointer-events:none}\n';

// frontend/prompt-controls.js
var SVG_NS = "http://www.w3.org/2000/svg";
var copiedColor = "";
function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== void 0) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function menuButton(label, action) {
  const button = element("button", label, "menu-item");
  button.type = "button";
  button.addEventListener("click", action);
  return button;
}
function row(parent, label, input) {
  const field = element("label", label, "option-row");
  input.setAttribute("aria-label", label);
  field.append(input);
  parent.append(field);
  return input;
}
function panel(editor, name, label, icon = name) {
  const button = editor.button(name, label, () => editor.togglePopover(name, button), editor.toolbar, icon);
  button.setAttribute("aria-haspopup", "dialog");
  return editor.popup(name, label);
}
function renderPalette(parent, colors, limit, onChange) {
  parent.replaceChildren();
  const swatches = element("div", void 0, "swatches");
  let dragging = null;
  const change = (next, refresh = true) => {
    colors = next;
    onChange(next);
    if (refresh) renderPalette(parent, colors, limit, onChange);
  };
  colors.forEach((color, index) => {
    const slot = element("span", void 0, "swatch");
    slot.draggable = true;
    slot.title = `${color} \xB7 drag to reorder \xB7 right-click to remove`;
    const picker = element("input");
    picker.type = "color";
    picker.value = color;
    picker.setAttribute("aria-label", `Color ${index + 1}`);
    picker.addEventListener("change", () => change(colors.map((entry, i) => i === index ? picker.value.toUpperCase() : entry)));
    const remove = (event) => {
      event.preventDefault();
      event.stopPropagation();
      change(colors.filter((_, i) => i !== index));
    };
    slot.addEventListener("contextmenu", remove);
    slot.addEventListener("keydown", (event) => {
      var _a, _b;
      const key = event.key.toLowerCase();
      if (key === "delete" || key === "backspace") return remove(event);
      if (!event.ctrlKey && !event.metaKey) return;
      if (key === "c") {
        event.preventDefault();
        copiedColor = colors[index];
        (_a = navigator.clipboard) == null ? void 0 : _a.writeText(copiedColor).catch(() => {
        });
      }
      if (key === "v") {
        event.preventDefault();
        const apply = (value) => {
          const next = cleanPalette([String(value).trim()], 1)[0] || copiedColor;
          if (next) change(colors.map((entry, i) => i === index ? next : entry));
        };
        if ((_b = navigator.clipboard) == null ? void 0 : _b.readText) navigator.clipboard.readText().then(apply, () => apply(copiedColor));
        else apply(copiedColor);
      }
    });
    slot.addEventListener("dragstart", (event) => {
      dragging = index;
      event.dataTransfer.setData("text/plain", colors[index]);
    });
    slot.addEventListener("dragend", () => {
      dragging = null;
    });
    slot.addEventListener("dragover", (event) => {
      if (dragging !== null) event.preventDefault();
    });
    slot.addEventListener("drop", (event) => {
      if (dragging === null) return;
      event.preventDefault();
      const next = [...colors];
      const [moved] = next.splice(dragging, 1);
      next.splice(index, 0, moved);
      dragging = null;
      change(next);
    });
    slot.append(picker);
    swatches.append(slot);
  });
  parent.append(swatches);
  if (colors.length < limit) {
    const input = element("input");
    input.type = "text";
    input.maxLength = 7;
    input.placeholder = copiedColor || "#RRGGBB";
    input.setAttribute("aria-label", "Hex color");
    const add = () => {
      const color = cleanPalette([input.value.trim() || copiedColor || "#FFFFFF"], 1)[0];
      if (!color) {
        input.setCustomValidity("Enter a six-digit hex color such as #79C8FF.");
        input.reportValidity();
        return;
      }
      change([...colors, color]);
    };
    input.addEventListener("input", () => input.setCustomValidity(""));
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") add();
    });
    const addRow = element("div", void 0, "palette-add");
    addRow.append(input, menuButton("Add color", add));
    parent.append(addRow);
  }
}
function selectOption(parent, label, options, update) {
  const select = element("select");
  for (const [value, text] of options) {
    const option = element("option", text);
    option.value = value;
    select.append(option);
  }
  select.addEventListener("change", () => update(select.value));
  return row(parent, label, select);
}
function rangeOption(parent, label, min, max, update) {
  const input = element("input");
  Object.assign(input, { type: "range", min, max });
  input.addEventListener("input", () => update(Number(input.value)));
  return row(parent, label, input);
}
function checkOption(parent, label, update) {
  const input = element("input");
  input.type = "checkbox";
  input.addEventListener("change", () => update(input.checked));
  return row(parent, label, input);
}
function installPromptControls(editor) {
  editor.popup("layers", "Region layers").classList.add("wide-popover");
  const output = editor.popup("output", "Output settings");
  const changeOutput = (key, value) => {
    editor.checkpoint();
    editor.state[key] = value;
    editor.changed();
  };
  const format = selectOption(output, "JSON", [["compact", "Compact"], ["pretty", "Pretty"]], (v) => changeOutput("format", v));
  const coordinates = selectOption(output, "Coordinates", [["normalized", "0\u20131000 (Ideogram 4)"], ["absolute", "Absolute pixels"]], (v) => changeOutput("coordinates", v));
  const order = selectOption(output, "Axis order", [["yx", "Y, X (Ideogram 4)"], ["xy", "X, Y"]], (v) => changeOutput("order", v));
  const modeNotice = element("p", "Ideogram 4 uses the 0\u20131000 grid in Y, X order.", "setting-summary");
  output.append(modeNotice);
  const token = element("output", "", "token-estimate");
  token.setAttribute("aria-label", "Estimated tokens");
  token.title = "Rough estimate at four characters per token. Ideogram 4 supports up to 2048 tokens.";
  editor.toolbar.insertBefore(token, editor.menuWrap);
  const style = panel(editor, "stylePalette", "Style palette", "palette");
  const styleButton = editor.buttons.stylePalette;
  styleButton.addEventListener("click", () => {
    if (editor.openPopover !== "stylePalette") return;
    renderPalette(style, editor.state.style_palette, STYLE_COLORS, (next) => {
      editor.checkpoint();
      editor.state.style_palette = next;
      editor.changed();
    });
    editor.positionPopover();
  });
  const captionMenu = panel(editor, "captionTools", "Copy or paste caption", "addPrompt");
  captionMenu.append(menuButton("Copy caption JSON", async () => {
    try {
      await navigator.clipboard.writeText(editor.caption());
      editor.notify("Copied caption JSON.");
    } catch {
      editor.notify("Clipboard unavailable. Download the caption from the file menu.", true);
    }
  }));
  const paste = element("textarea", void 0, "paste-caption");
  paste.rows = 4;
  paste.placeholder = "Paste Ideogram 4 caption JSON";
  paste.setAttribute("aria-label", "Paste Ideogram 4 caption JSON");
  const load = async (insert) => {
    var _a;
    try {
      const raw = paste.value || await ((_a = navigator.clipboard) == null ? void 0 : _a.readText());
      editor.applyCaption(raw, { insert });
      paste.value = "";
      editor.closePopovers();
    } catch (error) {
      editor.notify(error.message, true);
    }
  };
  captionMenu.append(paste, menuButton("Load caption", () => load(false)), menuButton("Insert regions only", () => load(true)));
  const background = panel(editor, "background", "Background and composition guides");
  const appearance = panel(editor, "appearance", "Region label appearance", "plain");
  const settings = (key, value) => {
    editor.state.appearance[key] = value;
    editor.changed();
    drawCompositionGuide(editor);
    if (["textSize", "boxOpacity", "textOutline", "avoidOverlap"].includes(key)) {
      editor.renderBoxes();
      editor.refreshButtons();
    }
  };
  const live = checkOption(background, "Live sampling preview", (value) => {
    var _a, _b;
    settings("live", value);
    (_b = (_a = editor.backgroundControls).live) == null ? void 0 : _b.call(_a, value);
  });
  background.append(
    menuButton("Grab last result", () => {
      var _a, _b;
      return (_b = (_a = editor.backgroundControls).grab) == null ? void 0 : _b.call(_a);
    }),
    menuButton("Clear grabbed background", () => {
      var _a, _b;
      return (_b = (_a = editor.backgroundControls).clear) == null ? void 0 : _b.call(_a);
    })
  );
  const brightness = rangeOption(background, "Brightness", 0, 100, (value) => {
    editor.state.brightness = value;
    editor.changed();
    drawCompositionGuide(editor);
  });
  const guide = selectOption(background, "Guide", [
    ["none", "None"],
    ["thirds", "Thirds"],
    ["grid", "Grid"],
    ["golden", "Golden ratio"],
    ["spiral", "Golden spiral"]
  ], (v) => settings("guide", v));
  const gridSize = rangeOption(background, "Grid divisions", 2, 128, (v) => settings("gridSize", v));
  const gridSnap = checkOption(background, "Snap to grid", (v) => settings("gridSnap", v));
  const guideColor = element("input");
  guideColor.type = "color";
  guideColor.addEventListener("input", () => settings("guideColor", guideColor.value));
  row(background, "Guide color", guideColor);
  const guideOpacity = rangeOption(background, "Guide opacity", 0, 100, (v) => settings("guideOpacity", v));
  const textSize = rangeOption(appearance, "Label size", 8, 22, (v) => settings("textSize", v));
  const boxOpacity = rangeOption(appearance, "Box fill opacity", 0, 100, (v) => settings("boxOpacity", v));
  const outline = checkOption(appearance, "Label outline", (v) => settings("textOutline", v));
  const overlap = checkOption(appearance, "Stagger overlapping labels", (v) => settings("avoidOverlap", v));
  if (editor.templates) installTemplates(editor);
  editor.updatePromptControls = () => {
    const state = editor.state, view = state.appearance;
    format.value = state.format;
    coordinates.value = state.coordinates;
    order.value = state.order;
    modeNotice.hidden = state.coordinates === "normalized" && state.order === "yx";
    brightness.value = state.brightness;
    live.checked = view.live;
    guide.value = view.guide;
    gridSize.value = view.gridSize;
    gridSnap.checked = view.gridSnap;
    guideColor.value = view.guideColor.toLowerCase();
    guideOpacity.value = view.guideOpacity;
    textSize.value = view.textSize;
    boxOpacity.value = view.boxOpacity;
    outline.checked = view.textOutline;
    overlap.checked = view.avoidOverlap;
    const count = Math.ceil(Array.from(editor.caption()).length / 4);
    token.textContent = `~${count} tokens`;
    token.classList.toggle("over-limit", count >= 2048);
  };
}
function installTemplates(editor) {
  const templates2 = panel(editor, "templates", "Caption templates");
  const list = element("div");
  const name = element("input");
  name.type = "text";
  name.placeholder = "Template name";
  name.setAttribute("aria-label", "Template name");
  const action = async (callback) => {
    try {
      await callback();
    } catch (error) {
      editor.notify(error.message, true);
    }
  };
  const refresh = async () => {
    const names = await editor.templates.list();
    if (editor.destroyed) return;
    list.replaceChildren();
    for (const filename of names) {
      const line = element("div", void 0, "template-row");
      const load = (insert) => action(async () => {
        editor.applyCaption(await editor.templates.load(filename), { insert });
        editor.closePopovers();
      });
      line.append(
        menuButton(filename, () => load(false)),
        menuButton("Insert", () => load(true)),
        menuButton("Delete", () => action(async () => {
          if (window.confirm(`Delete template "${filename}"?`)) {
            await editor.templates.remove(filename);
            await refresh();
          }
        }))
      );
      list.append(line);
    }
    editor.positionPopover();
  };
  templates2.append(name, menuButton("Save current caption", () => action(async () => {
    const filename = name.value.trim().replace(/[^\p{L}\p{N} ._-]/gu, "_").replace(/^\.+|\.+$/g, "").trim();
    if (!filename) throw new Error("Enter a template name.");
    const names = await editor.templates.list();
    if (names.includes(filename) && !window.confirm(`Replace template "${filename}"?`)) return;
    await editor.templates.save(filename, editor.caption());
    await refresh();
  })), list);
  templates2.classList.add("wide-popover");
  editor.buttons.templates.addEventListener("click", () => {
    if (editor.openPopover === "templates") action(refresh);
  });
}
function drawCompositionGuide(editor) {
  const { guide, gridSize, guideColor, guideOpacity } = editor.state.appearance;
  const { overlay, background, stage, width, height } = editor;
  const brightness = editor.state.brightness;
  background.style.filter = `brightness(${brightness}%)`;
  stage.style.setProperty("--blank-brightness", String(brightness / 25));
  overlay.replaceChildren();
  if (guide === "none") return;
  overlay.setAttribute("viewBox", `0 0 ${width} ${height}`);
  overlay.setAttribute("stroke", guideColor);
  overlay.setAttribute("opacity", guideOpacity / 100);
  let commands = [];
  if (guide === "spiral") {
    let x = 0, y = 0, w = width, h = height;
    const ratio = (Math.sqrt(5) - 1) / 2;
    for (let step = 0; step < 10; step++) {
      const cutX = w * ratio, cutY = h * ratio;
      switch (step % 4) {
        case 0:
          commands.push(`M${x},${y + h} Q${x},${y} ${x + cutX},${y}`);
          x += cutX;
          w -= cutX;
          break;
        case 1:
          commands.push(`M${x},${y} Q${x + w},${y} ${x + w},${y + cutY}`);
          y += cutY;
          h -= cutY;
          break;
        case 2:
          commands.push(`M${x + w},${y} Q${x + w},${y + h} ${x + w - cutX},${y + h}`);
          w -= cutX;
          break;
        default:
          commands.push(`M${x + w},${y + h} Q${x},${y + h} ${x},${y + h - cutY}`);
          h -= cutY;
      }
    }
  } else {
    const fractions = guide === "golden" ? [0.382, 0.618] : guide === "thirds" ? [1 / 3, 2 / 3] : Array.from({ length: gridSize - 1 }, (_, index) => (index + 1) / gridSize);
    commands = fractions.map((fraction) => `M${width * fraction},0 V${height} M0,${height * fraction} H${width}`);
  }
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", commands.join(" "));
  path.setAttribute("vector-effect", "non-scaling-stroke");
  overlay.append(path);
}

// frontend/editor.js
var COLORS = ["#79c8ff", "#ffbd73", "#bc9bff", "#7ee0b8", "#ff90b5"];
var el2 = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== void 0) n.textContent = text;
  return n;
};
var isTextField = (target) => {
  var _a;
  return (_a = target == null ? void 0 : target.matches) == null ? void 0 : _a.call(target, 'textarea,input:not([type]),input[type="text"]');
};
var NO_SNAPS = { x: [], y: [] };
var DRAG_THRESHOLD = 4;
var NUDGE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
var copiedRegions = [];
var BBoxEditor = class {
  constructor(host, { onChange = () => {
  }, dimensions = () => [1024, 1024], readScene: readScene2 = () => ({}), writeScene: writeScene2 = () => {
  }, backgroundControls = {}, templates: templates2 = null } = {}) {
    Object.assign(this, { host, onChange, dimensions, readScene: readScene2, writeScene: writeScene2, backgroundControls, templates: templates2 });
    this.state = clone(EMPTY);
    this.selection = /* @__PURE__ */ new Map();
    this.selected = null;
    this.tool = "draw";
    this.defaultType = "obj";
    this.past = [];
    this.future = [];
    this.view = { zoom: 1, panX: 0, panY: 0 };
    this.width = 1024;
    this.height = 1024;
    this.hasBackground = false;
    this.labelsHidden = false;
    this.snappingEnabled = true;
    this.snapSettings = { boxes: true, guides: true, spacing: false };
    this.controlHeld = false;
    this.snapIndicators = [];
    this.taskbarOffsets = /* @__PURE__ */ new Map();
    this.buttons = {};
    this.popovers = {};
    this.shadow = host.attachShadow({ mode: "open" });
    const style = el2("style");
    style.textContent = EDITOR_STYLES;
    this.root = el2("section", "editor");
    this.shadow.append(style, this.root);
    this.toolbar = el2("div", "toolbar");
    this.toolbar.setAttribute("role", "toolbar");
    this.toolbar.setAttribute("aria-label", "Bounding box tools");
    this.root.append(this.toolbar);
    this.taskbar = el2("div", "context-taskbar");
    this.taskbar.hidden = true;
    this.taskbar.setAttribute("role", "toolbar");
    this.taskbar.setAttribute("aria-label", "Selected box tools");
    this.inspector = el2("div", "inspector");
    this.root.append(this.inspector);
    this.viewport = el2("div", "viewport");
    this.stage = el2("div", "stage draw");
    this.stage.tabIndex = 0;
    this.stage.setAttribute("aria-label", "Bounding box drawing canvas");
    this.background = el2("img", "background");
    this.background.alt = "Reference image";
    this.background.hidden = true;
    this.empty = el2("div", "empty");
    this.empty.append(el2("strong", null, "Draw a region. Press V to edit."), el2("span", null, "Connect an image to use as a reference."));
    this.layer = el2("div", "layer");
    this.overlay = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    this.overlay.classList.add("composition-guide");
    this.stage.append(this.background, this.empty, this.overlay, this.layer);
    this.popupLayer = el2("div", "popover-layer");
    this.viewport.append(this.stage, this.taskbar, this.popupLayer);
    this.root.append(this.viewport);
    this.message = el2("div", "notice");
    this.message.hidden = true;
    this.message.setAttribute("role", "status");
    this.viewport.append(this.message);
    this.buildControls();
    installPromptControls(this);
    this.guides = new Guides(this);
    this.viewport.addEventListener("pointerdown", (e) => this.pointerDown(e), true);
    this.viewport.addEventListener("pointermove", (e) => this.pointerMove(e));
    this.viewport.addEventListener("pointerup", (e) => this.pointerUp(e));
    this.viewport.addEventListener("pointercancel", () => this.cancelDrag());
    this.viewport.addEventListener("contextmenu", (e) => this.openLayers(e));
    this.stage.addEventListener("dblclick", (e) => {
      if (isTextField(e.target)) return;
      const hit = this.hits(this.point(e, false))[0];
      if (hit) {
        this.setTool("select");
        this.select(hit.id);
        this.focusText("desc");
      }
    });
    this.viewport.addEventListener("wheel", (e) => {
      if (this.popupLayer.contains(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.viewport.clientHeight : 1);
      this.zoomAt(Math.exp(-clamp(delta, -300, 300) * 2e-3), e);
    }, { passive: false });
    this.taskbar.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.taskbar.addEventListener("wheel", (e) => e.stopPropagation());
    this.popupLayer.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.popupLayer.addEventListener("wheel", (e) => e.stopPropagation());
    this.documentPointer = (e) => {
      const path = e.composedPath();
      if (!path.includes(this.root)) {
        if (!this.drag && this.selection.size) this.select(null);
        this.closePopovers();
        this.toggleMenu(false);
        return;
      }
      if (this.openPopover && !path.includes(this.popovers[this.openPopover]) && !path.includes(this.popoverAnchor)) this.closePopovers();
      if (!path.includes(this.menuWrap)) this.toggleMenu(false);
    };
    document.addEventListener("pointerdown", this.documentPointer, true);
    for (const event of ["pointerdown", "pointermove", "pointerup", "mousedown", "mouseup", "click", "wheel", "dblclick", "focusin", "focusout"]) this.root.addEventListener(event, (e) => e.stopPropagation());
    this.root.addEventListener("keydown", (e) => this.keyDown(e));
    for (const type of ["copy", "cut", "paste", "contextmenu"]) {
      this.root.addEventListener(type, (event) => {
        if (isTextField(event.target)) event.stopPropagation();
      });
    }
    this.window = this.root.ownerDocument.defaultView;
    this.controlKey = (event) => {
      if (event.key === "Control") this.setControlHeld(event.type === "keydown");
    };
    this.releaseControl = () => this.setControlHeld(false);
    for (const type of ["keydown", "keyup"]) this.window.addEventListener(type, this.controlKey, true);
    this.window.addEventListener("blur", this.releaseControl);
    this.observer = new ResizeObserver(() => this.fit());
    this.observer.observe(this.viewport);
    this.taskbarObserver = new ResizeObserver(() => {
      this.positionTaskbar();
      this.positionPopover();
    });
    this.taskbarObserver.observe(this.taskbar);
    this.render();
  }
  button(name, label, action, parent = this.toolbar, icon = name, withText = false) {
    const b = el2("button", withText ? "menu-item" : "icon");
    b.type = "button";
    b.title = label;
    b.setAttribute("aria-label", label);
    b.innerHTML = svg(icon);
    if (withText) b.append(document.createTextNode(label));
    b.addEventListener("click", action);
    parent.append(b);
    this.buttons[name] = b;
    return b;
  }
  divider(parent) {
    parent.append(el2("span", "divider"));
  }
  popup(name, label) {
    const p = el2("div", "editor-popover");
    p.hidden = true;
    p.setAttribute("role", "dialog");
    p.setAttribute("aria-label", label);
    this.popovers[name] = p;
    this.popupLayer.append(p);
    return p;
  }
  buildControls() {
    this.button("select", "Select / move boxes (V)", () => this.setTool("select"));
    this.button("draw", "Draw a box (N)", () => this.setTool("draw"));
    this.button("pan", "Pan canvas (H)", () => this.setTool("pan"));
    this.divider(this.toolbar);
    this.button("undo", "Undo (Ctrl/Cmd+Z)", () => this.undo());
    this.button("redo", "Redo (Ctrl/Cmd+Shift+Z)", () => this.redo());
    this.button("clearBoxes", "Remove all bounding boxes \xB7 Undo to restore", () => this.clearBoxes());
    this.divider(this.toolbar);
    this.button("zoomOut", "Zoom out", () => this.zoomAt(1 / 1.25));
    this.button("zoomIn", "Zoom in", () => this.zoomAt(1.25));
    this.button("fit", "Fit canvas", () => this.resetView());
    this.button("expand", "Expand / close editor (Esc)", () => this.expand());
    this.button("labels", "Hide box labels and text", () => {
      this.labelsHidden = !this.labelsHidden;
      if (this.labelsHidden && this.stage.contains(this.root.getRootNode().activeElement)) this.root.getRootNode().activeElement.blur();
      this.refreshButtons();
    });
    const snapping = el2("div", "snap-controls");
    this.toolbar.append(snapping);
    this.button("snap", "Toggle snapping", () => {
      this.snappingEnabled = !this.snappingEnabled;
      this.refreshButtons();
    }, snapping);
    const options = this.button("snapOptions", "Snapping options", () => this.togglePopover("snapping", options), snapping, "chevron");
    options.classList.add("snap-options");
    options.setAttribute("aria-haspopup", "dialog");
    const settings = this.popup("snapping", "Snapping options");
    for (const [key, label] of [["boxes", "Snap to boxes"], ["guides", "Snap to guides"], ["spacing", "Snap to equal spacing"]]) {
      const row2 = el2("button", "switch-row");
      row2.type = "button";
      row2.setAttribute("role", "switch");
      row2.setAttribute("aria-label", label);
      row2.dataset.setting = key;
      const track = el2("span", "switch-track");
      track.append(el2("span", "switch-thumb"));
      row2.append(el2("span", null, label), track);
      row2.addEventListener("click", () => {
        this.snapSettings[key] = !this.snapSettings[key];
        this.refreshButtons();
      });
      settings.append(row2);
    }
    this.menuWrap = el2("div", "menu-wrap");
    this.toolbar.append(this.menuWrap);
    const menuButton2 = this.button("menu", "File menu", () => this.toggleMenu(), this.menuWrap);
    menuButton2.setAttribute("aria-haspopup", "menu");
    this.menu = el2("div", "file-menu");
    this.menu.hidden = true;
    this.menu.setAttribute("role", "menu");
    this.menuWrap.append(this.menu);
    for (const [name, label, action] of [
      ["upload", "Import caption JSON", () => this.importFile()],
      ["download", "Download caption JSON", () => this.download()],
      ["output", "Output settings", () => this.togglePopover("output", this.buttons.menu)],
      ["trash", "Clear caption", () => this.clearCaption()],
      ["trash", "Clear guides", () => this.guides.clear()]
    ]) {
      const b = el2("button", "menu-item");
      b.type = "button";
      b.innerHTML = svg(name);
      b.append(document.createTextNode(label));
      b.setAttribute("role", "menuitem");
      b.addEventListener("click", () => {
        this.toggleMenu(false);
        action();
      });
      this.menu.append(b);
    }
    const grip = this.button("grip", "Drag taskbar \xB7 double-click to reset", () => {
    }, this.taskbar);
    grip.classList.add("taskbar-grip");
    grip.addEventListener("pointerdown", (e) => this.startTaskbarDrag(e));
    grip.addEventListener("dblclick", () => this.resetTaskbar());
    grip.addEventListener("keydown", (e) => {
      if (e.key === "Home") {
        e.preventDefault();
        this.resetTaskbar();
      } else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        const o = { ...this.taskbarOffsets.get(this.selected) || { x: 0, y: 0 } }, step = e.shiftKey ? 1 : 10;
        o.x += e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0;
        o.y += e.key === "ArrowDown" ? step : e.key === "ArrowUp" ? -step : 0;
        this.taskbarOffsets.set(this.selected, o);
        this.positionTaskbar();
      }
    });
    this.button("resetTaskbar", "Reset taskbar position", () => this.resetTaskbar(), this.taskbar);
    this.divider(this.taskbar);
    this.button("object", "Object region", () => this.chooseType("obj"), this.taskbar);
    this.button("plain", "Text region", () => this.chooseType("text"), this.taskbar);
    const palette = this.button("palette", "Region palette", () => this.togglePopover("regionPalette", palette), this.taskbar);
    const popover = this.popup("regionPalette", "Region palette");
    popover.addEventListener("contextmenu", (event) => event.stopPropagation());
    this.button("lock", "Lock selected regions", () => this.toggleLock(), this.taskbar);
    this.button("cloneBox", "Clone selected bounding boxes", () => this.cloneSelected(), this.taskbar);
    this.button("trash", "Delete selected boxes", () => this.deleteSelected(), this.taskbar);
  }
  serialize() {
    return JSON.stringify(this.state);
  }
  load(value) {
    try {
      this.state = parseState(value);
      this.selection.clear();
      this.selected = null;
      this.past = [];
      this.future = [];
      this.taskbarOffsets.clear();
      this.closePopovers();
      this.render();
    } catch (error) {
      this.notify(error.message, true);
    }
  }
  snapshot() {
    return { state: clone(this.state), scene: clone(this.readScene()) };
  }
  checkpoint() {
    this.past.push(this.snapshot());
    if (this.past.length > 80) this.past.shift();
    this.future = [];
  }
  changed() {
    this.state.revision++;
    this.onChange(this.serialize());
    this.refreshButtons();
  }
  box() {
    return this.state.boxes.find((b) => b.id === this.selected);
  }
  geometryFor(ref) {
    return this.state.boxes.find((b) => b.id === ref.id);
  }
  selectedRegions() {
    return [...this.selection.values()].filter((r) => this.geometryFor(r));
  }
  selectedBoxes() {
    const ids = new Set(this.selectedRegions().map((r) => r.id));
    return this.state.boxes.filter((b) => ids.has(b.id));
  }
  select(id, { toggle = false, preserve = false } = {}) {
    var _a;
    this.closePopovers();
    if (!id) {
      this.selection.clear();
      this.selected = null;
    } else {
      const key = regionKey(id);
      if (toggle && this.selection.has(key)) this.selection.delete(key);
      else {
        if (!toggle && !preserve) this.selection.clear();
        this.selection.set(key, { id });
      }
      this.selected = this.selection.has(key) ? id : ((_a = [...this.selection.values()].at(-1)) == null ? void 0 : _a.id) || null;
    }
    this.render();
  }
  pruneSelection() {
    var _a;
    for (const [key, ref] of this.selection) if (!this.geometryFor(ref)) this.selection.delete(key);
    if (!this.selection.has(regionKey(this.selected))) this.selected = ((_a = [...this.selection.values()].at(-1)) == null ? void 0 : _a.id) || null;
  }
  selectOwners(boxes, primary = this.selected) {
    var _a;
    this.selection.clear();
    for (const b of boxes) this.selection.set(regionKey(b.id), { id: b.id });
    this.selected = boxes.some((b) => b.id === primary) ? primary : ((_a = boxes.at(-1)) == null ? void 0 : _a.id) || null;
  }
  setTool(tool) {
    var _a;
    this.tool = tool;
    this.closePopovers();
    if (tool !== "select" && this.stage.contains(this.root.getRootNode().activeElement)) (_a = this.root.getRootNode().activeElement) == null ? void 0 : _a.blur();
    this.refreshButtons();
  }
  toggleMenu(open = this.menu.hidden) {
    this.menu.hidden = !open;
    this.buttons.menu.setAttribute("aria-expanded", String(open));
    if (open) this.closePopovers();
  }
  togglePopover(name, anchor) {
    var _a;
    const opening = this.openPopover !== name;
    this.closePopovers();
    if (!opening) return;
    if (name === "regionPalette" && !this.box()) return;
    this.toggleMenu(false);
    this.openPopover = name;
    this.popoverAnchor = anchor;
    this.popovers[name].hidden = false;
    (_a = anchor.setAttribute) == null ? void 0 : _a.call(anchor, "aria-expanded", "true");
    if (name === "regionPalette") this.updateRegionPalette();
    this.refreshButtons();
    this.positionPopover();
  }
  closePopovers({ restoreFocus = false } = {}) {
    var _a, _b, _c;
    const anchor = this.popoverAnchor, active2 = this.root.getRootNode().activeElement;
    if (active2 && Object.values(this.popovers).some((p) => p.contains(active2))) (_a = active2.blur) == null ? void 0 : _a.call(active2);
    for (const p of Object.values(this.popovers)) p.hidden = true;
    (_b = anchor == null ? void 0 : anchor.setAttribute) == null ? void 0 : _b.call(anchor, "aria-expanded", "false");
    this.openPopover = null;
    this.popoverAnchor = null;
    if (restoreFocus) (_c = anchor == null ? void 0 : anchor.focus) == null ? void 0 : _c.call(anchor, { preventScroll: true });
  }
  updateRegionPalette() {
    const box = this.box();
    if (!box) return;
    renderPalette(this.popovers.regionPalette, box.palette, 5, (value) => {
      this.checkpoint();
      box.palette = value;
      this.changed();
      this.renderBoxes();
    });
  }
  positionPopover() {
    if (!this.openPopover) return;
    const p = this.popovers[this.openPopover], anchor = this.popoverAnchor.getBoundingClientRect(), v = this.viewport.getBoundingClientRect(), sx = this.viewport.clientWidth / (v.width || 1), sy = this.viewport.clientHeight / (v.height || 1), rect = p.getBoundingClientRect();
    const width = Math.max(1, Math.min(p.classList.contains("wide-popover") ? 310 : 215, this.viewport.clientWidth - 16)), height = Math.min(rect.height * sy || 140, this.viewport.clientHeight - 16);
    p.style.width = `${width}px`;
    p.style.maxHeight = `${this.viewport.clientHeight - 16}px`;
    let top = (anchor.bottom - v.top) * sy + 6;
    if (top + height > this.viewport.clientHeight - 8) top = (anchor.top - v.top) * sy - height - 6;
    p.style.left = `${clamp((anchor.left - v.left) * sx, 8, Math.max(8, this.viewport.clientWidth - width - 8))}px`;
    p.style.top = `${clamp(top, 8, Math.max(8, this.viewport.clientHeight - height - 8))}px`;
  }
  refreshButtons() {
    var _a;
    const box = this.box(), type = (box == null ? void 0 : box.type) || this.defaultType;
    for (const name of ["select", "draw", "pan"]) this.setActive(this.buttons[name], this.tool === name);
    this.setActive(this.buttons.object, type === "obj");
    this.setActive(this.buttons.plain, type === "text");
    this.setActive(this.buttons.lock, !!(box == null ? void 0 : box.locked));
    this.setActive(this.buttons.palette, this.openPopover === "regionPalette" || !!(box == null ? void 0 : box.palette.length));
    for (const name of ["object", "plain", "palette", "lock", "cloneBox"]) this.buttons[name].disabled = !box;
    this.buttons.trash.disabled = !this.selectedBoxes().some((region) => !region.locked);
    this.buttons.clearBoxes.disabled = !this.state.boxes.length;
    this.buttons.undo.disabled = !this.past.length;
    this.buttons.redo.disabled = !this.future.length;
    this.setActive(this.buttons.snap, this.snappingEnabled);
    this.buttons.snapOptions.setAttribute("aria-expanded", String(this.openPopover === "snapping"));
    for (const row2 of this.popovers.snapping.querySelectorAll('[role="switch"]')) row2.setAttribute("aria-checked", String(!!this.snapSettings[row2.dataset.setting]));
    this.setActive(this.buttons.labels, this.labelsHidden);
    this.buttons.labels.title = this.labelsHidden ? "Show box labels and text" : "Hide box labels and text";
    this.buttons.labels.setAttribute("aria-label", this.buttons.labels.title);
    this.stage.classList.toggle("draw", this.tool === "draw");
    this.stage.classList.toggle("pan", this.tool === "pan");
    this.viewport.classList.toggle("pan", this.tool === "pan");
    this.updateInteractionVisibility();
    (_a = this.updatePromptControls) == null ? void 0 : _a.call(this);
  }
  setActive(button, active2) {
    if (!button) return;
    button.classList.toggle("active", active2);
    button.setAttribute("aria-pressed", String(active2));
  }
  setControlHeld(held) {
    if (this.controlHeld === held) return;
    this.controlHeld = held;
    this.updateInteractionVisibility();
  }
  controlHidesOverlays() {
    return this.controlHeld && this.selection.size > 0;
  }
  updateInteractionVisibility() {
    var _a, _b;
    const adjusting = !((_a = this.drag) == null ? void 0 : _a.pending) && ["move", "resize"].includes((_b = this.drag) == null ? void 0 : _b.kind);
    const temporarilyHidden = this.controlHidesOverlays();
    this.stage.classList.toggle("labels-hidden", this.labelsHidden);
    this.stage.classList.toggle("control-overlays-hidden", temporarilyHidden);
    for (const field of this.stage.querySelectorAll("textarea,input")) {
      field.readOnly = this.tool !== "select";
      field.tabIndex = this.tool === "select" && !this.labelsHidden && !temporarilyHidden ? 0 : -1;
    }
    for (const node of this.layer.children) {
      const selected = this.selection.has(regionKey(node.dataset.id));
      node.classList.toggle("adjusting", adjusting && selected);
      const labelsHidden = this.labelsHidden || adjusting && selected;
      node.querySelector(".body").hidden = labelsHidden;
      node.querySelector(".tag").hidden = labelsHidden || temporarilyHidden;
      for (const handle of node.querySelectorAll(".handle")) handle.hidden = adjusting;
    }
    this.positionTaskbar();
  }
  fieldsFor(box) {
    return box.type === "text" ? [["text", "Text to render verbatim"], ["desc", "Region description"]] : [["desc", "Region description"]];
  }
  input(box, key, label) {
    const field = el2("textarea");
    field.value = box[key] || "";
    field.placeholder = label;
    field.setAttribute("aria-label", label);
    field.dataset.key = key;
    field.dataset.boxId = box.id;
    let started = false;
    field.addEventListener("focus", () => {
      started = false;
    });
    field.addEventListener("input", () => {
      if (!started) {
        this.checkpoint();
        started = true;
      }
      box[key] = field.value;
      for (const other of this.root.querySelectorAll("[data-key]")) if (other !== field && other.dataset.boxId === box.id && other.dataset.key === key) other.value = field.value;
      this.changed();
    });
    return field;
  }
  renderBoxes() {
    this.layer.replaceChildren();
    this.empty.hidden = this.hasBackground || this.state.boxes.length > 0;
    const appearance = this.state.appearance;
    const nearby = [];
    for (let index = this.state.boxes.length - 1; index >= 0; index--) {
      const box = this.state.boxes[index], primary = box.id === this.selected, selected = this.selection.has(regionKey(box.id));
      const node = el2("div", `box${primary ? " selected" : selected ? " multi-selected" : ""}${box.nobbox ? " unplaced" : ""}`);
      node.dataset.id = box.id;
      node.dataset.part = "target";
      node.style.setProperty("--box", box.palette[0] || COLORS[index % COLORS.length]);
      node.style.setProperty("--box-opacity", `${appearance.boxOpacity}%`);
      node.style.setProperty("--label-size", `${appearance.textSize}px`);
      node.style.setProperty("--label-shadow", appearance.textOutline ? "0 1px 3px #000" : "none");
      this.position(node, box);
      const tag = el2("div", "tag"), name = `${box.type === "text" ? "Text" : "Object"}${box.nobbox ? " \xB7 unplaced" : ""}${box.locked ? " \xB7 locked" : ""}`;
      tag.title = name;
      tag.setAttribute("aria-label", name);
      const icon = el2("span", "option-icon");
      icon.innerHTML = svg(box.type === "text" ? "plain" : "object");
      tag.append(icon);
      if (box.locked) {
        const lock = el2("span", "option-icon");
        lock.innerHTML = svg("lock");
        tag.append(lock);
      }
      node.append(tag);
      const body = el2("div", "body");
      if (primary) for (const [key, label] of this.fieldsFor(box)) body.append(this.input(box, key, label));
      else {
        if (appearance.avoidOverlap) {
          const overlap = nearby.filter((other) => Math.abs(other.x - box.x) < 0.15 && Math.abs(other.y - box.y) < 0.08).length;
          body.style.top = `${22 + Math.min(overlap, 4) * (Number(appearance.textSize) + 3)}px`;
        }
        body.append(el2("p", null, (box.type === "text" ? box.text : box.desc) || box.desc || "Click to edit"));
      }
      nearby.push(box);
      node.append(body);
      if (primary && !box.locked) for (const handle of ["nw", "n", "ne", "e", "se", "s", "sw", "w"]) {
        const h = el2("div", "handle");
        h.dataset.h = handle;
        h.style.cursor = `${handle}-resize`;
        node.append(h);
      }
      this.layer.append(node);
    }
    this.updateInteractionVisibility();
  }
  position(n, g) {
    Object.assign(n.style, { left: `${g.x * 100}%`, top: `${g.y * 100}%`, width: `${g.w * 100}%`, height: `${g.h * 100}%` });
  }
  renderInspector() {
    this.inspector.replaceChildren();
    const box = this.box(), head = el2("div", "inspector-head");
    this.inspector.append(head);
    const typeGroup = el2("div", "region-types");
    typeGroup.setAttribute("role", "radiogroup");
    typeGroup.setAttribute("aria-label", box ? "Region type" : "New region type");
    for (const [kind, label, icon] of [["obj", "Object", "object"], ["text", "Text", "plain"]]) {
      const option = el2("label", "icon region-type");
      option.title = label;
      option.innerHTML = svg(icon);
      const input = el2("input");
      input.type = "radio";
      input.name = "fontbox-region-type";
      input.value = kind;
      input.checked = ((box == null ? void 0 : box.type) || this.defaultType) === kind;
      input.setAttribute("aria-label", label);
      input.addEventListener("change", () => {
        var _a;
        this.chooseType(kind, { focusText: false });
        (_a = this.inspector.querySelector(`.region-type input[value="${kind}"]`)) == null ? void 0 : _a.focus({ preventScroll: true });
      });
      option.prepend(input);
      typeGroup.append(option);
    }
    head.append(typeGroup);
    if (!box) {
      this.inspector.append(el2("span", "hint", "Drag to draw \xB7 V to select \xB7 Shift-drag to marquee select"));
      return;
    }
    const fields = el2("div", "fields");
    for (const [key, label] of this.fieldsFor(box)) {
      const wrapper = el2("label", "field");
      wrapper.title = label;
      const input = this.input(box, key, label);
      input.rows = 1;
      wrapper.append(input);
      fields.append(wrapper);
    }
    head.append(fields);
    const coords = el2("div", "coordinates");
    for (const [label, w, h] of [["px", this.width, this.height], ["0\u20131000", 1e3, 1e3]]) {
      const line = el2("label", "coord-field", label), input = el2("input");
      input.value = box.nobbox ? "" : edges(box, w, h).join(", ");
      input.placeholder = "unplaced";
      input.title = "Top, left, bottom, right";
      input.setAttribute("aria-label", `Region bounds (${label})`);
      input.disabled = box.locked;
      input.addEventListener("change", () => {
        try {
          const raw = input.value.trim();
          const next = raw ? fromEdges(raw.split(/[,\s]+/).map(Number), w, h) : null;
          this.checkpoint();
          if (next) Object.assign(box, next);
          box.nobbox = !next;
          this.changed();
          this.render();
        } catch (error) {
          this.notify(error.message, true);
        }
      });
      line.append(input);
      coords.append(line);
    }
    this.inspector.append(coords);
  }
  render() {
    this.pruneSelection();
    this.fit();
    this.renderBoxes();
    this.renderInspector();
    this.refreshButtons();
  }
  chooseType(type, { focusText = true } = {}) {
    if (!this.box()) {
      this.defaultType = type;
      this.renderInspector();
      return;
    }
    this.checkpoint();
    for (const box of this.selectedBoxes()) box.type = type;
    this.changed();
    this.render();
    if (focusText) this.focusText();
  }
  focusText(key) {
    var _a;
    if (this.tool !== "select") return;
    const selector = key ? `textarea[data-key="${key}"]` : "textarea";
    const field = !this.labelsHidden && this.root.querySelector(`.box.selected ${selector}`);
    if (field && field.getBoundingClientRect().height > 20) field.focus({ preventScroll: true });
    else (_a = this.inspector.querySelector(selector)) == null ? void 0 : _a.focus({ preventScroll: true });
  }
  hits(point) {
    return regions(this.state.boxes).filter(({ g }) => point.x >= g.x && point.x <= g.x + g.w && point.y >= g.y && point.y <= g.y + g.h);
  }
  point(e, constrain = true) {
    const r = this.stage.getBoundingClientRect(), x = (e.clientX - r.left) / (r.width || 1), y = (e.clientY - r.top) / (r.height || 1);
    return { x: constrain ? clamp(x) : x, y: constrain ? clamp(y) : y };
  }
  localPoint(e) {
    const r = this.viewport.getBoundingClientRect();
    return { x: (e.clientX - r.left) * this.viewport.clientWidth / (r.width || 1), y: (e.clientY - r.top) * this.viewport.clientHeight / (r.height || 1) };
  }
  pointerDown(e) {
    var _a, _b, _c, _d;
    if (this.taskbar.contains(e.target) || this.popupLayer.contains(e.target)) return;
    const raw = this.point(e, false), inImage = raw.x >= 0 && raw.x <= 1 && raw.y >= 0 && raw.y <= 1, inStage = this.stage.contains(e.target) || !!e.target.closest(".guide");
    const outer = e.target.closest(".box"), id = outer == null ? void 0 : outer.dataset.id, key = regionKey(id), handle = (_a = e.target.closest(".handle")) == null ? void 0 : _a.dataset.h;
    const marquee = e.button === 0 && this.tool === "select" && e.shiftKey && !handle && inImage && inStage;
    if (!marquee && this.guides.pointerDown(e)) return;
    if (e.button === 0 && e.altKey && inImage) {
      e.preventDefault();
      const hits = this.hits(raw);
      if (!hits.length) return;
      const hovered = (_b = e.target.closest(".box")) == null ? void 0 : _b.dataset.id;
      const source = (_c = hits.find((hit) => hit.id === hovered)) != null ? _c : hits[0];
      const next = hits[(hits.findIndex((hit) => hit.id === this.selected) + 1) % hits.length];
      this.drag = { kind: "alt-region", id: source.id, cycleTo: next.id, start: raw, pointerId: e.pointerId };
      this.stage.focus({ preventScroll: true });
      this.viewport.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button === 1 || e.button === 0 && this.tool === "pan") {
      e.preventDefault();
      this.closePopovers();
      this.drag = { kind: "pan", start: this.localPoint(e), before: { ...this.view }, pointerId: e.pointerId };
      this.viewport.setPointerCapture(e.pointerId);
      this.viewport.classList.add("panning");
      return;
    }
    if (e.button !== 0) return;
    this.closePopovers();
    this.toggleMenu(false);
    if (inImage && inStage && !handle && (marquee || this.tool === "draw" || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      const kind = marquee ? "marquee" : this.tool === "draw" ? "draw" : "modifier-draw";
      this.stage.focus({ preventScroll: true });
      this.drag = { kind, start: raw, id, pointerId: e.pointerId };
      if (!marquee) this.drag.targets = this.collectSnapTargets();
      this.draft = el2("div", marquee ? "draft marquee" : "draft");
      this.stage.append(this.draft);
      this.position(this.draft, { ...raw, w: 0, h: 0 });
      this.viewport.setPointerCapture(e.pointerId);
      return;
    }
    if (!outer) {
      this.stage.focus({ preventScroll: true });
      this.select(null);
      return;
    }
    if (isTextField(e.target) && this.selection.has(key)) return;
    const already = this.selection.has(key);
    e.preventDefault();
    this.stage.focus({ preventScroll: true });
    this.select(id, { preserve: already });
    if (!((_d = this.box()) == null ? void 0 : _d.locked)) {
      const refs = this.selectedRegions().filter((ref) => !this.geometryFor(ref).locked).sort((a, b) => a.id === id ? -1 : b.id === id ? 1 : 0);
      const before = refs.map((ref) => ({ ...geometry(this.geometryFor(ref)), ...ref }));
      this.drag = { kind: handle ? "resize" : "move", handle, start: raw, refs, before, pointerId: e.pointerId, pending: true };
      this.drag.targets = this.collectSnapTargets(new Set(refs.map((ref) => regionKey(ref.id))));
      this.updateInteractionVisibility();
      this.viewport.setPointerCapture(e.pointerId);
    }
  }
  collectSnapTargets(excluded = /* @__PURE__ */ new Set()) {
    const { gridSnap, gridSize } = this.state.appearance;
    return targetsFor(
      regions(this.state.boxes),
      excluded,
      this.state.guides,
      { ...this.snapSettings, gridSize: gridSnap ? gridSize : 0 }
    );
  }
  startDuplicateMove(drag) {
    const source = this.geometryFor(drag);
    if (!source) return false;
    this.checkpoint();
    const [copy] = this.insertCopies([source], 0);
    drag.kind = "move";
    drag.refs = [{ id: copy.id }];
    drag.before = [geometry(copy)];
    const excluded = /* @__PURE__ */ new Set([regionKey(source.id), regionKey(copy.id)]);
    drag.targets = this.collectSnapTargets(excluded);
    return true;
  }
  pointerMove(e) {
    var _a;
    if (!this.drag) return;
    const drag = this.drag;
    if (drag.kind === "guide") {
      this.guides.move(e);
      return;
    }
    if (drag.kind === "taskbar") {
      const p = this.localPoint(e);
      this.taskbarOffsets.set(drag.id, { x: drag.effective.x + p.x - drag.start.x, y: drag.effective.y + p.y - drag.start.y });
      this.positionTaskbar();
      return;
    }
    if (drag.kind === "pan") {
      const p = this.localPoint(e);
      this.view.panX = drag.before.panX + p.x - drag.start.x;
      this.view.panY = drag.before.panY + p.y - drag.start.y;
      this.applyView();
      return;
    }
    const rect = this.stage.getBoundingClientRect(), screen = { x: rect.width, y: rect.height };
    const point = this.point(e, false);
    const dx = point.x - drag.start.x, dy = point.y - drag.start.y;
    drag.travel = Math.max((_a = drag.travel) != null ? _a : 0, Math.hypot(dx * screen.x, dy * screen.y));
    if (["draw", "modifier-draw", "marquee"].includes(drag.kind)) {
      const end = { x: clamp(point.x), y: clamp(point.y) };
      let start = drag.start, finish = end;
      if (this.snappingEnabled && drag.targets) {
        const first = snapPoint(start, drag.targets, screen), last = snapPoint(end, drag.targets, screen);
        start = first.point;
        finish = last.point;
        this.snapIndicators = last.snaps;
      } else this.snapIndicators = [];
      drag.box = { x: Math.min(finish.x, start.x), y: Math.min(finish.y, start.y), w: Math.abs(finish.x - start.x), h: Math.abs(finish.y - start.y) };
      this.position(this.draft, drag.box);
      this.guides.render();
      return;
    }
    if (drag.kind === "alt-region") {
      if (drag.travel < DRAG_THRESHOLD || !this.startDuplicateMove(drag)) return;
    }
    if (drag.pending) {
      if (drag.travel < DRAG_THRESHOLD) return;
      this.checkpoint();
      drag.pending = false;
    }
    const targets = !this.snappingEnabled || drag.kind === "move" && e.shiftKey ? NO_SNAPS : drag.targets;
    const result = drag.kind === "move" ? moveGroup(drag.before, dx, dy, targets, screen) : resizeGroup(drag.before, drag.handle, dx, dy, e.shiftKey, targets, screen, { w: 1 / this.width, h: 1 / this.height });
    for (let index = 0; index < drag.refs.length; index++) {
      const box = this.geometryFor(drag.refs[index]), next = result.geometries[index], before = drag.before[index];
      if (next.x !== before.x || next.y !== before.y || next.w !== before.w || next.h !== before.h) {
        Object.assign(box, { x: next.x, y: next.y, w: next.w, h: next.h, nobbox: false });
      }
    }
    this.snapIndicators = result.snaps;
    this.renderBoxes();
    this.guides.render();
  }
  pointerUp(e) {
    var _a;
    if (!this.drag) return;
    this.pointerMove(e);
    const drag = this.drag;
    this.drag = null;
    if (this.viewport.hasPointerCapture(e.pointerId)) this.viewport.releasePointerCapture(e.pointerId);
    this.viewport.classList.remove("panning");
    this.taskbar.classList.remove("dragging");
    this.snapIndicators = [];
    (_a = this.draft) == null ? void 0 : _a.remove();
    this.draft = null;
    if (drag.kind === "pan" || drag.kind === "taskbar") {
      this.guides.render();
      return;
    }
    if (drag.kind === "alt-region") {
      this.select(drag.cycleTo);
      return;
    }
    if (drag.pending) {
      this.render();
      return;
    }
    if (drag.kind === "guide" && drag.remove) this.state.guides = this.state.guides.filter((guide) => guide.id !== drag.id);
    if (drag.kind === "marquee") {
      if (drag.travel < DRAG_THRESHOLD) {
        if (drag.id) this.select(drag.id, { toggle: true });
        else this.render();
        return;
      }
      const { x, y, w, h } = drag.box;
      this.selectOwners(this.state.boxes.filter((box) => box.x < x + w && box.x + box.w > x && box.y < y + h && box.y + box.h > y));
      this.render();
      return;
    }
    if (drag.kind === "draw" || drag.kind === "modifier-draw") {
      const box = drag.box;
      if (drag.travel < DRAG_THRESHOLD || box.w * this.stage.clientWidth < 4 || box.h * this.stage.clientHeight < 4) {
        if (drag.kind === "modifier-draw" && drag.id) this.select(drag.id, { toggle: true });
        else this.guides.render();
        return;
      }
      this.checkpoint();
      const region = cleanBox({ ...box, type: this.defaultType, id: uid() });
      this.state.boxes.unshift(region);
      this.selectOwners([region], region.id);
    }
    this.changed();
    this.render();
  }
  cancelDrag() {
    var _a;
    if (!this.drag) return;
    const d = this.drag;
    if (d.kind === "pan") this.view = d.before;
    else if (d.kind === "taskbar") {
      if (d.before) this.taskbarOffsets.set(d.id, d.before);
      else this.taskbarOffsets.delete(d.id);
    } else if (!d.pending && ["guide", "move", "resize"].includes(d.kind)) {
      const before = this.past.pop();
      if (before) this.state = before.state;
    }
    this.drag = null;
    this.snapIndicators = [];
    if (d.pointerId != null && this.viewport.hasPointerCapture(d.pointerId)) this.viewport.releasePointerCapture(d.pointerId);
    (_a = this.draft) == null ? void 0 : _a.remove();
    this.draft = null;
    this.viewport.classList.remove("panning");
    this.taskbar.classList.remove("dragging");
    this.render();
  }
  deleteSelected() {
    if (this.drag) this.cancelDrag();
    const ids = new Set(this.selectedBoxes().filter((box) => !box.locked).map((box) => box.id));
    if (!ids.size) return;
    this.checkpoint();
    this.state.boxes = this.state.boxes.filter((box) => !ids.has(box.id));
    this.selection.clear();
    this.selected = null;
    this.closePopovers();
    this.changed();
    this.render();
  }
  clearBoxes() {
    if (this.drag) this.cancelDrag();
    if (!this.state.boxes.length) return;
    this.checkpoint();
    this.state.boxes = [];
    this.selection.clear();
    this.selected = null;
    this.closePopovers();
    this.changed();
    this.render();
  }
  clearCaption() {
    this.checkpoint();
    this.state.boxes = [];
    this.state.style_palette = [];
    this.writeScene({ background: "", high_level_description: "", aesthetics: "", lighting: "", medium: "", style: { style: "none" } });
    this.selectOwners([]);
    this.changed();
    this.render();
  }
  toggleLock(boxes = this.selectedBoxes()) {
    if (!boxes.length) return;
    this.checkpoint();
    const locked = !boxes.every((box) => box.locked);
    for (const box of boxes) box.locked = locked;
    this.changed();
    this.render();
  }
  insertCopies(regionsToCopy, offset) {
    const copies = regionsToCopy.map((box) => ({
      ...clone(box),
      id: uid(),
      locked: false,
      nobbox: false,
      x: clamp(box.x + offset, 0, 1 - box.w),
      y: clamp(box.y + offset, 0, 1 - box.h)
    }));
    this.state.boxes.unshift(...copies);
    this.selectOwners(copies, copies[0].id);
    this.tool = "select";
    this.closePopovers();
    return copies;
  }
  addCopies(regionsToCopy) {
    if (!regionsToCopy.length) return;
    this.checkpoint();
    this.insertCopies(regionsToCopy, 0.02);
    this.changed();
    this.render();
  }
  cloneSelected() {
    if (this.drag) this.cancelDrag();
    this.addCopies(this.selectedBoxes());
  }
  restore(snapshot) {
    const revision = this.state.revision;
    this.state = snapshot.state;
    this.state.revision = revision;
    const currentScene = this.readScene();
    if (JSON.stringify(currentScene) !== JSON.stringify(snapshot.scene)) this.writeScene(snapshot.scene);
    this.selection.clear();
    this.selected = null;
    this.closePopovers();
    this.changed();
    this.render();
  }
  undo() {
    if (!this.past.length) return;
    this.future.push(this.snapshot());
    this.restore(this.past.pop());
  }
  redo() {
    if (!this.future.length) return;
    this.past.push(this.snapshot());
    this.restore(this.future.pop());
  }
  openLayers(event) {
    if (isTextField(event.target) || this.popupLayer.contains(event.target) || this.taskbar.contains(event.target)) return;
    event.preventDefault();
    const x = event.clientX, y = event.clientY;
    this.togglePopover("layers", { getBoundingClientRect: () => ({ left: x, top: y, bottom: y }) });
    if (this.openPopover === "layers") {
      this.renderLayers();
      this.positionPopover();
    }
  }
  renderLayers() {
    const panel2 = this.popovers.layers;
    panel2.replaceChildren();
    if (!this.state.boxes.length) {
      panel2.append(el2("p", "hint", "Draw or import regions to arrange their layers."));
      return;
    }
    this.state.boxes.forEach((box, index) => {
      const row2 = el2("div", "layer-row");
      row2.draggable = true;
      const name = (box.type === "text" ? box.text : box.desc) || box.desc || (box.type === "text" ? "Text" : "Object");
      const action = (label, callback) => {
        const button = el2("button", "menu-item", label);
        button.type = "button";
        button.addEventListener("click", callback);
        return button;
      };
      const choose = action(name, () => {
        this.setTool("select");
        this.select(box.id);
      });
      choose.title = name;
      row2.append(
        choose,
        action(box.locked ? "Unlock" : "Lock", () => {
          this.toggleLock([box]);
          this.renderLayers();
        }),
        action("Duplicate", () => this.addCopies([box]))
      );
      const remove = action("Delete", () => {
        this.selectOwners([box]);
        this.deleteSelected();
        this.renderLayers();
      });
      remove.disabled = box.locked;
      row2.append(remove);
      row2.addEventListener("dragstart", (event) => {
        this.draggedLayer = box.id;
        event.dataTransfer.setData("text/plain", box.id);
      });
      row2.addEventListener("dragend", () => {
        this.draggedLayer = null;
      });
      row2.addEventListener("dragover", (event) => {
        if (this.draggedLayer) event.preventDefault();
      });
      row2.addEventListener("drop", (event) => {
        event.preventDefault();
        this.reorderLayer(this.draggedLayer, index);
        this.draggedLayer = null;
      });
      const up = action("\u2191", () => this.reorderLayer(box.id, index - 1));
      up.setAttribute("aria-label", `Bring ${name} forward`);
      up.disabled = index === 0;
      const down = action("\u2193", () => this.reorderLayer(box.id, index + 1));
      down.setAttribute("aria-label", `Send ${name} backward`);
      down.disabled = index === this.state.boxes.length - 1;
      row2.append(up, down);
      panel2.append(row2);
    });
  }
  reorderLayer(id, target) {
    const index = this.state.boxes.findIndex((box2) => box2.id === id);
    if (index < 0 || index === target || target < 0 || target >= this.state.boxes.length) return;
    this.checkpoint();
    const [box] = this.state.boxes.splice(index, 1);
    this.state.boxes.splice(target, 0, box);
    this.changed();
    this.render();
    this.renderLayers();
  }
  nudge(direction, pixels) {
    const boxes = this.selectedBoxes().filter((box) => !box.locked);
    if (this.drag || !boxes.length) return false;
    const [x, y] = direction;
    const { geometries } = moveGroup(boxes, x * pixels / this.width, y * pixels / this.height, NO_SNAPS, { x: 1, y: 1 });
    if (!geometries.some((box, index) => box.x !== boxes[index].x || box.y !== boxes[index].y)) return true;
    this.checkpoint();
    boxes.forEach((box, index) => Object.assign(box, { x: geometries[index].x, y: geometries[index].y, nobbox: false }));
    this.changed();
    this.render();
    return true;
  }
  keyDown(e) {
    e.stopPropagation();
    if (e.key === "Escape") {
      if (this.drag) this.cancelDrag();
      else if (this.openPopover) this.closePopovers({ restoreFocus: true });
      else if (!this.menu.hidden) this.toggleMenu(false);
      else if (this.modal) this.expand();
      else this.select(null);
      e.preventDefault();
      return;
    }
    if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (key === "z") {
        e.preventDefault();
        e.shiftKey ? this.redo() : this.undo();
      }
      if (key === "c" && this.selection.size) {
        e.preventDefault();
        copiedRegions = clone(this.selectedBoxes());
      }
      if (key === "v" && copiedRegions.length) {
        e.preventDefault();
        this.addCopies(copiedRegions);
      }
      if (key === "d" && this.selection.size) {
        e.preventDefault();
        this.cloneSelected();
      }
      return;
    }
    if (!e.altKey && NUDGE[e.key] && this.nudge(NUDGE[e.key], e.shiftKey ? 10 : 1)) {
      e.preventDefault();
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      this.deleteSelected();
    } else if (key === "v") this.setTool("select");
    else if (key === "n") this.setTool("draw");
    else if (key === "h") this.setTool("pan");
  }
  fit() {
    var _a;
    const referenceSize = (_a = this.referenceBackground) == null ? void 0 : _a.size;
    const [width, height] = referenceSize != null ? referenceSize : this.dimensions();
    this.width = Math.max(1, Number(width) || 1024);
    this.height = Math.max(1, Number(height) || 1024);
    const scale = Math.min(
      Math.max(1, this.viewport.clientWidth - 24) / this.width,
      Math.max(1, this.viewport.clientHeight - 24) / this.height,
      referenceSize ? 1 : Infinity
    );
    this.stage.style.width = `${this.width * scale}px`;
    this.stage.style.height = `${this.height * scale}px`;
    this.applyView();
  }
  refreshDimensions() {
    var _a;
    const width = this.width, height = this.height;
    this.fit();
    if (this.width !== width || this.height !== height) {
      this.renderInspector();
      (_a = this.updatePromptControls) == null ? void 0 : _a.call(this);
    }
  }
  applyView() {
    var _a;
    this.stage.style.transform = `translate(-50%, -50%) translate(${this.view.panX}px, ${this.view.panY}px) scale(${this.view.zoom})`;
    this.positionTaskbar();
    this.positionPopover();
    (_a = this.guides) == null ? void 0 : _a.render();
    drawCompositionGuide(this);
  }
  resetView() {
    this.view = { zoom: 1, panX: 0, panY: 0 };
    this.fit();
  }
  zoomAt(factor, event) {
    const p = event ? this.localPoint(event) : { x: this.viewport.clientWidth / 2, y: this.viewport.clientHeight / 2 }, old = this.view.zoom, next = clamp(old * factor, 0.25, 8), ratio = next / old;
    this.view.panX = p.x - this.viewport.clientWidth / 2 - (p.x - this.viewport.clientWidth / 2 - this.view.panX) * ratio;
    this.view.panY = p.y - this.viewport.clientHeight / 2 - (p.y - this.viewport.clientHeight / 2 - this.view.panY) * ratio;
    this.view.zoom = next;
    this.applyView();
  }
  selectionBounds() {
    const gs = this.selectedRegions().map((r) => this.geometryFor(r));
    if (!gs.length) return null;
    const x = Math.min(...gs.map((b) => b.x)), y = Math.min(...gs.map((b) => b.y));
    return { x, y, w: Math.max(...gs.map((b) => b.x + b.w)) - x, h: Math.max(...gs.map((b) => b.y + b.h)) - y };
  }
  positionTaskbar() {
    var _a, _b;
    const b = this.selectionBounds();
    if (!b || this.controlHidesOverlays() || !((_a = this.drag) == null ? void 0 : _a.pending) && ["move", "resize", "marquee"].includes((_b = this.drag) == null ? void 0 : _b.kind)) {
      this.taskbar.hidden = true;
      return;
    }
    const v = this.viewport.getBoundingClientRect(), s = this.stage.getBoundingClientRect(), w = this.viewport.clientWidth, h = this.viewport.clientHeight;
    if (!v.width || !v.height) {
      this.taskbar.hidden = true;
      return;
    }
    const sx = w / v.width, sy = h / v.height, left = (s.left + b.x * s.width - v.left) * sx, top = (s.top + b.y * s.height - v.top) * sy, bounds2 = { left, top, right: left + b.w * s.width * sx, bottom: top + b.h * s.height * sy };
    this.taskbar.hidden = false;
    const r = this.taskbar.getBoundingClientRect(), position = placeTaskbar(bounds2, w, h, r.width * sx || 300, r.height * sy || 38);
    this.taskbar.hidden = !position.visible;
    if (position.visible) {
      this.taskbarAnchor = position;
      const o = this.taskbarOffsets.get(this.selected) || { x: 0, y: 0 };
      this.taskbar.style.left = `${clamp(position.left + o.x, 8, Math.max(8, w - r.width * sx - 8))}px`;
      this.taskbar.style.top = `${clamp(position.top + o.y, 8, Math.max(8, h - r.height * sy - 8))}px`;
      this.taskbar.dataset.side = position.side;
      this.buttons.resetTaskbar.disabled = !this.taskbarOffsets.has(this.selected);
    }
  }
  startTaskbarDrag(e) {
    if (e.button !== 0 || !this.box()) return;
    e.preventDefault();
    e.stopPropagation();
    this.closePopovers();
    const a = this.taskbarAnchor || { left: 0, top: 0 };
    this.drag = { kind: "taskbar", id: this.selected, start: this.localPoint(e), before: this.taskbarOffsets.has(this.selected) ? { ...this.taskbarOffsets.get(this.selected) } : null, effective: { x: parseFloat(this.taskbar.style.left) - a.left, y: parseFloat(this.taskbar.style.top) - a.top }, pointerId: e.pointerId };
    this.viewport.setPointerCapture(e.pointerId);
    this.taskbar.classList.add("dragging");
  }
  resetTaskbar() {
    if (this.selected) this.taskbarOffsets.delete(this.selected);
    this.positionTaskbar();
    this.positionPopover();
  }
  notify(text, error = false) {
    clearTimeout(this.noticeTimer);
    this.message.textContent = text;
    this.message.classList.toggle("error", error);
    this.message.hidden = false;
    this.noticeTimer = setTimeout(() => {
      this.message.hidden = true;
    }, error ? 6e3 : 2400);
  }
  captionData() {
    return buildCaption(this.state, this.readScene(), this.width, this.height);
  }
  caption() {
    return formatCaption(this.captionData(), this.state.format);
  }
  applyCaption(raw, { insert = false, wired = false } = {}) {
    const caption = readCaption(raw), absolute = !wired && this.state.coordinates === "absolute";
    const result = captionLayout(caption, absolute ? this.width : 1e3, absolute ? this.height : 1e3, wired ? "yx" : this.state.order);
    if (!wired) this.checkpoint();
    if (insert) this.state.boxes.unshift(...result.boxes);
    else {
      this.state.boxes = result.boxes;
      this.state.style_palette = result.style_palette;
      this.writeScene(result.scene);
    }
    this.selectOwners(insert ? result.boxes : []);
    this.changed();
    this.render();
    return result.boxes.length;
  }
  download() {
    const blob = new Blob([this.caption()], { type: "application/json" }), url = URL.createObjectURL(blob), a = el2("a");
    a.href = url;
    a.download = "fontbox-ideogram-4.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1e3);
  }
  importFile() {
    const f = el2("input");
    f.type = "file";
    f.accept = ".json,application/json";
    f.addEventListener("change", async () => {
      if (!f.files[0]) return;
      try {
        const count = this.applyCaption(await f.files[0].text());
        this.notify(`Imported ${count} regions`);
      } catch (error) {
        this.notify(error.message, true);
      }
    });
    f.click();
  }
  expand() {
    this.closePopovers();
    if (this.modal) {
      this.shadow.append(this.root);
      this.portal.remove();
      this.modal = null;
      this.portal = null;
    } else {
      this.portal = el2("div");
      document.body.append(this.portal);
      const shadow = this.portal.attachShadow({ mode: "open" }), style = el2("style");
      style.textContent = EDITOR_STYLES;
      this.modal = el2("div", "modal");
      this.modal.setAttribute("role", "dialog");
      this.modal.setAttribute("aria-label", "FontBox");
      shadow.append(style, this.modal);
      this.modal.append(this.root);
    }
    requestAnimationFrame(() => {
      if (!this.destroyed) this.fit();
    });
  }
  refreshBackground() {
    var _a, _b;
    const url = ((_a = this.overrideBackground) == null ? void 0 : _a.url) || ((_b = this.referenceBackground) == null ? void 0 : _b.url);
    if (url && this.background.getAttribute("src") !== url) this.background.src = url;
    if (!url) this.background.removeAttribute("src");
    this.hasBackground = !!url;
    this.background.hidden = !this.hasBackground;
    this.empty.hidden = this.hasBackground || this.state.boxes.length > 0;
    this.refreshDimensions();
  }
  async setBackground(url, { override = false, size = null } = {}) {
    var _a;
    const layer = override ? "overrideBackground" : "referenceBackground";
    const previous = this[layer];
    const frame = { url: override && url ? previous == null ? void 0 : previous.url : null, size };
    this[layer] = frame;
    if (!override || !url) this.refreshBackground();
    if (!url) return true;
    const image = await new Promise((resolve) => {
      const probe = new Image();
      probe.onload = () => resolve(probe.naturalWidth > 0 && probe.naturalHeight > 0 ? probe : null);
      probe.onerror = () => resolve(null);
      probe.src = url;
    });
    if (this.destroyed || this[layer] !== frame) return false;
    frame.url = (_a = image == null ? void 0 : image.src) != null ? _a : null;
    if (!override && !frame.size && image) frame.size = [image.naturalWidth, image.naturalHeight];
    this.refreshBackground();
    if (!image) this.notify("Background preview could not load.", true);
    return !!image;
  }
  sync(output) {
    var _a, _b, _c, _d;
    if ((_a = output.fontbox_notice) == null ? void 0 : _a[0]) this.notify(output.fontbox_notice[0], true);
    if (((_b = output.fontbox_revision) == null ? void 0 : _b[0]) === this.state.revision) {
      const caption = (_c = output.fontbox_caption) == null ? void 0 : _c[0], boxes = (_d = output.fontbox_boxes) == null ? void 0 : _d[0];
      if (caption) this.applyCaption(caption, { wired: true });
      else if (boxes) {
        this.state.boxes = parseState({ boxes: JSON.parse(boxes) }).boxes;
        this.changed();
      }
    }
    this.render();
  }
  destroy() {
    var _a;
    this.destroyed = true;
    for (const type of ["keydown", "keyup"]) this.window.removeEventListener(type, this.controlKey, true);
    this.window.removeEventListener("blur", this.releaseControl);
    clearTimeout(this.noticeTimer);
    document.removeEventListener("pointerdown", this.documentPointer, true);
    this.observer.disconnect();
    this.taskbarObserver.disconnect();
    (_a = this.portal) == null ? void 0 : _a.remove();
    this.host.remove();
  }
};

// frontend/background.js
function parseImageSelection(value, defaultType = "input") {
  if (value && typeof value === "object") {
    const filename = value.filename || value.name || value.asset_hash;
    return filename ? { filename: String(filename), subfolder: String(value.subfolder || ""), type: value.type || defaultType } : null;
  }
  if (typeof value !== "string" || !value.trim()) return null;
  let path = value.trim(), type = defaultType;
  const annotation = path.match(/\s+\[(input|output|temp)\]$/);
  if (annotation) {
    type = annotation[1];
    path = path.slice(0, annotation.index);
  }
  const slash = path.lastIndexOf("/");
  return { filename: path.slice(slash + 1), subfolder: slash < 0 ? "" : path.slice(0, slash), type };
}
function stamp(value) {
  let hash = 2166136261;
  for (const char of value) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(16);
}
function imageViewURL(api2, image, revision = "") {
  const query = new URLSearchParams({ filename: image.filename, subfolder: image.subfolder || "", type: image.type || "input" });
  if (revision) query.set("fontbox_preview", stamp(revision));
  return api2.apiURL(`/view?${query}`);
}
var getLink = (graph, id) => {
  var _a, _b, _c, _d;
  return (_d = (_b = (_a = graph == null ? void 0 : graph.links) == null ? void 0 : _a.get) == null ? void 0 : _b.call(_a, id)) != null ? _d : (_c = graph == null ? void 0 : graph.links) == null ? void 0 : _c[id];
};
var nodeClass = (node) => (node == null ? void 0 : node.comfyClass) || (node == null ? void 0 : node.type) || "";
function resolveBackground(node, app2, api2) {
  var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m, _n;
  let graph = node.graph || app2.graph || app2.rootGraph;
  const input = (_a = node.inputs) == null ? void 0 : _a.find((input2) => input2.name === "image");
  if ((input == null ? void 0 : input.link) == null) return { key: "disconnected", connected: false, url: null };
  let link = getLink(graph, input.link), source, slot = 0;
  const seen = /* @__PURE__ */ new Set();
  for (let depth = 0; depth < 64 && link; depth++) {
    source = (_b = graph == null ? void 0 : graph.getNodeById) == null ? void 0 : _b.call(graph, link.origin_id);
    slot = Number(link.origin_slot || 0);
    if (!source || seen.has(source)) {
      source = null;
      break;
    }
    seen.add(source);
    if (nodeClass(source) !== "Reroute") break;
    graph = source.graph || graph;
    link = getLink(graph, (_d = (_c = source.inputs) == null ? void 0 : _c[0]) == null ? void 0 : _d.link);
    source = null;
  }
  if (!source) return { key: `pending-link:${input.link}`, connected: true, url: null };
  const sourceKey = `${source.id}:${slot}`;
  if (["LoadImage", "LoadImageOutput"].includes(nodeClass(source)) && slot === 0) {
    const widget = (_e = source.widgets) == null ? void 0 : _e.find((widget2) => widget2.name === "image");
    const imageInput = (_f = source.inputs) == null ? void 0 : _f.find((input2) => input2.name === "image");
    const descriptor = (imageInput == null ? void 0 : imageInput.link) == null ? parseImageSelection(widget == null ? void 0 : widget.value, nodeClass(source) === "LoadImageOutput" ? "output" : "input") : null;
    if (descriptor) {
      const preview = (_g = source.imgs) == null ? void 0 : _g[0];
      const revision = JSON.stringify(descriptor) + String(((_h = preview == null ? void 0 : preview.dataset) == null ? void 0 : _h.fileUrl) || (preview == null ? void 0 : preview.currentSrc) || (preview == null ? void 0 : preview.src) || "");
      const key = `file:${sourceKey}:${revision}`;
      return { key, connected: true, kind: "file", url: imageViewURL(api2, descriptor, revision) };
    }
    return { key: `pending-file:${sourceKey}`, connected: true, url: null };
  }
  if (slot === 0) {
    const output = (_i = app2.nodeOutputs) == null ? void 0 : _i[String(source.id)];
    const image = (_j = output == null ? void 0 : output.images) == null ? void 0 : _j[0];
    if (image == null ? void 0 : image.filename) {
      const descriptor = parseImageSelection(image, "output"), preview2 = (_k = source.imgs) == null ? void 0 : _k[0];
      const revision = JSON.stringify(descriptor) + String(((_l = preview2 == null ? void 0 : preview2.dataset) == null ? void 0 : _l.fileUrl) || (preview2 == null ? void 0 : preview2.currentSrc) || (preview2 == null ? void 0 : preview2.src) || "");
      return { key: `cached:${sourceKey}:${revision}`, connected: true, kind: "preview", url: imageViewURL(api2, descriptor, revision) };
    }
    const preview = (_m = source.imgs) == null ? void 0 : _m[0], url = ((_n = preview == null ? void 0 : preview.dataset) == null ? void 0 : _n.fileUrl) || (preview == null ? void 0 : preview.currentSrc) || (preview == null ? void 0 : preview.src);
    if (url) return { key: `preview:${sourceKey}:${url}`, connected: true, kind: "preview", url };
  }
  return { key: `pending:${sourceKey}`, connected: true, url: null };
}
var BackgroundWatcher = class {
  constructor(node, editor, app2, api2, {
    schedule = (callback, delay) => globalThis.setInterval(callback, delay),
    cancel = (timer) => globalThis.clearInterval(timer),
    report = (error) => console.warn("[FontBox] Background preview is not ready:", error)
  } = {}) {
    Object.assign(this, { node, editor, app: app2, api: api2, schedule, cancel, report });
    this.lastKey = null;
    this.disposed = false;
  }
  reportOnce(error) {
    const message = String((error == null ? void 0 : error.message) || error);
    if (message === this.lastError) return;
    this.lastError = message;
    try {
      this.report(error);
    } catch {
    }
  }
  refresh(force = false) {
    if (this.disposed) return this.current;
    let current;
    try {
      current = resolveBackground(this.node, this.app, this.api);
    } catch (error) {
      this.reportOnce(error);
      return this.current;
    }
    this.current = current;
    if (!force && current.key === this.lastKey) return current;
    this.lastKey = current.key;
    this.status = current.url ? "loading" : "empty";
    try {
      const loading = this.editor.setBackground(current.url);
      this.lastError = null;
      Promise.resolve(loading).then((loaded) => {
        if (!this.disposed && this.lastKey === current.key) this.status = current.url ? loaded ? "ready" : "error" : "empty";
      }).catch((error) => {
        if (!this.disposed && this.lastKey === current.key) {
          this.status = "error";
          this.reportOnce(error);
        }
      });
      if (current.connected && !current.url) this.editor.notify("Background connected. Its upstream image must be available before it can be displayed.");
    } catch (error) {
      this.status = "error";
      this.lastKey = null;
      this.reportOnce(error);
    }
    return current;
  }
  get ownsBackground() {
    var _a;
    return !!((_a = this.current) == null ? void 0 : _a.url) && this.status !== "error";
  }
  start(refresh = () => this.refresh()) {
    if (this.disposed || this.timer !== void 0) return;
    try {
      this.timer = this.schedule(refresh, 200);
      refresh();
    } catch (error) {
      this.reportOnce(error);
    }
  }
  stop() {
    this.disposed = true;
    if (this.timer !== void 0) this.cancel(this.timer);
  }
};

// frontend/comfy.js
var NODE = "FontBoxIdeogram4";
var WIDGET = "FONTBOX_IDEOGRAM_EDITOR";
var SCENE = ["background", "high_level_description", "aesthetics", "lighting", "medium"];
var instances = /* @__PURE__ */ new Map();
var TEMPLATE_DIR = "fontbox/ideogram4/templates";
var lastResult = null;
var currentResult = null;
var latestPreview = null;
var previewGeneration = 0;
function templatePath(name) {
  if (!name || name === "." || name === ".." || /[/\\]/.test(name)) throw new Error("Invalid template name.");
  return `${TEMPLATE_DIR}/${name}.json`;
}
var templates = {
  async list() {
    const list = await api.listUserDataFullInfo(TEMPLATE_DIR);
    return list.map((entry) => entry.path.split(/[/\\]/).at(-1)).filter((name) => name.endsWith(".json")).map((name) => name.slice(0, -5)).sort((a, b) => a.localeCompare(b));
  },
  async load(name) {
    const response = await api.getUserData(templatePath(name));
    if (!response.ok) throw new Error("The template could not be loaded.");
    return response.text();
  },
  async save(name, caption) {
    await api.storeUserData(templatePath(name), caption, { overwrite: true, stringify: false, throwOnError: true });
  },
  async remove(name) {
    await api.deleteUserData(templatePath(name));
  }
};
function finder(node, name) {
  var _a;
  return (_a = node.widgets) == null ? void 0 : _a.find((widget) => widget.name === name);
}
function readScene(node) {
  var _a, _b, _c, _d;
  const kind = (_b = (_a = finder(node, "style")) == null ? void 0 : _a.value) != null ? _b : "none";
  return {
    ...Object.fromEntries(SCENE.map((name) => {
      var _a2, _b2;
      return [name, (_b2 = (_a2 = finder(node, name)) == null ? void 0 : _a2.value) != null ? _b2 : ""];
    })),
    style: { style: kind, [kind === "photo" ? "photo" : "art_style"]: (_d = (_c = finder(node, `style.${kind}`)) == null ? void 0 : _c.value) != null ? _d : "" }
  };
}
function writeScene(node, scene) {
  var _a, _b;
  const set = (name, value) => {
    const widget = finder(node, name);
    if (widget) widget.value = value != null ? value : "";
  };
  for (const name of SCENE) set(name, scene[name]);
  const kind = (_b = (_a = scene.style) == null ? void 0 : _a.style) != null ? _b : "none";
  set("style", kind);
  if (kind !== "none") set(`style.${kind}`, scene.style[kind]);
}
function previewOffset(bytes) {
  for (let index = 0; index + 3 < bytes.length; index++) {
    if (bytes[index] === 255 && bytes[index + 1] === 216 && bytes[index + 2] === 255) return index;
    if (bytes[index] === 137 && bytes[index + 1] === 80 && bytes[index + 2] === 78 && bytes[index + 3] === 71) return index;
    if (index + 11 < bytes.length && bytes[index] === 82 && bytes[index + 1] === 73 && bytes[index + 2] === 70 && bytes[index + 3] === 70 && bytes[index + 8] === 87 && bytes[index + 9] === 69 && bytes[index + 10] === 66 && bytes[index + 11] === 80) return index;
  }
  return 0;
}
async function showSamplingPreview(blob) {
  if (!blob || blob === latestPreview || ![...instances.values()].some((item) => item.editor.state.appearance.live)) return;
  latestPreview = blob;
  const generation = ++previewGeneration;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (generation !== previewGeneration) return;
  const url = URL.createObjectURL(blob.slice(previewOffset(bytes), blob.size, blob.type));
  try {
    await Promise.all([...instances.values()].filter((item) => item.editor.state.appearance.live).map((item) => item.showOverride(url, { sampling: true })));
  } finally {
    URL.revokeObjectURL(url);
  }
}
function resolvedDimensions(node, executed) {
  return ["width", "height"].map((name, index) => {
    var _a, _b, _c, _d, _e;
    const link = (_b = (_a = node.inputs) == null ? void 0 : _a.find((input) => input.name === name)) == null ? void 0 : _b.link;
    return (_e = (_d = link != null ? executed == null ? void 0 : executed[index] : null) != null ? _d : (_c = finder(node, name)) == null ? void 0 : _c.value) != null ? _e : 1024;
  });
}
function attach(node, inputName, options) {
  const host = document.createElement("div");
  let executedSize, sampling = false;
  const showOverride = (url, mode = {}) => {
    sampling = !!mode.sampling;
    return editor.setBackground(url, { override: true });
  };
  const editor = new BBoxEditor(host, {
    dimensions: () => resolvedDimensions(node, executedSize),
    readScene: () => readScene(node),
    writeScene: (value) => writeScene(node, value),
    onChange: () => {
      var _a, _b;
      return (_b = (_a = node.graph) == null ? void 0 : _a.setDirtyCanvas) == null ? void 0 : _b.call(_a, true, true);
    },
    templates: typeof api.listUserDataFullInfo === "function" ? templates : null,
    backgroundControls: {
      live: (enabled) => {
        if (!enabled && sampling) showOverride(null);
      },
      grab: () => {
        if (lastResult) showOverride(imageViewURL(api, lastResult));
        else editor.notify("Run a workflow that previews or saves an image first.");
      },
      clear: () => showOverride(null)
    }
  });
  const watcher = new BackgroundWatcher(node, editor, app, api);
  let previousScene = "";
  let previousSize = "";
  const refresh = () => {
    var _a;
    watcher.refresh();
    const scene = JSON.stringify(readScene(node));
    if (scene !== previousScene) {
      previousScene = scene;
      (_a = editor.updatePromptControls) == null ? void 0 : _a.call(editor);
    }
    const size = resolvedDimensions(node, executedSize).join("x");
    if (previousSize !== size) {
      previousSize = size;
      editor.refreshDimensions();
    }
  };
  const widget = node.addDOMWidget(inputName, WIDGET, host, {
    getValue: () => editor.serialize(),
    setValue: (value) => editor.load(value),
    getMinHeight: () => 560,
    getMaxHeight: () => 560,
    getHeight: () => 560,
    hideOnZoom: false,
    selectOn: [],
    afterResize: () => editor.fit(),
    onDraw: refresh
  });
  widget.computeSize = (width) => [width, 560];
  widget.serializeValue = () => editor.serialize();
  const remove = widget.onRemove;
  widget.onRemove = function(...args) {
    watcher.stop();
    instances.delete(node);
    editor.destroy();
    return remove == null ? void 0 : remove.apply(this, args);
  };
  editor.load(options == null ? void 0 : options.default);
  const originalExecuted = node.onExecuted;
  node.onExecuted = function(output, ...args) {
    var _a, _b;
    originalExecuted == null ? void 0 : originalExecuted.call(this, output, ...args);
    if (editor.destroyed || !(output == null ? void 0 : output.fontbox_dims)) return;
    executedSize = (_a = output.fontbox_input_dims) != null ? _a : output.fontbox_dims;
    const source = watcher.refresh();
    const image = (_b = output.background_images) == null ? void 0 : _b[0];
    if ((source == null ? void 0 : source.connected) && image && (source.kind !== "file" || !watcher.ownsBackground)) {
      editor.setBackground(imageViewURL(api, image), { size: output.fontbox_dims });
    }
    editor.sync(output);
  };
  instances.set(node, { editor, refresh, showOverride });
  queueMicrotask(() => watcher.start(refresh));
  return { widget };
}
app.registerExtension({
  name: "fontbox.ideogram4",
  getCustomWidgets() {
    return { [WIDGET](node, name, inputData) {
      return attach(node, name, inputData[1]);
    } };
  },
  nodeCreated(node) {
    if (node.comfyClass === NODE) node.setSize([Math.max(640, node.size[0]), Math.max(800, node.size[1])]);
  },
  loadedGraphNode(node) {
    const item = instances.get(node);
    if (item) {
      item.refresh();
      item.editor.render();
    }
  },
  setup() {
    api.addEventListener("execution_start", () => {
      currentResult = null;
      latestPreview = null;
      previewGeneration++;
    });
    api.addEventListener("executed", (event) => {
      var _a, _b;
      const previews = (_b = (_a = event.detail) == null ? void 0 : _a.output) == null ? void 0 : _b.images;
      if (Array.isArray(previews) && previews.length) currentResult = previews.at(-1);
      for (const item of instances.values()) item.refresh();
    });
    api.addEventListener("execution_success", () => {
      previewGeneration++;
      if (!currentResult) return;
      lastResult = currentResult;
      const url = imageViewURL(api, lastResult);
      for (const item of instances.values()) if (item.editor.state.appearance.live) item.showOverride(url, { sampling: true });
    });
    const onPreview = (blob) => showSamplingPreview(blob).catch((error) => console.warn("[FontBox] Preview unavailable:", error));
    api.addEventListener("b_preview", (event) => onPreview(event.detail));
    api.addEventListener("b_preview_with_metadata", (event) => {
      var _a;
      return onPreview((_a = event.detail) == null ? void 0 : _a.blob);
    });
  }
});
