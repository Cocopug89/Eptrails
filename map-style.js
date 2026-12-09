// The EPCG basemap: OpenFreeMap's Positron style (OpenStreetMap data), restyled in the EPCG palette.
// Layers are matched by what they draw (type and source layer), not by id, so an upstream rename still lands.
// Palette: design system tokens. Type colours on the map are Grey and Ink only (the contrast rule).
export const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

const C = {
  ground: '#F9F4DA',     // Warm paper (9 Dec 2026): the cream 40 per cent towards white
  block: '#EFE5BC',      // Stone 12 per cent into the cream: city blocks and residential land
  building: '#E3D6B2',   // Stone 35 per cent into the cream
  water: '#BFE5F4',      // Sky at about 40 per cent on the ground
  park: '#CFE3BE',       // Teal 22 per cent into the cream
  road: '#FEFCF6',
  roadEdge: '#DED2BD',   // --epcg-line, Warm paper
  path: '#C2AE93',       // Stone
  label: '#12303F',      // Ink: Grey fails on the cream
  labelMajor: '#12303F', // --epcg-ink
};

function setPaint(l, k, v) { l.paint = l.paint || {}; l.paint[k] = v; }

export function restyle(style) {
  const out = [];
  for (const l of style.layers) {
    const sl = l['source-layer'] || '';
    if (l.type === 'raster') continue;                                   // Natural Earth shading
    if (sl === 'poi' || sl === 'aerodrome_label' || sl === 'mountain_peak' || sl === 'boundary') continue; // clutter: we have our own pins
    if (sl === 'housenumber') continue;
    if (l.type === 'background') setPaint(l, 'background-color', C.ground);
    else if (l.type === 'fill') {
      if (sl === 'water') setPaint(l, 'fill-color', C.water);
      else if (sl === 'park' || (sl === 'landcover' && /wood|grass|park/.test(l.id))) { setPaint(l, 'fill-color', C.park); setPaint(l, 'fill-opacity', 1); }
      else if (sl === 'building') { setPaint(l, 'fill-color', C.building); if (l.paint['fill-outline-color']) setPaint(l, 'fill-outline-color', C.roadEdge); }
      else if (sl === 'landuse') setPaint(l, 'fill-color', C.block);
      else if (sl === 'transportation') setPaint(l, 'fill-color', C.road);
    } else if (l.type === 'line') {
      if (sl === 'waterway') setPaint(l, 'line-color', C.water);
      else if (sl === 'transportation') {
        const id = l.id;
        if (/casing/.test(id)) setPaint(l, 'line-color', C.roadEdge);
        else if (/path|pedestrian|footway|track/.test(id)) setPaint(l, 'line-color', C.path);
        else if (/rail/.test(id)) setPaint(l, 'line-color', C.building);
        else setPaint(l, 'line-color', C.road);
      }
    } else if (l.type === 'symbol') {
      const major = /place|city|town|suburb/.test(l.id) || sl === 'place';
      setPaint(l, 'text-color', sl === 'water_name' ? '#004F71' : major ? C.labelMajor : C.label);
      setPaint(l, 'text-halo-color', '#F9F4DA');
      setPaint(l, 'text-halo-width', 1.4);
      if (l.paint['icon-opacity'] !== undefined) setPaint(l, 'icon-opacity', 0);
    }
    out.push(l);
  }
  style.layers = out;
  return style;
}
