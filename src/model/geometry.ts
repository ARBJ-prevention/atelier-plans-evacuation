import { getBuiltinSymbol } from '../symbols/library';
import { hereCallout } from './hereCallout';
import type { DoorElement, Element, Floor, Pt, SymbolElement, WindowElement } from './types';

export interface Rect { x: number; y: number; w: number; h: number }

export const emptyRect = (): Rect => ({ x: 0, y: 0, w: 0, h: 0 });

export function rectFromPoints(pts: Pt[]): Rect {
  if (!pts.length) return emptyRect();
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x; if (y < minY) minY = y;
    if (x > maxX) maxX = x; if (y > maxY) maxY = y;
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function unionRects(rects: Rect[]): Rect | null {
  if (!rects.length) return null;
  const pts: Pt[] = [];
  for (const r of rects) { pts.push([r.x, r.y], [r.x + r.w, r.y + r.h]); }
  return rectFromPoints(pts);
}

export function inflate(r: Rect, d: number): Rect {
  return { x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d };
}

export function rotatePoint([x, y]: Pt, [cx, cy]: Pt, deg: number): Pt {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  const dx = x - cx, dy = y - cy;
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
}

function boxCorners(cx: number, cy: number, w: number, h: number, rot: number): Pt[] {
  const c: Pt[] = [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]];
  return rot ? c.map((p) => rotatePoint(p, [cx, cy], rot)) : c;
}

/** Estimation de la largeur d'un texte (police sans empattement). */
export function textSize(text: string, fontSize: number, lineHeight = 1.25, letterSpacing = 0): { w: number; h: number } {
  const lines = text.split('\n');
  const longest = Math.max(1, ...lines.map((l) => l.length));
  return { w: longest * (fontSize * 0.56 + letterSpacing), h: fontSize * 1.2 + (lines.length - 1) * fontSize * lineHeight };
}

export function polygonArea(p: Pt[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length]; a += x0 * y1 - x1 * y0; }
  return Math.abs(a / 2);
}

export function legendSize(fontSize: number, count: number, columns = 1): { w: number; h: number } {
  const row = fontSize * 2;
  const cols = Math.max(1, columns);
  const rows = Math.max(1, Math.ceil(count / cols));
  return { w: fontSize * 18 * cols, h: fontSize * 2.2 + rows * row + fontSize * 0.6 };
}

export function doorDimensions(width: number) {
  return { gap: Math.max(6, width * 0.16), stroke: Math.max(2, width * 0.035) };
}

function doorBox(el: DoorElement, wallDepth?: number) {
  const w = el.width;
  const { gap: defaultGap, stroke } = doorDimensions(w);
  const gap = wallDepth ?? defaultGap;
  let halfWidth = w / 2;
  let top = -gap / 2;
  let bottom = gap / 2;
  switch (el.doorType) {
    case 'single':
    case 'double':
      halfWidth += stroke / 2;
      top = Math.min(top, -(el.doorType === 'single' ? w : w / 2) - stroke / 2);
      break;
    case 'sliding':
      halfWidth += stroke * 0.3;
      top = Math.min(top, -stroke * 2.5);
      bottom = Math.max(bottom, stroke * 2.5);
      break;
    case 'slidingDouble':
      halfWidth += stroke * 0.3;
      top = Math.min(top, -Math.max(stroke * 2.5, w * 0.2));
      bottom = Math.max(bottom, stroke * 2.5);
      break;
    case 'revolving':
      halfWidth += stroke * 0.3;
      top = Math.min(top, -halfWidth);
      bottom = Math.max(bottom, halfWidth);
      break;
    case 'swingBoth':
      halfWidth += stroke / 2;
      top = Math.min(top, -w - stroke / 2);
      bottom = Math.max(bottom, w + stroke / 2);
      break;
    case 'unequal':
      halfWidth += stroke / 2;
      top = Math.min(top, -(w * 2) / 3 - stroke / 2);
      break;
    case 'folding': case 'foldingDouble':
      halfWidth += stroke / 2;
      top = Math.min(top, -(el.doorType === 'folding' ? w : w / 2) * 0.4 - stroke);
      break;
    case 'pocket':
      halfWidth = w * 1.45;
      break;
    case 'garage':
      top = Math.min(top, -w * 0.45 - stroke);
      break;
  }
  return {
    cx: el.x,
    cy: el.y + (top + bottom) / 2 * (el.flipY ? -1 : 1),
    w: halfWidth * 2,
    h: bottom - top,
  };
}

/** Taille locale (non pivotée) d'un élément « boîte » et son centre. */
export function boxOf(el: Element, legendCount = 6, wallDepth?: number): { cx: number; cy: number; w: number; h: number } | null {
  switch (el.type) {
    case 'symbol': return { cx: el.x, cy: el.y, w: el.size * (el.stretchX ?? 1), h: el.size * (el.stretchY ?? 1) };
    case 'door': return doorBox(el, wallDepth);
    case 'window': return { cx: el.x, cy: el.y, w: el.width, h: el.depth };
    case 'shape': return { cx: el.x, cy: el.y, w: el.w, h: el.shape === 'line' ? Math.max(el.strokeWidth * 3, 6) : el.h };
    case 'stairs': return { cx: el.x, cy: el.y, w: el.w, h: el.h };
    case 'image': return { cx: el.x, cy: el.y, w: el.w, h: el.h };
    case 'text': {
      const s = textSize(el.uppercase ? el.text.toUpperCase() : el.text, el.fontSize, el.lineHeight, el.letterSpacing);
      const pad = el.background || el.border ? el.fontSize * el.padding : 0;
      const left = el.align === 'start' ? el.x : el.align === 'middle' ? el.x - s.w / 2 : el.x - s.w;
      return { cx: left + s.w / 2, cy: el.y + s.h / 2, w: s.w + 2 * pad, h: s.h + 2 * pad };
    }
    case 'legend': {
      const s = legendSize(el.fontSize, legendCount, el.columns);
      return { cx: el.x + s.w / 2, cy: el.y + s.h / 2, w: s.w, h: s.h };
    }
    default: return null;
  }
}

