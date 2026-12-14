// streamarr-fork: the Settings custom panels for the Streamarr and Indiearr addresses,
// installed into account.js's CUSTOM table. Moved out of src/pages/Settings/screens/account.js.
import $L from '../services/i18n.js'
import * as settings from '../state/settings.js'
import { baseUrl as streamarrBaseUrl, configuredBaseUrl as configuredStreamarrUrl } from '../services/streamarrApi.js'
import { inputBlock } from '../ui/components/settings/blocks.js'

export const installStreamarrPanels = (CUSTOM) => {
  // Streamarr's base URL. Saved to settings when the keyboard closes; the Streamarr
  // client reads it live on every call, so no restart is needed. Empty auto-derives from
  // the Jellyfin host (:8902).
  CUSTOM.streamarrPanel = (page, row, ctx) => {
    const st = page._streamarrPanel || (page._streamarrPanel = { address: configuredStreamarrUrl(settings.all().streamarrBaseUrl) })
    return inputBlock('streamarr-address', {
      sid: 'setting-streamarrAddress',
      label: $L('Streamarr Address'),
      value: st.address,
      placeholder: streamarrBaseUrl() || 'http://192.168.1.100:8902',
      purpose: 'url',
      onLive: (value) => {
        st.address = value
        page.refresh()
      },
      onDone: (value) => {
        const saved = String(value || '').trim().replace(/\/+$/, '')
        settings.set('streamarrBaseUrl', saved)
        st.address = saved
        page.refresh()
      },
    })
  }

  // Indiearr's base URL. Empty auto-derives from the Jellyfin host (:8904).
  CUSTOM.indiearrPanel = (page, row, ctx) => {
    const st = page._indiearrPanel || (page._indiearrPanel = { address: settings.all().indiearrBaseUrl || '' })
    return inputBlock('indiearr-address', {
      sid: 'setting-indiearrAddress',
      label: $L('Indiearr Address'),
      value: st.address,
      placeholder: 'http://192.168.1.100:8904',
      purpose: 'url',
      onLive: (value) => {
        st.address = value
        page.refresh()
      },
      onDone: (value) => {
        const saved = String(value || '').trim().replace(/\/+$/, '')
        settings.set('indiearrBaseUrl', saved)
        st.address = saved
        page.refresh()
      },
    })
  }
}
