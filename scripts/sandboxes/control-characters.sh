#!/usr/bin/env bash
# Builds a repository whose changeset comments hold control characters (docs/features/files-history-annotate.md
# "History"): one with U+0010, which `cm history --xml` can't print, and one with a tab. The history of README.md and
# of the Assets folder lists every changeset, those included.
# Usage: scripts/sandboxes/control-characters.sh [repo-name [workspace-folder]]   → repo control-characters@local,
# workspace /tmp/uvcs-control-characters
# It deletes and recreates both, so it takes only names: the repository is always on the local server, the workspace
# always a folder of /tmp.
set -euo pipefail
NAME=${1:-control-characters}
FOLDER=${2:-uvcs-control-characters}
case "$NAME/$FOLDER" in
  */*/* | *@* | *..* | */. | */-* | *[[:space:]]*) echo "Give names only (no server, no path): $NAME $FOLDER" >&2; exit 1 ;;
esac
REPO="$NAME@local"
WK="/tmp/$FOLDER"
COMMENTS=$(mktemp -d)
trap 'rm -rf "$COMMENTS"' EXIT

cm rmrep "$REPO" >/dev/null 2>&1 || true
cm wk delete "$WK" >/dev/null 2>&1 || true
rm -rf "$WK"
cm mkrep "$REPO" >/dev/null
mkdir -p "$WK"
cm wk create "$(basename "$WK")" "$WK" "$REPO" >/dev/null

# The comment is read from a file: `-c` can't hold a control character. printf turns `\020` and `\t` into them.
comment() { printf "$2\n" > "$COMMENTS/$1"; echo "$COMMENTS/$1"; }
# cm detects edits by timestamp, so edits in the same second as the last checkin would be missed.
w() { sleep 1; mkdir -p "$(dirname "$1")"; printf '%s\n' "$2" > "$1"; }
checkin() { cm ci --all --private -commentsfile="$1" >/dev/null; }

cd "$WK"
w README.md "# Control characters"
w Assets/Scripts/Player.cs "public class Player {}"
checkin "$(comment initial 'Initial project')"

w README.md "# Control characters, retried"
w Assets/Scripts/Player.cs "public class Player { float speed = 9f; }"
checkin "$(comment dle 'Fix the build\020: retry the download')"

w README.md "# Control characters, retried twice"
checkin "$(comment tab 'Columns\tseparated by a tab')"

w Assets/Scripts/Player.cs "public class Player { float speed = 10f; }"
checkin "$(comment last 'Speed up the player')"

echo "Workspace $WK on $REPO: open the history of README.md or Assets."
