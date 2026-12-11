import * as THREE from 'three';
import { SIM_CASES, SIM_PREVIEWS, caseWalls } from './sim-cases.js';

const START_COLOR = '#4bddaa', GOAL_COLOR = '#61adff', ROUTE_COLOR = '#ff9b58';

function makeBoard(test, cloneDog) {
  const [left, top, right, bottom] = test.bounds;
  const unit = test.pixelsPerMetre;
  const featured = Boolean(test.start);
  const width = (right - left) / unit, depth = (bottom - top) / unit;
  const point = ([x, y], z = 0) => new THREE.Vector3((x - (left + right) / 2) / unit, ((top + bottom) / 2 - y) / unit, z);
  const world = new THREE.Group();

  const floor = new THREE.Mesh(new THREE.BoxGeometry(width, depth, .18),
    new THREE.MeshStandardMaterial({ color: featured ? '#1a2b40' : '#132131', roughness: 1 }));
  floor.position.z = -.09;
  world.add(floor);
  const lines = [];
  for (let x = -width / 2 + .5; x < width / 2; x += .5) lines.push(x, -depth / 2, .006, x, depth / 2, .006);
  for (let y = -depth / 2 + .5; y < depth / 2; y += .5) lines.push(-width / 2, y, .006, width / 2, y, .006);
  const grid = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  world.add(new THREE.LineSegments(grid, new THREE.LineBasicMaterial({ color: '#32465e', transparent: true, opacity: featured ? .6 : .32 })));

  const wall = new THREE.MeshStandardMaterial({ color: featured ? '#304e69' : '#253649', roughness: .9 });
  const cap = new THREE.MeshStandardMaterial({ color: featured ? '#8fa8bd' : '#536981', roughness: .76 });
  const wallMaterials = [wall, wall, wall, wall, cap, wall];
  function addWall([x0, y0, x1, y1], material, height) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry((x1 - x0) / unit, (y1 - y0) / unit, height), material);
    mesh.position.copy(point([(x0 + x1) / 2, (y0 + y1) / 2], height / 2));
    world.add(mesh);
  }
  caseWalls(test).forEach(rectangle => addWall(rectangle, wallMaterials, .28));
  if (test.blocker) addWall(test.blocker, new THREE.MeshStandardMaterial({ color: '#765641', roughness: .92 }), .25);
  if (!featured) return { world, width, depth };

  function marker(pose, color, start) {
    const group = new THREE.Group();
    group.position.copy(point(pose, .018));
    group.rotation.z = pose[2];
    const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    const circle = start ? new THREE.RingGeometry(.30, .35, 40) : new THREE.RingGeometry(.11, .17, 32);
    group.add(new THREE.Mesh(circle, mat));
    const base = start ? .34 : .15;
    const arrow = new THREE.Shape();
    arrow.moveTo(base, -.035);
    arrow.lineTo(base + .16, -.035);
    arrow.lineTo(base + .16, -.11);
    arrow.lineTo(base + .32, 0);
    arrow.lineTo(base + .16, .11);
    arrow.lineTo(base + .16, .035);
    arrow.lineTo(base, .035);
    arrow.closePath();
    group.add(new THREE.Mesh(new THREE.ShapeGeometry(arrow), mat));
    if (start && cloneDog) {
      const dog = cloneDog();
      dog.position.set(0, 0, .32);
      dog.rotation.set(0, 0, 0);
      group.add(dog);
    }
    world.add(group);
  }
  marker(test.start, START_COLOR, true);
  marker(test.goal, GOAL_COLOR, false);
  const curve = new THREE.CatmullRomCurve3(test.route.map(p => point(p, .042)));
  const path = new THREE.Mesh(new THREE.TubeGeometry(curve, 120, .038, 6, false),
    new THREE.MeshBasicMaterial({ color: ROUTE_COLOR, toneMapped: false }));
  world.add(path);
  return { world, path, width, depth, start: point(test.start) };
}

