const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const AXES = {x: 'w', y: 'h'};
const FRACTIONS = [0, .5, 1];
const EPSILON = 1e-9;
const PRIORITY = {guide: 0, box: 1, spacing: 2, grid: 3};

export const regionKey = (id, part = 'target') => `${id}|${part}`;
export function regions(boxes) {
    return boxes.map(box => ({id: box.id, part: 'target', g: box, key: regionKey(box.id)}));
}

export function targetsFor(all, selected, guides, settings) {
    const result = {x: [], y: []};
    const stationary = all.filter(region => !selected.has(region.key) && !region.g.nobbox);
    if (settings.guides) {
        for (const guide of guides) result[guide.axis].push({...guide, kind: 'guide'});
    }
    for (const [axis, length] of Object.entries(AXES)) {
        if (settings.boxes) {
            for (const {g, key} of stationary) {
                FRACTIONS.forEach((fraction, anchor) => {
                    result[axis].push({axis, position: g[axis] + g[length] * fraction, kind: 'box', id: key, anchor});
                });
            }
        }
        if (settings.gridSize) {
            for (let index = 0; index <= settings.gridSize; index++) {
                result[axis].push({axis, position: index / settings.gridSize, kind: 'grid'});
            }
        }
    }
    if (settings.spacing) {
        result.spacing = Object.fromEntries(Object.keys(AXES).map(axis => [
            axis, stationary.map(region => region.g).sort((a, b) => a[axis] - b[axis]),
        ]));
    }
    return result;
}

function bestSnap(best, target, value, distance, tolerance, anchorPenalty = 0) {
    if (distance > tolerance + EPSILON) return best;
    if (best) {
        const difference = distance - best.distance;
        const priority = (PRIORITY[target.kind] ?? 0) - (PRIORITY[best.target.kind] ?? 0);
        if (difference > EPSILON || (Math.abs(difference) <= EPSILON &&
            (priority > 0 || (priority === 0 && anchorPenalty >= best.anchorPenalty)))) return best;
    }
    return {target, value, distance, anchorPenalty};
}

function within(value, [min, max]) {
    return value >= min - EPSILON && value <= max + EPSILON;
}

function bounds(boxes) {
    const x = Math.min(...boxes.map(box => box.x)), y = Math.min(...boxes.map(box => box.y));
    return {x, y, w: Math.max(...boxes.map(box => box.x + box.w)) - x,
        h: Math.max(...boxes.map(box => box.y + box.h)) - y};
}

export function snapPoint(point, targets, screen, tolerance = 6) {
    const result = {...point}, snaps = [];
    for (const axis of Object.keys(AXES)) {
        let best = null;
        for (const target of targets[axis] ?? []) {
            best = bestSnap(best, target, target.position, Math.abs(target.position - point[axis]) * screen[axis], tolerance);
        }
        if (best) {
            result[axis] = best.value;
            snaps.push(best.target);
        }
    }
    return {point: result, snaps};
}

function spacingTargets(boxes, group, delta, axis) {
    const crossAxis = axis === 'x' ? 'y' : 'x';
    const length = AXES[axis], crossLength = AXES[crossAxis];
    const crossStart = group[crossAxis] + delta[crossAxis], crossEnd = crossStart + group[crossLength];
    const row = boxes.filter(box => box[crossAxis] < crossEnd && box[crossAxis] + box[crossLength] > crossStart);
    const candidates = [];
    for (let index = 1; index < row.length; index++) {
        const first = row[index - 1], second = row[index];
        const end = first[axis] + first[length], start = second[axis];
        const commonStart = Math.max(crossStart, first[crossAxis], second[crossAxis]);
        const commonEnd = Math.min(crossEnd, first[crossAxis] + first[crossLength], second[crossAxis] + second[crossLength]);
        if (commonStart >= commonEnd || end >= start) continue;

        const cross = (commonStart + commonEnd) / 2, gap = start - end;
        const size = group[length];
        if (size < gap - EPSILON) {
            const position = (end + start - size) / 2;
            candidates.push({axis, position, cross, kind: 'spacing', gaps: [[end, position], [position + size, start]]});
        }
        const before = first[axis] - gap - size;
        const previous = row[index - 2];
        if (!previous || before >= previous[axis] + previous[length] - EPSILON) {
            candidates.push({axis, position: before, cross, kind: 'spacing', gaps: [[before + size, first[axis]], [end, start]]});
        }
        const secondEnd = second[axis] + second[length], after = secondEnd + gap;
        const next = row[index + 1];
        if (!next || after + size <= next[axis] + EPSILON) {
            candidates.push({axis, position: after, cross, kind: 'spacing', gaps: [[end, start], [secondEnd, after]]});
        }
    }
    return candidates;
}

