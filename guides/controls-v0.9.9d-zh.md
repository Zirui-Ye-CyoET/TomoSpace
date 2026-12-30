# v0.9.9d 控件核对表

覆盖主页面三个面板静态声明的 205 个带 ID 的按钮、输入框和选择器。运行时测试还检查了动态插入控件后的 ID 唯一性。下表按源码位置分组，包含直接引用与通过前缀拼接、事件委托读取的控件。引用不等于独立功能测试，动态生成的工作台、引导步骤与第三方格式组合不计入静态总数。

## 重点检查

| 操作 | 预期行为 | 回归脚本 |
|---|---|---|
| 切换对象类型、输入直径、拖动半径 | 颗粒隐藏线宽，物理直径与体素半径互相换算，锁定后禁用 | properties99d、model、display |
| 采样和交接 | 独立采样与关联版本分别可用，方向、控制点与 Tube ID 保留 | structures、linked、modal-link |
| 拾取和清洗 | 单点、双点、三点、边缘决策、撤销、分类与掩膜预览 | annotation99b、picking、relion、cleaning |
| 标签编辑 | 画笔、球形、轮廓、布尔组合、形态学、撤销和保存 | properties99d、structures、segmentation |
| 旧工程 | 旧坐标、QC 和分组重开，保存新工程 | session99、model_io |

测试数据为合成体。显示上限和单位见[中文指南](../guides/TomoSpace-v0.9.9d-zh.md)。本表用于定位控件依赖。未逐一验证所有硬件、分辨率和参数组合。

## Model（33）

