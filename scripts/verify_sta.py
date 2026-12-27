"""Independent RELION 5 no-edit comparison. Run from the RELION project root."""
import argparse
import json
import csv
from pathlib import Path
import subprocess

import numpy as np
from scipy.fft import fftn
from scipy.spatial.transform import Rotation
import starfile


def particles(path):
    table = starfile.read(path, always_dict=True, parse_as_string=['rlnTomoName', 'rlnTomoParticleName'])['particles']
    if table.empty:
        raise ValueError('Empty data_particles')
    key = 'rlnParticleID' if 'rlnParticleID' in table else 'rlnTomoParticleName'
    ids = ['rlnTomoName', key]
    if table[ids].isna().any().any():
        raise ValueError('Missing particle identity')
    return table.set_index(ids, verify_integrity=True).sort_index()


def triplet(table, prefix, suffixes, optional=False):
    cols = ['rln'+prefix+k for k in suffixes]
    if optional and not any(k in table for k in cols):
        return np.zeros((len(table), 3))
    a = table[cols].to_numpy(dtype=float)
    if not np.isfinite(a).all():
        raise ValueError('Invalid '+prefix)
    return a


def physical(table):
    # RELION jaz/math/Euler_angles_relion.h uses passive ZYZ.
    def pose(prefix):
        angles = triplet(table, prefix, ['Rot','Tilt','Psi'], True)
        return Rotation.from_euler('ZYZ', angles, degrees=True).inv()
    if not {'rlnTomoSubtomogramRot','rlnAngleRot'}.intersection(table):
        raise ValueError('No measured Euler angles to compare')
    a, b = pose('TomoSubtomogram'), pose('Angle')
    suffix = [c+'Angst' for c in 'XYZ']
    center = triplet(table, 'CenteredCoordinate', suffix) - a.apply(triplet(table, 'Origin', suffix, True))
    return a*b, center


def verify(before, after, need_halves=False):
    if before.index.names != after.index.names or not before.index.equals(after.index):
        raise ValueError('Different particle identities or counts')
    for col in ['rlnRandomSubset','rlnTomoTiltSeriesPixelSize','rlnOpticsGroup']:
        if col in before or col in after:
            if col not in before or col not in after or not np.array_equal(before[col],after[col]):
                raise ValueError('Changed '+col)
    a,x = physical(before)
    b,y = physical(after)
    ang = np.rad2deg((a.inv()*b).magnitude()).max()
    shift = np.abs(x-y).max()
    print(f'{len(x)} particles | max rotation {ang:.10g} deg | max XYZ component {shift:.10g} A')
    if not np.isfinite([ang,shift]).all() or ang > 1e-6 or shift > 1e-6:
        raise ValueError('Pose or center changed')
    if need_halves and ('rlnRandomSubset' not in before or set(before.rlnRandomSubset)!={1,2}):
        raise ValueError('Requires existing rlnRandomSubset values 1 and 2. No artificial split.')


