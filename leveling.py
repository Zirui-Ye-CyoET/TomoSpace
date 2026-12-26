"""Rigid lamella views. Coordinates are XYZ voxel centres, arrays are ZYX."""
import base64
from concurrent.futures import ThreadPoolExecutor
import ctypes as ct
import json
import re
import math
from pathlib import Path
import secrets
import shutil
import struct
import threading

import numpy as np

import cinema
import library_store as lib
from remote import layout
from volume_source import open_volume

JOBS = threading.BoundedSemaphore(2)

_SAMPLE_PLANE = None
try:
    _so = ct.CDLL(str(Path(__file__).with_name('ray_cpu.so')))
    _fn = getattr(_so, 'sample_plane', None)
    if _fn is not None:
        _fn.argtypes = [
            ct.c_void_p, ct.c_int, ct.POINTER(ct.c_int), ct.POINTER(ct.c_int64), ct.POINTER(ct.c_double),
            ct.c_int, ct.c_int, ct.c_int, ct.c_int, ct.c_double,
            ct.c_void_p, ct.c_void_p, ct.c_int,
        ]
        _fn.restype = ct.c_int
        _SAMPLE_PLANE = _fn
except OSError:
    _SAMPLE_PLANE = None


def _regular_axis(arr, axis_len):
    if axis_len <= 0:
        return None
    flat = np.asarray(arr).ravel()
    if flat.size != axis_len or not np.issubdtype(flat.dtype, np.integer):
        return None
    start = int(flat[0])
    if axis_len == 1 or (int(flat[-1]) == start + axis_len - 1 and np.array_equal(flat, np.arange(start, start + axis_len))):
        return start
    return None


def grid(dims, angles, band=None, margin=15):
    # z = a*x + b*y + c in the input. Rows are the working basis.
    if len(angles) != 2 or not all(abs(v) <= 75 for v in angles):
        raise ValueError("Set each slope between -75 and 75 degrees")
    a, b = np.tan(np.radians(angles))
    x, z = np.array([1., 0., a]), np.array([-a, -b, 1.])
    x /= np.linalg.norm(x)
    z /= np.linalg.norm(z)
    rot = np.array([x, np.cross(z, x), z])
    center = (np.array(dims) - 1) / 2
    size = np.ceil(abs(rot) @ (2 * center) - 1e-10).astype(int) + 1
    offset = (size - 1) / 2
    if band is not None:
        lo, hi = band  # distances along normal from original centre
        if not -offset[2] - 1 <= lo < hi <= offset[2] + 1 or not 0 <= margin <= 100:
            raise ValueError("Check Z limits or reset the crop")
        pad = (hi - lo + 1) * margin / 100
        first = max(0, math.floor(offset[2] + lo - pad))
        last = min(size[2] - 1, math.ceil(offset[2] + hi + pad))
        offset[2] -= first
        size[2] = last - first + 1
    m = np.eye(4)
    m[:3, :3] = rot
    m[:3, 3] = offset - rot @ center
    return dict(shape=size.tolist(), forward=m.tolist(), inverse=np.linalg.inv(m).tolist())


