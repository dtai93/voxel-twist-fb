# LOADSTONE — design notes

- **Load-path solver** (`game/src/sim/stability.js`): every block holds a 0–100 load value solved outward from anchors (bedrock, the world floor, a seated keystone); support passing sideways or upward decays by the block kind, so a cantilever weakens with every block it reaches out and a span only stands where both ends feed it.
- **Proof load** (`game/src/sim/proof-load.js`): the stone mule walks the span cell by cell and re-reads the solver at each step, returning `certified` only if every cell it crosses keeps its hold under the mule's weight — a span that fails drops the mule and the load becomes falling stone.
- **Span code** (`game/src/sim/span-code.js`): a run's seed, certified span and load rating are packed into a short `LS-7-SPAN13-H4` fingerprint shown on the stamp, HUD and victory card, and `?span=` decodes it back to the same valley.
- **Stability lens** (`game/src/render/stability-lens.js`): an additive face tint over exposed blocks, green where the solver is comfortable, amber where it is working and red where it is about to give way, plus a ghost of the aimed cell and its predicted verdict.
