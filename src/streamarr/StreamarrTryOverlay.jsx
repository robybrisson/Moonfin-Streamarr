// streamarr-fork: the Player's Try next stream button and its note, shown while a stream
// buffers. Moved verbatim out of Player.jsx; Player passes its store and handlers.
import { Show } from 'solid-js'
import $L from '../services/i18n.js'
import Button from '../ui/components/Button.jsx'
import { uiFont } from '../ui/text.js'

const TEXT_GLOW = { color: '#000000ff', x: 0, y: 0, blur: 12 }

export default function StreamarrTryOverlay(props) {
  const s = props.s
  return (
    <view>
      <Show when={props.shown()}>
        <view
          ref={props.ref}
          x={0}
          y={900}
          width={1920}
          height={72}
          onFocusChanged={(has) => {
            s.streamarrTryFocused = has
          }}
          onEnter={() => {
            props.onTry()
            return true
          }}
          onBack={() => {
            props.onBack()
            return true
          }}
        >
          <Button x={760} y={0} w={400} label={$L('Try next stream')} focused={s.streamarrTryFocused} neutral />
        </view>
        <Show when={s.streamarrTryNote}>
          <text
            fontFamily={uiFont()}
            fontSize={28}
            lineHeight={36}
            x={0}
            y={984}
            width={1920}
            textAlign="center"
            color="#ffffffff"
            textShadow={TEXT_GLOW}
          >
            {s.streamarrTryNote}
          </text>
        </Show>
      </Show>
    </view>
  )
}
