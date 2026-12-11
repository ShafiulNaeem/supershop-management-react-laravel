import { Warp } from '@paper-design/shaders-react'
import type { Theme } from '@/lib/theme'

// The same moving navy-and-gold swirl as the HMS sign-in page (hms components/animate/wrap-shader.tsx).
const DARK_COLORS = ['hsl(209, 89%, 12%)', 'hsl(33, 40%, 40%)', 'hsl(209, 78%, 25%)', 'hsl(32, 50%, 52%)']
const LIGHT_COLORS = ['hsl(210, 45%, 96%)', 'hsl(34, 55%, 78%)', 'hsl(204, 44%, 82%)', 'hsl(31, 58%, 69%)']

export default function WarpBackground({ theme }: { theme: Theme }) {
  return (
    <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
      <Warp
        style={{ height: '100%', width: '100%' }}
        proportion={0.45}
        softness={1}
        distortion={0.25}
        swirl={0.8}
        swirlIterations={10}
        shape="checks"
        shapeScale={0.1}
        scale={1}
        rotation={0}
        speed={0.4}
        colors={theme === 'light' ? LIGHT_COLORS : DARK_COLORS}
      />
    </div>
  )
}
