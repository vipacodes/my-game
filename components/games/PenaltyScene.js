var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
import * as THREE from "three";
import {
  BALL_RADIUS,
  GOAL_HALF_WIDTH,
  GOAL_HEIGHT,
  GOAL_Z,
  PENALTY_SPOT_Z
} from "../../lib/games/penalty3d/constants";
import { keeperPoseAt } from "../../lib/games/penalty3d/keeper";
import { simulateFlight } from "../../lib/games/penalty3d/shot";
import { PENALTY_SPOT, blockersFor } from "../../lib/games/penalty3d/scenario";
function skyTexture() {
  const c = document.createElement("canvas");
  c.width = 8;
  c.height = 256;
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#04080b");
  g.addColorStop(0.55, "#0a1720");
  g.addColorStop(0.82, "#122630");
  g.addColorStop(1, "#1b3540");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 8, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const PALETTE = {
  grassA: "#12421f",
  grassB: "#164f28",
  grassC: "#0f3d1c",
  line: "#eef6ee",
  net: "rgba(245,255,250,0.5)",
  concrete: "#39434c"
};
function grassTexture() {
  const size = 1024;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  ctx.fillStyle = PALETTE.grassA;
  ctx.fillRect(0, 0, size, size);
  const stripes = 16;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? PALETTE.grassB : PALETTE.grassC;
    ctx.fillRect(0, i * size / stripes, size, size / stripes);
  }
  for (let i = 0; i < 26e3; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const a = 0.015 + Math.random() * 0.035;
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    ctx.fillRect(x, y, 2.5, 2.5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = 8;
  return tex;
}
function ballTexture() {
  const size = 512;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#f7f9f7";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#14202b";
  const drawPanel = (cx, cy, r, rot) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2 - Math.PI / 2;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      drawPanel((x + 0.5) * 128, (y + 0.5) * 128, 46, (x + y) * 0.4);
    }
  }
  ctx.strokeStyle = "rgba(20,32,43,0.25)";
  ctx.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 128, 0);
    ctx.lineTo(i * 128, size);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function daylightTexture() {
  const c = document.createElement("canvas");
  c.width = 8;
  c.height = 256;
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#2f7fc4");
  g.addColorStop(0.45, "#79b6e0");
  g.addColorStop(0.78, "#cfe4f2");
  g.addColorStop(1, "#e8f1e4");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 8, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
class PenaltyScene {
  constructor(container) {
    __publicField(this, "renderer");
    __publicField(this, "scene");
    __publicField(this, "camera");
    __publicField(this, "container");
    __publicField(this, "clock", new THREE.Clock());
    __publicField(this, "raf", 0);
    __publicField(this, "disposed", false);
    __publicField(this, "ball");
    __publicField(this, "ballTrail");
    __publicField(this, "trailPositions");
    __publicField(this, "keeper", {
      group: new THREE.Group(),
      torso: new THREE.Mesh(),
      head: new THREE.Mesh(),
      armNear: new THREE.Mesh(),
      armFar: new THREE.Mesh(),
      legNear: new THREE.Mesh(),
      legFar: new THREE.Mesh(),
      gloves: []
    });
    __publicField(this, "crowd");
    __publicField(this, "crowdBase", []);
    __publicField(this, "crowdPhase", []);
    __publicField(this, "flashBulbs");
    __publicField(this, "netGroup", new THREE.Group());
    __publicField(this, "aimReticle");
    __publicField(this, "previewLine");
    __publicField(this, "spotLight");
    __publicField(this, "floodlights", []);
    __publicField(this, "crowdExcitement", 0);
    __publicField(this, "shake", 0);
    __publicField(this, "phase", "aim");
    __publicField(this, "dive", { x: 0, y: 1.85, commitment: 0 });
    __publicField(this, "flightTime", 0);
    __publicField(this, "flightDuration", 0);
    __publicField(this, "flightSamples", []);
    __publicField(this, "flightElapsed", 0);
    __publicField(this, "restPosition", null);
    __publicField(this, "cameraMode", "aim");
    /** Current set piece. Penalties stand on the spot; free kicks move the ball. */
    __publicField(this, "scenario", PENALTY_SPOT);
    __publicField(this, "wallGroup", new THREE.Group());
    __publicField(this, "wallMen", []);
    __publicField(this, "wallActive", false);
    __publicField(this, "wallJump", 0);
    __publicField(this, "replaying", false);
    __publicField(this, "nightMode", true);
    __publicField(this, "hemi");
    __publicField(this, "keyLight");
    __publicField(this, "rimLight");
    __publicField(this, "animate", () => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(this.animate);
      const dt = Math.min(0.05, this.clock.getDelta());
      this.updateBallAndTrail(dt);
      this.updateWall(dt);
      this.updateKeeper(dt);
      this.applyKeeperPose();
      this.updateCamera(dt);
      this.updateCrowd(dt);
      if (this.shake > 1e-3) {
        this.shake *= 0.9;
        this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.5;
        this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.35;
      }
      this.renderer.render(this.scene, this.camera);
    });
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = skyTexture();
    this.scene.fog = new THREE.Fog(858658, 60, 150);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.86;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(52, 1, 0.1, 400);
    this.buildLights();
    this.buildPitch();
    this.buildGoal();
    this.buildStadium();
    this.buildKeeper();
    this.buildWall();
    this.buildBall();
    this.buildPreview();
    this.resize();
    this.camera.position.set(0, 4.45, PENALTY_SPOT_Z + 6.6);
    this.camera.lookAt(0, 1, GOAL_Z + 2.4);
    this.animate();
  }
  /* ----------------------------------------------------------- build */
  buildLights() {
    const hemi = new THREE.HemisphereLight(9417686, 1056019, 0.42);
    this.hemi = hemi;
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(16774109, 1.35);
    key.position.set(6, 18, 14);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 60;
    key.shadow.camera.left = -18;
    key.shadow.camera.right = 18;
    key.shadow.camera.top = 18;
    key.shadow.camera.bottom = -18;
    key.shadow.bias = -8e-4;
    this.keyLight = key;
    this.scene.add(key);
    this.spotLight = new THREE.SpotLight(16054527, 190, 60, 0.62, 0.42, 1.4);
    this.spotLight.position.set(0, 22, 6);
    this.spotLight.target.position.set(0, 0, GOAL_Z - 1);
    this.scene.add(this.spotLight, this.spotLight.target);
    const rim = new THREE.DirectionalLight(9417983, 0.45);
    rim.position.set(-10, 12, -16);
    this.rimLight = rim;
    this.scene.add(rim);
  }
  buildPitch() {
    const tex = grassTexture();
    const pitch = new THREE.Mesh(
      new THREE.PlaneGeometry(58, 82, 1, 1),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.97, metalness: 0 })
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.set(0, 0, -18);
    pitch.receiveShadow = true;
    this.scene.add(pitch);
    const lineMat = new THREE.MeshBasicMaterial({ color: PALETTE.line, transparent: true, opacity: 0.82 });
    const stripe = (w, l, x, z) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), lineMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.012, z);
      this.scene.add(m);
    };
    const circle = (radius, width, x, z, thetaLength = Math.PI * 2) => {
      const ring = new THREE.Mesh(new THREE.RingGeometry(radius, radius + width, 96, 1, 0, thetaLength), lineMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.013, z);
      this.scene.add(ring);
    };
    stripe(68, 0.14, 0, GOAL_Z);
    stripe(0.14, 0.14, 0, 0);
    stripe(18.32, 0.14, 0, GOAL_Z - 5.5);
    stripe(0.14, 5.5, -9.16, GOAL_Z - 2.75);
    stripe(0.14, 5.5, 9.16, GOAL_Z - 2.75);
    stripe(40.32, 0.14, 0, GOAL_Z - 16.5);
    stripe(0.14, 16.5, -20.16, GOAL_Z - 8.25);
    stripe(0.14, 16.5, 20.16, GOAL_Z - 8.25);
    circle(9.15, 0.12, 0, GOAL_Z - 16.5, Math.PI);
    circle(9.15, 0.12, 0, -18);
    const spot = new THREE.Mesh(
      new THREE.CircleGeometry(0.16, 24),
      new THREE.MeshBasicMaterial({ color: PALETTE.line })
    );
    spot.rotation.x = -Math.PI / 2;
    spot.position.set(0, 0.014, PENALTY_SPOT_Z);
    this.scene.add(spot);
  }
  buildGoal() {
    const frameMat = new THREE.MeshStandardMaterial({ color: 16186367, roughness: 0.32, metalness: 0.22 });
    const depth = 2.1;
    const postGeo = new THREE.CylinderGeometry(0.07, 0.07, GOAL_HEIGHT, 18);
    for (const x of [-GOAL_HALF_WIDTH, GOAL_HALF_WIDTH]) {
      const post = new THREE.Mesh(postGeo, frameMat);
      post.position.set(x, GOAL_HEIGHT / 2, GOAL_Z);
      post.castShadow = true;
      this.scene.add(post);
      const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.35, 12), frameMat);
      brace.position.set(x, 0.62, GOAL_Z - depth * 0.62);
      brace.rotation.x = Math.PI * 0.33;
      this.scene.add(brace);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, GOAL_HALF_WIDTH * 2, 18), frameMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, GOAL_HEIGHT, GOAL_Z);
    bar.castShadow = true;
    this.scene.add(bar);
    const netMat = new THREE.LineBasicMaterial({ color: 14675711, transparent: true, opacity: 0.34 });
    const pts = [];
    const step = 0.19;
    for (let x = -GOAL_HALF_WIDTH; x <= GOAL_HALF_WIDTH + 1e-6; x += step) {
      const sag = 0.16 * Math.cos(x / GOAL_HALF_WIDTH * Math.PI * 0.5);
      pts.push(x, 0, GOAL_Z - depth - sag, x, GOAL_HEIGHT, GOAL_Z - depth - sag);
      pts.push(x, GOAL_HEIGHT, GOAL_Z - sag, x, GOAL_HEIGHT, GOAL_Z - depth - sag);
    }
    for (let y = 0; y <= GOAL_HEIGHT + 1e-6; y += step) {
      pts.push(-GOAL_HALF_WIDTH, y, GOAL_Z - depth, GOAL_HALF_WIDTH, y, GOAL_Z - depth);
      pts.push(-GOAL_HALF_WIDTH, y, GOAL_Z, -GOAL_HALF_WIDTH, y, GOAL_Z - depth);
      pts.push(GOAL_HALF_WIDTH, y, GOAL_Z, GOAL_HALF_WIDTH, y, GOAL_Z - depth);
    }
    for (let z = GOAL_Z; z >= GOAL_Z - depth; z -= step * 1.4) {
      pts.push(-GOAL_HALF_WIDTH, GOAL_HEIGHT, z, GOAL_HALF_WIDTH, GOAL_HEIGHT, z);
      pts.push(-GOAL_HALF_WIDTH, 0, z, -GOAL_HALF_WIDTH, GOAL_HEIGHT, z);
      pts.push(GOAL_HALF_WIDTH, 0, z, GOAL_HALF_WIDTH, GOAL_HEIGHT, z);
    }
    const netGeo = new THREE.BufferGeometry();
    netGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    this.netGroup.add(new THREE.LineSegments(netGeo, netMat));
    this.scene.add(this.netGroup);
  }
  buildStadium() {
    const concreteMat = new THREE.MeshStandardMaterial({
      color: PALETTE.concrete,
      roughness: 0.95,
      emissive: 857627,
      emissiveIntensity: 1
    });
    const TIERS = 6;
    const TIER_H = 2.3;
    const TIER_D = 2.7;
    for (let t = 0; t < TIERS; t++) {
      const y = 5.2 + t * TIER_H;
      const back = new THREE.Mesh(new THREE.BoxGeometry(104, TIER_H, TIER_D), concreteMat);
      back.position.set(0, y, -21 - t * TIER_D);
      this.scene.add(back);
      for (const side of [-1, 1]) {
        const touch = new THREE.Mesh(new THREE.BoxGeometry(TIER_D, TIER_H, 54), concreteMat);
        touch.position.set(side * (30 + t * TIER_D), y - 0.9, -12 - t * 1.1);
        this.scene.add(touch);
      }
    }
    const boardMat = new THREE.MeshStandardMaterial({ color: 924968, roughness: 0.55, metalness: 0.25 });
    const accent = new THREE.MeshBasicMaterial({ color: 3073696 });
    for (let i = 0; i < 15; i++) {
      const x = -35 + i * 5;
      if (Math.abs(x) < 5.6) continue;
      const board = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.05, 0.16), boardMat);
      board.position.set(x, 0.55, GOAL_Z - 7.4);
      this.scene.add(board);
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.1), accent);
      strip.position.set(x, 0.82, GOAL_Z - 7.31);
      this.scene.add(strip);
    }
    const count = 3200;
    const crowdGeo = new THREE.BoxGeometry(0.4, 0.58, 0.32);
    const crowdMat = new THREE.MeshBasicMaterial({ toneMapped: false });
    this.crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, count);
    const colours = [2834275, 8004147, 14211288, 1866314, 6966035, 2109504, 9080726, 11549242];
    const m = new THREE.Matrix4();
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const tier = Math.floor(Math.random() * TIERS);
      const y = 5.2 + tier * TIER_H + TIER_H / 2 + 0.29;
      let x;
      let z;
      if (i % 4 === 3) {
        const side = Math.random() > 0.5 ? 1 : -1;
        x = side * (30 + tier * TIER_D - TIER_D / 2 + Math.random() * 0.6);
        z = -12 - Math.random() * 34;
      } else {
        x = (Math.random() * 2 - 1) * 50;
        z = -21 - tier * TIER_D + TIER_D / 2 - Math.random() * 0.9;
      }
      m.makeTranslation(x, y + Math.random() * 0.12, z);
      this.crowd.setMatrixAt(i, m);
      this.crowdBase.push(m.clone());
      this.crowdPhase.push(Math.random() * Math.PI * 2);
      color.setHex(colours[Math.floor(Math.random() * colours.length)]);
      this.crowd.setColorAt(i, color);
    }
    this.crowd.instanceMatrix.needsUpdate = true;
    if (this.crowd.instanceColor) this.crowd.instanceColor.needsUpdate = true;
    this.scene.add(this.crowd);
    const flashGeo = new THREE.SphereGeometry(0.1, 6, 6);
    const flashMat = new THREE.MeshBasicMaterial({ color: 16777215, transparent: true, opacity: 0 });
    this.flashBulbs = new THREE.InstancedMesh(flashGeo, flashMat, 300);
    const fm = new THREE.Matrix4();
    for (let i = 0; i < 300; i++) {
      const tier = Math.floor(Math.random() * TIERS);
      fm.makeTranslation(
        (Math.random() * 2 - 1) * 50,
        5.2 + tier * TIER_H + TIER_H / 2 + Math.random() * 0.5,
        -21 - tier * TIER_D + TIER_D / 2 + Math.random() * 0.4
      );
      this.flashBulbs.setMatrixAt(i, fm);
    }
    this.flashBulbs.instanceMatrix.needsUpdate = true;
    this.scene.add(this.flashBulbs);
    const pylonMat = new THREE.MeshStandardMaterial({ color: 1449506, roughness: 0.85 });
    const lampMat = new THREE.MeshBasicMaterial({ color: 16774358 });
    for (const [x, z] of [
      [-26, -4],
      [26, -4],
      [-40, -40],
      [40, -40]
    ]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.9, 24, 0.9), pylonMat);
      pylon.position.set(x, 12, z);
      this.scene.add(pylon);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(5.4, 2.1, 0.45), lampMat);
      lamp.position.set(x, 24.5, z);
      this.scene.add(lamp);
      this.floodlights.push(lamp);
    }
  }
  buildKeeper() {
    const kit = new THREE.MeshStandardMaterial({ color: 16747008, roughness: 0.55, metalness: 0.06 });
    const trim = new THREE.MeshStandardMaterial({ color: 1120788, roughness: 0.7 });
    const skin = new THREE.MeshStandardMaterial({ color: 13208931, roughness: 0.8 });
    const gloveMat = new THREE.MeshStandardMaterial({ color: 1892490, roughness: 0.45, emissive: 670500, emissiveIntensity: 0.5 });
    this.keeper.torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.29, 0.52, 6, 14), kit);
    this.keeper.head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 16), skin);
    this.keeper.armNear = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.62, 5, 10), kit);
    this.keeper.armFar = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.62, 5, 10), kit);
    this.keeper.legNear = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.74, 5, 10), trim);
    this.keeper.legFar = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.74, 5, 10), trim);
    for (const mesh of [
      this.keeper.torso,
      this.keeper.head,
      this.keeper.armNear,
      this.keeper.armFar,
      this.keeper.legNear,
      this.keeper.legFar
    ]) {
      mesh.castShadow = true;
      this.keeper.group.add(mesh);
    }
    for (let i = 0; i < 2; i++) {
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), gloveMat);
      glove.castShadow = true;
      this.keeper.gloves.push(glove);
      this.keeper.group.add(glove);
    }
    this.scene.add(this.keeper.group);
  }
  /** Three-man defensive wall. Built once, moved and toggled per scenario. */
  buildWall() {
    const kit = new THREE.MeshStandardMaterial({ color: 3107800, roughness: 0.62, metalness: 0.05 });
    const shorts = new THREE.MeshStandardMaterial({ color: 15922680, roughness: 0.7 });
    const skin = new THREE.MeshStandardMaterial({ color: 11696722, roughness: 0.8 });
    for (let i = 0; i < 3; i++) {
      const man = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.5, 5, 12), kit);
      torso.position.y = 1.16;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 12), skin);
      head.position.y = 1.66;
      const legs = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.66, 4, 8), shorts);
      legs.position.y = 0.52;
      const armA = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.42, 4, 8), skin);
      armA.position.set(0.3, 1.28, 0.06);
      armA.rotation.z = -0.35;
      const armB = armA.clone();
      armB.position.x = -0.3;
      armB.rotation.z = 0.35;
      for (const m of [torso, head, legs, armA, armB]) {
        m.castShadow = true;
        man.add(m);
      }
      man.position.x = (i - 1) * 0.55;
      man.visible = false;
      this.wallGroup.add(man);
      this.wallMen.push(man);
    }
    this.wallGroup.visible = false;
    this.scene.add(this.wallGroup);
  }
  buildBall() {
    const geo = new THREE.SphereGeometry(BALL_RADIUS, 32, 24);
    const mat = new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.42, metalness: 0.05 });
    this.ball = new THREE.Mesh(geo, mat);
    this.ball.castShadow = true;
    this.ball.position.set(0, BALL_RADIUS, PENALTY_SPOT_Z);
    this.ball.rotation.set(-Math.PI / 2.2, 0.4, 0);
    this.scene.add(this.ball);
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.26, 20),
      new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.28 })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 4e-3;
    this.ball.add(shadow);
    shadow.position.set(0, -BALL_RADIUS + 6e-3, 0);
    this.trailPositions = new Float32Array(64 * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute("position", new THREE.BufferAttribute(this.trailPositions, 3));
    this.ballTrail = new THREE.Line(
      trailGeo,
      new THREE.LineBasicMaterial({ color: 16777215, transparent: true, opacity: 0.34 })
    );
    this.ballTrail.frustumCulled = false;
    this.scene.add(this.ballTrail);
  }
  buildPreview() {
    this.aimReticle = new THREE.Mesh(
      new THREE.RingGeometry(0.2, 0.3, 28),
      new THREE.MeshBasicMaterial({ color: 4849584, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    this.aimReticle.visible = false;
    this.scene.add(this.aimReticle);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(90 * 3), 3));
    this.previewLine = new THREE.Line(
      geo,
      new THREE.LineDashedMaterial({
        color: 7140800,
        dashSize: 0.22,
        gapSize: 0.16,
        transparent: true,
        opacity: 0.85
      })
    );
    this.previewLine.visible = false;
    this.previewLine.frustumCulled = false;
    this.scene.add(this.previewLine);
  }
  /* -------------------------------------------------------- public API */
  resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.85 ? 60 : w / h < 1.3 ? 54 : 50;
    this.camera.updateProjectionMatrix();
  }
  /** Place the ball (and the wall) for the next set piece. */
  setScenario(scenario) {
    this.scenario = scenario;
    this.wallActive = scenario.wallSize > 0;
    this.wallGroup.visible = this.wallActive;
    this.wallJump = 0;
    this.restPosition = null;
    const size = scenario.wallSize;
    this.wallMen.forEach((man, i) => {
      man.visible = i < size;
      man.position.x = (i - (size - 1) / 2) * 0.55;
    });
    if (this.wallActive) {
      const origin = scenario.origin;
      const blockers = blockersFor({ ...scenario, kind: "freekick" });
      const wallZ = blockers[0].center[2];
      const wallX = blockers[0].center[0];
      this.wallGroup.position.set(wallX, 0, wallZ);
      this.wallGroup.rotation.y = Math.atan2(wallX - origin[0], wallZ - origin[2]);
    }
    const spot = scenario.origin;
    this.ball.position.set(spot[0], spot[1], spot[2]);
    this.ball.rotation.set(-Math.PI / 2.2, 0.4, 0);
    this.clearTrail();
  }
  /** Day / floodlit-night lighting switch. */
  setNight(night) {
    this.nightMode = night;
    this.scene.background = night ? skyTexture() : daylightTexture();
    this.scene.fog = new THREE.Fog(night ? 858658 : 12376040, night ? 60 : 90, night ? 150 : 260);
    this.hemi.color.setHex(night ? 9417686 : 14216447);
    this.hemi.groundColor.setHex(night ? 1056019 : 4151860);
    this.hemi.intensity = night ? 0.42 : 1.15;
    this.keyLight.intensity = night ? 1.35 : 2.5;
    this.keyLight.color.setHex(night ? 16774109 : 16775400);
    this.rimLight.intensity = night ? 0.45 : 0.5;
    this.spotLight.intensity = night ? 190 : 40;
    this.renderer.toneMappingExposure = night ? 0.86 : 1;
    for (const lamp of this.floodlights) {
      lamp.material.color.setHex(night ? 16774358 : 2765624);
    }
  }
  /** Live aim preview while the shooter drags. */
  setPreview(shot) {
    if (!shot) {
      this.aimReticle.visible = false;
      this.previewLine.visible = false;
      return;
    }
    const res = simulateFlight(shot, { x: 99, y: 99, commitment: 0 }, {
      origin: this.scenario.origin,
      blockers: blockersFor(this.scenario)
    });
    const pts = this.previewLine.geometry.getAttribute("position");
    const max = Math.min(res.samples.length, pts.count);
    for (let i = 0; i < pts.count; i++) {
      const s = res.samples[Math.min(i, max - 1)];
      pts.setXYZ(i, s.position[0], s.position[1], s.position[2]);
    }
    pts.needsUpdate = true;
    this.previewLine.computeLineDistances();
    this.previewLine.visible = true;
    if (res.crossing) {
      this.aimReticle.position.set(res.crossing[0], res.crossing[1], GOAL_Z + 0.06);
      this.aimReticle.visible = true;
      const inFrame = res.outcome !== "blocked" && Math.abs(res.crossing[0]) < GOAL_HALF_WIDTH && res.crossing[1] < GOAL_HEIGHT && res.crossing[1] > 0;
      this.aimReticle.material.color.setHex(inFrame ? 4849584 : 16736109);
    } else {
      this.aimReticle.visible = false;
    }
  }
  /** Keeper commits to a dive; the flight animation starts. */
  strike(samples, duration, dive, outcome, onDone) {
    this.phase = "flight";
    this.dive = dive;
    this.flightSamples = samples;
    this.flightDuration = Math.max(0.2, duration);
    this.flightElapsed = 0;
    this.flightTime = 0;
    this.restPosition = null;
    this.replaying = false;
    this.wallJump = 0;
    this.cameraMode = "follow";
    this.aimReticle.visible = false;
    this.previewLine.visible = false;
    const o = this.scenario.origin;
    this.ball.position.set(o[0], o[1], o[2]);
    this.ball.rotation.set(-Math.PI / 2.2, 0.4, 0);
    this.clearTrail();
    const finish = () => {
      this.phase = "result";
      if (outcome === "goal") {
        this.crowdExcitement = 1;
        this.shake = 0.34;
      } else if (outcome === "save") {
        this.crowdExcitement = 0.65;
        this.shake = 0.16;
      }
      onDone();
    };
    window.setTimeout(finish, this.flightDuration * 1e3 + 60);
  }
  /**
   * Instant replay: re-run the samples already recorded for the last kick at
   * a slower rate from the behind-goal camera. No new physics, so a replay can
   * never disagree with the result.
   */
  replay(samples, duration, onDone) {
    if (samples.length < 2) return;
    this.phase = "flight";
    this.flightSamples = samples;
    this.flightDuration = Math.max(0.4, duration);
    this.flightElapsed = 0;
    this.flightTime = 0;
    this.restPosition = null;
    this.replaying = true;
    this.wallJump = 0.35;
    this.cameraMode = "replay";
    this.aimReticle.visible = false;
    this.previewLine.visible = false;
    this.clearTrail();
    const o = this.scenario.origin;
    this.ball.position.set(o[0], o[1], o[2]);
    if (onDone) window.setTimeout(onDone, this.flightDuration * 1e3 + 900);
  }
  /** Park the ball where the outcome left it and settle the camera. */
  showResult(outcome, crossing) {
    const target = crossing ? new THREE.Vector3(crossing[0], Math.max(0.12, crossing[1]), GOAL_Z - 0.55) : new THREE.Vector3(0, BALL_RADIUS, PENALTY_SPOT_Z - 1);
    if (outcome === "save") target.set(target.x, Math.max(0.9, target.y), GOAL_Z + 0.2);
    if (outcome === "miss") target.set(target.x || 0, target.y > GOAL_HEIGHT ? 2.1 : 0.2, GOAL_Z - 2.4);
    if (outcome === "blocked") {
      const o = this.scenario.origin;
      target.set(crossing ? crossing[0] : o[0], Math.max(0.2, crossing ? crossing[1] : 1), o[2] - 5);
    }
    this.restPosition = target;
    this.cameraMode = outcome === "goal" ? "behindGoal" : "aim";
  }
  /** Back to the penalty spot for the next kick. */
  resetForKick() {
    this.phase = "aim";
    this.dive = { x: 0, y: 1.85, commitment: 0 };
    this.restPosition = null;
    this.flightSamples = [];
    this.replaying = false;
    this.cameraMode = "aim";
    this.setScenario(this.scenario);
  }
  celebrateGoal() {
    this.crowdExcitement = 1;
    this.shake = 0.3;
  }
  /* ------------------------------------------------------------ update */
  clearTrail() {
    this.trailPositions.fill(0);
    this.ballTrail.geometry.getAttribute("position").needsUpdate = true;
    this.ballTrail.visible = false;
  }
  positionAlongFlight(elapsed) {
    const samples = this.flightSamples;
    if (!samples.length) return [0, BALL_RADIUS, PENALTY_SPOT_Z];
    const t = Math.min(elapsed, samples[samples.length - 1].t);
    const stepT = samples.length > 1 ? samples[1].t - samples[0].t : 1 / 240;
    const raw = t / stepT;
    const i = Math.min(samples.length - 2, Math.max(0, Math.floor(raw)));
    const f = Math.min(1, raw - i);
    const a = samples[i].position;
    const b = samples[Math.min(samples.length - 1, i + 1)].position;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  }
  updateBallAndTrail(dt) {
    const posAttr = this.ballTrail.geometry.getAttribute("position");
    if (this.phase === "flight") {
      this.flightElapsed += dt;
      const position = this.positionAlongFlight(this.flightElapsed);
      const prev = this.ball.position.clone();
      this.ball.position.set(position[0], position[1], position[2]);
      const moved = prev.distanceTo(this.ball.position);
      if (moved > 1e-5) {
        const axis = new THREE.Vector3(0, 0, 0).crossVectors(
          new THREE.Vector3(0, 1, 0),
          this.ball.position.clone().sub(prev).normalize()
        );
        if (axis.lengthSq() > 1e-6) {
          axis.normalize().applyAxisAngle(new THREE.Vector3(0, 0, 1), 0);
          this.ball.rotateOnWorldAxis(axis, moved / BALL_RADIUS);
        }
        const sideAxis = new THREE.Vector3(0, 1, 0);
        this.ball.rotateOnWorldAxis(sideAxis, moved * 0.8);
      }
      for (let i = posAttr.count - 1; i > 0; i--) {
        const px = posAttr.getX(i - 1);
        const py = posAttr.getY(i - 1);
        const pz = posAttr.getZ(i - 1);
        posAttr.setXYZ(i, px, py, pz);
      }
      posAttr.setXYZ(0, position[0], position[1], position[2]);
      posAttr.needsUpdate = true;
      this.ballTrail.visible = !this.replaying;
    } else if (this.restPosition) {
      this.ball.position.lerp(this.restPosition, Math.min(1, dt * 6));
    }
  }
  updateWall(dt) {
    if (!this.wallActive) return;
    const rising = this.phase === "flight" && this.flightElapsed > 0.02;
    this.wallJump = THREE.MathUtils.lerp(this.wallJump, rising ? 1 : 0, Math.min(1, dt * 9));
    const hop = Math.sin(Math.min(1, this.wallJump) * Math.PI * 0.9) * 0.52;
    this.wallMen.forEach((man, i) => {
      man.position.y = hop * (i === 1 ? 1 : 0.86);
    });
    this.wallGroup.visible = this.wallActive;
  }
  updateKeeper(dt) {
    if (this.phase === "flight") this.flightTime += dt;
    else if (this.phase === "result") this.flightTime += dt;
  }
  applyKeeperPose() {
    const diving = this.phase !== "aim";
    const t = diving ? this.flightTime : 0;
    const pose = keeperPoseAt(t, diving ? this.dive : { x: 0, y: 1.85, commitment: 0 });
    const [handX, handY] = pose.to;
    const [footX, footY] = pose.from;
    const midX = (handX + footX) / 2;
    const midY = (handY + footY) / 2;
    const dx = handX - footX;
    const dy = handY - footY;
    const axisLen = Math.max(0.9, Math.hypot(dx, dy));
    const sway = diving ? 0 : Math.sin(this.clock.elapsedTime * 2.6) * 0.05;
    const bounce = diving ? 0 : Math.abs(Math.sin(this.clock.elapsedTime * 3.4)) * 0.04;
    this.keeper.group.position.set(midX + sway, midY + bounce, 0.42);
    this.keeper.group.rotation.z = Math.atan2(dx, dy);
    const half = axisLen / 2;
    this.keeper.torso.position.set(0, 0, 0);
    this.keeper.torso.scale.set(1, clamp(axisLen / 1.75, 0.62, 1.3), 1);
    this.keeper.head.position.set(0, half * 0.86, 0.02);
    const shoulder = half * 0.3;
    const reach = half * 0.92;
    const armLen = Math.max(0.34, reach - shoulder);
    const placeLimb = (mesh, y0, y1, xOff, len) => {
      mesh.position.set(xOff, (y0 + y1) / 2, 0);
      mesh.rotation.z = 0;
      mesh.scale.y = len / 0.72;
    };
    placeLimb(this.keeper.armNear, shoulder, reach, 0.2, armLen);
    placeLimb(this.keeper.armFar, shoulder, reach, -0.2, armLen);
    placeLimb(this.keeper.legNear, -half * 0.25, -half * 0.9, 0.14, half * 0.68);
    placeLimb(this.keeper.legFar, -half * 0.25, -half * 0.9, -0.14, half * 0.68);
    this.keeper.gloves[0].position.set(0.2, reach, 0);
    this.keeper.gloves[1].position.set(-0.2, reach, 0);
    if (!diving) {
      this.keeper.armNear.position.set(0.4, -half * 0.05, 0);
      this.keeper.armFar.position.set(-0.4, -half * 0.05, 0);
      this.keeper.armNear.rotation.z = 0.5;
      this.keeper.armFar.rotation.z = -0.5;
      this.keeper.gloves[0].position.set(0.62, -half * 0.24, 0.04);
      this.keeper.gloves[1].position.set(-0.62, -half * 0.24, 0.04);
    }
  }
  updateCamera(dt) {
    const k = Math.min(1, dt * 3.2);
    if (this.cameraMode === "aim") {
      const o = this.scenario.origin;
      const dist = Math.max(11, o[2] - GOAL_Z);
      const pull = Math.min(6.6, 3.2 + dist * 0.13);
      const targetPos = new THREE.Vector3(o[0] * 0.5, 2.1 + dist * 0.15, o[2] + pull);
      this.camera.position.lerp(targetPos, k * 0.8);
      this.camera.lookAt(0, 1, GOAL_Z + 2.4);
    } else if (this.cameraMode === "replay") {
      const targetPos = new THREE.Vector3(2.9, 1.75, GOAL_Z - 5.4);
      this.camera.position.lerp(targetPos, k * 0.9);
      this.camera.lookAt(this.ball.position.x * 0.6, Math.max(0.7, this.ball.position.y), this.ball.position.z);
    } else if (this.cameraMode === "follow") {
      const ball = this.ball.position;
      const distance = THREE.MathUtils.clamp(ball.z - GOAL_Z, 0.6, 14);
      const targetPos = new THREE.Vector3(
        ball.x * 0.32,
        1.35 + distance * 0.12,
        Math.max(2.2, ball.z + 3.4 + distance * 0.05)
      );
      this.camera.position.lerp(targetPos, k);
      this.camera.lookAt(ball.x * 0.4, Math.max(0.9, ball.y * 0.7 + 0.5), Math.max(GOAL_Z, ball.z - 6));
    } else {
      const targetPos = new THREE.Vector3(5.4, 2.5, GOAL_Z - 6.2);
      this.camera.position.lerp(targetPos, k * 0.7);
      this.camera.lookAt(0, 1.15, GOAL_Z - 0.4);
    }
  }
  updateCrowd(dt) {
    this.crowdExcitement = Math.max(0, this.crowdExcitement - dt * 0.42);
    const m = new THREE.Matrix4();
    const bump = this.crowdExcitement;
    for (let i = 0; i < this.crowd.count; i++) {
      if (i % 3 !== 0 && bump < 0.35) continue;
      const phase = this.crowdPhase[i];
      const bob = Math.sin(this.clock.elapsedTime * (2.4 + bump * 7) + phase) * (0.05 + bump * 0.24);
      m.copy(this.crowdBase[i]);
      m.elements[13] += bob;
      this.crowd.setMatrixAt(i, m);
    }
    this.crowd.instanceMatrix.needsUpdate = true;
    const flashMat = this.flashBulbs.material;
    flashMat.opacity = bump > 0.15 ? (0.35 + Math.random() * 0.65) * bump : 0;
    const lampMat = this.floodlights[0]?.material;
    if (lampMat && this.nightMode) {
      const glow = 1 + Math.sin(this.clock.elapsedTime * 1.7) * 0.02;
      lampMat.color.setRGB(glow, glow * 0.98, glow * 0.92);
    }
  }
  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.scene.traverse((obj) => {
      const mesh = obj;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
export {
  PenaltyScene
};
