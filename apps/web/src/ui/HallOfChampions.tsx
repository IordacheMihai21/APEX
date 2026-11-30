import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { SOFT_RED, buildCarF1, carDetail } from "../game3d/carF1";
import { CHAMPIONS, type Champion } from "../content/champions";
import { OPERATOR } from "../legal";
import { LANG, t } from "../i18n";

const GOLD = "#f5c518";
const monthName = (m: string) => {
  const s = new Date(`${m}-15T12:00:00`).toLocaleDateString(LANG === "es" ? "es" : "en-GB", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** The champion's portrait for the back wall: their photo (or an empty silhouette until they send one), name under it. */
function portrait(c: Champion, photo: HTMLImageElement | null): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = 768;
  cv.height = 1024;
  const g = cv.getContext("2d")!;
  g.fillStyle = "#101216";
  g.fillRect(0, 0, 768, 1024);
  if (photo) {
    const s = Math.max(768 / photo.width, 820 / photo.height);
    g.drawImage(photo, (768 - photo.width * s) / 2, (820 - photo.height * s) / 2, photo.width * s, photo.height * s);
  } else {
    g.fillStyle = "#23262d";
    g.beginPath();
    g.arc(384, 330, 120, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(384, 760, 250, 230, 0, Math.PI, 0);
    g.fill();
  }
  const fade = g.createLinearGradient(0, 640, 0, 820);
  fade.addColorStop(0, "rgba(16,18,22,0)");
  fade.addColorStop(1, "rgba(16,18,22,1)");
  g.fillStyle = fade;
  g.fillRect(0, 640, 768, 180);
  g.fillStyle = "#101216";
  g.fillRect(0, 820, 768, 204);
  g.textAlign = "center";
  g.fillStyle = GOLD;
  g.font = "800 40px Inter, system-ui, sans-serif";
  g.fillText(`${monthName(c.month).toUpperCase()} · ${t("CHAMPION")}`, 384, 880);
  g.fillStyle = "#f2f2ee";
  g.font = "900 italic 104px Inter, system-ui, sans-serif";
  g.fillText(c.name, 384, 985, 700);
  return cv;
}

/**
 * The showroom: the champion's car on a turntable ringed in light, under spotlights, and their portrait in a gold frame
 * on the wall behind. Drag to turn the car; it turns slowly by itself otherwise.
 */
function Showroom({ c }: { c: Champion }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!;
    const renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#050607");
    scene.fog = new THREE.Fog("#050607", 14, 30);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    scene.environment = env;
    scene.environmentIntensity = 0.25;
    const keep: { dispose(): void }[] = [env];
    const add = <T extends THREE.Object3D>(o: T) => (scene.add(o), o);
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
      keep.push(geo, mat);
      return new THREE.Mesh(geo, mat);
    };

    // polished black floor, the turntable on it, two rings of light round its edge
    const floor = add(mesh(new THREE.CircleGeometry(30, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#050607", roughness: 0.14, metalness: 0.9, envMapIntensity: 0.25 })));
    floor.receiveShadow = true;
    const table = new THREE.Group();
    scene.add(table);
    const disc = mesh(new THREE.CylinderGeometry(3.7, 3.8, 0.16, 96), new THREE.MeshStandardMaterial({ color: "#16181c", roughness: 0.3, metalness: 0.85 }));
    disc.position.y = 0.08;
    disc.receiveShadow = true;
    table.add(disc);
    const ring = (r: number, color: string, y: number) => {
      const m = mesh(new THREE.TorusGeometry(r, 0.025, 8, 160).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color }));
      m.position.y = y;
      scene.add(m);
    };
    ring(3.82, GOLD, 0.03);
    ring(3.72, "#ff6a13", 0.17);

    // the car, in the champion's colours
    const built = buildCarF1(carDetail(), { paint: c.car.paint, paint2: c.car.paint2, accent: c.car.accent, tyreBand: SOFT_RED });
    built.setNumber(c.car.number);
    built.car.position.y = 0.16;
    built.car.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    table.add(built.car);
    table.rotation.y = 0.9;

    // spotlights from the ceiling, with faint beams
    const spot = (x: number, z: number, power: number, shadow: boolean) => {
      const s = new THREE.SpotLight("#fff4e0", power, 22, 0.34, 0.6, 1.2);
      s.position.set(x, 11, z);
      s.target.position.set(0, 0, 0);
      s.castShadow = shadow;
      s.shadow.mapSize.set(1024, 1024);
      scene.add(s, s.target);
      const h = 11;
      const beam = mesh(
        new THREE.ConeGeometry(Math.tan(0.34) * h, h, 48, 1, true).translate(0, -h / 2, 0),
        new THREE.MeshBasicMaterial({ color: "#fff1d6", transparent: true, opacity: 0.012, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
      );
      beam.position.copy(s.position);
      beam.lookAt(0, 0, 0);
      beam.rotateX(-Math.PI / 2);
      scene.add(beam);
    };
    spot(0, 2, 200, true);
    spot(-6, -1, 70, false);
    spot(6, -1, 70, false);
    scene.add(new THREE.HemisphereLight("#9fb0c8", "#000000", 0.12));

    // the portrait on the back wall, framed in gold, lit from below
    const tex = new THREE.CanvasTexture(portrait(c, null));
    tex.colorSpace = THREE.SRGBColorSpace;
    keep.push(tex);
    const wall = add(mesh(new THREE.PlaneGeometry(40, 16), new THREE.MeshStandardMaterial({ color: "#070809", roughness: 0.95 })));
    wall.position.set(0, 8, -8.2);
    const pic = add(mesh(new THREE.PlaneGeometry(3.6, 4.8), new THREE.MeshBasicMaterial({ map: tex })));
    pic.position.set(0, 3.7, -8);
    const gold = new THREE.MeshBasicMaterial({ color: GOLD });
    keep.push(gold);
    for (const [w, h, x, y] of [[3.9, 0.09, 0, 6.15], [3.9, 0.09, 0, 1.25], [0.09, 5.0, -1.9, 3.7], [0.09, 5.0, 1.9, 3.7]]) {
      const bar = mesh(new THREE.BoxGeometry(w, h, 0.06), gold);
      bar.position.set(x, y, -7.98);
      scene.add(bar);
    }
    const wash = new THREE.SpotLight("#ffe7b0", 30, 12, 0.5, 0.8, 1.5);
    wash.position.set(0, 0.2, -5.5);
    wash.target.position.set(0, 5, -8);
    scene.add(wash, wash.target);
    if (c.photo) {
      const img = new Image();
      img.onload = () => {
        tex.image = portrait(c, img);
        tex.needsUpdate = true;
      };
      img.src = c.photo;
    }

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 80);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let held: number | null = null;
    let letGo = -1e9;
    const down = (e: PointerEvent) => {
      held = e.clientX;
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (held === null) return;
      table.rotation.y += (e.clientX - held) * 0.012;
      held = e.clientX;
    };
    const up = () => {
      held = null;
      letGo = performance.now();
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      // pull back on narrow screens so the turntable stays in the frame
      const d = Math.max(12, 9.5 / camera.aspect);
      camera.position.set(0, 2.6 + d * 0.12, d);
      camera.lookAt(0, 1.7, -2);
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    let raf = 0;
    let last = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const now = performance.now();
      if (held === null && !still && now - letGo > 3000) table.rotation.y += ((now - last) / 1000) * 0.35;
      last = now;
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);
    // dev builds: one frame at a set turn (for recordings), the loop stopped
    if (import.meta.env.DEV)
      Object.assign(window, {
        hallReady: true,
        hallFrame: (sec: number) => {
          cancelAnimationFrame(raf);
          table.rotation.y = 0.9 + sec * 0.35;
          renderer.render(scene, camera);
        },
      });
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      built.dispose();
      for (const k of keep) k.dispose();
      renderer.dispose();
    };
  }, [c]);
  return <canvas ref={canvas} className="block h-full w-full touch-none cursor-grab active:cursor-grabbing" aria-label={t("{name}'s car on show", { name: c.name })} />;
}

