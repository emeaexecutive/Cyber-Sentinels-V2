// Test-VM-only mode selection. Never changes the checked-in middleware or a deployable artifact.
export function fullPlatformFixtureSource(filename, source, fullPlatform) {
  if (!fullPlatform || !/[\\/]middleware\.ts$/.test(filename)) return source;
  const marker = "const WEBSITE_RELEASE_ONLY = true;";
  if (source.split(marker).length !== 2) throw new Error("Expected one website-only release marker");
  return source.replace(marker, "const WEBSITE_RELEASE_ONLY = false;");
}
