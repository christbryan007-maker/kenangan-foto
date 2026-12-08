Set shell = CreateObject("WScript.Shell")
mode = ""
If WScript.Arguments.Count > 0 Then
  If WScript.Arguments(0) = "open" Then
    mode = " -OpenBrowser"
  End If
End If
cmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""C:\Users\chris\kenangan-foto\scripts\launch-kenangan.ps1""" & mode
shell.Run cmd, 0, False
