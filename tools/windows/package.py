"""Build the per-user Windows x64 installer on Windows or a Mono build host."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tarfile
import zipfile

sys.dont_write_bytecode = True
here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent))
from desktop import copy, stage_studio

root = here.parents[1]
work = root / '.tools/windows'
stage = work / 'payload'
out = root / 'artifacts/windows'
installer = 'flashERAS-1.0-RC-Setup-x64.exe'
windows = os.name == 'nt'


def sha256(path):
    digest = hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def fetch(name, url, expected):
    path = work / name
    if not path.exists() or sha256(path) != expected:
        print('Fetching ' + name, flush=True)
        subprocess.run(['curl.exe' if windows else 'curl', '--proto', '=https',
                        '--proto-redir', '=https', '--fail', '--silent', '--show-error',
                        '--location', '--retry', '3', '-o', str(path), url], check=True)
    if sha256(path) != expected:
        raise ValueError('Checksum mismatch for ' + name)
    return path


def runtimes():
    node = fetch('node.zip', 'https://nodejs.org/dist/v24.22.1/node-v24.22.1-win-x64.zip',
                 'd2046d28c2c3dcd211ac5145c0bf30e2047ef9dfb306693c8c6e2eccd8b95fa5')
    with zipfile.ZipFile(node) as z:
        for src, dest in [('node.exe', 'node.exe'), ('LICENSE', 'Node-LICENSE.txt')]:
            (stage / dest).write_bytes(z.read('node-v24.22.1-win-x64/' + src))

    jre = fetch('temurin.zip',
                'https://github.com/adoptium/temurin17-binaries/releases/download/'
                'jdk-17.0.21.1%2B2/OpenJDK17U-jre_x64_windows_hotspot_17.0.21.1_2.zip',
                '739d8f2fd286dc2736d55cc8c9260980baefd275ad48cda242335bb0f08e0795')
    with zipfile.ZipFile(jre) as z:
        z.extractall(stage)
    (stage / 'jdk-17.0.21.1+2-jre').rename(stage / 'Java')

    if json.loads(Path('node_modules/esbuild/package.json').read_text())['version'] != '0.28.2':
        raise ValueError('Update the Windows esbuild pin to match package-lock.json')
    binary = fetch('esbuild.tgz', 'https://registry.npmjs.org/@esbuild/win32-x64/-/win32-x64-0.28.2.tgz',
                   '7286c3611b6f1f4c4d9ec90adcbc478407ff0d28ead96567f361d53e67613e19')
    with tarfile.open(binary) as t:
        (stage / 'esbuild.exe').write_bytes(t.extractfile('package/esbuild.exe').read())

    sdk = fetch('webview2.nupkg', 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/'
                '1.0.3405.78/microsoft.web.webview2.1.0.3405.78.nupkg',
                'd035807b2aaba871e8c014759626f566e96934e6ce6f0587056ee81d5228c373')
    with zipfile.ZipFile(sdk) as z:
        for name in ['Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll']:
            (stage / name).write_bytes(z.read('lib/net462/' + name))
        (stage / 'WebView2Loader.dll').write_bytes(z.read('runtimes/win-x64/native/WebView2Loader.dll'))
        for name in ['LICENSE.txt', 'NOTICE.txt']:
            (stage / ('WebView2-' + name)).write_bytes(z.read(name))
    fetch('MicrosoftEdgeWebview2Setup.exe',
          'https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/'
          '4bc20d94-f9f6-4fe1-bc75-0d3a6987e74e/MicrosoftEdgeWebview2Setup.exe',
          '8d44f412d5e751fa5b8c894c4454897f575a9be2872d6a50a50df41bf9639309')


def icon():
    # The Mac icon already contains the original PNGs. Wrap those exact bytes in ICO.
    images = {}
    with Path('assets/flash-eras/flashERAS.icns').open('rb') as f:
        f.read(8)
        while True:
            header = f.read(8)
            if not header:
                break
            data = f.read(struct.unpack('>I', header[4:])[0] - 8)
            if data.startswith(b'\x89PNG'):
                w, h = struct.unpack('>II', data[16:24])
                if w == h and w <= 256:
                    images[w] = data
    if not {32, 64, 128, 256}.issubset(images):
        raise ValueError('Expected 32, 64, 128 and 256 pixel icons')
    offset = 6 + 16 * len(images)
    with (work / 'flashERAS.ico').open('wb') as f:
        f.write(struct.pack('<HHH', 0, 1, len(images)))
        for w, image in sorted(images.items()):
            f.write(struct.pack('<BBBBHHII', w % 256, w % 256, 0, 0, 1, 32, len(image), offset))
            offset += len(image)
        for _, image in sorted(images.items()):
            f.write(image)


def launcher():
    csc = (str(Path(os.environ['SystemRoot']) / 'Microsoft.NET/Framework64/v4.0.30319/csc.exe')
           if windows else 'mcs')
    subprocess.run([
        csc, '-nologo', '-target:winexe', '-platform:x64', '-optimize+', '-warnaserror+',
        '-win32icon:../flashERAS.ico', '-out:flashERAS.exe',
        '-r:System.Drawing.dll', '-r:System.Windows.Forms.dll',
        '-r:Microsoft.Web.WebView2.Core.dll', '-r:Microsoft.Web.WebView2.WinForms.dll',
        str(here / 'Launcher.cs'),
    ], cwd=stage, check=True)
    copy(here / 'flashERAS.exe.config', stage / 'flashERAS.exe.config')


def package():
    # Never recursively delete a directory that might also contain user files.
    entries = sorted(stage.rglob('*'), reverse=True)
    with (work / 'RemoveFiles.nsh').open('w', encoding='utf-8-sig') as script:
        for path in entries:
            rel = str(path.relative_to(stage)).replace('/', '\\').replace('$', '$$')
            if path.is_symlink() or path.name.startswith('.env'):
                raise ValueError('Unexpected file: ' + rel)
            command = 'RMDir' if path.is_dir() else 'Delete'
            script.write(f'{command} "$INSTDIR\\{rel}"\n')
    makensis = shutil.which('makensis')
    if not makensis and windows:
        makensis = str(Path(os.environ['ProgramFiles(x86)']) / 'NSIS/makensis.exe')
    if not makensis:
        raise RuntimeError('Install NSIS 3 before packaging')
    flag = '/' if windows else '-'
    subprocess.run([makensis, flag + 'NOCD', flag + 'V2',
                    flag + 'DOUTPUT=' + str(out / installer), str(here / 'setup.nsi')],
                   cwd=work, check=True)
    digest = sha256(out / installer)
    (out / 'SHA256.txt').write_text(f'{digest}  {installer}\n', encoding='ascii')
    print(out / installer, digest, flush=True)


if __name__ == '__main__':
    os.chdir(root)
    out.mkdir(parents=True, exist_ok=True)
    if stage.exists():
        shutil.rmtree(stage)
    stage_studio(stage / 'Studio', 'Edge DevTools')
    runtimes()
    icon()
    launcher()
    package()
