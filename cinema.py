"""Native volume rendering and bounded workstation frame streams."""
import ctypes as ct
import itertools
import os
import json
import secrets
import shutil
import struct
import subprocess
import tempfile
import threading
import time
import weakref
import zipfile
import zlib
from pathlib import Path
import numpy as np
import volume_source
import library_store as lib


DTYPE_CODES = {
    np.dtype('f4'): 0,
    np.dtype('i1'): 1,
    np.dtype('u1'): 2,
    np.dtype('i2'): 3,
    np.dtype('u2'): 4,
}


def cpu_threads():
    env = os.getenv('TOMOSPACE_THREADS')
    if env and env.isdecimal() and int(env) > 0:
        return min(int(env), 64)
    try:
        avail = len(os.sched_getaffinity(0))
    except AttributeError:
        avail = os.cpu_count() or 4
    return max(1, min(avail, 16))


class Params(ct.Structure):
    _fields_ = [
        ('w', ct.c_int), ('h', ct.c_int), ('n', ct.c_int * 3), ('mode', ct.c_int), ('dtype', ct.c_int),
        ('m', ct.c_float * 9),
    ] + [(k, ct.c_float) for k in ('low', 'high', 'opacity', 'invert', 'base', 'scale')]


def backend(name):
    try:
        so = ct.CDLL(str(Path(__file__).with_name('ray_' + name + '.so')))
        fn = so.project
        fn.argtypes = [ct.c_void_p, ct.POINTER(Params), ct.c_void_p, ct.c_uint64, ct.c_int]
        fn.restype = ct.c_int
        rel = getattr(so, 'release', None)
        if rel is not None:
            rel.argtypes = [ct.c_int]
            rel.restype = None
        return fn, rel
    except (OSError, AttributeError):
        return None, None


def mapped(f):
    from remote import layout
    f.seek(0)
    shape, dtype, start, perm = layout(f)
    return np.memmap(f, dtype=dtype, mode='r', shape=shape, offset=start).transpose(perm)


