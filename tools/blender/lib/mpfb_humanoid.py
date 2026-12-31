"""MPFB2 headless humanoid builder for MY NAME IS RAJ (R8-3-T1).

Replaces the procedural primitive humanoids with real anatomical MPFB2 (CC0
system data, makehumancommunity/mpfb2 v2.0.18) bodies/faces/hands, fitted with
the canon sculpted accessories (Mystical Belt, armour plates, hair, horns,
hooves, masks, crowns, serpents) authored with the shared geom/material libs.

The nine humanoid ids this module serves:
  raj, avasta, bhasma, mahi, asudhama, kaalicharan, vizukama, zohak, demon_scout

MPFB2 is loaded either as an installed Blender extension (zipball build with
blender_manifest.toml installed via `--command extension install-file`) or from
a vendored source tree on sys.path. HumanService.create_human /
add_builtin_rig('game_engine') / TargetService are the verified headless API
(src/mpfb/services/humanservice.py @ v2.0.18).
"""

import bpy
from mathutils import Matrix, Vector

try:  # Blender script dir is where these live
    from geom_lib import ellipsoid, loft_z, tube, spike_geom, unit_plate, V
    from material_lib import AtlasMaterial
    from rig_lib import nearest_bone_name
except ImportError:  # running from tools/blender/characters
    import os
    import sys
    sys.path.append(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "lib"))
    from geom_lib import ellipsoid, loft_z, tube, spike_geom, unit_plate, V
    from material_lib import AtlasMaterial
    from rig_lib import nearest_bone_name

MPFB_HUMANOIDS = (
    "raj", "avasta", "bhasma", "mahi", "asudhama", "kaalicharan",
    "vizukama", "zohak", "demon_scout",
)

# Per-character MakeHuman macro phenotype (race mix, age 0..1 old, gender 0..1
# male, muscle/weight/height 0..1). Values are hand-tuned to the film canon
# silhouettes in docs/references/CHARACTER_BIBLE.md.
PHENOTYPES = {
    "raj":          {"race": {"asian": 0.85, "caucasian": 0.10, "african": 0.05}, "gender": 0.92, "age": 0.18, "muscle": 0.45, "weight": 0.42, "height": 0.38, "proportions": 0.5, "cupsize": 0.0, "firmness": 0.5},
    "avasta":       {"race": {"asian": 0.30, "caucasian": 0.65, "african": 0.05}, "gender": 0.55, "age": 0.35, "muscle": 0.55, "weight": 0.40, "height": 0.62, "proportions": 0.5, "cupsize": 0.15, "firmness": 0.6},
    "bhasma":       {"race": {"asian": 0.90, "caucasian": 0.05, "african": 0.05}, "gender": 0.95, "age": 0.45, "muscle": 0.72, "weight": 0.60, "height": 0.55, "proportions": 0.5, "cupsize": 0.0, "firmness": 0.5},
    "mahi":         {"race": {"asian": 0.80, "caucasian": 0.15, "african": 0.05}, "gender": 0.90, "age": 0.40, "muscle": 0.95, "weight": 0.85, "height": 0.70, "proportions": 0.5, "cupsize": 0.0, "firmness": 0.5},
    "asudhama":     {"race": {"asian": 0.45, "caucasian": 0.50, "african": 0.05}, "gender": 1.00, "age": 0.55, "muscle": 0.98, "weight": 0.92, "height": 0.92, "proportions": 0.5, "cupsize": 0.0, "firmness": 0.5},
    "kaalicharan":  {"race": {"asian": 0.70, "caucasian": 0.25, "african": 0.05}, "gender": 0.98, "age": 0.85, "muscle": 0.60, "weight": 0.55, "height": 0.80, "proportions": 0.5, "cupsize": 0.0, "firmness": 0.5},
    "vizukama":     {"race": {"asian": 0.55, "caucasian": 0.40, "african": 0.05}, "gender": 0.85, "age": 0.60, "muscle": 0.80, "weight": 0.75, "height": 0.66, "proportions": 0.5, "cupsize": 0.0, "firmness": 0.5},
    "zohak":        {"race": {"asian": 0.35, "caucasian": 0.45, "african": 0.20}, "gender": 1.00, "age": 0.70, "muscle": 0.90, "weight": 0.70, "height": 0.88, "proportions": 0.5, "cupsize": 0.0, "firmness": 0.5},
    "demon_scout":  {"race": {"asian": 0.60, "caucasian": 0.30, "african": 0.10}, "gender": 0.96, "age": 0.50, "muscle": 0.68, "weight": 0.50, "height": 0.48, "proportions": 0.5, "cupsize": 0.0, "firmness": 0.5},
}