def estimate(v):
    # Robust local texture profiles, sampled on a regular grid of tiles.
    nz, ny, nx = v.shape
    if min(v.shape) < 12:
        raise ValueError("Too few slices for Auto Level")
    step = max(1, nz // 384)
    rows = []
    for ys in np.array_split(np.arange(ny), 8):
        for xs in np.array_split(np.arange(nx), 8):
            tile = v[::step, ys[0]:ys[-1] + 1:max(1, len(ys) // 14),
                     xs[0]:xs[-1] + 1:max(1, len(xs) // 14)].astype(float)
            profile = np.nanstd(tile, axis=(1, 2))
            if not np.isfinite(profile).all():
                continue
            # A uniform but contrast-defined sheet may have little internal texture.
            if profile.max() < 1e-12:
                means = tile.mean(axis=(1, 2))
                profile = np.abs(means - (means[0] + means[-1]) / 2)
            profile = np.convolve(np.pad(profile, 1, mode='edge'), [.25, .5, .25], 'valid')
            low, high = np.percentile(profile, [10, 95])
            if not high > low * 1.12 + 1e-12:
                continue
            w = np.clip((profile - low) / (high - low) - .35, 0, .65)
            if w.sum() < 1:
                continue
            l, mid, h = np.interp([.025, .5, .975], np.cumsum(w) / w.sum(), np.arange(len(w)) + .5) * step
            rows.append([xs.mean(), ys.mean(), 1, mid, l, h])
    if len(rows) < 12:
        raise ValueError("Low confidence. Draw XZ and YZ slopes manually.")
    p = np.array(rows)
    keep = np.ones(len(p), bool)
    for _ in range(5):
        if keep.sum() < 10 or np.linalg.matrix_rank(p[keep, :3]) < 3:
            raise ValueError("Insufficient coverage. Set slopes manually.")
        coef = np.linalg.lstsq(p[keep, :3], p[keep, 3], rcond=None)[0]
        err = abs(p[:, 3] - p[:, :3] @ coef)
        keep = err <= max(2 * step, 3 * np.median(err[keep]))
    a, b, _ = coef
    angles = np.degrees(np.arctan([a, b])).tolist()
    normal = np.array([-a, -b, 1.])
    normal /= np.linalg.norm(normal)
    center = (np.array(v.shape[::-1]) - 1) / 2
    bounds = [(p[keep][:, [0, 1, k]] - center) @ normal for k in (4, 5)]
    band = [float(np.percentile(bounds[0], 2)), float(np.percentile(bounds[1], 98))]
    confidence = 'High' if keep.sum() >= 45 and np.median(err) < max(2 * step, .04 * nz) else 'Low'
    return dict(angles=angles, band=band, confidence=confidence, tiles=int(keep.sum()))


def sample(v, inv, coords):
    """Trilinear inverse mapping. Uses C++/OpenMP fast path when available."""
    if (_SAMPLE_PLANE is not None and len(coords) == 3 and np.ndim(coords[2]) == 0
            and v.dtype.isnative and v.dtype in cinema.DTYPE_CODES):
        cx, cy = np.asarray(coords[0]), np.asarray(coords[1])
        if cx.ndim == 2 and cy.ndim == 2 and cx.shape[0] == 1 and cy.shape[1] == 1:
            w, h = cx.shape[1], cy.shape[0]
            x0, y0 = _regular_axis(cx, w), _regular_axis(cy, h)
            item = v.dtype.itemsize
            if x0 is not None and y0 is not None and all(s % item == 0 for s in v.strides):
                n_xyz = (ct.c_int * 3)(v.shape[2], v.shape[1], v.shape[0])
                s_xyz = (ct.c_int64 * 3)(v.strides[2] // item, v.strides[1] // item, v.strides[0] // item)
                inv_arr = np.asarray(inv, dtype=np.float64)[:3, :4]
                inv_flat = np.ascontiguousarray(inv_arr).ravel()
                out = np.empty((h, w), dtype=np.float32)
                valid_u8 = np.empty((h, w), dtype=np.uint8)
                status = _SAMPLE_PLANE(
                    v.ctypes.data, cinema.DTYPE_CODES[v.dtype], n_xyz, s_xyz,
                    inv_flat.ctypes.data_as(ct.POINTER(ct.c_double)),
                    w, h, x0, y0, float(coords[2]),
                    out.ctypes.data, valid_u8.ctypes.data, cinema.cpu_threads(),
                )
                if status == 0:
                    return out, valid_u8.astype(bool, copy=False)
    valid = True
    axes = []
    for row, n in zip(inv, v.shape[::-1]):
        u = sum(k * d for k, d in zip(row, coords)) + row[3]
        valid = valid & (u >= -1e-7) & (u <= n - 1 + 1e-7)
        u = np.clip(u, 0, n - 1)
        i = u.astype(np.int32)
        axes.append(((i, 1 - (u - i)), (np.minimum(i + 1, n - 1), u - i)))
    out = np.zeros(np.shape(valid), np.float32)
    for x, wx in axes[0]:
        for y, wy in axes[1]:
            for z, wz in axes[2]:
                out += v[z, y, x] * (wx * wy * wz)
    out[~valid] = 0
    return out, valid


def preview(v, g, pos, zoom=1):
    size = g['shape']
    if pos is None:
        pos = [(n - 1) / 2 for n in size]
    if len(pos) != 3 or any(not 0 <= x <= n - 1 for x, n in zip(pos, size)):
        raise ValueError("Slice outside working volume")
    if not 1 <= zoom <= 8:
        raise ValueError("Invalid zoom")
    spans = [(n - 1) / zoom for n in size]
    starts = [max(0, min(n - 1 - d, p - d / 2)) for p, n, d in zip(pos, size, spans)]
    frames = []
    for i, j, k in [(0, 1, 2), (0, 2, 1), (1, 2, 0)]:
        w, h = min(math.ceil(spans[i]) + 1, 768), min(math.ceil(spans[j]) + 1, 768)
        coords = list(pos)
        coords[i] = np.linspace(starts[i], starts[i] + spans[i], w)[None, :]
        coords[j] = np.linspace(starts[j] + spans[j], starts[j], h)[:, None]
        im, valid = sample(v, g['inverse'], coords)
        data = im[valid & np.isfinite(im)]
        if data.size:
            l, r = np.percentile(data[::max(1, data.size // 30000)], [.5, 99.5])
            im = np.clip((im - l) * 255 / max(float(r - l), 1e-12), 0, 255)
        im[~valid] = 0
        frames.append([w, h, base64.b64encode(im.astype('u1').tobytes()).decode()])
    return dict(**g, pos=pos, frames=frames, starts=starts, spans=spans)


def generate(v, g, root, source, meta):
    x, y, z = g['shape']
    count = x * y * z
    preserve = bool(meta.get('settings', {}).get('preserveDtype'))
    out_mode, out_dtype = 2, np.dtype('<f4')
    if preserve and v.dtype.kind in ('i', 'u') and v.dtype.itemsize in (1, 2):
        mode_map = {np.dtype('i1'): (0, np.dtype('<i1')), np.dtype('i2'): (1, np.dtype('<i2')), np.dtype('u2'): (6, np.dtype('<u2'))}
        if v.dtype.newbyteorder('=') in mode_map:
            out_mode, out_dtype = mode_map[v.dtype.newbyteorder('=')]
    if count * out_dtype.itemsize + 64 * 1024**2 > shutil.disk_usage(root).free:
        raise ValueError("Insufficient free disk space")
    folder = lib.safe_dir(lib.safe_dir(root, 'Volume'), 'Derived')
    base = source.stem[:48]
    idx = 1
    while (folder / f"{base}_leveled{idx}.mrc").exists() or (folder / f"{base}_leveled{idx}.transform.json").exists():
        idx += 1
    stem = f"{base}_leveled{idx}" 
    out = folder / (stem + '.mrc')
    side = out.with_suffix('.transform.json')
    header = bytearray(1024)
    struct.pack_into('<4i', header, 0, x, y, z, out_mode)
    struct.pack_into('<3i6f3i', header, 28, x, y, z, *(s * n for s, n in zip(meta['spacing'], (x, y, z))), 90, 90, 90, 1, 2, 3)
    struct.pack_into('<i', header, 88, 1)
    header[208:216] = b'MAP DA\0\0'
    lo, hi, total, sq = math.inf, -math.inf, 0., 0.
    created = []
    xs = np.arange(x)[None, :]
    tile_h = 256 if _SAMPLE_PLANE is not None else 128
    try:
        with out.open('xb') as f, ThreadPoolExecutor(max_workers=1) as writer:
            created.append(out)
            f.write(header)
            pending = None
            for k in range(z):
                for j in range(0, y, tile_h):
                    tile, _ = sample(v, g['inverse'], [xs, np.arange(j, min(y, j + tile_h))[:, None], k])
                    if not np.isfinite(tile).all():
                        raise ValueError("Non-finite input density")
                    if out_mode != 2:
                        info = np.iinfo(out_dtype)
                        tile = np.clip(np.rint(tile), info.min, info.max).astype(out_dtype)
                    lo, hi = min(lo, float(tile.min())), max(hi, float(tile.max()))
                    total += tile.sum(dtype=float)
                    sq += np.square(tile, dtype=float).sum()
                    payload = tile.astype(out_dtype, copy=False).tobytes()
                    if pending is not None:
                        pending.result()
                    pending = writer.submit(f.write, payload)
            if pending is not None:
                pending.result()
            mean = total / count
            struct.pack_into('<3f', header, 76, lo, hi, mean)
            struct.pack_into('<f', header, 216, math.sqrt(max(0, sq / count - mean**2)))
            f.seek(0)
            f.write(header)
        if lib.identity(source.stat()) != meta['version']:
            raise ValueError("Input changed during export")
        with side.open('x', encoding='utf8') as f:
            created.append(side)
            json.dump(dict(**meta, **g, source=str(source), output=out.name, outputVersion=lib.identity(out.stat()),
                           convention='XYZ zero-based voxel centers, column vectors, forward: source to output'), f, indent=2)
    except Exception:
        for file in created:
            file.unlink(missing_ok=True)
        raise
    return dict(path=str(out), transform=str(side))


def resolve_variant(server, root, body):
    # Only bind a verified sibling of the transform inside this project's output.
    source = lib.input_path(server, body['index'])
    folder = root / 'Volume' / 'Derived'
    name = body['name']
    if not isinstance(name, str) or '/' in name or '\\' in name or not re.search(r'_leveled\d*\.mrc$', name):
        raise ValueError('Invalid derived volume name')
    out = folder / name
    side = out.with_suffix('.transform.json')
    if any(p.resolve() != p or not p.is_file() for p in (out, side)) or side.stat().st_size > 131072:
        raise ValueError('Derived MRC or its transform is missing from Volume/Derived')
    meta = json.loads(side.read_text(encoding='utf8'))
    if meta['source'] != str(source) or meta['version'] != lib.identity(source.stat()) or meta['output'] != name:
        raise ValueError('Original file or calibration changed. Generate a new version.')
    if meta.get('outputVersion', lib.identity(out.stat())) != lib.identity(out.stat()):
        raise ValueError('Derived file changed. Generate a new version.')
    with source.open('rb') as f:
        shape, _, _, perm = layout(f)
        dims = [shape[i] for i in perm][::-1]
    s = meta['settings']
    g = grid(dims, s['angles'], s.get('band'), s['margin'])
    if dims != meta['originalShape'] or meta['shape'] != g['shape'] or any(not np.allclose(meta[k], g[k], atol=1e-8, rtol=0) for k in ('forward', 'inverse')):
        raise ValueError('Inconsistent coordinate transform')
    with out.open('rb') as f:
        hdr = f.read(16)
        gx, gy, gz, mode = struct.unpack('<4i', hdr)
        bps = {0: 1, 1: 2, 2: 4, 6: 2}.get(mode, 4)
        if [gx, gy, gz] != g['shape'] or out.stat().st_size != 1024 + bps * math.prod(g['shape']):
            raise ValueError('Derived grid mismatch')
    with server.input_lock:
        if out not in server.inputs:
            server.inputs += (out,)
        return dict(index=server.inputs.index(out), label=str(out), originalShape=dims, **g)


def handle(server, root, body):
    if body.get('action') == 'resolve':
        return resolve_variant(server, root, body)
    index = body['index']
    with JOBS, open_volume(server, index) as (f, info, version):
        shape, dtype, start, perm = layout(f)
        v = np.memmap(f, mode='r', shape=shape, offset=start, dtype=dtype).transpose(perm)
        dims = list(v.shape[::-1])
        if dims != body['dims'] or max(dims) > 16384 or min(dims) < 2:
            raise ValueError("Open the original 3D input grid before leveling")
        if body.get('version') and body['version'] != version:
            raise ValueError("Source changed. Reload the tomogram.")
        spacing = body['spacing']
        if len(spacing) != 3 or not all(0 < s < 1e6 for s in spacing) or max(spacing) > min(spacing) * 1.0001:
            raise ValueError("Set a valid isotropic pixel size before leveling")
        if body['action'] == 'auto':
            return dict(**estimate(v), version=version)
        g = grid(dims, body['angles'], body.get('band'), body['margin'])
        if body['action'] == 'generate':
            if not body.get('version'):
                raise ValueError('Preview the original volume first')
            meta = dict(version=version, spacing=spacing, originalShape=dims, settings=body,
                        interpolation='trilinear', padding=0)
            return generate(v, g, root, lib.input_path(server, index), meta)
        return dict(**preview(v, g, body.get('pos'), body.get('zoom', 1)), version=version)
