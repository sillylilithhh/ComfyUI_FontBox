# FontBox for Ideogram 4

Build structured Ideogram 4 captions in ComfyUI using FontBox's canvas, rulers, snapping, and floating taskbar.

## Install

Use an up-to-date ComfyUI release with Ideogram 4 support. Clone this branch into `custom_nodes` and restart ComfyUI.

```sh
cd ComfyUI/custom_nodes
git clone --branch ideogram-4 --single-branch https://github.com/sillylilithhh/ComfyUI_FontBox.git ComfyUI_FontBox_Ideogram4
```

Add **FontBox · Ideogram 4 Prompt Builder**. The node can run alongside KJNodes and the FLUX edition of FontBox. To try a sample layout and render its preview, load [the example workflow](workflows/fontbox_ideogram4_example.json).

## Connect the node

| Port | Use |
| --- | --- |
| `prompt` | Connect to `text` on **CLIP Text Encode (Positive Prompt)** in an Ideogram 4 workflow. |
| `preview` | Connect to **Preview Image** to inspect the layout. |
| `bboxes` output | Pixel-space boxes, grouped by frame, for ComfyUI bounding-box nodes. |
| `width` and `height` outputs | Canvas dimensions in pixels. With a reference connected, these are the image’s dimensions. |
| `image` input | Sets the editor canvas and preview to the reference image’s exact size. Disconnect it to use the configured width and height. |
| `bboxes` input | Seed regions from pixel-space ComfyUI bounding boxes while the editor is empty. |
| `import_json` input | Accept a caption string from KJNodes or another node. **When empty** seeds the editor while there are no local regions. **Always** makes the wired caption authoritative on every run. |

For Ideogram 4 generation, use dimensions divisible by 16. If the attached image has other dimensions, resize it upstream before using it to set generation size.

The outputs follow Kijai’s Ideogram 4 prompt builder in the same order. To replace it in a workflow, add FontBox and reconnect the matching sockets. Captions can also move between the two editors through JSON copy and paste. [Kijai’s Ideogram 4 prompt builder](https://github.com/kijai/ComfyUI-KJNodes/blob/main/nodes/ideogram4_nodes.py)

## Build a caption

1. Fill in **background** and optionally add a high-level description. Choose **photo** or **art_style** to include a style description. The style palette button edits that style's colors.
2. Draw a box. Choose **Object** for a described visual element or **Text** for lettering. Enter lettering verbatim in the text field and describe its appearance separately. Use the floating palette to add up to five region colors. The style palette takes up to 16 colors.
3. Press **V** to select or move boxes. **Shift-drag** starts a marquee even over a box. **Shift-click** or **Ctrl/Cmd-click** toggles a box in the selection. Drag a resize handle with **Shift** to lock the aspect ratio. Use the arrow keys to move the selection by one canvas pixel, or **Shift+arrow** to move it by ten. Hold **Ctrl** to temporarily hide the floating taskbar and labels while a box is selected.
4. Click the magnet to toggle snapping. Its adjacent arrow opens the settings, where you can enable snapping to equal edge-to-edge gaps. **Ctrl/Cmd-drag** draws over existing regions. **Alt-click** cycles through overlaps, and **Alt-drag** duplicates a box and moves the copy. Right-click the canvas to view or arrange layers.
5. Edit bounds in pixels or on the 0–1000 grid in the inspector. Clear either bounds field to leave the region unplaced. Drag it or enter bounds to place it again.

The file menu imports and downloads complete caption JSON. The caption toolbar also copies or pastes JSON, with an option to insert only its regions. The templates menu saves named captions in the current ComfyUI user profile. Use background options to set brightness, show composition guides, or use sampling previews and recent generated images as visual references.

Open **Output settings** from the hamburger menu. Use **Compact**, **0–1000**, and **Y, X** for Ideogram 4. Pretty formatting is available for inspection. Pixel coordinates and X-first order are available for other consumers.

## Development

The install includes the built browser bundle. For source changes, use `npm install --no-save happy-dom`, `npm run build`, `npm test`, and `npm run test:dom`. Run the Python tests with ComfyUI and its dependencies on `PYTHONPATH` using `python -m unittest discover -s tests -p 'test_*.py'`.
