import * as THREE from 'three';

// Z is up and the extended legs point along +X. The origin is on the floor.
export function makeSeatedMannequin() {
  const mannequin = new THREE.Group();
  const resin = new THREE.MeshStandardMaterial({ color: '#b99a7d', roughness: .72 });
  const shorts = new THREE.MeshStandardMaterial({ color: '#294d79', roughness: .91 });
  const sphere = new THREE.SphereGeometry(1, 24, 16);
  const axis = new THREE.Vector3(0, 1, 0);

  function add(geometry, material) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    mannequin.add(mesh);
    return mesh;
  }

  function roundedPart(position, dimensions, material = resin) {
    const mesh = add(sphere, material);
    mesh.position.set(...position);
    mesh.scale.set(...dimensions);
    return mesh;
  }

  function limb(start, end, startRadius, endRadius, material = resin) {
    const a = new THREE.Vector3(...start), b = new THREE.Vector3(...end);
    const direction = b.clone().sub(a);
    const mesh = add(new THREE.CylinderGeometry(endRadius, startRadius, direction.length(), 20), material);
    mesh.position.copy(a).lerp(b, .5);
    mesh.quaternion.setFromUnitVectors(axis, direction.normalize());
  }

  // Elliptical sections keep the shoulder, chest and waist in one continuous mesh.
  const torso = [
    [.14, -.34, .05, .10], [.23, -.37, .111, .153], [.36, -.403, .098, .145],
    [.49, -.42, .114, .166], [.62, -.433, .127, .194], [.70, -.44, .112, .196],
    [.76, -.44, .072, .115], [.77, -.44, .043, .063],
  ];
  const positions = [], indices = [], sides = 28;
  torso.forEach(([z, center, depth, width], row) => {
    for (let side = 0; side < sides; side++) {
      const angle = side * 2 * Math.PI / sides;
      positions.push(center + depth * Math.cos(angle), width * Math.sin(angle), z);
      if (row === torso.length - 1) continue;
      const a = row * sides + side, b = row * sides + (side + 1) % sides;
      indices.push(a, b, a + sides, b, b + sides, a + sides);
    }
  });
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  body.setIndex(indices);
  body.computeVertexNormals();
  add(body, resin);

  roundedPart([-.33, 0, .142], [.17, .177, .139], shorts);
  limb([-.441, 0, .724], [-.431, 0, .84], .059, .048);
  roundedPart([-.414, 0, .922], [.086, .073, .116]);
  roundedPart([-.337, 0, .905], [.023, .023, .029]);

  for (const sign of [-1, 1]) {
    roundedPart([-.425, sign * .071, .913], [.021, .011, .029]);
    const shoulder = [-.419, sign * .195, .662], elbow = [-.344, sign * .227, .372];
    const wrist = [-.08, sign * .172, .226];
    roundedPart(shoulder, [.072, .072, .082]);
    limb(shoulder, elbow, .061, .042);
    roundedPart(elbow, [.043, .043, .043]);
    limb(elbow, wrist, .042, .026);
    roundedPart(wrist, [.026, .026, .026]);
    roundedPart([-.037, sign * .163, .204], [.075, .037, .023]).rotation.y = .24;

    const hip = [-.333, sign * .101, .131], hem = [.061, sign * .117, .109];
    const knee = [.23, sign * .119, .091], ankle = [.644, sign * .132, .062];
    limb(hip, hem, .091, .083, shorts);
    roundedPart(hem, [.092, .082, .081], shorts);
    limb(hem, knee, .077, .067);
    roundedPart(knee, [.071, .066, .072]);
    limb(knee, ankle, .065, .037);
    roundedPart([.674, sign * .132, .109], [.052, .05, .102]).rotation.y = .18;
  }
  return mannequin;
}

export function mannequinSurfacePoints(mannequin) {
  mannequin.updateMatrixWorld(true);
  const points = [];
  mannequin.traverse(mesh => {
    if (!mesh.isMesh) return;
    const vertices = mesh.geometry.attributes.position;
    for (let i = 0; i < vertices.count; i += 3) {
      points.push(new THREE.Vector3().fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld));
    }
  });
  return points;
}
