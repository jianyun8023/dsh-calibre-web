# Desktop package (DeepSeek Harness 0.3.0-rc.4)

`npm ci`, `npm test`, then `mkdir -p dist && npm pack --pack-destination dist`. Install the resulting archive with DSH's Plugins page or `dsh plugin --profile desktop add /absolute/path/dsh-calibre-web-0.1.3.tgz`. Keep that archive at a stable local path for future reinstalls.

The host row is `calibre-content-server`. The desktop profile's user layer configures its trusted `baseUrl`, free loopback `nativePreviewPort`, locally generated `nativePreviewKey` (24 random bytes as 48 hex characters), and `libraryId`. Do not commit or share the local profile patch. The package does nothing before a base URL is configured.

Click **Calibre 书库** above **Settings** in the left sidebar, or press **⌘⌥⇧L** on macOS. Both open or reveal the same Browser tab for the current conversation without reloading it. It uses the standard Sidebar Browser; Agent tools stay read-only, including the title-draft command. A manually installed package may need a reopen if the running app does not refresh its client modules. Do not stop an active session just to refresh it.
