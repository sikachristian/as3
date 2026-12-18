"""Run from the repo root after npm ci and setup. Pass the Developer ID identity as argument."""
import hashlib, pathlib, plistlib, shutil, subprocess, sys, tempfile, urllib.request
P = pathlib.Path
identity = sys.argv[1]
tmp = P(tempfile.mkdtemp(prefix='flashERAS-build-'))
print(tmp, flush=True)
app = tmp/'stage/flashERAS.app'
r = app/'Contents/Resources'
d = r/'Studio'
def run(*args):
    subprocess.run(args, check=True)
def copy(src, dest):
    dest.parent.mkdir(exist_ok=True,parents=True)
    if P(src).is_dir(): shutil.copytree(src,dest,symlinks=True,ignore=shutil.ignore_patterns('.DS_Store','.env*'))
    else: shutil.copyfile(src,dest)
def sign(path):
    run('codesign','--force','--timestamp','--options','runtime','--sign',identity,path)
def edit(p,a,b):
    p=d/p
    s=p.read_text()
    assert a in s
    p.write_text(s.replace(a,b))
for p in ['apps/desktop','apps/archive','packages/compiler','packages/runtime','packages/scene','examples','LICENSE','package.json','.tools/royale','.tools/formatter-0.9.12.jar','tools/studio.js','tools/export-mp4.js','tools/flv-cues.js','tools/import-video.js','tools/publish-audio.js']:
    copy(p,d/p)
for dep in ['playwright-core','esbuild/lib','esbuild/LICENSE.md','esbuild/package.json','@babel/parser','@jridgewell/sourcemap-codec','ag-psd/dist/bundle.js','ag-psd/LICENSE','base64-js/LICENSE','pako/LICENSE','easeljs/lib/easeljs.min.js','easeljs/LICENSE.txt']:
    copy('node_modules/'+dep,d/'node_modules'/dep)
copy('tools/mac/start-mac.mjs',d/'tools/start-mac.mjs')
copy('assets/flash-eras/flashERAS.icns',r/'flashERAS.icns')
logo=P('assets/flash-eras/Logo-Dark.svg').read_text()
import base64
uri='data:image/svg+xml;base64,'+base64.b64encode(logo.encode()).decode()
edit('apps/desktop/index.html','<svg><use href="#mark" /></svg> AS3 Studio 1.0 RC',f'<img width="246" alt="flashERAS" src="{uri}">')
edit('apps/desktop/index.html','AS3 Studio 1.0 RC','flashERAS 1.0 RC')
for file in ['apps/desktop/index.html','apps/desktop/actions.js']:
    edit(file,'Chrome DevTools','Web Inspector')
edit('apps/desktop/actions.js','open.textContent = "Open in browser";','open.textContent = "Test Movie"; open.onclick = e => { e.preventDefault(); compile(false); };')
edit('apps/desktop/index.html','class="classicExamples"','class="classicExamples" hidden')
# The packaged runtime is already present. Compile each movie offline without npm.
p=d/'packages/compiler/build.js'
s=p.read_text()
p.write_text(s[:s.index('const npm =')] + '''const consumer = resolve("build/consumer");
fs.mkdirSync(consumer);
const runtime = "packages/runtime/";
for (const file of fs.readdirSync(runtime).filter(name => name.endsWith(".js")))
  fs.copyFileSync(runtime + file, "build/site/" + (file === "index.js" ? "player.js" : file));
''' + s[s.index('const entry =\n  "import {createPlayer}'):].replace('entry.replace("./project.js", "../site/project.js")','entry.replace("./project.js", "../site/project.js").replace("@sikahaus/runtime","../site/player.js")').replace('console.log("Built dist and build/" + archive);',''))
edit('tools/studio.js','studio({ ...settings(), archive }).listen(4174, "127.0.0.1", () =>\n  console.log("Studio listening at http://127.0.0.1:4174/"),\n);','''const server = studio({ ...settings(), archive });
server.once("error", error => {
  if (error.code !== "EADDRINUSE") throw error;
  server.listen(0, "127.0.0.1");
});
server.on("listening", () => console.log(server.address().port));
server.listen(4174, "127.0.0.1");''')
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
(app/'Contents/Info.plist').write_bytes(plistlib.dumps(dict(CFBundleName='flashERAS',CFBundleDisplayName='flashERAS',CFBundleIdentifier='com.sikahaus.flasheras',CFBundleExecutable='flashERAS',CFBundlePackageType='APPL',CFBundleVersion='1010',CFBundleShortVersionString='1.0.0',CFBundleIconFile='flashERAS.icns',LSMinimumSystemVersion='14.0',NSHighResolutionCapable=True)))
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
