import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ComponentProps } from 'react'
import { fn } from 'storybook/test'
import { Sky, SkyGround, SkySun } from 'react-three-sky'
import { SkyEditor } from 'react-three-sky/editor'
import { SkyEffects } from 'react-three-sky/effects'
import { Ridge, Stage } from './Stage'

type Args = ComponentProps<typeof SkyEditor>

/**
 * The `@pmndrs/sky` grade and atmosphere editor over the live sky. Author a
 * grade, then save what `onCommit` / `onSettingsCommit` report into your props.
 */
const meta = {
  title: 'Tools/SkyEditor',
  component: SkyEditor,
  args: { open: true, layout: 'floating', onCommit: fn(), onSettingsCommit: fn(), onFocusChange: fn() },
  argTypes: {
    layout: { control: 'inline-radio', options: ['floating', 'embedded'] },
    container: { table: { disable: true } },
    capabilities: { table: { disable: true } },
    acquireSunControl: { table: { disable: true } },
    ref: { table: { disable: true } },
  },
  render: (editor) => (
    <Stage view="horizon">
      <Sky timeOfDay={17.5}>
        <SkySun />
        <SkyGround size={12000} color="#4d5a40" />
        <SkyEffects />
        <SkyEditor {...editor} />
      </Sky>
      <Ridge />
    </Stage>
  ),
} satisfies Meta<Args>

export default meta
type Story = StoryObj<typeof meta>

export const Open: Story = {}
