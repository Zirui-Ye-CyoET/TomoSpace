#!/bin/sh
set -eu
dest=${1:-.}
src=$(dirname "$0")/volume_ray.cpp
if [ "${2:-}" != --cuda-only ] && command -v g++ >/dev/null; then
 g++ -std=c++14 -O3 -fPIC -shared -fopenmp "$src" -o "$dest/ray_cpu.so" && echo "CPU renderer built" || echo "Using NumPy"
fi
nvcc=$(command -v nvcc || true)
if [ -z "$nvcc" ] && [ -x /usr/local/cuda/bin/nvcc ]; then nvcc=/usr/local/cuda/bin/nvcc; fi
if [ -n "$nvcc" ]; then
 tmp=$(mktemp "$dest/.cuda-XXXXXX")
 trap 'rm -f "$tmp"' EXIT
 # Explicit SASS on Ada where supported, plus PTX for forward compatibility.
 flags="-gencode=arch=compute_75,code=compute_75"
 if "$nvcc" --list-gpu-code | grep -qx sm_89; then
   flags="$flags -gencode=arch=compute_89,code=sm_89"
 fi
 if "$nvcc" -x cu -std=c++14 -O3 $flags -shared -Xcompiler=-fPIC "$src" -o "$tmp"; then
   mv "$tmp" "$dest/ray_cuda.so"
   echo "CUDA renderer built"
 else
   echo "CUDA build failed. Checking installed renderer or using CPU." >&2
 fi
elif [ "${2:-}" = --cuda-only ]; then
 echo "nvcc unavailable. Checking installed renderer or using CPU." >&2
fi
