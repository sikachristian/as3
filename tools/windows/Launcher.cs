using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("flashERAS")]
[assembly: AssemblyCompany("sikahaus")]
[assembly: AssemblyProduct("flashERAS")]
[assembly: AssemblyVersion("1.0.0.1017")]
[assembly: AssemblyInformationalVersion("1.0 RC")]

sealed class Launcher : Form
{
    readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    readonly string profile = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "flashERAS", "WebView2");
    readonly Dictionary<Keys, Action> shortcuts = new Dictionary<Keys, Action>();
    readonly Process server = new Process();
    readonly MenuStrip menus = new MenuStrip();
    WebView2 web;
    Uri editor;
    bool closing, restarting, prompting;
    const Keys Ctrl = Keys.Control, Shift = Keys.Shift;

    [STAThread]
    static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool first;
        using (var mutex = new Mutex(false, @"Local\sikahaus.flashERAS", out first))
        {
            if (!first) {
                MessageBox.Show("flashERAS is already open or being updated.", "flashERAS");
                return;
            }
            using (var window = new Launcher()) Application.Run(window);
        }
    }

    Launcher()
    {
        Text = "flashERAS";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(30, 32, 36);
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoScaleDimensions = new SizeF(96, 96);
        var area = Screen.PrimaryScreen.WorkingArea;
        MinimumSize = new Size(Math.Min(960, area.Width), Math.Min(620, area.Height));
        Size = new Size(Math.Min(1420, area.Width), Math.Min(900, area.Height));
        MainMenuStrip = menus;
        Controls.Add(menus);
        var file = AddMenu("&File");
        Command(file, "&New Project…", "blank", Ctrl | Keys.N);
        Command(file, "&Open Project…", "open", Ctrl | Keys.O);
        Command(file, "Projects", "projects", Keys.None);
        Command(file, "&Save", "save", Ctrl | Keys.S);
        Command(file, "Save &As…", "saveAs", Ctrl | Shift | Keys.S);
        Command(file, "&Export Project…", "downloadProject", Ctrl | Shift | Keys.E);
        Command(file, "Export &Video…", "renderVideo", Ctrl | Shift | Keys.M);
        Command(file, "&Test Movie", "test", Ctrl | Keys.R);
        Command(file, "&Publish…", "publish", Ctrl | Shift | Keys.P);
        file.DropDownItems.Add(new ToolStripSeparator());
        Add(file, "E&xit", Close, Ctrl | Keys.Q);
        var edit = AddMenu("&Edit");
        Command(edit, "&Undo", "undo", Ctrl | Keys.Z);
        Command(edit, "&Redo", "redo", Ctrl | Keys.Y);
        shortcuts[Ctrl | Shift | Keys.Z] = shortcuts[Ctrl | Keys.Y];
        edit.DropDownItems.Add(new ToolStripSeparator());
        foreach (var item in new [] { "Cut", "Copy", "Paste", "Select All" }) {
            string id = item == "Select All" ? "selectAll" : item.ToLowerInvariant();
            Command(edit, item, id, Keys.None);
        }
        var window = AddMenu("&Window");
        Add(window, "&Minimize", () => WindowState = FormWindowState.Minimized, Keys.None);
        Add(window, "&Zoom", () => WindowState = WindowState == FormWindowState.Maximized ?
            FormWindowState.Normal : FormWindowState.Maximized, Keys.None);
        Add(window, "&Reload Editor…", () => {
            if (editor != null && !restarting && Confirm(
                "Reload the editor? Unsaved edits and unfinished exports may be lost."))
                Restart();
        }, Keys.None);
        var help = AddMenu("&Help");
        Add(help, "&Developer Tools", () => {
            if (web != null && web.CoreWebView2 != null) web.CoreWebView2.OpenDevToolsWindow();
        }, Keys.F12);
        Add(help, "&About flashERAS", () => MessageBox.Show(this,
            "flashERAS 1.0 RC\r\nWindows x64  ·  Build 1017\r\nsikahaus", Text), Keys.None);
    }

    ToolStripMenuItem AddMenu(string label)
    {
        var item = new ToolStripMenuItem(label);
        menus.Items.Add(item);
        return item;
    }

    void Add(ToolStripMenuItem parent, string label, Action action, Keys keys)
    {
        var item = new ToolStripMenuItem(label, null, (s, e) => action());
        if (keys != Keys.None) {
            shortcuts[keys] = action;
            item.ShortcutKeys = keys;
        }
        parent.DropDownItems.Add(item);
    }

    void Command(ToolStripMenuItem parent, string label, string id, Keys keys)
    {
        Add(parent, label, () => Dispatch(id), keys);
    }

    // Only fixed menu IDs reach this method. Preserve the user's activation
    // for the Open Project file picker, without exposing a host object to AS3.
    async void Dispatch(string id)
    {
        if (closing || restarting || web == null || web.CoreWebView2 == null) return;
        try {
            web.Focus();
            await web.CoreWebView2.CallDevToolsProtocolMethodAsync("Runtime.evaluate",
                "{\"expression\":\"window.flashERASCommand?.('" + id + "')\",\"userGesture\":true}");
        } catch (Exception ex) {
            if (!closing && !restarting) MessageBox.Show(this, ex.Message, Text);
        }
    }

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        try {
            var start = new ProcessStartInfo(Path.Combine(root, "node.exe"), "tools/start-desktop.mjs") {
                WorkingDirectory = Path.Combine(root, "Studio"), UseShellExecute = false,
                CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true
            };
            foreach (string name in new [] { "NODE_OPTIONS", "NODE_PATH", "JAVA_TOOL_OPTIONS",
                    "_JAVA_OPTIONS", "JDK_JAVA_OPTIONS", "AS3_STUDIO_LAUNCH_FILE",
                    "AS3_ARCHIVE_URL", "AS3_ARCHIVE_KEY", "AS3_ARCHIVE_DIR" })
                start.EnvironmentVariables.Remove(name);
            start.EnvironmentVariables["JAVA_HOME"] = Path.Combine(root, "Java");
            start.EnvironmentVariables["ESBUILD_BINARY_PATH"] = Path.Combine(root, "esbuild.exe");
            server.StartInfo = start;
            server.SynchronizingObject = this;
            server.Exited += (s, ev) => Fail("The local editor stopped. Reopen flashERAS to try again.");
            server.Start();
            server.EnableRaisingEvents = true;
            var read = server.StandardOutput.ReadLineAsync();
            Uri url;
            if (await Task.WhenAny(read, Task.Delay(30000)) != read ||
                !Uri.TryCreate(await read, UriKind.Absolute, out url) || url.Scheme != "http" ||
                url.Host != "127.0.0.1" || url.IsDefaultPort || url.UserInfo != "" ||
                url.PathAndQuery != "/" || url.Fragment.Length != 44)
                throw new InvalidOperationException("The local editor did not start correctly.");
            if (closing) return;
            editor = url;
            Restart();
        } catch (Exception ex) { Fail(ex.Message); }
    }

    async void Restart()
    {
        if (closing || restarting) return;
        restarting = true;
        try {
            if (web != null) web.Dispose();
            web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = BackColor };
            Controls.Add(web);
            web.BringToFront();
            var env = await CoreWebView2Environment.CreateAsync(null, profile);
            if (closing) return;
            await web.EnsureCoreWebView2Async(env);
            if (closing) return;
            var core = web.CoreWebView2;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsWebMessageEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.NewWindowRequested += (s, e) => e.Handled = true;
            core.NavigationStarting += (s, e) => {
                Uri target;
                e.Cancel = !Uri.TryCreate(e.Uri, UriKind.Absolute, out target) ||
                    target.GetLeftPart(UriPartial.Authority) != editor.GetLeftPart(UriPartial.Authority) ||
                    target.PathAndQuery != "/";
            };
            core.DownloadStarting += Save;
            core.ProcessFailed += (s, e) => {
                if (!closing && (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited ||
                    e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited))
                    BeginInvoke(new Action(() => { if (web.CoreWebView2 == core) Restart(); }));
            };
            // WebView2 blocks its browser while dispatching accelerator events.
            // Defer native dialogs and commands until the callback has returned.
            web.KeyDown += (s, e) => {
                Action action;
                if (shortcuts.TryGetValue(e.KeyData, out action)) {
                    e.Handled = true;
                    BeginInvoke(action);
                }
            };
            core.Navigate(editor.AbsoluteUri);
            web.Focus();
        } catch (WebView2RuntimeNotFoundException) {
            Fail("Microsoft Edge WebView2 is missing. Run flashERAS Setup again while connected to the internet.");
        } catch (Exception ex) { Fail(ex.Message); }
        finally { restarting = false; }
    }

    void Save(object sender, CoreWebView2DownloadStartingEventArgs e)
    {
        e.Handled = true;
        if (closing || prompting || !e.DownloadOperation.Uri.StartsWith(
                "blob:" + editor.GetLeftPart(UriPartial.Authority) + "/", StringComparison.Ordinal)) {
            e.Cancel = true;
            return;
        }
        prompting = true;
        var pending = e.GetDeferral();
        BeginInvoke(new Action(() => {
            try {
                using (var dialog = new SaveFileDialog {
                    FileName = Path.GetFileName(e.ResultFilePath), RestoreDirectory = true,
                    DefaultExt = Path.GetExtension(e.ResultFilePath).TrimStart('.'),
                    OverwritePrompt = true, AddExtension = true
                }) {
                    if (dialog.ShowDialog(this) != DialogResult.OK) { e.Cancel = true; return; }
                    string dest = dialog.FileName;
                    string temp = Path.Combine(Path.GetDirectoryName(dest), ".flashERAS-" + Guid.NewGuid() + ".tmp");
                    e.ResultFilePath = temp;
                    var download = e.DownloadOperation;
                    download.StateChanged += (s, args) => {
                        if (download.State == CoreWebView2DownloadState.InProgress) return;
                        try {
                            if (download.State != CoreWebView2DownloadState.Completed)
                                throw new IOException("The export was interrupted.");
                            if (File.Exists(dest)) File.Replace(temp, dest, null);
                            else File.Move(temp, dest);
                        } catch (Exception ex) {
                            try { File.Delete(temp); } catch (IOException) { }
                            if (!closing) BeginInvoke(new Action(() => MessageBox.Show(this, ex.Message, Text)));
                        }
                    };
                }
            } catch (Exception ex) {
                e.Cancel = true;
                MessageBox.Show(this, ex.Message, Text);
            } finally {
                prompting = false;
                pending.Complete();
            }
        }));
    }

    bool Confirm(string message)
    {
        return MessageBox.Show(this, message, Text, MessageBoxButtons.YesNo,
            MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes;
    }

    void Fail(string message)
    {
        if (closing) return;
        closing = true;
        Environment.ExitCode = 1;
        MessageBox.Show(this, message, "flashERAS could not start", MessageBoxButtons.OK, MessageBoxIcon.Error);
        Close();
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (!closing && editor != null && e.CloseReason == CloseReason.UserClosing &&
            !Confirm("Quit flashERAS? Save your project and finish any exports before quitting.")) {
            e.Cancel = true;
            return;
        }
        closing = true;
        base.OnFormClosing(e);
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        try {
            server.EnableRaisingEvents = false;
            if (!server.HasExited) {
                server.StandardInput.Close();
                if (!server.WaitForExit(3000)) server.Kill();
            }
        } catch (InvalidOperationException) { /* Failed to launch or already exited. */ }
        finally { server.Dispose(); }
        base.OnFormClosed(e);
    }
}
