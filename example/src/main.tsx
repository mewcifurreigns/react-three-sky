import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { Test } from './Test'

const params = new URLSearchParams(location.search)
const test = params.get('test')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {test ? (
      <Test name={test} hour={Number(params.get('t') ?? 15)} view={(params.get('view') ?? 'ground') as 'ground'} />
    ) : (
      <App />
    )}
  </StrictMode>,
)
