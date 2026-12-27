// The game's own window. The game is a web page (built from ../../src), and this shows it with
// WebView2, the browser engine that is part of Windows. It needs no internet connection.
//
// Files, all in %LOCALAPPDATA%\SeasOfCalamity:
//   Game\           this program and web\index.html, replaced by the launcher with every patch
//   Save\           the game in progress and the player's choices, never touched by a patch
//   display.txt     "width height mode", shared with the launcher's Settings window

using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace SeasOfCalamity.Game
{
    class GameForm : Form
    {
        // Saves belong to this made-up address, so it must never change. ".example" never leaves the computer.
        const string Host = "seas-of-calamity.example";
        const string RuntimePage = "https://developer.microsoft.com/microsoft-edge/webview2/consumer/";

        static readonly string Root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SeasOfCalamity");
        static string DisplayFile => Path.Combine(Root, "display.txt");

        readonly WebView2 _view = new WebView2();
        Size _window = new Size(1280, 800);
        bool _full = true;

        public GameForm()
        {
            Text = "The Seas of Calamity";
            BackColor = Color.FromArgb(5, 20, 32);
            StartPosition = FormStartPosition.Manual;
            MinimumSize = new Size(800, 600);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            ReadDisplay();
            ApplyDisplay(Screen.PrimaryScreen);
            _view.Dock = DockStyle.Fill;
            _view.DefaultBackgroundColor = BackColor;
            Controls.Add(_view);
            Load += async (s, e) =>
            {
                try { await Open(); }
                catch (WebView2RuntimeNotFoundException)
                {
                    if (MessageBox.Show(this, "The game needs Microsoft's WebView2, which is missing on this computer. Open Microsoft's download page?", Text, MessageBoxButtons.YesNo) == DialogResult.Yes)
                        Process.Start(new ProcessStartInfo(RuntimePage) { UseShellExecute = true });
                    Close();
                }
                catch (Exception ex)
                {
                    MessageBox.Show(this, "The game couldn't start: " + ex.Message, Text);
                    Close();
                }
            };
        }

        async System.Threading.Tasks.Task Open()
        {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Root, "Save"));
            await _view.EnsureCoreWebView2Async(env);
            var web = _view.CoreWebView2;
            var set = web.Settings;
            // A game window, not a browser: no right-click menu, zooming, reload keys or saved passwords.
            set.AreDefaultContextMenusEnabled = false;
            set.AreBrowserAcceleratorKeysEnabled = false;
            set.AreDevToolsEnabled = false;
            set.IsStatusBarEnabled = false;
            set.IsZoomControlEnabled = false;
            set.IsPinchZoomEnabled = false;
            set.IsSwipeNavigationEnabled = false;
            set.IsGeneralAutofillEnabled = false;
            set.IsPasswordAutosaveEnabled = false;
            web.SetVirtualHostNameToFolderMapping(Host, Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "web"), CoreWebView2HostResourceAccessKind.DenyCors);
            web.WebMessageReceived += (s, e) =>
            {
                // Sent by src/ui/desktop.ts
                switch (e.TryGetWebMessageAsString())
                {
                    case "quit": Close(); break;
                    case "fullscreen": ToggleFull(); break;
                }
            };
            web.NewWindowRequested += (s, e) =>
            {
                e.Handled = true;
                if (Uri.TryCreate(e.Uri, UriKind.Absolute, out var u) && u.Scheme == "https") Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true });
            };
            web.ProcessFailed += (s, e) =>
            {
                // The game saves after every choice, so starting the page again loses nothing.
                if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) web.Reload();
                else if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) Close();
            };
            // The version in the address keeps an old copy of the page from being reused after a patch.
            web.Navigate($"https://{Host}/index.html?v={Assembly.GetExecutingAssembly().GetName().Version}");
            _view.Focus();
        }

        // ------------------------------------------------------------- display

        void ReadDisplay()
        {
            try
            {
                var p = File.ReadAllText(DisplayFile).Split(new[] { ' ', '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
                if (int.TryParse(p[0], out var w) && int.TryParse(p[1], out var h)) _window = new Size(w, h);
                _full = p[2] != "windowed";
            }
            catch { }   // no settings yet: fullscreen
        }

        void ApplyDisplay(Screen on)
        {
            if (_full)
            {
                WindowState = FormWindowState.Normal;
                FormBorderStyle = FormBorderStyle.None;
                Bounds = on.Bounds;
                return;
            }
            FormBorderStyle = FormBorderStyle.Sizable;
            var room = on.WorkingArea;
            Size = new Size(Math.Min(_window.Width, room.Width), Math.Min(_window.Height, room.Height));
            Location = new Point(room.X + (room.Width - Width) / 2, room.Y + (room.Height - Height) / 2);
        }

        void ToggleFull()
        {
            if (!_full && WindowState == FormWindowState.Normal) _window = Size;
            _full = !_full;
            ApplyDisplay(Screen.FromControl(this));
            try { File.WriteAllText(DisplayFile, $"{_window.Width} {_window.Height} {(_full ? "fullscreen" : "windowed")}"); } catch { }
        }
    }

    static class Program
    {
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);

        [STAThread]
        static void Main()
        {
            using (var one = new Mutex(true, "SeasOfCalamity.Game", out bool first))
            {
                if (!first)
                {
                    // Two copies would write over each other's save, so bring the open one forward.
                    var open = Process.GetProcessesByName(Process.GetCurrentProcess().ProcessName).FirstOrDefault(p => p.MainWindowHandle != IntPtr.Zero);
                    if (open != null) SetForegroundWindow(open.MainWindowHandle);
                    return;
                }
                Application.EnableVisualStyles();
                Application.Run(new GameForm());
            }
        }
    }
}