export const RESIZE_DIRECTIONS: readonly Pt[] = [
  [-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [1, 0], [0, 1], [-1, 0],
];

/** Redimensionne dans les axes de l'objet et conserve le point opposé dans le plan. */
export function resizeBoxElement(
  el: Element, direction: Pt, delta: Pt, proportional: boolean, legendCount = 6, wallDepth?: number,
): Element {
  const box = boxOf(el, legendCount, wallDepth);
  if (!box || !('x' in el)) return el;
  const [sx, sy] = direction;
  const angle = el.type === 'legend' ? 0 : el.rotation;
  const [dx, dy] = rotatePoint(delta, [0, 0], -angle);
  const dw = sx * dx, dh = sy * dy;
  const width = box.w + dw, height = box.h + dh;
  const corner = !!(sx && sy);
  const scale = corner
    ? 1 + (dw * box.w + dh * box.h) / (box.w ** 2 + box.h ** 2)
    : sx ? width / Math.max(1, box.w) : height / Math.max(1, box.h);
  let resized: typeof el;
  switch (el.type) {
    case 'symbol':
      resized = corner
        ? { ...el, size: Math.max(8, el.size * scale) }
        : sx ? { ...el, stretchX: Math.max(0.15, Math.min(12, width / el.size)) }
          : { ...el, stretchY: Math.max(0.15, Math.min(12, height / el.size)) };
      break;
    case 'image':
    case 'stairs':
    case 'shape': {
      const min = el.type === 'stairs' ? 20 : el.type === 'image' ? 10 : 6;
      if (el.type === 'shape' && el.shape === 'line') {
        resized = { ...el, w: Math.max(min, width) };
      } else if (corner && proportional) {
        const k = Math.max(scale, min / Math.min(el.w, el.h));
        resized = { ...el, w: el.w * k, h: el.h * k };
      } else {
        resized = { ...el, w: sx ? Math.max(min, width) : el.w, h: sy ? Math.max(min, height) : el.h };
      }
      break;
    }
    case 'window': {
      const k = Math.max(scale, 30 / el.width, 4 / el.depth);
      resized = corner && proportional
        ? { ...el, width: el.width * k, depth: el.depth * k }
        : { ...el, width: sx ? Math.max(30, width) : el.width, depth: sy ? Math.max(4, height) : el.depth };
      break;
    }
    case 'door':
      resized = { ...el, width: Math.max(30, el.width + dw) };
      break;
    case 'text': {
      const fontSize = Math.max(4, el.fontSize * scale);
      resized = { ...el, fontSize, letterSpacing: el.letterSpacing * fontSize / el.fontSize };
      break;
    }
    case 'legend':
      resized = { ...el, fontSize: Math.max(4, el.fontSize * scale) };
      break;
  }
  const nextBox = boxOf(resized, legendCount, wallDepth)!;
  const fixed = (item: typeof el, b: typeof box): Pt => {
    const pivot: Pt = item.type === 'text' || item.type === 'door' ? [item.x, item.y] : [b.cx, b.cy];
    const anchor: Pt = item.type === 'door'
      ? [item.x - sx * item.width / 2, item.y]
      : [b.cx - sx * b.w / 2, b.cy - sy * b.h / 2];
    return rotatePoint(anchor, pivot, angle);
  };
  const [x, y] = fixed(el, box);
  const [nextX, nextY] = fixed(resized, nextBox);
  return { ...resized, x: resized.x + x - nextX, y: resized.y + y - nextY };
}

/** Longueur lisible : « 4,25 m » une fois l'échelle étalonnée, sinon en unités plan. */
export function formatLength(u: number, unitsPerMeter: number): string {
  if (!(unitsPerMeter > 0)) return `${Math.round(u)} u`;
  const m = u / unitsPerMeter;
  return `${m.toFixed(m < 10 ? 2 : 1).replace('.', ',')} m`;
}

/** Tracé d'une cote : points mesurés, ligne de cote décalée, normale et angle du texte. */
export function dimensionGeometry(a: Pt, b: Pt, offset: number) {
  const len = distance(a, b);
  const ux = len ? (b[0] - a[0]) / len : 1, uy = len ? (b[1] - a[1]) / len : 0;
  const n: Pt = [-uy, ux];
  const a2: Pt = [a[0] + n[0] * offset, a[1] + n[1] * offset];
  const b2: Pt = [b[0] + n[0] * offset, b[1] + n[1] * offset];
  let angle = Math.atan2(uy, ux) * 180 / Math.PI;
  if (angle > 90.01) angle -= 180; else if (angle <= -89.99) angle += 180;
  return { len, u: [ux, uy] as Pt, n, a2, b2, mid: [(a2[0] + b2[0]) / 2, (a2[1] + b2[1]) / 2] as Pt, angle };
}

/** Décalage signé d'un point par rapport au segment a-b (pour placer la ligne de cote à la souris). */
export function dimensionOffsetAt(a: Pt, b: Pt, p: Pt): number {
  const { n } = dimensionGeometry(a, b, 0);
  return (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1];
}

export function elementBounds(el: Element, legendCount = 6): Rect {
  if (el.type === 'dimension' && el.points.length >= 2) {
    const g = dimensionGeometry(el.points[0], el.points[1], el.offset);
    return inflate(rectFromPoints([...el.points, g.a2, g.b2]), el.fontSize * 1.2);
  }
  if ('points' in el) {
    const r = rectFromPoints(el.points);
    const pad = el.type === 'wall' ? el.thickness / 2 : el.type === 'route' ? el.width * 1.5 : 0;
    return inflate(r, pad);
  }
  const b = boxOf(el, legendCount)!;
  const rotPivot: Pt = el.type === 'text' || el.type === 'door' ? [el.x, el.y] : [b.cx, b.cy];
  const corners = boxCorners(b.cx, b.cy, b.w, b.h, 0).map((p) => (el.rotation ? rotatePoint(p, rotPivot, el.rotation) : p));
  return rectFromPoints(corners);
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
}

export function rectContains(outer: Rect, inner: Rect): boolean {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
}

/** Déplace un élément (retourne une copie). */
export function translateElement<T extends Element>(el: T, dx: number, dy: number): T {
  if ('points' in el) return { ...el, points: el.points.map(([x, y]) => [x + dx, y + dy] as Pt) };
  return { ...el, x: (el as any).x + dx, y: (el as any).y + dy };
}

/** Fait pivoter un élément autour d'un point (retourne une copie). */
export function rotateElementAround<T extends Element>(el: T, pivot: Pt, deg: number): T {
  if ('points' in el) return { ...el, points: el.points.map((p) => rotatePoint(p, pivot, deg)) };
  const [nx, ny] = rotatePoint([(el as any).x, (el as any).y], pivot, deg);
  return { ...el, x: nx, y: ny, rotation: normAngle(el.rotation + deg) };
}

/** Agrandit / réduit un élément de `k` autour d'un point fixe (retourne une copie). */
export function scaleElementAround<T extends Element>(el: T, anchor: Pt, k: number): T {
  const sc = (p: Pt): Pt => [anchor[0] + (p[0] - anchor[0]) * k, anchor[1] + (p[1] - anchor[1]) * k];
  const e = el as any;
  if ('points' in el) {
    const out: any = { ...el, points: el.points.map(sc) };
    if (el.type === 'wall') out.thickness = e.thickness * k;
    if (el.type === 'route') out.width = e.width * k;
    return out;
  }
  const [x, y] = sc([e.x, e.y]);
  const out: any = { ...el, x, y };
  for (const key of ['size', 'w', 'h', 'width', 'depth', 'fontSize', 'labelSize', 'letterSpacing']) {
    if (typeof e[key] === 'number') out[key] = e[key] * k;
  }
  return out;
}

export function normAngle(a: number): number {
  let r = a % 360;
  if (r < 0) r += 360;
  return Math.round(r * 100) / 100;
}

export function rectCenter(r: Rect): Pt { return [r.x + r.w / 2, r.y + r.h / 2]; }

export function distance(a: Pt, b: Pt): number { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

export function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  if (!l2) return distance(p, a);
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return distance(p, [a[0] + t * dx, a[1] + t * dy]);
}

/** Contrainte à 45° (touche Maj pendant le dessin). */
export function constrain45(from: Pt, to: Pt): Pt {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  const len = Math.hypot(dx, dy);
  const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  return [from[0] + Math.cos(ang) * len, from[1] + Math.sin(ang) * len];
}

/**
 * Rectitude d'un segment : angle à l'écran (0° = horizontal, 90° = vertical), direction droite la plus
 * proche (multiple de 45°) et écart en degrés par rapport à elle.
 */
export function segmentStraightness(a: Pt, b: Pt): { angle: number; nearest: number; deviation: number } {
  let angle = (Math.atan2(-(b[1] - a[1]), b[0] - a[0]) * 180) / Math.PI;
  angle = ((angle % 180) + 180) % 180;
  const nearest = (Math.round(angle / 45) * 45) % 180;
  let deviation = Math.abs(angle - nearest);
  if (deviation > 90) deviation = 180 - deviation;
  return { angle, nearest, deviation };
}

/** Libellé court : « horizontal », « vertical », « 45° », avec l'écart s'il dépasse 0,05°. */
export function straightnessLabel(a: Pt, b: Pt): { text: string; straight: boolean } {
  const { angle, nearest, deviation } = segmentStraightness(a, b);
  const name = nearest === 0 ? 'horizontal' : nearest === 90 ? 'vertical' : `${nearest}°`;
  const fr = (v: number, d = 1) => v.toFixed(d).replace('.', ',');
  if (deviation < 0.05) return { text: `${name} ✓`, straight: true };
  return { text: `${fr(angle)}° · écart ${fr(deviation)}° / ${name}`, straight: false };
}

/** Redresse chaque segment sur le multiple de 45° le plus proche, longueurs conservées, premier point fixe. */
export function straightenPolyline(points: Pt[]): Pt[] {
  const out: Pt[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = out[i - 1];
    out.push(constrain45(prev, [prev[0] + points[i][0] - points[i - 1][0], prev[1] + points[i][1] - points[i - 1][1]]));
  }
  return out;
}

export function snapToGrid(p: Pt, size: number): Pt {
  return [Math.round(p[0] / size) * size, Math.round(p[1] / size) * size];
}

/** Nombre de quarts de tour (0 à 3) d'une rotation en degrés. */
export function quarterTurns(rotation = 0): number {
  return ((Math.round(rotation / 90) % 4) + 4) % 4;
}

/**
 * Passe les côtés collés (repère du plan) au repère du dessin du panneau : le dessin est d'abord
 * retourné (miroirs), puis tourné. Un côté local est fusionné si sa direction finale l'est.
 */
export function fuseSidesLocal(near: FuseSides, rotation = 0, flipX = false, flipY = false): FuseSides {
  const dir: Record<keyof FuseSides, [number, number]> = { r: [1, 0], b: [0, 1], l: [-1, 0], t: [0, -1] };
  const q = quarterTurns(rotation);
  const world = ([x, y]: [number, number]): keyof FuseSides => {
    let vx = flipX ? -x : x, vy = flipY ? -y : y;
    for (let i = 0; i < q; i++) [vx, vy] = [-vy, vx]; // +90° à l'écran (y vers le bas)
    return vx > 0 ? 'r' : vx < 0 ? 'l' : vy > 0 ? 'b' : 't';
  };
  return { l: near[world(dir.l)], r: near[world(dir.r)], t: near[world(dir.t)], b: near[world(dir.b)] };
}

export interface FuseSides { l: boolean; r: boolean; t: boolean; b: boolean }

/** Panneau pouvant être fusionné (signal carré non tourné, hors symboles de plan). */
function fusable(el: SymbolElement): boolean {
  if (el.fuse === false || el.halo) return false;
  if (((el.rotation || 0) % 90 + 90) % 90 !== 0) return false; // quart de tour accepté (flèche vers le bas…)
  return !getBuiltinSymbol(el.symbolId)?.planSymbol && !el.symbolId.startsWith('you-are-here') && el.symbolId !== 'north';
}

/**
 * Côtés d'un panneau collés à un autre panneau (écart ≤ 8 % de la taille, recouvrement ≥ 50 % sur l'autre axe).
 * Sur ces côtés, le rendu supprime le liseré blanc pour que les deux panneaux paraissent n'en former qu'un.
 */
export function symbolFuseSides(el: SymbolElement, floor: Floor | null | undefined, variantId: string): FuseSides {
  const out: FuseSides = { l: false, r: false, t: false, b: false };
  if (!floor || !fusable(el)) return out;
  const dims = (e: SymbolElement) => {
    const sw = e.size * (e.stretchX ?? 1), sh = e.size * (e.stretchY ?? 1);
    return quarterTurns(e.rotation) % 2 ? [sh, sw] : [sw, sh];
  };
  const [w, h] = dims(el);
  const a = { x0: el.x - w / 2, x1: el.x + w / 2, y0: el.y - h / 2, y1: el.y + h / 2 };
  for (const o of floor.elements) {
    if (o.type !== 'symbol' || o.id === el.id || o.layer !== el.layer || !isVisibleInVariant(o, variantId) || !fusable(o)) continue;
    const [ow, oh] = dims(o);
    const b = { x0: o.x - ow / 2, x1: o.x + ow / 2, y0: o.y - oh / 2, y1: o.y + oh / 2 };
    const tol = 0.08 * Math.min(el.size, o.size);
    const overlapY = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    const overlapX = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
    const minH = Math.min(h, oh), minW = Math.min(w, ow);
    if (overlapY >= 0.5 * minH) {
      if (Math.abs(b.x0 - a.x1) <= tol) out.r = true;
      if (Math.abs(a.x0 - b.x1) <= tol) out.l = true;
    }
    if (overlapX >= 0.5 * minW) {
      if (Math.abs(b.y0 - a.y1) <= tol) out.b = true;
      if (Math.abs(a.y0 - b.y1) <= tol) out.t = true;
    }
  }
  return out;
}

export function isVisibleInVariant(el: Element, variantId: string): boolean {
  return el.variantId ? el.variantId === variantId : !el.excludedVariantIds?.includes(variantId);
}

function* visibleWalls(floor: Floor, variantId: string, exclude: Set<string>) {
  for (const el of floor.elements) {
    if (el.type === 'wall' && el.points.length >= 2 && !exclude.has(el.id) && isVisibleInVariant(el, variantId)) yield el;
  }
}

/**
 * Tracé droit (Maj) d'un mur : direction arrondie à 45° depuis `from`, puis arrêt sur l'axe du mur
 * visé le long de cette direction, pour que le nouveau mur s'imbrique sans dépasser.
 */
export function constrainWallTo45(
  floor: Floor, variantId: string, from: Pt, to: Pt, tolerance: number, exclude: Set<string> = new Set(), ownThickness = 0,
): Pt {
  const c = constrain45(from, to);
  const len = distance(from, c);
  if (!len) return c;
  const dx = (c[0] - from[0]) / len, dy = (c[1] - from[1]) / len;
  let best: Pt = c, bestGap = Infinity;
  for (const w of visibleWalls(floor, variantId, exclude)) {
    const reach = tolerance + ((w.thickness || 0) + ownThickness) / 2;
    const n = w.points.length, segs = w.closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = w.points[i], b = w.points[(i + 1) % n];
      const ex = b[0] - a[0], ey = b[1] - a[1];
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9 * Math.hypot(ex, ey)) continue; // parallèle
      const t = ((a[0] - from[0]) * ey - (a[1] - from[1]) * ex) / den; // distance le long du tracé
      const u = ((a[0] - from[0]) * dy - (a[1] - from[1]) * dx) / den; // position sur le segment visé
      if (t <= 0.5 || u < -1e-6 || u > 1 + 1e-6) continue;
      const gap = Math.abs(t - len);
      if (gap <= reach && gap < bestGap) { bestGap = gap; best = [from[0] + dx * t, from[1] + dy * t]; }
    }
  }
  return best;
}

