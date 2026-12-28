# Bitjang: Windows availability check. Shows NO authentication dialog and changes nothing.
# Run it in Windows PowerShell 5.1 (the one the plugin uses), not PowerShell 7:
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows-hello-check.ps1
# (-ExecutionPolicy Bypass applies to that one process only.)
# The output contains no user or computer name.
#
# Parts of the interop below are adapted from "Fingerprint Lock"
# (https://github.com/alexpazzy/obsidian-fingerprint), Copyright (c) 2026 Alex Paz,
# MIT License. See THIRD_PARTY_NOTICES.md in this repository.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
function Step($name, $block) {
  try { "OK    $name : $(& $block)" } catch { "FAIL  $name : $($_.Exception.Message)" }
}

Step 'PowerShell' { "$($PSVersionTable.PSVersion) $($PSVersionTable.PSEdition)" }
Step 'Windows' { [Environment]::OSVersion.Version }
# Anything other than FullLanguage (AppLocker, WDAC) blocks the plugin's script.
Step 'Language mode' { $ExecutionContext.SessionState.LanguageMode }
Step 'powershell.exe path' {
  $path = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
  if (-not (Test-Path $path)) { throw "not found: $path" }
  'found'
}
Step 'WinRT UserConsentVerifier' {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $script:ucv = [Windows.Security.Credentials.UI.UserConsentVerifier,Windows.Security.Credentials.UI,ContentType=WindowsRuntime]
  'loaded'
}
# "Available" means Windows Hello is set up. This call only asks; it shows nothing.
Step 'Windows Hello availability' {
  $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
  $type = $script:ucv.GetMethod('CheckAvailabilityAsync').ReturnType.GetGenericArguments()[0]
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($script:ucv::CheckAvailabilityAsync()))
  if (-not $task.Wait(15000)) { throw 'no answer within 15 s' }
  $task.Result
}
# Compiles C# (antivirus can block this) and asks for the window-owned dialog interface
# without calling any method on it.
Step 'Window-owned dialog interface' {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class BitjangProbe {
  [DllImport("combase.dll", CharSet = CharSet.Unicode)] private static extern int WindowsCreateString(string s, int len, out IntPtr h);
  [DllImport("combase.dll")] private static extern int WindowsDeleteString(IntPtr h);
  [DllImport("combase.dll")] private static extern int RoGetActivationFactory(IntPtr cls, ref Guid iid, out IntPtr factory);
  public static int Probe() {
    const string name = "Windows.Security.Credentials.UI.UserConsentVerifier";
    IntPtr cls = IntPtr.Zero, factory = IntPtr.Zero;
    try {
      Marshal.ThrowExceptionForHR(WindowsCreateString(name, name.Length, out cls));
      Guid iid = new Guid("39E050C3-4E74-441A-8DC0-B81104DF949C");
      return RoGetActivationFactory(cls, ref iid, out factory);
    } finally {
      if (factory != IntPtr.Zero) Marshal.Release(factory);
      if (cls != IntPtr.Zero) WindowsDeleteString(cls);
    }
  }
}
'@
  $hr = [BitjangProbe]::Probe()
  if ($hr -ne 0) { throw ('HRESULT 0x{0:X8}' -f $hr) }
  'present'
}
