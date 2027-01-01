#!/bin/bash
# DO THE TWO VERSIONS WRITE THE SAME FILES? Generates the example with PHP then with JavaScript, and compares byte for byte.
# Needs PHP, Node and a MySQL 8 where example/club.sql is loaded (MYSQL_HOST, MYSQL_LOGIN and MYSQL_PASSWD, see cfg/cfg_generator.example.php)
set -e
root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/php/cfg" "$work/php/lib" "$work/js"
cp "$root/jsmakeapi.php" "$work/php/"
cp "$root"/lib/{home.html,password.html,example.html,messages.json} "$work/php/lib/"
cp "$root/cfg/openapi_responses.json" "$work/php/cfg/"
cp "$root/cfg/site.example.jsonc" "$work/php/cfg/site.jsonc"
cp "$root/cfg/cfg_generator.example.php" "$work/php/cfg/cfg_generator.php"
node "$root/test/generate.js" "$work/php" "$work/js" FILES "$root/example/club.sql"
(cd "$work/php" && php jsmakeapi.php FILES > /dev/null && rm -r jsmakeapi.php cfg lib/home.html lib/password.html lib/example.html lib/messages.json)
diff -r "$work/php" "$work/js" && echo "Both versions write the same files."
