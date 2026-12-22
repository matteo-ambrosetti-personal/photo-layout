import {
  BufferAttribute, BufferGeometry, CanvasTexture, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, DynamicDrawUsage, Group, HemisphereLight,
  Matrix4, Mesh, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion, Raycaster, RepeatWrapping, Scene, Sphere, SRGBColorSpace, Vector2, Vector3, Vector4, WebGLRenderer, type Texture,
} from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { SheetPicture } from './export';
import { Folding, smooth, type Creases, type FoldPlan, type Move, type P3, type Panel } from './folding';
import { Reading, type Tied } from './reading';
import type { PaperSort, PrintSheet, SheetLine, Size } from './types';

/** Everything the scene has to know about a book. */
export interface FoldModel {
  plan: FoldPlan;
  sheet: Size;
  /** The printed sheets, to find the cover and the cuts. */
  made: PrintSheet[];
  creases: Creases | null;
  mm: number;
  /** Its real thickness, when it is drawn thicker: it still moves like the real paper. */
  bends: number;
  /** Weight of the paper in g/m². */
  gsm: number;
  sort: PaperSort;
}

/** How each sort of paper takes the light. */
const SHINE: Record<PaperSort, { roughness: number }> = { plain: { roughness: 0.95 }, photo: { roughness: 0.38 }, art: { roughness: 1 } };
const ACCENT = '#0aa5b5';
/** Points along a rounded fold. */
const ROUND = 12;
const V = 24;

interface Leaf {
  panel: Panel;
  geometry: BufferGeometry;
  xs: number[];
  ys: number[];
  /** Where every point belongs in the finished book, front then back, and the pages it follows. */
  tied: Tied[];
  follows: number[];
}

/** Where the paper is trimmed, in the shut book. */
interface Trim {
  step: number;
  open: { at: number; keep: 1 | -1 } | null;
  top: number | null;
}

/** Camera and light go round the z axis: the paper lies on a table. `turn` is the way round, `lift` the height above it. */
const LYING = { turn: -0.22, lift: 0.95, zoom: 1 };
const STANDING = { turn: -0.35, lift: 0.62, zoom: 1 };
const READING = { turn: -0.12, lift: 0.88, zoom: 1 };
const UPRIGHT = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);

/** A linen table that fades away around the paper. */
function tableTop() {
  const size = 512;
  const [linen, fade] = [0, 1].map(() => Object.assign(document.createElement('canvas'), { width: size, height: size }).getContext('2d')!);
  const dots = linen.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const [x, y] = [i % size, Math.floor(i / size)];
    const weave = ((x >> 1) + (y >> 1)) % 2 ? 3 : -3;
    const v = weave + Math.random() * 9 + (Math.random() < 0.5 ? 0 : Math.sin(y * 0.9 + Math.random()) * 2);
    dots.data.set([226 + v, 221 + v, 211 + v, 255], 4 * i);
  }
  linen.putImageData(dots, 0, 0);
  const g = fade.createRadialGradient(size / 2, size / 2, size * 0.12, size / 2, size / 2, size / 2);
  for (const [at, v] of [[0, 255], [0.35, 235], [0.7, 90], [1, 0]]) g.addColorStop(at, `rgb(${v},${v},${v})`);
  fade.fillStyle = g;
  fade.fillRect(0, 0, size, size);
  const map = new CanvasTexture(linen.canvas);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = map.wrapT = RepeatWrapping;
  // One set of coordinates: the weave repeats, the fade does not.
  map.repeat.set(5, 5);
  return new MeshStandardMaterial({ map, alphaMap: new CanvasTexture(fade.canvas), transparent: true, depthWrite: false, roughness: 1 });
}

