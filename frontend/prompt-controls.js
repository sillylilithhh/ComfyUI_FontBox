import {cleanPalette, STYLE_COLORS} from './model.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
let copiedColor = '';

function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
}

function menuButton(label, action) {
    const button = element('button', label, 'menu-item');
    button.type = 'button';
    button.addEventListener('click', action);
    return button;
}

function row(parent, label, input) {
    const field = element('label', label, 'option-row');
    input.setAttribute('aria-label', label);
    field.append(input);
    parent.append(field);
    return input;
}

function panel(editor, name, label, icon = name) {
    const button = editor.button(name, label, () => editor.togglePopover(name, button), editor.toolbar, icon);
    button.setAttribute('aria-haspopup', 'dialog');
    return editor.popup(name, label);
}

export function renderPalette(parent, colors, limit, onChange) {
    parent.replaceChildren();
    const swatches = element('div', undefined, 'swatches');
    let dragging = null;
    const change = (next, refresh = true) => {
        colors = next;
        onChange(next);
        if (refresh) renderPalette(parent, colors, limit, onChange);
    };
    colors.forEach((color, index) => {
        const slot = element('span', undefined, 'swatch');
        slot.draggable = true;
        slot.title = `${color} · drag to reorder · right-click to remove`;
        const picker = element('input');
        picker.type = 'color';
        picker.value = color;
        picker.setAttribute('aria-label', `Color ${index + 1}`);
        picker.addEventListener('change', () => change(colors.map((entry, i) => i === index ? picker.value.toUpperCase() : entry)));
        const remove = event => {
            event.preventDefault();
            event.stopPropagation();
            change(colors.filter((_, i) => i !== index));
        };
        slot.addEventListener('contextmenu', remove);
        slot.addEventListener('keydown', event => {
            const key = event.key.toLowerCase();
            if (key === 'delete' || key === 'backspace') return remove(event);
            if (!event.ctrlKey && !event.metaKey) return;
            if (key === 'c') {
                event.preventDefault();
                copiedColor = colors[index];
                navigator.clipboard?.writeText(copiedColor).catch(() => {});
            }
            if (key === 'v') {
                event.preventDefault();
                const apply = value => {
                    const next = cleanPalette([String(value).trim()], 1)[0] || copiedColor;
                    if (next) change(colors.map((entry, i) => i === index ? next : entry));
                };
                if (navigator.clipboard?.readText) navigator.clipboard.readText().then(apply, () => apply(copiedColor));
                else apply(copiedColor);
            }
        });
        slot.addEventListener('dragstart', event => {
            dragging = index;
            event.dataTransfer.setData('text/plain', colors[index]);
        });
        slot.addEventListener('dragend', () => { dragging = null; });
        slot.addEventListener('dragover', event => {
            if (dragging !== null) event.preventDefault();
        });
        slot.addEventListener('drop', event => {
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
        const input = element('input');
        input.type = 'text';
        input.maxLength = 7;
        input.placeholder = copiedColor || '#RRGGBB';
        input.setAttribute('aria-label', 'Hex color');
        const add = () => {
            const color = cleanPalette([input.value.trim() || copiedColor || '#FFFFFF'], 1)[0];
            if (!color) {
                input.setCustomValidity('Enter a six-digit hex color such as #79C8FF.');
                input.reportValidity();
                return;
            }
            change([...colors, color]);
        };
        input.addEventListener('input', () => input.setCustomValidity(''));
        input.addEventListener('keydown', event => { if (event.key === 'Enter') add(); });
        const addRow = element('div', undefined, 'palette-add');
        addRow.append(input, menuButton('Add color', add));
        parent.append(addRow);
    }
}

function selectOption(parent, label, options, update) {
    const select = element('select');
    for (const [value, text] of options) {
        const option = element('option', text);
        option.value = value;
        select.append(option);
    }
    select.addEventListener('change', () => update(select.value));
    return row(parent, label, select);
}

function rangeOption(parent, label, min, max, update) {
    const input = element('input');
    Object.assign(input, {type: 'range', min, max});
    input.addEventListener('input', () => update(Number(input.value)));
    return row(parent, label, input);
}

function checkOption(parent, label, update) {
    const input = element('input');
    input.type = 'checkbox';
    input.addEventListener('change', () => update(input.checked));
    return row(parent, label, input);
}

export function installPromptControls(editor) {
    editor.popup('layers', 'Region layers').classList.add('wide-popover');
    const output = panel(editor, 'output', 'Output settings');
    const changeOutput = (key, value) => {
        editor.checkpoint();
        editor.state[key] = value;
        editor.changed();
    };
    const format = selectOption(output, 'JSON', [['compact', 'Compact'], ['pretty', 'Pretty']], v => changeOutput('format', v));
    const coordinates = selectOption(output, 'Coordinates', [['normalized', '0–1000 (Ideogram 4)'], ['absolute', 'Absolute pixels']], v => changeOutput('coordinates', v));
    const order = selectOption(output, 'Axis order', [['yx', 'Y, X (Ideogram 4)'], ['xy', 'X, Y']], v => changeOutput('order', v));
    const modeNotice = element('p', 'Ideogram 4 uses the 0–1000 grid in Y, X order.', 'setting-summary');
    output.append(modeNotice);

    const token = element('output', '', 'token-estimate');
    token.setAttribute('aria-label', 'Estimated tokens');
    token.title = 'Rough estimate at four characters per token. Ideogram 4 supports up to 2048 tokens.';
    editor.toolbar.insertBefore(token, editor.menuWrap);

    const style = panel(editor, 'stylePalette', 'Style palette', 'palette');
    const styleButton = editor.buttons.stylePalette;
    styleButton.addEventListener('click', () => {
        if (editor.openPopover !== 'stylePalette') return;
        renderPalette(style, editor.state.style_palette, STYLE_COLORS, next => {
            editor.checkpoint();
            editor.state.style_palette = next;
            editor.changed();
        });
        editor.positionPopover();
    });

    const captionMenu = panel(editor, 'captionTools', 'Copy or paste caption', 'addPrompt');
    captionMenu.append(menuButton('Copy caption JSON', async () => {
        try {
            await navigator.clipboard.writeText(editor.caption());
            editor.notify('Copied caption JSON.');
        } catch {
            editor.notify('Clipboard unavailable. Download the caption from the file menu.', true);
        }
    }));
    const paste = element('textarea', undefined, 'paste-caption');
    paste.rows = 4;
    paste.placeholder = 'Paste Ideogram 4 caption JSON';
    paste.setAttribute('aria-label', 'Paste Ideogram 4 caption JSON');
    const load = async insert => {
        try {
            const raw = paste.value || await navigator.clipboard?.readText();
            editor.applyCaption(raw, {insert});
            paste.value = '';
            editor.closePopovers();
        } catch (error) {
            editor.notify(error.message, true);
        }
    };
    captionMenu.append(paste, menuButton('Load caption', () => load(false)), menuButton('Insert regions only', () => load(true)));

    const background = panel(editor, 'background', 'Background and composition guides');
    const appearance = panel(editor, 'appearance', 'Region label appearance', 'plain');
    const settings = (key, value) => {
        editor.state.appearance[key] = value;
        editor.changed();
        drawCompositionGuide(editor);
        if (['textSize', 'boxOpacity', 'textOutline', 'avoidOverlap'].includes(key)) {
            editor.renderBoxes();
            editor.refreshButtons();
        }
    };
    const live = checkOption(background, 'Live sampling preview', value => {
        settings('live', value);
        editor.backgroundControls.live?.(value);
    });
    background.append(menuButton('Grab last result', () => editor.backgroundControls.grab?.()),
        menuButton('Clear grabbed background', () => editor.backgroundControls.clear?.()));
    const brightness = rangeOption(background, 'Brightness', 0, 100, value => {
        editor.state.brightness = value;
        editor.changed();
        drawCompositionGuide(editor);
    });
    const guide = selectOption(background, 'Guide', [['none', 'None'], ['thirds', 'Thirds'], ['grid', 'Grid'],
        ['golden', 'Golden ratio'], ['spiral', 'Golden spiral']], v => settings('guide', v));
    const gridSize = rangeOption(background, 'Grid divisions', 2, 128, v => settings('gridSize', v));
    const gridSnap = checkOption(background, 'Snap to grid', v => settings('gridSnap', v));
    const guideColor = element('input'); guideColor.type = 'color';
    guideColor.addEventListener('input', () => settings('guideColor', guideColor.value));
    row(background, 'Guide color', guideColor);
    const guideOpacity = rangeOption(background, 'Guide opacity', 0, 100, v => settings('guideOpacity', v));

    const textSize = rangeOption(appearance, 'Label size', 8, 22, v => settings('textSize', v));
    const boxOpacity = rangeOption(appearance, 'Box fill opacity', 0, 100, v => settings('boxOpacity', v));
    const outline = checkOption(appearance, 'Label outline', v => settings('textOutline', v));
    const overlap = checkOption(appearance, 'Stagger overlapping labels', v => settings('avoidOverlap', v));

    if (editor.templates) installTemplates(editor);

    editor.updatePromptControls = () => {
        const state = editor.state, view = state.appearance;
        format.value = state.format;
        coordinates.value = state.coordinates;
        order.value = state.order;
        modeNotice.hidden = state.coordinates === 'normalized' && state.order === 'yx';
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
        token.classList.toggle('over-limit', count >= 2048);
    };
}

function installTemplates(editor) {
    const templates = panel(editor, 'templates', 'Caption templates');
    const list = element('div');
    const name = element('input');
    name.type = 'text';
    name.placeholder = 'Template name';
    name.setAttribute('aria-label', 'Template name');
    const action = async callback => {
        try { await callback(); } catch (error) { editor.notify(error.message, true); }
    };
    const refresh = async () => {
        const names = await editor.templates.list();
        if (editor.destroyed) return;
        list.replaceChildren();
        for (const filename of names) {
            const line = element('div', undefined, 'template-row');
            const load = insert => action(async () => {
                editor.applyCaption(await editor.templates.load(filename), {insert});
                editor.closePopovers();
            });
            line.append(menuButton(filename, () => load(false)), menuButton('Insert', () => load(true)),
                menuButton('Delete', () => action(async () => {
                    if (window.confirm(`Delete template "${filename}"?`)) {
                        await editor.templates.remove(filename);
                        await refresh();
                    }
                })));
            list.append(line);
        }
        editor.positionPopover();
    };
    templates.append(name, menuButton('Save current caption', () => action(async () => {
        const filename = name.value.trim().replace(/[^\p{L}\p{N} ._-]/gu, '_').replace(/^\.+|\.+$/g, '').trim();
        if (!filename) throw new Error('Enter a template name.');
        const names = await editor.templates.list();
        if (names.includes(filename) && !window.confirm(`Replace template "${filename}"?`)) return;
        await editor.templates.save(filename, editor.caption());
        await refresh();
    })), list);
    templates.classList.add('wide-popover');
    editor.buttons.templates.addEventListener('click', () => {
        if (editor.openPopover === 'templates') action(refresh);
    });
}

export function drawCompositionGuide(editor) {
    const {guide, gridSize, guideColor, guideOpacity} = editor.state.appearance;
    const {overlay, background, stage, width, height} = editor;
    const brightness = editor.state.brightness;
    background.style.filter = `brightness(${brightness}%)`;
    stage.style.setProperty('--blank-brightness', String(brightness / 25));
    overlay.replaceChildren();
    if (guide === 'none') return;
    overlay.setAttribute('viewBox', `0 0 ${width} ${height}`);
    overlay.setAttribute('stroke', guideColor);
    overlay.setAttribute('opacity', guideOpacity / 100);
    let commands = [];
    if (guide === 'spiral') {
        let x = 0, y = 0, w = width, h = height;
        const ratio = (Math.sqrt(5) - 1) / 2;
        for (let step = 0; step < 10; step++) {
            const cutX = w * ratio, cutY = h * ratio;
            switch (step % 4) {
                case 0: commands.push(`M${x},${y+h} Q${x},${y} ${x+cutX},${y}`); x += cutX; w -= cutX; break;
                case 1: commands.push(`M${x},${y} Q${x+w},${y} ${x+w},${y+cutY}`); y += cutY; h -= cutY; break;
                case 2: commands.push(`M${x+w},${y} Q${x+w},${y+h} ${x+w-cutX},${y+h}`); w -= cutX; break;
                default: commands.push(`M${x+w},${y+h} Q${x},${y+h} ${x},${y+h-cutY}`); h -= cutY;
            }
        }
    } else {
        const fractions = guide === 'golden' ? [.382, .618] : guide === 'thirds' ? [1/3, 2/3]
            : Array.from({length: gridSize - 1}, (_, index) => (index + 1) / gridSize);
        commands = fractions.map(fraction => `M${width*fraction},0 V${height} M0,${height*fraction} H${width}`);
    }
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', commands.join(' '));
    path.setAttribute('vector-effect', 'non-scaling-stroke');
    overlay.append(path);
}
