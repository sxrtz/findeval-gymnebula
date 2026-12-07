# Pruebas del bastionado de Nginx (web) desde el PC, es decir, desde la red externa ("Internet").
# Uso en PowerShell:  powershell -ExecutionPolicy Bypass -File bastionado-web.ps1
$U = "https://192.168.50.10"
function Prueba($nombre, $esperado, $obtenido) {
  $ok = if ("$obtenido" -like "*$esperado*") { "OK " } else { "MAL" }
  "{0}  {1,-42} esperado: {2,-14} obtenido: {3}" -f $ok, $nombre, $esperado, $obtenido
}
"=== Bastionado de web (" + (Get-Date) + ") ==="
Prueba "HTTP redirige a HTTPS"            "301" (curl.exe -s  -o NUL -w "%{http_code}" "http://192.168.50.10/")
Prueba "Metodo PUT"                       "405" (curl.exe -sk -o NUL -w "%{http_code}" -X PUT    "$U/api/clases")
Prueba "Metodo DELETE"                    "405" (curl.exe -sk -o NUL -w "%{http_code}" -X DELETE "$U/")
Prueba "Metodo TRACE"                     "405" (curl.exe -sk -o NUL -w "%{http_code}" -X TRACE  "$U/")
Prueba "Fichero oculto /.git/config"      "404" (curl.exe -sk -o NUL -w "%{http_code}" "$U/.git/config")
Prueba "Fichero oculto /.env"             "404" (curl.exe -sk -o NUL -w "%{http_code}" "$U/.env")
Prueba "Directorio sin indice"            "404" (curl.exe -sk -o NUL -w "%{http_code}" "$U/noexiste/")
Prueba "Administracion desde fuera"       "404" (curl.exe -sk -o NUL -w "%{http_code}" "$U/api/admin/ingresos")
$srv = (curl.exe -skI "$U/" | Select-String -Pattern '^Server:').Line
Prueba "Cabecera Server sin version"      "Server: nginx" $srv
$xp = curl.exe -skI "$U/api/salud" | Select-String -Pattern 'X-Powered-By'
Prueba "X-Powered-By oculto"              "no aparece" $(if ($xp) { $xp.Line } else { "no aparece" })
$big = "$env:TEMP\gymnebula-grande.txt"; Set-Content -Path $big -Value ("a" * 40000) -NoNewline -Encoding ascii
Prueba "Cuerpo de 40 KB (limite 16 KB)"   "413" (curl.exe -sk -o NUL -w "%{http_code}" -X POST -H "Content-Type: application/json" --data-binary "@$big" "$U/api/registro")
$lj = "$env:TEMP\gymnebula-login.json"; Set-Content -Path $lj -Value '{"email":"lucia@demo.cloud","password":"mala"}' -NoNewline -Encoding ascii
$r = 1..8 | ForEach-Object { curl.exe -sk -o NUL -w "%{http_code}" -X POST -H "Content-Type: application/json" --data-binary "@$lj" "$U/api/login" }
Prueba "8 logins seguidos (limite 5/min)" "429" ($r -join " ")
"--- Cabeceras de seguridad ---"
curl.exe -skI "$U/" | Select-String -Pattern 'Strict-Transport|Content-Security|X-Frame|X-Content-Type|Referrer|Permissions'
