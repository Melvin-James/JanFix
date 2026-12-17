import L from "leaflet";

export interface MapPinIconOptions {
  backgroundColor: string;
  borderColor: string;
  glyphColor?: string;
  scale?: number;
}

/**
 * Creates a crisp inline SVG pin DivIcon anchored at its bottom tip so custom
 * pins work consistently across Vite builds without static marker PNG resolution.
 */
export function createMapPinIcon({
  backgroundColor,
  borderColor,
  glyphColor = "#ffffff",
  scale = 1,
}: MapPinIconOptions): L.DivIcon {
  const width = Math.round(28 * scale);
  const height = Math.round(38 * scale);
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 28 38" aria-hidden="true" style="display:block;filter:drop-shadow(0 2px 4px rgba(15,23,42,0.35));">
      <path d="M14 1.5C7.096 1.5 1.5 7.096 1.5 14c0 9.485 10.676 20.514 11.823 21.669a.95.95 0 0 0 1.354 0C15.824 34.514 26.5 23.485 26.5 14 26.5 7.096 20.904 1.5 14 1.5Z" fill="${backgroundColor}" stroke="${borderColor}" stroke-width="2"/>
      <circle cx="14" cy="14" r="5" fill="${glyphColor}"/>
    </svg>
  `.trim();

  return L.divIcon({
    html: svg,
    className: "janfix-leaflet-pin-wrapper",
    iconSize: [width, height],
    iconAnchor: [Math.round(width / 2), height],
  });
}
