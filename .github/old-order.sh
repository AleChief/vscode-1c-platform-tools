set -e
sed -i 's/const inCache = refresh ? undefined : usable;/if (refresh) { await clearReleaseCache(baseDir, spec); }\n\t&/' src/shared/githubReleaseLoader.ts
sed -i 's/const loaded = cachedJava(current) !== undefined;/&\n\tawait clearJre(current);/' src/features/metadata/mdSparrowBootstrap.ts
git diff --stat
test "$(git diff --name-only | wc -l)" = 2
