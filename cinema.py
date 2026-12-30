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
    allocated = os.getenv("SLURM_CPUS_PER_TASK", "")
    return max(1, min(avail, int(allocated) if allocated.isdecimal() else avail, 16))


class Params(ct.Structure):
    _fields_ = [
        ('w', ct.c_int), ('h', ct.c_int), ('n', ct.c_int * 3), ('mode', ct.c_int), ('dtype', ct.c_int),
        ('m', ct.c_float * 9),
    ] + [(k, ct.c_float) for k in ('low', 'high', 'opacity', 'invert', 'base', 'scale')] + [
        ('orig', ct.c_float * 3), ('bmin', ct.c_float * 3), ('bmax', ct.c_float * 3),
        ('weight', ct.c_float), ('preview', ct.c_int), ('style', ct.c_float * 12),
    ]


def backend(name):
    try:
        so = ct.CDLL(str(Path(__file__).with_name('ray_' + name + '.so')))
        fn = so.project98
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
        self.cuda, self.cuda_release = backend('cuda') if os.getenv('TOMOSPACE_GPU','0').isdecimal() else (None, None)
        self.key = None
        self.data = None
        self.dtype_code = 0
        self.serial = 0
        self.mask_key = None
        self.masked_data = None
        self.masked_serial = 0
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
            self.mask_key = None
            self.masked_data = None
            dev = self._active_device
            self._active_device = -1
            if dev >= 0 and self.cuda_release is not None:
                with _gpu_lock:
                    self.cuda_release(dev)
            return had

    def frame(self, f, key, spec, mask_file=None, mask_key=None):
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
        mode = ['volume', 'max', 'min', 'surface'].index(spec.get('method', 'volume'))
        style = np.asarray(spec.get('style', [0,1,.62,.65,.35,0,1,1,1,1,1]), dtype='f4')
        if style.shape != (11,) or not np.isfinite(style).all() or np.any((style<0)|(style>1)) or style[0]>=style[1]:
            raise ValueError('Invalid density style')
        if mode==3 and not (self.cpu or self.cuda):
            raise ValueError('Surface needs native rendering')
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
                self.mask_key = self.masked_data = None
            self.last_used = time.monotonic()
            a = self.data
            dtype_code = self.dtype_code
            serial = self.serial
            if mask_file is not None and mask_key is not None:
                full_mk = (self.key, mask_key)
                if self.mask_key != full_mk:
                    ma = mapped(mask_file)
                    if ma.shape != self.data.shape:
                        raise ValueError('Mask must match the full XYZ dimensions.')
                    self.masked_data = self.mask_key = None
                    masked = np.empty(self.data.shape, dtype='f4')
                    # Bound temporary mask memory to one section rather than a volume.
                    for z, section in enumerate(ma):
                        masked[z] = self.data[z]
                        masked[z][section <= 0] = np.nan
                    self.masked_data = masked
                    self.masked_serial = next(_serial)
                    self.mask_key = full_mk
                a = self.masked_data
                dtype_code = 0
                serial = self.masked_serial
            grid = a.shape[::-1]
            if max(abs(matrix[:, 2]) * grid) > 65536:
                raise ValueError('Invalid ray depth')
            low, high = self.range
            raw_band = spec.get('rawBand')
            if raw_band is not None and len(raw_band) == 2 and all(np.isfinite(raw_band)) and high > low:
                r0, r1 = float(raw_band[0]), float(raw_band[1])
                if r0 > r1:
                    r0, r1 = r1, r0
                lo = float(np.clip((r0 - low) * 255.0 / (high - low), 0.0, 254.5))
                hi = float(np.clip((r1 - low) * 255.0 / (high - low), lo + 0.5, 255.0))
            orig = spec.get('origin')
            if orig is not None and len(orig) == 3 and all(np.isfinite(orig)):
                orig3 = tuple(float(v) for v in orig)
            else:
                orig3 = (0.5, 0.5, 0.5)
            bnd = spec.get('bounds')
            if bnd is not None and len(bnd) == 6 and all(np.isfinite(bnd)):
                bmin3 = tuple(max(0.0, min(1.0, float(bnd[k]))) for k in range(3))
                bmax3 = tuple(max(bmin3[k], min(1.0, float(bnd[3 + k]))) for k in range(3))
            else:
                bmin3, bmax3 = (0.0, 0.0, 0.0), (1.0, 1.0, 1.0)
            weight = float(spec.get('weight', -1.0))
            p = Params(w, h, (ct.c_int * 3)(*grid), mode, dtype_code, (ct.c_float * 9)(*matrix.ravel()),
                       lo, hi, (opacity / 100) ** 2, invert, low, 255 / (high - low),
                       (ct.c_float * 3)(*orig3), (ct.c_float * 3)(*bmin3), (ct.c_float * 3)(*bmax3), weight, int(spec.get("preview") is True))
            p.style[:] = [*style, weight if 'style' in spec else -1.]
            out = np.empty((h, w), 'u1')
            device = os.getenv('TOMOSPACE_GPU', '0')
            status = -1
            if self.cuda and device.isdecimal():
                dev_id = int(device)
                with _gpu_lock:
                    status = self.cuda(a.ctypes.data, ct.byref(p), out.ctypes.data, serial, dev_id)
                if status == 0:
                    self._active_device = dev_id
                label = 'CUDA ' + device
            if status and self.cpu:
                status = self.cpu(a.ctypes.data, ct.byref(p), out.ctypes.data, serial, cpu_threads())
                label = 'CPU'
            if status:
                if mode==3:raise ValueError('Surface needs native rendering')
                label = 'NumPy'
                self.fallback(a, p, matrix, out)
            return dict(w=w, h=h, grid=grid, renderer=label, range=[float(low), float(high)]), out.tobytes()

    @staticmethod
    def fallback(a, p, m, out):
        grid = a.shape[::-1]
        steps = max(1, int(np.ceil(max(abs(m[:, 2]) * grid))))
        for start in range(0, p.h, 96):
            end = min(start + 96, p.h)
            y, x = np.ogrid[start:end, :p.w]
            base = [(p.orig[k] + u * ((x + .5) / p.w - .5) + v * ((y + .5) / p.h - .5)).astype('f4')
                    for k, (u, v, _) in enumerate(m)]
            alpha = np.zeros((end - start, p.w), 'f4')
            light = np.zeros_like(alpha)
            for j in range(steps):
                if not p.style[0] <= (j+.5)/steps <= p.style[1]:continue
                coords = [b + row[2] * (.5 - (j + .5) / steps) for b, row in zip(base, m)]
                ok = alpha < .995
                for k, q in enumerate(coords):
                    ok &= (q >= p.bmin[k]) & (q < p.bmax[k])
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
                    norm = (val - p.low) / max(1, p.high - p.low)
                    w_val = (0.08 + 0.92 * norm) if p.weight > 0.5 else ((1 - 0.92 * norm) if p.weight < -0.5 else 1.0)
                    inc = np.where(np.isfinite(val) & (val >= p.low) & (val <= p.high),
                                   p.opacity * (1 - alpha[ok]) * w_val * np.interp(norm,np.linspace(0,1,5),p.style[6:11]), 0)
                    light[ok] += inc * (1 - p.style[2] * (j + .5) / steps)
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
    radius, proj = spec.get('radius',0), spec.get('proj','Mean')
    if type(radius) != int or not 0 <= radius <= 50 or proj not in ('Mean','Max','Min'):
        raise ValueError('Invalid frame projection')
    request = dict(index=spec['index'], stamp=spec.get('stamp'), axis=spec['axis'], radius=radius, proj=proj, quality=spec['quality'])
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