/** Lignes des deux faces d'un segment de mur (décalées de ± épaisseur/2), prolongées loin de part et d'autre. */
function wallFaceLines(a: Pt, b: Pt, thickness: number): [Pt, Pt][] {
  const L = distance(a, b);
  if (!L) return [];
  const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, h = thickness / 2, far = 1e5;
  return [h, -h].map((o): [Pt, Pt] => {
    const ox = -uy * o, oy = ux * o;
    return [[a[0] + ox - ux * far, a[1] + oy - uy * far], [b[0] + ox + ux * far, b[1] + oy + uy * far]];
  });
}

/**
 * Aimantation d'un point de mur sur les autres murs : une extrémité ou un angle proche en priorité,
 * sinon le point le plus proche de l'axe d'un mur (jonction en T). `tolerance` en unités plan.
 * La portée tient compte des épaisseurs (celle du mur visé et `ownThickness`, celle du mur manipulé) :
 * deux murs épais dont les bords se touchent s'accrochent même si leurs axes restent éloignés.
 * `faces` : lignes des faces du mur visé, à afficher comme repères d'alignement.
 */
export function snapPointToWalls(
  floor: Floor, variantId: string, p: Pt, tolerance: number, exclude: Set<string> = new Set(), ownThickness = 0,
): { point: Pt; kind: 'end' | 'axis'; faces: [Pt, Pt][] } | null {
  let end: Pt | null = null, bestEnd = Infinity;
  for (const w of visibleWalls(floor, variantId, exclude)) {
    const reach = tolerance + 0.75 * ((w.thickness || 0) + ownThickness);
    for (const v of w.points) {
      const d = distance(p, v);
      if (d <= reach && d < bestEnd) { bestEnd = d; end = v; }
    }
  }
  if (end) {
    const at = end as Pt, faces: [Pt, Pt][] = [];
    // repères : faces de tous les segments qui partent de ce sommet (angle partagé par plusieurs murs)
    for (const w of visibleWalls(floor, variantId, exclude)) {
      const n = w.points.length;
      w.points.forEach((v, i) => {
        if (distance(v, at) > 1e-6) return;
        const prev = i > 0 ? w.points[i - 1] : w.closed ? w.points[n - 1] : undefined;
        const next = i < n - 1 ? w.points[i + 1] : w.closed ? w.points[0] : undefined;
        if (prev) faces.push(...wallFaceLines(prev, v, w.thickness || 0));
        if (next) faces.push(...wallFaceLines(v, next, w.thickness || 0));
      });
    }
    return { point: [at[0], at[1]], kind: 'end', faces };
  }
  let axis: { q: Pt; faces: [Pt, Pt][] } | null = null, bestAxis = Infinity;
  for (const w of visibleWalls(floor, variantId, exclude)) {
    const reach = tolerance + ((w.thickness || 0) + ownThickness) / 2;
    const n = w.points.length, segs = w.closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = w.points[i], b = w.points[(i + 1) % n];
      const abx = b[0] - a[0], aby = b[1] - a[1], L2 = abx * abx + aby * aby;
      if (!L2) continue;
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby) / L2));
      const q: Pt = [a[0] + abx * t, a[1] + aby * t];
      const d = distance(p, q);
      if (d <= reach && d < bestAxis) { bestAxis = d; axis = { q, faces: wallFaceLines(a, b, w.thickness || 0) }; }
    }
  }
  if (!axis) return null;
  const { q, faces } = axis as { q: Pt; faces: [Pt, Pt][] };
  return { point: q, kind: 'axis', faces };
}

