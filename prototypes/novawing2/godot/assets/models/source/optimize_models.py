#!/usr/bin/env python3
"""Optimize NW2 fleet GLBs for the browser builds (Babylon + Godot).

The Blender generators export print-quality meshes (player: 199k tris,
13 MB of PNG textures). At gameplay size a ship is ~150 px on screen, so
most of that detail is invisible but paid for in download, VRAM, and
instancing cost. This script, run from the models directory:

  uv run --with pillow --with numpy python source/optimize_models.py [--dry-run] [name.glb ...]

decimates each primitive by vertex clustering (averaged UVs, recomputed
normals) and downscales embedded textures, rewriting the GLB binary
directly so node hierarchy, materials, and the player PilotGlance
animation survive untouched. Optimized files carry an
`asset.extras.optimized` marker and are skipped on later runs (use
--force); re-exporting from Blender produces fresh unmarked GLBs.

The .blend sources remain the design source of truth. Workflow after a
Blender re-export: run this script, then rebuild the Babylon prototype.
"""

import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

MODELS_DIR = Path(__file__).resolve().parent.parent
SKIP_GLB = {"canyonWall.glb", "crystal.glb"}  # already tiny, no textures
COMP = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT2": 4, "MAT3": 9, "MAT4": 16}
# Per-primitive triangle retention by material/texture class.
KEEP_FLAT = 0.38
KEEP_TEXTURED = 0.55
KEEP_HAIR = 0.20
KEEP_FACE = 0.50


def parse_glb(data: bytes):
    magic, _ver, _len = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, "not a GLB"
    off = 12
    js, bin_chunk = None, b""
    while off < len(data):
        clen, ctype = struct.unpack_from("<II", data, off)
        payload = data[off + 8 : off + 8 + clen]
        if ctype == 0x4E4F534A:
            js = json.loads(payload.decode("utf-8"))
        elif ctype == 0x004E4942:
            bin_chunk = payload
        off += 8 + clen
    return js, bin_chunk


def write_glb(js, bin_data: bytes) -> bytes:
    js_bytes = json.dumps(js, separators=(",", ":")).encode("utf-8")
    js_bytes += b" " * ((4 - len(js_bytes) % 4) % 4)
    bin_data_padded = bin_data + b"\x00" * ((4 - len(bin_data) % 4) % 4)
    total = 12 + 8 + len(js_bytes) + 8 + len(bin_data_padded)
    return (
        struct.pack("<III", 0x46546C67, 2, total)
        + struct.pack("<II", len(js_bytes), 0x4E4F534A) + js_bytes
        + struct.pack("<II", len(bin_data_padded), 0x004E4942) + bin_data_padded
    )


def read_accessor(js, bin_data, idx):
    acc = js["accessors"][idx]
    view = js["bufferViews"][acc["bufferView"]]
    cols = NCOMP[acc["type"]]
    dtype = np.dtype(COMP[acc["componentType"]])
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    count = acc["count"]
    stride = view.get("byteStride", dtype.itemsize * cols)
    if stride == dtype.itemsize * cols:
        arr = np.frombuffer(bin_data, dtype, count * cols, start).reshape(count, cols).copy()
    else:
        raw = np.frombuffer(bin_data, np.uint8, stride * count, start)
        arr = np.lib.stride_tricks.as_strided(raw, (count, cols), (stride, dtype.itemsize))
        arr = np.frombuffer(arr.tobytes(), dtype).reshape(count, cols).copy()
    return arr


