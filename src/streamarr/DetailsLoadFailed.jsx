// streamarr-fork: what a Details page shows when its record can't be loaded: the problem and a Retry
// button. Always mounted, so the page can focus it as soon as it shows.
import $L from '../services/i18n.js'
import { createSignal } from 'solid-js'
import { hex } from '../ui/color.js'
import { fontFor } from '../ui/text.js'
import { theme } from '../ui/theme.js'
import { textWidth } from '../ui/components/details/measure.js'

export default function DetailsLoadFailed(props) {
  const [focused, setFocused] = createSignal(false)
  const title = $L('Failed to load details')
  const retry = $L('Retry')
  // Measured again as it shows, when the fonts are in.
  const width = () => (props.shown ? Math.round(textWidth(retry, 28)) + 98 : 200)
  return (
    <view alpha={props.shown ? 1 : 0}>
      <text x={960} y={465} mountX={0.5} fontFamily={fontFor(title)} fontSize={28} color="#ffffffcc">
        {title}
      </text>
      <view
        ref={props.ref}
        x={960 - width() / 2}
        y={530}
        width={width()}
        height={67}
        borderRadius={8}
        color={focused() ? theme().accentA(0.4) : '#ffffff1a'}
        border={{ width: 1, color: hex(focused() ? theme().accent : '#ffffff4d') }}
        onFocusChanged={setFocused}
        onPointerOver={(n) => props.shown && n.setFocus()}
        onEnter={() => {
          if (props.shown) props.onRetry()
          return true
        }}
      >
        <text x={width() / 2} y={17} mountX={0.5} fontFamily={fontFor(retry)} fontSize={28} color="#ffffffff">
          {retry}
        </text>
      </view>
    </view>
  )
}
