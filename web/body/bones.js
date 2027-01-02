// The skeleton drawn through the skin: the 53 bones in one colour, each from its joint to the next one, and the helpers as small
// diamonds in another, where they hold the skin.
import * as T from "../three/three.module.js";

const V3 = T.Vector3, UP = new V3(0, 1, 0);
export const COLORS = { bone: "#4fe3f5", helper: "#c76bff" };

/** A bone as 3D programs draw it: thick near its joint, pointed at the next. One long, along Y. */
function bone() {
  const g = new T.OctahedronGeometry(1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setXYZ(i, p.getX(i), y > .5 ? 1 : y < -.5 ? 0 : .14, p.getZ(i)); }
  g.computeVertexNormals();
  return g;
}

export class Bones {
  constructor(m) {
    this.m = m;
    this.links = m.bones.map((_, i) => i).filter((i) => m.parents[i] > 0);
    const many = (g, color, n, order) => {
      const x = new T.InstancedMesh(g, new T.MeshLambertMaterial({ color: new T.Color(color).multiplyScalar(.3), emissive: color, emissiveIntensity: .45, flatShading: true, transparent: true, toneMapped: false }), n);
      x.frustumCulled = false; x.renderOrder = order;
      return x;
    };
    this.bones = many(bone(), COLORS.bone, this.links.length, 7);
    this.helpers = many(new T.OctahedronGeometry(1), COLORS.helper, m.extra.length, 8);
    // Drawn after the skin and over it, but still in front of and behind each other.
    this.bones.onBeforeRender = (r) => r.clearDepth();
    this.group = new T.Group().add(this.bones, this.helpers);
  }
  /** r: the bones in their pose; more: what helpers() gives for it. */
  show(r, more) {
    const at = r.places(), M = new T.Matrix4(), q = new T.Quaternion(), d = new V3(), size = new V3();
    this.links.forEach((i, k) => {
      const a = at[this.m.parents[i]], long = d.copy(at[i]).sub(a).length() || 1e-6, wide = Math.min(.02, long * .13);
      this.bones.setMatrixAt(k, M.compose(a, q.setFromUnitVectors(UP, d.divideScalar(long)), size.set(wide, long, wide)));
    });
    this.m.extra.forEach((e, k) => {
      // The helpers of a turn all sit in the joint; they're shown along the limb, where the skin follows them.
      const along = e.kind === "self" ? 1 - e.part : e.part, p = e.part ? at[e.i].clone().lerp(at[e.end], e.from + (e.long - e.from) * along) : more[k].to;
      this.helpers.setMatrixAt(k, M.compose(p, more[k].q, size.setScalar(.013)));
    });
    this.bones.instanceMatrix.needsUpdate = this.helpers.instanceMatrix.needsUpdate = true;
  }
}