def limits(a):
    values = a[::max(1, len(a) // 16), ::max(1, a.shape[1] // 128), ::max(1, a.shape[2] // 128)].astype('f8')
    values = values[np.isfinite(values)]
    lo, hi = np.percentile(values, [.1, 99.9]) if len(values) else (0., 1.)
    if hi <= lo:
        lo, hi = lo - .5, hi + .5
    return float(lo), float(hi)


_serial = itertools.count(1)
_gpu_lock = threading.Lock()
_rays_refs = weakref.WeakSet()
_reaper_started = False
_reaper_lock = threading.Lock()


def _run_reaper():
    while True:
        time.sleep(15.0)
        now = time.monotonic()
        for r in list(_rays_refs):
            if r.idle_seconds > 0 and r.data is not None and (now - r.last_used) >= r.idle_seconds:
                r.release()


def _ensure_reaper():
    global _reaper_started
    with _reaper_lock:
        if not _reaper_started:
            _reaper_started = True
            threading.Thread(target=_run_reaper, daemon=True).start()


class Rays:
    def __init__(self, idle_seconds=None):
        self.lock = threading.Lock()
        self.cpu, self.cpu_release = backend('cpu')
        self.cuda, self.cuda_release = backend('cuda')
        self.key = None
        self.data = None
        self.dtype_code = 0
        self.serial = 0
        self.last_used = 0.0
        self._active_device = -1
        if idle_seconds is None:
            env = os.getenv('TOMOSPACE_IDLE_RELEASE', '90')
            try:
                idle_seconds = float(env)
            except ValueError:
                idle_seconds = 90.0
        self.idle_seconds = max(0.0, float(idle_seconds))
        if self.idle_seconds > 0:
            _rays_refs.add(self)
            _ensure_reaper()

    def release(self):
        with self.lock:
            had = self.data is not None or self._active_device >= 0
            self.key = None
            self.data = None
            self.dtype_code = 0
            dev = self._active_device
            self._active_device = -1
            if dev >= 0 and self.cuda_release is not None:
                with _gpu_lock:
                    self.cuda_release(dev)
            return had

    def frame(self, f, key, spec):
        w, h = int(spec['w']), int(spec['h'])
        matrix = np.asarray(spec['camera'], dtype='f4')
        options = np.asarray(spec['window'], dtype='f4')
        if (not 1 <= w <= 4096 or not 1 <= h <= 4096 or w * h > 4194304 or matrix.shape != (3, 3)
                or options.shape != (4,) or not np.isfinite(matrix).all() or not np.isfinite(options).all()
                or np.abs(matrix).max() > 1e6):
            raise ValueError('Invalid camera or image dimensions')
        lo, hi, opacity, invert = options
        if not (0 <= lo <= hi <= 255 and 0 <= opacity <= 100 and invert in (0, 1)):
            raise ValueError('Invalid window')
        mode = ['volume', 'max', 'min'].index(spec.get('method', 'volume'))
        with self.lock:
            if key != self.key:
                a = mapped(f)
                if a.size > 2**31 or max(a.shape) > 16384:
                    raise ValueError('Native 3D limit: 2 Gvoxels, axis 16384')
                self.key = None
                self.data = None
                self.range = limits(a)
                # Keep native precision when supported to avoid 2-4x RAM/VRAM bloat.
                native = a.dtype.isnative and a.dtype in DTYPE_CODES
                if native and (self.cuda or self.cpu):
                    self.data = np.ascontiguousarray(a)
                    self.dtype_code = DTYPE_CODES[self.data.dtype]
                else:
                    self.data = np.ascontiguousarray(a, dtype='f4')
                    self.dtype_code = 0
                self.serial = next(_serial)
                self.key = key
            self.last_used = time.monotonic()
            a = self.data
            grid = a.shape[::-1]
            if max(abs(matrix[:, 2]) * grid) > 65536:
                raise ValueError('Invalid ray depth')
            low, high = self.range
            p = Params(w, h, (ct.c_int * 3)(*grid), mode, self.dtype_code, (ct.c_float * 9)(*matrix.ravel()),
                       lo, hi, (opacity / 100) ** 2, invert, low, 255 / (high - low))
            out = np.empty((h, w), 'u1')
            device = os.getenv('TOMOSPACE_GPU', '0')
            status = -1
            if self.cuda and device.isdecimal():
                dev_id = int(device)
                with _gpu_lock:
                    status = self.cuda(a.ctypes.data, ct.byref(p), out.ctypes.data, self.serial, dev_id)
                if status == 0:
                    self._active_device = dev_id
                label = 'CUDA ' + device
            if status and self.cpu:
                status = self.cpu(a.ctypes.data, ct.byref(p), out.ctypes.data, self.serial, cpu_threads())
                label = 'CPU'
            if status:
                label = 'NumPy'
                self.fallback(a, p, matrix, out)
            return dict(w=w, h=h, grid=grid, renderer=label), out.tobytes()

    @staticmethod
    def fallback(a, p, m, out):
        grid = a.shape[::-1]
        steps = max(1, int(np.ceil(max(abs(m[:, 2]) * grid))))
        for start in range(0, p.h, 96):
            end = min(start + 96, p.h)
            y, x = np.ogrid[start:end, :p.w]
            base = [(.5 + u * ((x + .5) / p.w - .5) + v * ((y + .5) / p.h - .5)).astype('f4') for u, v, _ in m]
            alpha = np.zeros((end - start, p.w), 'f4')
            light = np.zeros_like(alpha)
            for j in range(steps):
                coords = [b + row[2] * (.5 - (j + .5) / steps) for b, row in zip(base, m)]
                ok = alpha < .995
                for q in coords:
                    ok &= (q >= 0) & (q < 1)
                if not ok.any():
                    continue
                xyz = [np.clip(q[ok] * n - .5, 0, n - 1) for q, n in zip(coords, grid)]
                ijk = [q.astype('i4') for q in xyz]
                val = np.zeros_like(xyz[0])
                for mask in range(8):
                    weight = 1.
                    index = []
                    for k, (q, i, n) in enumerate(zip(xyz, ijk, grid)):
                        right = (mask >> k) & 1
                        weight = weight * ((q - i) if right else 1 - (q - i))
                        index.append(np.minimum(i + right, n - 1))
                    val += weight * a[tuple(index[::-1])]
                val = np.clip((val - p.base) * p.scale, 0, 255)
                if p.mode:
                    light[ok] = np.maximum(light[ok], val / 255 if p.mode == 1 else 1 - val / 255)
                else:
                    inc = np.where((val >= p.low) & (val <= p.high),
                                   p.opacity * (1 - alpha[ok]) * (1 - .92 * (val - p.low) / max(1, p.high - p.low)), 0)
                    light[ok] += inc * (1 - .62 * (j + .5) / steps)
                    alpha[ok] += inc
            if p.mode == 2:
                light = 1 - light
            out[start:end] = np.rint(255 * (1 - light if p.invert else light)).clip(0, 255)


def send_frames(handler, spec):
    server = handler.server
    positions = spec['positions']
    if (not isinstance(positions, list) or not 1 <= len(positions) <= 16 or
            not all(type(x) == int and x >= 0 for x in positions) or
            spec['axis'] not in ('XY', 'XZ', 'YZ') or spec['quality'] not in ('display', 'float')):
        raise ValueError('Invalid slice run')
    request = dict(index=spec['index'], stamp=spec.get('stamp'), axis=spec['axis'], radius=0, quality=spec['quality'])
    chunked = getattr(handler, 'protocol_version', 'HTTP/1.0') == 'HTTP/1.1' and getattr(handler, 'request_version', 'HTTP/1.0') == 'HTTP/1.1'
    started = False
    try:
        for pos in positions:
            (meta, data), _ = server.stream.read(server, dict(request, pos=pos))
            if not started:
                handler.send_response(200)
                handler.send_header('Content-Type', 'application/octet-stream')
                handler.send_header('Cache-Control', 'no-store')
                if chunked:
                    handler.send_header('Transfer-Encoding', 'chunked')
                else:
                    handler.send_header('Connection', 'close')
                    handler.close_connection = True
                handler.end_headers()
                started = True
            header = json.dumps(meta).encode()
            prefix = struct.pack('<II', len(header), len(data)) + header
            if chunked:
                total = len(prefix) + len(data)
                handler.wfile.write(f'{total:x}\r\n'.encode('ascii'))
                handler.wfile.write(prefix)
                handler.wfile.write(data)
                handler.wfile.write(b'\r\n')
                handler.wfile.flush()
            else:
                handler.wfile.write(prefix)
                handler.wfile.write(data)
        if started and chunked:
            handler.wfile.write(b'0\r\n\r\n')
            handler.wfile.flush()
    except Exception:
        if not started:
            raise
        handler.close_connection = True


def png(gray):
    def chunk(tag, payload):
        return struct.pack('>I', len(payload)) + tag + payload + struct.pack('>I', zlib.crc32(tag + payload))
    h, w = gray.shape
    raw = np.pad(gray, ((0, 0), (1, 0))).tobytes()
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 0, 0, 0, 0)) +
            chunk(b'IDAT', zlib.compress(raw, 2)) + chunk(b'IEND', b''))


