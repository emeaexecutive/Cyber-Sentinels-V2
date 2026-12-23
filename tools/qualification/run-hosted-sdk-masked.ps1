# Supported customer credential entry: never place the key in chat, arguments or a file.
[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$ContextPath)
$ErrorActionPreference='Stop'
$context = Get-Content -Raw -LiteralPath $ContextPath -Encoding utf8 | ConvertFrom-Json
if ($context.projectId -ne 'prj_nLXKcloPF9ZUBsiGAkyVWOJe1OOk' -or $context.sourceSha -notmatch '^[a-f0-9]{40}$' -or $context.deploymentSha -ne $context.sourceSha) { throw 'Verified exact Acceptance context required.' }
$secret = Read-Host 'Existing Staging Test API key (masked; never sent to chat)' -AsSecureString
$pointer=[IntPtr]::Zero
try {
 $pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
 $env:ACCEPTANCE_TEST_API_KEY=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
 if ($env:ACCEPTANCE_TEST_API_KEY -cnotmatch '^cs_test_[A-Za-z0-9_-]{12}\.[A-Za-z0-9_-]{43}$') { throw 'Only the issued Test client key is accepted.' }
 & vercel.cmd env run -e preview --project prj_nLXKcloPF9ZUBsiGAkyVWOJe1OOk -- node --import=tsx tools/qualification/hosted-sdk-journey.mjs --execute --context $ContextPath
 if ($LASTEXITCODE -ne 0) { throw 'Journey did not pass. Preserve its redacted receipt; do not retry mutations blindly.' }
} finally {
 Remove-Item Env:ACCEPTANCE_TEST_API_KEY -ErrorAction SilentlyContinue
 if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
 $secret.Dispose()
}
