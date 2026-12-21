"""Run from the repo root after npm ci and setup. Pass the Developer ID identity as argument."""
import hashlib, pathlib, plistlib, shutil, subprocess, sys, tempfile, urllib.request
sys.dont_write_bytecode = True
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from desktop import copy, stage_studio
P = pathlib.Path
identity = sys.argv[1]
tmp = P(tempfile.mkdtemp(prefix='flashERAS-build-'))
print(tmp, flush=True)
app = tmp/'stage/flashERAS.app'
r = app/'Contents/Resources'
d = r/'Studio'
def run(*args):
    subprocess.run(args, check=True)
def sign(path):
    run('codesign','--force','--timestamp','--options','runtime','--sign',identity,path)
stage_studio(d, 'Web Inspector')
copy('assets/flash-eras/flashERAS.icns',r/'flashERAS.icns')
copy(P(P('.tools/java-home').read_text().strip()).parents[1],r/'Java')
run('lipo',shutil.which('node'),'-thin','arm64','-output',r/'node')
run('codesign','--verify','--strict',r/'node')
version=subprocess.check_output(['node','-v'],text=True).strip()
license=urllib.request.urlopen('https://raw.githubusercontent.com/nodejs/node/'+version+'/LICENSE').read()
assert hashlib.sha256(license).hexdigest()=='5888dbb9a1d2b18f2c3e6c5f6af1b39de658372b402a0577b002777f14c62ace'
(r/'Node-LICENSE.txt').write_bytes(license)
copy('node_modules/@esbuild/darwin-arm64/bin/esbuild',r/'esbuild')
(r/'esbuild').chmod(0o755)
sign(r/'esbuild')
exe=app/'Contents/MacOS/flashERAS'
exe.parent.mkdir()
run('swiftc','-swift-version','6','-O','-target','arm64-apple-macosx14.0','tools/mac/main.swift','-o',exe)
(app/'Contents/Info.plist').write_bytes(plistlib.dumps(dict(CFBundleName='flashERAS',CFBundleDisplayName='flashERAS',CFBundleIdentifier='com.sikahaus.flasheras',CFBundleExecutable='flashERAS',CFBundlePackageType='APPL',CFBundleVersion='1019',CFBundleShortVersionString='1.0.0',CFBundleIconFile='flashERAS.icns',LSMinimumSystemVersion='14.0',NSHighResolutionCapable=True)))
sign(app)
run('codesign','--verify','--deep','--strict','--verbose=2',app)
(tmp/'stage/Applications').symlink_to('/Applications')
(tmp/'stage/Read Me.txt').write_text("""flashERAS 1.0 RC   •   Apple silicon, macOS 14 or later

Drag flashERAS to Applications and open it. The editor runs in its own macOS window using Apple WebKit. No browser installation is required. Save your work before quitting. Use File > Export Project to keep a separate .as3studio file. Projects saved to the local archive remain available. Browser-only drafts stay in your previous browser.

Node, Java and Apache Royale are included. Install FFmpeg and ffprobe separately for media conversions such as MP4 export. Keep original FLA files. Recovery is experimental.
""")
out=tmp/'flashERAS-1.0-RC-arm64.dmg'
run('hdiutil','create','-srcfolder',tmp/'stage','-volname','flashERAS 1.0 RC','-fs','HFS+','-format','UDZO',out)
sign(out)
run('codesign','--verify','--strict','--verbose=2',out)
print(out)
