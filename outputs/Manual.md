# TomoSpace 0.5.8 field guide

## Start a session

Launch the application through the supplied launcher. Keep the terminal open and keep the local session URL private. Use one writer per workspace. New Project asks for a writable working folder and creates the project structure. Continue in Start. Import Project opens an existing .tsp. If a source moved, relink the original volume and verify its identity before editing. A project file alone does not replace the raw data.

The green check in Start and Navigate identifies a configured path. Double-click the path to edit it. Changing the output path does not move earlier results.

## Organize a collection

In Library, enter a project name, choose + Folder and open it in Start. Verify the destination, click +Tomo and check the selected rows before importing. Use separate acquisition dates for repeated visits to a project. Source files stay in place. The catalog uses links or path references, so the original storage must remain accessible.

Filter by project, acquisition date, quality or tags. Use the all-tags option for an intersection such as ribosome and mitochondria, or any-tag for a union. Clear filters to see the full catalog. Check the source path when two volumes share a filename.

Close other writers before Rename. Review the proposed change. Managed references, matching project files, recovery copies and review JSON in the workspace can change. The workspace root, source data, external copies and static reports do not follow the rename. Back up the workspace before reorganizing it.

## Review and score

Click a Gallery thumbnail once to select it and again to deselect. Double-click a thumbnail to open the selection in View. For one detailed inspection choose Navigate under that thumbnail.

Use F for Focus in View. Bookmarks and Quality remain available for scoring. Use T outside text fields or the QC control to hide or restore the review panel. Ctrl+T also works where the browser lets the page handle it. Scores for linked entries update Library. Check the matching record before closing.

In Image, drag the histogram handles or edit Black and White. Use Gamma and Brightness for midtones and Invert for polarity. Auto estimates a display range. Reset restores the display defaults. Pseudo HR and filters are visual aids. Check the original image before interpreting fine structures. A snapshot records the displayed appearance.

## Inspect the volume

XY, XZ and YZ show linked orthogonal sections. Use the slice control to move through the volume and Fit to restore framing. In the XY toolbar, T next to the maximize control toggles navigation guides across the views. Press T again to restore them. It does not change coordinates, marks or scores. In 3D, toggle Face XZ again to return to the prior orientation.

View and Navigate share the Z slab auto-estimate margins. The default is 15%. Adjust the lower and upper padding and verify the bounds on several sections before using them for analysis.

Use Slicer to inspect oblique planes. Organize regions and measurements in named folders. Check parent coordinates and voxel spacing before measuring. Virtual Crop changes the region under inspection. Keep source volumes for reproducibility. Use Model for contours and labels, checking neighboring slices for continuity. Save a project before exporting derived files.

## Protect calibration and results

Pixel size is in angstroms per voxel. Verify the binning and selected files. An explicit confirmed header write changes calibration in the original MRC. It does not resample voxels. Avoid concurrent writes. Retain the header backup. Undo checks that the patched header is still current. Review each file in a batch individually.

In View, use Session to save the project or export QC JSON. Check the reported folder and filename. A QC export is a report, not a restorable session. Back up the entire working folder and original data separately. On recovery, keep a copy of the damaged project, open the last good save or backup, verify source paths and scores, and save to a new file.
