export const EMPTY = {
    version: 3, revision: 0, boxes: [], guides: [], style_palette: [], brightness: 25,
    format: 'compact', coordinates: 'normalized', order: 'yx',
    appearance: {guide: 'none', gridSize: 10, gridSnap: false, guideColor: '#ffffff', guideOpacity: 55,
        textSize: 11, boxOpacity: 9, textOutline: true, avoidOverlap: false, live: false},
};
export const STYLE_COLORS = 16;
export const REGION_COLORS = 5;
export const clone = value => JSON.parse(JSON.stringify(value));
export const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
export const uid = () => globalThis.crypto?.randomUUID?.() ?? `region-${Date.now()}-${Math.random()}`;
const string = value => typeof value === 'string' ? value : '';
const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const hex = /^#[0-9a-f]{6}$/i;

export function cleanPalette(value, limit) {
    return Array.isArray(value) ? value.filter(color => typeof color === 'string' && hex.test(color))
        .slice(0, limit).map(color => color.toUpperCase()) : [];
}

export function geometry(box) {
    const [x, y, w, h] = ['x', 'y', 'w', 'h'].map(key => number(box[key]));
    const [left, right] = [clamp(x), clamp(x + w)].sort((a, b) => a - b);
    const [top, bottom] = [clamp(y), clamp(y + h)].sort((a, b) => a - b);
    return {x: left, y: top, w: right - left, h: bottom - top};
}

function roundEdge(value) {
    const base = Math.floor(value);
    return value - base === .5 ? base + (base % 2) : Math.round(value);
}

export function edges(box, width = 1000, height = 1000) {
    return [box.y * height, box.x * width, (box.y + box.h) * height, (box.x + box.w) * width].map(roundEdge);
}

export function fromEdges(values, width = 1000, height = 1000) {
    if (!Array.isArray(values) || values.length !== 4 ||
        !values.every(value => typeof value === 'number' && Number.isFinite(value))) {
        throw new Error('Enter four coordinates in top, left, bottom, right order.');
    }
    const [top, left, bottom, right] = values;
    return geometry({x: left / width, y: top / height, w: (right - left) / width, h: (bottom - top) / height});
}

export function cleanBox(box, index = 0) {
    if (!box || typeof box !== 'object') return null;
    const legacy = 'mode' in box;
    if (legacy && (box.action === 'remove' || box.object_id === 'obj_1')) return null;
    const text = legacy ? string(box.replacement) || string(box.content) || string(box.source) || string(box.text) : string(box.text);
    const desc = legacy ? [string(box.free_instruction), string(box.extra_instruction)].filter(Boolean).join(' ') : string(box.desc);
    return {
        ...geometry(box), id: String(box.id || `region-${index}`),
        type: box.type === 'text' || (legacy && text) ? 'text' : 'obj',
        text, desc, palette: cleanPalette(box.palette, REGION_COLORS),
        nobbox: box.nobbox === true, locked: box.locked === true,
    };
}

export function parseState(value) {
    const data = (typeof value === 'string' ? JSON.parse(value || '{}') : value) ?? {};
    if (typeof data !== 'object' || Array.isArray(data) || (data.boxes != null && !Array.isArray(data.boxes))) {
        throw new Error('Invalid FontBox editor state.');
    }
    const ids = new Set();
    const boxes = (data.boxes ?? []).map(cleanBox).filter(Boolean);
    for (const box of boxes) {
        if (ids.has(box.id)) box.id = uid();
        ids.add(box.id);
    }
    const guides = Array.isArray(data.guides) ? data.guides.filter(guide =>
        ['x', 'y'].includes(guide?.axis) && Number.isFinite(guide.position) && guide.position >= 0 && guide.position <= 1)
        .map(guide => ({...guide})) : [];
    const appearance = {...EMPTY.appearance, ...data.appearance};
    appearance.guide = ['thirds', 'grid', 'golden', 'spiral'].includes(appearance.guide) ? appearance.guide : 'none';
    appearance.gridSize = Math.round(clamp(number(appearance.gridSize, 10), 2, 128));
    appearance.guideColor = cleanPalette([appearance.guideColor], 1)[0] || EMPTY.appearance.guideColor;
    appearance.guideOpacity = clamp(number(appearance.guideOpacity, 55), 0, 100);
    appearance.textSize = clamp(number(appearance.textSize, 11), 8, 22);
    appearance.boxOpacity = clamp(number(appearance.boxOpacity, 9), 0, 100);
    return {
        ...clone(EMPTY), revision: number(data.revision), boxes, guides, appearance,
        style_palette: cleanPalette(data.style_palette, STYLE_COLORS),
        brightness: roundEdge(clamp(number(data.brightness, 25), 0, 100)),
        format: data.format === 'pretty' ? 'pretty' : 'compact',
        coordinates: data.coordinates === 'absolute' ? 'absolute' : 'normalized',
        order: data.order === 'xy' ? 'xy' : 'yx',
    };
}

