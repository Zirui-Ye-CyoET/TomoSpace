// Same source grid and transfer function on CUDA and CPU, plus OpenMP trilinear resampling.
#include <cmath>
#include <cstdint>
#ifdef __CUDACC__
#include <cuda_runtime.h>
#define PIX __device__ inline
#else
#define PIX inline
using std::isfinite;
#endif

// dtype codes: 0=float32, 1=int8, 2=uint8, 3=int16, 4=uint16
struct View {
    int w, h, n[3], op, dtype;
    float m[9], low, high, alpha, invert, base, gain;
    float orig[3], bmin[3], bmax[3], weight;
    int preview;
    float style[12]; // near, far, depth, light, ambient, occlusion, 5 opacity knots, weighting

};

static inline size_t dtype_size(int dtype) {
    switch (dtype) {
        case 0: return sizeof(float);
        case 1: return sizeof(int8_t);
        case 2: return sizeof(uint8_t);
        case 3: return sizeof(int16_t);
        case 4: return sizeof(uint16_t);
        default: return 0;
    }
}

PIX float mix(float a, float b, float t) { return a + (b - a) * t; }

template <typename T>
PIX float fetch3(const T* v, const View& p, float x, float y, float z) {
    float r[3] = {x, y, z}, t[3];
    int64_t start = 0, d[3], step = 1;
    for (int k = 0; k < 3; k++) {
        float q = fminf(p.n[k] - 1.f, fmaxf(0.f, r[k] * p.n[k] - .5f));
        int i = int(q);
        start += i * step;
        d[k] = i + 1 < p.n[k] ? step : 0;
        t[k] = q - i;
        step *= p.n[k];
    }
    float plane[2];
    for (int k = 0; k < 2; k++) {
        const T* a = v + start + k * d[2];
        const T* b = a + d[1];
        plane[k] = mix(
            mix(float(*a), float(a[d[0]]), t[0]),
            mix(float(*b), float(b[d[0]]), t[0]),
            t[1]
        );
    }
    return mix(plane[0], plane[1], t[2]);
}

template <typename T>
PIX unsigned char ray(const T* v, const View& p, int x, int y) {
    float a[3], d[3], enter = -.5f, exit = .5f, rate = 1;
    for (int k = 0; k < 3; k++) {
        const float* m = p.m + 3 * k;
        a[k] = p.orig[k] + m[0] * ((x + .5f) / p.w - .5f) + m[1] * ((y + .5f) / p.h - .5f);
        d[k] = -m[2];
        float lo = p.bmin[k], hi = p.bmax[k];
        if (fabsf(d[k]) < 1e-9f) {
            if (a[k] < lo || a[k] >= hi) return p.invert ? 255 : 0;
        } else {
            float u = (lo - a[k]) / d[k], b = (hi - a[k]) / d[k];
            enter = fmaxf(enter, fminf(u, b));
            exit = fminf(exit, fmaxf(u, b));
        }
        rate = fmaxf(rate, fabsf(d[k]) * p.n[k]);
    }
    enter=fmaxf(enter,p.style[0]-.5f);
    exit=fminf(exit,p.style[1]-.5f);
    if (exit <= enter) return p.invert ? 255 : 0;
    int steps = int(ceilf((exit - enter) * rate));
    // Motion only. Preserve the same ray endpoints and approximate optical depth.
    const int fullSteps = steps;
    if (p.preview && steps > 96) steps = 96;
    const float alphaStep = steps < fullSteps ?
        1.f - powf(1.f - p.alpha, float(fullSteps)/steps) : p.alpha;
    float light = 0, alpha = 0, limit = p.op == 2 ? 255 : 0;
    for (int i = 0; i < steps; i++) {
        float t = enter + (exit - enter) * (i + .5f) / steps;
        float b = (fetch3(v, p, a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t) - p.base) * p.gain;
        if (!isfinite(b)) continue;
        b = fminf(255.f, fmaxf(0.f, b));
        if (p.op==1 || p.op==2) { limit = p.op == 1 ? fmaxf(limit, b) : fminf(limit, b); continue; }
        if (b < p.low || b > p.high) continue;
        float u=(b-p.low)/fmaxf(1,p.high-p.low);
        int j=int(fminf(3,u*4));
        float tf=mix(p.style[6+j],p.style[7+j],4*u-j);
        if(tf<=0)continue;
        float fade=1-p.style[2]*(t+.5f);
        if(p.op==3){
            float q[3]={a[0]+d[0]*t,a[1]+d[1]*t,a[2]+d[2]*t};
            float grad[3],occ=0;
            for(int k=0;k<3;k++){
                float h=1.f/p.n[k];
                q[k]+=h; float up=fetch3(v,p,q[0],q[1],q[2]);
                q[k]-=2*h; float dn=fetch3(v,p,q[0],q[1],q[2]); q[k]+=h;
                grad[k]=isfinite(up-dn)?up-dn:0;
                occ+=.5f*(float(isfinite(up)&&(up-p.base)*p.gain>=p.low&&(up-p.base)*p.gain<=p.high)
                         +float(isfinite(dn)&&(dn-p.base)*p.gain>=p.low&&(dn-p.base)*p.gain<=p.high));
            }
            float norm=sqrtf(grad[0]*grad[0]+grad[1]*grad[1]+grad[2]*grad[2]+1e-20f);
            float diffuse=fabsf(.36f*grad[0]-.48f*grad[1]+.8f*grad[2])/norm;
            light=tf*fade*fminf(1,p.style[4]+p.style[3]*diffuse)*(1-p.style[5]*occ/3.f);
            break;
        }
        float weight=p.style[11]>.5f?.08f+.92f*u:(p.style[11]<-.5f?1-.92f*u:1);
        float inc = alphaStep * (1 - alpha) * weight * tf;
        light += inc * fade;
        alpha += inc;
        if (alpha > .995f) break;
    }
    if (p.op==1 || p.op==2) light = limit / 255;
    return (unsigned char)(255 * (p.invert ? 1 - light : light) + .5f);
}