_mpfb_state = {"module": None, "package": None, "system_assets": None}


# ---------------------------------------------------------------------------
# MPFB2 loading
# ---------------------------------------------------------------------------

def _mpfb_user_home():
    """Writable MPFB user-data directory, independent of Blender's addon state."""
    import os
    base = os.environ.get("MPFB_USER_HOME")
    if not base:
        root = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".."))
        base = os.path.join(root, ".cache", "mpfb2", "mpfb_user")
    os.makedirs(base, exist_ok=True)
    return base


def _patch_extension_path_user():
    """Make bpy.utils.extension_path_user work for source-tree imports (no addon repo entry)."""
    import os
    import bpy as _bpy
    _butils = _bpy.utils
    if getattr(_butils.extension_path_user, "__raj_patched__", False):
        return
    orig = _butils.extension_path_user

    def _extension_path_user(package, *, path="", create=False):
        if str(package).startswith("bl_ext."):
            try:
                out = orig(package, path=path, create=create)
                if out and os.path.isdir(os.path.dirname(out) if path else out):
                    return out
            except Exception:
                pass
        home = _mpfb_user_home()
        target = os.path.join(home, path) if path else home
        if create:
            os.makedirs(target, exist_ok=True)
        return target

    _extension_path_user.__raj_patched__ = True
    _butils.extension_path_user = _extension_path_user


def _install_preference_shim(mod):
    """Supply MPFB preference defaults when the add-on isn't registered in bpy preferences.

    MPFB modules do `from .. import get_preference` at import time (e.g. UiService reads
    'mpfb_shelf_label'), which raises "The '<package>' addon does not exist" when the
    package was imported manually instead of enabled through Blender's add-on system.
    """
    if getattr(mod, "_raj_pref_patched", False):
        return
    orig_get = getattr(mod, "get_preference", None)
    orig_set = getattr(mod, "set_preference", None)
    defaults = {
        "mpfb_shelf_label": "MPFB",
        "mpfb_user_data": "",
        "mpfb_second_root": "",
        "mh_user_data": "",
        "mh_auto_user_data": False,
        "mpfb_show_start_here": False,
        "mpfb_codechecks": False,
    }

    def _get_preference(name):
        if orig_get is not None:
            try:
                value = orig_get(name)
                if value is not None:
                    return value
            except Exception:
                pass
        return defaults.get(name, "")

    def _set_preference(name, value):
        if orig_set is not None:
            try:
                return orig_set(name, value)
            except Exception:
                pass
        defaults[name] = value
        return True

    mod.get_preference = _get_preference
    mod.set_preference = _set_preference
    try:
        mod._raj_pref_patched = True
    except Exception:
        pass


