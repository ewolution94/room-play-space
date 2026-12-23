import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CAMERA_FOV, START_TARGET, arrowPan, startPosition } from "@/scene/camera";
import { onKitModel } from "@/scene/kit-cache";
import { SceneContent } from "@/scene/scene-content";
import type { SceneState } from "@/scene/types";

/**
 * The 3D view: camera, sun and renderer around the scene's content. Built once per mount; `update`
 * takes what should be shown and changes only that.
 *
 * It draws when something changed and then rests: every change asks for one frame (`draw`), and a frame
 * asks for the next while the camera is still gliding or a wall still fading.
 */
export class PlanView {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly content = new SceneContent();
  private readonly background = new THREE.Color();
  private readonly ambient = new THREE.AmbientLight("#ffffff");
  private readonly sun = new THREE.DirectionalLight("#ffffff");
  private readonly sky = new THREE.HemisphereLight();
  private grid: THREE.GridHelper | null = null;
  private state: SceneState | null = null;
  private frameId = 0;
  private readonly stopWatching: () => void;

  constructor(container: HTMLElement, canvas: HTMLCanvasElement) {
    this.container = container;
    const { clientWidth: width, clientHeight: height } = container;
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, width / height || 1, 10, 5000);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Turning the camera doesn't move a shadow: drawn again only when told (`draw`).
    this.renderer.shadowMap.autoUpdate = false;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.05; // Not below the floor.
    this.controls.minDistance = 50;
    const draw = () => this.draw();
    this.controls.addEventListener("change", draw);

    this.scene.background = this.background;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 1000;
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.ambient, this.sun, this.sky, this.content.root);

    // The container, not the window: turning a phone resizes the window first and lays the page out
    // afterwards, so a window listener measures the old size.
    const resize = new ResizeObserver(() => this.resize());
    resize.observe(container);
    const stopModels = onKitModel(() => this.refresh());
    canvas.addEventListener("webglcontextrestored", draw);
    this.stopWatching = () => {
      resize.disconnect();
      stopModels();
      canvas.removeEventListener("webglcontextrestored", draw);
    };
  }

  update(state: SceneState): void {
    if (state.rooms.length === 0) return;
    const before = this.state;
    this.state = state;
    if (!before || contentChanged(before, state)) {
      this.content.update(state);
      this.fitLights();
    }
    if (!before) this.reset();
    if (before?.isDark !== state.isDark || before.colors !== state.colors) {
      this.paintSurroundings(state);
    }

    // A closed ceiling keeps the sky out, so there's more light from everywhere instead.
    this.ambient.intensity = (state.isDark ? 0.4 : 1.25) * (state.ceiling ? 1.45 : 1);
    const { totalW, totalL } = this.content.bounds;
    const angle = THREE.MathUtils.degToRad(state.sunAngle);
    this.sun.visible = state.sunlight;
    this.sun.position.set(Math.cos(angle) * totalW, 350, Math.sin(angle) * totalL);
    this.draw(true);
  }

  /** Back to where the camera started. */
  reset(): void {
    const { totalW, totalL } = this.content.bounds;
    this.camera.position.copy(startPosition(totalW, totalL, this.camera.aspect));
    this.controls.target.copy(START_TARGET);
    this.controls.update();
    this.draw();
  }

  /** A key pressed: the arrows walk across the floor, 0 and Escape reset. Says whether it was one. */
  key(key: string, fast: boolean): boolean {
    if (key === "Escape" || key === "0") {
      this.reset();
      return true;
    }
    const step = arrowPan(key, fast, this.camera);
    if (!step) return false;
    this.camera.position.add(step);
    this.controls.target.add(step);
    this.controls.update();
    return true;
  }

  dispose(): void {
    this.stopWatching();
    cancelAnimationFrame(this.frameId);
    this.controls.dispose();
    this.content.dispose();
    this.grid?.dispose();
    this.sun.dispose();
    this.renderer.dispose();
  }

  /** A furniture model arrived: the box standing in for it is replaced. */
  private refresh(): void {
    if (!this.state) return;
    this.content.update(this.state);
    this.draw(true);
  }

  private draw(shadows = false): void {
    if (shadows) this.renderer.shadowMap.needsUpdate = true;
    if (!this.frameId) this.frameId = requestAnimationFrame(() => this.frame());
  }

  private frame(): void {
    this.frameId = 0;
    if (!this.state) return;
    // Glides on after the hand lets go, and says so by "change", which asks for the next frame.
    this.controls.update();
    const { position } = this.camera;
    const { moving, shadows } = this.content.fade(
      position,
      this.controls.target,
      this.state.wallFade,
    );
    if (shadows) this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
    if (moving) this.draw();
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    // Resizing clears the canvas; drawn again before this frame is shown.
    if (this.state) this.renderer.render(this.scene, this.camera);
  }

  /** The sun's shadows and the camera's reach, for the size of the plan. */
  private fitLights(): void {
    const { totalW, totalL } = this.content.bounds;
    const reach = Math.max(totalW, totalL) * 0.8;
    const { camera } = this.sun.shadow;
    camera.left = -reach;
    camera.right = reach;
    camera.top = reach;
    camera.bottom = -reach;
    camera.updateProjectionMatrix();
    const start = startPosition(totalW, totalL, this.camera.aspect).length();
    this.controls.maxDistance = Math.max(1500, start * 1.5);
  }

  private paintSurroundings({ isDark, colors }: SceneState): void {
    this.background.set(colors.background);
    this.sun.intensity = isDark ? 0.9 : 1.7;
    this.sky.color.set(isDark ? "#1e1b4b" : "#bae6fd");
    this.sky.groundColor.set(isDark ? "#0f172a" : "#fed7aa");
    this.sky.intensity = isDark ? 0.15 : 0.25;
    if (this.grid) {
      this.scene.remove(this.grid);
      this.grid.dispose();
    }
    // 80 x 80 m in steps of 50 cm, and well below 0: rugs and the floor need the space above it.
    this.grid = new THREE.GridHelper(8000, 160, colors.gridMiddle, colors.grid);
    this.grid.position.y = -2;
    this.scene.add(this.grid);
  }
}

/** The sun and the fading aren't content: turning the sun touches nothing that stands in the room. */
function contentChanged(a: SceneState, b: SceneState): boolean {
  return (
    a.rooms !== b.rooms ||
    a.selectedIds !== b.selectedIds ||
    a.isDark !== b.isDark ||
    a.colors !== b.colors ||
    a.labels !== b.labels ||
    a.flooring !== b.flooring ||
    a.ceiling !== b.ceiling ||
    a.lighting !== b.lighting ||
    a.lightsOff !== b.lightsOff
  );
}
