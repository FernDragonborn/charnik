param(
	[Parameter(Mandatory)][string]$Folder,
	[int]$TimeoutSeconds = 30
)
# Answers the Windows folder picker (IFileOpenDialog, FOS_PICKFOLDERS) with window messages alone:
# the dialog is found by class and title, its folder box (Edit, control id 1152) gets WM_SETTEXT and
# its "Select Folder" button (control id 1) BM_CLICK. No keystrokes, no UI Automation tree walk —
# which stalls on any unresponsive window elsewhere on the desktop.
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class FolderPicker {
	delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
	[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
	[DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, EnumProc proc, IntPtr lParam);
	[DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr hWnd);
	[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hWnd, StringBuilder name, int max);
	[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr w, string l);
	[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr w, StringBuilder l);
	[DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr w, IntPtr l);
	public static IntPtr Dialog() { return FindWindow("#32770", "Select Folder"); }
	static IntPtr Child(IntPtr dialog, int id, string cls) {
		IntPtr found = IntPtr.Zero;
		EnumChildWindows(dialog, (h, _) => {
			var name = new StringBuilder(64);
			GetClassName(h, name, 64);
			if (GetDlgCtrlID(h) == id && name.ToString() == cls) { found = h; return false; }
			return true;
		}, IntPtr.Zero);
		return found;
	}
	public static string Answer(IntPtr dialog, string folder) {
		IntPtr edit = Child(dialog, 1152, "Edit"), button = Child(dialog, 1, "Button");
		if (edit == IntPtr.Zero) return "NO FOLDER BOX";
		if (button == IntPtr.Zero) return "NO SELECT BUTTON";
		SendMessage(edit, 0x000C, IntPtr.Zero, folder);               // WM_SETTEXT
		var typed = new StringBuilder(1024);
		SendMessage(edit, 0x000D, (IntPtr)1024, typed);                // WM_GETTEXT
		if (typed.ToString() != folder) return "FOLDER BOX READS '" + typed + "'";
		SendMessage(button, 0x00F5, IntPtr.Zero, IntPtr.Zero);         // BM_CLICK
		return "answered: " + folder;
	}
}
'@
$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
$dialog = [IntPtr]::Zero
while ($dialog -eq [IntPtr]::Zero -and (Get-Date) -lt $deadline) {
	$dialog = [FolderPicker]::Dialog()
	if ($dialog -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 500 }
}
if ($dialog -eq [IntPtr]::Zero) { Write-Output 'NO DIALOG'; exit 2 }
Start-Sleep -Milliseconds 800
Write-Output ([FolderPicker]::Answer($dialog, $Folder))