def enable_mpfb():
    """Import MPFB2 from the installed extension shim or a vendored source tree."""
    import importlib
    import os
    import sys

    if _mpfb_state["module"] is not None:
        return _mpfb_state["module"]

    search_roots = []
    for env_key in ("MPFB_IMPORT_ROOT", "MPFB_SRC_DIR"):
        root = os.environ.get(env_key)
        if root and os.path.isdir(root):
            search_roots.append(root)
    # Local fallback: .cache/mpfb2/<src or bl_ext_shim> prepared by assets-blender.yml
    repo_root = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".."))
    for rel in (("bl_ext_shim",), ("src",)):
        cand = os.path.join(repo_root, ".cache", "mpfb2", *rel)
        if os.path.isdir(cand):
            search_roots.append(cand)
    for root in reversed(search_roots):
        if root not in sys.path:
            sys.path.insert(0, root)

    candidates = [
        "bl_ext.user_default.mpfb",
        "bl_ext.user_default.mpfb2",
        "bl_ext.blender_org.mpfb",
        "mpfb",
        "bl_ext.user_default.mpfb",
    ]
    mod = None
    for name in candidates:
        try:
            mod = importlib.import_module(name)
            break
        except ImportError:
            continue
    if mod is None:
        raise RuntimeError(
            "MPFB2 is not available: assets-blender.yml vendors the makehumancommunity/mpfb2 "
            "v2.0.18 zipball, packs src/mpfb as a Blender extension (installed with "
            "`--command extension install-file -r user_default -e`) and exposes it via "
            "MPFB_IMPORT_ROOT; alternatively put its src/ tree on MPFB_SRC_DIR/sys.path.")

    _patch_extension_path_user()
    _install_preference_shim(mod)
    if not getattr(mod, "_raj_registered", False):
        try:
            mod.register()
        except Exception as exc:
            msg = str(exc).lower()
            if "already" not in msg and "registered" not in msg:
                print("[mpfb2] register() warning:", exc)
        try:
            mod._raj_registered = True
        except Exception:
            pass
    _mpfb_state["module"] = mod
    _mpfb_state["package"] = mod.__name__
    print(f"[mpfb2] loaded {mod.__name__} (version {getattr(mod, 'VERSION', '?')})")
    return mod


def mpfb_service(name, mod=None):
    """Import a service module relative to the loaded MPFB package (extension or source)."""
    import importlib
    mod = mod or enable_mpfb()
    pkg = _mpfb_state["package"] or mod.__name__
    return importlib.import_module(f"{pkg}.services.{name}")


def ensure_system_assets(mod=None, required=None):
    """Load the MakeHuman CC0 System Assets pack (hair, eyes, clothes, skins) into MPFB.

    The pack zip is fetched by assets-blender.yml and pointed to by MPFB_SYSTEM_ASSETS_ZIP.
    MPFB's own AssetService extracts the pack into its user data dir and we assert that the
    four what-you-see-is-what-you-get asset libraries report real entries.
    """
    import json
    import os

    if _mpfb_state["system_assets"] is not None:
        return _mpfb_state["system_assets"]
    mod = mod or enable_mpfb()
    LocationService = mpfb_service("locationservice", mod).LocationService
    AssetService = mpfb_service("assetservice", mod).AssetService
    if required is None:
        required = bool(os.environ.get("MPFB_SYSTEM_ASSETS_ZIP")) or \
            os.environ.get("MPFB_REQUIRE_SYSTEM_ASSETS", "") == "1"
    zip_path = os.environ.get("MPFB_SYSTEM_ASSETS_ZIP")
    user_data = LocationService.get_user_data()
    os.makedirs(user_data, exist_ok=True)
    installed, modern = AssetService.check_if_modern_makehuman_system_assets_installed()
    if not installed and zip_path and os.path.isfile(zip_path):
        err = AssetService.fix_and_extract_asset_pack_zip(zip_path, user_data)
        if err:
            raise RuntimeError(f"MakeHuman CC0 system assets pack extraction failed: {err}")
        AssetService.invalidate_pack_metadata_cache()
        installed, modern = AssetService.check_if_modern_makehuman_system_assets_installed()
    AssetService.update_all_asset_lists()
    counts = {
        "hair": len(AssetService.get_asset_list("hair", "mhclo")),
        "eyes": len(AssetService.get_asset_list("eyes", "mhclo")),
        "clothes": len(AssetService.get_asset_list("clothes", "mhclo")),
        "skins": len(AssetService.get_asset_list("skins", "mhmat")),
    }
    edges = {
        "hair": AssetService.find_asset_absolute_path("short01.mhclo", "hair"),
        "eyes": AssetService.find_asset_absolute_path("brown.mhmat", "eyes"),
        "clothes": AssetService.find_asset_absolute_path("male_casualsuit01.mhclo", "clothes"),
        "skins": AssetService.find_asset_absolute_path("young_asian_male.mhmat", "skins"),
    }
    info = {
        "packInstalled": bool(installed),
        "modernPack": bool(modern),
        "userData": user_data,
        "counts": counts,
        "lookups": {k: bool(v) for k, v in edges.items()},
    }
    print("MPFB_SYSTEM_ASSETS " + json.dumps(info, sort_keys=True))
    try:
        root = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".."))
        out_dir = os.path.join(root, "artifacts")
        os.makedirs(out_dir, exist_ok=True)
        with open(os.path.join(out_dir, "mpfb-system-assets.json"), "w", encoding="utf-8") as fh:
            json.dump(info, fh, indent=2, sort_keys=True)
    except Exception as exc:
        print("[mpfb2] system asset evidence write skipped:", exc)
    if required:
        missing = [k for k, v in counts.items() if v < 1]
        if missing or not all(info["lookups"].values()):
            raise RuntimeError(
                "MakeHuman CC0 system assets pack is missing asset categories "
                f"counts={counts} lookups={info['lookups']}; set MPFB_SYSTEM_ASSETS_ZIP")
    _mpfb_state["system_assets"] = info
    return info