/**
 * Murs raccordés à un point : sommets d'autres murs confondus avec lui, et (avec `segment`) extrémités
 * d'autres murs posées sur ce segment (jonctions en T). Sert à les faire suivre quand on déplace un mur.
 */
export function wallJoints(
  floor: Floor, variantId: string, owner: string, at: Pt, segment?: [Pt, Pt], tolerance = 0.75,
): { id: string; index: number; orig: Pt }[] {
  const out: { id: string; index: number; orig: Pt }[] = [];
  for (const w of visibleWalls(floor, variantId, new Set([owner]))) {
    w.points.forEach((v, index) => {
      const isEnd = !w.closed && (index === 0 || index === w.points.length - 1);
      let joined = distance(v, at) <= tolerance;
      if (!joined && segment && isEnd) {
        const [a, b] = segment, abx = b[0] - a[0], aby = b[1] - a[1], L2 = abx * abx + aby * aby;
        const t = L2 ? ((v[0] - a[0]) * abx + (v[1] - a[1]) * aby) / L2 : -1;
        joined = t >= 0 && t <= 1 && distance(v, [a[0] + abx * t, a[1] + aby * t]) <= tolerance;
      }
      if (joined) out.push({ id: w.id, index, orig: [v[0], v[1]] });
    });
  }
  return out;
}