def cluster_decimate(pos, uv, faces, target_tris):
    """Vertex-cluster decimation; returns (pos, uv|None, faces)."""
    diag = float(np.linalg.norm(pos.max(axis=0) - pos.min(axis=0))) or 1.0

    def build(cell):
        keys = np.floor(pos / cell).astype(np.int64)
        _uniq, inverse = np.unique(keys, axis=0, return_inverse=True)
        inverse = inverse.reshape(-1)
        n = int(inverse.max()) + 1
        reps = np.zeros((n, 3), dtype=np.float64)
        np.add.at(reps, inverse, pos)
        cnt = np.bincount(inverse, minlength=n).astype(np.float64)
        reps /= cnt[:, None]
        new_uv = None
        if uv is not None:
            new_uv = np.zeros((n, uv.shape[1]), dtype=np.float64)
            np.add.at(new_uv, inverse, uv)
            new_uv /= cnt[:, None]
        nf = inverse[faces]
        valid = (nf[:, 0] != nf[:, 1]) & (nf[:, 1] != nf[:, 2]) & (nf[:, 0] != nf[:, 2])
        return reps.astype(np.float32), (new_uv.astype(np.float32) if new_uv is not None else None), nf[valid].astype(np.uint32)

    # Search from a fine cell upward; tris fall as the cell grows. Stop at
    # the first cell at/under target, then bisect toward the target count.
    best = None
    prev_cell = None
    cell = None
    for frac in (0.0015, 0.0026, 0.0045, 0.0078, 0.0135, 0.023, 0.04, 0.07):
        cell = diag * frac
        out = build(cell)
        if len(out[2]) <= target_tris:
            best = out
            break
        prev_cell = cell
        best = out
    if prev_cell is not None and best is not None and len(best[2]) <= target_tris:
        lo, hi = prev_cell, cell
        for _ in range(4):
            mid = (lo + hi) / 2
            out = build(mid)
            if len(out[2]) <= target_tris:
                hi, best = mid, out
            else:
                lo = mid
    return best


def smooth_normals(pos, faces):
    normals = np.zeros_like(pos, dtype=np.float64)
    p0, p1, p2 = pos[faces[:, 0]].astype(np.float64), pos[faces[:, 1]].astype(np.float64), pos[faces[:, 2]].astype(np.float64)
    fn = np.cross(p1 - p0, p2 - p0)
    for k in range(3):
        np.add.at(normals, faces[:, k], fn)
    lens = np.linalg.norm(normals, axis=1, keepdims=True)
    lens[lens == 0] = 1.0
    return (normals / lens).astype(np.float32)


def prim_keep_factor(js, prim, mesh_name):
    """Retention factor for one primitive, by material class."""
    mat_idx = prim.get("material")
    if mat_idx is None:
        return KEEP_FLAT
    mat = js["materials"][mat_idx]
    name = (mat.get("name") or "").lower()
    if "hair" in name:
        return KEEP_HAIR
    if "face" in name:
        return KEEP_FACE
    pbr = mat.get("pbrMetallicRoughness", {})
    textured = "baseColorTexture" in pbr or "metallicRoughnessTexture" in pbr
    return KEEP_TEXTURED if textured else KEEP_FLAT


def image_roles(js):
    """image index -> {'color'|'rough'} from material texture slots."""
    roles = {}
    for mat in js.get("materials", []):
        pbr = mat.get("pbrMetallicRoughness", {})
        if "baseColorTexture" in pbr:
            src = js["textures"][pbr["baseColorTexture"]["index"]]["source"]
            roles.setdefault(src, set()).add("color")
        if "metallicRoughnessTexture" in pbr:
            src = js["textures"][pbr["metallicRoughnessTexture"]["index"]]["source"]
            roles.setdefault(src, set()).add("rough")
        if "emissiveTexture" in mat:
            src = js["textures"][mat["emissiveTexture"]["index"]]["source"]
            roles.setdefault(src, set()).add("color")
    return roles


def resize_image(raw: bytes, max_dim: int):
    """Downscale an embedded PNG/JPEG; PNG first, JPEG if still large."""
    img = Image.open(io.BytesIO(raw))
    img.load()
    if max(img.size) <= max_dim:
        return raw, None
    img.thumbnail((max_dim, max_dim), Image.LANCZOS)
    buf = io.BytesIO()
    mode = "RGBA" if img.mode in ("RGBA", "LA", "P") else "RGB"
    img.convert(mode).save(buf, format="PNG", optimize=True)
    png = buf.getvalue()
    if len(png) > 550_000 and mode == "RGB":
        buf = io.BytesIO()
        img.convert("RGB").save(buf, format="JPEG", quality=88, optimize=True)
        return buf.getvalue(), "image/jpeg"
    return png, "image/png"


