# v0.9.6 priorities

Validate particle formats and coordinate conventions against external reference fixtures. Include grid transforms, handedness, angle priors, round trips and reproducible tolerances. Benchmark real Windows SSH sessions and isolate remaining UI globals. Earlier milestones follow.

# Annotation priority

See the [shared redesign backlog](docs/ANNOTATION.md) and [particle picking contract](docs/PARTICLE-PICKING.md). Refactor Segment and Model together, then prioritize center-only and tail-first picking.

# Evaluation milestones

1. Measure first preview, scrolling, switching and peak memory on Windows integrated graphics and an Ubuntu SSH session. Compare cold and warm starts.
2. Verify project recovery after disconnects, stale links, read-only sources and failed writes. Exercise repeat imports and QC round trips at scale.
3. Check IMOD and RELION coordinates against paired landmarks before extending particle workflows. Design multi-user locking before concurrent writes.