export const DEFAULT_SYMBOL_WALL_GAP = 6;
const SYMBOL_WALL_SNAP_RANGE = 50;

/** Aimante le pictogramme à la distance de retrait, du côté indiqué par le pointeur. */
export function snapSymbolToWalls(
  floor: Floor, variantId: string, symbol: SymbolElement,
  { at = [symbol.x, symbol.y], gap, neighbors = false }: { at?: Pt; gap: number; neighbors?: boolean },
): SymbolElement {
  if (getBuiltinSymbol(symbol.symbolId)?.planSymbol) return symbol;
  const halfSize = symbol.size * (symbol.halo ? 0.63 : 0.5);
  const halfW = halfSize * (symbol.stretchX ?? 1);
  const halfH = halfSize * (symbol.stretchY ?? 1);
  const radius = Math.hypot(halfW, halfH) + DEFAULT_SYMBOL_WALL_GAP;
  const targets = [];
  for (const { a, b, length, depth: thickness } of visibleWallSegments(floor, variantId)) {
    const depth = thickness / 2;
    const nearby = 2 * (radius + Math.SQRT2 * depth + SYMBOL_WALL_SNAP_RANGE);
    if (distToSegment(at, a, b) > nearby) continue;
    const [ax, ay] = a;
    const ux = (b[0] - ax) / length, uy = (b[1] - ay) / length;
    const [sx, sy] = rotatePoint([ux, uy], [0, 0], -symbol.rotation);
    const face = halfW * Math.abs(sy) + halfH * Math.abs(sx) + depth;
    const endReach = halfW * Math.abs(sx) + halfH * Math.abs(sy) + depth + DEFAULT_SYMBOL_WALL_GAP;
    const across = (at[1] - ay) * ux - (at[0] - ax) * uy;
    const along = (at[0] - ax) * ux + (at[1] - ay) * uy;
    // La détection du mur est indépendante du retrait choisi.
    const offset = Math.abs(Math.abs(across) - (face + DEFAULT_SYMBOL_WALL_GAP));
    if (offset > SYMBOL_WALL_SNAP_RANGE || along <= -endReach || along >= length + endReach) continue;
    const side = Math.sign(across) || 1;
    targets.push({ ax, ay, ux, uy, side, reach: face + gap, offset });
  }

  targets.sort((a, b) => a.offset - b.offset);
  const primary = targets[0];
  let x = symbol.x, y = symbol.y;
  if (primary) {
    const push = primary.reach * primary.side - ((symbol.y - primary.ay) * primary.ux - (symbol.x - primary.ax) * primary.uy);
    x -= push * primary.uy;
    y += push * primary.ux;
  }
  // Longer le premier mur pour rejoindre le second et conserver les deux retraits.
  const secondary = primary && targets.find((s) => Math.abs(s.ux * primary.uy - s.uy * primary.ux) >= 0.5);
  if (primary && secondary) {
    const push = secondary.reach * secondary.side - ((y - secondary.ay) * secondary.ux - (x - secondary.ax) * secondary.uy);
    const along = push / (secondary.ux * primary.uy - secondary.uy * primary.ux);
    x += along * primary.ux;
    y += along * primary.uy;
  }
  // Pictogrammes voisins : on se cale à côté avec le même retrait, sans chevauchement.
  const lockX = !!primary && Math.abs(primary.uy) > 0.7;
  const lockY = !!primary && Math.abs(primary.ux) > 0.7;
  if (neighbors) for (const o of floor.elements) {
    if (o.type !== 'symbol' || o.id === symbol.id || !isVisibleInVariant(o, variantId)) continue;
    if (getBuiltinSymbol(o.symbolId)?.planSymbol) continue;
    const oh = o.size * (o.halo ? 0.63 : 0.5);
    const ow = oh * (o.stretchX ?? 1) + halfW + gap, oH = oh * (o.stretchY ?? 1) + halfH + gap;
    const ddx = x - o.x, ddy = y - o.y;
    const range = SYMBOL_WALL_SNAP_RANGE / 2;
    if (Math.abs(ddx) >= ow + range || Math.abs(ddy) >= oH + range) continue;
    const overlapX = Math.abs(ddx) < ow - gap, overlapY = Math.abs(ddy) < oH - gap;
    const pushX = (Math.sign(ddx) || 1) * ow - ddx, pushY = (Math.sign(ddy) || 1) * oH - ddy;
    const canX = !lockX && overlapY, canY = !lockY && overlapX;
    if (canX && (!canY || Math.abs(pushX) <= Math.abs(pushY))) x += pushX;
    else if (canY) y += pushY;
  }
  return x === symbol.x && y === symbol.y ? symbol : { ...symbol, x, y };
}

/**
 * Largeur libre entre deux murs parallèles qui encadrent le point (couloir) :
 * distance entre les faces intérieures, ou null si le point n'est pas encadré.
 */
/**
 * Le point est-il dans un couloir (et pas dans un local) ? Si l'étage a des zones de couleur
 * (voies de circulation coloriées), le point doit être dans l'une d'elles ; sinon, on retient
 * un passage étroit (2,5 m au plus entre les murs). Renvoie la largeur maximale à chercher, ou 0.
 */
