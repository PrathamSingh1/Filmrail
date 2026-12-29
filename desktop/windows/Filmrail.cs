using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

sealed class Filmrail : Form {
    private readonly WebView2 editor = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(19,19,20) };
    private readonly Process worker = new Process();
    private readonly bool smoke;
    private bool closing;

    [STAThread]
    static void Main(string[] args) {
        bool first;
        using (var mutex = new Mutex(true, @"Local\FilmrailDesktop", out first)) {
            if (!first) { MessageBox.Show("Filmrail is already running.", "Filmrail"); return; }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Filmrail(Array.IndexOf(args, "--smoke") >= 0));
        }
    }

    Filmrail(bool test) {
        smoke = test;
        Text = "Filmrail";
        BackColor = editor.DefaultBackgroundColor;
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(920,640);
        Size = new Size(1440,900);
        if (smoke) { ShowInTaskbar=false; Opacity=0; }
        Controls.Add(editor);
        Shown += Start;
        FormClosed += Stop;
    }

    async void Start(object sender, EventArgs args) {
        try {
            string bin = AppDomain.CurrentDomain.BaseDirectory;
            string root = File.Exists(Path.Combine(bin,"node.exe")) ? bin : Path.GetFullPath(Path.Combine(bin,@"..\.."));
            string core = Path.Combine(root,"core");
            if (!File.Exists(Path.Combine(core,".env")) && String.IsNullOrEmpty(Environment.GetEnvironmentVariable("DATABASE_URL")))
                throw new Exception("Set DATABASE_URL in core\\.env and restart Filmrail.");
            worker.StartInfo = new ProcessStartInfo {
                FileName = root==bin ? Path.Combine(bin,"node.exe") : "node.exe",
                Arguments = @"..\daemon\src\main.mjs",
                WorkingDirectory = core, UseShellExecute = false, CreateNoWindow = true,
                RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true
            };
            worker.Start();
            worker.BeginErrorReadLine();
            var read = worker.StandardOutput.ReadLineAsync();
            if (await Task.WhenAny(read,Task.Delay(20000)) != read) throw new Exception("Editing service startup timed out.");
            var info = ((await read) ?? "").Split(' ');
            if (info.Length!=4 || info[0]!="READY" || !info[1].StartsWith("127.0.0.1:"))
                throw new Exception("Editing service failed to start. Check core\\.env and whether port 47368 is occupied.");
            DrainOutput();
            var origin = new Uri("http://"+info[1]+"/");
            string profile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Filmrail","WebView2");
            var environment = await CoreWebView2Environment.CreateAsync(null,profile);
            await editor.EnsureCoreWebView2Async(environment);
            var view=editor.CoreWebView2;
            view.Settings.AreDevToolsEnabled=false;
            view.Settings.IsStatusBarEnabled=false;
            view.Settings.AreDefaultContextMenusEnabled=false;
            view.Settings.AreBrowserAcceleratorKeysEnabled=false;
            view.AddWebResourceRequestedFilter(origin.AbsoluteUri+"*", CoreWebView2WebResourceContext.All);
            view.WebResourceRequested += (s,e) => {
                if (origin.IsBaseOf(new Uri(e.Request.Uri))) e.Request.Headers.SetHeader(info[2],info[3]);
            };
            view.NavigationStarting += (s,e) => { e.Cancel=!origin.IsBaseOf(new Uri(e.Uri)); };
            view.NewWindowRequested += (s,e) => {
                e.Handled=true;
                Uri link;
                if(Uri.TryCreate(e.Uri,UriKind.Absolute,out link) && link.Scheme=="https" &&
                    (link.Host=="developers.openai.com" || link.Host=="code.claude.com"))
                    Process.Start(new ProcessStartInfo(link.AbsoluteUri){UseShellExecute=true});
            };
            view.DownloadStarting += (s,e) => {
                using(var save=new SaveFileDialog{FileName=Path.GetFileName(e.ResultFilePath),OverwritePrompt=true}){
                    if(save.ShowDialog(this)==DialogResult.OK) { e.ResultFilePath=save.FileName; e.Handled=true; }
                    else e.Cancel=true;
                }
            };
            view.NavigationCompleted += async (s,e) => {
                if (!smoke) return;
                await Task.Delay(6500);
                var result=await view.ExecuteScriptAsync("Boolean(document.querySelector('.account-row, .studio') && performance.getEntriesByType('resource').some(r=>r.name.endsWith('/account')))");
                Environment.ExitCode=result=="true"?0:2;
                Close();
            };
            worker.Exited += (s,e) => {
                if(!closing && IsHandleCreated) BeginInvoke(new Action(()=>Fail("The editing service stopped. Restart Filmrail.")));
            };
            worker.EnableRaisingEvents=true;
            view.Navigate(origin.AbsoluteUri);
        } catch(Exception error) { Fail(error.Message); }
    }

    async void DrainOutput() {
        try { await worker.StandardOutput.ReadToEndAsync(); } catch (IOException) {} catch (ObjectDisposedException) {}
    }

    void Fail(string message) {
        if (closing) return;
        Environment.ExitCode=1;
        if (smoke) File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"smoke.log"),message);
        else MessageBox.Show(message,"Filmrail",MessageBoxButtons.OK,MessageBoxIcon.Error);
        Close();
    }

    void Stop(object sender, EventArgs args) {
        closing=true;
        try {
            if (!worker.HasExited) {
                worker.StandardInput.Close();
                if(!worker.WaitForExit(2500))worker.Kill();
            }
        } catch(InvalidOperationException) {}
        worker.Dispose();
    }
}
