#!/usr/bin/env bash
# Builds two workspaces one changeset behind /main whose update fails on some files, to see how the legacy GUI's
# update report, "Retry update", "Update forced" and the Update of selected paths behave. A third workspace checks in.
# /tmp/uvcs-update-errors (standard, the Plastic mode) and /tmp/uvcs-update-errors-gluon (partial, Gluon) each get:
#   Assets/Scripts/Player.cs  changed on disk without a checkout, and changed on the branch
#   Assets/Art/Ship.png       held open by a process (Windows) or in a read-only folder (macOS, Linux; untested)
#   Assets/Audio              a private file where the branch adds a folder
#   Enemy.cs, Hud.cs, Level1.unity, README.md  changed on the branch only: they update cleanly
# What cm does with them (cm 11.0.16, Windows):
#   Gluon (`cm partial update`): everything else updates, and one row each for Player.cs ("already changed") and
#     Ship.png ("being used by another process"). After `release`, a retry downloads Ship.png. Audio is renamed
#     Audio.private.0, with no row.
#   Plastic mode (`cm update`): Ship.png held stops the whole update ("locked by another program"); so does
#     Audio ("already exists"). With both removed, Player.cs goes to a merge instead of a row.
# Usage: scripts/sandboxes/update-errors.sh            → repo update-errors@local, the workspaces above
#        scripts/sandboxes/update-errors.sh release    → frees Ship.png in both workspaces, for "Retry update"
set -euo pipefail
REPO=update-errors@local
PLASTIC=/tmp/uvcs-update-errors
GLUON=/tmp/uvcs-update-errors-gluon
AUTHOR=/tmp/uvcs-update-errors-author
LOCKER_PID=/tmp/uvcs-update-errors-locker.pid
HELD_FILE=Assets/Art/Ship.png

is_windows() { case "$(uname -s)" in MINGW* | MSYS* | CYGWIN*) true ;; *) false ;; esac; }

release() {
  if [ -f "$LOCKER_PID" ]; then
    kill "$(cat "$LOCKER_PID")" 2>/dev/null || true
    rm -f "$LOCKER_PID"
  fi
  for wk in "$PLASTIC" "$GLUON"; do
    [ -d "$wk/$(dirname "$HELD_FILE")" ] && chmod u+w "$wk/$(dirname "$HELD_FILE")"
  done
  return 0
}

# Windows: a process opens the file with no sharing, so cm can neither replace nor delete it.
# Elsewhere: a read-only folder, so cm can't write the new file into it.
hold() {
  if is_windows; then
    local opens=''
    for wk in "$@"; do
      opens+="[IO.File]::Open('$(cygpath -w "$wk/$HELD_FILE")','Open','ReadWrite','None') | Out-Null; "
    done
    powershell.exe -NoProfile -Command "$opens Start-Sleep -Seconds 86400" >/dev/null 2>&1 &
    echo $! > "$LOCKER_PID"
    disown
  else
    for wk in "$@"; do chmod a-w "$wk/$(dirname "$HELD_FILE")"; done
  fi
}

if [ "${1:-}" = release ]; then
  release
  echo "Released $HELD_FILE in $PLASTIC and $GLUON: \"Retry update\" can download it now"
  exit 0
fi

release
for wk in "$PLASTIC" "$GLUON" "$AUTHOR"; do
  cm wk delete "$wk" >/dev/null 2>&1 || true
  rm -rf "$wk"
done
cm rmrep "$REPO" >/dev/null 2>&1 || true
cm mkrep "$REPO" >/dev/null

# cm detects edits by timestamp, so edits in the same second as the last checkin would be missed.
w() { sleep 1; mkdir -p "$(dirname "$1")"; printf '%s\n' "$2" > "$1"; }

mkdir -p "$AUTHOR" && cm wk create update-errors-author "$AUTHOR" "$REPO" >/dev/null
cd "$AUTHOR"
w Assets/Scripts/Player.cs 'public class Player { float speed = 10f; }'
w Assets/Scripts/Enemy.cs 'public class Enemy { int health = 3; }'
w Assets/Scripts/Hud.cs 'public class Hud {}'
w Assets/Art/Ship.png 'ship texture v1'
w Assets/Scenes/Level1.unity 'scene level 1'
w Docs/README.md '# Space game'
cm ci --all --private -c "A small space game" >/dev/null

mkdir -p "$PLASTIC" "$GLUON"
cm wk create update-errors "$PLASTIC" "$REPO" >/dev/null
cm wk create update-errors-gluon "$GLUON" "$REPO" >/dev/null
(cd "$PLASTIC" && cm update >/dev/null)
# "+/" is refused (the root counts as loaded), so the partial workspace loads each top folder.
# MSYS_NO_PATHCONV: Git Bash would turn "+/Assets" into a Windows path.
(cd "$GLUON" && MSYS_NO_PATHCONV=1 cm partial configure "+/Assets" "+/Docs" --silent)

# The changeset the two workspaces don't have yet.
w Assets/Scripts/Player.cs 'public class Player { float speed = 14f; float boost = 2f; }'
w Assets/Scripts/Enemy.cs 'public class Enemy { int health = 5; }'
w Assets/Scripts/Hud.cs 'public class Hud { bool showLap = true; }'
w Assets/Art/Ship.png 'ship texture v2, red stripes'
w Assets/Scenes/Level1.unity 'scene level 1, with asteroids'
w Docs/README.md '# Space game: arrows to steer, space to boost.'
w Assets/Audio/Engine.wav 'engine sound'
cm ci --all --private -c "Faster ship, tougher enemies, engine sound" >/dev/null

for wk in "$PLASTIC" "$GLUON"; do
  cd "$wk"
  w Assets/Scripts/Player.cs 'public class Player { float speed = 12f; } // tuned here, not checked out'
  w Assets/Audio 'a private file where the branch puts a folder'
done
hold "$PLASTIC" "$GLUON"

echo "Plastic mode: $PLASTIC; Gluon: $GLUON. Each is one changeset behind, with Player.cs changed,"
echo "$HELD_FILE held and a file at Assets/Audio. Run '$0 release' to free $HELD_FILE before a retry."
