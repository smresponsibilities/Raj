#!/usr/bin/env python3
"""
R8-2 automated reference-to-3D mesh pipeline.

For every assets/refs/<id>.png that has no verified assets/raw/<id>.glb, call
Microsoft TRELLIS.2 (MIT) via gradio_client with automatic retry/backoff across
ZeroGPU queues and fallback public TRELLIS spaces when rate-limited. Writes the
generated mesh to assets/raw/<id>.glb so the existing raw drop-in pipeline
(rig_lib.import_raw_and_bind) rigs and exports it through assets-blender.yml.

Existing raw sculpts are skipped unless --force is passed.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REFS_DIR = ROOT / "assets" / "refs"
RAW_DIR = ROOT / "assets" / "raw"
STATUS_PATH = ROOT / "artifacts" / "refs-to-3d" / "status.json"

# Verified gradio Spaces (microsoft/TRELLIS.2 is the MIT image-to-3D flagship;
# trellis-community/TRELLIS is the community mirror used when ZeroGPU is saturated).
SPACES = ["microsoft/TRELLIS.2", "trellis-community/TRELLIS", "Upsampler/trellis-2"]

IMAGE_INPUT_LABELS = ("image", "input_image", "base_image", "seed_image", "reference_image")


def log(msg: str) -> None:
    print(f"[refs-to-3d] {msg}", flush=True)


def refs_ids() -> list[str]:
    if not REFS_DIR.exists():
        return []
    return sorted(p.stem for p in REFS_DIR.glob("*.png") if p.is_file())


def pending_ids(force: bool) -> list[str]:
    out = []
    for cid in refs_ids():
        target = RAW_DIR / f"{cid}.glb"
        if force or not target.exists() or target.stat().st_size < 40_000:
            out.append(cid)
    return out


def connect(space: str, hf_token: str | None):
    from gradio_client import Client  # type: ignore

    kwargs = {}
    if hf_token:
        kwargs["hf_token"] = hf_token
    client = Client(space, **kwargs)
    log(f"connected: {space}")
    return client


def try_predict(client, image_path: Path, out_glb: Path) -> tuple[bool, str]:
    """Call the space's image-to-3D endpoint, adapting to its actual signature."""
    from gradio_client.exceptions import AppException  # type: ignore

    api = None
    try:
        api = client.view_api(return_format="dict")
    except Exception as exc:
        log(f"view_api failed: {exc}")

    named = []
    try:
        endpoints = (api or {}).get("named_endpoints", {}) or {}
        for name, meta in endpoints.items():
            if "/predict" in name or "image" in name or "3d" in name.lower() or "model" in name.lower():
                params = [p.get("parameter_name") or p.get("label", "") for p in (meta.get("parameters") or [])]
                returns_files = "output" in (meta.get("returns") or [{}])[0].get("label", "").lower()
                named.append((name, params, returns_files))
    except Exception as exc:
        log(f"endpoint introspection failed: {exc}")

    candidates = named or [("/predict", list(IMAGE_INPUT_LABELS), True)]
    tried = []
    for name, params, _rf in candidates[:6]:
        img_param = next((p for p in params if any(
            k in p.lower() for k in IMAGE_INPUT_LABELS) or p.lower().endswith("image")), None)
        kwargs = {}
        if img_param:
            kwargs[img_param] = str(image_path)
        else:
            kwargs = {str(i): v for i, v in enumerate([str(image_path)])}
        log(f"predict {name} kwargs={list(kwargs.keys())}")
        try:
            result = client.predict(**{name[1:] if name.startswith("/") else name: kwargs} if False else {}, api_name=name[1:] or None, **kwargs)
            tried.append(name)
        except AppException as exc:
            tried.append(name)
            log(f"predict {name} app error: {str(exc)[:200]}")
            continue
        except Exception as exc:
            tried.append(name)
            log(f"predict {name} error: {str(exc)[:200]}")
            continue
        # The result is usually a file path (glb) or a tuple whose first file is the mesh.
        paths = []
        def collect(res):
            if res is None:
                return
            if isinstance(res, (list, tuple)):
                for r in res:
                    collect(r)
            else:
                paths.append(res)
        collect(result)
        for cand in paths:
            cand = str(cand)
            if not cand.lower().endswith(".glb"):
                continue
            src = Path(cand)
            if not src.exists():
                # gradio_client downloads to a local cache; use its path directly
                continue
            out_glb.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, out_glb)
            log(f"wrote {out_glb} ({out_glb.stat().st_size} bytes) via {name}")
            return True, name
        log(f"predict {name} returned no .glb file")
    return False, "tried: " + ",".join(tried)


def generate(cid: str, hf_token: str | None, status: dict) -> bool:
    image_path = REFS_DIR / f"{cid}.png"
    out_glb = RAW_DIR / f"{cid}.glb"
    last_err = ""
    for attempt in range(3):
        space = SPACES[min(attempt, len(SPACES) - 1)]
        try:
            client = connect(space, hf_token)
        except Exception as exc:
            last_err = f"connect {space}: {exc}"
            log(last_err)
            time.sleep(20 * (attempt + 1))
            continue
        ok, info = try_predict(client, image_path, out_glb)
        if ok and out_glb.exists() and out_glb.stat().st_size > 40_000:
            return True
        last_err = f"predict on {space}: {info}"
        log(last_err)
        time.sleep(45 * (attempt + 1))
    status["failures"].append({"id": cid, "error": last_err})
    return False


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--ids", default=None)
    args = ap.parse_args()
    try:
        import gradio_client  # type: ignore  # noqa: F401
    except Exception:
        log("gradio_client missing; pip install gradio_client")
        return 1
    hf_token = None
    import os
    for key in ("HF_TOKEN", "HUGGING_FACE_HUB_TOKEN"):
        if os.environ.get(key):
            hf_token = os.environ[key]
            break

    wanted = [s.strip() for s in args.ids.split(",")] if args.ids else None
    todo = [cid for cid in pending_ids(args.force) if wanted is None or cid in wanted]
    status = {"todo": todo, "done": [], "failures": []}
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    for cid in todo:
        log(f"generating {cid} from {REFS_DIR / (cid + '.png')}")
        if generate(cid, hf_token, status):
            status["done"].append(cid)
    STATUS_PATH.parent.mkdir(parents=True, exist_ok=True)
    STATUS_PATH.write_text(json.dumps(status, indent=2), encoding="utf-8")
    log(f"generated {len(status['done'])}/{len(todo)} raw meshes")
    # Never fail the workflow empty: failures are recorded and retried on the next run.
    return 0


if __name__ == "__main__":
    sys.exit(main())