#ifdef __CUDACC__
template <typename T>
__global__ void draw(const T* v, View p, unsigned char* out) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i < p.w * p.h) out[i] = ray(v, p, i % p.w, i / p.w);
}

static void* d_vol = nullptr;
static size_t d_vol_cap = 0;
static uint64_t d_serial = 0;
static unsigned char* d_out = nullptr;
static size_t d_out_cap = 0;
static int d_dev = -1;

extern "C" void release(int device) {
    int target = (device >= 0) ? device : d_dev;
    if (target >= 0 && cudaSetDevice(target) == cudaSuccess) {
        if (d_vol) { cudaFree(d_vol); d_vol = nullptr; d_vol_cap = 0; d_serial = 0; }
        if (d_out) { cudaFree(d_out); d_out = nullptr; d_out_cap = 0; }
        d_dev = -1;
    }
}
#else
extern "C" void release(int) {}

template <typename T>
static void run_cpu_ray(const T* v, const View& p, unsigned char* out, int nthreads) {
    #pragma omp parallel for schedule(dynamic, 4) num_threads(nthreads)
    for (int y = 0; y < p.h; y++)
        for (int x = 0; x < p.w; x++)
            out[y * p.w + x] = ray(v, p, x, y);
}

template <typename T>
static void run_sample_plane(
    const T* v, const int n[3], const int64_t strides[3], const double inv[12],
    int w, int h, int x0, int y0, double z_pos,
    float* out, uint8_t* valid, int nthreads
) {
    const int nx = n[0], ny = n[1], nz = n[2];
    const int64_t sx = strides[0], sy = strides[1], sz = strides[2];
    const double ox = inv[2] * z_pos + inv[3];
    const double oy = inv[6] * z_pos + inv[7];
    const double oz = inv[10] * z_pos + inv[11];

    #pragma omp parallel for schedule(static) num_threads(nthreads)
    for (int j = 0; j < h; j++) {
        const double y = double(y0 + j);
        const double bx = inv[1] * y + ox;
        const double by = inv[5] * y + oy;
        const double bz = inv[9] * y + oz;
        float* row_out = out + int64_t(j) * w;
        uint8_t* row_val = valid + int64_t(j) * w;
        for (int i = 0; i < w; i++) {
            const double x = double(x0 + i);
            double ux = inv[0] * x + bx;
            double uy = inv[4] * x + by;
            double uz = inv[8] * x + bz;
            if (ux < -1e-7 || ux > nx - 1 + 1e-7 ||
                uy < -1e-7 || uy > ny - 1 + 1e-7 ||
                uz < -1e-7 || uz > nz - 1 + 1e-7) {
                row_out[i] = 0.0f;
                row_val[i] = 0;
                continue;
            }
            ux = ux < 0.0 ? 0.0 : (ux > nx - 1 ? double(nx - 1) : ux);
            uy = uy < 0.0 ? 0.0 : (uy > ny - 1 ? double(ny - 1) : uy);
            uz = uz < 0.0 ? 0.0 : (uz > nz - 1 ? double(nz - 1) : uz);
            int ix = int(ux), iy = int(uy), iz = int(uz);
            double fx = ux - ix, fy = uy - iy, fz = uz - iz;
            int64_t dx = (ix + 1 < nx) ? sx : 0;
            int64_t dy = (iy + 1 < ny) ? sy : 0;
            int64_t dz = (iz + 1 < nz) ? sz : 0;
            int64_t base = ix * sx + iy * sy + iz * sz;

            double c000 = double(v[base]);
            double c100 = double(v[base + dx]);
            double c010 = double(v[base + dy]);
            double c110 = double(v[base + dy + dx]);
            double c001 = double(v[base + dz]);
            double c101 = double(v[base + dz + dx]);
            double c011 = double(v[base + dz + dy]);
            double c111 = double(v[base + dz + dy + dx]);

            double c00 = c000 + (c100 - c000) * fx;
            double c10 = c010 + (c110 - c010) * fx;
            double c01 = c001 + (c101 - c001) * fx;
            double c11 = c011 + (c111 - c011) * fx;
            double c0 = c00 + (c10 - c00) * fy;
            double c1 = c01 + (c11 - c01) * fy;
            row_out[i] = float(c0 + (c1 - c0) * fz);
            row_val[i] = 1;
        }
    }
}

