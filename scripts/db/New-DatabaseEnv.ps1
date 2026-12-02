$ErrorActionPreference = 'Stop'

$repositoryRoot = Join-Path $PSScriptRoot '../..'
$templatePath = Join-Path $repositoryRoot '.env.example'
$envPath = Join-Path $repositoryRoot '.env'

if (Test-Path -LiteralPath $envPath) {
    throw 'The .env file already exists. Keep it when restarting an initialized database.'
}

$credentialNames = @(
    'ANCHORKB_DB_BOOTSTRAP_PASSWORD'
    'ANCHORKB_DB_MIGRATION_PASSWORD'
    'ANCHORKB_DB_RUNTIME_PASSWORD'
)
$template = [System.IO.File]::ReadAllText($templatePath).Replace("`r`n", "`n")
$random = [System.Security.Cryptography.RandomNumberGenerator]::Create()

try {
    foreach ($name in $credentialNames) {
        $placeholder = '(?m)^' + [regex]::Escape($name) + '=$'
        if ([regex]::Matches($template, $placeholder).Count -ne 1) {
            throw "Expected one empty $name entry in .env.example."
        }

        $bytes = [byte[]]::new(32)
        $random.GetBytes($bytes)
        $password = [System.BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
        $template = [regex]::Replace($template, $placeholder, "$name=$password")
    }
} finally {
    $random.Dispose()
}

$content = [System.Text.Encoding]::UTF8.GetBytes($template)
$envFile = [System.IO.File]::Open($envPath, [System.IO.FileMode]::CreateNew)
try {
    $envFile.Write($content, 0, $content.Length)
} finally {
    $envFile.Dispose()
}

Write-Output 'Created .env with three local database credentials.'