export function createSimGallery(canvas, cloneDog, closeDistance) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), floor = new THREE.Group();
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor, new THREE.HemisphereLight('#dbe7f5', '#26354b', 1.35));
  const light = new THREE.DirectionalLight('#fff4e8', 2.25);
  light.position.set(-3, 8, 4);
  scene.add(light);

  const boards = SIM_CASES.map(test => makeBoard(test, cloneDog));
  const scales = [1, 1, .57, .61];
  const gap = 1.05;
  const columnWidths = [0, 1].map(col => Math.max(boards[col].width, boards[col + 2].width * scales[col + 2]));
  const rowDepths = [Math.max(boards[0].depth, boards[1].depth), Math.max(boards[2].depth * scales[2], boards[3].depth * scales[3])];
  const totalWidth = columnWidths[0] + columnWidths[1] + gap;
  const totalDepth = rowDepths[0] + rowDepths[1] + gap;
  const columns = [(columnWidths[0] - totalWidth) / 2, (totalWidth - columnWidths[1]) / 2];
  const rows = [(totalDepth - rowDepths[0]) / 2, (rowDepths[1] - totalDepth) / 2];
  boards.forEach(({ world }, i) => {
    world.scale.setScalar(scales[i]);
    world.position.set(columns[i % 2], rows[Math.floor(i / 2)], 0);
    floor.add(world);
  });
  const previewWidth = 3.1, previewGap = .38;
  const rightPreview = -totalWidth / 2 - .70 - previewWidth / 2;
  const previewCenters = [
    [rightPreview, 2.65],
    [rightPreview - previewWidth - previewGap, 1.72],
    [rightPreview, .05],
    [rightPreview - previewWidth - previewGap, -.92],
    [rightPreview, -2.52],
  ];
  SIM_PREVIEWS.forEach((test, i) => {
    const { world, width, depth } = makeBoard(test);
    world.scale.setScalar(previewWidth / Math.max(width, depth * 1.25));
    world.position.set(...previewCenters[i], -.20);
    floor.add(world);
  });

  const camera = new THREE.PerspectiveCamera(35, 1, .04, 90);
  camera.up.set(0, 0, -1);
  const overhead = new THREE.Vector3(0, 0, 1);
  const elevated = new THREE.Vector3(0, -.55, 1).normalize();
  const right = new THREE.Vector3(0, 1, 0).cross(elevated).normalize();
  const up = elevated.clone().cross(right);
  const slope = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const center = new THREE.Vector3(-1.7, 0, 0);
  const anchor = boards[0].start.clone().add(boards[0].world.position);
  const corners = boards.flatMap(({ world, width, depth }, i) =>
    [-width / 2, width / 2].flatMap(x => [-depth / 2, depth / 2].flatMap(y =>
      [-.18, .35].map(z => new THREE.Vector3(x, y, z).multiplyScalar(scales[i]).add(world.position)))));
  // Include the outer previews in the fit while letting their left edges sit just off the panel.
  corners.push(new THREE.Vector3(rightPreview - previewWidth - previewGap - previewWidth * .38, 0, 0));
  corners.forEach(corner => corner.sub(center));
  const focus = new THREE.Vector3(), eye = new THREE.Vector3();
  let previousPullback, previousRoute, width = 0, height = 0, wideDistance;
  return (pullback, routeProgress) => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || (w === width && h === height && pullback === previousPullback && routeProgress === previousRoute)) return;
    if (w !== width || h !== height) {
      width = w;
      height = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      wideDistance = Math.max(...corners.map(corner => corner.dot(elevated) + Math.max(
        Math.abs(corner.dot(right)) / (slope * camera.aspect * .91),
        Math.abs(corner.dot(up)) / (slope * .88),
      )));
    }
    previousPullback = pullback;
    previousRoute = routeProgress;
    focus.copy(anchor).lerp(center, pullback);
    const distance = closeDistance * (wideDistance / closeDistance) ** pullback;
    eye.copy(overhead).lerp(elevated, pullback).normalize().multiplyScalar(distance).add(focus);
    camera.position.copy(floor.localToWorld(eye));
    camera.lookAt(floor.localToWorld(focus));
    for (const { path } of boards) path.geometry.setDrawRange(0, 36 * Math.floor(routeProgress * 120));
    renderer.render(scene, camera);
  };
}

export function drawSimPlans(canvas, slots) {
  const pen = canvas.getContext('2d');
  const frame = canvas.getBoundingClientRect();
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!pen || !width || !height) return;
  const dpr = Math.min(devicePixelRatio, 2);
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  pen.setTransform(dpr, 0, 0, dpr, 0, 0);
  function drawPlan(test, x, y, w, h) {
    const [left, top, right, bottom] = test.bounds;
    const scale = .86 * Math.min(w / (right - left), h / (bottom - top));
    const bx = x - (right + left) / 2 * scale, by = y - (top + bottom) / 2 * scale;
    const fill = ([x0, y0, x1, y1]) => pen.fillRect(bx + x0 * scale, by + y0 * scale, (x1 - x0) * scale, (y1 - y0) * scale);
    pen.fillStyle = test.start ? '#1a2b40' : '#132131'; fill(test.bounds);
    pen.fillStyle = test.start ? '#68849d' : '#536981'; caseWalls(test).forEach(fill);
    if (test.blocker) { pen.fillStyle = '#765641'; fill(test.blocker); }
    if (!test.start) return;
    pen.beginPath();
    test.route.forEach(([x, y], i) => i ? pen.lineTo(bx + x * scale, by + y * scale) : pen.moveTo(bx + x * scale, by + y * scale));
    pen.lineWidth = 2; pen.strokeStyle = ROUTE_COLOR; pen.stroke();
    for (const [[x, y, heading], color] of [[test.start, START_COLOR], [test.goal, GOAL_COLOR]]) {
      pen.save(); pen.translate(bx + x * scale, by + y * scale); pen.rotate(-heading);
      pen.fillStyle = color; pen.beginPath(); pen.arc(0, 0, 4, 0, Math.PI * 2); pen.fill();
      pen.beginPath(); pen.moveTo(14, 0); pen.lineTo(5, -4); pen.lineTo(5, 4); pen.fill();
      pen.restore();
    }
  }
  const sx = width / frame.width, sy = height / frame.height;
  SIM_CASES.forEach((test, index) => {
    const area = slots[index].getBoundingClientRect();
    drawPlan(test, (area.left + area.width / 2 - frame.left) * sx, (area.top + area.height / 2 - frame.top) * sy,
      area.width * sx, area.height * sy);
  });
  const previewPositions = [[.21, .31], [.08, .42], [.21, .55], [.08, .68], [.21, .79]];
  SIM_PREVIEWS.forEach((test, index) => {
    const [x, y] = previewPositions[index];
    drawPlan(test, x * width, y * height, .14 * width, .22 * height);
  });
}
