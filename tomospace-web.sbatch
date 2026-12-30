#!/bin/bash
#SBATCH --job-name=tomospace
#SBATCH --nodes=1
#SBATCH --ntasks=1
#SBATCH --cpus-per-task=8
#SBATCH --mem=64G
#SBATCH --time=08:00:00
#SBATCH --output=tomospace-%j.log
set -eu
umask 077
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
if [[ ${TOMOSPACE_JOB_GPU:-0} == 1 ]]; then
    export TOMOSPACE_GPU=0
    if ! command -v nvcc >/dev/null && type module >/dev/null 2>&1; then
        module load "${TOMOSPACE_CUDA_MODULE:-cuda}" || echo "CUDA module unavailable. Checking installed renderer."
    fi
    export TOMOSPACE_BUILD_GPU=1
else
    export TOMOSPACE_GPU=off
fi
exec "$HOME/.local/bin/tomospace" serve --cache-mb 1024