def optimize_glb(path: Path, dry_run: bool, force: bool):
    data = path.read_bytes()
    js, bin_data = parse_glb(data)
    extras = js.get("asset", {}).get("extras", {})
    if extras.get("optimized") and not force:
        print(f"{path.name}: already optimized, skipped")
        return None
    fname = path.name
    is_player = fname == "player.glb"
    roles = image_roles(js)

    # --- decide replacements -------------------------------------------------
    new_prims = {}   # (mesh_i, prim_i) -> (pos, normal, uv|None, faces)
    total_before = total_after = 0
    for mi, mesh in enumerate(js.get("meshes", [])):
        for pi, prim in enumerate(mesh["primitives"]):
            pos = read_accessor(js, bin_data, prim["attributes"]["POSITION"]).astype(np.float32)
            faces = read_accessor(js, bin_data, prim["indices"]).reshape(-1, 3).astype(np.int64)
            tris = len(faces)
            total_before += tris
            keep = prim_keep_factor(js, prim, mesh.get("name", ""))
            target = max(24, int(tris * keep))
            # Only rewrite plain float32 position/uv + indexed geometry;
            # anything exotic (sparse, quantized) keeps its original data.
            pos_acc = js["accessors"][prim["attributes"]["POSITION"]]
            idx_acc = js["accessors"][prim["indices"]]
            uv_acc = js["accessors"][prim["attributes"]["TEXCOORD_0"]] if "TEXCOORD_0" in prim["attributes"] else None
            exotic = (
                pos_acc["componentType"] != 5126
                or idx_acc["componentType"] not in (5123, 5125)
                or "sparse" in pos_acc
                or (uv_acc is not None and uv_acc["componentType"] != 5126)
            )
            if tris <= 600 or target >= tris or exotic:
                total_after += tris
                continue
            uv = None
            if "TEXCOORD_0" in prim["attributes"]:
                uv = read_accessor(js, bin_data, prim["attributes"]["TEXCOORD_0"]).astype(np.float32)
            npos, nuv, nfaces = cluster_decimate(pos, uv, faces, target)
            nnorm = smooth_normals(npos, nfaces)
            new_prims[(mi, pi)] = (npos, nnorm, nuv, nfaces)
            total_after += len(nfaces)

    new_images = {}  # image idx -> (bytes, mime|None)
    for idx, img in enumerate(js.get("images", [])):
        if "bufferView" not in img:
            continue
        view = js["bufferViews"][img["bufferView"]]
        raw = bin_data[view.get("byteOffset", 0) : view.get("byteOffset", 0) + view["byteLength"]]
        r = roles.get(idx, {"color"})
        if "rough" in r and "color" not in r:
            max_dim = 512 if is_player else 256
        elif is_player and max(Image.open(io.BytesIO(raw)).size) > 1024:
            max_dim = 1024
        else:
            max_dim = 512
        if len(raw) < 150_000 and max_dim >= 512:
            continue
        out, mime = resize_image(raw, max_dim)
        if len(out) < len(raw):
            new_images[idx] = (out, mime)

    replaced_views = set()
    for (mi, pi) in new_prims:
        prim = js["meshes"][mi]["primitives"][pi]
        for acc_idx in prim["attributes"].values():
            replaced_views.add(js["accessors"][acc_idx]["bufferView"])
        replaced_views.add(js["accessors"][prim["indices"]]["bufferView"])
    for idx in new_images:
        replaced_views.add(js["images"][idx]["bufferView"])

    print(
        f"{fname}: tris {total_before:,} -> {total_after:,}, "
        f"images resized {len(new_images)}, file {len(data)//1024} KB"
        + (" (dry run)" if dry_run else "")
    )
    if dry_run:
        return total_after

    # --- assemble the new binary buffer -------------------------------------
    out_bin = bytearray()
    new_views = []

    def add_view(payload: bytes, target=None, stride=None):
        while len(out_bin) % 4:
            out_bin.append(0)
        view = {"buffer": 0, "byteOffset": len(out_bin), "byteLength": len(payload)}
        if target is not None:
            view["target"] = target
        if stride is not None:
            view["byteStride"] = stride
        out_bin.extend(payload)
        new_views.append(view)
        return len(new_views) - 1

    old_to_new_view = {}
    for vi, view in enumerate(js["bufferViews"]):
        if vi in replaced_views:
            continue
        start = view.get("byteOffset", 0)
        payload = bin_data[start : start + view["byteLength"]]
        old_to_new_view[vi] = add_view(payload, view.get("target"), view.get("byteStride"))

    replaced_acc = set()
    for (mi, pi) in new_prims:
        prim = js["meshes"][mi]["primitives"][pi]
        replaced_acc.update(prim["attributes"].values())
        replaced_acc.add(prim["indices"])
    for ai, acc in enumerate(js["accessors"]):
        if ai not in replaced_acc and "bufferView" in acc:
            acc["bufferView"] = old_to_new_view[acc["bufferView"]]

    for idx, img in enumerate(js.get("images", [])):
        if idx in new_images:
            payload, mime = new_images[idx]
            img["bufferView"] = add_view(payload)
            if mime:
                img["mimeType"] = mime
        elif "bufferView" in img:
            img["bufferView"] = old_to_new_view[img["bufferView"]]

    def put_accessor(acc_idx, payload, ctype, atype, target, count, bounds=None):
        acc = js["accessors"][acc_idx]
        acc["bufferView"] = add_view(payload, target)
        acc["byteOffset"] = 0
        acc["componentType"] = ctype
        acc["type"] = atype
        acc["count"] = count
        acc.pop("sparse", None)
        if bounds is not None:
            acc["min"], acc["max"] = bounds
        else:
            acc.pop("min", None)
            acc.pop("max", None)

    for (mi, pi), (npos, nnorm, nuv, nfaces) in new_prims.items():
        prim = js["meshes"][mi]["primitives"][pi]
        attrs = prim["attributes"]
        put_accessor(
            attrs["POSITION"], npos.tobytes(), 5126, "VEC3", 34962, len(npos),
            bounds=(npos.min(axis=0).tolist(), npos.max(axis=0).tolist()),
        )
        put_accessor(attrs["NORMAL"], nnorm.tobytes(), 5126, "VEC3", 34962, len(nnorm))
        if nuv is not None and "TEXCOORD_0" in attrs:
            put_accessor(attrs["TEXCOORD_0"], nuv.tobytes(), 5126, "VEC2", 34962, len(nuv))
        put_accessor(prim["indices"], nfaces.tobytes(), 5125, "SCALAR", 34963, len(nfaces) * 3)

    js["bufferViews"] = new_views
    js["buffers"][0]["byteLength"] = len(out_bin)
    js.get("asset", {}).setdefault("extras", {})["optimized"] = {
        "tool": "optimize_models.py",
        "version": 1,
        "triangles_before": total_before,
    }
    new_data = write_glb(js, bytes(out_bin))
    path.write_bytes(new_data)
    print(f"{fname}: wrote {len(new_data)//1024} KB")
    return total_after


def main(argv):
    dry_run = "--dry-run" in argv
    force = "--force" in argv
    names = [a for a in argv if not a.startswith("-")]
    if names:
        files = [MODELS_DIR / Path(n).name for n in names]
    else:
        files = sorted(MODELS_DIR.glob("*.glb"))
    results = {}
    for path in files:
        if path.name in SKIP_GLB and not force:
            print(f"{path.name}: skipped (already tiny, see SKIP_GLB)")
            continue
        if not path.exists():
            print(f"{path.name}: missing, skipped")
            continue
        total = optimize_glb(path, dry_run, force)
        if total is not None:
            results[path.stem] = total
    if results and not dry_run:
        manifest_path = MODELS_DIR / "manifest.json"
        if manifest_path.exists():
            man = json.loads(manifest_path.read_text())
            by_asset = {m["asset"]: m for m in man.get("models", [])}
            for stem, total in results.items():
                if stem in by_asset:
                    by_asset[stem]["triangles"] = total
            manifest_path.write_text(json.dumps(man, indent=2) + "\n")
            print("manifest.json triangles updated")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