def tone(data, spec):
    black, white, gamma, bright, invert = spec['tone']
    if not 0 < gamma <= 100 or white <= black:
        raise ValueError('Invalid display window')
    f = np.clip((data - black) / (white - black), 0, 1) ** (1 / gamma)
    gray = 255 * (1 - f if invert else f) + bright
    return np.rint(np.nan_to_num(gray)).clip(0, 255).astype('u1')


class Movies:
    def __init__(self):
        self.lock = threading.Lock()
        self.jobs = {}

    def request(self, server, app, root, body):
        with self.lock:
            if body.get('action') in ('status', 'cancel'):
                job = self.jobs[body['id']]
                if job['root'] != root:
                    raise ValueError('Project changed')
                if body['action'] == 'cancel':
                    job['cancel'].set()
                return dict(job['status'])
            if any(j['status']['state'] == 'Running' for j in self.jobs.values()):
                raise ValueError('A movie is already rendering')
            kind = body['format']
            if kind not in ('mp4', 'mkv', 'zip'):
                raise ValueError('Unknown movie format')
            if kind != 'zip' and not shutil.which('ffmpeg'):
                raise ValueError('Install FFmpeg or select PNG ZIP')
            axis = body['axis']
            if axis not in ('XY', 'XZ', 'YZ', 'projection'):
                raise ValueError('Unknown axis')
            if not 1 <= body['fps'] <= 60:
                raise ValueError('Invalid FPS')
            with volume_source.open_volume(server, body['index']) as (f, info, version):
                if body.get('stamp') and body['stamp'] != lib.stamp(info):
                    raise ValueError('Source changed')
                a = mapped(f)
                n = a.shape[['XY', 'XZ', 'YZ'].index(axis)] if axis != 'projection' else 360
                first, last = body['first'], body['last']
                if not (type(first) == type(last) == int and 0 <= first <= last < n):
                    raise ValueError('Invalid movie range')
                if not np.isfinite(np.asarray(body['tone'], dtype=float)).all() or len(body['tone']) != 5:
                    raise ValueError('Invalid tone')
                base = Path(f.name).stem[:40]
            folder = app.feature_folder('Movie', root)
            uid = secrets.token_hex(10)
            target = folder / (base + '-' + axis + '-' + uid + '.' + kind)
            positions = list(range(first, last + 1))
            if body.get('reverse'):
                positions.reverse()
            if body.get('bounce'):
                positions += positions[-2:0:-1]
            status = dict(id=uid, state='Running', done=0, total=len(positions))
            if len(self.jobs) >= 32:
                self.jobs.pop(next(iter(self.jobs)))
            job = self.jobs[uid] = dict(status=status, root=root, cancel=threading.Event())
            threading.Thread(target=self.run, args=(server, job, body, version, positions, target), daemon=True).start()
            return dict(status)

    @staticmethod
    def run(server, job, spec, version, positions, target):
        status = job['status']
        encoder = archive = None
        try:
            with tempfile.TemporaryDirectory(dir=target.parent, prefix='.movie-') as temp:
                path = Path(temp) / target.name
                log = Path(temp) / 'encode.log'
                try:
                    for count, pos in enumerate(positions):
                        if job['cancel'].is_set():
                            raise InterruptedError()
                        axis = spec['axis']
                        request = dict(index=spec['index'], axis=axis, quality='display', pos=pos, radius=0, stamp=spec.get('stamp'))
                        if axis == 'projection':
                            ray = spec['ray']
                            camera = np.asarray(ray['camera'], dtype='f8')
                            dims = np.asarray(ray['dims'], dtype='f8')
                            if dims.shape != (3,) or min(dims) <= 0:
                                raise ValueError('Invalid camera')
                            angle = np.deg2rad(pos)
                            c, s = np.cos(angle), np.sin(angle)
                            rotation = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
                            camera = (rotation @ (dims[:, None] * camera)) / dims[:, None]
                            request.update(camera=camera.tolist(), window=ray['window'], w=ray['w'], h=ray['h'], method=ray['method'])
                        elif spec.get('level') is not None and spec.get('original'):
                            request['quality'] = 'float'
                        (meta, raw), _ = server.stream.read(server, request)
                        if meta['version'] != version:
                            raise ValueError('Source changed during export')
                        w, h = meta['w'], meta['h']
                        fp = request['quality'] == 'float'
                        values = np.frombuffer(raw, '<f4' if fp else 'u1').reshape(h, w).astype('f4')
                        if axis != 'projection':
                            values = values[::-1]
                            if spec.get('level') is not None:
                                low, gain = spec['level']
                                if not fp:
                                    values = values * ((meta['high'] - meta['low']) / 255) + meta['low']
                                values = (values - low) * gain
                        image = tone(values, spec)
                        if spec['format'] == 'zip':
                            if not archive:
                                archive = zipfile.ZipFile(path, 'x', allowZip64=True)
                            archive.writestr(f'{count:06d}-{pos}.png', png(image))
                        else:
                            if encoder is None:
                                codec = (['-c:v', 'ffv1', '-pix_fmt', 'gray'] if spec['format'] == 'mkv' else
                                         ['-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', '-c:v', 'libx264', '-preset', 'fast', '-crf', '15', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'])
                                with log.open('wb') as errors:
                                    encoder = subprocess.Popen(['ffmpeg', '-nostdin', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'gray',
                                        '-s', f'{w}x{h}', '-r', str(spec['fps']), '-i', 'pipe:0', *codec, '-threads', str(min(4, cpu_threads())), str(path)],
                                        stdin=subprocess.PIPE, stderr=errors, stdout=subprocess.DEVNULL)
                            encoder.stdin.write(image.tobytes())
                        status['done'] = count + 1
                    if encoder:
                        encoder.stdin.close()
                        if encoder.wait(timeout=120):
                            raise ValueError(log.read_text(errors='replace')[-240:])
                    if archive:
                        archive.close()
                    if job['cancel'].is_set():
                        raise InterruptedError()
                    os.link(path, target)
                    status.update(state='Saved', path=str(target))
                finally:
                    if archive:
                        archive.close()
                    if encoder and encoder.poll() is None:
                        encoder.kill()
                        encoder.wait()
        except InterruptedError:
            status.update(state='Cancelled')
        except Exception as exc:
            status.update(state='Failed', error=str(exc))
