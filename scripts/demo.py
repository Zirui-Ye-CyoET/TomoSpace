"""Deterministic, synthetic spatial calibration phantoms. Not specimen data."""
from pathlib import Path
import numpy as np
import struct

out=Path("Demo")
out.mkdir(exist_ok=True)
z,y,x=np.ogrid[-32:32,-96:96,-96:96]
for i in range(3):
    r=np.sqrt((x-22*i+20)**2+(y+14)**2+z*z)
    d=np.abs(np.sin(.14*(x+z))+np.sin(.1*y))
    a=np.exp(-((r-43)**2)/6)+.85*np.exp(-((r-37)**2)/4)+.25*np.exp(-d*6)
    a+=.9*np.exp(-((y-x*.3+z*.6-33)**2)/8)
    a+=np.exp(-((np.hypot(x+43,y-41)-14)**2)/7)
    voxels=np.rint(a*800).astype('<i2')
    h=bytearray(1024)
    struct.pack_into('<10i',h,0,192,192,64,1,0,0,0,192,192,64)
    struct.pack_into('<6f3i3f',h,40,768,768,256,90,90,90,1,2,3,float(voxels.min()),float(voxels.max()),float(voxels.mean()))
    h[208:216]=b'MAP DA\0\0'
    (out/f'Phantom-{i+1}.mrc').write_bytes(h+voxels.tobytes())