def verify_changes(src, dest, manifest=None):
    """Compare ordered retained rows. Manifest indices refer to the input, before sorting."""
    import pandas as pd
    def blocks(path):
        return starfile.read(path, always_dict=True, parse_as_string=['rlnTomoName','rlnTomoParticleName'])
    raw, patched = blocks(src), blocks(dest)
    before, after = raw.pop('particles'), patched.pop('particles')
    if raw.keys()!=patched.keys():
        raise ValueError('Changed STAR blocks')
    for k, val in raw.items():
        if isinstance(val,pd.DataFrame):
            pd.testing.assert_frame_equal(val,patched[k],check_dtype=False,check_exact=True)
        elif val!=patched[k]:
            raise ValueError('Changed block '+k)
    if not before.columns.equals(after.columns) or after.empty:
        raise ValueError('Missing particles or changed column order')
    if manifest is None:
        key=['rlnTomoName','rlnParticleID' if 'rlnParticleID' in before else 'rlnTomoParticleName']
        original=before.set_index(key,verify_integrity=True).index
        target=after.set_index(key,verify_integrity=True).index
        keep=original.get_indexer(target)
        if (keep<0).any() or (np.diff(keep)<=0).any():
            raise ValueError('Missing identity or reordered subset')
        flips=set()
        bake=False
    else:
        if manifest.get('version')!=1 or manifest['source_rows']!=len(before) or type(manifest['bake']) is not bool:
            raise ValueError('Wrong manifest or source size')
        for key in ('excluded','flipped'):
            ids=manifest[key]
            if not isinstance(ids,list) or any(type(i) is not int or not 0<=i<len(before) for i in ids) or len(ids)!=len(set(ids)):
                raise ValueError('Invalid manifest indices')
        flips,excluded=set(manifest['flipped']),set(manifest['excluded'])
        if flips & excluded:
            raise ValueError('Cannot check a removed flip')
        keep=np.array([i for i in range(len(before)) if i not in excluded],dtype=int)
        bake=manifest['bake']
    if len(keep)!=len(after):
        raise ValueError('Unexpected removal')
    left=before.iloc[keep].reset_index(drop=True)
    right=after.reset_index(drop=True)
    turned=np.isin(keep,list(flips))
    angles='rlnAngle' if 'rlnAngleRot' in left else 'rlnTomoSubtomogram'
    rotation={angles+k for k in ['Rot','Tilt','Psi']}
    origin={'rlnOrigin'+k+'Angst' for k in 'XYZ'}
    coords={'rlnCenteredCoordinate'+k+'Angst' for k in 'XYZ'}
    for col in left:
        if bake and col in coords|origin:
            if col in origin and not (right[col]==0).all():
                raise ValueError('Nonzero baked origin')
            continue
        allowed=col in rotation or (col in origin and angles=='rlnTomoSubtomogram')
        mask=~turned if allowed else np.ones(len(left),dtype=bool)
        pd.testing.assert_series_equal(left.loc[mask,col],right.loc[mask,col],check_dtype=False,check_exact=True)
    if not flips and not bake:
        print(f'Passed subset: {len(keep)} retained, all columns preserved')
        return
    a,x=physical(left)
    b,y=physical(right)
    expect=a*Rotation.from_euler('X',turned.astype(float)[:,None]*180,degrees=True)
    angle=np.rad2deg((expect.inv()*b).magnitude()).max()
    shift=np.abs(x-y).max()
    if not np.isfinite([angle,shift]).all() or angle>1e-6 or shift>1e-6:
        raise ValueError('Unexpected orientation or physical center')
    print(f'Passed cleaning: {len(keep)} retained, {len(flips)} flips, residual {angle:.4g} deg / {shift:.4g} A')


def correlation(x,y):
    a,b = (v.astype(float)-v.mean(dtype=float) for v in (x,y))
    divisor = np.linalg.norm(a)*np.linalg.norm(b)
    if not divisor:
        raise ValueError('Flat half-map')
    return np.vdot(a,b)/divisor


