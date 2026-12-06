# Rebuilds the offline copy (present.html) and the PDF from project/.
# The PDF step needs a static server on this folder at port 8799:
#   python -m http.server 8799 --bind 127.0.0.1     (run from SUBMISSION\slides)
Set-Location $PSScriptRoot
$utf8 = New-Object Text.UTF8Encoding $false
$order = ([IO.File]::ReadAllText("$PSScriptRoot\project\deck.json") | ConvertFrom-Json).order
$css = [IO.File]::ReadAllText("$PSScriptRoot\project\deck.css")
$body = ''
foreach ($id in $order) {
  $s = [IO.File]::ReadAllText("$PSScriptRoot\project\slides\$id.html")
  $s = $s.Replace('src="/_blob/cf7838d5cde984a5b1210e8802100ec0"', 'src="img/twin_whatif.png"').Replace('src="/_blob/548a9ec5b539d7a6877ced38512855fd"', 'src="img/sleep_window.png"')
  $body += "<div class='page'>$s</div>`n"
}
$shell = [IO.File]::ReadAllText("$PSScriptRoot\present_shell.html")
$html = $shell.Replace('/*DECK_CSS*/', $css).Replace('<!--SLIDES-->', $body)
[IO.File]::WriteAllText("$PSScriptRoot\present.html", $html, $utf8)
$chrome = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
& $chrome --headless=new --disable-gpu --no-pdf-header-footer --virtual-time-budget=8000 --print-to-pdf="$PSScriptRoot\alea_pitch.pdf" 'http://127.0.0.1:8799/present.html' 2>&1 | Select-Object -Last 1
