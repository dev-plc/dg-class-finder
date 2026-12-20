#!/usr/bin/env bash
# sync_repo_md_to_github_kb.sh  (2026-12-20 개정)
#
# GitHub Actions 안에서 실행된다. 현재 저장소의 .md 파일을
# dev-plc/knowledge-base 의 <저장소명>/ 폴더로 **한 번의 커밋**으로 미러링한다.
#
# 종전(파일마다 Contents API PUT) 대비 달라진 점
#   - 파일 하나당 커밋 하나 → push 하나당 커밋 하나
#   - 원본에서 지운 md 도 knowledge-base 에서 지워진다 (해당 저장소 폴더 안에서만)
#   - 큰 파일도 문제없다 (종전 방식은 원본 96 KB 부터 `Argument list too long`)
#   - 다른 저장소의 미러와 동시에 돌아도 push 충돌 시 다시 받아 재시도한다
#
# 필요 환경변수
#   GH_TOKEN   knowledge-base 에 쓰기 권한이 있는 PAT (secrets.KB_GITHUB_TOKEN)
#   KB_REPO    예: dev-plc/knowledge-base

set -euo pipefail

KB_REPO="${KB_REPO:?KB_REPO 환경변수가 필요합니다}"
: "${GH_TOKEN:?GH_TOKEN 환경변수가 필요합니다}"
REPO_NAME="${GITHUB_REPOSITORY#*/}"
SRC_SHA="${GITHUB_SHA:-local}"
KB_DIR="${RUNNER_TEMP:-/tmp}/knowledge-base"

KB_URL="${KB_URL:-https://github.com/${KB_REPO}.git}"  # KB_URL 은 로컬 테스트용

# 토큰을 명령행·URL 에 넣지 않고 gh 의 git 자격 증명 도우미로 넘긴다
case "$KB_URL" in https://github.com/*) gh auth setup-git ;; esac
rm -rf "$KB_DIR"
git clone -q --depth 50 "$KB_URL" "$KB_DIR"

# 이 저장소 폴더를 비우고 지금의 md 로 다시 채운다 → 지운 md 도 반영된다.
# (다른 저장소 폴더는 건드리지 않는다. 내용이 같은 파일은 git 이 변경으로 보지 않는다.)
rm -rf "${KB_DIR:?}/${REPO_NAME:?}"
mkdir -p "$KB_DIR/$REPO_NAME"
find . -type f -name "*.md" \
  -not -path "./.git/*" -not -path "*/node_modules/*" -not -path "*/vendor/*" \
  -not -path "*/.venv/*" -not -path "*/venv/*" -not -path "*/dist/*" \
  -not -path "*/build/*" -not -path "./.github/*" -print0 \
| while IFS= read -r -d '' f; do
    rel="${f#./}"
    mkdir -p "$KB_DIR/$REPO_NAME/$(dirname "$rel")"
    cp "$f" "$KB_DIR/$REPO_NAME/$rel"
  done

cd "$KB_DIR"
git add -A -- "$REPO_NAME"
if git diff --cached --quiet; then
  echo "knowledge-base: 바뀐 md 없음"
  exit 0
fi

git diff --cached --stat
git -c user.name="kb-mirror[bot]" -c user.email="kb-mirror@users.noreply.github.com" \
  commit -q -m "sync($REPO_NAME): ${SRC_SHA:0:7}"

for attempt in 1 2 3 4; do
  if git push -q origin HEAD; then
    echo "knowledge-base 미러링 완료 (${attempt}번째 시도)"
    exit 0
  fi
  echo "push 충돌 — 최신을 받아 다시 시도합니다"
  sleep $((attempt * 3))
  git fetch -q --depth 50 origin
  git rebase -q "origin/$(git rev-parse --abbrev-ref HEAD)"
done

echo "knowledge-base push 가 4번 모두 실패했습니다" >&2
exit 1
