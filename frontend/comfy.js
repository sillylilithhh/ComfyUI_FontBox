import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";
import { BBoxEditor } from "./editor.js";
import { BackgroundWatcher, imageViewURL } from "./background.js";

const NODE = "FontBoxIdeogram4";
const WIDGET = "FONTBOX_IDEOGRAM_EDITOR";
const SCENE = ["background", "high_level_description", "aesthetics", "lighting", "medium"];
const instances = new Map();
const TEMPLATE_DIR = "fontbox/ideogram4/templates";
let lastResult = null;
let currentResult = null;
let latestPreview = null;
let previewGeneration = 0;

function templatePath(name) {
    if (!name || name === "." || name === ".." || /[/\\]/.test(name)) throw new Error("Invalid template name.");
    return `${TEMPLATE_DIR}/${name}.json`;
}

const templates = {
    async list() {
        const list = await api.listUserDataFullInfo(TEMPLATE_DIR);
        return list.map(entry => entry.path.split(/[/\\]/).at(-1))
            .filter(name => name.endsWith(".json"))
            .map(name => name.slice(0, -5)).sort((a, b) => a.localeCompare(b));
    },
    async load(name) {
        const response = await api.getUserData(templatePath(name));
        if (!response.ok) throw new Error("The template could not be loaded.");
        return response.text();
    },
    async save(name, caption) {
        await api.storeUserData(templatePath(name), caption, {overwrite: true, stringify: false, throwOnError: true});
    },
    async remove(name) {
        await api.deleteUserData(templatePath(name));
    },
};

function finder(node, name) {
    return node.widgets?.find(widget => widget.name === name);
}

function readScene(node) {
    const kind = finder(node, "style")?.value ?? "none";
    return {
        ...Object.fromEntries(SCENE.map(name => [name, finder(node, name)?.value ?? ""])),
        style: {style: kind, [kind === "photo" ? "photo" : "art_style"]: finder(node, `style.${kind}`)?.value ?? ""},
    };
}

function writeScene(node, scene) {
    const set = (name, value) => {
        const widget = finder(node, name);
        if (widget) widget.value = value ?? "";
    };
    for (const name of SCENE) set(name, scene[name]);
    const kind = scene.style?.style ?? "none";
    set("style", kind);
    if (kind !== "none") set(`style.${kind}`, scene.style[kind]);
}

function previewOffset(bytes) {
    for (let index = 0; index + 3 < bytes.length; index++) {
        if (bytes[index] === 255 && bytes[index + 1] === 216 && bytes[index + 2] === 255) return index;
        if (bytes[index] === 137 && bytes[index + 1] === 80 && bytes[index + 2] === 78 && bytes[index + 3] === 71) return index;
        if (index + 11 < bytes.length && bytes[index] === 82 && bytes[index + 1] === 73 &&
            bytes[index + 2] === 70 && bytes[index + 3] === 70 &&
            bytes[index + 8] === 87 && bytes[index + 9] === 69 && bytes[index + 10] === 66 && bytes[index + 11] === 80) return index;
    }
    return 0;
}

async function showSamplingPreview(blob) {
    if (!blob || blob === latestPreview || ![...instances.values()].some(item => item.editor.state.appearance.live)) return;
    latestPreview = blob;
    const generation = ++previewGeneration;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (generation !== previewGeneration) return;
    const url = URL.createObjectURL(blob.slice(previewOffset(bytes), blob.size, blob.type));
    try {
        await Promise.all([...instances.values()].filter(item => item.editor.state.appearance.live)
            .map(item => item.showOverride(url, {sampling: true})));
    } finally {
        URL.revokeObjectURL(url);
    }
}

function resolvedDimensions(node, executed) {
    return ["width", "height"].map((name, index) => {
        const link = node.inputs?.find(input => input.name === name)?.link;
        return (link != null ? executed?.[index] : null) ?? finder(node, name)?.value ?? 1024;
    });
}

