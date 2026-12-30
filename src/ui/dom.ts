type Props = Record<string, unknown> & { class?: string; onclick?: (e: MouseEvent) => void };
type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (key === 'class') el.className = String(value);
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value as EventListener);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  el.append(...children.filter((c): c is Node | string => c !== null && c !== undefined && c !== false));
  return el;
}

const paths = {
  pause: '<path d="M8 5v14M16 5v14"/>',
  hint: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
  undo: '<path d="M9 7 4.5 11.5 9 16"/><path d="M5 11.500h9a5 5 0 0 1 0 10h-3"/>',
  history: '<path d="M5 6h14M5 12h14M5 18h9"/>',
  symbols: '<path d="M8 21h8M9 21c.4-3 .8-5 .8-7h4.400c0 2 .4 4 .8 7M8.5 14h7"/><circle cx="12" cy="8.5" r="4"/>',
  classic: '<path d="M7 7h10l3.5 11h-17z"/><path d="M5.5 12.500h13M12 7v11"/>',
  battle: '<path d="M3 17h18"/><path d="M6 17v-5l2-2 2 2v5M14 17V9l2-3 2 3v8"/>',
  king: '<path d="M6 20h12M7 17 5.5 8.5l4 3L12 6l2.5 5.5 4-3L17 17z"/><path d="M12 6V3.500M10.8 4.600h2.4"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.500a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6"/>',
  camera: '<path d="M4 8h4l1.5-2.500h5L16 8h4v11H4z"/><circle cx="12" cy="13" r="3.3"/>',
  top: '<rect x="4.5" y="4.5" width="15" height="15"/><path d="M12 4.500v15M4.5 12h15"/>',
} as const;

export type IconName = keyof typeof paths;

export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = paths[name];
  return svg;
}
