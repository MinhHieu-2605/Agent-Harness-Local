# UI frame-rate preference
User selected performance/FPS30,60,120, rather than animation speed. Add Performance in Appearance with three radio cards, default60, immediate apply and per-device persistence. English/Vietnamese and all trusted UI windows share preferences.

Approach: one paced animation-frame queue in trusted UI renderers, preserving callback/cancellation semantics and timestamps. CSS/Web Animations use WebKit's native Animation.frameRate where available; enable only WebAnimationsCustomFrameRate in local UI webviews through the public optional feature API. Fallback samples owned CSS animations at the same queue cadence when that API is unavailable. No animation duration changes. No busy idle loop. Website webviews, videos and OS refresh settings are outside this preference.

Limits: configured FPS is a target upper update cadence, constrained by display/native engine/power limits, not a claim that hardware produces120 FPS. Input, storage and shell IO remain unthrottled. Settings patch must preserve unrelated native settings and propagate to main/chat/browser chrome/terminal windows.
