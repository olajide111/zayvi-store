#!/bin/bash
# Vercel "Ignored Build Step". Exit 0 = SKIP the build, exit 1 = BUILD.
# Why: the free Vercel plan allows 100 deployments a day and every pushed
# branch builds a Preview, so busy days hit the limit and block real builds.
#
# Builds happen for: the branches listed below (plus any in
# ZAYVI_VERCEL_BUILD_BRANCHES, comma separated), and any commit whose message
# contains "[vercel build]" (use it when a branch needs a Preview link).
# Everything else is skipped. Delete vercel.json to go back to build-everything.

branch="${VERCEL_GIT_COMMIT_REF:-}"
message="${VERCEL_GIT_COMMIT_MESSAGE:-}"
allowed="main,zayvi-admin-dashboard,${ZAYVI_VERCEL_BUILD_BRANCHES:-}"

# Not a git-triggered build (CLI or API deploy): always build.
if [ -z "$branch" ]; then
  echo "No branch information: building."
  exit 1
fi

if [[ "$message" == *"[vercel build]"* ]]; then
  echo "Commit asks for a build: building $branch."
  exit 1
fi

IFS=',' read -ra list <<< "$allowed"
for name in "${list[@]}"; do
  if [ -n "$name" ] && [ "$name" = "$branch" ]; then
    echo "Branch $branch is on the build list: building."
    exit 1
  fi
done

echo "Branch $branch is not on the build list: skipping to save daily deployments."
exit 0