export function corridorSearchWidth(floor: Floor, variantId: string, at: Pt): number {
  const upm = floor.unitsPerMeter > 0 ? floor.unitsPerMeter : 100;
  const zones = floor.elements.filter((e) => e.type === 'area' && e.kind !== 'room' && isVisibleInVariant(e, variantId)
    && !!e.fill && e.fill !== 'none' && !/^#?f{3}(f{3})?$/i.test(e.fill) && e.fillOpacity > 0) as { points: Pt[] }[];
  if (!zones.length) return upm * 2.5;
  const inside = (poly: Pt[]) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > at[1]) !== (yj > at[1]) && at[0] < ((xj - xi) * (at[1] - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  return zones.some((z) => inside(z.points)) ? upm * 4 : 0;
}

/**
 * Milieu du couloir : ramène le point à égale distance des deux murs parallèles
 * qui l'encadrent (le plus étroit des passages trouvés), ou null s'il n'est pas encadré.
 */
export function corridorCenterAt(floor: Floor, variantId: string, at: Pt, maxWidth: number,
  /** Rempli si trouvé : faces des deux murs (en face du point centré) pour afficher le repère. */
  info?: { faceA?: Pt; faceB?: Pt }): Pt | null {
  const sides = new Map<number, { neg: number; pos: number; n: Pt }>();
  for (const { a, b, length, depth } of visibleWallSegments(floor, variantId)) {
    let ux = (b[0] - a[0]) / length, uy = (b[1] - a[1]) / length;
    const along = (at[0] - a[0]) * ux + (at[1] - a[1]) * uy;
    if (along < 0 || along > length) continue;
    const raw = Math.round((Math.atan2(uy, ux) * 180 / Math.PI) / 5) * 5;
    const norm = ((raw % 360) + 360) % 360;
    if (norm >= 180) { ux = -ux; uy = -uy; }
    const ang = norm % 180;
    // across > 0 : le mur est du côté n = (uy, -ux) par rapport au point
    const across = (at[1] - a[1]) * ux - (at[0] - a[0]) * uy;
    const face = Math.abs(across) - depth / 2;
    if (face <= 0 || face > maxWidth) continue;
    const cur = sides.get(ang) ?? { neg: Infinity, pos: Infinity, n: [uy, -ux] as Pt };
    if (across > 0) cur.pos = Math.min(cur.pos, face); else cur.neg = Math.min(cur.neg, face);
    sides.set(ang, cur);
  }
  let best: { w: number; shift: Pt; n: Pt } | null = null;
  for (const { neg, pos, n } of sides.values()) {
    const w = neg + pos;
    if (!Number.isFinite(w) || w > maxWidth || (best && w >= best.w)) continue;
    // pos : mur côté n, neg : mur côté opposé ; on se décale vers le plus éloigné
    const d = (pos - neg) / 2;
    best = { w, shift: [n[0] * d, n[1] * d], n };
  }
  if (!best) return null;
  const c: Pt = [at[0] + best.shift[0], at[1] + best.shift[1]];
  if (info) {
    const h = best.w / 2;
    info.faceA = [c[0] + best.n[0] * h, c[1] + best.n[1] * h];
    info.faceB = [c[0] - best.n[0] * h, c[1] - best.n[1] * h];
  }
  return c;
}

export function corridorWidthAt(floor: Floor, variantId: string, at: Pt, maxWidth: number): number | null {
  // faces les plus proches de chaque côté, par orientation de mur (arrondie à 5°)
  const sides = new Map<number, { neg: number; pos: number }>();
  for (const { a, b, length, depth } of visibleWallSegments(floor, variantId)) {
    const ux = (b[0] - a[0]) / length, uy = (b[1] - a[1]) / length;
    const along = (at[0] - a[0]) * ux + (at[1] - a[1]) * uy;
    if (along < 0 || along > length) continue;
    const across = (at[1] - a[1]) * ux - (at[0] - a[0]) * uy;
    const face = Math.abs(across) - depth / 2;
    if (face <= 0 || face > maxWidth) continue;
    // orientation commune aux deux sens du mur (0–180°, arrondie à 5°) ; le côté
    // du point s'inverse quand on retourne le sens du mur
    const raw = Math.round((Math.atan2(uy, ux) * 180 / Math.PI) / 5) * 5;
    const norm = ((raw % 360) + 360) % 360;
    const flip = norm >= 180;
    const ang = norm % 180;
    const side = (across > 0) !== flip ? 'pos' : 'neg';
    const cur = sides.get(ang) ?? { neg: Infinity, pos: Infinity };
    cur[side] = Math.min(cur[side], face);
    sides.set(ang, cur);
  }
  let best: number | null = null;
  for (const { neg, pos } of sides.values()) {
    const w = neg + pos;
    if (Number.isFinite(w) && w <= maxWidth && (best === null || w < best)) best = w;
  }
  return best;
}

function* visibleWallSegments(floor: Floor, variantId: string) {
  const visibleLayers = new Set(floor.layers.filter((layer) => layer.visible).map((layer) => layer.id));
  for (const wall of floor.elements) {
    if (wall.type !== 'wall' || !visibleLayers.has(wall.layer) || !isVisibleInVariant(wall, variantId)) continue;
    const segmentCount = wall.closed ? wall.points.length : wall.points.length - 1;
    for (let i = 0; i < segmentCount; i++) {
      const a = wall.points[i], b = wall.points[(i + 1) % wall.points.length];
      const length = distance(a, b);
      if (length) yield { a, b, length, depth: wall.thickness };
    }
  }
}

/**
 * Tronçons de murs pour poser une ouverture : les tronçons alignés et bout à bout (même épaisseur), d'un
 * même mur ou de murs différents (mur ajouté contre un mur existant, mur tracé en plusieurs clics,
 * murs importés coupés en morceaux), sont réunis en un seul tronçon continu.
 */
function openingWallSegments(floor: Floor, variantId: string) {
  const segs = [...visibleWallSegments(floor, variantId)].map((s) => ({ a: s.a as Pt, b: s.b as Pt, depth: s.depth }));
  const tol = Math.max(0.5, (floor.unitsPerMeter > 0 ? floor.unitsPerMeter : 50) * 0.02);
  const aligned = (s: { a: Pt; b: Pt }, p: Pt) => {
    const L = distance(s.a, s.b);
    return Math.abs((p[0] - s.a[0]) * (s.b[1] - s.a[1]) - (p[1] - s.a[1]) * (s.b[0] - s.a[0])) / L <= tol;
  };
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
      const s = segs[i], t = segs[j];
      if (Math.abs(s.depth - t.depth) > tol || !aligned(s, t.a) || !aligned(s, t.b)) continue;
      // les deux tronçons doivent se toucher ou se chevaucher sur leur axe
      const L = distance(s.a, s.b), ux = (s.b[0] - s.a[0]) / L, uy = (s.b[1] - s.a[1]) / L;
      const pr = (p: Pt) => (p[0] - s.a[0]) * ux + (p[1] - s.a[1]) * uy;
      const t0 = Math.min(pr(t.a), pr(t.b)), t1 = Math.max(pr(t.a), pr(t.b));
      if (t0 > L + tol || t1 < -tol) continue;
      const lo = Math.min(0, t0), hi = Math.max(L, t1);
      segs[i] = { a: [s.a[0] + ux * lo, s.a[1] + uy * lo], b: [s.a[0] + ux * hi, s.a[1] + uy * hi], depth: Math.max(s.depth, t.depth) };
      segs.splice(j, 1);
      merged = true;
      break outer;
    }
  }
  return segs.map((s) => ({ ...s, length: distance(s.a, s.b) })).filter((s) => s.length > 0);
}

function openingTurn(angle: number, rotation: number): number {
  // Les deux sens d'un même mur sont équivalents.
  return angle - rotation - 180 * Math.round((angle - rotation) / 180);
}