/** /champions: every month's Championship winner, their car on show and their portrait behind it. */
export function HallOfChampions() {
  const [i, setI] = useState(0);
  const c = CHAMPIONS[i];
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[920px] px-4 pt-6 pb-4 md:px-8">
        <p className="text-[14px] text-steel">{t("Every monthly Championship winner")}</p>
        <h1 className="wide mt-1 text-[clamp(30px,6vw,52px)] leading-none text-paint">{t("Hall of Champions")}</h1>
      </div>
      <div className="relative h-[min(72vh,720px)] min-h-[420px] w-full">
        <Showroom c={c} />
      </div>
      <div className="mx-auto max-w-[920px] px-4 pt-6 pb-16 md:px-8">
        {CHAMPIONS.length > 1 && (
          <div className="mb-5 flex flex-wrap gap-2">
            {CHAMPIONS.map((x, k) => (
              <button key={x.month} onClick={() => setI(k)} aria-pressed={k === i} className={`border px-3 py-1.5 text-[13px] font-semibold ${k === i ? "border-yellow text-yellow" : "border-line text-steel"}`}>
                {monthName(x.month)}
              </button>
            ))}
          </div>
        )}
        <p className="text-[13px] font-bold tracking-wide text-yellow uppercase">{monthName(c.month)}</p>
        <h2 className="wide mt-1 text-[40px] leading-none text-paint">{c.name}</h2>
        <p className="num mt-2 text-[18px] font-bold text-paint">{t("{n} Grands Prix", { n: c.gps })}</p>
        <p className="mt-2 max-w-[60ch] text-[14px] leading-snug text-steel">{c.note}</p>
        {!c.photo && (
          <div className="mt-6 border border-yellow/40 bg-board p-4 text-[14px] leading-snug text-paint">
            <p className="font-semibold">{t("{name}, this is your spot.", { name: c.name })}</p>
            <p className="mt-1 text-steel">
              {t("Send us a photo and your favourite team's colours, and we'll put you and your car on show like a true champion.")}{" "}
              <a className="text-paint underline decoration-line underline-offset-4 hover:decoration-paint" href={`mailto:${OPERATOR.email}?subject=${encodeURIComponent("Hall of Champions")}`}>
                {OPERATOR.email}
              </a>
            </p>
          </div>
        )}
        <p className="mt-8 text-[14px] text-steel">
          {t("Win a month's Championship and your car joins the hall.")}{" "}
          <a href="/championship" className="text-paint underline decoration-line underline-offset-4 hover:decoration-paint">
            {t("This month's standings")}
          </a>
        </p>
      </div>
    </div>
  );
}
