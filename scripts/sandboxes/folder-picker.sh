#!/usr/bin/env bash
# Builds a repository with more folders and files than the folder chooser shows at once, to pick from in the New
# workspace dialog ("Only the folders I pick") and in Choose what to download: 24 top folders, each with a few files and
# a nested folder, names with spaces and accents, so the tree and the search scroll and a search for "Delivery" finds
# items in several folders. A partial workspace of it is made too, with one folder downloaded.
# Usage: scripts/sandboxes/folder-picker.sh   → repo folder-picker@local, workspace /tmp/uvcs-folder-picker
set -euo pipefail
REPO=folder-picker@local
WORKSPACE=/tmp/uvcs-folder-picker
AUTHOR=/tmp/uvcs-folder-picker-author

for path in "$WORKSPACE" "$AUTHOR"; do
  cm wk delete "$path" >/dev/null 2>&1 || true
  rm -rf "$path"
done
cm rmrep "$REPO" >/dev/null 2>&1 || true
cm mkrep "$REPO" >/dev/null

mkdir -p "$AUTHOR" && cm wk create folder-picker-author "$AUTHOR" "$REPO" >/dev/null
cd "$AUTHOR"
for area in Algorithms Art Audio Build Cloud Code Databases Design DevOps Docs Electronics Fonts Gameplay Localization \
  Marketing Networking Physics Prefabs Scenes Shaders Textures Tools UI "Third Party"; do
  mkdir -p "$area/Archive"
  printf '%s notes\n' "$area" > "$area/README.md"
  printf 'draft\n' > "$area/Continuous Delivery.md"
  printf 'plan\n' > "$area/Roadmap 2026.md"
  printf 'old\n' > "$area/Archive/Résumé.txt"
done
printf 'docs\n' > "Docs/Delivery checklist.md"
cm add -R ./* >/dev/null
cm ci -c "Folders to pick from" >/dev/null

mkdir -p "$WORKSPACE" && cm wk create folder-picker "$WORKSPACE" "$REPO" >/dev/null
cd "$WORKSPACE"
# MSYS_NO_PATHCONV: Git Bash would turn "+/Code" into a Windows path.
MSYS_NO_PATHCONV=1 cm partial configure "+/Code" --silent
echo "Folder picker ready: repo $REPO, a partial workspace with /Code at $WORKSPACE"
