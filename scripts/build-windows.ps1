$ErrorActionPreference="Stop"
Set-Location (Join-Path $PSScriptRoot "..\desktop")
$version="1.0.4402.50"
$cache=".cache\webview"
New-Item -ItemType Directory -Force -Path bin,.cache | Out-Null
if (!(Test-Path "$cache\lib\net462\Microsoft.Web.WebView2.Core.dll")) {
  Invoke-WebRequest -UseBasicParsing "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile .cache\webview.zip
  if ((Get-FileHash .cache\webview.zip).Hash -ne "CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B") {throw "Unexpected WebView2 package"}
  Expand-Archive .cache\webview.zip $cache -Force
}
Copy-Item "$cache\lib\net462\Microsoft.Web.WebView2.Core.dll","$cache\lib\net462\Microsoft.Web.WebView2.WinForms.dll","$cache\runtimes\win-x64\native\WebView2Loader.dll" bin
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize /out:bin\Filmrail.exe /r:bin\Microsoft.Web.WebView2.Core.dll /r:bin\Microsoft.Web.WebView2.WinForms.dll /win32manifest:windows\app.manifest windows\Filmrail.cs
if ($LASTEXITCODE) {throw "Windows compilation failed"}
