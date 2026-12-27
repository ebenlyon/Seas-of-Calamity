#!/bin/bash
# Builds everything a release needs into desktop/out, laid out the way GitHub serves it:
#   latest/download/  the launcher, latest.json and patchnotes.txt
#   download/vX.Y.Z/  the same files and the game's zip
# Needs Node.js, the .NET SDK (8 or newer) and zip. Works on Linux, macOS and Windows (Git Bash).
set -euo pipefail
cd "$(dirname "$0")/.."

version=$(node scripts/patch.mjs --current)
out=desktop/out
files=$out/download/v$version
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
rm -rf $out
mkdir -p "$files" $out/latest/download "$work/game/web"

npm run build
dotnet build -c Release desktop/game/Game.csproj -p:Version="$version" -o "$work/build-game"
dotnet build -c Release desktop/launcher/Launcher.csproj -o "$work/build-launcher"

cp "$work/build-game/The Seas of Calamity.exe" "$work/build-game/Microsoft.Web.WebView2.Core.dll" "$work/build-game/Microsoft.Web.WebView2.WinForms.dll" "$work/game/"
cp "$work/build-game/runtimes/win-x64/native/WebView2Loader.dll" "$work/game/"
webview=$(sed -n 's/.*WebView2" Version="\(.*\)".*/\1/p' desktop/game/Game.csproj)
cp "$(dotnet nuget locals global-packages --list | sed 's/^global-packages: //')microsoft.web.webview2/$webview/LICENSE.txt" "$work/game/WebView2 license.txt"
cp dist/index.html "$work/game/web/"
(cd "$work/game" && zip -qr - .) > "$files/SeasOfCalamity-win64.zip"
cp "$work/build-launcher/SeasOfCalamityLauncher.exe" patchnotes.txt "$files/"
node desktop/manifest.mjs "$files" "$version"
cp "$files/SeasOfCalamityLauncher.exe" "$files/patchnotes.txt" "$files/latest.json" $out/latest/download/
ls -l "$files"
