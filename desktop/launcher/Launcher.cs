// The Seas of Calamity Launcher
// A small Windows app that keeps the game up to date, modeled on the Critters of Calamity launcher:
//   1. reads latest.json from the newest GitHub release,
//   2. downloads the game when there is a newer version, checks it, and installs it,
//   3. starts the game.
// It also replaces itself when latest.json lists a newer launcher.
// Releases are made by .github/workflows/release.yml. To try the launcher against another
// address, start it with: SeasOfCalamityLauncher.exe --feed http://localhost:8000/

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Net.Cache;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

namespace SeasOfCalamity.Launcher
{
    static class Config
    {
        public const string Name = "The Seas of Calamity";
        public const string GameExe = "The Seas of Calamity.exe";
        /// <summary>Where releases live. Paths in latest.json are relative to this.</summary>
        public static string Feed = "https://github.com/ebenlyon/Seas-of-Calamity/releases/";
        public static string Manifest => Feed + "latest/download/latest.json";
        public static string PatchNotes => Feed + "latest/download/patchnotes.txt";
        /// <summary>Microsoft's own small installer for WebView2, the part of Windows that draws the game.</summary>
        public const string RuntimeSetup = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";

        public static readonly Version LauncherVersion = Short(Assembly.GetExecutingAssembly().GetName().Version);
        public static Version Short(Version v) => new Version(v.Major, v.Minor, Math.Max(0, v.Build));

        public static readonly string Root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SeasOfCalamity");
        public static readonly string GameDir = Path.Combine(Root, "Game");
        public static readonly string GamePath = Path.Combine(GameDir, GameExe);
        public static readonly string VersionFile = Path.Combine(GameDir, "version.txt");
        /// <summary>Screen settings shared with the game: "width height mode" (mode = fullscreen or windowed).</summary>
        public static readonly string DisplayFile = Path.Combine(Root, "display.txt");
        /// <summary>The last patch notes downloaded, so they open without an internet connection.</summary>
        public static readonly string PatchNotesCache = Path.Combine(Root, "patchnotes.txt");
    }

    /// <summary>What latest.json says.</summary>
    class Release
    {
        public string Version, Notes, Game, GameSha256, Launcher, LauncherSha256;
        public long GameSize;
        public Version LauncherVersion;

        public static Release Parse(string json)
        {
            var d = (Dictionary<string, object>)new JavaScriptSerializer().DeserializeObject(json);
            string Str(string k) => d.TryGetValue(k, out var v) && v != null ? v.ToString() : null;
            string Need(string k) => Str(k) ?? throw new Exception("the update list is missing \"" + k + "\".");
            long.TryParse(Str("gameSize"), out var size);
            System.Version.TryParse(Str("launcherVersion") ?? "", out var lv);
            return new Release
            {
                Version = Need("version"), Notes = Str("notes") ?? "", Game = Need("game"), GameSha256 = Need("gameSha256"), GameSize = size,
                Launcher = Str("launcher"), LauncherSha256 = Str("launcherSha256"), LauncherVersion = lv,
            };
        }
    }

    static class Net
    {
        public static WebClient Client()
        {
            var wc = new WebClient { Encoding = Encoding.UTF8, CachePolicy = new RequestCachePolicy(RequestCacheLevel.NoCacheNoStore) };
            wc.Headers[HttpRequestHeader.UserAgent] = "SeasOfCalamity-Launcher";
            return wc;
        }

        /// <summary>Downloads a file and makes sure it arrived whole.</summary>
        public static async Task Download(string url, string to, string sha256, Action<long> progress = null)
        {
            using (var wc = Client())
            {
                if (progress != null) wc.DownloadProgressChanged += (s, e) => progress(e.BytesReceived);
                await wc.DownloadFileTaskAsync(new Uri(url), to);
            }
            if (sha256 == null) return;
            var got = await Task.Run(() =>
            {
                using (var sha = SHA256.Create())
                using (var fs = File.OpenRead(to)) return BitConverter.ToString(sha.ComputeHash(fs)).Replace("-", "");
            });
            if (string.Equals(got, sha256, StringComparison.OrdinalIgnoreCase)) return;
            File.Delete(to);
            throw new Exception("the download was damaged. Please try again.");
        }
    }