export function buildCaption(state, scene, width, height) {
    const caption = {};
    if (string(scene.high_level_description).trim()) caption.high_level_description = scene.high_level_description;
    const kind = scene.style?.style;
    if (kind === 'photo' || kind === 'art_style') {
        const style = {aesthetics: string(scene.aesthetics), lighting: string(scene.lighting)};
        if (kind === 'photo') style.photo = string(scene.style.photo);
        style.medium = string(scene.medium);
        if (kind === 'art_style') style.art_style = string(scene.style.art_style);
        if (state.style_palette.length) style.color_palette = state.style_palette;
        caption.style_description = style;
    }
    const elements = state.boxes.map(box => {
        const element = {type: box.type};
        if (!box.nobbox) {
            const size = state.coordinates === 'absolute' ? [width, height] : [1000, 1000];
            const [top, left, bottom, right] = edges(box, ...size);
            element.bbox = state.order === 'xy' ? [left, top, right, bottom] : [top, left, bottom, right];
        }
        if (box.type === 'text') element.text = box.text;
        element.desc = box.desc;
        if (box.palette.length) element.color_palette = box.palette;
        return element;
    });
    caption.compositional_deconstruction = {background: string(scene.background), elements};
    return caption;
}

export function formatCaption(value, format = 'compact', depth = 0) {
    if (format !== 'pretty' || value === null || typeof value !== 'object') return JSON.stringify(value);
    const array = Array.isArray(value);
    if (array && value.every(item => item === null || typeof item !== 'object')) {
        return `[${value.map(item => JSON.stringify(item)).join(', ')}]`;
    }
    const entries = array
        ? value.map(item => formatCaption(item, format, depth + 1))
        : Object.entries(value).map(([key, item]) =>
            `${JSON.stringify(key)}: ${formatCaption(item, format, depth + 1)}`);
    const [start, end] = array ? ['[', ']'] : ['{', '}'];
    const indent = '    '.repeat(depth + 1);
    return entries.length ? `${start}\n${indent}${entries.join(`,\n${indent}`)}\n${'    '.repeat(depth)}${end}` : start + end;
}

function repairCaption(raw) {
    let value = raw.trim();
    if (value.startsWith('"')) {
        const unquoted = value.replace(/"(?:[^"\\]|\\.)*"/g, '');
        const closes = (unquoted.match(/}/g) || []).length;
        const opens = (unquoted.match(/{/g) || []).length;
        value = '{' + value + (opens >= closes ? '}' : '');
    }
    const start = value.indexOf('{'), end = value.lastIndexOf('}');
    if (start >= 0 && end > start) value = value.slice(start, end + 1);
    return value.replace(/("(?:[^"\\]|\\.)*")|,(\s*[}\]])/g, (_, quoted, tail) => quoted ?? tail);
}

export function readCaption(raw) {
    for (const candidate of typeof raw === 'string' ? [raw, repairCaption(raw)] : []) {
        let caption;
        try { caption = JSON.parse(candidate); } catch { continue; }
        const composition = caption?.compositional_deconstruction;
        if (typeof composition?.background === 'string' && Array.isArray(composition.elements)
            && composition.elements.every(element => element && ['obj', 'text'].includes(element.type)
                && typeof element.desc === 'string' && (element.type !== 'text' || typeof element.text === 'string')
                && (element.bbox == null || (Array.isArray(element.bbox) && element.bbox.length === 4
                    && element.bbox.every(Number.isFinite))))) {
            return caption;
        }
    }
    throw new Error('Expected Ideogram 4 caption JSON with a background and an elements array.');
}

export function captionLayout(caption, width = 1000, height = 1000, order = 'yx') {
    const style = caption.style_description ?? {};
    const scene = {
        high_level_description: string(caption.high_level_description),
        background: caption.compositional_deconstruction.background,
        aesthetics: string(style.aesthetics), lighting: string(style.lighting), medium: string(style.medium),
        style: typeof style.photo === 'string' ? {style: 'photo', photo: style.photo}
            : typeof style.art_style === 'string' ? {style: 'art_style', art_style: style.art_style} : {style: 'none'},
    };
    const boxes = caption.compositional_deconstruction.elements.map((element, index) => {
        const offset = .03 + index % 6 * .035;
        let bounds = {x: offset, y: offset, w: .22, h: .14, nobbox: true};
        if (element.bbox) {
            const [a, b, c, d] = element.bbox;
            bounds = fromEdges(order === 'xy' ? [b, a, d, c] : element.bbox, width, height);
        }
        return cleanBox({...element, ...bounds, id: uid(), palette: element.color_palette});
    });
    return {scene, boxes, style_palette: cleanPalette(style.color_palette, STYLE_COLORS)};
}
