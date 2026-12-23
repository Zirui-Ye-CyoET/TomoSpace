// Same source grid and transfer function on CUDA and CPU.
#include <cmath>
#include <cstdint>
#ifdef __CUDACC__
#include <cuda_runtime.h>
#define PIX __device__ inline
#else
#define PIX inline
using std::isfinite;
#endif
struct View { int w,h,n[3],op; float m[9],low,high,alpha,invert,base,gain; };
PIX float mix(float a,float b,float t){return a+(b-a)*t;}
PIX float fetch3(const float* v,const View& p,float x,float y,float z){
    float r[3]={x,y,z},t[3];
    int64_t start=0,d[3],step=1;
    for(int k=0;k<3;k++){
        float q=fminf(p.n[k]-1.f,fmaxf(0.f,r[k]*p.n[k]-.5f));
        int i=int(q);
        start+=i*step;
        d[k]=i+1<p.n[k]?step:0;
        t[k]=q-i;
        step*=p.n[k];
    }
    float plane[2];
    for(int k=0;k<2;k++){
        const float* a=v+start+k*d[2];
        const float* b=a+d[1];
        plane[k]=mix(mix(*a,a[d[0]],t[0]),mix(*b,b[d[0]],t[0]),t[1]);
    }
    return mix(plane[0],plane[1],t[2]);
}
PIX unsigned char ray(const float* v,const View& p,int x,int y){
    float a[3],d[3],enter=-.5f,exit=.5f,rate=1;
    for(int k=0;k<3;k++){
        const float* m=p.m+3*k;
        a[k]=.5f+m[0]*((x+.5f)/p.w-.5f)+m[1]*((y+.5f)/p.h-.5f);
        d[k]=-m[2];
        if(fabsf(d[k])<1e-9f){
            if(a[k]<0||a[k]>=1)return p.invert?255:0;
        }else{
            float u=-a[k]/d[k],b=(1-a[k])/d[k];
            enter=fmaxf(enter,fminf(u,b));
            exit=fminf(exit,fmaxf(u,b));
        }
        rate=fmaxf(rate,fabsf(d[k])*p.n[k]);
    }
    if(exit<=enter)return p.invert?255:0;
    int steps=int(ceilf((exit-enter)*rate));
    float light=0,alpha=0,limit=p.op==2?255:0;
    for(int i=0;i<steps;i++){
        float t=enter+(exit-enter)*(i+.5f)/steps;
        float b=(fetch3(v,p,a[0]+d[0]*t,a[1]+d[1]*t,a[2]+d[2]*t)-p.base)*p.gain;
        if(!isfinite(b))continue;
        b=fminf(255.f,fmaxf(0.f,b));
        if(p.op){limit=p.op==1?fmaxf(limit,b):fminf(limit,b);continue;}
        if(b<p.low||b>p.high)continue;
        float inc=p.alpha*(1-alpha)*(1-.92f*(b-p.low)/fmaxf(1,p.high-p.low));
        light+=inc*(1-.62f*(t+.5f));alpha+=inc;
        if(alpha>.995f)break;
    }
    if(p.op)light=limit/255;
    return (unsigned char)(255*(p.invert?1-light:light)+.5f);
}
#ifdef __CUDACC__
__global__ void draw(const float* v,View p,unsigned char* out){
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    if(i<p.w*p.h)out[i]=ray(v,p,i%p.w,i/p.w);
}
#endif
extern "C" int project(const float* v,const View* view,unsigned char* out,uint64_t serial,int device){
    View p=*view;
#ifdef __CUDACC__
    static float* cache=nullptr;
    static uint64_t last=0;
    if(cudaSetDevice(device)!=cudaSuccess)return 1;
    if(!cache||serial!=last){
        cudaFree(cache);cache=nullptr;last=0;
        size_t bytes=size_t(p.n[0])*p.n[1]*p.n[2]*sizeof(float),available,total;
        if(cudaMemGetInfo(&available,&total)!=cudaSuccess||bytes>.85*available)return 2;
        if(cudaMalloc(&cache,bytes)!=cudaSuccess)return 3;
        if(cudaMemcpy(cache,v,bytes,cudaMemcpyHostToDevice)!=cudaSuccess){cudaFree(cache);cache=nullptr;return 4;}
        last=serial;
    }
    unsigned char* image=nullptr;
    if(cudaMalloc(&image,p.w*p.h)!=cudaSuccess)return 5;
    draw<<<(p.w*p.h+255)/256,256>>>(cache,p,image);
    int status=cudaMemcpy(out,image,p.w*p.h,cudaMemcpyDeviceToHost);
    cudaFree(image);
    return status;
#else
    #pragma omp parallel for schedule(dynamic,4) num_threads(8)
    for(int y=0;y<p.h;y++)for(int x=0;x<p.w;x++)out[y*p.w+x]=ray(v,p,x,y);
    return 0;
#endif
}
