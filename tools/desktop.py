"""Shared, explicit file list for the macOS and Windows desktop applications."""
from pathlib import Path
from shutil import copyfile, copytree, ignore_patterns


def copy(src, dest):
    dest.parent.mkdir(exist_ok=True, parents=True)
    if Path(src).is_dir():
        copytree(src, dest, symlinks=True,
                 ignore=ignore_patterns('.DS_Store', '.env*', '__pycache__'))
    else:
        copyfile(src, dest)


def stage_studio(dest, inspector):
    for path in (
        'apps/desktop', 'apps/archive', 'packages/compiler', 'packages/runtime',
        'packages/scene', 'examples', 'LICENSE', 'package.json', '.tools/royale',
        '.tools/formatter-0.9.12.jar', 'tools/studio.js', 'tools/start-desktop.mjs',
        'tools/npm.js', 'tools/export-mp4.js', 'tools/flv-cues.js', 'tools/import-video.js',
        'tools/publish-audio.js', 'demos/cutroom/Studio.cutroom',
        'assets/flash-eras/Logo-Dark.svg', 'assets/flash-eras/Icon.svg',
    ):
        copy(path, dest / path)
    for dep in (
        'playwright-core', 'esbuild/lib', 'esbuild/LICENSE.md', 'esbuild/package.json',
        '@babel/parser', '@jridgewell/sourcemap-codec', 'ag-psd/dist/bundle.js',
        'ag-psd/LICENSE', 'base64-js/LICENSE', 'pako/LICENSE', 'easeljs/lib/easeljs.min.js',
        'easeljs/LICENSE.txt', '@ruffle-rs/ruffle',
    ):
        path = Path('node_modules') / dep
        copy(path, dest / path)

    def edit(name, old, new):
        path = dest / 'apps/desktop' / name
        text = path.read_text(encoding='utf-8')
        if old not in text:
            raise ValueError(f'Unexpected desktop template in {name}: {old}')
        path.write_text(text.replace(old, new), encoding='utf-8')

    for name in ('index.html', 'actions.js'):
        edit(name, 'Chrome DevTools', inspector)
    edit('actions.js', 'open.textContent = "Open in browser";',
         'open.textContent = "Test Movie"; open.onclick = e => { e.preventDefault(); compile(false); };')
    edit('index.html', 'class="classicExamples"', 'class="classicExamples" hidden')
    with (dest / 'apps/desktop/project-chooser.js').open('a', encoding='utf-8') as module:
        module.write('\n' + Path('tools/desktop-commands.js').read_text(encoding='utf-8'))
