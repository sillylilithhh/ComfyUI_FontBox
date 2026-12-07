from comfy_api.latest import ComfyExtension

from .nodes import FontBoxIdeogram4

VERSION = "3.0.5"
WEB_DIRECTORY = f"./web/fontbox-{VERSION}"


class FontBoxExtension(ComfyExtension):
    async def get_node_list(self):
        return [FontBoxIdeogram4]


async def comfy_entrypoint():
    return FontBoxExtension()