/**
 * Une porte ou fenêtre posée sur un mur doit être dessinée au-dessus des murs (sinon le mur la recouvre).
 * Si un mur du même calque vient après elle dans l'ordre de dessin, elle passe juste après le dernier.
 * Modifie le tableau ; renvoie vrai si l'ordre a changé.
 */
export function raiseOpeningAboveWalls(elements: Element[], id: string): boolean {
  const from = elements.findIndex((el) => el.id === id);
  if (from === -1) return false;
  const opening = elements[from];
  let lastWall = -1;
  elements.forEach((el, i) => { if (el.type === 'wall' && el.layer === opening.layer) lastWall = i; });
  if (lastWall < from) return false;
  elements.splice(from, 1);
  elements.splice(lastWall, 0, opening); // lastWall a reculé d'une place : insertion juste après lui
  return true;
}

/** Avec une tolérance, cherche un point de pose. Sans tolérance, retrouve le mur d'une ouverture déjà alignée. */
export function openingWallFit(
  floor: Floor, variantId: string, opening: Pick<DoorElement | WindowElement, 'x' | 'y' | 'width' | 'rotation'>, snapDistance?: number,
) {
  const halfWidth = opening.width / 2;
  let best: { x: number; y: number; rotation: number; depth: number } | undefined;
  let bestDistance = Infinity;
  let bestTurn = Infinity;
  for (const { a: [ax, ay], b: [bx, by], length, depth } of openingWallSegments(floor, variantId)) {
    if (length < opening.width) continue;
    const ux = (bx - ax) / length, uy = (by - ay) / length;
    const along = (opening.x - ax) * ux + (opening.y - ay) * uy;
    const nearest = Math.max(0, Math.min(length, along));
    const dist = Math.hypot(opening.x - ax - nearest * ux, opening.y - ay - nearest * uy);
    const turn = openingTurn(Math.atan2(uy, ux) * 180 / Math.PI, opening.rotation);
    if (snapDistance === undefined) {
      if (dist > 0.01 || Math.abs(turn) > 0.01 || along < halfWidth - 0.01 || along > length - halfWidth + 0.01) continue;
    } else if (dist > depth / 2 + snapDistance) continue;
    if (dist > bestDistance || (dist === bestDistance && Math.abs(turn) >= bestTurn)) continue;
    const center = Math.max(halfWidth, Math.min(length - halfWidth, along));
    best = { x: ax + center * ux, y: ay + center * uy, rotation: opening.rotation + turn, depth };
    bestDistance = dist;
    bestTurn = Math.abs(turn);
  }
  return best;
}

/** Longueur du tronçon de mur visé qui est trop court pour accueillir l'ouverture (sinon undefined). */
export function openingShortWall(
  floor: Floor, variantId: string, opening: Pick<DoorElement | WindowElement, 'x' | 'y' | 'width'>, snapDistance: number,
): number | undefined {
  let found: number | undefined;
  for (const { a: [ax, ay], b: [bx, by], length, depth } of openingWallSegments(floor, variantId)) {
    if (length >= opening.width) continue;
    const ux = (bx - ax) / length, uy = (by - ay) / length;
    const along = Math.max(0, Math.min(length, (opening.x - ax) * ux + (opening.y - ay) * uy));
    const dist = Math.hypot(opening.x - ax - along * ux, opening.y - ay - along * uy);
    if (dist <= depth / 2 + snapDistance) found = Math.max(found ?? 0, length);
  }
  return found;
}

/**
 * Mur qui porte une ouverture, avec une tolérance de quelques millimètres et d'un degré : une porte ou
 * une fenêtre très légèrement décalée de l'axe (mur retouché, arrondis) reste rattachée à son mur.
 * Renvoie la position exacte sur l'axe, l'angle du mur et son épaisseur.
 */
export function openingHostFit(floor: Floor, variantId: string, opening: Pick<DoorElement | WindowElement, 'x' | 'y' | 'width' | 'rotation'>) {
  const exact = openingWallFit(floor, variantId, opening);
  if (exact) return exact;
  const m = floor.unitsPerMeter > 0 ? floor.unitsPerMeter : 50;
  const tol = Math.max(1, 0.05 * m);
  const halfWidth = opening.width / 2;
  let best: { x: number; y: number; rotation: number; depth: number } | undefined;
  let bestDistance = Infinity;
  for (const { a: [ax, ay], b: [bx, by], length, depth } of visibleWallSegments(floor, variantId)) {
    if (length < opening.width - tol) continue;
    const ux = (bx - ax) / length, uy = (by - ay) / length;
    const turn = openingTurn(Math.atan2(uy, ux) * 180 / Math.PI, opening.rotation);
    if (Math.abs(turn) > 1) continue;
    const along = (opening.x - ax) * ux + (opening.y - ay) * uy;
    if (along < halfWidth - tol || along > length - halfWidth + tol) continue;
    const dist = Math.abs((opening.x - ax) * uy - (opening.y - ay) * ux);
    if (dist > tol || dist >= bestDistance) continue;
    const center = Math.max(halfWidth, Math.min(length - halfWidth, along));
    best = { x: ax + center * ux, y: ay + center * uy, rotation: opening.rotation + turn, depth };
    bestDistance = dist;
  }
  return best;
}

/** Accroche le bord déplacé, ou les deux bords lors d'un changement de largeur seul. */
export function windowResizeWallFit(floor: Floor, variantId: string, opening: WindowElement, side: number, tolerance: number) {
  const halfWidth = opening.width / 2;
  const [faceX, faceY] = rotatePoint([0, side || 1], [0, 0], opening.rotation);
  let best: { window: WindowElement; guides: [Pt, Pt][] } | undefined;
  let bestEdge = Infinity, bestOpposite = Infinity;
  for (const { a: [ax, ay], b: [bx, by], length, depth } of visibleWallSegments(floor, variantId)) {
    const ux = (bx - ax) / length, uy = (by - ay) / length;
    const turn = openingTurn(Math.atan2(uy, ux) * 180 / Math.PI, opening.rotation);
    if (Math.abs(turn) > 5) continue;
    const along = (opening.x - ax) * ux + (opening.y - ay) * uy;
    if (along < halfWidth - 0.001 || along > length - halfWidth + 0.001) continue;
    const across = (opening.y - ay) * ux - (opening.x - ax) * uy;
    const halfDepth = depth / 2;
    if (Math.abs(across) > halfDepth) continue;

    const faceProjection = faceY * ux - faceX * uy;
    const faceOffset = faceProjection * opening.depth / 2;
    const target = Math.sign(faceProjection) * halfDepth;
    const tilt = Math.abs(faceX * ux + faceY * uy) * halfWidth;
    const movedEdge = Math.abs(across + faceOffset - target);
    const opposite = Math.abs(across - faceOffset + target);
    const edge = (side ? movedEdge : Math.max(movedEdge, opposite)) + tilt;
    if (edge > Math.min(tolerance, halfDepth) || edge > bestEdge || (edge === bestEdge && opposite >= bestOpposite)) continue;

    best = {
      window: { ...opening, x: ax + along * ux, y: ay + along * uy, rotation: opening.rotation + turn, depth },
      guides: [-halfDepth, halfDepth].map((offset): [Pt, Pt] => [
        [ax - uy * offset, ay + ux * offset], [bx - uy * offset, by + ux * offset],
      ]),
    };
    bestEdge = edge;
    bestOpposite = opposite;
  }
  return best;
}