function attach(node, inputName, options) {
    const host = document.createElement("div");
    let executedSize, reference, override = false, sampling = false, watcher;
    const showReference = () => {
        if (!override) editor.setBackground(reference);
    };
    const showOverride = (url, mode = {}) => {
        sampling = !!mode.sampling;
        override = true;
        return editor.setBackground(url);
    };
    const editor = new BBoxEditor(host, {
        dimensions: () => resolvedDimensions(node, executedSize),
        readScene: () => readScene(node),
        writeScene: value => writeScene(node, value),
        onChange: () => node.graph?.setDirtyCanvas?.(true, true),
        templates: typeof api.listUserDataFullInfo === "function" ? templates : null,
        backgroundControls: {
            live: enabled => {
                if (!enabled && sampling) {
                    override = false;
                    sampling = false;
                    showReference();
                }
            },
            grab: () => {
                if (lastResult) showOverride(imageViewURL(api, lastResult));
                else editor.notify("Run a workflow that previews or saves an image first.");
            },
            clear: () => {
                override = false;
                sampling = false;
                showReference();
            },
        },
    });
    watcher = new BackgroundWatcher(node, {
        setBackground(url) {
            reference = url;
            return override ? Promise.resolve(true) : editor.setBackground(url);
        },
        notify: (...args) => editor.notify(...args),
    }, app, api);
    const widget = node.addDOMWidget(inputName, WIDGET, host, {
        getValue: () => editor.serialize(),
        setValue: value => editor.load(value),
        getMinHeight: () => 560,
        getMaxHeight: () => 560,
        getHeight: () => 560,
        hideOnZoom: false,
        selectOn: [],
        afterResize: () => editor.fit(),
        onDraw: () => watcher.refresh(),
    });
    widget.computeSize = width => [width, 560];
    widget.serializeValue = () => editor.serialize();
    const remove = widget.onRemove;
    widget.onRemove = function (...args) {
        watcher.stop();
        instances.delete(node);
        editor.destroy();
        return remove?.apply(this, args);
    };
    editor.load(options?.default);

    const originalExecuted = node.onExecuted;
    node.onExecuted = function (output, ...args) {
        originalExecuted?.call(this, output, ...args);
        if (editor.destroyed || !output?.fontbox_dims) return;
        executedSize = output.fontbox_dims;
        watcher.refresh();
        if (!watcher.ownsBackground) {
            const image = output.background_images?.[0];
            reference = image ? imageViewURL(api, image) : null;
            showReference();
        }
        editor.sync(output);
    };

    let previousScene = "";
    let previousSize = "";
    const refresh = () => {
        watcher.refresh();
        const scene = JSON.stringify(readScene(node));
        if (scene !== previousScene) {
            previousScene = scene;
            editor.updatePromptControls?.();
        }
        const size = resolvedDimensions(node, executedSize).join("x");
        if (previousSize !== size) {
            previousSize = size;
            editor.fit();
            // Rebuild the coordinate fields only once per resolved dimension change.
            editor.renderInspector();
        }
    };
    const start = () => {
        if (watcher.disposed || watcher.timer !== undefined) return;
        watcher.timer = watcher.schedule(refresh, 200);
        refresh();
    };
    instances.set(node, {editor, watcher, refresh, start, showOverride});
    queueMicrotask(start);
    return {widget};
}

app.registerExtension({
    name: "fontbox.ideogram4",
    getCustomWidgets() {
        return {[WIDGET](node, name, inputData) { return attach(node, name, inputData[1]); }};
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
        api.addEventListener("executed", event => {
            const previews = event.detail?.output?.images;
            if (Array.isArray(previews) && previews.length) currentResult = previews.at(-1);
            for (const item of instances.values()) item.refresh();
        });
        api.addEventListener("execution_success", () => {
            previewGeneration++;
            if (!currentResult) return;
            lastResult = currentResult;
            const url = imageViewURL(api, lastResult);
            for (const item of instances.values()) if (item.editor.state.appearance.live) item.showOverride(url, {sampling: true});
        });
        const onPreview = blob => showSamplingPreview(blob).catch(error => console.warn("[FontBox] Preview unavailable:", error));
        api.addEventListener("b_preview", event => onPreview(event.detail));
        api.addEventListener("b_preview_with_metadata", event => onPreview(event.detail?.blob));
    },
});
