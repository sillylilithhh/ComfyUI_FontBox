export const ICONS = {
    select:'<path d="m5 3 13 9-6 1-3 6z"/>', draw:'<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M12 8v8m-4-4h8"/>',
    plain:'<path d="M4 5h16M12 5v15m-4 0h8"/>',
    labels:'<path d="m3 3 18 18M10 5a11 11 0 0 1 11 7 16 16 0 0 1-4 5M6 6a15 15 0 0 0-5 6c2 5 7 8 12 7M10 10a3 3 0 0 0 4 4"/>',
    grip:'<path d="M8 5h.01M16 5h.01M8 12h.01M16 12h.01M8 19h.01M16 19h.01" stroke-width="3"/>',
    resetTaskbar:'<path d="M4 9a8 8 0 1 1 0 7M4 9V3m0 6h6"/>',
    trash:'<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
    undo:'<path d="M4 10h10a6 6 0 0 1 0 12M4 10l5-5m-5 5 5 5"/>', redo:'<path d="M20 10H10a6 6 0 0 0 0 12m14-12-5-5m5 5-5 5"/>',
    download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>', upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5"/>',
    expand:'<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>'
    ,pan:'<path d="M8 12V5a2 2 0 0 1 4 0v7m0-6a2 2 0 0 1 4 0v6m0-4a2 2 0 0 1 4 0v7c0 4-3 7-7 7h-1c-2 0-4-2-5-4l-4-6a2 2 0 0 1 3-2l2 2"/>'
    ,zoomIn:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M7 10h6m-3-3v6"/>'
    ,zoomOut:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M7 10h6"/>'
    ,fit:'<path d="M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M8 8h8v8H8z"/>'
    ,menu:'<path d="M4 6h16M4 12h16M4 18h16"/>'
};

Object.assign(ICONS,{
 object:'<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
 palette:'<path d="M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 1.4-3.4 1.6 1.6 0 0 1 1.1-2.6H18a3 3 0 0 0 3-3c0-5-4-9-9-9zM7 10h.01M10 6h.01M15 7h.01M18 10h.01"/>',
 lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
 background:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 16 5-5 4 4 3-3 6 6M16 8h.01"/>',
 output:'<path d="M8 4H6l-2 2v4l-2 2 2 2v4l2 2h2m8-16h2l2 2v4l2 2-2 2v4l-2 2h-2"/>',
 templates:'<rect x="7" y="6" width="14" height="15" rx="1"/><path d="M17 6V3H3v14h4m4-6h6m-6 4h6"/>',
 snap:'<path d="M5 3v9a7 7 0 0 0 14 0V3h-4v9a3 3 0 0 1-6 0V3zM5 7h4m6 0h4"/>',
 cloneBox:'<rect x="8" y="8" width="13" height="13" rx="1"/><path d="M16 8V3H3v13h5"/>',
 clearBoxes:'<path d="M3 15V3h12M8 8h13v13H8zM12 12l5 5m0-5-5 5"/>',
 addPrompt:'<path d="M4 4h16v12H9l-5 4zM8 10h8m-4-4v8"/>',
 chevron:'<path d="m7 10 5 5 5-5"/>'
});
export const svg=(name,cls='')=>`<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]||ICONS.plain}</svg>`;
