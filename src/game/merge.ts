// ⚡ Optimisation : fusionne les petits meshes statiques d'un groupe par matériau
// (une porte passe de ~40 draw calls à ~5).
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export function mergeByMaterial(group: THREE.Group, keep: (o: THREE.Object3D) => boolean = () => false) {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert();
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const remove: THREE.Mesh[] = [];
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh || keep(o) || Array.isArray(o.material)) return;
    let g = o.geometry.clone();
    if (g.index) g = g.toNonIndexed();
    // attributs homogènes pour la fusion
    for (const name of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((g.attributes.position.count) * 2), 2));
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const m = o.material as THREE.Material;
    if (!buckets.has(m)) buckets.set(m, []);
    buckets.get(m)!.push(g);
    remove.push(o);
  });
  remove.forEach((o) => o.parent?.remove(o));
  for (const [mat, geos] of buckets) {
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
}
