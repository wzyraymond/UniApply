@echo off
setlocal
cd /d "%~dp0"

set "ELECTRON_EXE=%CD%\release\win-unpacked\electron.exe"
if not exist "%ELECTRON_EXE%" set "ELECTRON_EXE=%CD%\node_modules\electron\dist\electron.exe"

if not exist "%ELECTRON_EXE%" (
  echo 未找到可用的 Electron 运行时。
  echo 请先确保项目目录下存在 release\win-unpacked\electron.exe 或 node_modules\electron\dist\electron.exe
  pause
  exit /b 1
)

start "" "%ELECTRON_EXE%" "%CD%\electron\editor-main.mjs"
