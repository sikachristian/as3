Unicode true
RequestExecutionLevel user
ManifestSupportedOS all
SetCompressor /SOLID lzma
SetCompressorDictSize 32
Name "flashERAS"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\flashERAS"
VIProductVersion "1.0.0.1017"
VIAddVersionKey "ProductName" "flashERAS"
VIAddVersionKey "CompanyName" "sikahaus"
VIAddVersionKey "FileDescription" "flashERAS Setup (Windows x64)"
VIAddVersionKey "FileVersion" "1.0.0.1017"
VIAddVersionKey "LegalCopyright" "sikahaus"

!include "MUI2.nsh"
!include "x64.nsh"
!include "WinVer.nsh"

!define UNINSTALL "Software\Microsoft\Windows\CurrentVersion\Uninstall\flashERAS"
!define WEBVIEW "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
!define MUI_ICON "flashERAS.ico"
!define MUI_UNICON "flashERAS.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TEXT "Install flashERAS for this Windows account. Close flashERAS before updating.$\r$\n$\r$\nSetup includes Node.js, Java and Apache Royale. If Microsoft Edge WebView2 is missing, Setup will download it from Microsoft."
!define MUI_FINISHPAGE_RUN "$INSTDIR\flashERAS.exe"
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED
!define MUI_FINISHPAGE_SHOWREADME_TEXT "Create a desktop shortcut"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION DesktopShortcut
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Var lock
!macro LockApp
  System::Call 'kernel32::CreateMutexW(p 0, i 0, w "Local\sikahaus.flashERAS") p .s ?e'
  Pop $0
  Pop $lock
  ${If} $0 = 183
  ${OrIf} $lock = 0
    MessageBox MB_ICONSTOP|MB_OK "Close flashERAS and any other copies of Setup, then try again." /SD IDOK
    Abort
  ${EndIf}
!macroend

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP|MB_OK "flashERAS requires 64-bit Windows 10 or 11." /SD IDOK
    Abort
  ${EndIf}
  ReadRegDWORD $0 HKLM "SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full" "Release"
  ${If} $0 < 528040
    MessageBox MB_ICONSTOP|MB_OK "Install Microsoft .NET Framework 4.8 and run Setup again." /SD IDOK
    Abort
  ${EndIf}
  !insertmacro LockApp
FunctionEnd

Function un.onInit
  !insertmacro LockApp
FunctionEnd

Function DesktopShortcut
  CreateShortcut "$DESKTOP\flashERAS.lnk" "$INSTDIR\flashERAS.exe"
FunctionEnd

Function CheckWebView
  ; Microsoft's Evergreen Runtime records its version in the 32-bit registry view.
  SetRegView 32
  ReadRegStr $0 HKLM "${WEBVIEW}" "pv"
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    ReadRegStr $0 HKCU "${WEBVIEW}" "pv"
  ${EndIf}
FunctionEnd

Section "flashERAS" Main
  Call CheckWebView
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    DetailPrint "Installing Microsoft Edge WebView2..."
    InitPluginsDir
    SetOutPath "$PLUGINSDIR"
    File "MicrosoftEdgeWebview2Setup.exe"
    ExecWait '"$PLUGINSDIR\MicrosoftEdgeWebview2Setup.exe" /silent /install' $1
    Call CheckWebView
    ${If} $0 == ""
    ${OrIf} $0 == "0.0.0.0"
      MessageBox MB_ICONSTOP|MB_OK "Microsoft Edge WebView2 could not be installed. Check your connection or install the Evergreen Runtime, then run Setup again." /SD IDOK
      Abort
    ${EndIf}
  ${EndIf}
  SetOutPath "$INSTDIR"
  SetOverwrite on
  File /r "payload\*"
  ; Royale requires this directory even when it is empty.
  CreateDirectory "$INSTDIR\Studio\.tools\royale\frameworks"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\flashERAS.lnk" "$INSTDIR\flashERAS.exe"
  SetRegView 64
  WriteRegStr HKCU "${UNINSTALL}" "DisplayName" "flashERAS"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayVersion" "1.0 RC (1017)"
  WriteRegStr HKCU "${UNINSTALL}" "Publisher" "sikahaus"
  WriteRegStr HKCU "${UNINSTALL}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayIcon" "$INSTDIR\flashERAS.exe"
  WriteRegStr HKCU "${UNINSTALL}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINSTALL}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL}" "NoRepair" 1
  SectionGetSize 0 $0
  WriteRegDWORD HKCU "${UNINSTALL}" "EstimatedSize" $0
  System::Call 'kernel32::CloseHandle(p $lock)'
SectionEnd

Section "Uninstall"
  SetRegView 64
  DeleteRegKey HKCU "${UNINSTALL}"
  Delete "$SMPROGRAMS\flashERAS.lnk"
  Delete "$DESKTOP\flashERAS.lnk"
  !include "RemoveFiles.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
