#!/bin/sh
set -eu
dest=${1:-.}
src=$(dirname "$0")/volume_ray.cpp
if command -v g++ >/dev/null; then
 g++ -std=c++14 -O3 -fPIC -shared -fopenmp "$src" -o "$dest/ray_cpu.so" && echo "CPU renderer built" || echo "Using NumPy"
fi
nvcc=$(command -v nvcc || true)
if [ -z "$nvcc" ] && [ -x /usr/local/cuda/bin/nvcc ]; then nvcc=/usr/local/cuda/bin/nvcc; fi
if [ -n "$nvcc" ]; then
 "$nvcc" -x cu -std=c++14 -O3 -arch=native -shared -Xcompiler=-fPIC "$src" -o "$dest/ray_cuda.so" && echo "CUDA renderer built" || echo "Using CPU"
fi
