import { act, render } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
import { SkyContext, Store, SunRegistry } from '../src/context.js'
import type { CloudEntry, SkyContextValue } from '../src/context.js'
import type { SkyInstance } from '../src/types.js'
import { FakeSky } from './fakes.js'
import type { FakeSkyInstance } from './fakes.js'

/** A `<Sky>` context around a fresh fake sky, without `<Sky>` itself. */
export function createSkyContext(): SkyContextValue & { fake: FakeSkyInstance } {
  const fake = new FakeSky() as FakeSkyInstance
  return {
    fake,
    sky: fake as unknown as SkyInstance,
    suns: new SunRegistry(),
    clouds: new Store<CloudEntry | null>(null),
    frame: { planetCenter: null },
  }
}

/** Render `ui` inside a fake sky context. `rerender` keeps the context. */
export function renderInSky(ui: ReactElement, context = createSkyContext()) {
  const wrap = (node: ReactNode) => <SkyContext.Provider value={context}>{node}</SkyContext.Provider>
  const result = render(wrap(ui))
  return {
    ...result,
    context,
    sky: context.fake,
    rerender: (next: ReactElement) => result.rerender(wrap(next)),
  }
}

/** Let pending promises (the sky's `compileAsync`) settle inside act. */
export async function flush(): Promise<void> {
  await act(async () => {})
}