    class LauncherForm : Form
    {
        const int W = 720, H = 480, BannerH = 330;

        readonly Label _versions = new Label { Name = "versions" };
        readonly Label _status = new Label { Name = "status" };
        readonly Bar _progress = new Bar();
        readonly Button _check = new Button { Text = "Check for updates" };
        readonly Button _notes = new Button { Text = "Patch Notes" };
        readonly Button _settings = new Button { Text = "Settings" };
        readonly Button _play = new Button { Name = "play" };
        Release _latest;
        bool _busy;

        public LauncherForm()
        {
            Text = Config.Name;
            AutoScaleMode = AutoScaleMode.None;
            ClientSize = Ui.S(new Size(W, H));
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Theme.Deep;
            ForeColor = Theme.Text;
            Font = Theme.Body(14);
            Icon = Ui.AppIcon();
            // A brass rule under the picture, like the trim on the game's panels
            Paint += (s, e) => { using (var b = new SolidBrush(Theme.Brass)) e.Graphics.FillRectangle(b, Ui.S(new Rectangle(0, BannerH, W, 3))); };

            var banner = new PictureBox { Bounds = Ui.S(new Rectangle(0, 0, W, BannerH)), Image = DrawBanner() };

            _versions.Bounds = Ui.S(new Rectangle(20, 338, 680, 22));
            _versions.ForeColor = Theme.Dim;
            _versions.TextAlign = ContentAlignment.MiddleCenter;
            _status.Bounds = Ui.S(new Rectangle(20, 361, 680, 24));
            _status.TextAlign = ContentAlignment.MiddleLeft;
            _status.AutoEllipsis = true;
            _progress.Bounds = Ui.S(new Rectangle(20, 389, 680, 14));

            Ui.Style(_check, new Rectangle(20, 414, 148, 52));
            Ui.Style(_notes, new Rectangle(176, 414, 114, 52));
            Ui.Style(_settings, new Rectangle(298, 414, 100, 52));
            Ui.Style(_play, new Rectangle(406, 414, 294, 52), true);
            _check.Click += async (s, e) => await CheckForUpdates();
            _notes.Click += async (s, e) => await OpenPatchNotes();
            _settings.Click += (s, e) => { using (var f = new SettingsForm()) f.ShowDialog(this); };
            _play.Click += async (s, e) => await PlayOrUpdate();

            Controls.AddRange(new Control[] { banner, _versions, _status, _progress, _play, _check, _notes, _settings });
            ActiveControl = _play;
            Shown += async (s, e) => await CheckForUpdates();
        }

