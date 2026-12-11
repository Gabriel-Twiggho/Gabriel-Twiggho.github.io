import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/BufferGeometryUtils.js';

// The same Unitree meshes and standing joint angles used on the earlier 3D slides.
export async function loadGo2(start = [0, 0]) {
  const [metaResponse, meshResponse] = await Promise.all([
    fetch(new URL('./go2.json', import.meta.url)),
    fetch(new URL('./go2.bin', import.meta.url)),
  ]);
  if (!metaResponse.ok || !meshResponse.ok) throw new Error('Go2 model assets could not be loaded');
  const [meta, buffer] = await Promise.all([metaResponse.json(), meshResponse.arrayBuffer()]);
  const shell = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.5, 0.53, 0.6), roughness: .42, metalness: .12 });
  const white = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.86, 0.89, 0.9), roughness: .42, metalness: .12 });
  const dark = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.025, 0.027, 0.03), roughness: .55, metalness: .35 });
  const parts = {};
  for (const [name, meshes] of Object.entries(meta.meshes)) {
    const part = parts[name] = new THREE.Group();
    for (const mesh of meshes) {
      const quantized = new Uint16Array(buffer, mesh.voff, mesh.nv * 3);
      const positions = new Float32Array(quantized.length);
      for (let i = 0; i < positions.length; i++) positions[i] = mesh.lo[i % 3] + mesh.sc[i % 3] * quantized[i];
      const IndexArray = mesh.i32 ? Uint32Array : Uint16Array;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setIndex(new THREE.BufferAttribute(new IndexArray(buffer, mesh.ioff, mesh.ni), 1));
      const material = mesh.color[0] < 0.1 ? dark : mesh.color[0] > 0.85 ? white : shell;
      const piece = new THREE.Mesh(toCreasedNormals(geometry, 0.6), material);
      piece.castShadow = true;
      part.add(piece);
    }
  }

  const bodyHeight = .32, footRadius = .022, legLength = .213;
  const dog = new THREE.Group();
  const legs = [];
  dog.position.set(...start, bodyHeight);
  dog.add(parts.base);
  const bend = -Math.acos(((bodyHeight - footRadius) ** 2 - 2 * legLength ** 2) / (2 * legLength ** 2));
  for (const front of [1, -1]) {
    for (const side of [1, -1]) {
      const hip = new THREE.Group();
      hip.position.set(front * .1934, side * .0465, 0);
      dog.add(hip);
      const hipMesh = parts.hip.clone();
      hipMesh.rotation.set(side < 0 ? Math.PI : 0, front < 0 ? Math.PI : 0, 0, 'ZYX');
      hip.add(hipMesh);

      const thigh = new THREE.Group();
      thigh.position.y = side * .0955;
      thigh.rotation.y = -bend / 2;
      legs.push({ thigh, pair: front * side });
      thigh.add(parts[side > 0 ? 'thigh' : 'thigh_mirror'].clone());
      hip.add(thigh);

      const calf = new THREE.Group();
      calf.position.z = -legLength;
      calf.rotation.y = bend;
      calf.add(parts[side > 0 ? 'calf' : 'calf_mirror'].clone());
      thigh.add(calf);

      const foot = parts.foot.clone();
      foot.position.z = -legLength;
      calf.add(foot);
    }
  }
  const lidar = new THREE.Mesh(new THREE.SphereGeometry(.022, 16, 12), new THREE.MeshBasicMaterial({ color: '#22c7e8' }));
  lidar.position.x = .282;
  dog.add(lidar);
  return { dog, legs, standingAngle: -bend / 2 };
}