| 控件 ID | 类型 | 关联模块 |
|---|---|---|
| `modName` | input | [07-model.js](../outputs/modules/07-model.js) |
| `modType` | select | [07-model.js](../outputs/modules/07-model.js) |
| `modColor` | input | [07-model.js](../outputs/modules/07-model.js) |
| `pickDiameter` | input | [07-model.js](../outputs/modules/07-model.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `modSize` | input | [07-model.js](../outputs/modules/07-model.js) |
| `modSizeBar` | input | [07-model.js](../outputs/modules/07-model.js) |
| `modWidth` | input | [07-model.js](../outputs/modules/07-model.js) |
| `modWidthBar` | input | [07-model.js](../outputs/modules/07-model.js) |
| `annReverse` | button | [07-filament.js](../outputs/modules/07-filament.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `annExtend` | button | [07-filament.js](../outputs/modules/07-filament.js) |
| `annInsert` | button | [07-filament.js](../outputs/modules/07-filament.js) |
| `annSplit` | button | [07-filament.js](../outputs/modules/07-filament.js) |
| `annJoin` | button | [07-filament.js](../outputs/modules/07-filament.js) |
| `traceTurn` | input | [07-review.js](../outputs/modules/07-review.js) |
| `traceGap` | input | [07-review.js](../outputs/modules/07-review.js) |
| `traceScan` | button | [07-review.js](../outputs/modules/07-review.js) |
| `traceNext` | button | [07-review.js](../outputs/modules/07-review.js) |
| `linkFiber` | button | [10-subvolume.js](../outputs/modules/10-subvolume.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `annSmooth` | input | [07-filament.js](../outputs/modules/07-filament.js) |
| `annStep` | input | [07-filament.js](../outputs/modules/07-filament.js), [11-handoff.js](../outputs/modules/11-handoff.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `annSample` | button | [07-filament.js](../outputs/modules/07-filament.js) |
| `annSampleAll` | button | [07-filament.js](../outputs/modules/07-filament.js) |
| `annTube` | input | [07-filament.js](../outputs/modules/07-filament.js) |
| `annTubeMask` | button | [07-filament.js](../outputs/modules/07-filament.js) |
| `annOpen` | input | [07-filament.js](../outputs/modules/07-filament.js) |
| `annFill` | button | [07-membrane.js](../outputs/modules/07-membrane.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `measureLoft` | button | [07-membrane.js](../outputs/modules/07-membrane.js) |
| `fillLoft` | button | [07-membrane.js](../outputs/modules/07-membrane.js) |
| `annMesh` | button | [07-membrane.js](../outputs/modules/07-membrane.js) |
| `modBase` | input | [07-model.js](../outputs/modules/07-model.js) |
| `modPreview` | button | [07-model.js](../outputs/modules/07-model.js) |
| `modInstance` | input | [07-model.js](../outputs/modules/07-model.js) |
| `sendParticles` | button | [07-model.js](../outputs/modules/07-model.js), [11-handoff.js](../outputs/modules/11-handoff.js), [15-annotation.js](../outputs/modules/15-annotation.js) |

## Particles（118）

| 控件 ID | 类型 | 关联模块 |
|---|---|---|
| `staColor` | select | [10-particle-colors.js](../outputs/modules/10-particle-colors.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `savePreset` | button | [11-recipes.js](../outputs/modules/11-recipes.js) |
| `loadPreset` | button | [11-recipes.js](../outputs/modules/11-recipes.js) |
| `recipeFile` | input | [11-recipes.js](../outputs/modules/11-recipes.js) |
| `cpReport` | button | [11-recipes.js](../outputs/modules/11-recipes.js), [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpDedup` | input | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpDist` | input | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpPriority` | select | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpOrient` | input | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpAngle` | input | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpScope` | select | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpSearch` | select | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpK` | input | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpRadius` | input | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpMode` | select | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpMinN` | input | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpCons` | input | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpFlipDeg` | input | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpFlip` | button | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpMask` | input | [15-annotation.js](../outputs/modules/15-annotation.js), [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpMap` | select | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `cpBoundary` | select | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpMargin` | input | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `outsideSelect` | button | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `outsideBlock` | button | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `boundaryStart` | button | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `boundaryList` | select | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `edgeBack` | button | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `edgeNext` | button | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `edgeBlock` | button | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `edgeSkip` | button | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `edgeKeep` | button | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `edgeClose` | button | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpKind` | select | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpSide` | select | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpLow` | input | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpHigh` | input | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpMeta` | input | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpScore` | input | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpLog` | input | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpDensityR` | input | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpMin` | input | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpMax` | input | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpUndo` | button | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpApply` | button | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpCSV` | button | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `cpRestore` | button | [11-cleaning-pro.js](../outputs/modules/11-cleaning-pro.js) |
| `linkAxis` | button | [10-subvolume.js](../outputs/modules/10-subvolume.js) |
| `pickRadius` | input | [03-runtime.js](../outputs/modules/03-runtime.js), [07-model.js](../outputs/modules/07-model.js), [10-subvolume.js](../outputs/modules/10-subvolume.js) |
| `pickIDs` | input | [03-runtime.js](../outputs/modules/03-runtime.js), [10-subvolume.js](../outputs/modules/10-subvolume.js) |
| `annMode` | select | [07-particles.js](../outputs/modules/07-particles.js), [10-subvolume.js](../outputs/modules/10-subvolume.js) |
| `annFlip` | button | [07-particles.js](../outputs/modules/07-particles.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `annPart` | select | [07-model.js](../outputs/modules/07-model.js), [07-particles.js](../outputs/modules/07-particles.js) |
| `annCancel` | button | [07-model.js](../outputs/modules/07-model.js), [07-particles.js](../outputs/modules/07-particles.js), [07-review.js](../outputs/modules/07-review.js), [07-segment.js](../outputs/modules/07-segment.js), [10-subvolume.js](../outputs/modules/10-subvolume.js) |
| `annContinuous` | input | [07-model.js](../outputs/modules/07-model.js), [07-particles.js](../outputs/modules/07-particles.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `annAxis` | input | [03-runtime.js](../outputs/modules/03-runtime.js), [07-filament.js](../outputs/modules/07-filament.js), [07-particles.js](../outputs/modules/07-particles.js) |
| `annDistance` | input | [07-particles.js](../outputs/modules/07-particles.js) |
| `annToMask` | button | [07-particles.js](../outputs/modules/07-particles.js), [07-segment.js](../outputs/modules/07-segment.js), [10-particle-view.js](../outputs/modules/10-particle-view.js) |
| `qcScore` | select | [07-review.js](../outputs/modules/07-review.js) |
| `qcFloor` | input | [07-review.js](../outputs/modules/07-review.js) |
| `qcMask` | select | [07-review.js](../outputs/modules/07-review.js) |
| `qcOutside` | input | [07-review.js](../outputs/modules/07-review.js) |
| `qcRadius` | input | [07-review.js](../outputs/modules/07-review.js) |
| `qcAligned` | input | [07-review.js](../outputs/modules/07-review.js) |
| `qcPreview` | button | [07-review.js](../outputs/modules/07-review.js) |
| `qcClear` | button | [07-review.js](../outputs/modules/07-review.js) |
| `qcReject` | button | [07-review.js](../outputs/modules/07-review.js) |
| `qcRemove` | button | [07-review.js](../outputs/modules/07-review.js) |
| `annRef` | select | [07-spatial.js](../outputs/modules/07-spatial.js) |
| `annRelation` | select | [07-spatial.js](../outputs/modules/07-spatial.js) |
| `annRange` | input | [07-spatial.js](../outputs/modules/07-spatial.js) |
| `annMatch` | button | [07-spatial.js](../outputs/modules/07-spatial.js) |
| `annGroup` | button | [07-spatial.js](../outputs/modules/07-spatial.js) |
| `annSpan` | input | [07-spatial.js](../outputs/modules/07-spatial.js) |
| `annNormal` | button | [07-spatial.js](../outputs/modules/07-spatial.js) |
| `annUseNormal` | button | [07-spatial.js](../outputs/modules/07-spatial.js) |
| `annDropNormal` | button | [07-spatial.js](../outputs/modules/07-spatial.js) |
| `relVersion` | select | [07-relion.js](../outputs/modules/07-relion.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `relScope` | select | [07-relion.js](../outputs/modules/07-relion.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `relFiles` | button | [07-relion.js](../outputs/modules/07-relion.js), [11-server-files.js](../outputs/modules/11-server-files.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `relFolder` | button | [07-relion.js](../outputs/modules/07-relion.js), [11-server-files.js](../outputs/modules/11-server-files.js) |
| `relInput` | input | [07-relion.js](../outputs/modules/07-relion.js), [11-server-files.js](../outputs/modules/11-server-files.js) |
| `relDir` | input | [07-relion.js](../outputs/modules/07-relion.js), [11-server-files.js](../outputs/modules/11-server-files.js) |
| `relSet` | select | [07-relion.js](../outputs/modules/07-relion.js) |
| `peetOpen` | button | [07-relion.js](../outputs/modules/07-relion.js), [11-server-files.js](../outputs/modules/11-server-files.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `peetFiles` | input | [07-relion.js](../outputs/modules/07-relion.js), [11-server-files.js](../outputs/modules/11-server-files.js) |
| `modHalf` | input | [06-gallery-view-qc.js](../outputs/modules/06-gallery-view-qc.js), [07-particles.js](../outputs/modules/07-particles.js), [07-relion.js](../outputs/modules/07-relion.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `motlSubtract` | input | [07-relion.js](../outputs/modules/07-relion.js) |
| `relOut` | input | [07-relion.js](../outputs/modules/07-relion.js) |
| `relImport` | button | [07-relion.js](../outputs/modules/07-relion.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `ioLayout` | select | [07-relion.js](../outputs/modules/07-relion.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `peetOffsets` | input | [07-relion.js](../outputs/modules/07-relion.js) |
| `ioMode` | select | [07-relion.js](../outputs/modules/07-relion.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `ioOrigin` | select | [07-relion.js](../outputs/modules/07-relion.js) |
| `ioMissing` | select | [07-relion.js](../outputs/modules/07-relion.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `relQC` | select | [07-relion.js](../outputs/modules/07-relion.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `relTangent` | input | [07-filament.js](../outputs/modules/07-filament.js), [07-relion.js](../outputs/modules/07-relion.js) |
| `relCenter` | input | [07-relion.js](../outputs/modules/07-relion.js) |
| `relFlip` | input | [07-relion.js](../outputs/modules/07-relion.js) |
| `relRoll` | select | [07-relion.js](../outputs/modules/07-relion.js) |
| `relAngle` | input | [07-relion.js](../outputs/modules/07-relion.js) |
| `relApply` | button | [02-scientific-io.js](../outputs/modules/02-scientific-io.js), [03-runtime.js](../outputs/modules/03-runtime.js), [07-relion.js](../outputs/modules/07-relion.js) |
| `filCleanSpacing` | input | [07-cleaning.js](../outputs/modules/07-cleaning.js) |
| `filCleanAngle` | input | [07-cleaning.js](../outputs/modules/07-cleaning.js) |
| `filCleanMinLen` | input | [07-cleaning.js](../outputs/modules/07-cleaning.js) |
| `filCleanAnalyze` | button | [07-cleaning.js](../outputs/modules/07-cleaning.js) |
| `filCleanFixFlip` | button | [07-cleaning.js](../outputs/modules/07-cleaning.js) |
| `filCleanReject` | button | [07-cleaning.js](../outputs/modules/07-cleaning.js) |
| `filCleanDelete` | button | [07-cleaning.js](../outputs/modules/07-cleaning.js) |
| `filFilter` | select | [07-cleaning.js](../outputs/modules/07-cleaning.js) |
| `filSelect` | button | [07-cleaning.js](../outputs/modules/07-cleaning.js) |
| `relPreview` | button | [07-relion.js](../outputs/modules/07-relion.js) |
| `relSave` | button | [07-relion.js](../outputs/modules/07-relion.js) |
| `exportManifest` | button | [07-relion.js](../outputs/modules/07-relion.js) |
| `legacyMOTL` | input | [07-particles.js](../outputs/modules/07-particles.js) |
| `annAccepted` | input | [07-particles.js](../outputs/modules/07-particles.js) |
| `annRoll` | input | [07-particles.js](../outputs/modules/07-particles.js) |
| `annExport` | button | [07-particles.js](../outputs/modules/07-particles.js) |

## Segment（54）

| 控件 ID | 类型 | 关联模块 |
|---|---|---|
| `linkMask` | button | [10-compare.js](../outputs/modules/10-compare.js), [11-handoff.js](../outputs/modules/11-handoff.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `maskLayer` | select | [04-navigate-core.js](../outputs/modules/04-navigate-core.js), [11-handoff.js](../outputs/modules/11-handoff.js) |
| `maskVisible` | input | [11-handoff.js](../outputs/modules/11-handoff.js) |
| `maskTint` | input | [04-navigate-core.js](../outputs/modules/04-navigate-core.js), [11-handoff.js](../outputs/modules/11-handoff.js) |
| `previewAlpha` | input | [11-handoff.js](../outputs/modules/11-handoff.js) |
| `showLinkedMask` | button | [04-navigate-core.js](../outputs/modules/04-navigate-core.js), [11-handoff.js](../outputs/modules/11-handoff.js) |
| `maskStyle` | select | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `maskXY` | input | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `maskXZ` | input | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `maskYZ` | input | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `mask3D` | input | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `overlayOpacity` | input | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `ballStart` | button | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `segLabel` | select | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `segName` | input | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `segNew` | button | [04-navigate-core.js](../outputs/modules/04-navigate-core.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `segBegin` | button | [04-navigate-core.js](../outputs/modules/04-navigate-core.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `labelCenters` | button | [16-shell.js](../outputs/modules/16-shell.js) |
| `guideShape` | select | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `addGuide` | button | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `inspectGuide` | button | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `removeGuide` | button | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `ballMode` | select | [03-runtime.js](../outputs/modules/03-runtime.js), [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `ballCut` | input | [03-runtime.js](../outputs/modules/03-runtime.js), [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `ballMargin` | select | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `marginValue` | input | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `ballSmooth` | input | [03-runtime.js](../outputs/modules/03-runtime.js), [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `ballFill` | input | [03-runtime.js](../outputs/modules/03-runtime.js), [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `ballRun` | button | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `annOp` | select | [07-segment.js](../outputs/modules/07-segment.js), [15-annotation.js](../outputs/modules/15-annotation.js) |
| `annOther` | select | [07-segment.js](../outputs/modules/07-segment.js) |
| `annLow` | input | [07-segment.js](../outputs/modules/07-segment.js) |
| `annHigh` | input | [07-segment.js](../outputs/modules/07-segment.js) |
| `islandSize` | input | [07-segment.js](../outputs/modules/07-segment.js) |
| `annRun` | button | [07-filament.js](../outputs/modules/07-filament.js), [07-membrane.js](../outputs/modules/07-membrane.js), [07-review.js](../outputs/modules/07-review.js), [07-segment.js](../outputs/modules/07-segment.js), [07-spatial.js](../outputs/modules/07-spatial.js) |
| `annZ` | select | [07-segment.js](../outputs/modules/07-segment.js) |
| `annJump` | button | [07-segment.js](../outputs/modules/07-segment.js) |
| `segShape` | select | [04-navigate-core.js](../outputs/modules/04-navigate-core.js), [07-segment.js](../outputs/modules/07-segment.js) |
| `segRadius` | input | [04-navigate-core.js](../outputs/modules/04-navigate-core.js), [07-segment.js](../outputs/modules/07-segment.js) |
| `segExtent` | select | [04-navigate-core.js](../outputs/modules/04-navigate-core.js), [07-segment.js](../outputs/modules/07-segment.js) |
| `segLayers` | input | [04-navigate-core.js](../outputs/modules/04-navigate-core.js), [07-segment.js](../outputs/modules/07-segment.js) |
| `segErase` | button | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `segUndo` | button | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `segOutline` | input | [03-runtime.js](../outputs/modules/03-runtime.js), [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `segOpacity` | input | [03-runtime.js](../outputs/modules/03-runtime.js), [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `segPrevious` | button | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `segNext` | button | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `segAnchor` | button | [03-bindings.js](../outputs/modules/03-bindings.js), [03-runtime.js](../outputs/modules/03-runtime.js), [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `segCancel` | button | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `segAccept` | button | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `segMrc` | button | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `segSave` | button | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `segLoad` | button | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
| `segFile` | input | [04-navigate-core.js](../outputs/modules/04-navigate-core.js) |