        /// <summary>The title picture, with the game's name across the dark water at the top.</summary>
        static Image DrawBanner()
        {
            var size = Ui.S(new Size(W, BannerH));
            var bmp = new Bitmap(size.Width, size.Height);
            using (var g = Graphics.FromImage(bmp))
            using (var file = Assembly.GetExecutingAssembly().GetManifestResourceStream("banner.jpg"))
            using (var art = Image.FromStream(file))
            {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.DrawImage(art, 0, 0, size.Width, size.Height);
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.ScaleTransform(Ui.Scale, Ui.Scale);
                using (var shade = new LinearGradientBrush(new Rectangle(0, -1, W, 98), Color.FromArgb(215, Theme.Deep), Color.FromArgb(0, Theme.Deep), 90f))
                    g.FillRectangle(shade, 0, 0, W, 96);
                using (var path = new GraphicsPath(FillMode.Winding))
                using (var mid = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
                using (var font = Theme.Title(46))
                {
                    path.AddString(Config.Name, font.FontFamily, (int)font.Style, 46, new RectangleF(0, 6, W, 66), mid);
                    using (var shadow = (GraphicsPath)path.Clone())
                    using (var move = new Matrix())
                    using (var dark = new SolidBrush(Color.FromArgb(170, 0, 0, 0)))
                    {
                        move.Translate(2, 4);
                        shadow.Transform(move);
                        g.FillPath(dark, shadow);
                    }
                    using (var edge = new Pen(Theme.Ink, 5) { LineJoin = LineJoin.Round }) g.DrawPath(edge, path);
                    using (var gold = new LinearGradientBrush(new Rectangle(0, 12, W, 54), Theme.Foam, Theme.Brass, 90f)) g.FillPath(gold, path);
                }
            }
            return bmp;
        }

        // ------------------------------------------------------------- state

        static bool Installed => File.Exists(Config.GamePath) && File.Exists(Config.VersionFile);
        static string InstalledVersion => Installed ? File.ReadAllText(Config.VersionFile).Trim() : null;
        bool UpdateWaiting => _latest != null && _latest.Version != InstalledVersion;

        void Busy(bool on)
        {
            _busy = on;
            var here = InstalledVersion;
            _versions.Text = $"Installed: {(here == null ? "not installed" : "v" + here)}     Latest: {(_latest == null ? "unknown" : "v" + _latest.Version)}     Launcher v{Config.LauncherVersion}";
            _play.Text = here == null ? (_latest == null ? "Not available" : "Install") : UpdateWaiting ? $"Update to v{_latest.Version}" : "Play";
            _play.Enabled = !_busy && (here != null || _latest != null);
            _check.Enabled = !_busy;
        }

        async Task CheckForUpdates()
        {
            Busy(true);
            _status.Text = "Checking for updates...";
            try
            {
                string json;
                using (var wc = Net.Client()) json = await wc.DownloadStringTaskAsync(Config.Manifest);
                _latest = Release.Parse(json);
                if (await UpdateLauncher()) return;
                _status.Text = !UpdateWaiting ? "You have the latest version." : $"Version {_latest.Version} is ready to {(Installed ? "download" : "install")}.";
            }
            catch (Exception ex)
            {
                _status.Text = Installed ? "Couldn't reach the update server. You can still play the installed version." : "Couldn't reach the update server: " + ex.Message;
            }
            Busy(false);
        }

        async Task PlayOrUpdate()
        {
            if (_busy) return;
            if ((!Installed || UpdateWaiting) && !await Install()) return;
            if (!await PrepareRuntime()) return;
            try { Process.Start(new ProcessStartInfo(Config.GamePath) { WorkingDirectory = Config.GameDir, UseShellExecute = true }); }
            catch (Exception ex) { _status.Text = "The game couldn't start: " + ex.Message; return; }
            Close();
        }

        // ----------------------------------------------------------- updates

        async Task<bool> Install()
        {
            Busy(true);
            string zip = Path.Combine(Config.Root, "update.zip"), fresh = Config.GameDir + ".new", old = Config.GameDir + ".old";
            try
            {
                Directory.CreateDirectory(Config.Root);
                _status.Text = $"Downloading version {_latest.Version}...";
                await Net.Download(Config.Feed + _latest.Game, zip, _latest.GameSha256, got =>
                {
                    if (_latest.GameSize <= 0) return;
                    _progress.Value = (float)got / _latest.GameSize;
                    _status.Text = $"Downloading version {_latest.Version}: {got / 1048576f:0.0} of {_latest.GameSize / 1048576f:0.0} MB";
                });
                _status.Text = "Installing...";
                await Task.Run(() =>
                {
                    Remove(fresh);
                    Remove(old);
                    ZipFile.ExtractToDirectory(zip, fresh);
                    File.WriteAllText(Path.Combine(fresh, "version.txt"), _latest.Version);
                    // Swap whole folders, so a failed update always leaves a working game behind.
                    if (Directory.Exists(Config.GameDir))
                    {
                        try { Directory.Move(Config.GameDir, old); }
                        catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { throw new Exception("close the game first, then try again."); }
                    }
                    try { Directory.Move(fresh, Config.GameDir); }
                    catch { if (Directory.Exists(old)) Directory.Move(old, Config.GameDir); throw; }
                    try { Remove(old); File.Delete(zip); } catch { }   // cleared before the next update instead
                });
                _progress.Value = 1;
                _status.Text = $"Installed version {_latest.Version}.";
                return true;
            }
            catch (Exception ex)
            {
                _progress.Value = 0;
                _status.Text = "Update failed: " + ex.Message;
                return false;
            }
            finally { Busy(false); }
        }

        static void Remove(string dir) { if (Directory.Exists(dir)) Directory.Delete(dir, true); }

        /// <summary>Windows 11 and nearly every Windows 10 computer has WebView2. Installs it on the rest.</summary>
        async Task<bool> PrepareRuntime()
        {
            const string key = @"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
            bool Has(RegistryHive hive)
            {
                using (var root = RegistryKey.OpenBaseKey(hive, RegistryView.Registry32))
                using (var k = root.OpenSubKey(@"SOFTWARE\" + key))
                    return k?.GetValue("pv") is string v && v != "" && v != "0.0.0.0";
            }
            if (Has(RegistryHive.LocalMachine) || Has(RegistryHive.CurrentUser)) return true;
            Busy(true);
            _status.Text = "Installing Microsoft WebView2, which the game needs. This happens only once...";
            try
            {
                string setup = Path.Combine(Config.Root, "MicrosoftEdgeWebview2Setup.exe");
                await Net.Download(Config.RuntimeSetup, setup, null);
                await Task.Run(() => { using (var p = Process.Start(new ProcessStartInfo(setup, "/silent /install") { UseShellExecute = true })) p.WaitForExit(); });
                File.Delete(setup);
                return true;   // if it still isn't there, the game itself says so
            }
            catch (Exception ex) { _status.Text = "Couldn't install Microsoft WebView2: " + ex.Message; return false; }
            finally { Busy(false); }
        }

        /// <summary>Swaps in a newer launcher and restarts. Windows lets a running program be renamed, but not overwritten.</summary>
        async Task<bool> UpdateLauncher()
        {
            if (_latest.Launcher == null || _latest.LauncherVersion == null || Config.Short(_latest.LauncherVersion) <= Config.LauncherVersion) return false;
            string me = Application.ExecutablePath, fresh = me + ".new", old = me + ".old";
            try
            {
                _status.Text = "Updating the launcher...";
                await Net.Download(Config.Feed + _latest.Launcher, fresh, _latest.LauncherSha256);
                // Without this check, a release that lists the wrong version would restart forever.
                if (!Version.TryParse(FileVersionInfo.GetVersionInfo(fresh).FileVersion ?? "", out var got) || Config.Short(got) <= Config.LauncherVersion) { File.Delete(fresh); return false; }
                File.Delete(old);
                File.Move(me, old);
                try { File.Move(fresh, me); }
                catch { File.Move(old, me); throw; }
                Process.Start(new ProcessStartInfo(me, string.Join(" ", Environment.GetCommandLineArgs().Skip(1).Select(a => "\"" + a + "\""))) { UseShellExecute = true });
                Application.Exit();
                return true;
            }
            catch { return false; }   // for example in a read-only folder: this launcher still works
        }

        async Task OpenPatchNotes()
        {
            string text = null;
            _notes.Enabled = false;
            try
            {
                using (var wc = Net.Client()) text = await wc.DownloadStringTaskAsync(Config.PatchNotes);
                try { Directory.CreateDirectory(Config.Root); File.WriteAllText(Config.PatchNotesCache, text, Encoding.UTF8); } catch { }
            }
            catch { try { text = File.ReadAllText(Config.PatchNotesCache, Encoding.UTF8); } catch { } }
            _notes.Enabled = true;
            if (string.IsNullOrEmpty(text)) _status.Text = "The patch notes couldn't be downloaded. Check your internet connection.";
            else new PatchNotesForm(text).Show(this);
        }
    }

    /// <summary>A resizable reader: each "Version x.y.z" heading in brass, the notes below it.</summary>
    class PatchNotesForm : Form
    {
        public PatchNotesForm(string text)
        {
            Text = "The Seas of Calamity: Patch Notes";
            AutoScaleMode = AutoScaleMode.None;
            ClientSize = Ui.S(new Size(760, 640));
            StartPosition = FormStartPosition.CenterParent;
            BackColor = Theme.Panel;
            Padding = new Padding(Ui.S(18), Ui.S(14), 0, Ui.S(14));
            KeyPreview = true;
            KeyDown += (s, e) => { if (e.KeyCode == Keys.Escape) Close(); };
            Icon = Ui.AppIcon();
            var body = Theme.Body(15);
            var heading = new Font("Segoe UI", Ui.S(21), FontStyle.Bold, GraphicsUnit.Pixel);
            var box = new RichTextBox { Dock = DockStyle.Fill, ReadOnly = true, BorderStyle = BorderStyle.None, DetectUrls = false, TabStop = false, BackColor = Theme.Panel, ForeColor = Theme.Text, Font = body };
            Controls.Add(box);
            foreach (var line in text.Replace("\r\n", "\n").Trim().Split('\n'))
            {
                bool title = line.StartsWith("Version ");
                box.SelectionStart = box.TextLength;
                box.SelectionRightIndent = Ui.S(18);
                box.SelectionFont = title ? heading : body;
                box.SelectionColor = title ? Theme.Brass : Theme.Text;
                box.AppendText(line + "\n");
            }
            box.Select(0, 0);
            Shown += (s, e) => box.ScrollToCaret();
        }
    }

    /// <summary>Fullscreen or a window, and how big the window is.</summary>
    class SettingsForm : Form
    {
        readonly ComboBox _mode = new ComboBox(), _size = new ComboBox();
        readonly List<Size> _sizes = Sizes();

        static List<Size> Sizes()
        {
            var room = Screen.PrimaryScreen.Bounds.Size;
            var list = new[] { new Size(1024, 768), new Size(1280, 720), new Size(1280, 800), new Size(1366, 768), new Size(1600, 900), new Size(1920, 1080), new Size(1920, 1200), new Size(2560, 1440), new Size(3440, 1440), new Size(3840, 2160) }
                .Where(z => z.Width <= room.Width && z.Height <= room.Height).ToList();
            if (!list.Contains(room)) list.Add(room);
            return list;
        }

        public SettingsForm()
        {
            Text = "Settings";
            AutoScaleMode = AutoScaleMode.None;
            ClientSize = Ui.S(new Size(420, 270));
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = MinimizeBox = ShowInTaskbar = false;
            StartPosition = FormStartPosition.CenterParent;
            BackColor = Theme.Deep;
            ForeColor = Theme.Text;
            Font = Theme.Body(14);

            var saved = Read();
            var title = new Label { Text = "Screen settings", ForeColor = Theme.Brass, Font = Theme.Title(22), Bounds = Ui.S(new Rectangle(18, 12, 384, 34)) };
            var modeLabel = new Label { Text = "Display mode", Bounds = Ui.S(new Rectangle(20, 64, 120, 24)) };
            var sizeLabel = new Label { Text = "Window size", Bounds = Ui.S(new Rectangle(20, 104, 120, 24)) };
            foreach (var c in new[] { _mode, _size }) { c.DropDownStyle = ComboBoxStyle.DropDownList; c.FlatStyle = FlatStyle.Flat; c.BackColor = Theme.Raised; c.ForeColor = Theme.Text; }
            _mode.Bounds = Ui.S(new Rectangle(150, 60, 250, 28));
            _size.Bounds = Ui.S(new Rectangle(150, 100, 250, 28));
            _mode.Items.AddRange(new object[] { "Fullscreen", "Window" });
            foreach (var z in _sizes) _size.Items.Add($"{z.Width} x {z.Height}" + (z == Screen.PrimaryScreen.Bounds.Size ? "  (your screen)" : ""));
            _mode.SelectedIndexChanged += (s, e) => _size.Enabled = _mode.SelectedIndex == 1;
            _mode.SelectedIndex = saved.windowed ? 1 : 0;
            _size.SelectedIndex = Math.Max(0, _sizes.IndexOf(saved.size));
            _size.Enabled = saved.windowed;
            var hint = new Label { Text = "In the game, F11 switches between fullscreen and a window at any time.", ForeColor = Theme.Dim, Bounds = Ui.S(new Rectangle(20, 142, 380, 44)) };

            var cancel = new Button { Text = "Cancel", DialogResult = DialogResult.Cancel };
            var save = new Button { Text = "Save" };
            Ui.Style(cancel, new Rectangle(20, 202, 150, 48));
            Ui.Style(save, new Rectangle(250, 202, 150, 48), true);
            save.Click += (s, e) =>
            {
                var z = _sizes[_size.SelectedIndex];
                try
                {
                    Directory.CreateDirectory(Config.Root);
                    File.WriteAllText(Config.DisplayFile, $"{z.Width} {z.Height} {(_mode.SelectedIndex == 1 ? "windowed" : "fullscreen")}");
                    Close();
                }
                catch (Exception ex) { hint.Text = "Couldn't save: " + ex.Message; }
            };
            AcceptButton = save;
            CancelButton = cancel;
            Controls.AddRange(new Control[] { title, modeLabel, _mode, sizeLabel, _size, hint, cancel, save });
        }

        static (Size size, bool windowed) Read()
        {
            try
            {
                var p = File.ReadAllText(Config.DisplayFile).Split(new[] { ' ', '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
                return (new Size(int.Parse(p[0]), int.Parse(p[1])), p[2] == "windowed");
            }
            catch { return (new Size(1280, 800), false); }
        }
    }

    /// <summary>A flat progress bar in the game's colors.</summary>
    class Bar : Control
    {
        float _value;
        public float Value { get => _value; set { _value = Math.Max(0, Math.Min(1, value)); Invalidate(); } }
        public Bar() { SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true); }
        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.Clear(Theme.Trough);
            using (var b = new SolidBrush(Theme.Glow)) e.Graphics.FillRectangle(b, 0, 0, Width * _value, Height);
            using (var p = new Pen(Theme.Edge)) e.Graphics.DrawRectangle(p, 0, 0, Width - 1, Height - 1);
        }
    }

    static class Ui
    {
        /// <summary>1 at Windows' normal text size, 1.5 at 150% and so on. Everything is laid out through S().</summary>
        public static readonly float Scale = ReadScale();
        static float ReadScale() { using (var g = Graphics.FromHwnd(IntPtr.Zero)) return Math.Max(1, g.DpiX / 96f); }

        public static int S(int n) => (int)Math.Round(n * Scale);
        public static Size S(Size z) => new Size(S(z.Width), S(z.Height));
        public static Rectangle S(Rectangle r) => new Rectangle(S(r.X), S(r.Y), S(r.Width), S(r.Height));
        public static Icon AppIcon() { try { return Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { return null; } }

        public static void Style(Button b, Rectangle at, bool main = false)
        {
            b.Bounds = S(at);
            b.FlatStyle = FlatStyle.Flat;
            b.BackColor = main ? Theme.Brass : Theme.Raised;
            b.ForeColor = main ? Theme.Ink : Theme.Text;
            b.FlatAppearance.BorderSize = Math.Max(1, S(2));
            b.FlatAppearance.BorderColor = main ? Theme.Foam : Theme.Edge;
            b.FlatAppearance.MouseOverBackColor = main ? Theme.BrassLight : Theme.Edge;
            b.FlatAppearance.MouseDownBackColor = main ? Theme.BrassDim : Theme.Panel;
            b.Font = main ? Theme.Title(20) : Theme.Bold(16);
            b.UseCompatibleTextRendering = true;   // the only way a button can use the fonts inside this program
            b.Cursor = Cursors.Hand;
        }
    }

    /// <summary>The game's colors (from src/ui/style.css) and fonts, which are stored inside this program.</summary>
    static class Theme
    {
        static Color Hex(string s) => ColorTranslator.FromHtml(s);
        public static readonly Color Deep = Hex("#051420"), Panel = Hex("#0a2132"), Raised = Hex("#12334a"), Edge = Hex("#24506a"), Trough = Hex("#04101a");
        public static readonly Color Brass = Hex("#d9b066"), BrassLight = Hex("#eac57e"), BrassDim = Hex("#8d7340"), Foam = Hex("#f3d79a"), Ink = Hex("#1b1305");
        public static readonly Color Text = Hex("#eef4ee"), Dim = Hex("#a5bfc8"), Glow = Hex("#4fe3c4");

        static readonly PrivateFontCollection Fonts = LoadFonts();
        static PrivateFontCollection LoadFonts()
        {
            var all = new PrivateFontCollection();
            var me = Assembly.GetExecutingAssembly();
            foreach (var name in me.GetManifestResourceNames().Where(n => n.EndsWith(".ttf")))
                using (var file = me.GetManifestResourceStream(name))
                using (var copy = new MemoryStream())
                {
                    file.CopyTo(copy);
                    var bytes = copy.ToArray();
                    var at = Marshal.AllocCoTaskMem(bytes.Length);   // never freed: the fonts are read from here while the program runs
                    Marshal.Copy(bytes, 0, at, bytes.Length);
                    all.AddMemoryFont(at, bytes.Length);
                }
            return all;
        }
        static readonly FontFamily[] Families = Fonts.Families;

        static Font Make(string family, string fallback, float px, FontStyle want)
        {
            var f = Families.FirstOrDefault(x => x.Name == family);
            if (f == null) return new Font(fallback, px * Ui.Scale, want, GraphicsUnit.Pixel);
            var style = new[] { want, FontStyle.Regular, FontStyle.Bold }.First(f.IsStyleAvailable);
            return new Font(f, px * Ui.Scale, style, GraphicsUnit.Pixel);
        }
        public static Font Title(float px) => Make("Cinzel", "Georgia", px, FontStyle.Bold);
        /// <summary>Version numbers read better in Windows' own font: Alegreya's zeros look like the letter o.</summary>
        public static Font Body(float px) => new Font("Segoe UI", px * Ui.Scale, GraphicsUnit.Pixel);
        public static Font Bold(float px) => Make("Alegreya Sans", "Segoe UI", px, FontStyle.Bold);
    }

    static class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            int feed = Array.IndexOf(args, "--feed");
            if (feed >= 0 && feed + 1 < args.Length) Config.Feed = args[feed + 1];
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;   // GitHub requires it
            // The launcher this one replaced may need a moment to close before it can be deleted.
            Task.Run(async () =>
            {
                for (int i = 0; i < 20 && File.Exists(Application.ExecutablePath + ".old"); i++)
                {
                    try { File.Delete(Application.ExecutablePath + ".old"); } catch { await Task.Delay(500); }
                }
            });
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(true);   // needed for the fonts inside this program
            Application.Run(new LauncherForm());
        }
    }
}
