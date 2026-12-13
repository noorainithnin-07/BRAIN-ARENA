#!/usr/bin/env python3
"""Bundle all views into ONE self-contained demo page (simulated backend, no server)."""
import pathlib, sys
root = pathlib.Path(__file__).resolve().parent.parent
docs = root / 'docs'
read = lambda p: (docs / p).read_text().replace('</script', '<\\/script')
js = ''.join(f'<script>\n{read(p)}\n</script>\n' for p in ['vendor/qrcode.js','js/core.js','js/backend-demo.js','js/sync.js','js/media.js','js/art.js','js/player.js','js/projector.js','js/host.js'])
shell = (root / 'scripts' / 'demo-shell.html').read_text()
out = root / 'dist' / 'brain-arena-demo.html'
out.parent.mkdir(exist_ok=True)
out.write_text(shell.replace('/*CSS*/', (docs / 'css/app.css').read_text()).replace('<!--JS-->', js))
print(out, out.stat().st_size)
