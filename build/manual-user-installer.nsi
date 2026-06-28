Unicode true
ManifestDPIAware true
RequestExecutionLevel user

!include "MUI2.nsh"

!define PRODUCT_NAME "UniApply"
!define INSTALL_DIR_NAME "UniApply"
!define MAIN_EXE "UniApply.exe"
!define START_MENU_DIR "UniApply"
!define UNINSTALL_REG_KEY "UniApplyUser"

!ifndef SOURCE_DIR
  !error "SOURCE_DIR is required"
!endif
!ifndef OUTPUT_FILE
  !error "OUTPUT_FILE is required"
!endif
!ifndef INSTALLER_ICON
  !define INSTALLER_ICON "build\\icon.ico"
!endif
!ifndef INSTALLER_HEADER_BITMAP
  !define INSTALLER_HEADER_BITMAP "build\\installerHeader.bmp"
!endif
!ifndef INSTALLER_SIDEBAR_BITMAP
  !define INSTALLER_SIDEBAR_BITMAP "build\\installerSidebar.bmp"
!endif
!ifndef LICENSE_FILE
  !define LICENSE_FILE "build\\license.txt"
!endif

Name "${PRODUCT_NAME}"
OutFile "${OUTPUT_FILE}"
InstallDir "$LOCALAPPDATA\\Programs\\${INSTALL_DIR_NAME}"
InstallDirRegKey HKCU "Software\\${INSTALL_DIR_NAME}" "InstallDir"
BrandingText "UniApply Installer"

!define MUI_ABORTWARNING
!define MUI_ICON "${INSTALLER_ICON}"
!define MUI_UNICON "${INSTALLER_ICON}"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_BITMAP "${INSTALLER_HEADER_BITMAP}"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${INSTALLER_SIDEBAR_BITMAP}"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "${INSTALLER_SIDEBAR_BITMAP}"
!define MUI_WELCOMEPAGE_TITLE "Install ${PRODUCT_NAME}"
!define MUI_WELCOMEPAGE_TEXT "UniApply is an offline-first desktop workspace for school selection, profile evaluation, application planning, archiving, and admission result tracking.$\r$\n$\r$\nCore features stay local except for a small number of online resources such as maps. GPA, test scores, activities, essays, application lists, and results are not automatically uploaded to a server."
!define MUI_FINISHPAGE_TITLE "Installation complete"
!define MUI_FINISHPAGE_TEXT "${PRODUCT_NAME} is ready to use."
!define MUI_FINISHPAGE_RUN "$INSTDIR\\${MAIN_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Launch ${PRODUCT_NAME}"
!define MUI_UNFINISHPAGE_TITLE "Uninstall complete"
!define MUI_UNFINISHPAGE_TEXT "${PRODUCT_NAME} has been removed from this device."

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "${LICENSE_FILE}"
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_WELCOME
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH

!insertmacro MUI_LANGUAGE "English"

Section "Main application (required)" SEC_MAIN
  SectionIn RO
  SetOutPath "$INSTDIR"
  File /r "${SOURCE_DIR}\\*"

  WriteRegStr HKCU "Software\\${INSTALL_DIR_NAME}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${UNINSTALL_REG_KEY}" "DisplayName" "${PRODUCT_NAME}"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${UNINSTALL_REG_KEY}" "DisplayIcon" "$INSTDIR\\${MAIN_EXE}"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${UNINSTALL_REG_KEY}" "Publisher" "UniApply Team"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${UNINSTALL_REG_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${UNINSTALL_REG_KEY}" "UninstallString" '"$INSTDIR\\Uninstall ${INSTALL_DIR_NAME}.exe"'
  WriteRegDWORD HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${UNINSTALL_REG_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${UNINSTALL_REG_KEY}" "NoRepair" 1
  WriteUninstaller "$INSTDIR\\Uninstall ${INSTALL_DIR_NAME}.exe"
SectionEnd

Section /o "Create desktop shortcut" SEC_DESKTOP
  CreateShortcut "$DESKTOP\\${PRODUCT_NAME}.lnk" "$INSTDIR\\${MAIN_EXE}"
SectionEnd

Section /o "Create Start Menu shortcuts" SEC_STARTMENU
  CreateDirectory "$SMPROGRAMS\\${START_MENU_DIR}"
  CreateShortcut "$SMPROGRAMS\\${START_MENU_DIR}\\${PRODUCT_NAME}.lnk" "$INSTDIR\\${MAIN_EXE}"
  CreateShortcut "$SMPROGRAMS\\${START_MENU_DIR}\\Uninstall ${PRODUCT_NAME}.lnk" "$INSTDIR\\Uninstall ${INSTALL_DIR_NAME}.exe"
SectionEnd

LangString DESC_SEC_MAIN ${LANG_ENGLISH} "Install the main application."
LangString DESC_SEC_DESKTOP ${LANG_ENGLISH} "Create a desktop shortcut."
LangString DESC_SEC_STARTMENU ${LANG_ENGLISH} "Create Start Menu shortcuts."

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SEC_MAIN} $(DESC_SEC_MAIN)
  !insertmacro MUI_DESCRIPTION_TEXT ${SEC_DESKTOP} $(DESC_SEC_DESKTOP)
  !insertmacro MUI_DESCRIPTION_TEXT ${SEC_STARTMENU} $(DESC_SEC_STARTMENU)
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  Delete "$DESKTOP\\${PRODUCT_NAME}.lnk"
  Delete "$SMPROGRAMS\\${START_MENU_DIR}\\${PRODUCT_NAME}.lnk"
  Delete "$SMPROGRAMS\\${START_MENU_DIR}\\Uninstall ${PRODUCT_NAME}.lnk"
  RMDir "$SMPROGRAMS\\${START_MENU_DIR}"

  RMDir /r "$INSTDIR\\resources"
  RMDir /r "$INSTDIR\\locales"
  Delete "$INSTDIR\\${MAIN_EXE}"
  Delete "$INSTDIR\\chrome_100_percent.pak"
  Delete "$INSTDIR\\chrome_200_percent.pak"
  Delete "$INSTDIR\\d3dcompiler_47.dll"
  Delete "$INSTDIR\\dxcompiler.dll"
  Delete "$INSTDIR\\dxil.dll"
  Delete "$INSTDIR\\ffmpeg.dll"
  Delete "$INSTDIR\\icudtl.dat"
  Delete "$INSTDIR\\libEGL.dll"
  Delete "$INSTDIR\\libGLESv2.dll"
  Delete "$INSTDIR\\LICENSE"
  Delete "$INSTDIR\\LICENSE.electron.txt"
  Delete "$INSTDIR\\LICENSES.chromium.html"
  Delete "$INSTDIR\\resources.pak"
  Delete "$INSTDIR\\snapshot_blob.bin"
  Delete "$INSTDIR\\v8_context_snapshot.bin"
  Delete "$INSTDIR\\version"
  Delete "$INSTDIR\\vk_swiftshader.dll"
  Delete "$INSTDIR\\vk_swiftshader_icd.json"
  Delete "$INSTDIR\\vulkan-1.dll"
  Delete "$INSTDIR\\Uninstall ${INSTALL_DIR_NAME}.exe"
  RMDir /r "$INSTDIR"

  DeleteRegKey HKCU "Software\\${INSTALL_DIR_NAME}"
  DeleteRegKey HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${UNINSTALL_REG_KEY}"
SectionEnd
