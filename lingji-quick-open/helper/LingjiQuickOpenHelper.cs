using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace LingjiQuickOpenHelper
{
    internal static class Program
    {
        private const string SdpUiPath = @"C:\Program Files (x86)\eTrust\SdpUI.exe";
        private const string SdpLogPath = @"C:\Program Files (x86)\eTrust\SdpDbg.log";

        // Relative coordinates inside the SIMguard main frame (270 x 657 design size)
        private const double PortalRelX = 90.0;
        private const double PortalRelY = 232.0;
        private const double DesignWidth = 270.0;
        private const double DesignHeight = 657.0;

        private const uint WM_MOUSEMOVE = 0x0200;
        private const uint WM_LBUTTONDOWN = 0x0201;
        private const uint WM_LBUTTONUP = 0x0202;
        private const int MK_LBUTTON = 0x0001;

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

        [DllImport("user32.dll")]
        private static extern bool GetClientRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        private static int Main()
        {
            try
            {
                using (Stream stdin = Console.OpenStandardInput())
                using (Stream stdout = Console.OpenStandardOutput())
                {
                    byte[] lenBytes = ReadExact(stdin, 4);
                    if (lenBytes == null) return 0;
                    int len = BitConverter.ToInt32(lenBytes, 0);
                    if (len < 0 || len > 1024 * 1024) return 1;

                    byte[] body = ReadExact(stdin, len);
                    if (body == null) return 0;

                    string request = Encoding.UTF8.GetString(body);
                    string action = ExtractAction(request);
                    string response = Handle(action);
                    byte[] payload = Encoding.UTF8.GetBytes(response);
                    byte[] payloadLen = BitConverter.GetBytes(payload.Length);
                    stdout.Write(payloadLen, 0, 4);
                    stdout.Write(payload, 0, payload.Length);
                    stdout.Flush();
                }
            }
            catch (Exception ex)
            {
                try
                {
                    WriteResponse("{\"ok\":false,\"error\":\"HELPER_EXCEPTION\",\"message\":\"" + JsonEscape(ex.Message) + "\"}");
                }
                catch { }
            }
            return 0;
        }

        private static byte[] ReadExact(Stream stream, int count)
        {
            byte[] buffer = new byte[count];
            int offset = 0;
            while (offset < count)
            {
                int read = stream.Read(buffer, offset, count - offset);
                if (read <= 0)
                {
                    if (offset == 0) return null;
                    throw new EndOfStreamException();
                }
                offset += read;
            }
            return buffer;
        }

        private static void WriteResponse(string json)
        {
            using (Stream stdout = Console.OpenStandardOutput())
            {
                byte[] payload = Encoding.UTF8.GetBytes(json);
                byte[] payloadLen = BitConverter.GetBytes(payload.Length);
                stdout.Write(payloadLen, 0, 4);
                stdout.Write(payload, 0, payload.Length);
                stdout.Flush();
            }
        }

        private static string ExtractAction(string json)
        {
            Match m = Regex.Match(json, "\"action\"\\s*:\\s*\"([^\"]+)\"");
            return m.Success ? m.Groups[1].Value : "";
        }

        private static string Handle(string action)
        {
            if (action == "ping")
            {
                return "{\"ok\":true,\"pong\":true}";
            }
            if (action == "get-sso-url")
            {
                string url;
                string error;
                if (TryGetSsoUrl(out url, out error))
                {
                    return "{\"ok\":true,\"url\":\"" + JsonEscape(url) + "\"}";
                }
                return "{\"ok\":false,\"error\":\"" + JsonEscape(error) + "\"}";
            }
            return "{\"ok\":false,\"error\":\"UNKNOWN_ACTION\"}";
        }

        private static bool TryGetSsoUrl(out string url, out string error)
        {
            url = null;
            error = null;
            string helperError;

            IntPtr hwnd = EnsureSimguardWindow(out helperError);
            if (hwnd == IntPtr.Zero)
            {
                error = helperError ?? "SIMGUARD_NOT_FOUND";
                return false;
            }

            bool wasVisible = IsWindowVisible(hwnd);

            RECT rect;
            if (!GetClientRect(hwnd, out rect))
            {
                error = "SIMGUARD_RECT_FAILED";
                return false;
            }
            int width = rect.Right - rect.Left;
            int height = rect.Bottom - rect.Top;
            if (width < 200 || height < 500)
            {
                error = "SIMGUARD_WINDOW_UNEXPECTED_SIZE";
                return false;
            }

            int x = (int)Math.Round(PortalRelX * width / DesignWidth);
            int y = (int)Math.Round(PortalRelY * height / DesignHeight);
            IntPtr lParam = (IntPtr)((y << 16) | (x & 0xFFFF));

            long offsetBefore = GetLogLength();
            PostMessage(hwnd, WM_MOUSEMOVE, IntPtr.Zero, lParam);
            Thread.Sleep(80);
            PostMessage(hwnd, WM_LBUTTONDOWN, (IntPtr)MK_LBUTTON, lParam);
            Thread.Sleep(80);
            PostMessage(hwnd, WM_LBUTTONUP, IntPtr.Zero, lParam);

            DateTime deadline = DateTime.UtcNow.AddSeconds(8.0);
            while (DateTime.UtcNow < deadline)
            {
                Thread.Sleep(120);
                string tail = ReadLogFrom(offsetBefore);
                Match m = Regex.Match(tail, "sso\\s*:\\s*(http://oa\\.hq\\.cmcc/portal-new/\\?ticket=[^\\s\\r\\n]+)");
                if (m.Success)
                {
                    url = m.Groups[1].Value.Trim();
                    if (!wasVisible)
                    {
                        // started hidden or already hidden: keep it out of the way
                    }
                    return true;
                }
            }

            if (wasVisible)
            {
                // Leave a user-visible window as-is.
            }
            error = "SSO_URL_TIMEOUT";
            return false;
        }

        private static IntPtr EnsureSimguardWindow(out string error)
        {
            error = null;
            IntPtr hwnd = FindWindow("UIMainFrame", "SIMguard");
            if (hwnd != IntPtr.Zero) return hwnd;

            try
            {
                if (!File.Exists(SdpUiPath))
                {
                    error = "SIMGUARD_NOT_INSTALLED";
                    return IntPtr.Zero;
                }
                ProcessStartInfo psi = new ProcessStartInfo(SdpUiPath);
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                Process.Start(psi);
            }
            catch
            {
                error = "SIMGUARD_START_FAILED";
                return IntPtr.Zero;
            }

            DateTime deadline = DateTime.UtcNow.AddSeconds(6.0);
            while (DateTime.UtcNow < deadline)
            {
                Thread.Sleep(150);
                hwnd = FindWindow("UIMainFrame", "SIMguard");
                if (hwnd != IntPtr.Zero)
                {
                    // Newly started SIMguard may not be connected/logged in yet.
                    ShowWindow(hwnd, 0);
                    return hwnd;
                }
            }
            error = "SIMGUARD_NOT_RUNNING";
            return IntPtr.Zero;
        }

        private static long GetLogLength()
        {
            try
            {
                if (!File.Exists(SdpLogPath)) return 0;
                return new FileInfo(SdpLogPath).Length;
            }
            catch
            {
                return 0;
            }
        }

        private static string ReadLogFrom(long offset)
        {
            try
            {
                if (!File.Exists(SdpLogPath)) return "";
                using (FileStream fs = new FileStream(SdpLogPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                {
                    if (offset > fs.Length) offset = 0;
                    fs.Seek(offset, SeekOrigin.Begin);
                    int count = (int)(fs.Length - offset);
                    if (count <= 0) return "";
                    if (count > 512 * 1024) count = 512 * 1024;
                    byte[] buffer = new byte[count];
                    int read = fs.Read(buffer, 0, count);
                    return Encoding.Default.GetString(buffer, 0, read);
                }
            }
            catch
            {
                return "";
            }
        }

        private static string JsonEscape(string value)
        {
            if (value == null) return "";
            return value.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "\\r").Replace("\n", "\\n");
        }
    }
}