/** Draws the folding of a book. It only draws when something changes. */
export class FoldStage {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(V, 1, 40, 8000);
  private book = new Group();
  private light = new DirectionalLight('#ffffff', 2.1);
  private sky = new HemisphereLight('#ffffff', '#d8d4cc', 1.75);
  private table = new Mesh(new PlaneGeometry(1, 1), tableTop());
  private marks = new LineSegments2(new LineSegmentsGeometry(), new LineMaterial({ color: ACCENT, linewidth: 3 }));
  private blade = new Group();
  private staples: Mesh[] = [];
  private staplesAt: { panel: Panel; x: number; y: number; off: number }[] = [];
  private leaves: Leaf[] = [];
  private materials: { front: MeshStandardMaterial; back: MeshStandardMaterial }[] = [];
  private edge = new MeshStandardMaterial({ roughness: 1, side: DoubleSide, vertexColors: true });
  private textures: { front: Texture; lined: Texture; back: Texture | null }[] = [];
  private uTrim = { open: { value: new Vector4(0, 0, 0, 0) }, top: { value: new Vector4(0, 0, 0, 0) } };
  private trim: Trim | null = null;
  private model!: FoldModel;
  private folding!: Folding;
  private facing = new Quaternion();
  private where = { step: 0, t: 0 };
  private frame = 0;
  private aim = { ...LYING };
  private view = { ...LYING, centre: new Vector3(), radius: 0 };
  /** The finished book, once its pages can be turned. */
  private reading: Reading | null = null;
  private taken: { leaf: number; at: number; side: number; want: number; now: number } | null = null;
  private spineView = false;
  private turned = false;
  private last = 0;
  private watcher: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement, private onPages: (pages: { turned: number; of: number } | null) => void) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(2048, 2048);
    this.light.shadow.normalBias = 0.35;
    this.light.shadow.radius = 5;
    this.table.receiveShadow = true;
    this.table.renderOrder = -1;
    this.camera.up.set(0, 0, 1);
    const steel = new MeshStandardMaterial({ color: '#9aa1a5', roughness: 0.35, metalness: 0.7 });
    const tip = new Mesh(new ConeGeometry(2.4, 16, 4), steel);
    tip.rotation.x = -Math.PI / 2;
    tip.position.z = 8;
    const grip = new Mesh(new CylinderGeometry(3.4, 3.4, 60, 20), new MeshStandardMaterial({ color: ACCENT, roughness: 0.6 }));
    grip.rotation.x = Math.PI / 2;
    grip.position.z = 46;
    this.blade.add(tip, grip);
    this.blade.traverse((o) => (o.castShadow = true));
    this.blade.rotation.set(-0.5, 0.5, 0);
    for (let i = 0; i < 4; i++) {
      const wire = new Mesh(new CylinderGeometry(0.32, 0.32, 1, 10), steel);
      wire.castShadow = true;
      this.staples.push(wire);
    }
    this.book.add(this.marks, this.blade, ...this.staples);
    this.sky.position.set(0, 0, 1);
    this.scene.add(this.book, this.table, this.sky, this.light, this.light.target);
    this.watcher = new ResizeObserver(() => this.resize());
    this.watcher.observe(canvas.parentElement!);
    canvas.addEventListener('pointerdown', this.down);
    canvas.addEventListener('wheel', this.wheel, { passive: false });
    this.resize();
  }

  setModel(model: FoldModel): void {
    this.shutBook();
    this.model = model;
    const { plan, sheet, made, mm, sort } = model;
    this.folding = new Folding(plan, sheet, made.length, mm, model.creases);
    for (const l of this.leaves) l.geometry.dispose();
    for (const m of [...this.book.children]) if (m instanceof Mesh && m.userData.leaf) this.book.remove(m);
    for (const m of this.materials) [m.front, m.back].forEach((x) => x.dispose());
    this.materials = made.map(() => ({ front: this.paper(sort), back: this.paper(sort) }));
    this.trimmed(this.edge);
    this.leaves = this.folding.panels().map((panel) => this.leaf(panel));
    this.findCover();
    this.findStaples();
    this.findTrim();
    // The last pictures stay on until the new ones are drawn.
    if (this.textures.length === made.length) this.dress();
    else this.setPictures(null);
    this.view.radius = 0;
    this.show(this.where);
  }

  /** The sheets as printed. Without them the paper is white. */
  setPictures(pictures: SheetPicture[] | null): void {
    const make = (c: OffscreenCanvas) => {
      const t = new CanvasTexture(c);
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      return t;
    };
    for (const t of this.textures) [t.front, t.lined, t.back].forEach((x) => x?.dispose());
    this.textures = (pictures ?? []).map((p) => ({ front: make(p.front), lined: make(p.lined), back: p.back && make(p.back) }));
    this.dress();
    this.redraw();
  }

  /** Lines are printed on the model while there is something to fold along them. */
  private dress() {
    const lined = this.where.step < this.model.plan.steps.length - 1;
    this.materials.forEach((m, i) => {
      const t = this.textures[i];
      const [front, back] = [t ? (lined ? t.lined : t.front) : null, t?.back ?? null];
      for (const [mat, map] of [[m.front, front], [m.back, back]] as const) {
        if (mat.map === map) continue;
        if (!mat.map !== !map) mat.needsUpdate = true;
        mat.map = map;
      }
    });
  }

  show(where: { step: number; t: number }): void {
    const before = this.where.step;
    this.where = where;
    if (before !== where.step || this.view.radius === 0) {
      this.turned = false;
      this.dress();
    }
    const last = this.model.plan.steps.length - 1;
    if (!this.turned && !this.spineView) this.aim = { ...(where.step === last ? READING : this.upright() > 0 ? STANDING : LYING) };
    if (where.step === last && where.t >= 1) {
      if (!this.reading) this.openBook();
    } else {
      this.shutBook();
      this.pose();
    }
    this.redraw();
  }

  /** How far the paper stands on its edge: only while a mini zine is pushed into a cross and wrapped. */
  private upright(): number {
    const { moves } = this.folding;
    const step = moves.find((m) => m.move.kind === 'push')?.step ?? Infinity;
    const { step: now, t } = this.where;
    return now > step ? 1 : now === step ? smooth(t * 5) : 0;
  }

  /** The book is finished: hands off, and the pages move by themselves. */
  private openBook() {
    const { plan, made, mm, bends, gsm, sort } = this.model;
    this.folding.to({ step: this.shutStep(), t: 1 });
    this.book.quaternion.identity();
    const page = (p: Panel) => {
      for (const { side, at, y } of this.sidesOf(p)) {
        const slot = (side === 1 ? made[p.sheet].front : made[p.sheet].back)?.slots.find((s) => s.page > 0 && at > s.x && at < s.x + s.w && y > s.y && y < s.y + s.h);
        if (slot) return slot.page;
      }
      return 1;
    };
    const shut = (p: Panel, x: number, y: number, off: number): P3 => this.up(this.folding.follow(p, x, y, off)).applyQuaternion(this.facing).toArray();
    this.reading = new Reading(this.folding, shut, (p) => Math.ceil(page(p) / 2) - 1, { mm, bends, gsm, sort, glued: !!plan.glued });
    for (const l of this.leaves) {
      l.tied = [1, -1].flatMap((s) => l.ys.flatMap((y) => l.xs.map((x) => this.reading!.tie(l.panel, x, y, (s * mm) / 2))));
      l.follows = [...new Set(l.tied.flatMap(Reading.of))];
      this.follow(l);
    }
    this.uTrim.open.value.w = this.trim?.open ? 1 : 0;
    this.uTrim.top.value.w = this.trim && this.trim.top !== null ? 1 : 0;
    this.marks.visible = this.blade.visible = false;
    this.pinned = this.staplesAt.map((s) => [-5.5, 5.5].map((d) => this.reading!.tie(s.panel, s.x, s.y + d, s.off)));
    this.placeStaples();
    this.tell();
  }

  private shutBook() {
    if (!this.reading) return;
    this.reading = this.taken = null;
    this.told = -1;
    this.onPages(null);
  }

  private tell() {
    const { turned, count } = this.reading!.pages;
    if (turned !== this.told) this.onPages({ turned: (this.told = turned), of: count });
  }
  private told = -1;

  /** Turns a page, or one back. */
  leafOver(ahead: boolean): void {
    if (this.reading?.pages.turn(ahead)) this.redraw();
  }

  /** Looks at the spine from above, close enough to see the paper's edges. */
  look(spine: boolean): void {
    this.spineView = spine;
    this.turned = false;
    if (spine) this.aim = this.atSpine().aim;
    this.show(this.where);
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.watcher.disconnect();
    for (const l of this.leaves) l.geometry.dispose();
    for (const t of this.textures) [t.front, t.lined, t.back].forEach((x) => x?.dispose());
    this.renderer.dispose();
  }

  private paper(sort: PaperSort) {
    return this.trimmed(new MeshStandardMaterial({ ...SHINE[sort], side: DoubleSide }));
  }

  /** Leaves out what has been trimmed off, by where it was in the shut book. */
  private trimmed(m: MeshStandardMaterial) {
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uOpen = this.uTrim.open;
      shader.uniforms.uTop = this.uTrim.top;
      shader.vertexShader = `attribute vec3 shut;\nvarying vec3 vShut;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvShut = shut;');
      // x: where, y: which side goes, z: how far along the edge the knife has come, w: whether there is a cut.
      shader.fragmentShader = `uniform vec4 uOpen;\nuniform vec4 uTop;\nvarying vec3 vShut;\n${shader.fragmentShader}`.replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif (uOpen.w > .5 && (vShut.x - uOpen.x) * uOpen.y > 0. && vShut.y < uOpen.z) discard;\nif (uTop.w > .5 && vShut.y < uTop.x && vShut.x < uTop.z) discard;',
      );
    };
    return m;
  }

  private moveNow = (): Move | undefined => {
    const mine = this.folding.moves.filter((m) => m.step === this.where.step);
    return mine[Math.min(mine.length - 1, Math.floor(this.where.t * mine.length))]?.move;
  };

  /** A panel as a thin slab, with more points where it bends. */
  private leaf(panel: Panel): Leaf {
    const { plan, sheet, mm, made } = this.model;
    const b = this.folding.box(panel);
    const deep = (Math.PI / 2) * (made.length * plan.cols * plan.rows + 1) * mm;
    const spread = (from: number, to: number, bends: [boolean, boolean], parts: number) => {
      const reach = Math.min(deep, (to - from) * 0.45);
      const near = Array.from({ length: ROUND + 1 }, (_, i) => reach * (i / ROUND) ** 1.6);
      const [a, b] = [from + (bends[0] ? reach : 0), to - (bends[1] ? reach : 0)];
      return [...(bends[0] ? near.map((d) => from + d) : [from]), ...Array.from({ length: parts - 1 }, (_, i) => a + ((b - a) * (i + 1)) / parts), ...(bends[1] ? near.map((d) => to - d).reverse() : [to])];
    };
    const xs = spread(b.x0, b.x1, [panel.col > 0, panel.col < plan.cols - 1], 12);
    const ys = spread(b.y0, b.y1, [panel.row > 0, panel.row < plan.rows - 1], 2);
    const [nx, ny] = [xs.length, ys.length];
    const rim = this.rimOf(nx, ny);
    const count = 2 * nx * ny + 2 * rim.length;
    const g = new BufferGeometry();
    for (const name of ['position', 'normal', 'shut']) {
      const a = new BufferAttribute(new Float32Array(count * 3), 3);
      if (name !== 'shut') a.setUsage(DynamicDrawUsage);
      g.setAttribute(name, a);
    }
    const uv = new Float32Array(count * 2);
    const index: number[] = [];
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const [u, v] = [xs[i] / sheet.w, 1 - ys[j] / sheet.h];
        uv.set([u, v], 2 * k);
        uv.set([1 - u, v], 2 * (k + nx * ny));
      }
    const grid = (from: number, flip: boolean) => {
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const a = from + j * nx + i;
          const quad = [a, a + nx, a + 1, a + 1, a + nx, a + nx + 1];
          index.push(...(flip ? quad.reverse() : quad));
        }
    };
    grid(0, false);
    grid(nx * ny, true);
    const face = index.length / 2;
    for (let i = 0; i < rim.length - 1; i++) {
      const a = 2 * nx * ny + 2 * i;
      index.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
    }
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    // The cut edge is a little darker towards one side, so that sheets lying on each other can be told apart.
    const shade = new Float32Array(count * 3).fill(1);
    for (let i = 0; i < rim.length; i++) shade.set([0.97, 0.955, 0.93, 0.6, 0.58, 0.55], 3 * (2 * nx * ny + 2 * i));
    g.setAttribute('color', new BufferAttribute(shade, 3));
    g.setIndex(index);
    // It moves all the time: always looked at in full.
    g.boundingSphere = new Sphere(new Vector3(), 1e6);
    g.addGroup(0, face, 0);
    g.addGroup(face, face, 1);
    g.addGroup(2 * face, index.length - 2 * face, 2);
    const m = this.materials[panel.sheet];
    const mesh = new Mesh(g, [m.front, m.back, this.edge]);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.userData = { leaf: panel };
    this.book.add(mesh);
    return { panel, geometry: g, xs, ys, tied: [], follows: [] };
  }

  private write(leaf: Leaf, name: 'position' | 'shut') {
    const { panel, geometry: g, xs, ys } = leaf;
    const all = 3 * xs.length * ys.length;
    const out = g.getAttribute(name).array as Float32Array;
    const half = this.model.mm / 2;
    // three has y going up.
    const flip = name === 'position' ? -1 : 1;
    ys.forEach((y, j) => {
      const at = this.folding.along(panel, y);
      xs.forEach((x, i) => {
        const k = 3 * (j * xs.length + i);
        const [a, b] = [at(x, half), at(x, -half)];
        out.set([a[0], flip * a[1], a[2]], k);
        out.set([b[0], flip * b[1], b[2]], k + all);
      });
    });
    this.finish(leaf, name);
  }

  /** The same for the finished book, where the paper follows its pages. */
  private follow(leaf: Leaf) {
    const out = leaf.geometry.getAttribute('position').array as Float32Array;
    leaf.tied.forEach((t, i) => this.reading!.place(t, out, 3 * i));
    this.finish(leaf, 'position');
  }

  /** The cut edges, and which way everything faces, from the two sides of the paper. */
  private finish(leaf: Leaf, name: 'position' | 'shut') {
    const { geometry: g, xs, ys } = leaf;
    const [nx, ny] = [xs.length, ys.length];
    const all = nx * ny;
    const out = g.getAttribute(name).array as Float32Array;
    const normal = name === 'position' ? (g.getAttribute('normal').array as Float32Array) : null;
    if (normal)
      for (let k = 0; k < 3 * all; k += 3)
        for (let c = 0; c < 3; c++) {
          const v = (out[k + c] - out[k + 3 * all + c]) / this.model.mm;
          normal[k + c] = v;
          normal[k + 3 * all + c] = -v;
        }
    const rim = this.rimOf(nx, ny);
    rim.forEach(([i, j], n) => {
      const k = 3 * (j * nx + i);
      const w = 3 * (2 * all + 2 * n);
      for (let c = 0; c < 3; c++) {
        out[w + c] = out[k + c];
        out[w + 3 + c] = out[k + 3 * all + c];
      }
      if (!normal) return;
      const within = 3 * (Math.min(ny - 2, Math.max(1, j)) * nx + Math.min(nx - 2, Math.max(1, i)));
      const d = new Vector3(out[k] - out[within], out[k + 1] - out[within + 1], out[k + 2] - out[within + 2]).normalize();
      normal.set([d.x, d.y, d.z, d.x, d.y, d.z], w);
    });
    g.getAttribute(name).needsUpdate = true;
    if (normal) g.getAttribute('normal').needsUpdate = true;
  }

  private rims = new Map<string, number[][]>();
  private rimOf(nx: number, ny: number) {
    const key = `${nx},${ny}`;
    if (!this.rims.has(key)) {
      const [xs, ys] = [Array.from({ length: nx }, (_, i) => i), Array.from({ length: ny }, (_, j) => j)];
      this.rims.set(key, [...xs.map((i) => [i, 0]), ...ys.map((j) => [nx - 1, j]), ...xs.map((i) => [nx - 1 - i, ny - 1]), ...ys.map((j) => [0, ny - 1 - j])]);
    }
    return this.rims.get(key)!;
  }

  /** The step in which the book is shut for the first time. */
  private shutStep() {
    const { moves } = this.folding;
    return Math.max(...moves.filter(({ move: { kind } }) => kind === 'fold' || kind === 'wrap').map((m) => m.step));
  }

  /** The middle of a panel as it is printed, on the front and on the back. */
  private sidesOf(panel: Panel) {
    const { sheet, plan } = this.model;
    const [x, y] = [((panel.col + 0.5) * sheet.w) / plan.cols, ((panel.row + 0.5) * sheet.h) / plan.rows];
    return [{ side: 1 as const, at: x, y }, { side: -1 as const, at: sheet.w - x, y }];
  }

  /** The panel page 1 is on, and which way it faces and reads. */
  private cover() {
    const { made } = this.model;
    for (const panel of this.folding.panels()) {
      for (const { side, at, y } of this.sidesOf(panel)) {
        const slot = (side === 1 ? made[panel.sheet].front : made[panel.sheet].back)?.slots.find((s) => s.page === 1 && at > s.x && at < s.x + s.w && y > s.y && y < s.y + s.h);
        if (slot) return { panel, side, turned: slot.turned };
      }
    }
    return { panel: { sheet: 0, row: 0, col: 0 }, side: 1 as const, turned: false };
  }

  /** How the finished book has to be turned for its front to face you, the right way up. */
  private findCover() {
    const { panel, side, turned } = this.cover();
    this.folding.to({ step: this.shutStep(), t: 1 });
    const b = this.folding.box(panel);
    const [x, y] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    const at = (px: number, py: number, off = 0) => this.up(this.folding.follow(panel, px, py, off));
    const out = at(x, y, side).sub(at(x, y)).normalize();
    const top = at(x, y - 1).sub(at(x, y)).normalize().multiplyScalar(turned ? -1 : 1);
    const right = top.clone().cross(out);
    this.facing = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(right, top, out)).invert();
  }

  private up = ([x, y, z]: P3) => new Vector3(x, -y, z);

  /** Two staples through the line of the next fold: their backs outside, their legs shut inside. */
  private findStaples() {
    this.staplesAt = [];
    const { moves } = this.folding;
    const i = moves.findIndex((m) => m.move.kind === 'staple');
    const fold = moves.slice(i + 1).find((m) => m.move.kind === 'fold')?.move;
    if (i < 0 || fold?.kind !== 'fold') return;
    this.folding.to({ step: moves[i].step, t: 0 });
    const on = this.folding.panels().filter((p) => p.col === fold.line);
    const spots = on.flatMap((panel) => {
      const b = this.folding.box(panel);
      return [1, -1].map((s) => ({ panel, b, off: s * (this.model.mm / 2 + 0.3), z: this.folding.follow(panel, b.x0, (b.y0 + b.y1) / 2, (s * this.model.mm) / 2)[2] }));
    });
    const by = (way: number) => spots.reduce((a, s) => (s.z * way > a.z * way ? s : a));
    for (const { panel, b, off } of [by(1), by(-1)]) for (const f of [0.25, 0.75]) this.staplesAt.push({ panel, x: b.x0, y: b.y0 + (b.y1 - b.y0) * f, off });
  }

  private findTrim() {
    this.trim = null;
    const m = this.folding.moves.find((x) => x.move.kind === 'trim');
    if (m?.move.kind === 'trim') {
      this.folding.to({ step: m.step, t: 0 });
      const { panel, side, turned } = this.cover();
      const b = this.folding.box(panel);
      const y = (b.y0 + b.y1) / 2;
      // The way the front reads, from the spine to the open side.
      const keep = Math.sign(this.folding.follow(panel, b.x1, y, 0)[0] - this.folding.follow(panel, b.x0, y, 0)[0]) * side * (turned ? -1 : 1) as 1 | -1;
      const pts = this.leaves.map((l) => {
        const h = (l.ys[0] + l.ys[l.ys.length - 1]) / 2;
        const far = l.xs.map((x) => this.folding.follow(l.panel, x, h, 0)[0] * keep);
        return { x: Math.max(...far), y: Math.min(...l.ys.map((v) => this.folding.follow(l.panel, (b.x0 + b.x1) / 2, v, 0)[1])) };
      });
      const stack = this.leaves.length * this.model.mm;
      // A stack of loose edges is cut level with the shortest. Folds have to come off whole.
      const folded = this.model.made.length === 1;
      this.trim = {
        step: m.step,
        open: m.move.open ? { at: keep * (Math.min(...pts.map((p) => p.x)) - (folded ? stack + 1 : 0.05)), keep } : null,
        top: m.move.top ? Math.min(...pts.map((p) => p.y)) + stack + 1 : null,
      };
    } else this.folding.to({ step: this.shutStep(), t: 1 });
    for (const l of this.leaves) this.write(l, 'shut');
  }

  private pose() {
    const { step, t } = this.where;
    this.folding.to(this.where);
    for (const l of this.leaves) this.write(l, 'position');
    // At the end the book turns its front to you.
    const last = this.model.plan.steps.length - 1;
    this.book.quaternion.identity().slerp(UPRIGHT, this.upright()).slerp(this.facing, step < last ? 0 : smooth(t * 1.6));

    const cut = this.trim && (step > this.trim.step ? 1 : step === this.trim.step ? smooth(t) : 0);
    const { sheet } = this.model;
    const part = (from: number, to: number) => Math.min(1, Math.max(0, ((cut || 0) - from) / (to - from)));
    const both = !!(this.trim?.open && this.trim.top !== null);
    const [open, top] = [part(0, both ? 0.5 : 1), part(both ? 0.5 : 0, 1)];
    if (this.trim?.open) this.uTrim.open.value.set(this.trim.open.at, this.trim.open.keep, open * (sheet.h + 2) - 1, open > 0 ? 1 : 0);
    else this.uTrim.open.value.w = 0;
    if (this.trim && this.trim.top !== null) this.uTrim.top.value.set(this.trim.top, 0, top * (sheet.w + 2) - 1, top > 0 ? 1 : 0);
    else this.uTrim.top.value.w = 0;

    this.drawMarks();
    this.placeStaples();
  }

  /** The cut as it is made, or the line being folded. */
  private drawMarks() {
    const { t } = this.where;
    const move = this.moveNow();
    const f = this.folding;
    const points: number[] = [];
    this.blade.visible = false;
    const add = (a: P3, b: P3) => points.push(a[0], -a[1], a[2], b[0], -b[1], b[2]);
    if (move?.kind === 'cut') {
      const cuts = this.model.made.flatMap((s, sheet) => s.front.lines.filter((l) => l.kind === 'cut').map((l) => ({ ...l, sheet })));
      const long = (l: SheetLine) => Math.hypot(l.x2 - l.x1, l.y2 - l.y1);
      let left = smooth(t) * cuts.reduce((sum, l) => sum + long(l), 0);
      for (const l of cuts) {
        if (left <= 0) break;
        const k = Math.min(1, left / long(l));
        left -= long(l);
        const end: P3 = [l.x1 + (l.x2 - l.x1) * k, l.y1 + (l.y2 - l.y1) * k, this.model.mm / 2 + 0.1];
        add([l.x1, l.y1, end[2]], end);
        this.blade.position.set(end[0], -end[1], end[2]);
        this.blade.visible = t < 1;
      }
    } else if (move?.kind === 'fold' && t < 1) {
      for (const p of f.panels()) {
        const across = move.axis === 'x';
        const line = across ? p.col : p.row;
        if (!move.bends(p) || (line !== move.line && line !== move.line - 1) || (move.row !== undefined && p.row !== move.row)) continue;
        const b = f.box(p);
        const first = line === move.line;
        for (const off of [1, -1])
          for (let i = 0; i < 12; i++) {
            const at = (k: number) => (across ? f.follow(p, first ? b.x0 : b.x1, b.y0 + (b.y1 - b.y0) * k, off * (this.model.mm / 2 + 0.12)) : f.follow(p, b.x0 + (b.x1 - b.x0) * k, first ? b.y0 : b.y1, off * (this.model.mm / 2 + 0.12)));
            add(at(i / 12), at((i + 1) / 12));
          }
      }
    }
    this.marks.visible = points.length > 0;
    if (points.length) {
      this.marks.geometry.dispose();
      this.marks.geometry = new LineSegmentsGeometry().setPositions(points);
    }
  }

  private pinned: Tied[][] = [];

  private placeStaples() {
    const { step, t } = this.where;
    const at = this.folding.moves.find((m) => m.move.kind === 'staple')?.step ?? Infinity;
    const down = step > at ? 1 : step === at ? smooth(t * 1.3 - 0.3) : 0;
    this.staples.forEach((wire, i) => {
      const s = this.staplesAt[i];
      wire.visible = !!s && down > 0 && (i < 2 || down === 1);
      if (!wire.visible) return;
      const [a, b] = [-5.5, 5.5].map((d, end) => {
        if (!this.reading) return this.up(this.folding.follow(s.panel, s.x, s.y + d, s.off));
        const p = [0, 0, 0];
        this.reading.place(this.pinned[i][end], p, 0);
        return new Vector3(...p);
      });
      wire.position.copy(a).add(b).multiplyScalar(0.5);
      wire.position.z += (1 - down) * 40;
      wire.scale.y = a.distanceTo(b);
      wire.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), b.sub(a).normalize());
    });
  }

  /** Middle and size of the paper as it stands. A finished book gets room to open. */
  private bounds() {
    if (this.reading) {
      const { spine, wide, foot, high, table, pages } = this.reading;
      const open = pages.turned > 0 || pages.busy;
      const aspect = Math.max(1, this.canvas.width / Math.max(1, this.canvas.height));
      const centre = new Vector3(spine + (open ? 0 : wide * 0.45), foot + high / 2, table + wide * 0.24);
      // Room for a page that stands up halfway, and for both pages side by side.
      return { low: table, centre, radius: Math.max(high * 0.5 + wide * 0.4, (wide * (open ? 1.35 : 0.8)) / aspect) };
    }
    const [lo, hi] = [new Vector3(Infinity, Infinity, Infinity), new Vector3(-Infinity, -Infinity, -Infinity)];
    const p = new Vector3();
    for (const l of this.leaves) {
      const a = l.geometry.getAttribute('position').array;
      for (let i = 0; i < l.xs.length * l.ys.length * 3; i += 3) {
        p.set(a[i], a[i + 1], a[i + 2]).applyQuaternion(this.book.quaternion);
        lo.min(p);
        hi.max(p);
      }
    }
    return { low: lo.z, centre: lo.clone().add(hi).multiplyScalar(0.5), radius: lo.distanceTo(hi) / 2 };
  }

  /** The foot of the spine, close enough to see the paper's edges, and where to look at it from. */
  private atSpine() {
    const stack = this.leaves.length * this.model.mm;
    const radius = Math.max(4, stack * 3.5);
    if (this.reading) {
      const { spine, foot, table } = this.reading;
      return { centre: new Vector3(spine + radius * 0.25, foot, table + stack / 2), radius, aim: { turn: 0.3, lift: 0.35, zoom: 1 } };
    }
    const { panel, side, turned } = this.cover();
    const b = this.folding.box(panel);
    // Odd pages have their spine on the left as they are read.
    const left = (side === 1) !== turned;
    const at = (x: number, y: number) => this.up(this.folding.follow(panel, x, y, 0)).applyQuaternion(this.book.quaternion);
    const [foot, mid] = [turned ? b.y0 : b.y1, (b.y0 + b.y1) / 2];
    const spine = at(left ? b.x0 : b.x1, foot);
    const inward = at((b.x0 + b.x1) / 2, foot).sub(spine).normalize();
    const out = at((b.x0 + b.x1) / 2, foot).sub(at((b.x0 + b.x1) / 2, mid)).normalize();
    // Seen from where the foot of the pages points to, or from above when they stand.
    const flat = Math.hypot(out.x, out.y) > 0.3;
    return { centre: spine.addScaledVector(inward, radius * 0.9), radius, aim: { turn: (flat ? Math.atan2(out.x, -out.y) : 0) + 0.12, lift: flat ? 0.35 : 1.2, zoom: 1 } };
  }

  private redraw = () => {
    if (!this.frame) this.frame = requestAnimationFrame(this.draw);
  };

  /** Lets the pages move for a moment. */
  private live(dt: number) {
    const { pages } = this.reading!;
    if (this.taken) {
      this.taken.now += (this.taken.want - this.taken.now) * (1 - Math.exp(-dt * 14));
      pages.move(this.taken.now);
    }
    pages.step(dt);
    for (const l of this.leaves) if (l.follows.some((i) => !pages.asleep(i))) this.follow(l);
    this.placeStaples();
    this.tell();
  }

  private draw = (now: number) => {
    this.frame = 0;
    const dt = Math.min(0.05, (now - this.last) / 1000) || 0.016;
    this.last = now;
    if (this.reading) this.live(dt);
    const b = this.bounds();
    const goal = this.spineView ? this.atSpine() : b;
    const v = this.view;
    const k = v.radius === 0 ? 1 : 1 - Math.exp(-dt * 6);
    v.centre.lerp(goal.centre, k);
    v.radius += (goal.radius - v.radius) * k;
    v.turn += (this.aim.turn - v.turn) * k;
    v.lift += (this.aim.lift - v.lift) * k;
    v.zoom += (this.aim.zoom - v.zoom) * k;
    const { width, height } = this.canvas;
    const narrow = Math.min(1, width / Math.max(1, height));
    const away = (v.radius * (this.spineView ? 1 : this.reading ? 0.82 : this.upright() ? 1 : 0.86)) / Math.sin((V * Math.PI) / 360) / narrow / v.zoom;
    this.camera.position.set(Math.sin(v.turn) * Math.cos(v.lift), -Math.cos(v.turn) * Math.cos(v.lift), Math.sin(v.lift)).multiplyScalar(away).add(v.centre);
    const far = this.camera.position.distanceTo(b.centre);
    this.camera.near = Math.max(1, (far - b.radius) * 0.3);
    this.camera.far = far + b.radius * 8;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(v.centre);

    this.light.position.copy(b.centre).add(new Vector3(-0.5, 0.42, 1).multiplyScalar(b.radius * 2.4));
    this.light.target.position.copy(b.centre);
    Object.assign(this.light.shadow.camera, { left: -b.radius * 1.3, right: b.radius * 1.3, top: b.radius * 1.3, bottom: -b.radius * 1.3, near: 1, far: b.radius * 6 });
    this.light.shadow.camera.updateProjectionMatrix();
    this.table.position.set(b.centre.x, b.centre.y, b.low - 0.05);
    this.table.scale.setScalar(b.radius * 7);
    // From below you look through the table at the back of the paper.
    this.table.visible = this.camera.position.z > b.low;
    this.renderer.render(this.scene, this.camera);
    const still = Math.abs(v.turn - this.aim.turn) + Math.abs(v.lift - this.aim.lift) + Math.abs(v.zoom - this.aim.zoom) < 1e-3 && v.centre.distanceTo(goal.centre) < v.radius * 1e-3 && Math.abs(v.radius - goal.radius) < v.radius * 1e-3;
    const quiet = !this.reading || this.reading.pages.still;
    this.canvas.dataset.still = String(still && quiet);
    if (!still || !quiet) this.redraw();
  };

  private resize() {
    const box = this.canvas.parentElement!;
    const [w, h] = [Math.max(1, box.clientWidth), Math.max(1, box.clientHeight)];
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    (this.marks.material as LineMaterial).resolution.set(w, h);
    if (this.model) this.redraw();
  }

  private ray = new Raycaster();

  private aimAt(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.camera);
  }

  /** The page under the pointer, if it is one that can be turned. */
  private take(e: PointerEvent): boolean {
    if (!this.reading) return false;
    this.aimAt(e);
    const hit = this.ray.intersectObjects(this.book.children.filter((m) => m.userData.leaf), false)[0];
    if (!hit) return false;
    const { pages, spine, foot, high, wide, table } = this.reading;
    const p = hit.point;
    const on = this.leaves.find((l) => l.panel === hit.object.userData.leaf)!;
    const left = on.follows.every((i) => pages.angle(i) > Math.PI / 2) || p.x < spine;
    const leaf = this.reading.top(left);
    if (leaf < 0) return false;
    const at = Math.min(wide, Math.max(wide * 0.3, Math.hypot(p.x - spine, p.z - table)));
    const side = (p.y - foot) / high;
    pages.drop();
    pages.grab(leaf, at / 1000, side);
    const now = Math.min(Math.PI, Math.max(0, pages.angle(leaf)));
    this.taken = { leaf, at, side, want: now, now };
    return true;
  }

  /** Brings the held point of the page as near under the pointer as the paper reaches. */
  private bring(e: PointerEvent) {
    const { taken, reading } = this;
    if (!taken || !reading) return;
    this.aimAt(e);
    let best = Infinity;
    const p = new Vector3();
    for (let i = 0; i <= 90; i++) {
      const a = (i / 90) * Math.PI;
      const to = reading.pages.reach(a);
      p.set(reading.spine + to.x * 1000, reading.foot + taken.side * reading.high, reading.table + to.z * 1000);
      const d = this.ray.ray.distanceToPoint(p);
      if (d < best) [best, taken.want] = [d, a];
    }
    this.redraw();
  }

  /** Dragging a page turns it, dragging beside the book turns the table. */
  private down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const page = this.take(e);
    const from = page ? this.taken!.now : 0;
    let [x, y, far] = [e.clientX, e.clientY, 0];
    const move = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      far += Math.hypot(m.clientX - x, m.clientY - y);
      if (!page) this.turn(-(m.clientX - x) * 0.008, (m.clientY - y) * 0.008);
      else if (far > 4) this.bring(m);
      [x, y] = [m.clientX, m.clientY];
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (!page || !this.reading) return;
      this.taken = null;
      this.reading.pages.drop();
      // A tap turns the page.
      if (far <= 4) this.leafOver(from < Math.PI / 2);
      this.redraw();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  turn(round: number, lift: number) {
    this.turned = true;
    this.aim = { ...this.aim, turn: this.aim.turn + round, lift: Math.min(1.5, Math.max(-1.5, this.aim.lift + lift)) };
    this.redraw();
  }

  zoom(by: number) {
    this.turned = true;
    this.aim = { ...this.aim, zoom: Math.min(30, Math.max(0.5, this.aim.zoom * by)) };
    this.redraw();
  }

  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    this.zoom(Math.exp(-e.deltaY * 0.0015));
  };
}