export function moveGroup(before, dx, dy, targets, screen, tolerance = 6) {
    const group = bounds(before);
    const requested = {x: dx, y: dy}, delta = {}, limits = {};
    const matches = {}, alignment = {};
    for (const [axis, length] of Object.entries(AXES)) {
        const range = [-group[axis], Math.max(-group[axis], 1 - group[axis] - group[length])];
        const distance = clamp(requested[axis], ...range);
        limits[axis] = range;
        let best = null;
        for (const box of before) {
            FRACTIONS.forEach((fraction, anchor) => {
                const position = box[axis] + box[length] * fraction;
                for (const target of targets[axis] ?? []) {
                    const candidate = target.position - position;
                    if (within(candidate, range)) {
                        best = bestSnap(best, target, candidate, Math.abs(candidate - distance) * screen[axis],
                            tolerance, target.anchor === undefined || target.anchor === anchor ? 0 : 1);
                    }
                }
            });
        }
        alignment[axis] = matches[axis] = best;
        delta[axis] = clamp(best?.value ?? distance, ...range);
    }

    if (targets.spacing) {
        for (const axis of Object.keys(AXES)) {
            const range = limits[axis], distance = clamp(requested[axis], ...range);
            for (const target of spacingTargets(targets.spacing[axis], group, delta, axis)) {
                const candidate = target.position - group[axis];
                if (within(candidate, range)) {
                    matches[axis] = bestSnap(matches[axis], target, candidate,
                        Math.abs(candidate - distance) * screen[axis], tolerance);
                }
            }
            delta[axis] = clamp(matches[axis]?.value ?? distance, ...range);
        }
        // A perpendicular snap can change which boxes share the same row or column.
        for (const axis of Object.keys(AXES)) {
            const match = matches[axis];
            if (match?.target.kind !== 'spacing') continue;
            const valid = spacingTargets(targets.spacing[axis], group, delta, axis)
                .find(target => Math.abs(target.position - match.target.position) <= EPSILON);
            if (valid) match.target = valid;
            else {
                matches[axis] = alignment[axis];
                delta[axis] = clamp(alignment[axis]?.value ?? requested[axis], ...limits[axis]);
            }
        }
    }
    return {
        geometries: before.map(box => ({...box, x: box.x + delta.x, y: box.y + delta.y})),
        snaps: Object.values(matches).filter(Boolean).map(match => match.target),
    };
}

const active = (handle, axis) => axis === 'x' ? /[we]/.test(handle) : /[ns]/.test(handle);
const negative = (handle, axis) => handle.includes(axis === 'x' ? 'w' : 'n');

function resizeLimits(before, handle, axis, minimum) {
    const length = AXES[axis], leading = negative(handle, axis);
    return [
        Math.max(...before.map(box => leading ? -box[axis] : Math.min(minimum, box[length]) - box[length])),
        Math.min(...before.map(box => leading ? box[length] - Math.min(minimum, box[length]) : 1 - box[axis] - box[length])),
    ];
}