extern "C" int sample_plane(
    const void* v, int dtype, const int n[3], const int64_t strides[3], const double inv[12],
    int w, int h, int x0, int y0, double z_pos,
    float* out, uint8_t* valid, int threads
) {
    if (!v || !n || !strides || !inv || !out || !valid || w <= 0 || h <= 0) return 1;
    int nthreads = (threads > 0) ? threads : 4;
    switch (dtype) {
        case 0: run_sample_plane(static_cast<const float*>(v), n, strides, inv, w, h, x0, y0, z_pos, out, valid, nthreads); return 0;
        case 1: run_sample_plane(static_cast<const int8_t*>(v), n, strides, inv, w, h, x0, y0, z_pos, out, valid, nthreads); return 0;
        case 2: run_sample_plane(static_cast<const uint8_t*>(v), n, strides, inv, w, h, x0, y0, z_pos, out, valid, nthreads); return 0;
        case 3: run_sample_plane(static_cast<const int16_t*>(v), n, strides, inv, w, h, x0, y0, z_pos, out, valid, nthreads); return 0;
        case 4: run_sample_plane(static_cast<const uint16_t*>(v), n, strides, inv, w, h, x0, y0, z_pos, out, valid, nthreads); return 0;
        default: return 2;
    }
}

template <typename T>
static void run_oblique_slab(
    const T* v, const int n[3], const int64_t strides[3], const double inv[12],
    int w, int h, int count, float* out, int nthreads, int projection
) {
    const int nx = n[0], ny = n[1], nz = n[2];
    const int64_t sx = strides[0], sy = strides[1], sz = strides[2];
    const double z_half = 0.5 * double(count - 1);
    const double z_step_x = inv[2], z_step_y = inv[6], z_step_z = inv[10];
    const double x_step_x = inv[0], x_step_y = inv[4], x_step_z = inv[8];

    #pragma omp parallel for schedule(static) num_threads(nthreads)
    for (int j = 0; j < h; j++) {
        const double y = double(j);
        const double bx0 = inv[1] * y + inv[3] - z_half * z_step_x;
        const double by0 = inv[5] * y + inv[7] - z_half * z_step_y;
        const double bz0 = inv[9] * y + inv[11] - z_half * z_step_z;
        float* row_out = out + int64_t(j) * w;
        for (int i = 0; i < w; i++) {
            const double x = double(i);
            double ux = x_step_x * x + bx0;
            double uy = x_step_y * x + by0;
            double uz = x_step_z * x + bz0;
            double sum = 0.0;
            int cnt = 0;
            for (int k = 0; k < count; k++) {
                if (ux >= -1e-7 && ux <= nx - 1 + 1e-7 &&
                    uy >= -1e-7 && uy <= ny - 1 + 1e-7 &&
                    uz >= -1e-7 && uz <= nz - 1 + 1e-7) {
                    double cx = ux < 0.0 ? 0.0 : (ux > nx - 1 ? double(nx - 1) : ux);
                    double cy = uy < 0.0 ? 0.0 : (uy > ny - 1 ? double(ny - 1) : uy);
                    double cz = uz < 0.0 ? 0.0 : (uz > nz - 1 ? double(nz - 1) : uz);
                    int ix = int(cx), iy = int(cy), iz = int(cz);
                    double fx = cx - ix, fy = cy - iy, fz = cz - iz;
                    int64_t dx = (ix + 1 < nx) ? sx : 0;
                    int64_t dy = (iy + 1 < ny) ? sy : 0;
                    int64_t dz = (iz + 1 < nz) ? sz : 0;
                    int64_t base = ix * sx + iy * sy + iz * sz;

                    double c000 = double(v[base]);
                    double c100 = double(v[base + dx]);
                    double c010 = double(v[base + dy]);
                    double c110 = double(v[base + dy + dx]);
                    double c001 = double(v[base + dz]);
                    double c101 = double(v[base + dz + dx]);
                    double c011 = double(v[base + dz + dy]);
                    double c111 = double(v[base + dz + dy + dx]);

                    double c00 = c000 + (c100 - c000) * fx;
                    double c10 = c010 + (c110 - c010) * fx;
                    double c01 = c001 + (c101 - c001) * fx;
                    double c11 = c011 + (c111 - c011) * fx;
                    double c0 = c00 + (c10 - c00) * fy;
                    double c1 = c01 + (c11 - c01) * fy;
                    const double value = c0 + (c1 - c0) * fz;
                    if (!projection) sum += value;
                    else if (!cnt || (projection==1 ? value>sum : value<sum)) sum=value;
                    cnt++;
                }
                ux += z_step_x;
                uy += z_step_y;
                uz += z_step_z;
            }
            row_out[i] = cnt ? float(projection ? sum : sum / cnt) : NAN;
        }
    }
}

