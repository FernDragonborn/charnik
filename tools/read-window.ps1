param([Parameter(Mandatory)][string]$TitlePart, [string]$Press = '', [int]$TimeoutSeconds = 30)
# Finds a top-level window whose title contains $TitlePart (ASCII, so the script's own encoding
# cannot mangle it), then reads the names UI Automation exposes inside that one window. With -Press,
# it then clicks the element of that name with BM_CLICK — a native dialog's buttons are Win32
# windows (a TaskDialog's are `CCPushButton`) that UI Automation finds but cannot invoke.
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class TitledWindow {
	delegate bool EnumProc(IntPtr h, IntPtr l);
	[DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
	[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
	[DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
	[DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
	public static IntPtr Find(string part) {
		IntPtr found = IntPtr.Zero;
		EnumWindows((h, _) => {
			var text = new StringBuilder(256);
			GetWindowText(h, text, 256);
			if (IsWindowVisible(h) && text.ToString().Contains(part)) { found = h; return false; }
			return true;
		}, IntPtr.Zero);
		return found;
	}
}
'@
$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
$hwnd = [IntPtr]::Zero
while ($hwnd -eq [IntPtr]::Zero -and (Get-Date) -lt $deadline) {
	$hwnd = [TitledWindow]::Find($TitlePart)
	if ($hwnd -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 300 }
}
if ($hwnd -eq [IntPtr]::Zero) { 'NO WINDOW'; exit 2 }
$window = [System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
"window: $($window.Current.Name)"
$window.FindAll([System.Windows.Automation.TreeScope]::Descendants,
	[System.Windows.Automation.Condition]::TrueCondition) |
	ForEach-Object { $_.Current.Name } | Where-Object { $_ -and $_.Trim() } | Select-Object -Unique |
	ForEach-Object { "  $_" }
if ($Press) {
	$byName = New-Object System.Windows.Automation.PropertyCondition(
		[System.Windows.Automation.AutomationElement]::NameProperty, $Press)
	$button = $window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $byName)
	if (-not $button -or $button.Current.NativeWindowHandle -eq 0) { "NO BUTTON '$Press'"; exit 3 }
	[void][TitledWindow]::SendMessage([IntPtr]$button.Current.NativeWindowHandle, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero)
	"pressed: $Press"
}
