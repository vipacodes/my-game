#!/usr/bin/env python3
"""
Animated-series renderer — the automated, free pipeline.

Pipeline:  characters.json (cast bible) + episode JSON
        -> one locked Microsoft Edge Neural voice per character (edge-tts)
        -> real per-line audio durations
        -> consistent procedural slides (Pillow, same drawing code every episode)
        -> ffmpeg assembly -> 1080x1920 (Shorts) or 1920x1080 MP4 + SRT captions

Usage:
    python render.py --self-test          # validate cast + episode (no network)
    python render.py --dry-run            # manifest + SRT only, estimated timings
    python render.py --silent             # full MP4, no voices (timing test)
    python render.py                      # full voiced render (needs edge-tts + ffmpeg)

Install:  pip install -r requirements.txt   (+ system ffmpeg)
Voices are free but the Edge endpoint is unofficial: if Microsoft changes it,
this script fails loudly with next steps instead of silently changing voices.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import math
import random
import shutil
import subprocess
import sys
import textwrap
from dataclasses import asdict, dataclass
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORDS_PER_SECOND = 2.5  # ~150 wpm US conversational pacing
DEFAULT_PAUSE_S = 0.35


# --------------------------------------------------------------------------- #
# Data + validation (stdlib only, always runs)
# --------------------------------------------------------------------------- #
@dataclass
class Line:
    index: int
    scene_id: str
    character: str
    text: str
    pause_after_s: float = DEFAULT_PAUSE_S
    start_s: float = 0.0
    duration_s: float = 0.0
    audio_file: str = ""
    slide_file: str = ""


def load_json(path: Path) -> dict:
    with path.open(encoding="utf-8") as fh:
        return json.load(fh)


def flatten_episode(episode: dict) -> list[Line]:
    lines: list[Line] = []
    for scene in episode.get("scenes", []):
        for raw in scene.get("lines", []):
            lines.append(
                Line(
                    index=len(lines),
                    scene_id=scene.get("scene_id", "?"),
                    character=raw["character"].strip().upper(),
                    text=raw["text"].strip(),
                    pause_after_s=float(raw.get("pause_after_s", DEFAULT_PAUSE_S)),
                )
            )
    return lines


def validate(cast: dict, episode: dict, lines: list[Line]) -> list[str]:
    """Consistency rules: locked unique voice per character, known speakers only."""
    errors: list[str] = []
    characters = cast.get("characters", {})
    if not characters:
        errors.append("characters.json has no characters")
    voices = [c.get("edge_voice", "") for c in characters.values()]
    if any(not v for v in voices):
        errors.append("every character needs an edge_voice")
    if len(set(voices)) != len(voices):
        errors.append("two characters share a voice — each character must own one locked voice")
    for key, char in characters.items():
        if key != key.upper():
            errors.append(f"character key {key!r} must be UPPER_SNAKE_CASE (script lines match on it)")
        look = char.get("look", {})
        for field in ("skin", "hair", "hair_style", "outfit", "accent"):
            if field not in look:
                errors.append(f"{key} look is missing {field!r}")
    if not lines:
        errors.append("episode has no lines")
    for line in lines:
        if line.character not in characters:
            errors.append(f"line {line.index + 1}: unknown character {line.character!r} (not in cast bible)")
        if not line.text:
            errors.append(f"line {line.index + 1}: empty dialogue")
    return errors


def estimate_durations(lines: list[Line]) -> None:
    cursor = 0.0
    for line in lines:
        words = max(1, len(line.text.split()))
        line.duration_s = round(words / WORDS_PER_SECOND, 2)
        line.start_s = round(cursor, 2)
        cursor += line.duration_s + line.pause_after_s
    return None


def srt_timestamp(seconds: float) -> str:
    ms = int(round(seconds * 1000))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def write_srt(lines: list[Line], out_path: Path) -> None:
    blocks = []
    for i, line in enumerate(lines, 1):
        end = line.start_s + line.duration_s
        blocks.append(
            f"{i}\n{srt_timestamp(line.start_s)} --> {srt_timestamp(end)}\n"
            f"{line.character}: {line.text}\n"
        )
    out_path.write_text("\n".join(blocks), encoding="utf-8")


# --------------------------------------------------------------------------- #
# ffmpeg helpers
# --------------------------------------------------------------------------- #
def find_ffmpeg() -> str | None:
    found = shutil.which("ffmpeg")
    if found:
        return found
    try:  # pip fallback: imageio-ffmpeg ships a static binary
        import imageio_ffmpeg  # type: ignore

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return None


def probe_duration_s(ffmpeg: str, media_path: Path) -> float:
    proc = subprocess.run(
        [ffmpeg, "-i", str(media_path)], capture_output=True, text=True, timeout=120
    )
    for token in (proc.stderr or "").split():
        if token.startswith("Duration:"):
            continue
    # "duration=12.34" appears with -i on some builds; Duration: HH:MM:SS.ss on most.
    for part in (proc.stderr or "").replace(",", " ").split():
        if part.startswith("Duration:"):
            hms = part.split(":", 1)[1]
            try:
                h, m, s = hms.split(":")
                return int(h) * 3600 + int(m) * 60 + float(s)
            except ValueError:
                pass
    raise RuntimeError(f"could not probe duration of {media_path} (is ffmpeg installed?)")


def run(cmd: list[str]) -> None:
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=900)
    if proc.returncode != 0:
        tail = (proc.stderr or proc.stdout or "")[-1500:]
        raise RuntimeError(f"command failed: {' '.join(cmd[:3])}...\n{tail}")


# --------------------------------------------------------------------------- #
# Voice generation (edge-tts) — one locked voice per character, forever
# --------------------------------------------------------------------------- #
async def _synthesise_line(text: str, voice: str, rate_pct: int, pitch_hz: int, out: Path) -> None:
    import edge_tts  # imported lazily so --dry-run/self-test need no deps

    rate = f"{rate_pct:+d}%"
    pitch = f"{pitch_hz:+d}Hz"
    await edge_tts.Communicate(text, voice, rate=rate, pitch=pitch).save(str(out))


def synthesise_voices(lines: list[Line], characters: dict, audio_dir: Path) -> None:
    audio_dir.mkdir(parents=True, exist_ok=True)
    try:
        import edge_tts  # noqa: F401
    except ImportError as exc:
        raise RuntimeError(
            "edge-tts is not installed. Run: pip install -r requirements.txt"
        ) from exc

    async def all_lines() -> None:
        for line in lines:
            char = characters[line.character]
            out = audio_dir / f"line-{line.index + 1:03d}-{line.character.lower()}.mp3"
            await _synthesise_line(
                line.text,
                char["edge_voice"],
                int(char.get("rate_pct", 0)),
                int(char.get("pitch_hz", 0)),
                out,
            )
            line.audio_file = str(out)

    try:
        asyncio.run(all_lines())
    except Exception as exc:  # network/endpoint change -> fail loudly, keep voices locked
        raise RuntimeError(
            "Voice generation failed (the free Edge endpoint may be unreachable or changed). "
            "No voice was substituted — try again, or render --silent to test timing/video. "
            f"Original error: {exc}"
        ) from exc


# --------------------------------------------------------------------------- #
# Procedural slides (Pillow) — identical drawing code = identical characters
# --------------------------------------------------------------------------- #
def _font(size: int, bold: bool = True):
    from PIL import ImageFont

    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf" if bold else "/System/Library/Fonts/Supplemental/Arial.ttf",
        "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
    ]
    for path in candidates:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def _hex_to_rgb(value: str) -> tuple[int, int, int]:
    value = value.lstrip("#")
    return tuple(int(value[i : i + 2], 16) for i in (0, 2, 4))  # type: ignore[return-value]


def _rotated_ellipse(draw, cx, cy, rx, ry, angle_deg, outline, width=4):
    pts = []
    steps = 72
    angle = math.radians(angle_deg)
    cos_a, sin_a = math.cos(angle), math.sin(angle)
    for i in range(steps + 1):
        t = 2 * math.pi * i / steps
        x, y = rx * math.cos(t), ry * math.sin(t)
        pts.append((cx + x * cos_a - y * sin_a, cy + x * sin_a + y * cos_a))
    draw.line(pts, fill=outline, width=width)


def draw_slide(
    out_path: Path,
    *,
    episode_title: str,
    scene_setting: str,
    line: Line,
    character: dict,
    width: int,
    height: int,
    line_no: int,
    line_count: int,
) -> None:
    from PIL import Image, ImageDraw

    img = Image.new("RGB", (width, height), (2, 6, 23))
    draw = ImageDraw.Draw(img, "RGBA")
    look = character["look"]
    accent = _hex_to_rgb(look["accent"])
    seed = int(hashlib.md5(f"{line.scene_id}{line.character}".encode()).hexdigest()[:8], 16)
    rng = random.Random(seed)

    # Cosmic backdrop: vertical gradient + deterministic stardust + core with rings.
    for y in range(height):
        blend = y / max(1, height - 1)
        draw.line([(0, y), (width, y)], fill=(2, int(6 + 18 * blend), int(23 + 30 * blend)))
    for _ in range(width // 9):
        x, y = rng.randrange(width), rng.randrange(height)
        r = rng.choice([1, 1, 2, 3])
        draw.ellipse([x - r, y - r, x + r, y + r], fill=(255, 255, 255, rng.randrange(60, 220)))
    cx, cy = width // 2, int(height * 0.30)
    core_r = width // 10
    for i, ang in enumerate((18, 65, 112)):
        _rotated_ellipse(draw, cx, cy, core_r + (i + 1) * (width // 22), (core_r + (i + 1) * (width // 22)) // 3, ang, accent + (200,), width=5)
    poly = [(cx + core_r * math.cos(a), cy + core_r * math.sin(a))
            for a in [i * math.pi / 4 for i in range(8)]]
    draw.polygon(poly, outline=accent + (255,), width=6)
    draw.ellipse([cx - core_r // 3, cy - core_r // 3, cx + core_r // 3, cy + core_r // 3], fill=(56, 189, 248, 220))

    # Character portrait (speaking character, open mouth = consistent rig).
    # Portrait stays above y=0.78*height so captions never collide with the torso.
    px, py = width // 2, int(height * 0.56)
    hr = width // 8
    skin, hair, outfit = _hex_to_rgb(look["skin"]), _hex_to_rgb(look["hair"]), _hex_to_rgb(look["outfit"])
    torso_bottom = py + int(hr * 2.6)
    draw.rounded_rectangle([px - hr * 2, py + hr, px + hr * 2, torso_bottom], radius=hr, fill=outfit)
    draw.rectangle([px - hr // 3, py + hr // 2, px + hr // 3, py + hr + 10], fill=skin)
    draw.ellipse([px - hr, py - hr, px + hr, py + hr], fill=skin)
    style = look["hair_style"]
    if style == "bun":
        draw.pieslice([px - hr, py - hr, px + hr, py + hr // 3], start=180, end=360, fill=hair)
        draw.ellipse([px - hr // 3, py - hr - hr // 2, px + hr // 3, py - hr + hr // 6], fill=hair)
    elif style == "cap":
        draw.pieslice([px - hr, py - hr, px + hr, py + hr // 3], start=180, end=360, fill=hair)
        draw.rectangle([px + hr // 2, py - hr // 2, px + hr + hr // 2, py - hr // 3], fill=hair)
    else:  # hood
        draw.pieslice([px - hr - hr // 4, py - hr - hr // 4, px + hr + hr // 4, py + hr // 2], start=180, end=360, fill=accent)
    eye_y = py - hr // 6
    for ex in (-hr // 2, hr // 2):
        draw.ellipse([px + ex - hr // 8, eye_y - hr // 8, px + ex + hr // 8, eye_y + hr // 8], fill=(20, 23, 28))
    mouth_w, mouth_h = hr // 2, hr // 3
    draw.ellipse([px - mouth_w // 2, py + hr // 3, px + mouth_w // 2, py + hr // 3 + mouth_h], fill=(120, 40, 40), outline=(60, 20, 20))
    draw.rounded_rectangle([px - hr * 2 + 24, torso_bottom - 36, px + hr * 2 - 24, torso_bottom - 12], radius=10, fill=accent)

    # Caption block: shaded panel in the reserved bottom zone (readable when muted).
    margin = width // 20
    panel_top = int(height * 0.80)
    draw.rounded_rectangle([margin // 2, panel_top, width - margin // 2, height - height // 24], radius=24, fill=(2, 6, 23, 190))
    title_font = _font(max(22, width // 36))
    name_font = _font(max(26, width // 28))
    body_font = _font(max(30, width // 26), bold=False)
    draw.text((margin, height // 40), episode_title.upper(), font=title_font, fill=(189, 227, 254))
    name = character.get("display_name", line.character)
    draw.text((margin, panel_top + height // 90), f"{name}", font=name_font, fill=accent)
    caption = "\n".join(textwrap.wrap(line.text, width=36))
    draw.multiline_text((margin, panel_top + int(height * 0.045)), caption, font=body_font, fill=(240, 249, 255), spacing=8)
    footer = _font(max(18, width // 52), bold=False)
    footer_text = f"{line_no}/{line_count}  •  {scene_setting}"
    while footer_text and draw.textlength(footer_text, font=footer) > width - margin * 2:
        footer_text = footer_text[:-2].rstrip(" …") + "…"
    draw.text((margin, height - height // 28), footer_text, font=footer, fill=(148, 163, 184))
    img.save(out_path, "PNG")


# --------------------------------------------------------------------------- #
# Assembly
# --------------------------------------------------------------------------- #
def render_video(lines, scenes_by_id, episode, characters, out_dir: Path, width, height, silent: bool) -> Path:
    ffmpeg = find_ffmpeg()
    if ffmpeg is None:
        raise RuntimeError("ffmpeg not found. Install it (see README) or: pip install imageio-ffmpeg")

    slides_dir = out_dir / "slides"
    slides_dir.mkdir(parents=True, exist_ok=True)
    segments: list[Path] = []
    for line in lines:
        slide = slides_dir / f"slide-{line.index + 1:03d}.png"
        scene = scenes_by_id.get(line.scene_id, {})
        draw_slide(
            slide,
            episode_title=episode.get("title", "Untitled"),
            scene_setting=scene.get("setting", ""),
            line=line,
            character=characters[line.character],
            width=width,
            height=height,
            line_no=line.index + 1,
            line_count=len(lines),
        )
        line.slide_file = str(slide)
        segment = out_dir / f"segment-{line.index + 1:03d}.mp4"
        total = line.duration_s + line.pause_after_s
        vf = f"scale={width}:{height},setsar=1,fps=30,format=yuv420p"
        if silent or not line.audio_file:
            cmd = [ffmpeg, "-y", "-loop", "1", "-framerate", "30", "-i", str(slide),
                   "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100",
                   "-vf", vf, "-t", f"{total:.2f}", "-c:v", "libx264", "-preset", "veryfast",
                   "-c:a", "aac", "-shortest", str(segment)]
        else:
            cmd = [ffmpeg, "-y", "-loop", "1", "-framerate", "30", "-i", str(slide),
                   "-i", line.audio_file, "-vf", vf, "-t", f"{total:.2f}", "-c:v", "libx264",
                   "-preset", "veryfast", "-c:a", "aac", "-shortest", str(segment)]
        run(cmd)
        segments.append(segment)

    concat_list = out_dir / "segments.txt"
    concat_list.write_text("".join(f"file '{s.resolve()}'\n" for s in segments), encoding="utf-8")
    final = out_dir / f"{episode.get('episode_id', 'episode').lower()}-{'silent' if silent else 'voiced'}.mp4"
    run([ffmpeg, "-y", "-f", "concat", "-safe", "0", "-i", str(concat_list),
         "-c:v", "libx264", "-preset", "veryfast", "-c:a", "aac", "-movflags", "+faststart", str(final)])
    return final


# --------------------------------------------------------------------------- #
# Main
# --------------------------------------------------------------------------- #
def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Render an animated-series episode (code-only, free).")
    parser.add_argument("--episode", type=Path, default=HERE / "episodes" / "episode-001-test.json")
    parser.add_argument("--characters", type=Path, default=HERE / "characters.json")
    parser.add_argument("--out-dir", type=Path, default=HERE / "out")
    parser.add_argument("--landscape", action="store_true", help="1920x1080 instead of 1080x1920 Shorts")
    parser.add_argument("--silent", action="store_true", help="skip voices; timed silent MP4 (needs Pillow+ffmpeg)")
    parser.add_argument("--dry-run", action="store_true", help="manifest + SRT with estimated timings only")
    parser.add_argument("--self-test", action="store_true", help="validate cast bible + episode, then exit")
    args = parser.parse_args(argv)

    cast = load_json(args.characters)
    episode = load_json(args.episode)
    characters = cast.get("characters", {})
    lines = flatten_episode(episode)
    errors = validate(cast, episode, lines)
    if errors:
        print("VALIDATION FAILED:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 2

    if args.self_test:
        estimate_durations(lines)
        total = sum(l.duration_s + l.pause_after_s for l in lines)
        print(f"SELF-TEST PASS: {len(characters)} characters, {len(lines)} lines, est. runtime {total:.1f}s")
        for key, char in characters.items():
            print(f"  {key:<10} -> {char['edge_voice']} (rate {char.get('rate_pct', 0):+d}%, pitch {char.get('pitch_hz', 0):+d}Hz)")
        return 0

    width, height = (1920, 1080) if args.landscape else (1080, 1920)
    args.out_dir.mkdir(parents=True, exist_ok=True)

    if args.dry_run:
        estimate_durations(lines)
        mode = "dry-run (estimated timings)"
    elif args.silent:
        estimate_durations(lines)
        mode = "silent"
    else:
        try:
            synthesise_voices(lines, characters, args.out_dir / "audio")
        except RuntimeError as exc:
            print(f"ERROR: {exc}", file=sys.stderr)
            return 3
        ffmpeg = find_ffmpeg()
        if ffmpeg is None:
            print("ERROR: ffmpeg not found — install it (see README) or: pip install imageio-ffmpeg", file=sys.stderr)
            return 3
        cursor = 0.0
        for line in lines:
            line.duration_s = round(probe_duration_s(ffmpeg, Path(line.audio_file)), 2)
            line.start_s = round(cursor, 2)
            cursor += line.duration_s + line.pause_after_s
        mode = "voiced"

    write_srt(lines, args.out_dir / "captions.srt")
    manifest = {
        "episode": episode.get("episode_id"),
        "title": episode.get("title"),
        "mode": mode,
        "width": width,
        "height": height,
        "estimated_runtime_s": round(sum(l.duration_s + l.pause_after_s for l in lines), 2),
        "lines": [asdict(l) for l in lines],
    }

    final_video = None
    if not args.dry_run:
        scenes_by_id = {s.get("scene_id", "?"): s for s in episode.get("scenes", [])}
        try:
            final_video = render_video(lines, scenes_by_id, episode, characters, args.out_dir, width, height, silent=args.silent)
        except ImportError as exc:
            print("ERROR: Pillow is not installed. Run: pip install -r requirements.txt", file=sys.stderr)
            return 3
        except RuntimeError as exc:
            print(f"ERROR: {exc}", file=sys.stderr)
            return 3
        manifest["lines"] = [asdict(l) for l in lines]
        manifest["video"] = str(final_video)

    (args.out_dir / "episode-manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Done ({mode}). Runtime ~{manifest['estimated_runtime_s']}s")
    print(f"  captions : {args.out_dir / 'captions.srt'}")
    print(f"  manifest : {args.out_dir / 'episode-manifest.json'}")
    if final_video:
        print(f"  video    : {final_video}  <- upload this to YouTube")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
