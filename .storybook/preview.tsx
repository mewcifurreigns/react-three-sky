import type { Preview } from '@storybook/react-vite'

const preview: Preview = {
  parameters: {
    layout: 'fullscreen',
    controls: { expanded: true, sort: 'requiredFirst' },
  },
  decorators: [
    (Story) => (
      <div style={{ width: '100vw', height: '100vh', background: '#000' }}>
        <Story />
      </div>
    ),
  ],
}

export default preview