export function windowFrameWidth(width: number, depth: number): number {
  return Math.min(width / 2, depth / 2, Math.max(1, depth * 0.12));
}

/** Aligne le bord intérieur du jambage sur la face d'un mur transversal. */
export function windowGlassWallFit(floor: Floor, variantId: string, opening: WindowElement, side: number, tolerance: number) {
  const [ux, uy] = rotatePoint([1, 0], [0, 0], opening.rotation);
  const frame = windowFrameWidth(opening.width, opening.depth);
  const glassEdge = side * (opening.width / 2 - frame);
  let best: { window: WindowElement; guide: [Pt, Pt] } | undefined;
  let closest = tolerance;
  for (const { a, b, length, depth } of visibleWallSegments(floor, variantId)) {
    const vx = (b[0] - a[0]) / length, vy = (b[1] - a[1]) / length;
    if (Math.abs(vx * ux + vy * uy) > 1e-6) continue;
    const along = (opening.x - a[0]) * vx + (opening.y - a[1]) * vy;
    if (along + opening.depth / 2 <= 0 || along - opening.depth / 2 >= length) continue;
    for (const offset of [-depth / 2, depth / 2]) {
      const edge = (a[0] - opening.x) * ux + (a[1] - opening.y) * uy + offset;
      const delta = edge - glassEdge;
      const width = opening.width + side * delta;
      if (Math.abs(delta) > closest || width < 30 || windowFrameWidth(width, opening.depth) !== frame) continue;
      const dx = ux * offset, dy = uy * offset;
      // Traverser le vitrage et prolonger le repère jusqu'au bout de la face du mur.
      const start = Math.min(0, along - opening.depth / 2), end = Math.max(length, along + opening.depth / 2);
      const point = (t: number): Pt => [a[0] + dx + vx * t, a[1] + dy + vy * t];
      best = {
        window: { ...opening, width, x: opening.x + ux * delta / 2, y: opening.y + uy * delta / 2 },
        guide: [point(start), point(end)],
      };
      closest = Math.abs(delta);
    }
  }
  return best;
}

/** Emprise totale de l'étage (fond + éléments visibles de la version). */
export function floorContentBounds(floor: Floor, variantId: string): Rect {
  const rects: Rect[] = [];
  if (floor.background) {
    const b = floor.background;
    const r = { x: b.x, y: b.y, w: b.naturalWidth * b.scale, h: b.naturalHeight * b.scale };
    // Étage tourné pour l'impression (render/orient.ts) : le fond est dessiné tourné autour de ce centre.
    const o = (floor as Floor & { orient?: { deg: number; cx: number; cy: number } }).orient;
    if (o && (o.deg === 90 || o.deg === 270)) {
      const c = Math.round(Math.cos(o.deg * Math.PI / 180)), s = Math.round(Math.sin(o.deg * Math.PI / 180));
      const mx = r.x + r.w / 2 - o.cx, my = r.y + r.h / 2 - o.cy;
      const nx = o.cx + mx * c - my * s, ny = o.cy + mx * s + my * c;
      rects.push({ x: nx - r.h / 2, y: ny - r.w / 2, w: r.h, h: r.w });
    } else if (o && o.deg === 180) rects.push({ x: 2 * o.cx - r.x - r.w, y: 2 * o.cy - r.y - r.h, w: r.w, h: r.h });
    else rects.push(r);
  }
  const visibleLayers = new Set(floor.layers.filter((l) => l.visible).map((l) => l.id));
  let legendItems: number | undefined;
  for (const el of floor.elements) {
    if (!visibleLayers.has(el.layer) || !isVisibleInVariant(el, variantId)) continue;
    if (el.type === 'legend') legendItems ??= usedSymbolIds(floor, variantId).length;
    rects.push(elementBounds(el, legendItems));
    const label = el.type === 'symbol' ? hereCallout(el, floor, variantId) : null;
    if (label) rects.push(inflate(label, label.fontSize * 0.15));
  }
  const u = unionRects(rects);
  return u && u.w > 0 && u.h > 0 ? inflate(u, Math.max(u.w, u.h) * 0.02) : { x: 0, y: 0, w: 1000, h: 700 };
}

/** Pictogrammes utilisés dans une version (pour la légende), dans l'ordre d'apparition. */
export function usedSymbolIds(floor: Floor, variantId: string): string[] {
  const visibleLayers = new Set(floor.layers.filter((l) => l.visible).map((l) => l.id));
  const ids: string[] = [];
  for (const el of floor.elements) {
    if (el.type === 'symbol' && visibleLayers.has(el.layer) && isVisibleInVariant(el, variantId) && !ids.includes(el.symbolId) && !getBuiltinSymbol(el.symbolId)?.planSymbol) {
      ids.push(el.symbolId);
    }
    // Les portes coupe-feu ont leur propre entrée de légende.
    if (el.type === 'door' && el.fireRated && visibleLayers.has(el.layer) && isVisibleInVariant(el, variantId)) {
      const symbolId = el.doorType === 'double' ? 'door-double-fire' : 'door-fire';
      if (!ids.includes(symbolId)) ids.push(symbolId);
    }
  }
  return ids;
}

export function polylineLength(pts: Pt[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += distance(pts[i - 1], pts[i]);
  return l;
}

/** Largeur de porte arrondie (pas en cm), en gardant fixe le montant opposé à la poignée tirée. */
export function roundDoorWidth<T extends { x: number; y: number; width: number; rotation: number }>(door: T, side: number, unitsPerMeter: number, stepCm: number): T {
  const step = (stepCm * unitsPerMeter) / 100;
  const width = Math.max(step, Math.round(door.width / step) * step);
  const shift = (side * (width - door.width)) / 2;
  const a = (door.rotation * Math.PI) / 180;
  return { ...door, width, x: door.x + Math.cos(a) * shift, y: door.y + Math.sin(a) * shift };
}
