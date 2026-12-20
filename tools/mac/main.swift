import AppKit
import WebKit

@MainActor
final class Launcher: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate, NSWindowDelegate {
    let server = Process()
    let input = Pipe()
    let output = Pipe()
    private var editor: URL?
    private var openPanel: NSOpenPanel?
    var quitting = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        setupWindow()
        let root = Bundle.main.resourceURL!
        server.executableURL = root.appendingPathComponent("node")
        server.currentDirectoryURL = root.appendingPathComponent("Studio")
        server.arguments = ["tools/start-mac.mjs"]
        server.environment = ["HOME": NSHomeDirectory(), "TMPDIR": NSTemporaryDirectory(),
            "PATH": "/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin",
            "JAVA_HOME": root.appendingPathComponent("Java/Contents/Home").path,
            "ESBUILD_BINARY_PATH": root.appendingPathComponent("esbuild").path]
        server.standardInput = input
        server.standardOutput = output
        server.terminationHandler = { _ in
            DispatchQueue.main.async {
                if !self.quitting { self.fail("The local editor stopped. Quit any other copy of flashERAS and try again.") }
            }
        }
        do { try server.run() } catch { fail(error.localizedDescription); return }
        let stream = output
        DispatchQueue.global().async {
            let data = stream.fileHandleForReading.availableData
            guard let line = String(data: data, encoding: .utf8),
                  let launch = URL(string: line.trimmingCharacters(in: .whitespacesAndNewlines)),
                  launch.scheme == "http", launch.host == "127.0.0.1",
                  launch.port != nil, launch.path == "/", launch.fragment?.isEmpty == false
            else {
                DispatchQueue.main.async {
                    if !self.quitting { self.fail("The local editor did not return a valid launch address.") }
                }
                return
            }
            DispatchQueue.main.async {
                self.editor = launch
                self.web.load(URLRequest(url: launch))
            }
        }
    }
    let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1420, height: 900),
                          styleMask: [.titled, .resizable, .closable, .miniaturizable],
                          backing: .buffered, defer: false)
    private var web = WKWebView()
    var saves: [ObjectIdentifier: (URL, URL)] = [:]

    private func attachEditor() {
        web.isInspectable = true
        web.uiDelegate = self
        web.navigationDelegate = self
        window.contentView = web
        window.makeFirstResponder(web)
    }

    private func restartEditor(_ launch: URL) {
        // Loading a URL that differs only by its fragment can leave a hung
        // document in place. A fresh view also starts with clean modal state.
        web.navigationDelegate = nil
        web.uiDelegate = nil
        web = WKWebView(frame: web.bounds)
        attachEditor()
        web.load(URLRequest(url: launch))
    }

    func setupWindow() {
        window.title = "flashERAS"
        window.appearance = NSAppearance(named: .darkAqua)
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.contentMinSize = NSSize(width: 960, height: 620)
        window.center()
        window.setFrameAutosaveName("flashERAS Main")
        attachEditor()
        let bar = NSMenu()
        func menu(_ name: String) -> NSMenu {
            let m = NSMenu(title: name)
            bar.addItem(withTitle: name, action: nil, keyEquivalent: "").submenu = m
            return m
        }
        let main = menu("flashERAS")
        main.addItem(withTitle: "About flashERAS", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        main.addItem(.separator())
        main.addItem(withTitle: "Hide flashERAS", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        main.addItem(withTitle: "Quit flashERAS", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let file = menu("File")
        for (name, key, id) in [("New Project…","n","blank"), ("Open Project…","o","open"),
                               ("Projects","","projects"), ("Save","s","save"), ("Save As…","S","saveAs"),
                               ("Export Project…","E","downloadProject"), ("Export Video…","M","renderVideo"), ("Test Movie","r","test"), ("Publish…","P","publish")] {
            let item = file.addItem(withTitle: name, action: #selector(command(_:)), keyEquivalent: key)
            item.target = self
            item.representedObject = id
        }
        file.addItem(.separator())
        file.addItem(withTitle: "Close Window", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        let edit = menu("Edit")
        for (name,key,action) in [("Undo","z","undo:"),("Redo","Z","redo:"),("Cut","x","cut:"),
                                  ("Copy","c","copy:"),("Paste","v","paste:"),("Select All","a","selectAll:")] {
            if ["Undo","Redo"].contains(name) {
                let item = edit.addItem(withTitle: name, action: #selector(command(_:)), keyEquivalent: key)
                item.target = self
                item.representedObject = name.lowercased()
            } else {
                edit.addItem(withTitle: name, action: Selector(action), keyEquivalent: key)
            }
        }
        let windows = menu("Window")
        windows.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windows.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        windows.addItem(.separator())
        windows.addItem(withTitle: "Reload Editor…", action: #selector(reloadEditor), keyEquivalent: "").target = self
        NSApp.windowsMenu = windows
        NSApp.mainMenu = bar
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    // This native action stays available even if the web content can't handle
    // a command. Keep the original launch URL private to the launcher.
    @objc func reloadEditor() {
        guard let launch = editor, !quitting, window.attachedSheet == nil else { return }
        let alert = NSAlert()
        alert.messageText = "Reload the editor?"
        alert.informativeText = "This returns to Projects. Unsaved edits and unfinished exports may be lost."
        alert.addButton(withTitle: "Keep Editing")
        alert.addButton(withTitle: "Reload")
        alert.beginSheetModal(for: window) { result in
            if result == .alertSecondButtonReturn {
                self.restartEditor(launch)
            }
        }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        guard webView === web, let launch = editor, !quitting else { return }
        restartEditor(launch)
    }

    @objc func command(_ item: NSMenuItem) {
        guard let id = item.representedObject as? String else { return }
        web.evaluateJavaScript("""
        (() => {
          if ('\(id)' === 'renderVideo' && !document.getElementById('work').hidden && !document.querySelector('dialog[open]')) {
            document.dispatchEvent(new Event('flashERAS-export'));
            return;
          }
          const target = document.getElementById('\(id)');
          if (['undo','redo'].includes(target?.id) &&
              document.activeElement?.matches('input,textarea,[contenteditable=true]')) {
            document.execCommand(target.id);
            return;
          }
          if (!target || document.querySelector('dialog[open]')) return;
          if (document.getElementById('work').hidden && !['blank','open'].includes(target.id)) return;
          document.activeElement?.blur();
          target.click();
        })()
        """)
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        NSApp.terminate(nil)
        return false
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if quitting || editor == nil { return .terminateNow }
        let alert = NSAlert()
        alert.messageText = "Quit flashERAS?"
        alert.informativeText = "Save your project and finish any exports before quitting."
        alert.addButton(withTitle: "Keep Editing")
        alert.addButton(withTitle: "Quit")
        return alert.runModal() == .alertSecondButtonReturn ? .terminateNow : .terminateCancel
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable ([URL]?) -> Void) {
        // WebKit waits for a reply to every request, even a second click
        // while a sheet is already being presented.
        guard openPanel == nil, window.attachedSheet == nil else {
            completionHandler(nil)
            return
        }
        let panel = NSOpenPanel()
        openPanel = panel
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.canChooseFiles = !parameters.allowsDirectories
        panel.beginSheetModal(for: window) { result in
            self.openPanel = nil
            completionHandler(result == .OK ? panel.urls : nil)
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable () -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.beginSheetModal(for: window) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        let target = action.request.url
        let editorNavigation = target?.scheme == editor?.scheme &&
            target?.host == editor?.host && target?.port == editor?.port &&
            target?.path == "/"
        if action.shouldPerformDownload && action.request.url?.scheme == "blob" {
            decisionHandler(.download)
        } else if action.targetFrame?.isMainFrame == false || editorNavigation {
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    // WebKit requires a nonexistent destination. Stage the download before replacing a user-selected file.
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping @MainActor @Sendable (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.canCreateDirectories = true
        panel.beginSheetModal(for: window) { result in
            guard result == .OK, let dest = panel.url else { completionHandler(nil); return }
            let tmp = dest.deletingLastPathComponent().appendingPathComponent(".flashERAS-" + UUID().uuidString)
            self.saves[ObjectIdentifier(download)] = (tmp, dest)
            completionHandler(tmp)
        }
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let (tmp,dest) = saves.removeValue(forKey: ObjectIdentifier(download)) else { return }
        do {
            let fm = FileManager.default
            if fm.fileExists(atPath: dest.path) { _ = try fm.replaceItemAt(dest, withItemAt: tmp) }
            else { try fm.moveItem(at: tmp, to: dest) }
        } catch {
            try? FileManager.default.removeItem(at: tmp)
            NSApp.presentError(error)
        }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        guard let (tmp,_) = saves.removeValue(forKey: ObjectIdentifier(download)) else { return }
        try? FileManager.default.removeItem(at: tmp)
        NSApp.presentError(error)
    }

    func fail(_ message: String) {
        quitting = true
        let alert = NSAlert()
        alert.messageText = "flashERAS could not start"
        alert.informativeText = message
        alert.runModal()
        NSApp.terminate(nil)
    }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        window.makeKeyAndOrderFront(nil)
        return true
    }
    func applicationWillTerminate(_ notification: Notification) {
        guard !quitting else { return }
        quitting = true
        input.fileHandleForWriting.closeFile()
    }
}
let app = NSApplication.shared
let launcher = Launcher()
app.delegate = launcher
app.setActivationPolicy(.regular)
app.run()
