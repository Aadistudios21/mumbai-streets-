import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface MergeStaticOptions {
  /** Exact Object3D subtrees (e.g. wheels, arms, lights, dynamic groups) to leave untouched. */
  skipObjects?: ReadonlySet<THREE.Object3D>;
  /** Materials that will be mutated per-mesh or toggled independently (still safe unless color/visibility differs). */
  skipMaterials?: ReadonlySet<THREE.Material>;
  /** Preserve castShadow/receiveShadow grouping so shadows stay 100% identical. */
  preserveShadowFlags?: boolean;
}

function normalizeForMerge(raw: THREE.BufferGeometry): THREE.BufferGeometry | null {
  const posAttr = raw.getAttribute('position');
  if (!posAttr || posAttr.count === 0) return null;

  const g = raw.index ? raw.toNonIndexed() : raw.clone();

  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  const uv = g.getAttribute('uv');
  if (!uv) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }

  // Keep only consistent standard PBR attributes so mergeGeometries never rejects a bucket
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') {
      g.deleteAttribute(name);
    }
  }
  return g;
}

function hasSkippedAncestor(
  obj: THREE.Object3D,
  root: THREE.Object3D,
  skipObjects?: ReadonlySet<THREE.Object3D>,
): boolean {
  if (!skipObjects || skipObjects.size === 0) return false;
  let curr: THREE.Object3D | null = obj;
  while (curr && curr !== root) {
    if (skipObjects.has(curr)) return true;
    curr = curr.parent;
  }
  return false;
}

/**
 * Batches non-instanced static single-material child meshes inside `root` into one merged Mesh
 * per `(material, castShadow, receiveShadow)` bucket, preserving exact transforms, UVs, normals,
 * materials, and shadows while dramatically cutting WebGL draw calls.
 */
export function mergeStaticMeshesByMaterial(
  root: THREE.Group,
  options: MergeStaticOptions = {},
): number {
  const { skipObjects, skipMaterials, preserveShadowFlags = true } = options;

  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();

  interface Bucket {
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    meshes: THREE.Mesh[];
    geos: THREE.BufferGeometry[];
  }

  const buckets = new Map<string, Bucket>();
  const toVisit: THREE.Mesh[] = [];

  root.traverse((obj) => {
    if (obj === root) return;
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj instanceof THREE.InstancedMesh) return;
    if (Array.isArray(obj.material)) return;
    if (hasSkippedAncestor(obj, root, skipObjects)) return;
    let visCheck: THREE.Object3D | null = obj;
    while (visCheck && visCheck !== root) {
      if (!visCheck.visible) return;
      visCheck = visCheck.parent;
    }
    if (skipMaterials?.has(obj.material)) return;
    if (!obj.geometry || !obj.geometry.getAttribute('position')) return;
    toVisit.push(obj);
  });

  if (toVisit.length < 2) return 0;

  const relMat = new THREE.Matrix4();
  for (const mesh of toVisit) {
    const mat = mesh.material as THREE.Material;
    const cast = preserveShadowFlags ? mesh.castShadow : false;
    const recv = preserveShadowFlags ? mesh.receiveShadow : false;
    const key = `${mat.uuid}|${cast ? 1 : 0}|${recv ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { material: mat, castShadow: cast, receiveShadow: recv, meshes: [], geos: [] };
      buckets.set(key, bucket);
    }
    bucket.meshes.push(mesh);
  }

  let savedCalls = 0;
  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;

    let failed = false;
    for (const mesh of bucket.meshes) {
      const geo = normalizeForMerge(mesh.geometry);
      if (!geo) {
        failed = true;
        break;
      }
      relMat.multiplyMatrices(invRoot, mesh.matrixWorld);
      geo.applyMatrix4(relMat);
      bucket.geos.push(geo);
    }

    if (failed || bucket.geos.length < 2) {
      for (const g of bucket.geos) g.dispose();
      continue;
    }

    const merged = mergeGeometries(bucket.geos, false);
    for (const g of bucket.geos) g.dispose();
    if (!merged) continue;

    merged.computeBoundingSphere();
    const batchMesh = new THREE.Mesh(merged, bucket.material);
    batchMesh.castShadow = bucket.castShadow;
    batchMesh.receiveShadow = bucket.receiveShadow;
    batchMesh.name = `batched-${bucket.material.name || bucket.material.type}`;
    root.add(batchMesh);

    for (const mesh of bucket.meshes) {
      mesh.parent?.remove(mesh);
    }
    savedCalls += bucket.meshes.length - 1;
  }

  return savedCalls;
}