extern "C" int oblique_project(
    const void* v, int dtype, const int n[3], const int64_t strides[3], const double inv[12],
    int w, int h, int count, float* out, int threads, int projection
) {
    if (!v || !n || !strides || !inv || !out || w <= 0 || h <= 0 || count <= 0) return 1;
    int nthreads = (threads > 0) ? threads : 4;
    switch (dtype) {
        case 0: run_oblique_slab(static_cast<const float*>(v), n, strides, inv, w, h, count, out, nthreads, projection); return 0;
        case 1: run_oblique_slab(static_cast<const int8_t*>(v), n, strides, inv, w, h, count, out, nthreads, projection); return 0;
        case 2: run_oblique_slab(static_cast<const uint8_t*>(v), n, strides, inv, w, h, count, out, nthreads, projection); return 0;
        case 3: run_oblique_slab(static_cast<const int16_t*>(v), n, strides, inv, w, h, count, out, nthreads, projection); return 0;
        case 4: run_oblique_slab(static_cast<const uint16_t*>(v), n, strides, inv, w, h, count, out, nthreads, projection); return 0;
        default: return 2;
    }
}
// Quantize only the transport preview. Invalid samples retain the 255 sentinel.
extern "C" int pack_slice8(const float* src, int count, unsigned char* dst, double* bounds, int threads) {
    if (!src || !dst || !bounds || count <= 0 || threads < 1) return 1;
    double lo = INFINITY, hi = -INFINITY;
    #pragma omp parallel for reduction(min:lo) reduction(max:hi) num_threads(threads)
    for (int i=0; i<count; ++i) {
        double x=src[i];
        if (isfinite(x)) { lo=fmin(lo,x); hi=fmax(hi,x); }
    }
    if (!isfinite(lo)) {lo=0;hi=1;}
    if (hi<=lo) hi=lo+1;
    bounds[0]=lo; bounds[1]=hi;
    const double gain=hi>lo ? 254/(hi-lo) : 0;
    #pragma omp parallel for num_threads(threads)
    for (int i=0; i<count; ++i) {
        double x=src[i];
        dst[i]=isfinite(x)?static_cast<unsigned char>(nearbyint((x-lo)*gain)):255;
    }
    return 0;
}
#endif

