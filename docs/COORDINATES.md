# Coordinates
Use zero-based XYZ voxel indices. ROI starts are inclusive, ends exclusive. For an unresampled crop, add the start vector to local voxel coordinates to recover parent indices. File storage axes are mapped by MAPC/MAPR/MAPS. Spacing is in angstroms per voxel. Distances in nm use individual axis scales divided by ten. Do not assume IMOD or RELION 5 share this coordinate frame.

Virtual Crop uses [start,end) in loaded XYZ. localXYZ = volumeXYZ - start. parentXYZ = volumeXYZ + (TomoSpace file offset or zero). Each ROI includes every particle center inside its bounds, including overlaps. Standard model files keep their original coordinate conventions. Manual Save embeds roiCoordinates. MOD and STAR exports add a .roi.json companion.
