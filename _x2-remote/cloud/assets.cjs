// Explicit allowlist. The Worker needs the remote and its preview images only.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const output = path.join(root, '.assets');
fs.mkdirSync(path.join(output, 'stills'), { recursive: true });
for (const file of ['index.html', 'remote.css', 'remote.js']) {
    fs.copyFileSync(path.join(root, 'phone', file), path.join(output, file));
}
for (const file of fs.readdirSync(path.join(root, 'stills'))) {
    if (/^[a-z0-9-]+\.jpg$/.test(file)) {
        fs.copyFileSync(path.join(root, 'stills', file), path.join(output, 'stills', file));
    }
}
