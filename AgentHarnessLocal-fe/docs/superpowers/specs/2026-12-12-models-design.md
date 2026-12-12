# Models and API settings

The personal desktop app stores server connections locally through its existing Rust storage. A server may be on this computer, LAN, VPN or in the cloud. API keys are masked by default, with an eye button to reveal them while editing. No account integration or cloud synchronization is added.

Settings → Models contains an API connections table and a separate available-models table. Add/edit connection and add/edit model are separate child dialogs; cancel leaves saved data untouched. Deletion requires confirmation and removing a connection removes its models. Each model declares an exact API model ID, display name and Thinking capability. The default model is used for new chats.

The chat toolbar uses an app popover to select configured models and a Thinking switch. Selection and Thinking are stored per session; choosing an unsupported model turns Thinking off. New chats snapshot the default. Main and detached chats share the catalog through preference notifications, which carry no API keys. Native browser/terminal UI preferences do not expose the catalog.

This iteration configures the UI and persists settings. It does not send inference requests, validate server-side capabilities or simulate successful connection tests. A short notice communicates that scope.

The implementation reuses the existing Rust settings store rather than introducing a standalone backend or operating-system keyring. Model saves join the existing close-flush barrier and reload persisted state after saving to avoid retaining an older cross-window snapshot. API credentials remain in local app data, outside the source tree.
