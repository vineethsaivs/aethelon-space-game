import { Engine } from './core/Engine'

// Entry point. The Engine owns the renderer, the fixed-timestep loop, input,
// the post-processing chain, the debug panel, and the FPS overlay. The overnight
// build expands this into the full game (see docs/06-PHASE-PLAN.md).
const engine = new Engine()
engine.start()
