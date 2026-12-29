# Community plugins

Open **Settings → Community plugins → Install from folder**. Select the folder containing `manifest.json`. Install registers its location on this computer for the current Workspace. The folder must stay in place outside the Workspace. Installing and opening the Workspace never run plugin code.

Review the whole folder, including dependencies, before enabling the switch. **A plugin is a trusted local program with the same file and network access as your account.** A separate process isolates crashes, but does not sandbox code. A plugin cannot be made safe by inspecting its manifest alone. To update, uninstall it, review the replacement and install again. Uninstalling keeps source and data. Disabling prevents future runs.

Run commands from the enabled plugin's settings. Heaven’s Door flushes pending edits, asks for confirmation and checks that the same Workspace is still open in a single window. It checks the installed manifest and entry file fingerprints again. Other dependencies are not fingerprinted. A running command is allowed to finish even if Settings closes.

## Write your first command

Copy [Word count](../extensions/word-count) to a new folder. Give it a unique lowercase ID, change the name and edit the command. No package manager or host changes are needed for a plain Node.js plugin.

```json
{
  "apiVersion": 1,
  "id": "hello",
  "name": "Hello",
  "version": "1.0.0",
  "commands": [{"id": "hello", "title": "Show Workspace name", "entry": "main.mjs"}]
}
```

```js
import { basename } from 'node:path'
const [root, command, dataDirectory] = process.argv.slice(2)
console.log('Hello from ' + basename(root))
```

The entry is a regular .mjs or .cjs file directly inside the plugin folder. IDs start with an ASCII lowercase letter and use lowercase letters, digits and hyphens up to 64 characters. Commands have unique IDs and may share an entry. Version 1 supports up to 32 explicit commands. No background hooks or renderer injection are available.

The host runs the entry using Electron’s Node runtime, with the plugin folder as the current directory. The arguments are the absolute Workspace folder, command ID and private per-plugin data directory under the local application profile. Store local preferences there. Never put credentials in a Workspace. Print a short result to stdout, or write a safe diagnostic to stderr and exit nonzero. Output is limited to 64 KiB and execution to two minutes. Treat files in an unfamiliar Workspace as untrusted input.
