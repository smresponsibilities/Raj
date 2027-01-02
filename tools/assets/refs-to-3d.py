#!/usr/bin/env python3
"""
R8-2 / R8.5-T4 automated reference-to-3D mesh pipeline.

For every assets/refs/<id>.png that has no verified assets/raw/<id>.glb, call
Microsoft TRELLIS.2 (MIT) via gradio_client with automatic retry/backoff across
ZeroGPU queues and fallback public TRELLIS spaces when rate-limited. Writes the
generated mesh to assets/raw/<id>.glb so the existing raw drop-in pipeline
(rig_lib.import_raw_and_bind) rigs and exports it through assets-blender.yml.

Free-tier ZeroGPU quota is tiny (~3.5-5 min/day), so each CI run generates at
most --max-per-run characters (default 3), prioritising raj, asudhama, bhasma
and mahi first, and persists progress + daily-quota state in
artifacts/refs-to-3d/status.json. Once a run hits a ZeroGPU quota error the rest
of that UTC day is skipped cleanly instead of burning retries mid-batch.
Existing raw sculpts are skipped unless --force is passed.
"""

from __future__ import annotations

import argparse
import datetime as _dt
import json
import os
import shutil
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REFS_DIR = ROOT / "assets" / "refs"
FILM_BEST_REFS_DIR = ROOT / "docs" / "references" / "film_best_refs"
RAW_DIR = ROOT / "assets" / "raw"
STATUS_PATH = ROOT / "artifacts" / "refs-to-3d" / "status.json"

# Verified gradio Spaces (microsoft/TRELLIS.2 is the MIT image-to-3D flagship;
# trellis-community/TRELLIS is the community mirror used when ZeroGPU is saturated).
SPACES = ["microsoft/TRELLIS.2", "trellis-community/TRELLIS", "Upsampler/trellis-2"]

PRIORITY_IDS = ["raj", "asudhama", "bhasma", "mahi"]

MAX_PER_RUN_DEFAULT = 3
QUOTA_MARKERS = (
    "quota", "zerogpu", "zero gpu", "rate limit", "too many requests", "429",
    "exceeded", "gpu task aborted", "gpu task timeout", "you have reached",
    "out of gpu", "try again later",
)

IMAGE_INPUT_LABELS = ("image", "input_image", "base_image", "seed_image", "reference_image")


def log(msg: str) -> None:
    print(f"[refs-to-3d] {msg}", flush=True)


def today_utc() -> str:
    return _dt.datetime.now(_dt.timezone.utc).strftime("%Y-%m-%d")


