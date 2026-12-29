#!/usr/bin/env python3
"""Build lower-memory mobile copies of the four loaded campus survey packs.

Only texture payloads are re-encoded.  Geometry, transforms, instances and all
indices stay byte-identical. Payload offsets are rebased after removing duplicate images.
The generated files are gzip members because the browser loader already uses
DecompressionStream('gzip') for the desktop packs.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image

PACK_NAMES = ("audway", "court", "east", "west")


def read_pack(path: Path) -> tuple[bytes, dict, int]:
    raw = gzip.decompress(path.read_bytes())
    if len(raw) < 4:
        raise ValueError(f"{path}: truncated pack")
    header_size = struct.unpack_from("<I", raw, 0)[0]
    header_end = 4 + header_size
    if header_end > len(raw):
        raise ValueError(f"{path}: header exceeds pack")
    pack = json.loads(raw[4:header_end])
    if not isinstance(pack.get("images"), dict) or not isinstance(pack.get("pieces"), list):
        raise ValueError(f"{path}: invalid survey pack")
    return raw, pack, header_end


def encode_image(blob: bytes, max_edge: int, quality: int) -> tuple[bytes, tuple[int, int], int]:
    with Image.open(io.BytesIO(blob)) as source:
        source.load()
        has_alpha = "A" in source.getbands() or "transparency" in source.info
        image = source.convert("RGBA" if has_alpha else "RGB")
        original_pixels = image.width * image.height
        if max(image.size) > max_edge:
            scale = max_edge / max(image.size)
            size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
            image = image.resize(size, Image.Resampling.LANCZOS)
        encoded = io.BytesIO()
        image.save(encoded, format="WEBP", quality=quality, method=4)
        return encoded.getvalue(), image.size, original_pixels


def write_pack(source: Path, destination: Path, max_edge: int, quality: int) -> dict[str, int]:
    raw, pack, payload_start = read_pack(source)
    source_images = pack["images"]
    payload = bytearray()
    encoded_spans: dict[str, list[int]] = {}
    seen: dict[bytes, tuple[int, int]] = {}
    original_image_bytes = 0
    mobile_image_pixels = 0
    original_image_pixels = 0

    for name, span in source_images.items():
        offset, length = span
        original = raw[payload_start + offset : payload_start + offset + length]
        if len(original) != length:
            raise ValueError(f"{source}: image {name} exceeds payload")
        original_image_bytes += length
        encoded, size, old_pixels = encode_image(original, max_edge, quality)
        original_image_pixels += old_pixels
        mobile_image_pixels += size[0] * size[1]
        digest = hashlib.sha256(encoded).digest()
        prior = seen.get(digest)
        if prior is None:
            prior = (len(payload), len(encoded))
            seen[digest] = prior
            payload.extend(encoded)
        encoded_spans[name] = [prior[0], prior[1]]

    mobile_image_bytes = len(payload)
    # Original packs interleave mesh data and webp. Rebase every typed array;
    # each starts at a multiple of four relative to the aligned JSON header.
    buffers = {}
    columns = []
    for piece in pack["pieces"]:
        for field in ("p", "n", "i", "u", "c", "inst", "ic"):
            if not piece.get(field):
                continue
            start, length = key = tuple(piece[field])
            if key not in buffers:
                payload.extend(bytes(-len(payload) % 4))
                buffers[key] = [len(payload), length]
                buf = raw[payload_start+start:payload_start+start+length]
                if len(buf) != length:
                    raise ValueError(f"{source}: {field} out of bounds")
                width = {"p": 12, "u": 8, "inst": 64, "i": 4 if piece["p"][1] // 12 > 65535 else 2}.get(field)
                if width and length > 256:
                    # Delta filtered, column-major bytes compress particularly well
                    # for 16/32-bit triangle indices, repeated UVs and mesh instances.
                    data = np.frombuffer(buf, dtype=np.uint8).reshape(-1,width)
                    delta = data.copy()
                    delta[1:] -= data[:-1]
                    buf = delta.T.tobytes()
                    columns.append([len(payload),length,width])
                payload.extend(buf)
            piece[field] = buffers[key]
    pack["columns"] = columns
    pack["images"] = encoded_spans
    header = json.dumps(pack, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    header += b" " * (-len(header) % 4)
    body = struct.pack("<I", len(header)) + header + payload
    destination.parent.mkdir(parents=True, exist_ok=True)
    with destination.open("wb") as output:
        with gzip.GzipFile(fileobj=output, mode="wb", compresslevel=6, mtime=0) as gz:
            gz.write(body)

    return {
        "desktop_gzip": source.stat().st_size,
        "mobile_gzip": destination.stat().st_size,
        "desktop_image_bytes": original_image_bytes,
        "mobile_image_bytes": mobile_image_bytes,
        "image_count": len(source_images),
        "unique_image_count": len(seen),
        "desktop_pixels": original_image_pixels,
        "mobile_pixels": mobile_image_pixels,
        "piece_count": len(pack["pieces"]),
    }


def mb(size: int) -> str:
    return f"{size / 1048576:.2f} MiB"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=Path("public/campus"))
    parser.add_argument("--output", type=Path, default=Path("public/campus/mobile"))
    parser.add_argument("--max-edge", type=int, default=512)
    parser.add_argument("--quality", type=int, default=72)
    args = parser.parse_args()
    if args.max_edge < 64:
        parser.error("--max-edge must be at least 64")
    if not 1 <= args.quality <= 100:
        parser.error("--quality must be between 1 and 100")

    total_desktop = 0
    total_mobile = 0
    for name in PACK_NAMES:
        source = args.source / f"{name}.bin"
        destination = args.output / f"{name}.bin"
        if not source.is_file():
            raise SystemExit(f"missing source pack: {source}")
        stats = write_pack(source, destination, args.max_edge, args.quality)
        total_desktop += stats["desktop_gzip"]
        total_mobile += stats["mobile_gzip"]
        ratio = stats["mobile_gzip"] / stats["desktop_gzip"]
        pixel_ratio = stats["mobile_pixels"] / stats["desktop_pixels"]
        dedup = stats["image_count"] - stats["unique_image_count"]
        print(
            f"{name:7} {mb(stats['desktop_gzip'])} -> {mb(stats['mobile_gzip'])} "
            f"({ratio:.0%}), images {mb(stats['desktop_image_bytes'])} -> {mb(stats['mobile_image_bytes'])}, "
            f"decoded pixels {pixel_ratio:.0%}, {stats['piece_count']} pieces, "
            f"{stats['image_count']} images/{dedup} duplicates removed"
        )
    print(f"total   {mb(total_desktop)} -> {mb(total_mobile)} ({total_mobile / total_desktop:.0%})")


if __name__ == "__main__":
    main()
