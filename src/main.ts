import { Game } from './game'

// Entry point. The Game owns the renderer, the fixed-timestep loop, input, the
// post chain, the camera rig, the world, and the state machine. A soft boot guard
// surfaces a fatal init error on screen instead of a blank canvas (docs/05 s9).
try {
  const game = new Game()
  game.start()
} catch (err) {
  const message = err instanceof Error ? (err.stack ?? err.message) : String(err)
  console.error('[AETHELON] boot failed:', err)
  const pre = document.createElement('pre')
  pre.style.cssText =
    'position:fixed;inset:0;color:#ff8a8a;background:#0a0306;padding:24px;font:12px/1.5 ui-monospace,monospace;z-index:99;white-space:pre-wrap;overflow:auto'
  pre.textContent = 'AETHELON failed to start:\n\n' + message
  document.body.appendChild(pre)
}
