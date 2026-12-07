import assert from 'node:assert/strict';
import {buildCaption, captionLayout, edges, formatCaption, fromEdges, parseState, readCaption} from '../frontend/model.js';

const state = parseState({
    style_palette: ['#803Efd'],
    boxes: [
        {id: 'headline', x: .2, y: .1, w: .45, h: .2, type: 'text', text: 'Café "東京"\nBienvenidos',
            desc: 'Large cream letters', palette: ['#fff0aa', '#101010', '#223344', '#445566', '#778899', '#aabbcc']},
        {id: 'cup', x: .5, y: .25, w: .3, h: .5, type: 'obj', desc: 'A blue cup', text: 'ignored'},
        {type: 'obj', desc: 'A soft reflection', nobbox: true},
    ],
});
const scene = {background: 'Navy paper', high_level_description: 'A café poster', aesthetics: 'Bold',
    lighting: 'Soft', medium: 'Print', style: {style: 'art_style', art_style: 'Screenprint'}};
const caption = buildCaption(state, scene, 1200, 800);
assert.deepEqual(Object.keys(caption), ['high_level_description', 'style_description', 'compositional_deconstruction']);
assert.deepEqual(Object.keys(caption.style_description), ['aesthetics', 'lighting', 'medium', 'art_style', 'color_palette']);
assert.deepEqual(caption.style_description.color_palette, ['#803EFD']);
const [headline, cup, reflection] = caption.compositional_deconstruction.elements;
assert.deepEqual(Object.keys(headline), ['type', 'bbox', 'text', 'desc', 'color_palette']);
assert.deepEqual(headline.bbox, [100, 200, 300, 650]);
assert.equal(headline.color_palette.length, 5);
assert(!('text' in cup));
assert(!('bbox' in reflection));
assert.deepEqual(
    buildCaption({...state, coordinates: 'absolute', order: 'xy'}, scene, 1200, 800)
        .compositional_deconstruction.elements[0].bbox, [240, 80, 780, 240]);
assert.deepEqual(edges(fromEdges([500, 300, 100, 100])), [100, 100, 500, 300]);
assert.deepEqual(edges({x: .0005, y: .0015, w: .5, h: .5}), [2, 0, 501, 500]);

for (const format of ['compact', 'pretty']) {
    const encoded = formatCaption(caption, format);
    assert.deepEqual(readCaption(encoded), caption);
    assert.deepEqual(readCaption(`Caption follows\n\`\`\`json\n${encoded.slice(0, -1)},}\n\`\`\``), caption);
    assert.equal(encoded.includes('\n'), format === 'pretty');
}
const layout = captionLayout(caption);
assert.deepEqual(buildCaption({...state, ...layout}, layout.scene, 1200, 800), caption);
assert.throws(() => readCaption('{"bad": "caption"}'), /Ideogram/);
const restored = parseState({version: 2, boxes: [
    {type: 'obj', mode: 'change', source: 'old', replacement: 'new', extra_instruction: 'Bright ink'},
    {type: 'obj', mode: 'plain', action: 'remove', content: 'Remove me'},
]});
assert.equal(restored.boxes.length, 1);
assert.equal(restored.boxes[0].text, 'new');
assert.equal(restored.boxes[0].desc, 'Bright ink');
console.log('Ideogram model: canonical keys, coordinate modes, palettes, Unicode, import, and legacy state passed.');
