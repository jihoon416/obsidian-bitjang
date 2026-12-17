/*!
 * The PowerShell / C# Windows Hello interop below is adapted from
 * "Fingerprint Lock" (https://github.com/alexpazzy/obsidian-fingerprint),
 * native/WindowsHelloAuth.ps1.
 *
 * MIT License
 *
 * Copyright (c) 2026 Alex Paz
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

// Constant script: no user data is ever inserted. Values arrive through
// the BITJANG_MODE, BITJANG_HWND and BITJANG_MSG environment variables.
export const HELLO_PS = `$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
function Done($token, $code) { [Console]::Out.WriteLine("BITJANG:$token"); exit $code }
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $ucv = [Windows.Security.Credentials.UI.UserConsentVerifier,Windows.Security.Credentials.UI,ContentType=WindowsRuntime]
  $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' } | Select-Object -First 1
  function Await($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(); $t.Result }
  $availType  = $ucv.GetMethod('CheckAvailabilityAsync').ReturnType.GetGenericArguments()[0]
  $verifyOp   = $ucv.GetMethod('RequestVerificationAsync').ReturnType
  $resultType = $verifyOp.GetGenericArguments()[0]

  $avail = Await ($ucv::CheckAvailabilityAsync()) $availType
  if ("$avail" -ne 'Available') { Done 'UNAVAILABLE' 2 }
  if ($env:BITJANG_MODE -eq 'check') { Done 'AVAILABLE' 0 }

  $msg = 'Unlock Obsidian'
  if ($env:BITJANG_MSG) { $msg = $env:BITJANG_MSG }
  $op = $null
  if ($env:BITJANG_HWND -match '^[0-9]+$') {
    try {
      Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class BitjangHello {
  [ComImport, Guid("39E050C3-4E74-441A-8DC0-B81104DF949C"), InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
  private interface IInterop { IntPtr RequestVerificationForWindowAsync(IntPtr hwnd, IntPtr message, ref Guid riid); }
  [DllImport("combase.dll", CharSet = CharSet.Unicode)] private static extern int WindowsCreateString(string s, int len, out IntPtr h);
  [DllImport("combase.dll")] private static extern int WindowsDeleteString(IntPtr h);
  [DllImport("combase.dll")] private static extern int RoGetActivationFactory(IntPtr cls, ref Guid iid, out IntPtr factory);
  public static object Request(IntPtr hwnd, string message, Guid asyncIid) {
    const string name = "Windows.Security.Credentials.UI.UserConsentVerifier";
    IntPtr cls = IntPtr.Zero, msg = IntPtr.Zero, factory = IntPtr.Zero, op = IntPtr.Zero;
    try {
      Marshal.ThrowExceptionForHR(WindowsCreateString(name, name.Length, out cls));
      Guid iid = typeof(IInterop).GUID;
      Marshal.ThrowExceptionForHR(RoGetActivationFactory(cls, ref iid, out factory));
      Marshal.ThrowExceptionForHR(WindowsCreateString(message, message.Length, out msg));
      op = ((IInterop)Marshal.GetObjectForIUnknown(factory)).RequestVerificationForWindowAsync(hwnd, msg, ref asyncIid);
      return Marshal.GetObjectForIUnknown(op);
    } finally {
      if (op != IntPtr.Zero) Marshal.Release(op);
      if (factory != IntPtr.Zero) Marshal.Release(factory);
      if (msg != IntPtr.Zero) WindowsDeleteString(msg);
      if (cls != IntPtr.Zero) WindowsDeleteString(cls);
    }
  }
}
'@
      $op = [BitjangHello]::Request([IntPtr][long]$env:BITJANG_HWND, $msg, $verifyOp.GUID)
    } catch { $op = $null }   # ownerless fallback
  }
  if ($null -eq $op) { $op = $ucv::RequestVerificationAsync($msg) }
  $result = Await $op $resultType
  if ("$result" -eq 'Verified') { Done 'VERIFIED' 0 }
  if ("$result" -eq 'Canceled') { Done 'CANCELED' 1 }
  Done 'FAILED' 1
} catch { Done 'ERROR' 3 }`;