def benchmark(argv):
    """Reproducible local timing. No project data or network access."""
    import argparse, csv, html
    import remote
    from types import SimpleNamespace
    parser = argparse.ArgumentParser(prog='tomospace benchmark')
    parser.add_argument('--size', type=int, choices=[64,256,512,1024], default=256)
    parser.add_argument('--frames', type=int, choices=range(3,61), default=8)
    parser.add_argument('--output', type=Path, default=Path.cwd())
    parser.add_argument('--gpu', action='store_true')
    args=parser.parse_args(argv)
    if not args.gpu:
        os.environ['TOMOSPACE_GPU']='off'
    n=args.size
    path=args.output/'Benchmark'/time.strftime('%Y%m%d-%H%M%S')
    path.mkdir(parents=True,exist_ok=False)
    results=[]
    def measure(label,call):
        times=[]
        for i in range(args.frames+1):
            begin=time.perf_counter()
            info,data=call(i)
            ms=(time.perf_counter()-begin)*1000
            if i:times.append(ms)
        item=dict(test=label,backend=info.get('renderer','CPU'),median_ms=round(float(np.median(times)),3),
                  p95_ms=round(float(np.percentile(times,95)),3),bytes=len(data))
        results.append(item)
        print(label,item['backend'],item['median_ms'],'ms median',item['p95_ms'],'ms P95')
    with tempfile.TemporaryDirectory(dir=path) as tmp:
        source=Path(tmp)/'synthetic.mrc'
        header=bytearray(1024)
        struct.pack_into('<4i',header,0,n,n,n//2,2)
        struct.pack_into('<3i',header,64,1,2,3)
        rng=np.random.default_rng(98)
        with source.open('wb') as f:
            f.write(header)
            for _ in range(n//2):
                f.write(rng.standard_normal((n,n),dtype=np.float32).tobytes())
        stream=remote.Stream(32)
        server=SimpleNamespace(inputs=[source],library_links={})
        def request(axis,i,**kw):
            spec=dict(index=0,axis=axis,quality='display',pos=n//4+i%(n//4),radius=0,**kw)
            if axis in ['oblique','projection']:spec['pos']=None
            return stream.read(server,spec)[0]
        for axis in ['XY','XZ','YZ']:
            measure(axis,lambda i:request(axis,i))
        measure('XY cache',lambda i:request('XY',0))
        measure('Slicer',lambda i:request('oblique',i,w=n,h=n,count=1,
                basis=[[1,0,0,0],[0,1,0,0],[0,.003*i,1,n//4]]))
        for preview in [True,False]:
            width=min(320,n) if preview else n
            measure('Motion' if preview else 'Volume',lambda i:request('projection',i,
                    preview=preview,w=width,h=width,camera=[[1.2,0,.005*i],[0,1.2,0],[0,0,3]],
                    window=[0,185,30,0]))
        stream.rays.release()
        stream.motion.release()
    report=dict(grid=[n,n,n//2],frames=args.frames,results=results)
    (path/'benchmark.json').write_text(json.dumps(report,indent=2))
    with (path/'benchmark.csv').open('w',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=results[0])
        writer.writeheader()
        writer.writerows(results)
    (path/'benchmark.html').write_text('<!doctype html><meta charset="utf-8"><title>TomoSpace benchmark</title>'
        '<style>body{font:16px system-ui;max-width:800px;margin:6% auto}td,th{padding:10px;border-bottom:1px solid #abc}</style>'
        '<h1>TomoSpace benchmark</h1><p>Synthetic '+str(report['grid'])+' · warm server calls only · excludes browser and network</p><table><tr>'+
        ''.join('<th>'+key+'</th>' for key in results[0])+'</tr>'+
        ''.join('<tr>'+''.join('<td>'+html.escape(str(v))+'</td>' for v in row.values())+'</tr>' for row in results)+'</table>',encoding='utf8')
    print('Reports:',path)