# ---------------------------------------------------------------------------
# Human construction
# ---------------------------------------------------------------------------

def _strip_mpfb_rig(basemesh):
    """Remove MPFB's own armature + weights so our canonical rig is the only one.

    The Hide-helpers MASK modifier is kept: it is applied in build_mpfb_body after
    the macro shape keys have been baked and before vertex groups are cleared.
    """
    parent = basemesh.parent
    if parent is not None and parent.type == "ARMATURE":
        try:
            bpy.data.objects.remove(parent, do_unlink=True)
        except Exception:
            pass
    for m in list(basemesh.modifiers):
        if m.type == "ARMATURE":
            basemesh.modifiers.remove(m)
    basemesh.parent = None


def _normalize(body, target_height):
    """Scale to the spec height, feet at z=0, centred in X/Y (raw-pipeline convention)."""
    coords = [v.co for v in body.data.vertices]
    if not coords:
        raise RuntimeError("MPFB2 produced an empty mesh")
    mn = Vector((min(p.x for p in coords), min(p.y for p in coords), min(p.z for p in coords)))
    mx = Vector((max(p.x for p in coords), max(p.y for p in coords), max(p.z for p in coords)))
    height = max(1e-5, mx.z - mn.z)
    s = float(target_height) / height
    body.data.transform(Matrix.Scale(s, 4))
    coords = [v.co for v in body.data.vertices]
    mn = Vector((min(p.x for p in coords), min(p.y for p in coords), min(p.z for p in coords)))
    mx = Vector((max(p.x for p in coords), max(p.y for p in coords), max(p.z for p in coords)))
    body.data.transform(Matrix.Translation(
        (-(mn.x + mx.x) * 0.5, -(mn.y + mx.y) * 0.5, -mn.z)))