def fsc(x,y):
    # Full Fourier grid, one Z plane of shell indices at a time. Exclude DC.
    n = len(x)
    k = np.fft.fftfreq(n)*n
    xy = k[:,None]**2+k[None,:]**2
    sums = np.zeros((3,n//2+1))
    for z,a,b in zip(k,fftn(x),fftn(y)):
        shell = np.rint(np.sqrt(xy+z*z)).astype(int).ravel()
        for dst, values in zip(sums,[(a*b.conj()).real,abs(a)**2,abs(b)**2]):
            dst += np.bincount(shell,weights=values.ravel())[:len(dst)]
    ab,aa,bb = sums[:,1:]
    den = np.sqrt(aa*bb)
    return np.divide(ab,den,out=np.full_like(den,np.nan),where=den>0)


def compare_maps(ref, candidate, output, min_cc, max_delta):
    import mrcfile
    maps=[]
    geometry=None
    for folder in [ref,candidate]:
        for i in [1,2]:
            with mrcfile.open(folder/f'half{i}.mrc') as m:
                v = m.data
                grid = (v.shape,tuple(m.voxel_size.tolist()),tuple(m.header.origin.tolist()),
                        tuple(int(m.header[k]) for k in ['mapc','mapr','maps','nxstart','nystart','nzstart']))
                if geometry is None:
                    geometry=grid
                if grid!=geometry or v.ndim!=3 or len(set(v.shape))!=1 or not np.isfinite(v).all() or min(grid[1])<=0 or not np.allclose(grid[1],grid[1][0]):
                    raise ValueError('Maps must share a finite cubic isotropic grid and origin')
                maps.append(v.astype(np.float32))
    a,b,c,d = maps
    cc = [correlation(a,c),correlation(b,d),correlation(a+b,c+d)]
    u,v = fsc(a,b),fsc(c,d)
    valid = np.isfinite(u)&np.isfinite(v)
    if not valid.any() or not np.array_equal(np.isfinite(u),np.isfinite(v)):
        raise ValueError('Inconsistent or empty Fourier shells')
    delta = np.abs(u-v)
    with output.open('x', newline='') as stream:
        w=csv.writer(stream)
        w.writerow(['shell','frequency_inv_A','reference_FSC','candidate_FSC','abs_delta'])
        for i,row in enumerate(zip(u,v,delta),1):
            w.writerow([i,i/(len(a)*geometry[1][0]),*row])
    print('CC half1, half2, sum:',*cc,'| max FSC delta:',delta[valid].max(),'| valid shells:',valid.sum())
    if not np.isfinite(cc).all() or min(cc)<min_cc or delta[valid].max()>max_delta:
        raise ValueError('Map comparison outside configured tolerances')


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('before',type=Path)
    ap.add_argument('after',type=Path)
    ap.add_argument('--mode',choices=['strict','subset','cleaning'],default='strict')
    ap.add_argument('--manifest',type=Path)
    mode=ap.add_mutually_exclusive_group()
    mode.add_argument('--tomograms',type=Path,help='Run two new RELION reconstructions')
    mode.add_argument('--maps',nargs=2,type=Path,help='Existing reference and candidate directories')
    ap.add_argument('--motion',type=Path)
    ap.add_argument('--box',type=int)
    ap.add_argument('--bin',type=float,default=1)
    ap.add_argument('--threads',type=int,default=4)
    ap.add_argument('--output',type=Path,default=Path('TomoSpace-validation'))
    ap.add_argument('--min-cc',type=float,default=.9999)
    ap.add_argument('--max-fsc-delta',type=float,default=.001)
    args=ap.parse_args()
    if not (-1<=args.min_cc<=1 and 0<=args.max_fsc_delta<=2):
        ap.error('Invalid map tolerances')
    if (args.mode=='cleaning')!=bool(args.manifest):
        ap.error('Use --manifest only and always with --mode cleaning')
    if args.mode!='strict':
        if args.tomograms or args.maps:
            ap.error('Paired reconstruction requires strict mode')
        verify_changes(args.before,args.after,json.loads(args.manifest.read_text()) if args.manifest else None)
        return
    verify(particles(args.before),particles(args.after),bool(args.tomograms or args.maps))
    if not (args.tomograms or args.maps):
        return
    if args.tomograms and (not args.box or args.box<2 or args.box%2 or not 0<args.bin<np.inf or args.threads<1):
        ap.error('Provide an even --box and positive --bin and --threads')
    args.output.mkdir(parents=True,exist_ok=False)
    folders=args.maps
    if args.tomograms:
        folders=[args.output/'reference',args.output/'candidate']
        for src,dest in zip([args.before,args.after],folders):
            cmd=['relion_tomo_reconstruct_particle','--p',str(src),'--t',str(args.tomograms),
                 '--b',str(args.box),'--bin',str(args.bin),'--j',str(args.threads),'--o',str(dest)]
            if args.motion:
                cmd+=['--mot',str(args.motion)]
            print('Running',cmd,flush=True)
            subprocess.run(cmd,check=True)
    compare_maps(*folders,args.output/'fsc.csv',args.min_cc,args.max_fsc_delta)


if __name__=='__main__':
    main()