def refs_ids() -> list[str]:
    ids: set[str] = set()
    if REFS_DIR.exists():
        ids.update(p.stem for p in REFS_DIR.glob("*.png") if p.is_file())
    # R14-1-T2 priority-1 inputs: top-3 clean per-character film references.
    if FILM_BEST_REFS_DIR.exists():
        for sub in FILM_BEST_REFS_DIR.iterdir():
            if not sub.is_dir():
                continue
            if any(p.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp") for p in sub.iterdir() if p.is_file()):
                ids.add(sub.name)
    return sorted(ids)


def reference_image_for(cid: str) -> Path | None:
    """Prefer the curated flat cutout; otherwise the ranked #1 film best ref."""
    png = REFS_DIR / f"{cid}.png"
    if png.exists():
        return png
    best_dir = FILM_BEST_REFS_DIR / cid
    if best_dir.exists():
        for pattern in ("01_*.jpg", "01_*.jpeg", "01_*.png", "*.jpg", "*.jpeg", "*.png"):
            matches = sorted(best_dir.glob(pattern))
            if matches:
                return matches[0]
    return None


def ordered_ids(ids: list[str]) -> list[str]:
    pri = {cid: i for i, cid in enumerate(PRIORITY_IDS)}
    return sorted(ids, key=lambda cid: (pri.get(cid, len(PRIORITY_IDS)), cid))


def pending_ids(force: bool) -> list[str]:
    out = []
    for cid in ordered_ids(refs_ids()):
        target = RAW_DIR / f"{cid}.glb"
        if force or not target.exists() or target.stat().st_size < 40_000:
            out.append(cid)
    return out


def load_state() -> dict:
    """Load persistent state from a previous run (progress, attempts, quota day)."""
    state = {
        "priority": list(PRIORITY_IDS),
        "attempts": {},
        "completed": {},
        "quotaExhaustedDate": None,
        "runs": [],
        "failures": [],
    }
    if STATUS_PATH.exists():
        try:
            prev = json.loads(STATUS_PATH.read_text(encoding="utf-8"))
        except Exception as exc:
            log(f"existing status unreadable ({exc}); starting fresh state")
            prev = {}
        for key in ("priority", "attempts", "completed", "quotaExhaustedDate", "runs", "failures"):
            if key in prev and prev[key] is not None:
                state[key] = prev[key]
    # Reconcile completed raw meshes on disk.
    for cid in refs_ids():
        target = RAW_DIR / f"{cid}.glb"
        if target.exists() and target.stat().st_size >= 40_000:
            state["completed"].setdefault(cid, {"at": today_utc(), "bytes": target.stat().st_size})
    return state


def save_state(state: dict) -> None:
    STATUS_PATH.parent.mkdir(parents=True, exist_ok=True)
    STATUS_PATH.write_text(json.dumps(state, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def connect(space: str, hf_token: str | None):
    from gradio_client import Client  # type: ignore

    kwargs = {}
    if hf_token:
        kwargs["hf_token"] = hf_token
    client = Client(space, **kwargs)
    log(f"connected: {space}")
    return client


def _collect_param_kwargs(params_meta: list[dict], image_path: Path) -> dict:
    """Build predict kwargs: image path for image inputs, schema defaults for the rest."""
    kwargs = {}
    img_assigned = False
    for p in params_meta or []:
        name = p.get("parameter_name") or p.get("label") or ""
        if not name:
            continue
        low = name.lower()
        ptype = (p.get("python_type") or {}).get("type", "")
        is_image = any(k in low for k in IMAGE_INPUT_LABELS) or low.endswith("image")
        if is_image and not img_assigned:
            kwargs[name] = str(image_path)
            img_assigned = True
            continue
        default = p.get("parameter_default")
        if default is not None:
            kwargs[name] = default
        elif ptype in ("str", "string"):
            kwargs[name] = ""
        elif ptype in ("int", "integer"):
            kwargs[name] = 0
        elif ptype in ("float", "number"):
            kwargs[name] = 0.0
        elif ptype in ("bool", "boolean"):
            kwargs[name] = False
        elif ptype in ("list", "tuple"):
            kwargs[name] = []
        else:
            kwargs[name] = p.get("parameter_default")
    if not img_assigned and params_meta:
        first = params_meta[0].get("parameter_name") or params_meta[0].get("label")
        if first:
            kwargs[first] = str(image_path)
    return kwargs


def try_predict(client, image_path: Path, out_glb: Path) -> tuple[bool, str, bool]:
    """Call the space's image-to-3D endpoint. Returns (ok, info, quota_hit)."""
    from gradio_client.exceptions import AppException  # type: ignore

    api = None
    try:
        api = client.view_api(return_format="dict")
    except Exception as exc:
        log(f"view_api failed: {exc}")

    endpoints = (api or {}).get("named_endpoints", {}) or {}
    candidates = []
    for name, meta in endpoints.items():
        params = meta.get("parameters") or []
        candidates.append((name, params))
    if not candidates:
        candidates = [("/predict", [])]

    tried = []
    quota_hit = False
    for name, params in candidates[:6]:
        kwargs = _collect_param_kwargs(params, image_path)
        if not kwargs:
            kwargs = {params[0].get("parameter_name", "image"): str(image_path)} if params else {}
        call_kwargs = dict(kwargs)
        try:
            if not params:
                result = client.predict(str(image_path), api_name=name if name.startswith("/") else "/" + name)
            else:
                result = client.predict(api_name=name if name.startswith("/") else "/" + name, **call_kwargs)
            tried.append(name)
        except AppException as exc:
            tried.append(name)
            msg = str(exc)
            log(f"predict {name} app error: {msg[:240]}")
            if any(m in msg.lower() for m in QUOTA_MARKERS):
                quota_hit = True
                break
            continue
        except Exception as exc:
            tried.append(name)
            msg = str(exc)
            log(f"predict {name} error: {msg[:240]}")
            if any(m in msg.lower() for m in QUOTA_MARKERS):
                quota_hit = True
                break
            continue
        # The result is usually a file path (glb) or a tuple/dict holding one.
        paths = []

        def collect(res):
            if res is None:
                return
            if isinstance(res, (list, tuple)):
                for r in res:
                    collect(r)
            elif isinstance(res, dict):
                for v in res.values():
                    collect(v)
            elif hasattr(res, "path"):
                paths.append(str(res.path))
            else:
                paths.append(str(res))

        collect(result)
        for cand in paths:
            if not cand.lower().endswith(".glb"):
                continue
            src = Path(cand)
            if not src.exists():
                continue
            out_glb.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, out_glb)
            log(f"wrote {out_glb} ({out_glb.stat().st_size} bytes) via {name}")
            return True, name, False
        log(f"predict {name} returned no .glb file")
    return False, "tried: " + ",".join(tried), quota_hit


def generate(cid: str, hf_token: str | None, state: dict) -> tuple[bool, bool]:
    """Generate one raw mesh. Returns (ok, quota_hit)."""
    image_path = reference_image_for(cid)
    if image_path is None:
        log(f"{cid}: no reference cutout under assets/refs or docs/references/film_best_refs")
        return False, False
    out_glb = RAW_DIR / f"{cid}.glb"
    last_err = ""
    quota_hit = False
    for attempt in range(3):
        space = SPACES[min(attempt, len(SPACES) - 1)]
        try:
            client = connect(space, hf_token)
        except Exception as exc:
            last_err = f"connect {space}: {exc}"
            log(last_err)
            if any(m in last_err.lower() for m in QUOTA_MARKERS):
                quota_hit = True
            time.sleep(15 * (attempt + 1))
            continue
        ok, info, hit = try_predict(client, image_path, out_glb)
        if ok and out_glb.exists() and out_glb.stat().st_size > 40_000:
            return True, False
        last_err = f"predict on {space}: {info}"
        log(last_err)
        if hit:
            quota_hit = True
            return False, True
        time.sleep(30 * (attempt + 1))
    state["failures"].append({"id": cid, "date": today_utc(), "error": last_err[:500]})
    state["failures"] = state["failures"][-60:]
    return False, quota_hit


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true",
                    help="regenerate even if assets/raw/<id>.glb already exists")
    ap.add_argument("--ids", default=None, help="comma-separated character ids")
    ap.add_argument("--max-per-run", type=int, default=MAX_PER_RUN_DEFAULT,
                    help="cap number of characters generated in this run (default 3)")
    args = ap.parse_args()
    try:
        import gradio_client  # type: ignore  # noqa: F401
    except Exception:
        log("gradio_client missing; pip install gradio_client")
        return 1
    hf_token = None
    for key in ("HF_TOKEN", "HUGGING_FACE_HUB_TOKEN"):
        if os.environ.get(key):
            hf_token = os.environ[key]
            break

    state = load_state()
    today = today_utc()
    quota_day = state.get("quotaExhaustedDate")
    if quota_day == today and not args.force:
        log(f"ZeroGPU daily quota already exhausted today ({today}); skipping generation until tomorrow")
        skipped = [cid for cid in pending_ids(args.force)]
        state["runs"] = (state.get("runs") or [])[-19:] + [{
            "date": today, "skipped": "quota-exhausted-today", "pending": skipped,
            "generated": [],
        }]
        save_state(state)
        return 0

    wanted = [s.strip() for s in args.ids.split(",") if s.strip()] if args.ids else None
    todo = [cid for cid in pending_ids(args.force) if wanted is None or cid in wanted]
    todo = todo[: max(0, int(args.max_per_run))]
    log(f"run plan ({today}): {todo} (max {args.max_per_run}, priority {PRIORITY_IDS})")

    run = {"date": today, "generated": [], "failed": [], "quotaHit": False, "planned": todo}
    for cid in todo:
        log(f"generating {cid} from {REFS_DIR / (cid + '.png')}")
        ok, quota_hit = generate(cid, hf_token, state)
        state["attempts"][cid] = int(state["attempts"].get(cid, 0)) + 1
        if ok:
            state["completed"][cid] = {"at": today, "bytes": (RAW_DIR / f"{cid}.glb").stat().st_size}
            run["generated"].append(cid)
            save_state(state)
        else:
            run["failed"].append(cid)
            save_state(state)
        if quota_hit:
            state["quotaExhaustedDate"] = today
            run["quotaHit"] = True
            log(f"ZeroGPU quota hit on {cid}; stopping this run and skipping further runs today")
            save_state(state)
            break

    state["runs"] = (state.get("runs") or [])[-19:]
    state["runs"].append(run)
    save_state(state)
    log(f"generated {len(run['generated'])}/{len(todo)} raw meshes; pending next run: "
        f"{[cid for cid in pending_ids(args.force)][: args.max_per_run]}")
    # Never fail the workflow empty: failures are recorded and retried on the next run.
    return 0


if __name__ == "__main__":
    sys.exit(main())