extern "C" int project98(const void* v, const View* view, unsigned char* out, uint64_t serial, int device) {
    View p = *view;
    size_t elem = dtype_size(p.dtype);
    if (!elem) return 6;
#ifdef __CUDACC__
    if (d_dev >= 0 && d_dev != device) release(d_dev);
    if (cudaSetDevice(device) != cudaSuccess) return 1;
    d_dev = device;
    if (!d_vol || serial != d_serial) {
        size_t bytes = size_t(p.n[0]) * p.n[1] * p.n[2] * elem;
        if (bytes > d_vol_cap || !d_vol) {
            if (d_vol) { cudaFree(d_vol); d_vol = nullptr; d_vol_cap = 0; d_serial = 0; }
            size_t available = 0, total = 0;
            if (cudaMemGetInfo(&available, &total) != cudaSuccess || bytes > 0.85 * available) return 2;
            if (cudaMalloc(&d_vol, bytes) != cudaSuccess) return 3;
            d_vol_cap = bytes;
        }
        if (cudaMemcpy(d_vol, v, bytes, cudaMemcpyHostToDevice) != cudaSuccess) {
            cudaFree(d_vol); d_vol = nullptr; d_vol_cap = 0; d_serial = 0;
            return 4;
        }
        d_serial = serial;
    }
    size_t need = size_t(p.w) * p.h;
    if (need > d_out_cap || !d_out) {
        if (d_out) { cudaFree(d_out); d_out = nullptr; d_out_cap = 0; }
        if (cudaMalloc(&d_out, need) != cudaSuccess) return 5;
        d_out_cap = need;
    }
    int blocks = int((need + 255) / 256);
    switch (p.dtype) {
        case 0: draw<<<blocks, 256>>>(static_cast<const float*>(d_vol), p, d_out); break;
        case 1: draw<<<blocks, 256>>>(static_cast<const int8_t*>(d_vol), p, d_out); break;
        case 2: draw<<<blocks, 256>>>(static_cast<const uint8_t*>(d_vol), p, d_out); break;
        case 3: draw<<<blocks, 256>>>(static_cast<const int16_t*>(d_vol), p, d_out); break;
        case 4: draw<<<blocks, 256>>>(static_cast<const uint16_t*>(d_vol), p, d_out); break;
        default: return 6;
    }
    return cudaMemcpy(out, d_out, need, cudaMemcpyDeviceToHost);
#else
    int nthreads = (device > 0) ? device : 4;
    switch (p.dtype) {
        case 0: run_cpu_ray(static_cast<const float*>(v), p, out, nthreads); return 0;
        case 1: run_cpu_ray(static_cast<const int8_t*>(v), p, out, nthreads); return 0;
        case 2: run_cpu_ray(static_cast<const uint8_t*>(v), p, out, nthreads); return 0;
        case 3: run_cpu_ray(static_cast<const int16_t*>(v), p, out, nthreads); return 0;
        case 4: run_cpu_ray(static_cast<const uint16_t*>(v), p, out, nthreads); return 0;
        default: return 6;
    }
#endif
}
