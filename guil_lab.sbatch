#!/bin/bash
#SBATCH --job-name=tomospace
#SBATCH --nodes=1
#SBATCH --partition=guil_lab
#SBATCH --nodelist=smtg3010
#SBATCH --ntasks=1
#SBATCH --cpus-per-task=8
#SBATCH --mem=32G
#SBATCH --time=04:00:00
#SBATCH --output=tomospace-%j.log
set -euo pipefail
umask 077
cd "${SLURM_SUBMIT_DIR:?Submit from the unpacked TomoSpace directory}"
: "${SLURM_JOB_ID:?Start this script with sbatch}"
if (( $# < 2 )); then
    echo "Usage: sbatch guil_lab.sbatch DATA_DIR PRIVATE_WORK_DIR [LOCAL_PORT]" >&2
    exit 2
fi
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
exec "${PYTHON:-python3}" -u TomoSpace_HPC.py --stream --data-root "$1" --work-root "$2" \
    --local-port "${3:-8765}" --session-file "$2/tomospace-$SLURM_JOB_ID.json"
