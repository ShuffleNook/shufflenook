// A small 3D stage for board games: camera, light, shadows and movement. It knows no game's rules.
// It draws only when something changes, so it doesn't run a phone's battery down.
import {
  AmbientLight, DirectionalLight, Mesh, PerspectiveCamera, Plane, PlaneGeometry, PMREMGenerator, Raycaster, Scene, ShadowMaterial,
  Vector2, Vector3, WebGLRenderer, type Object3D,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type View = 'angle' | 'above';
/** How far up the camera is, in radians. Looking straight down is just under a quarter turn. */
const ABOVE = 1.5707, ANGLE = 0.98;
/** Screens held upright have room for a higher view, which makes the far squares bigger */
const UPRIGHT = 1.17;

const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

export class Stage {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(26, 1, 1, 100);
  /** Called after the camera moves, so things on the page can line up with the board */
  onCamera: () => void = () => {};
  private renderer: WebGLRenderer;
  private view: View = 'angle';
  private height = ANGLE;
  private drawing = 0;
  private running = new Set<{ start: number; ms: number; step: (t: number) => void; done: () => void }>();
  private ray = new Raycaster();
  private host: HTMLElement;
  /** Points that must stay in view, such as the corners of the board */
  private corners: Vector3[];

  /** Throws if the browser can't do 3D */
  constructor(host: HTMLElement, corners: Vector3[], floor: number) {
    this.host = host;
    this.corners = corners;
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    const { domElement } = this.renderer;
    domElement.setAttribute('aria-hidden', 'true');
    host.prepend(domElement);

    const room = new PMREMGenerator(this.renderer);
    this.scene.environment = room.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.32;
    room.dispose();
    this.scene.add(new AmbientLight('#ffe9cf', 0.25));
    const lamp = new DirectionalLight('#fff1dc', 1.75);
    lamp.position.set(-5, 11, 3);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(2048, 2048);
    lamp.shadow.radius = 4;
    lamp.shadow.normalBias = 0.02;
    Object.assign(lamp.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 25 });
    this.scene.add(lamp);
    const table = new Mesh(new PlaneGeometry(40, 40), new ShadowMaterial({ opacity: 0.4 }));
    table.rotation.x = -Math.PI / 2;
    table.position.y = floor;
    table.receiveShadow = true;
    this.scene.add(table);

    domElement.addEventListener('webglcontextrestored', () => this.draw());
    this.resize();
  }

  resize() {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!width || !height) return;
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.height = this.heightFor(this.view);
    this.aim();
  }

  look(view: View) {
    this.view = view;
    const from = this.height, to = this.heightFor(view);
    if (from !== to) void this.animate(600, (t) => { this.height = from + (to - from) * t; this.aim(); });
  }

  private heightFor = (view: View) => (view === 'above' ? ABOVE : this.camera.aspect < 1 ? UPRIGHT : ANGLE);

  /** Points the camera so that every corner is in view and the board is as big as it can be */
  private aim() {
    const { camera, height } = this, target = new Vector3(), up = Math.sin(height), back = Math.cos(height);
    camera.updateProjectionMatrix();
    let far = 24;
    for (let n = 0; n < 12; n++) {
      camera.position.set(0, up * far, back * far).add(target);
      camera.up.set(0, back, -up); // keeps the top of the board up, even from straight above
      camera.lookAt(target);
      camera.updateMatrixWorld();
      const seen = this.corners.map((c) => c.clone().project(camera));
      const top = Math.max(...seen.map((c) => c.y)), bottom = Math.min(...seen.map((c) => c.y));
      const most = Math.max(...seen.map((c) => Math.abs(c.x)), (top - bottom) / 2);
      target.addScaledVector(camera.up, ((top + bottom) / 2) * far * Math.tan((camera.fov * Math.PI) / 360));
      far *= most / 0.985;
    }
    this.onCamera();
    this.draw();
  }

  // ---- Drawing ----

  /** Asks for a new frame. Many calls make one frame. */
  draw() {
    this.drawing ||= requestAnimationFrame((now) => {
      this.drawing = 0;
      for (const run of [...this.running]) {
        run.start ||= now;
        const t = Math.min(1, (now - run.start) / run.ms);
        run.step(t);
        if (t === 1) { this.running.delete(run); run.done(); }
      }
      this.renderer.render(this.scene, this.camera);
      if (this.running.size) this.draw();
    });
  }

  /** Calls step with 0 to 1 over some time, easing in and out. Resolves at the end. */
  animate(ms: number, step: (t: number) => void) {
    if (calm() || ms <= 0) { step(1); this.draw(); return Promise.resolve(); }
    return new Promise<void>((done) => {
      this.running.add({ start: 0, ms, done, step: (t) => step(t * t * (3 - 2 * t)) });
      this.draw();
    });
  }

  // ---- Between the page and the board ----

  private aimAt(x: number, y: number) {
    const box = this.host.getBoundingClientRect();
    this.ray.setFromCamera(new Vector2(((x - box.x) / box.width) * 2 - 1, 1 - ((y - box.y) / box.height) * 2), this.camera);
  }
  /** Where a point on the screen meets a flat level of the board */
  onLevel(x: number, y: number, level: number) {
    this.aimAt(x, y);
    return this.ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -level), new Vector3());
  }
  /** The nearest of some objects at a point on the screen */
  hit(x: number, y: number, objects: Object3D[]) {
    this.aimAt(x, y);
    let found: Object3D | null = this.ray.intersectObjects(objects, true)[0]?.object ?? null;
    while (found && !objects.includes(found)) found = found.parent;
    return found;
  }
  /** Where a point in the scene shows in the host element, in pixels */
  onScreen(point: Vector3): [number, number] {
    const { x, y } = point.clone().project(this.camera);
    return [((x + 1) / 2) * this.host.clientWidth, ((1 - y) / 2) * this.host.clientHeight];
  }
}
