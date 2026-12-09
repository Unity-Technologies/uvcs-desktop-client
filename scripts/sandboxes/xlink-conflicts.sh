#!/usr/bin/env bash
# Builds a branch to merge into main whose xlinks conflict: a read-only xlink each side pointed to another changeset
# (a read-only xlink conflict), a read-only xlink only the branch moved (a change that applies cleanly), and a writable
# xlink whose repository has conflicts of its own: a file the branch deleted while main changed it, and a read-only
# xlink inside it that each side pointed elsewhere. Merge /main/feature from the Branches view.
# A second workspace, left behind on main, has main's read-only xlink change as incoming; a third, behind too, has a
# local change, which stops the update at that xlink.
# Usage: scripts/sandboxes/xlink-conflicts.sh [repo-name [workspace-folder]]
#   → repos xlink-conflicts@local, -shaders, -engine and -fonts, workspaces /tmp/uvcs-xlink-conflicts, -behind and -behind-changed
# It deletes and recreates them, so it takes only names: the repositories are always on the local server, the
# workspaces always folders of /tmp.
set -euo pipefail
NAME=${1:-xlink-conflicts}
FOLDER=${2:-uvcs-xlink-conflicts}
case "$NAME/$FOLDER" in
  */*/* | *@* | *..* | */. | */-* | *[[:space:]]*) echo "Give names only (no server, no path): $NAME $FOLDER" >&2; exit 1 ;;
esac
REPO="$NAME@local"
SHADERS="$NAME-shaders@local"
ENGINE="$NAME-engine@local"
FONTS="$NAME-fonts@local"
WK="/tmp/$FOLDER"
BEHIND_WK="$WK-behind"
CHANGED_WK="$WK-behind-changed"

for repo in "$REPO" "$SHADERS" "$ENGINE" "$FONTS"; do cm rmrep "$repo" >/dev/null 2>&1 || true; done
for wk in "$WK" "$BEHIND_WK" "$CHANGED_WK" "$WK-shaders" "$WK-engine" "$WK-fonts"; do
  cm wk delete "$wk" >/dev/null 2>&1 || true; rm -rf "$wk"
done

commit() { cm ci --all --private -c "$1" >/dev/null; }
# cm detects edits by timestamp, so edits in the same second as the last checkin would be missed.
w() { sleep 1; mkdir -p "$(dirname "$1")"; printf '%s\n' "$2" > "$1"; }
workspace() { cm mkrep "$2" >/dev/null; mkdir -p "$1"; cm wk create "$(basename "$1")" "$1" "$2" >/dev/null; }
# Git Bash on Windows would turn the folders of a repository ("/", "/Water") into paths of its own.
xlink() { MSYS_NO_PATHCONV=1 cm xlink "$@" >/dev/null; }

# A library with three labelled changesets: the base, the branch's choice and main's.
library() {
  workspace "$1" "$2"
  cd "$1"
  w "$3" "v1"; commit "Version 1"; cm mklabel lb:v1 >/dev/null
  w "$3" "v2"; commit "Version 2"; cm mklabel lb:v2 >/dev/null
  w "$3" "v3"; commit "Version 3"; cm mklabel lb:v3 >/dev/null
}
library "$WK-shaders" "$SHADERS" Water/Water.shader
library "$WK-fonts" "$FONTS" Fonts/Title.ttf

# The engine, xlinked writable by the game, holds a read-only xlink of its own.
workspace "$WK-engine" "$ENGINE"
cd "$WK-engine"
w Runtime/Core.cs "public class Core {}"
w Runtime/Legacy.cs "public class Legacy {}"
xlink Fonts / "lb:v1@$FONTS"
commit "Engine"
cm mklabel lb:v1 >/dev/null

workspace "$WK" "$REPO"
cd "$WK"
w README.md "# Xlink conflicts"
mkdir -p Packages
commit "Game"
xlink -w Packages/Engine / "lb:v1@$ENGINE"
xlink Packages/Shaders / "lb:v1@$SHADERS"
xlink Packages/Water /Water "lb:v1@$SHADERS"
commit "Xlink the engine, the shaders and the water"
cm update >/dev/null

mkdir -p "$BEHIND_WK"
cm wk create "$(basename "$BEHIND_WK")" "$BEHIND_WK" "$REPO" >/dev/null
(cd "$BEHIND_WK" && cm update >/dev/null)
mkdir -p "$CHANGED_WK"
cm wk create "$(basename "$CHANGED_WK")" "$CHANGED_WK" "$REPO" >/dev/null
(cd "$CHANGED_WK" && cm update >/dev/null)

cm mkbranch main/feature >/dev/null
cm switch br:/main/feature >/dev/null
xlink -e Packages/Shaders "lb:v2@$SHADERS"
xlink -e Packages/Water "lb:v2@$SHADERS"
w Packages/Engine/Runtime/Core.cs "public class Core { int frame; }"
cm rm Packages/Engine/Runtime/Legacy.cs >/dev/null
xlink -e Packages/Engine/Fonts "lb:v2@$FONTS"
commit "Feature: newer shaders and fonts, no legacy engine code"

cm switch br:/main >/dev/null
xlink -e Packages/Shaders "lb:v3@$SHADERS"
w Packages/Engine/Runtime/Legacy.cs "public class Legacy { int kept; }"
xlink -e Packages/Engine/Fonts "lb:v3@$FONTS"
commit "Main: other shaders and fonts, legacy engine code changed"

w "$CHANGED_WK/README.md" "# Xlink conflicts, changed while behind"

echo "Built $REPO: merge /main/feature into $WK (on /main)."
echo "  Read-only xlink conflict: Packages/Shaders ($SHADERS lb:v2 incoming, lb:v3 yours)"
echo "  Read-only xlink change, no conflict: Packages/Water (/Water of $SHADERS, lb:v1 → lb:v2)"
echo "  Conflicts inside the writable xlink Packages/Engine ($ENGINE): Runtime/Legacy.cs deleted ↔ changed,"
echo "    and its read-only xlink Fonts ($FONTS lb:v2 incoming, lb:v3 yours)"
echo "  $BEHIND_WK is behind on /main: its incoming changes hold the Packages/Shaders xlink change."
echo "  $CHANGED_WK is behind too, with README.md changed: the xlink change stops its update."
