import * as THREE from 'three';
import { loadGo2 } from '../model/go2.js';
import { GO2_START, VICT, VICT_YAW, WALLS, WALL_H } from '../arena.js';
import { routePose } from './planner-path.js';
import { DEMO_CLEAR_SIZE, LOCAL_WINDOW, WALL_LENGTH, WALL_OFFSET } from './supervisor.js';
import { makeSeatedMannequin } from '../model/seated-mannequin.js';

const WIDTH = 10, DEPTH = 7, CELL = 0.05;
const GLOBAL_INFLATION = .55, LOCAL_INFLATION = .75;
const GLOBAL_HARD_INFLATION = .165;

function costTexture({ width, depth, cell, inflation, center = [0, 0], obstacle, windowSize,
  local = Boolean(obstacle), wallSegments = WALLS }) {
  const canvas = document.createElement('canvas');
  const columns = Math.round(width / cell), rows = Math.round(depth / cell);
  canvas.width = windowSize ? Math.round(windowSize / cell) : columns;
  canvas.height = windowSize ? Math.round(windowSize / cell) : rows;
  const context = canvas.getContext('2d');
  const image = context.createImageData(canvas.width, canvas.height);
  const distances = new Float32Array(columns * rows);
  const boxDistances = obstacle ? new Float32Array(distances.length) : null;
  const gridLight = new Uint8Array(distances.length);
  const coverage = new Uint8Array(distances.length);
  const walls = wallSegments.map(([ax, ay, bx, by]) => {
    const dx = bx - ax, dy = by - ay;
    return { ax, ay, dx, dy, lengthSq: dx * dx + dy * dy };
  });
  const floor = local ? [27, 24, 30] : [17, 29, 44];
  const high = local ? [217, 103, 39] : [43, 132, 218];
  for (let row = 0; row < rows; row++) {
    const y = center[1] + depth / 2 - (row + 0.5) * cell;
    for (let column = 0; column < columns; column++) {
      const x = center[0] + (column + 0.5) * cell - width / 2;
      const i = row * columns + column;
      let distanceSq = Infinity;
      for (const { ax, ay, dx, dy, lengthSq } of walls) {
        const t = THREE.MathUtils.clamp(((x - ax) * dx + (y - ay) * dy) / lengthSq, 0, 1);
        distanceSq = Math.min(distanceSq, (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2);
      }
      if (obstacle) {
        const dx = Math.max(0, Math.abs(x - obstacle.x) - obstacle.size / 2);
        const dy = Math.max(0, Math.abs(y - obstacle.y) - obstacle.size / 2);
        boxDistances[i] = Math.hypot(dx, dy);
      }
      distances[i] = Math.sqrt(distanceSq);
      gridLight[i] = row % 10 === 0 || column % 10 === 0 ? 7 : 0;
      const outside = Math.abs(x) > WIDTH / 2 || Math.abs(y) > DEPTH / 2;
      coverage[i] = obstacle && outside ? 56 + gridLight[i] * 8 : 255;
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  let lastRadius, lastLeft, lastTop, lastDetection, lastClear;
  function setWindow(x, y, radius, detection, wipe = 0) {
    const left = THREE.MathUtils.clamp(Math.round((x - center[0]) / cell + (columns - canvas.width) / 2), 0, columns - canvas.width);
    const top = THREE.MathUtils.clamp(Math.round((center[1] - y) / cell + (rows - canvas.height) / 2), 0, rows - canvas.height);
    const clearCells = Math.round(DEMO_CLEAR_SIZE / cell);
    const clearLeft = Math.round((canvas.width - clearCells) / 2);
    const clearTop = Math.round((canvas.height - clearCells) / 2);
    const clearRight = clearLeft + Math.round(clearCells * wipe);
    const clearBottom = clearTop + clearCells;
    if (radius === lastRadius && left === lastLeft && top === lastTop && detection === lastDetection && clearRight === lastClear) return;
    lastRadius = radius;
    lastLeft = left;
    lastTop = top;
    lastDetection = detection;
    lastClear = clearRight;
    const range = local ? radius : radius - GLOBAL_HARD_INFLATION;
    const inflationCost = distance => {
      const remaining = Math.max(0, radius - distance);
      let cost = Math.min(1, remaining / range) ** 1.15;
      // Keep the edge of the orange band readable as the radius expands.
      if (local) cost = .88 * cost + .12 * Math.min(remaining / cell, 1);
      return cost;
    };
    for (let row = 0; row < canvas.height; row++) {
      let cellIndex = (top + row) * columns + left;
      let pixel = 4 * row * canvas.width;
      const clearedRow = row >= clearTop && row < clearBottom;
      for (let column = 0; column < canvas.width; column++, cellIndex++, pixel += 4) {
        const wallCost = inflationCost(distances[cellIndex]);
        const boxCost = obstacle && detection > 0 ? detection * inflationCost(boxDistances[cellIndex]) : 0;
        const cost = Math.max(wallCost, boxCost);
        for (let channel = 0; channel < 3; channel++) {
          image.data[pixel + channel] = THREE.MathUtils.lerp(floor[channel], high[channel], cost) + gridLight[cellIndex];
        }
        image.data[pixel + 3] = clearedRow && column >= clearLeft && column < clearRight ? 0 : coverage[cellIndex];
      }
    }
    context.putImageData(image, 0, 0);
    texture.needsUpdate = true;
  }
  setWindow(...center, inflation, 0);
  return { texture, setWindow };
}

function makeMapWindow(texture) {
  const overlay = new THREE.Mesh(new THREE.PlaneGeometry(LOCAL_WINDOW, LOCAL_WINDOW),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 1, transparent: true, opacity: 0, depthWrite: false }));
  overlay.position.z = .011;
  overlay.receiveShadow = true;
  const half = LOCAL_WINDOW / 2;
  const perimeter = new THREE.BufferGeometry().setFromPoints([
    [-half, -half], [half, -half], [half, half], [-half, half], [-half, -half],
  ].map(([x, y]) => new THREE.Vector3(x, y, .026)));
  const border = new THREE.Line(perimeter, new THREE.LineDashedMaterial({ color: '#ff9b58', toneMapped: false,
    transparent: true, opacity: 0, dashSize: .16, gapSize: .1 }));
  border.computeLineDistances();
  const window = new THREE.Group();
  window.add(overlay, border);
  return { window, overlay, border };
}

function makeLocalView(world, { route, poseIndex, box, boxSize }) {
  const center = route[poseIndex];
  const obstacle = { x: box[0], y: box[1], size: boxSize };
  const cell = .025;
  const extents = [0, 1].map(axis => {
    const coordinates = route.map(point => point[axis]);
    const lower = Math.min(...coordinates), upper = Math.max(...coordinates);
    return { center: (lower + upper) / 2, size: Math.ceil((upper - lower + LOCAL_WINDOW + cell) / cell) * cell };
  });
  // Crop a fixed world-space field as the 5 m window follows the Go2.
  const field = costTexture({ width: extents[0].size, depth: extents[1].size, cell, inflation: GLOBAL_INFLATION,
    center: extents.map(axis => axis.center), obstacle, windowSize: LOCAL_WINDOW });
  const { window, overlay, border } = makeMapWindow(field.texture);

  const boxHeight = .34;
  const carton = new THREE.Group();
  carton.position.set(...box, .003);
  const cardboard = new THREE.MeshStandardMaterial({ color: '#ae8256', roughness: .94, transparent: true, opacity: 0 });
  const tapeMaterial = new THREE.MeshStandardMaterial({ color: '#e1c29a', roughness: .78, transparent: true, opacity: 0 });
  const crate = new THREE.Mesh(new THREE.BoxGeometry(boxSize, boxSize, boxHeight), cardboard);
  crate.position.z = boxHeight / 2;
  const tape = new THREE.Mesh(new THREE.PlaneGeometry(boxSize * .24, boxSize), tapeMaterial);
  tape.position.z = boxHeight + .002;
  carton.add(crate, tape);

  const curve = new THREE.CatmullRomCurve3(route.slice(7).map(([x, y]) => new THREE.Vector3(x, y, .034)));
  const path = new THREE.Mesh(new THREE.TubeGeometry(curve, route.length * 2, .027, 6, false),
    new THREE.MeshBasicMaterial({ color: '#42ddf3', toneMapped: false, transparent: true, opacity: 0, depthWrite: false }));
  path.renderOrder = 1;
  world.add(window, carton, path);

  return function update(state, x, y) {
    const { scan, boxReveal, routeBlend, expansion, rolling } = state ?? { scan: 0, boxReveal: 0, routeBlend: 0 };
    window.visible = scan > 0;
    overlay.material.opacity = .92 * scan;
    if (window.visible) {
      const [cx, cy] = rolling ? [x, y] : center;
      window.position.set(cx, cy, 0);
      field.setWindow(cx, cy, THREE.MathUtils.lerp(GLOBAL_INFLATION, LOCAL_INFLATION, expansion), boxReveal);
    }
    border.material.opacity = scan;
    carton.visible = boxReveal > 0;
    cardboard.opacity = tapeMaterial.opacity = boxReveal;
    path.visible = routeBlend > 0;
    path.material.opacity = .82 * routeBlend;
  };
}

function makeRecoveryMap(world) {
  const field = costTexture({ width: LOCAL_WINDOW, depth: LOCAL_WINDOW, cell: .025, inflation: LOCAL_INFLATION,
    local: true, wallSegments: [[WALL_OFFSET, -WALL_LENGTH / 2, WALL_OFFSET, WALL_LENGTH / 2]] });
  const { window, overlay, border } = makeMapWindow(field.texture);
  overlay.receiveShadow = false;
  world.add(window);
  return diagram => {
    window.visible = Boolean(diagram?.opacity);
    if (!window.visible) return;
    const { pose: [x, y, heading], opacity, wipe } = diagram;
    window.position.set(x, y, .012);
    window.rotation.z = heading - Math.PI / 2;
    overlay.material.opacity = .83 * opacity;
    border.material.opacity = .88 * opacity;
    field.setWindow(0, 0, LOCAL_INFLATION, 0, wipe);
  };
}

export async function createCostmap(canvas, dogLabel, goal, demo) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  const world = new THREE.Group();
  const arena = new THREE.Group();
  world.add(arena);
  world.rotation.x = -Math.PI / 2;
  scene.add(world, new THREE.HemisphereLight('#dbe7f5', '#26354b', 1.35));
  const key = new THREE.DirectionalLight('#fff4e8', 2.25);
  key.position.set(-3, 8, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 22 });
  key.shadow.normalBias = .025;
  scene.add(key);

  const base = new THREE.Mesh(new THREE.BoxGeometry(WIDTH + .12, DEPTH + .12, .15),
    new THREE.MeshStandardMaterial({ color: '#223650', roughness: 1 }));
  base.position.z = -.075;
  arena.add(base);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, DEPTH),
    new THREE.MeshStandardMaterial({ map: costTexture({ width: WIDTH, depth: DEPTH, cell: CELL, inflation: GLOBAL_INFLATION }).texture, roughness: 1 }));
  floor.position.z = .002;
  floor.receiveShadow = true;
  arena.add(floor);
  const cameraFloor = new THREE.Mesh(floor.geometry, new THREE.MeshStandardMaterial({
    color: '#39495c', roughness: 1, transparent: true, depthWrite: false,
  }));
  cameraFloor.position.z = .004;
  cameraFloor.receiveShadow = true;
  arena.add(cameraFloor);

  const wallSide = new THREE.MeshStandardMaterial({ color: '#273b54', roughness: .85 });
  const wallCap = new THREE.MeshStandardMaterial({ color: '#9fb3c8', roughness: .6 });
  for (const [x, y, endX, endY] of WALLS) {
    const length = Math.hypot(endX - x, endY - y);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(length + .09, .09, WALL_H),
      [wallSide, wallSide, wallSide, wallSide, wallCap, wallSide]);
    mesh.position.set((x + endX) / 2, (y + endY) / 2, WALL_H / 2);
    mesh.rotation.z = Math.atan2(endY - y, endX - x);
    mesh.castShadow = mesh.receiveShadow = true;
    arena.add(mesh);
  }

  const marker = new THREE.Mesh(new THREE.CircleGeometry(.12, 32), new THREE.MeshBasicMaterial({ color: '#22c7e8' }));
  marker.position.set(...goal, .008);
  arena.add(marker);
  const victim = makeSeatedMannequin();
  victim.position.set(...VICT, .005);
  victim.rotation.z = VICT_YAW;
  arena.add(victim);
  const arenaMaterials = new Set();
  arena.traverse(piece => {
    if (piece.isMesh && piece !== cameraFloor) [piece.material].flat().forEach(material => arenaMaterials.add(material));
  });

  const temporaryWall = new THREE.Mesh(new THREE.BoxGeometry(WALL_LENGTH, .11, .25),
    new THREE.MeshStandardMaterial({ color: '#8ba1b7', roughness: .8, transparent: true }));
  temporaryWall.visible = false;
  world.add(temporaryWall);

  const { dog, legs, standingAngle } = await loadGo2(GO2_START);
  world.add(dog);
  const ring = new THREE.Mesh(new THREE.RingGeometry(.42, .45, 48),
    new THREE.MeshBasicMaterial({ color: '#ff6a13', transparent: true, depthWrite: false }));
  ring.position.set(...GO2_START, .009);
  world.add(ring);
  renderer.shadowMap.needsUpdate = true;

  const camera = new THREE.PerspectiveCamera(35, 1, .04, 70);
  const wideTarget = new THREE.Vector3(0, -.9, .13);
  const closeTarget = new THREE.Vector3(...GO2_START, .25);
  const overheadTarget = new THREE.Vector3(0, 0, 0);
  const wideDirection = new THREE.Vector3(.16, -1, .79).normalize();
  const closeDirection = new THREE.Vector3(.06, -.28, 1).normalize();
  const overheadDirection = new THREE.Vector3(0, 0, 1);
  const localCenter = demo.route[demo.poseIndex];
  const localTarget = new THREE.Vector3(...localCenter, 0);
  const slope = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const corners = [-WIDTH / 2, WIDTH / 2].flatMap(x => [-DEPTH / 2, DEPTH / 2].flatMap(y =>
    [-.15, WALL_H].map(z => new THREE.Vector3(x, y, z).sub(wideTarget))));
  function fitDistance(bounds, direction, upAxis) {
    const right = new THREE.Vector3().crossVectors(upAxis, direction).normalize();
    const up = direction.clone().cross(right);
    return Math.max(...bounds.map(corner => corner.dot(direction) + Math.max(
      Math.abs(corner.dot(right)) / (slope * camera.aspect * .87),
      Math.abs(corner.dot(up)) / (slope * .9),
    )));
  }

  function fitOverhead(halfWidth, halfDepth) {
    return WALL_H + Math.max(halfWidth / (slope * camera.aspect * .87), halfDepth / (slope * .9));
  }

  const focus = new THREE.Vector3(), eye = new THREE.Vector3(), projected = new THREE.Vector3();
  const lookTarget = new THREE.Vector3(), viewOffset = new THREE.Vector3();
  let width = 0, height = 0, wideDistance = 0, overheadDistance = 0, localDistance = 0, recoveryDistance = 0;
  let lastProgress = -1, lastLocalTime, lastLocalMode, updateLocalView, updateRecoveryMap, dogInLocalView = false;
  function draw(progress, local) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || (progress === lastProgress && local?.time === lastLocalTime && local?.mode === lastLocalMode && w === width && h === height)) return;
    if (w !== width || h !== height) {
      width = w;
      height = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      wideDistance = fitDistance(corners, wideDirection, new THREE.Vector3(0, 0, 1));
      overheadDistance = fitOverhead(WIDTH / 2 + .06, DEPTH / 2 + .06);
      localDistance = fitOverhead(LOCAL_WINDOW / 2, LOCAL_WINDOW / 2);
      recoveryDistance = fitOverhead(LOCAL_WINDOW / 2 + .43, LOCAL_WINDOW / 2);
    }
    lastProgress = progress;
    lastLocalTime = local?.time;
    lastLocalMode = local?.mode;
    const pullback = THREE.MathUtils.smoothstep(progress, 0, .72);
    const tilt = THREE.MathUtils.smoothstep(progress, .56, 1);
    const closeDistance = 2.25;
    const pulledBackDistance = closeDistance * (wideDistance / closeDistance) ** pullback;
    const zoom = local?.zoom ?? 0;
    const globalDistance = THREE.MathUtils.lerp(pulledBackDistance, overheadDistance, tilt);
    const baseDistance = THREE.MathUtils.lerp(globalDistance, localDistance, zoom);
    const recovery = local?.recovery;
    const closeRange = recovery ? recoveryDistance : local?.closeDistance;
    const distance = closeRange
      ? baseDistance * (closeRange / baseDistance) ** local.closeUp
      : baseDistance;
    focus.copy(closeTarget).lerp(wideTarget, pullback).lerp(overheadTarget, tilt);
    focus.lerp(localTarget, Math.min(zoom, 1));
    if (recovery) {
      projected.set(...recovery.focus, 0);
      focus.lerp(projected, local.closeUp);
    }
    eye.copy(closeDirection).lerp(wideDirection, pullback).normalize().lerp(overheadDirection, tilt)
      .normalize().multiplyScalar(distance).add(focus);
    // At the overhead pose, point the top of the frame along the map's +Y axis.
    const screenHeading = recovery?.heading ?? Math.PI / 2;
    camera.up.set(tilt * Math.cos(screenHeading), 1 - tilt, -tilt * Math.sin(screenHeading));
    const yolo = local?.yolo;
    if (yolo) {
      lookTarget.set(VICT[0], VICT[1] + .13, .54);
      viewOffset.set(...yolo.camera, .77).sub(lookTarget);
      eye.sub(focus).normalize().lerp(projected.copy(viewOffset).normalize(), yolo.tilt).normalize()
        .multiplyScalar(THREE.MathUtils.lerp(distance, viewOffset.length(), yolo.tilt));
      focus.lerp(lookTarget, yolo.tilt);
      eye.add(focus);
      camera.up.lerp(projected.set(0, 1, 0), yolo.tilt).normalize();
    }
    const closeFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(23)) * Math.max(1, 1.35 / camera.aspect)));
    const fov = THREE.MathUtils.lerp(35, closeFov, yolo?.tilt ?? 0);
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.position.copy(world.localToWorld(eye));
    camera.lookAt(world.localToWorld(focus));

    if (Boolean(local) !== dogInLocalView) {
      dogInLocalView = Boolean(local);
      dog.traverse(piece => { if (piece.isMesh) piece.castShadow = !dogInLocalView; });
      renderer.shadowMap.needsUpdate = true;
    }
    const travel = local?.travel ?? 0;
    const [x, y, heading] = local?.pose ?? routePose(demo.route, demo.poseIndex, travel);
    if (local && !updateLocalView) updateLocalView = makeLocalView(world, demo);
    updateLocalView?.(local, x, y);
    const diagram = recovery?.diagram;
    if (diagram && !updateRecoveryMap) updateRecoveryMap = makeRecoveryMap(world);
    updateRecoveryMap?.(diagram);
    const arenaOpacity = recovery?.arenaOpacity ?? 1;
    arena.visible = arenaOpacity > 0;
    for (const material of arenaMaterials) {
      const transparent = arenaOpacity < 1;
      if (material.transparent !== transparent) material.needsUpdate = true;
      material.transparent = transparent;
      material.opacity = arenaOpacity;
    }
    cameraFloor.material.opacity = yolo ? (yolo.floorBlend ?? 1) * arenaOpacity : 0;
    cameraFloor.visible = cameraFloor.material.opacity > 0;
    marker.visible = !yolo;
    victim.visible = !local?.hideVictim;
    ring.material.opacity = yolo ? 0 : arenaOpacity;
    temporaryWall.visible = Boolean(recovery?.wallOpacity);
    if (temporaryWall.visible) {
      temporaryWall.position.set(...recovery.wall, .125);
      temporaryWall.rotation.z = recovery.wallHeading;
      temporaryWall.material.opacity = recovery.wallOpacity;
    }
    dog.position.set(x, y, .32);
    dog.rotation.z = heading;
    const stride = local?.stride ?? .14 * Math.sin(travel * demo.poseIndex * .46) * Math.sin(Math.PI * travel);
    for (const { thigh, pair } of legs) thigh.rotation.y = standingAngle + pair * stride;
    ring.position.set(x, y, .016);
    renderer.render(scene, camera);

    const [screenX, screenY] = project(x, y, .6);
    dogLabel.style.left = `${screenX}px`;
    dogLabel.style.top = `${screenY - 12 * tilt}px`;
    dogLabel.style.opacity = THREE.MathUtils.smoothstep(progress, .6, 1);
  }

  function project(x, y, z = .014) {
    projected.set(x, y, z);
    world.localToWorld(projected).project(camera);
    return [(projected.x + 1) * width / 2, (1 - projected.y) * height / 2];
  }

  return { draw, project, cloneRobot: () => dog.clone() };
}