function resizeFree(before, handle, dx, dy, targets, screen, min, tolerance) {
    const request = {x: dx, y: dy}, delta = {x: 0, y: 0}, snaps = [];
    for (const [axis, length] of Object.entries(AXES)) {
        if (!active(handle, axis)) continue;
        const leading = negative(handle, axis);
        const range = resizeLimits(before, handle, axis, min[length]);
        const distance = clamp(request[axis], ...range);
        let best = null;
        for (const box of before) {
            const edge = box[axis] + (leading ? 0 : box[length]);
            for (const target of targets[axis] ?? []) {
                const candidate = target.position - edge;
                if (within(candidate, range)) {
                    best = bestSnap(best, target, candidate, Math.abs(candidate - distance) * screen[axis],
                        tolerance, target.anchor === undefined || target.anchor === (leading ? 0 : 2) ? 0 : 1);
                }
            }
        }
        delta[axis] = clamp(best?.value ?? distance, ...range);
        if (best) snaps.push(best.target);
    }
    const geometries = before.map(box => {
        const resized = {...box};
        for (const [axis, length] of Object.entries(AXES)) {
            if (negative(handle, axis)) {
                resized[axis] += delta[axis];
                resized[length] -= delta[axis];
            } else resized[length] += delta[axis];
        }
        return resized;
    });
    return {geometries, snaps};
}

function axisAnchor(box, handle, axis) {
    const fraction = negative(handle, axis) ? 1 : active(handle, axis) ? 0 : .5;
    return {fraction, position: box[axis] + box[AXES[axis]] * fraction};
}

function scaleLimits(boxes, handle, min) {
    let low = 0, high = Infinity;
    for (const box of boxes) {
        for (const [axis, length] of Object.entries(AXES)) {
            const {position, fraction} = axisAnchor(box, handle, axis);
            if (box[length] <= 0) continue;
            low = Math.max(low, Math.min(min[length], box[length]) / box[length]);
            if (fraction > 0) high = Math.min(high, position / (box[length] * fraction));
            if (fraction < 1) high = Math.min(high, (1 - position) / (box[length] * (1 - fraction)));
        }
    }
    return [low, Math.max(low, high)];
}

function resizeLocked(before, handle, dx, dy, targets, screen, min, tolerance) {
    const primary = before[0];
    const dragX = active(handle, 'x') ? primary.w * screen.x * (negative(handle, 'x') ? -1 : 1) : 0;
    const dragY = active(handle, 'y') ? primary.h * screen.y * (negative(handle, 'y') ? -1 : 1) : 0;
    const magnitude = Math.hypot(dragX, dragY);
    const range = scaleLimits(before, handle, min);
    const request = 1 + (dx * screen.x * dragX + dy * screen.y * dragY) / Math.max(magnitude ** 2, EPSILON);
    const initial = clamp(request, ...range);
    let best = null;
    for (const box of before) {
        for (const [axis, length] of Object.entries(AXES)) {
            if (!active(handle, axis) || box[length] <= 0) continue;
            const {position} = axisAnchor(box, handle, axis), leading = negative(handle, axis);
            const derivative = leading ? -box[length] : box[length];
            for (const target of targets[axis] ?? []) {
                const factor = (target.position - position) / derivative;
                if (within(factor, range)) {
                    // Rank by the pointer's correction across both axes, with a limit on the candidate edge too.
                    const difference = Math.abs(factor - initial);
                    if (difference * Math.abs(derivative) * screen[axis] > tolerance + EPSILON) continue;
                    best = bestSnap(best, target, factor, difference * magnitude, tolerance,
                        target.anchor === undefined || target.anchor === (leading ? 0 : 2) ? 0 : 1);
                }
            }
        }
    }
    const factor = clamp(best?.value ?? initial, ...range);
    const geometries = before.map(box => {
        const resized = {...box};
        for (const [axis, length] of Object.entries(AXES)) {
            const {position, fraction} = axisAnchor(box, handle, axis);
            resized[length] *= factor;
            resized[axis] = position - resized[length] * fraction;
        }
        return resized;
    });
    return {geometries, snaps: best ? [best.target] : []};
}

export function resizeGroup(before, handle, dx, dy, locked, targets, screen, min = {w: .001, h: .001}, tolerance = 6) {
    return locked
        ? resizeLocked(before, handle, dx, dy, targets, screen, min, tolerance)
        : resizeFree(before, handle, dx, dy, targets, screen, min, tolerance);
}