def _apply_modifiers(body):
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    for mod in list(body.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception as exc:
            print("[mpfb2] modifier apply failed:", mod.name, exc)
            body.modifiers.remove(mod)


def _budget(body, tris_min, tris_max):
    """Trim/raise to the Gate C triangle budget like finalize_body does."""
    from character_builder import tri_count_object, _apply_single_modifier
    count = tri_count_object(body)
    if count > tris_max:
        ratio = min(0.98, (tris_max * 0.94) / max(1, count))
        mod = body.modifiers.new("MpfbBudgetDecimate", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        _apply_single_modifier(body, mod)
    elif count < tris_min:
        mod = body.modifiers.new("MpfbBudgetSubsurf", "SUBSURF")
        mod.levels = 1
        mod.render_levels = 1
        _apply_single_modifier(body, mod)


def build_mpfb_body(arm, spec, L):
    """Create the real MPFB2 human body bound to the canonical rig. Raises on failure."""
    mod = enable_mpfb()
    ensure_system_assets(mod)
    HumanService = mpfb_service("humanservice", mod).HumanService
    TargetService = mpfb_service("targetservice", mod).TargetService

    idn = spec["id"]
    macro = dict(PHENOTYPES.get(idn, PHENOTYPES["raj"]))
    macro.setdefault("race", {"asian": 0.8, "caucasian": 0.15, "african": 0.05})

    basemesh = HumanService.create_human(
        mask_helpers=True, detailed_helpers=False, extra_vertex_groups=False,
        feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
    if basemesh is None:
        raise RuntimeError(f"{idn}: MPFB2 create_human returned None")

    # MPFB stores macro phenotypes as shape keys. Bake them into the mesh before
    # scaling/budgeting/joining so the anatomical body shape is real geometry and
    # modifiers (Hide helpers MASK, SUBSURF/DECIMATE) can be applied.
    if basemesh.data.shape_keys:
        try:
            TargetService.bake_targets(basemesh)
        except Exception as exc:
            print(f"[{idn}] mpfb bake_targets failed:", exc)

    # Canon body shape targets (safe, bulk-loaded; unknown names warn, not crash).
    targets = list(spec.get("mpfb_targets", []))
    if targets:
        try:
            TargetService.bulk_load_targets(basemesh, targets)
            if basemesh.data.shape_keys:
                TargetService.bake_targets(basemesh)
        except Exception as exc:
            print(f"[{idn}] mpfb target load skipped:", exc)

    # A game_engine rig with weights is created only to keep the human project
    # valid; the character is skinned to OUR canonical rig right after.
    try:
        HumanService.add_builtin_rig(basemesh, "game_engine", import_weights=True)
    except Exception as exc:
        print(f"[{idn}] mpfb game_engine rig skipped (weights will be automatic):", exc)

    _strip_mpfb_rig(basemesh)
    try:
        bpy.context.collection.objects.link(basemesh)
    except RuntimeError:
        pass  # already linked by create_human
    _apply_modifiers(basemesh)
    try:
        basemesh.vertex_groups.clear()
    except Exception:
        pass
    _normalize(basemesh, float(spec["height"]))
    _budget(basemesh, int(spec.get("tris_min", 8000)), int(spec.get("raw_tris_max", 15500)))

    body = basemesh
    body.name = f"{idn}_Body"
    body.data.name = f"{idn}_BodyMesh"

    # Bind to the canonical armature with automatic weights + nearest-bone fallback.
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    body.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bound = False
    try:
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")
        bound = bool(body.vertex_groups)
    except Exception as exc:
        print(f"[{idn}] mpfb automatic weights failed, nearest-bone fallback:", exc)
    if not bound:
        body.parent = arm
        groups = {}
        for v in body.data.vertices:
            bn = nearest_bone_name(arm, v.co)
            vg = groups.get(bn)
            if vg is None:
                vg = body.vertex_groups.get(bn) or body.vertex_groups.new(name=bn)
                groups[bn] = vg
            vg.add([v.index], 1.0, "REPLACE")
    else:
        if body.parent is not arm:
            body.parent = arm
    if not any(m.type == "ARMATURE" for m in body.modifiers):
        mod = body.modifiers.new("Armature", "ARMATURE")
        mod.object = arm
    return body


# ---------------------------------------------------------------------------
# Canon accessory kit (armour, belt, hair, hooves, heads, serpents, weapons)
# ---------------------------------------------------------------------------

def _head_type(spec):
    return (spec.get("look") or {}).get("head_type", "human")


def build_canon_accessories(b):
    """Author the canon gear around the MPFB2 body using the shared archetype lib."""
    from archetypes import (
        build_belt, build_skirt, build_style_torso, build_style_extras,
        build_capes, build_tail, build_wings, build_fan, build_serpents,
        build_arm2, build_weapon,
        build_bull_head, build_magma_head, build_crow_head, build_peacock_head,
        build_demon_head, build_lich_head, build_chimera_head,
    )
    lk = b.spec.get("look", {})
    head_type = lk.get("head_type", "human")

    # Wardrobe / gear that sits ON the body (skips the primitive torso itself).
    build_belt(b)
    build_skirt(b)
    build_style_torso(b)
    build_style_extras(b)
    build_capes(b)
    build_tail(b)
    build_wings(b)
    build_fan(b)
    build_serpents(b)
    build_arm2(b)
    build_weapon(b)

    # Creature heads are canon geometry, not anatomy: keep the authored ones.
    if head_type == "bull":
        build_bull_head(b)
    elif head_type == "magma":
        build_magma_head(b)
    elif head_type == "crow":
        build_crow_head(b)
    elif head_type == "peacock":
        build_peacock_head(b)
    elif head_type == "demon":
        build_demon_head(b, lk.get("demon_variant", "scout"))
    elif head_type == "lich":
        build_lich_head(b)
    elif head_type == "chimera":
        build_chimera_head(b)
    else:
        _hero_hair(b)


def _hero_hair(b):
    """Compact authored layered hair cap for the human-headed humanoids."""
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    hc = V(0.0, 0.0, L["head_center_z"])
    hw = L["head_w"]
    hh = L["head_h"]
    style = lk.get("hair_style", "quiff")
    hair_zone = lk.get("hair", lk.get("hair_zone", "hair"))
    if hair_zone not in b.atlas.zone_info:
        hair_zone = next(iter(b.atlas.zone_info))
    if style == "quiff":
        cap = loft_z([
            {"z": hc.z + 0.16 * hh, "rx": hw * 0.62, "ry": L["head_d"] * 0.62, "cy": hc.y + 0.02 * hh, "exp": 1.9},
            {"z": hc.z + 0.34 * hh, "rx": hw * 0.58, "ry": L["head_d"] * 0.56, "cy": hc.y + 0.06 * hh, "exp": 1.8},
            {"z": hc.z + 0.46 * hh, "rx": hw * 0.34, "ry": L["head_d"] * 0.30, "cy": hc.y + 0.10 * hh, "exp": 2.2},
        ], sides=13)
        b.add("HairCap", cap, hair_zone, bone="Head", smooth=True)
        # swept quiff ridge at the front hairline
        quiff = ellipsoid(hc + V(0.0, -0.55 * L["head_d"], 0.30 * hh),
                          (hw * 0.42, 0.16 * L["head_d"], 0.22 * hh), sides=10, rings=5, exp=2.0)
        b.add("HairQuiff", quiff, hair_zone, bone="Head", smooth=True)
    else:
        cap = loft_z([
            {"z": hc.z + 0.14 * hh, "rx": hw * 0.64, "ry": L["head_d"] * 0.64, "cy": hc.y, "exp": 2.0},
            {"z": hc.z + 0.38 * hh, "rx": hw * 0.50, "ry": L["head_d"] * 0.48, "cy": hc.y, "exp": 2.0},
        ], sides=12)
        b.add("HairCap", cap, hair_zone, bone="Head", smooth=True)


def _hooves(b):
    """Mahi: curved hoof geometry at the foot bones of the MPFB2 body."""
    spec, L = b.spec, b.L
    if spec["id"] != "mahi":
        return
    hoof_zone = (spec["look"] or {}).get("hoof", "skin")
    if hoof_zone not in b.atlas.zone_info:
        hoof_zone = next(iter(b.atlas.zone_info))
    for bone in b.arm.data.bones:
        n = bone.name.lower()
        if not ("foot" in n or "heel" in n):
            continue
        tip = Vector(bone.tail_local) if hasattr(bone, "tail_local") else None
        if tip is None:
            continue
        c = Vector((tip.x, tip.y, max(0.02, tip.z - 0.03)))
        hoof = loft_z([
            {"z": c.z - 0.015, "rx": 0.085, "ry": 0.10, "cy": c.y + 0.02, "exp": 2.4},
            {"z": c.z + 0.045, "rx": 0.072, "ry": 0.09, "cy": c.y - 0.01, "exp": 2.2},
            {"z": c.z + 0.115, "rx": 0.052, "ry": 0.070, "cy": c.y - 0.03, "exp": 2.2},
        ], sides=9)
        b.add(f"Hoof.{bone.name}", hoof, hoof_zone, bone=bone.name, smooth=True)


def build_mpfb_character(arm, spec, L, builder):
    """Full MPFB2 pipeline for one humanoid id. Returns the body object or None.

    Returns None (never a procedural fallback) only when MPFB2 genuinely cannot
    load; callers treat that as a hard error, not a fallback trigger.
    """
    idn = spec["id"]
    body = build_mpfb_body(arm, spec, L)
    body["raj_source"] = "mpfb2"
    body["raj_provenance"] = (
        "https://github.com/makehumancommunity/mpfb2 v2.0.18 (CC0 system data) "
        "+ tools/blender/lib/mpfb_humanoid.py canon accessory kit")

    build_canon_accessories(builder)
    _hooves(builder)

    # Join accessories into the MPFB2 body so export_character ships one skinned mesh.
    parts = [o for o in builder.objects if o is not body]
    if parts:
        for o in bpy.context.view_layer.objects:
            o.select_set(False)
        for o in parts:
            o.select_set(True)
        bpy.context.view_layer.objects.active = body
        body.select_set(True)
        bpy.ops.object.join()
    builder.objects = []

    # Budget the combined MPFB2 body + canon accessories to the Gate C target
    # (the body alone was budgeted in build_mpfb_body; accessories add geometry).
    from character_builder import tri_count_object, _apply_single_modifier
    arm_mods = [m for m in list(body.modifiers) if m.type == "ARMATURE"]
    for m in arm_mods:
        body.modifiers.remove(m)
    target_min = int(spec.get("tris_min", 8000))
    target_max = int(spec.get("tris_max", 15500))
    combined = tri_count_object(body)
    if combined > target_max:
        mod = body.modifiers.new("MpfbJoinBudgetDecimate", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = min(0.98, (target_max * 0.94) / max(1, combined))
        _apply_single_modifier(body, mod)
    elif combined < target_min:
        mod = body.modifiers.new("MpfbJoinBudgetSubsurf", "SUBSURF")
        mod.levels = 1
        mod.render_levels = 1
        _apply_single_modifier(body, mod)
        now = tri_count_object(body)
        if now > target_max:
            mod2 = body.modifiers.new("MpfbJoinBudgetDecimate2", "DECIMATE")
            mod2.decimate_type = "COLLAPSE"
            mod2.ratio = min(0.98, (target_max * 0.94) / max(1, now))
            _apply_single_modifier(body, mod2)
    print(f"[{idn}] combined body+accessories triangles: {tri_count_object(body)} (was {combined})")
    arm_mod = body.modifiers.new("Armature", "ARMATURE")
    arm_mod.object = arm
    arm_mod.use_vertex_groups = True
    body.parent = arm
    body.matrix_parent_inverse = arm.matrix_world.inverted()
    return body


if __name__ == "__main__" and "--verify" in __import__("sys").argv:
    # Headless CI verification entry: MPFB2 loads and the MakeHuman CC0 system
    # assets pack (hair, eyes, clothes, skins) is installed and readable.
    _mod = enable_mpfb()
    ensure_system_assets(_mod, required=True)
    print("MPFB_VERIFY_OK")
