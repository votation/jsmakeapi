<?php

// JSMAKEAPI: reads the structure of MySQL databases and writes the PHP APIs, their OpenAPI documentation and the JavaScript that calls them.
// It only reads the structure (columns, comments, keys, constraints), never the records.
// Everything specific to a site is in cfg/site.jsonc. How to use it: README.md

// This page shows the whole structure of the databases and rewrites the APIs: it only answers the computer it is installed on
if ((PHP_SAPI != 'cli') && !in_array($_SERVER['REMOTE_ADDR'] ?? '', array('127.0.0.1', '::1'))) { http_response_code(403); die("This page is only for this computer.\n"); }

ini_set('error_reporting', E_ALL);
$_EXE_START=microtime(true);
mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
if (!is_file("./cfg/cfg_generator.php") || !is_file("./cfg/site.jsonc")) die("cfg/cfg_generator.php or cfg/site.jsonc is missing: see README.md, Try it with PHP.\n");
include_once("./cfg/cfg_generator.php"); // connection to MySQL

function readjson(string $filename) { // Read a JSON file, where the lines starting with // are comments
	$json = json_decode(preg_replace('/^\s*\/\/.*$/m', '', file_get_contents($filename)), true);
	if ($json === null) die($filename." : JSON incorrect (".json_last_error_msg().")\n");
	return $json;
}

// Tables filled by lib/: no API is written for them
const HIDDEN_TABLES = array('logs', 'datalogs', 'signups', 'password_links', 'passkeys', 'passkey_challenges');

// SETTINGS OF THE SITE, explained in cfg/site.example.jsonc. The JavaScript version reads the same file.
$_SITE = readjson("./cfg/site.jsonc");
$_DATABASES = $_SITE['databases'];
$_FOLDER = $_SITE['folder'];
$_JS_FILE = $_SITE['js_file'];
$_JS_LIBRARY = $_SITE['js_library'];
$_JS_EXAMPLE = $_SITE['js_example'] ?? array();
$_API_INFO = $_SITE['api_info'];
$_LANGUAGE = $_SITE['language'] ?? 'en';
// Languages of the pages. English is always there: it is the language of last resort
$TEXT_LANGUAGES = array_values(preg_grep('/^[\w-]+$/', array_unique(array_merge($_SITE['languages'] ?? array($_LANGUAGE), array('en')))));
$MESSAGES = readjson("./lib/messages.json");
$EXTRAPATHS = is_file("./cfg/openapi_paths.json") ? readjson("./cfg/openapi_paths.json") : array(); // paths written by hand, per database
// Optional rules
$ADMIN_FIELDS = $_SITE['admin_fields'] ?? array();
$SELF_FIELDS = $_SITE['self_fields'] ?? array();
$VISITOR_TABLES = $_SITE['visitor_tables'] ?? array();
$ONLINE_FIELDS = $_SITE['online_fields'] ?? array();
$UNLISTED_TABLES = $_SITE['unlisted_tables'] ?? array();
$DISABLED_METHODS = $_SITE['disabled_methods'] ?? array();
$CITIZEN_METHODS = $_SITE['citizen_methods'] ?? array();
$PUBLISHING_STATUS = $_SITE['publishing_status'] ?? array();
$PROCESS_STATUS = $_SITE['process_status'] ?? array();
$ADMIN_STATUS = $_SITE['admin_status'] ?? array();
$PARTY_FIELDS = $_SITE['party_fields'] ?? array();
$PARTY_STATUS = $_SITE['party_status'] ?? array();
$MEMBERS = $_SITE['members'] ?? array();
$FROZEN_BY = $_SITE['frozen_by'] ?? array();
$STATUS_EXITS = $_SITE['status_exits'] ?? array();
$EXTREF = $_SITE['external_references'] ?? array();
$EXTREF_HINTS = $_SITE['external_hints'] ?? array();
$EXTRA_REWRITES = $_SITE['extra_rewrites'] ?? array();

if (($argv[1] ?? '') == 'FILES') $_GET['FILES'] = 1; // first run on the command line: php jsmakeapi.php FILES

$SQL = array();
$INFO_SCHEMA = array();
$JS_TABLES = array(); // one line per table, for the TABLES list
$JAVASCRIPT = <<<'EOD'
// File written by jsmakeapi: do not edit it by hand

// ADDRESS OF THE APIS: API_BASE comes from the page, see lib/common.js. This file is the same in test and in production.
function apiUrl(server) {
	return API_BASE.replaceAll('{server}', server);
}
// RIGHT OF THE LOGGED-IN ADMINISTRATOR ON A TABLE (0 = none). For display only: the API always does the checking.
function adminLevel(table) {
	return readToken()['roles']?.['administrator']?.[table] || 0;
}

// LANGUAGES OF THE SITE: a text in several languages has one value for each. See languages in cfg/site.jsonc
const LANGUAGES = {languages};

// HOW TO READ THIS FILE
// It repeats the same short functions for each table. All the work is in {library}:
// - callApi() sends the request to the API: it is the only place this file sends data from;
// - showList(), showRecord() and showForm() display the records;
// - checkField() checks what is typed, with the rules of the FIELDS_... lists. The API checks everything again.
// Example: search{base}_{table}() searches the table {table} of the server {base}.
// Browse a public table: search{base}_{table}({_page: 2, _limit: 20, _order: '{field}'}, ...). The answer also gives total, page and limit.

EOD;
$TEXT_GROUPS = array(); // texts of the pages to translate, table by table
$EXAMPLE_PAGES = array(); // one page per table that a page can show
$OPENAPIJSON = array();
$SugExtRef = array();
$CUSTOMCODES = array(); // Fragments of codecustom/ that are not empty
$CUSTOMERRORS = array(); // Syntax errors in these fragments, per database
$OVERVIEW = array(); // Overview: one line per table

//========================================================================
// HTML HEAD + JAVASCRIPT FUNCTIONS
//========================================================================
echo <<<EOD
<!DOCTYPE html>
<html>
<head>
	<title>jsmakeapi</title>
	<meta http-equiv='content-Type' content='text/html; charset=utf-8' />
	<link rel='icon' type='image/x-icon' href='/favicon.ico'/>
	<script type='text/javascript' src='https://unpkg.com/swagger-ui-dist/swagger-ui-bundle.js'></script>
	<link rel='stylesheet' href='https://unpkg.com/swagger-ui-dist/swagger-ui.css'>
</head>
<body style='font-size: 11px;' >
<script>
function countlines(t) { // TOTAL COUNT OF THE GENERATED LINES OF CODE
	let textarea_list = document.getElementsByTagName('textarea');
	let totallines = 0;
	let totalbytes = 0;
	for (i = 0; i < textarea_list.length; i++)
	{
		var lines = textarea_list[i].value.split(/\\r|\\r\\n|\\n/);
		totallines += lines.length;
		totalbytes += textarea_list[i].value.length;
		document.getElementById('_' + textarea_list[i].id).innerHTML = ' (' + lines.length + ' lines / ' + Math.round(textarea_list[i].value.length/1024) + 'Kb)';
	}
	document.getElementById('total_lines').innerHTML = totallines + ' lines (' + Math.round(totalbytes/1024) + 'Kb) ' + textarea_list.length + ' files (' + t + 'ms) <span onclick=\'document.getElementById(\"EXTREF\").style.display=\"block\";\' >🎯</span>';
}
function showSwagger(base) { // AFFICHAGE SWAGGER
	document.getElementById('a_swagger_' + base).style.display = 'none';
	SwaggerUIBundle({ url: './' + '$_FOLDER'.replace('{base}', base) + '/openapi.json', dom_id: '#swagger_' + base});
}
</script>
<style>
.MyTextArea { background-color:#ffee88; font-size:10px; tab-size : 4; width: 70%; height:200px; }
</style>
<h1 id='total_lines'>...?</h1>
<div id='overview'></div>
EOD;

function multif(...$values) { // Returns true if more than one of the values is true
	$total = 0;
	foreach ($values as $value)
		if ($value) $total++;
	return $total > 1;
}

function folder(string $_B) { // API folder of a database: shop => shop.example.org
	global $_FOLDER;
	return str_replace('{base}', $_B, $_FOLDER);
}

function makefile(string $filename, string $filecontent) { // Write a text file
	if (!is_dir(dirname($filename))) mkdir(dirname($filename), 0755, true);
	$fd=fopen ($filename, "w+");
	fwrite ($fd, $filecontent);
	fclose ($fd);
}

// A method of disabled_methods is written between /* and */: the API does not run it
function methodcomment(string $_B, string $_T, string $method, string $mark) {
	global $DISABLED_METHODS;
	return in_array($method, $DISABLED_METHODS[$_B][$_T] ?? array()) ? $mark."\n" : "\n";
}

// FRAGMENTS WRITTEN BY HAND: returns the code of codecustom/<database>_<table>_<method>_<A, B or C>.php, to place in the API
// A = before the checks, B = before the SQL, C = after the SQL, just before the answer
// - file missing or empty: nothing is added;
// - a line starting with "// ON HOLD": the fragment is not integrated yet;
// - syntax error: the API of this server is not rewritten, the old one stays in place (see makefile below).
function customcode(string $_B, string $_T, string $method, string $hook) {
	global $CUSTOMCODES, $CUSTOMERRORS;
	$file = "codecustom/".$_B."_".$_T."_".$method."_".$hook.".php";
	$code = is_file("./".$file) ? file_get_contents("./".$file) : '';
	$code = str_replace("\r\n", "\n", $code);
	$code = rtrim(preg_replace(array('/^\s*<\?php[ \t]*\n?/', '/\?>\s*$/'), '', $code));
	if (($code == '') || (($method == 'summary') && issummaryexample($code))) return '';

	$state = 'integrated';
	$error = '';
	if (preg_match('/^\s*\/\/ ON HOLD/m', $code)) $state = 'waiting';
	else
		try { token_get_all("<?php\n".$code."\n", TOKEN_PARSE); } // Reads the code without running it
		catch (ParseError $e)
		{
			$state = 'error';
			$error = $file." line ".$e->getLine()." : ".$e->getMessage();
			$CUSTOMERRORS[$_B][] = $error;
		}
	$CUSTOMCODES[$_B][$_T][$method][$hook] = array('state' => $state, 'error' => $error, 'code' => $code);
	return ($state == 'integrated') ? "	// Start of ".$file."\n".$code."\n	// End of ".$file."\n" : '';
}

// THE SUMMARY: has the example been left as it is? Comments do nothing, and the refusal is written anyway
function issummaryexample(string $code): bool {
	return (bool)preg_match("/^(http_reply\(404, 'no_summary_of_\w+'\);)?\z/", trim(preg_replace('/\/\/.*$/m', '', $code)));
}

// The SQL condition for a record to be visible to all, or ''
function sqlvisible(string $_B, string $_T): string {
	global $SQL, $ONLINE_FIELDS, $VISITOR_TABLES;
	$field = ($ONLINE_FIELDS[$_B][$_T] ?? (($SQL[$_B][$_T]['MODE'] == 'PUBLISHED') ? 'published' : '')) ?: ($VISITOR_TABLES[$_B][$_T] ?? '');
	if (isset($SQL[$_B][$_T]['FIELDS'][$field])) return "`".$field."` IS NOT NULL";
	return (($_T == 'citizens') && isset($SQL[$_B][$_T]['FIELDS']['disabled'])) ? "`disabled` IS NULL" : '';
}

// THE EXAMPLE GIVEN IN EACH BLOCK OF THE SUMMARY: a refusal, then ready-made queries in comments, chosen from the type and the fields of the table
function summaryexample(string $_B, string $_T, string $hook): string {
	global $SQL, $STANDARD_FIELDS, $VISITOR_TABLES;
	$type = $SQL[$_B][$_T]['MODE'];
	$visible = sqlvisible($_B, $_T);
	$where = fn(...$conditions) => array_filter($conditions) ? " WHERE ".implode(" AND ", array_filter($conditions)) : "";
	$number = fn($title, $name, $sql, $values = '') => "	// ".$title."\n	//\$_JSON['".$name."'] = mysqli_fetch_row(sql_prepared(\"".$sql."\"".$values."))[0];\n";
	$list = fn($title, $name, $sql, $values = '') => "	// ".$title."\n	//\$_JSON['".$name."'] = mysqli_fetch_all(sql_prepared(\"".$sql."\"".$values."), MYSQLI_ASSOC);\n";
	$me = ", \$_CITIZEN['uuid']";
	$has = fn($name) => !empty($STANDARD_FIELDS[$_B][$_T][$name]); // created, updated... an old table may not have them
	// Records of people that the reader cannot read one by one: a group of one or two would say who they are
	$is_private = fn($table) => ($SQL[$_B][$table]['MODE'] == 'PERSONAL')
		|| (isset($SQL[$_B][$table]['MY']) && !in_array($SQL[$_B][$table]['MODE'], array('PUBLIC', 'PUBLISHED')) && !isset($VISITOR_TABLES[$_B][$table]));
	$note = " Groups of less than 5 are left out: people would be recognized";
	$at_least_5 = " HAVING COUNT(*) >= 5";

	// A field with a list of choices, a field that points to another table, the field that says whose record it is
	$fields = array_filter($SQL[$_B][$_T]['FIELDS'], fn($info) => !isset($info['SECRET']));
	$choice = array_key_first(array_filter($fields, fn($info) => isset($info['ENUM'])));
	$link = array_key_first(array_filter($fields, fn($info, $field) => isset($info['REFERENCE']) && !str_starts_with($field, 'citizen_uuid'), ARRAY_FILTER_USE_BOTH));
	$mine = $SQL[$_B][$_T]['MY'][0] ?? '';
	// The first table that points to this one, and by which field
	$user = $user_link = $user_mine = $user_visible = '';
	foreach ($SQL[$_B] as $other => $schema)
	{
		$user_link = array_key_first(array_filter($schema['FIELDS'], fn($info) => (($info['REFERENCE'] ?? '') == $_B.".".$_T.".uuid") && !isset($info['SECRET'])));
		if (!$user_link || ($other == $_T) || in_array($schema['MODE'], array('ADMIN', 'PERSONAL'))) continue;
		$user = $other;
		$user_mine = $schema['MY'][0] ?? '';
		$user_visible = sqlvisible($_B, $user);
		break;
	}

	$code = "	http_reply(404, 'no_summary_of_".$_T."'); // to send a summary: delete this line, then the // before one of the examples\n";
	if ($hook == 'A')
	{
		$code .= "	// Sent to VISITORS without an account: only what everyone may know. What you put in \$_JSON is sent\n";
		if ($type == 'ADMIN') return $code."	// This table is reserved for administrators: keep this refusal, unless you have a good reason";
		$code .= $number("How many records?", 'number', "SELECT COUNT(*) FROM `".$_T."`".$where($visible));
		if ($choice) $code .= $list("How many for each ".$choice."?".($is_private($_T) ? $note : ""), 'by_'.$choice,
			"SELECT `".$choice."`, COUNT(*) AS `number` FROM `".$_T."`".$where($visible)." GROUP BY `".$choice."`".($is_private($_T) ? $at_least_5 : ""));
		if ($type == 'PUBLISHED') $code .= $number("When was the last one published?", 'last', "SELECT MAX(`published`) FROM `".$_T."`");
		if (($type == 'READONLY') && $has('created') && $has('updated')) $code .= $number("When did this table change for the last time?", 'last', "SELECT MAX(COALESCE(`updated`, `created`)) FROM `".$_T."`".$where($visible));
		// Not for the accounts: it would show what each one does
		if ($user && ($_T != 'citizens')) $code .= $list("How many ".$user." for each record?".($is_private($user) ? $note : ""), $user, "SELECT `".$user_link."`, COUNT(*) AS `number` FROM `".$user."`".$where($user_visible)." GROUP BY `".$user_link."`".($is_private($user) ? $at_least_5 : ""));
	}
	if ($hook == 'B')
	{
		$code .= "	// Sent to LOGGED-IN ACCOUNTS: \$_CITIZEN['uuid'] is the one who asks. What you put in \$_JSON is sent\n";
		if ($mine) $code .= $number("How many are mine?", 'mine', "SELECT COUNT(*) FROM `".$_T."` WHERE `".$mine."`=?", $me);
		if ($type == 'ADMIN') return $code."	// This table is reserved for administrators: keep this refusal, unless you have a good reason";
		if ($mine && $link) $code .= $number("How many other accounts have the same ".$link." as me?".(($type == 'PERSONAL') ? " Nothing if there are less than 5" : ""), 'like_me',
			"SELECT ".(($type == 'PERSONAL') ? "IF(COUNT(DISTINCT other.`".$mine."`) >= 5, COUNT(DISTINCT other.`".$mine."`), NULL)" : "COUNT(DISTINCT other.`".$mine."`)")." FROM `".$_T."` me JOIN `".$_T."` other ON other.`".$link."`=me.`".$link."` WHERE me.`".$mine."`=? AND other.`".$mine."`<>me.`".$mine."`".($visible ? " AND other.".$visible : ""), $me);
		if ($user_mine && ($_T == 'citizens')) $code .= $number("How many ".$user." are mine?", $user, "SELECT COUNT(*) FROM `".$user."` WHERE `".$user_link."`=?", $me);
		else if ($user_mine)
		{
			$code .= $list("How many of my ".$user." for each record?", 'my_'.$user, "SELECT `".$user_link."`, COUNT(*) AS `number` FROM `".$user."` WHERE `".$user_mine."`=? GROUP BY `".$user_link."`", $me);
			$code .= $list("How many other accounts chose the same records as me?", 'same_choices',
				"SELECT me.`".$user_link."`, COUNT(DISTINCT other.`".$user_mine."`) AS `number` FROM `".$user."` me JOIN `".$user."` other ON other.`".$user_link."`=me.`".$user_link."` WHERE me.`".$user_mine."`=? AND other.`".$user_mine."`<>me.`".$user_mine."`".($user_visible ? " AND other.".$user_visible : "")." GROUP BY me.`".$user_link."`", $me);
		}
		if ($has('created')) $code .= $number("How many new ones in the last 30 days?", 'new', "SELECT COUNT(*) FROM `".$_T."`".$where($visible, "`created` > NOW() - INTERVAL 30 DAY"));
	}
	if ($hook == 'C')
	{
		$code .= "	// Sent to the ADMINISTRATORS of this table: what has to be watched. What you put in \$_JSON is sent\n";
		if ($has('created')) $code .= $list("How many new ones on each of the last 30 days?", 'new_by_day', "SELECT DATE(`created`) AS `day`, COUNT(*) AS `number` FROM `".$_T."` WHERE `created` > NOW() - INTERVAL 30 DAY GROUP BY DATE(`created`) ORDER BY DATE(`created`)");
		if ($visible) $code .= $number(($_T == 'citizens') ? "How many paused accounts?" : "How many are not online yet?", 'hidden', "SELECT COUNT(*) FROM `".$_T."` WHERE NOT (".$visible.")");
		if (($type == 'PUBLIC') && $has('created') && $has('created_by')) $code .= $list("Who added the most in the last 24 hours? Everyone can add here: watch for abuse", 'most_active', "SELECT `created_by`, COUNT(*) AS `number` FROM `".$_T."` WHERE `created` > NOW() - INTERVAL 1 DAY GROUP BY `created_by` ORDER BY `number` DESC LIMIT 10");
		if (($type == 'NODELETE') && $has('created')) $code .= $number("How many are more than one year old? Nobody can delete them, so this table only grows", 'old', "SELECT COUNT(*) FROM `".$_T."` WHERE `created` < NOW() - INTERVAL 1 YEAR");
		if ($user) $code .= $number("How many have no ".$user."?", 'unused', "SELECT COUNT(*) FROM `".$_T."` WHERE NOT EXISTS (SELECT 1 FROM `".$user."` WHERE `".$user."`.`".$user_link."`=`".$_T."`.`uuid`)");
		$code .= $list("What has been refused in the last 7 days?", 'refusals', "SELECT `error`, COUNT(*) AS `number` FROM `logs` WHERE `http_code`>=400 AND `api_action` REGEXP '/(".substr($_T, 0, -1)."|".$_T.")(/|$)' AND `created` > NOW() - INTERVAL 7 DAY GROUP BY `error` ORDER BY `number` DESC");
	}
	return rtrim($code);
}

// THE TEXTS OF THE PAGES, one file per language: lib/lang/en.js, lib/lang/fr.js... The same as js/write_texts.js
// The texts already in a file. The part between the braces is JSON, with lines of comments
function readtexts(string $filename): array {
	if (!is_file($filename)) return array();
	$text = file_get_contents($filename);
	$start = strpos($text, '= {') + 2;
	$texts = json_decode(preg_replace('/^\s*\/\/.*$/m', '', substr($text, $start, strrpos($text, '}') + 1 - $start)), true);
	if ($texts === null) die($filename." : JSON incorrect (".json_last_error_msg().")\n");
	return $texts;
}

// outings_day_too_soon becomes "Outings day too soon"
function readablename(string $name): string {
	return ucfirst(str_replace('_', ' ', preg_replace('/_uuid$/', '', $name)));
}

// THE NAMES OF THE VALUES OF A NUMBER, in its comment: "Rights: 0=None, 1=Read 2=Add" gives the text "Rights" and the names (0, None), (1, Read), (2, Add)
// At least two names, otherwise "=" is an ordinary text
function splitvalues(array $info): array {
	$text = $info['COMMENT'] ?? '';
	$start = strpos($text, '[');
	$end = strpos($text, ']');
	if (($start !== false) && ($end > $start)) $text = substr($text, $end + 2);
	if ((($info['TEST'] ?? '') != 'int') || (preg_match_all('/(?<![^ ,;:(])(-?\d+) *= */', $text, $found, PREG_OFFSET_CAPTURE) < 2)) return array($text, array());
	$names = array();
	foreach ($found[0] as $i => list($match, $position))
	{
		$from = $position + strlen($match);
		$names[] = array($found[1][$i][0], rtrim(substr($text, $from, ($found[0][$i + 1][1] ?? strlen($text)) - $from), ' ,;.)'));
	}
	return array(rtrim(substr($text, 0, $found[0][0][1]), ' ,;:('), $names);
}

// The texts to give for a table: (identifier, text in English, text in the language of the SQL)
function tabletexts(string $_T, string $_table, array $fields): array {
	$texts = array(array($_T, readablename($_T), readablename($_T)), array($_table, readablename(preg_replace('/ie$/', 'y', $_table)), readablename($_table)));
	foreach ($fields as $field => $info)
	{
		list($comment, $names) = splitvalues($info);
		$texts[] = array($info['TRANSLATION'], readablename($field), $comment ?: readablename($field));
		foreach ($names as list($value, $name)) $texts[] = array($info['TRANSLATION'].".".$value, $name, $name);
		if (isset($info['ENUM'])) foreach (enumValues($info) as $choice) $texts[] = array($info['TRANSLATION'].".".$choice, $choice, $choice);
	}
	return $texts;
}

// The file of a language. $known = the texts already written in this file: they are kept
function textfile(string $language, array $groups, array $known): string {
	global $MESSAGES, $_LANGUAGE;
	$done = array();
	$file = '';
	$add = function (string $identifier, string $text) use (&$done, &$file) {
		if (isset($done[$identifier])) return; // two servers can have a table of the same name
		$done[$identifier] = true;
		$options = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_LINE_TERMINATORS;
		$file .= "	".json_encode($identifier, $options).": ".json_encode($text, $options).",\n";
	};
	$file .= "\n	// LANGUAGE\n";
	$add('language_flag', ($known['language_flag'] ?? '') ?: (($MESSAGES['flags'][$language] ?? '') ?: ' '));
	$file .= "\n	// MESSAGES\n";
	foreach (array_keys($MESSAGES['en']) as $identifier) $add($identifier, ($known[$identifier] ?? '') ?: ($MESSAGES[$language][$identifier] ?? ''));
	foreach ($groups as $title => $texts)
	{
		if ($texts) $file .= "\n	// ".$title."\n";
		foreach ($texts as list($identifier, $english, $sql))
			$add($identifier, ($known[$identifier] ?? '') ?: ((($language == $_LANGUAGE) ? $sql : '') ?: ($language == 'en' ? $english : '')));
	}
	$unused = array_diff_key(array_filter($known), $done);
	if ($unused) $file .= "\n	// NO LONGER USED\n";
	foreach ($unused as $identifier => $text) $add($identifier, $text);

	return "// TEXTS OF THE PAGES, language: ".$language."
// Write the empty texts \"\" and change the others as you like. Leave the names between braces: {field}, {limit}... are filled in by the page.
// When you generate again, your texts are kept, if the generator can read this file: open the folder of the site first.
TEXTS['".$language."'] = {".substr($file, 0, -2)."
};
";
}

// The <script> lines that load the texts
function textscripts(string $path = ''): string {
	global $TEXT_LANGUAGES;
	return implode("\n	", array_map(fn($language) => '<script src="'.$path.'lib/lang/'.$language.'.js"></script>', $TEXT_LANGUAGES));
}

// Passwords: only their fingerprint is saved. When adding, the API makes a strong password if a required one is missing
function hashpasswords(string $_table, array $fields, bool $adding): string {
	$lines = "";
	foreach ($fields as $field => $info)
	{
		if (($field != 'passwd') && !isset($info['PASSWORD'])) continue;
		$value = "\$".$_table."['".$field."']";
		if ($adding && isset($info['PASSWORD']) && ($info['NULLABLE'] == 'NO')) $lines .= "	if (!isset(".$value.")) ".$value." = \$passwords['".$field."'] = new_password();\n";
		$lines .= "	if (isset(".$value.")) ".$value." = password_hash(".$value.", PASSWORD_BCRYPT);\n";
	}
	return $lines;
}

// A NOT NULL field can be missing (it keeps its value, or takes the default one), but null is refused
function refusenull(string $_table, string $_T, array $fields): string {
	$filled = array_keys(array_filter($fields, fn($info) => $info['NULLABLE'] == 'NO'));
	if (!$filled) return "";
	return "	foreach (array('".implode("', '", $filled)."') as \$field)\n"
		."		if (array_key_exists(\$field, \$".$_table.") && (\$".$_table."[\$field] === null)) http_reply(400, '".$_T."_'.\$field.'_required');\n";
}

function filterFieldInfo($_B, $_T, $field, $_field_info) { // Lighten the information passed to the JS
	global $SugExtRef;
	
	if (isset($SugExtRef[$_B][$_T][$field]))// && !isset($_field_info['REFERENCE'])
		$_field_info['REFERENCE'] = $SugExtRef[$_B][$_T][$field];

	if (isset($_field_info['ENUM'])) $_field_info['ENUM'] = implode("|", enumValues($_field_info));
	list(, $names) = splitvalues($_field_info);
	if ($names) $_field_info['VALUES'] = implode('|', array_column($names, 0)); // the values that have a name: see lib/lang/
	if (str_ends_with($_field_info['SQLTYPE'], 'text')) $_field_info['BYTES'] = 1; // LENGTH is in bytes, not in characters
	if (preg_match('/^decimal\(\d+,(\d+)\)/', $_field_info['SQLTYPE'], $found)) $_field_info['DECIMALS'] = (int)$found[1];
	// The smallest and the largest number. Nothing is written for int, the usual type. JavaScript is exact up to 9007199254740991 only: bigint stops there
	if (preg_match('/^(tiny|small|medium|big)?int( unsigned)?$/', $_field_info['SQLTYPE'], $found) && ($found[0] != 'int'))
	{
		$highest = array('tiny' => 127, 'small' => 32767, 'medium' => 8388607, '' => 2147483647, 'big' => 9007199254740991)[$found[1] ?? ''];
		$_field_info['RANGE'] = isset($found[2]) ? '0|'.(($found[1] == 'big') ? $highest : 2 * $highest + 1) : (-$highest - (($found[1] == 'big') ? 0 : 1)).'|'.$highest;
	}
	unset($_field_info['COMMENT']);
	unset($_field_info['SQLTYPE']);
	return json_encode($_field_info);
}

function openApiType($_field_info) {
		if (isset($_field_info['TEST']) && ($_field_info['TEST'] == 'boolean')) return 'boolean';
		if (isset($_field_info['TEST']) && ($_field_info['TEST'] == 'int')) return 'integer';
		if (isset($_field_info['MULTILNG'])) return 'object';
		return 'string';
}

// WHAT A CHECK CONSTRAINT SAYS ABOUT A FIELD. The others are left to MySQL, which refuses the record.
// ((`places` >= 1) and (`places` <= 100)) gives CONSTRAINT, also with dates. A comparison with another field or with a text is left to MySQL.
// regexp_like(`email`,_utf8mb4'...') gives PATTERN. With 'c' at the end, capitals count: EXACT_CASE
function readcheck(string $field, string $check): array {
	$name = "`".$field."`";
	// MySQL 8 shows the texts of a constraint with one \\ too many, and their UTF-8 read as latin1
	$expression = stripslashes(implode('', array_map(fn($letter) => (mb_ord($letter) < 256) ? chr(mb_ord($letter)) : mb_convert_encoding($letter, 'Windows-1252', 'UTF-8'), mb_str_split($check))));
	if (preg_match('/^regexp_like\((`\w+`),_utf8mb4\'((?:[^\'\\\\]|\\\\.|\'\')*)\'(?:,_utf8mb4\'(\w+)\')?\)$/s', $expression, $found))
	{
		if ($found[1] != $name) return array();
		$pattern = stripslashes($found[2]);
		$exact_case = (($found[3] ?? '') == 'c') || str_starts_with($pattern, '(?-i)'); // two ways to say that capitals count
		return array('PATTERN' => preg_replace('/^\(\?-i\)/', '', $pattern)) + ($exact_case ? array('EXACT_CASE' => 1) : array());
	}
	$value = "(-?[\\d.]+|-\\([\\d.]+\\)|'[\\d :-]+')";
	$day = "/_utf8mb4('\\d{4}-\\d\\d-\\d\\d( \\d\\d:\\d\\d:\\d\\d)?')/";
	$limits = preg_replace('/\((`\w+`) between '.$value.' and '.$value.'\)/', '(($1 >= $2) and ($1 <= $3))', preg_replace($day, '$1', $expression));
	if (!str_contains($limits, $name) || !preg_match('/[<>]/', $limits) || preg_match('/[`\']/', preg_replace("/ '[\\d :-]+'/", '', str_replace($name, '', $limits)))) return array();
	return array('CONSTRAINT' => str_replace(" and ", " && ", $limits));
}

// A regular expression written in PHP: '~...~iuD'. Like MySQL, it ignores capitals unless EXACT_CASE
function phppattern(array $_field_info): string {
	$pattern = preg_replace_callback('/\\\\.|~/su', fn($found) => ($found[0] == '~') ? '\~' : $found[0], $_field_info['PATTERN']);
	return "'~".addcslashes($pattern, "\\'")."~".(isset($_field_info['EXACT_CASE']) ? "" : "i")."uD'";
}

// THE CHOICES OF AN ENUM: ('a','b') gives the list a, b
function enumValues($_field_info) {
	return str_replace(array("''", "\\\\"), array("'", "\\"), explode("','", substr($_field_info['ENUM'], 2, -2)));
}

// The same list, written in PHP: array('a','b')
function phpEnum($_field_info) {
	return "array('".implode("','", array_map(fn($value) => addcslashes($value, "\\'"), enumValues($_field_info)))."')";
}

// FICTITIOUS EXAMPLE OF A FIELD, built from its type and name.
// Never read it in the database: openapi.json is published, and the records hold personal data.
// The values are fixed, so that two runs give the same file.
function openApiExample($field, $_field_info) {
	if (isset($_field_info['ENUM'])) return enumValues($_field_info)[0];
	if (isset($_field_info['PASSWORD'])) return 'a long sentence is easy to remember';
	if (isset($_field_info['MULTILNG'], $_field_info['FILE'])) return array("en" => "0123456789abcdef0123456789abcdef.mp3", "fr" => "fedcba9876543210fedcba9876543210.mp3");
	if (isset($_field_info['MULTILNG'])) return array("en" => "Hello!", "fr" => "Bonjour !", "es" => "¡Buenos días!");
	switch ($_field_info['TEST'])
	{
		case 'boolean' : return false;
		case 'uuid' : return '12345678-1234-4123-8123-123456789abc';
		case 'date' : return '2000-01-31';
		case 'datetime' : return '2000-01-31 12:00:00';
		case 'int' : return 1;
		case 'decimal' : return '1.0';
		case 'json' : return '{}';
	}
	// Texts: start of the field name => example (addresses, numbers and domains reserved for examples)
	$examples = array(
		'email' => 'first.last@example.org', 'phone' => '33199000000', 'contactphone' => '33199000000', 'contactname' => 'Alex Example', 'contactinfo' => 'first.last@example.org',
		'firstnames' => 'Alex', 'lastnames' => 'Example', 'username' => 'alex', 'name' => 'Alex Example',
		'birthplace' => 'Exampletown', 'city' => 'Exampletown', 'address' => '1 rue de l\'Example', 'zipcode' => '00000', 'department' => 'Example', 'region' => 'Example',
		'country' => 'FRA', 'citizenship' => 'FRA', 'iso3' => 'FRA', 'iso2' => 'fr', 'lang' => 'fr', 'currency' => 'eur', 'donation_currency' => 'eur',
		'timezone' => 'Europe/Paris', 'utc' => '+01:00', 'ip' => '192.0.2.1', 'url' => 'https://www.example.org', 'website' => 'https://www.example.org', 'link' => 'https://www.example.org', 'hostname' => 'www.example.org',
		'photo' => 'exemple.jpg', 'flag' => 'exemple.png', 'illustration' => 'exemple.jpg');
	$example = 'Example text';
	foreach ($examples as $name => $value) if (preg_match('/^'.$name.'\d*$/', $field)) $example = $value;
	return mb_substr($example, 0, (int)($_field_info['LENGTH'] ?? 255), 'UTF-8');
}

function openApiProperties($tablefields) { // Write the documentation of the fields of the table
	$properties = array();
	foreach ($tablefields as $field => $_field_info)
	{
		$property = array();
		
		if (!isset($_field_info['TEST'])) $_field_info['TEST'] = 'string'; // number integer boolean, array, object... https://swagger.io/docs/specification/v3_0/data-models/data-types/
		$example = openApiExample($field, $_field_info);

		$property["type"] = openApiType($_field_info);
		if (isset($_field_info['PASSWORD'])) $property += array("format" => "password", "writeOnly" => true);
		if (isset($_field_info['MULTILNG'])) $property["additionalProperties"] = array("type" => "string");
		if ($_field_info['NULLABLE'] == 'YES') $property["nullable"] = true;
		if (isset($_field_info['ENUM'])) $property["enum"] = array_merge(enumValues($_field_info), isset($property["nullable"]) ? array(null) : array());

		if (isset($_field_info['LENGTH'])) $_field_info['COMMENT'] .= " (MAX LENGTH ".$_field_info['LENGTH']." !)";
		$property["description"] = $_field_info['COMMENT'];
		$property["example"] = $example;
		
		$properties[$field] = $property;
	}
	return $properties;
}

// CONNECT TO THE DATABASE
$mysqli = new mysqli(MYSQL_HOST, MYSQL_LOGIN, MYSQL_PASSWD, 'information_schema');
if ($mysqli -> connect_errno) echo "<h2 style='color:red;' >".$mysqli -> connect_error."</h2>";

// GET ALL THE CONSTRAINTS OF THE DATABASE
$chks = $mysqli->query("SELECT `CONSTRAINT_SCHEMA`, `TABLE_NAME`, `CHECK_CLAUSE` FROM `CHECK_CONSTRAINTS` JOIN `TABLE_CONSTRAINTS` USING (`CONSTRAINT_SCHEMA`, `CONSTRAINT_NAME`) WHERE `CONSTRAINT_TYPE`='CHECK'");
while ($chk = mysqli_fetch_assoc($chks))
	if (in_array($chk['CONSTRAINT_SCHEMA'], $_DATABASES))
		if (!in_array($chk['TABLE_NAME'], HIDDEN_TABLES))
			$INFO_SCHEMA[$chk['CONSTRAINT_SCHEMA']][$chk['TABLE_NAME']]['CONSTRAINTS'][] = $chk['CHECK_CLAUSE'];

// GET ALL THE COMMENTS OF THE TABLES
$coms = $mysqli->query("SELECT `TABLE_SCHEMA`, `TABLE_NAME`, `TABLE_COMMENT` FROM `TABLES` WHERE `TABLE_COMMENT`>'' AND `TABLE_COMMENT`<>'VIEW' AND `TABLE_SCHEMA`<>'mysql' ORDER BY `TABLES`.`TABLE_SCHEMA`, `TABLES`.`TABLE_NAME` ASC;");
while ($com = mysqli_fetch_assoc($coms))
	if (in_array($com['TABLE_SCHEMA'], $_DATABASES))
		if (!in_array($com['TABLE_NAME'], HIDDEN_TABLES))
			$INFO_SCHEMA[$com['TABLE_SCHEMA']][$com['TABLE_NAME']]['COMMENT'] = $com['TABLE_COMMENT'];

// GET ALL THE RELATIONS BETWEEN TABLES
$keys = $mysqli->query("SELECT `TABLE_SCHEMA`, `TABLE_NAME`, `COLUMN_NAME`, `REFERENCED_TABLE_NAME`, `REFERENCED_COLUMN_NAME` FROM `KEY_COLUMN_USAGE` WHERE `TABLE_SCHEMA`<>'performance_schema' AND `TABLE_SCHEMA`<>'mysql' AND `TABLE_SCHEMA`<>'sys' AND `REFERENCED_TABLE_SCHEMA`IS NOT NULL AND `REFERENCED_TABLE_NAME`IS NOT NULL AND `REFERENCED_COLUMN_NAME`IS NOT NULL");
while ($key = mysqli_fetch_assoc($keys))
	if (in_array($key['TABLE_SCHEMA'], $_DATABASES))
		if (!in_array($key['TABLE_NAME'], HIDDEN_TABLES))
			$INFO_SCHEMA[$key['TABLE_SCHEMA']][$key['TABLE_NAME']]['FIELDS'][$key['COLUMN_NAME']]['REFERENCE'] = $key['TABLE_SCHEMA'].".".$key['REFERENCED_TABLE_NAME'].".".$key['REFERENCED_COLUMN_NAME'];

//echo "<h2>INFO_SCHEMA : <span id='_INFO_SCHEMA'></span></h2>";
//echo "<textarea rows=20 class='MyTextArea' id='INFO_SCHEMA' style='width:60%;' >".var_export($INFO_SCHEMA, true)."</textarea><br>";

// For each database, open the access to MySQL and explore the tables
foreach ($_DATABASES as $_B)
{
	$OPENAPIJSON[$_B] = array();
	$OPENAPIJSON[$_B]['openapi'] = "3.0.0";
	$OPENAPIJSON[$_B]["info"] = array();
	$OPENAPIJSON[$_B]["servers"] = array();
	$OPENAPIJSON[$_B]["tags"] = array();
	if (isset($EXTRAPATHS[$_B]))
	{
		$OPENAPIJSON[$_B]["paths"] = $EXTRAPATHS[$_B];
	}
	else $OPENAPIJSON[$_B]["paths"] = array();
	$OPENAPIJSON[$_B]["components"] = array();

	$OPENAPIJSON[$_B]["info"]["description"] = str_replace('{base}', $_B, $_API_INFO['description']);
	$OPENAPIJSON[$_B]["info"]["version"] = "1.0.0";
	$OPENAPIJSON[$_B]["info"]["title"] = str_replace('{base}', $_B, $_API_INFO['title']);
	$OPENAPIJSON[$_B]["info"]["contact"]["email"] = $_API_INFO['email'];
	$OPENAPIJSON[$_B]["servers"][] = array("url" => "./apiV1");

	$OPENAPIJSON[$_B]["components"]["parameters"] = array("AcceptLanguage" => array("name" => "Accept-Language", "in" => "header", "description" => "Language asked for by the client, otherwise the default language", "schema" => array("type" => "string",   "example" => "fr-CH, fr;q=0.9, en;q=0.8, de;q=0.7, *;q=0.5" )));
	$OPENAPIJSON[$_B]["components"]["responses"] = readjson("./cfg/openapi_responses.json");
	$OPENAPIJSON[$_B]["components"]["schemas"] = array();
	$OPENAPIJSON[$_B]["components"]["securitySchemes"] = array("JWTAuth" => array("type" => "http", "scheme" => "bearer", "bearerFormat" => "JWT"));

	$mysqli = new mysqli(MYSQL_HOST, MYSQL_LOGIN, MYSQL_PASSWD, $_B);
	if ($mysqli -> connect_errno) echo "<h2 style='color:red;' >".$mysqli -> connect_error."</h2>";
	else $mysqli -> query("SET NAMES 'utf8mb4'");
	$tables = $mysqli->query("SHOW FULL TABLES FROM ".$_B);
	// For each table, show the fields
	while ($table = mysqli_fetch_row($tables))
	{
		$_T = $table[0];
		if (!in_array($_T, HIDDEN_TABLES))
		{
			//	The types of tables:
			//	-	READONLY: everyone reads, only the administrators allowed to can write
			//	-	ADMIN: only the administrators allowed to can read and write
			//	-	NODELETE: no deletion, not even by the owner
			//	-	PUBLIC: everyone can read and write
			//	-	PUBLISHED: found by a search only once published 
			//	-	PERSONAL: only the fields marked as public are shown 
			$SQL[$_B][$_T]['COMMENT'] = str_replace('[PERSONNAL]', '[PERSONAL]', $INFO_SCHEMA[$_B][$_T]['COMMENT'] ?? ''); // the old spelling is still read
			if ((strpos($SQL[$_B][$_T]['COMMENT'], "[") !== false) && (strpos($SQL[$_B][$_T]['COMMENT'], "]") > strpos($SQL[$_B][$_T]['COMMENT'], "[") ))
				$SQL[$_B][$_T]['MODE'] = substr($SQL[$_B][$_T]['COMMENT'], 1, strpos($SQL[$_B][$_T]['COMMENT'], "]") - 1);
			else $SQL[$_B][$_T]['MODE'] = false;

			// List the names and descriptions of the tables for OpenAPI
			$tag = array();
			$tag["name"] = ucfirst($_T);
			if ((strpos($SQL[$_B][$_T]['COMMENT'], "[") !== false) && (strpos($SQL[$_B][$_T]['COMMENT'], "]") > strpos($SQL[$_B][$_T]['COMMENT'], "[") ))
				 $tag["description"] = substr($SQL[$_B][$_T]['COMMENT'], strpos($SQL[$_B][$_T]['COMMENT'], "]") + 2);
			else $tag["description"] = $SQL[$_B][$_T]['COMMENT'];
			$OPENAPIJSON[$_B]["tags"][] = $tag;


			$columns = $mysqli->query("SHOW FULL COLUMNS FROM `".$_T."`");
			while ($column=mysqli_fetch_assoc($columns))
			if ($STANDARD_FIELDS[$_B][$_T][$column['Field']] = in_array($column['Field'], array('created', 'updated', 'created_by', 'updated_by')))
			{
				// Filled by the API, but they can be secret, and the dates can be public
				if (preg_match('/^\[[A-Z|]*SECRET/', $column['Comment'])) $SQL[$_B][$_T]['SECRETS'][] = $column['Field'];
				if (str_ends_with($column['Field'], '_by')) continue;
				if (preg_match('/^\[[A-Z|]*PUBLIC/', $column['Comment'])) $SQL[$_B][$_T]['PUBLICS'][] = $column['Field'];
			}
			else if ($column['Field'] != 'uuid')
			{
				// Find the check to make when the field is passed as a parameter
				if ($column['Type'] == 'date') $SQL[$_B][$_T]['FIELDS'][$column['Field']]['TEST'] = 'date';
				if ($column['Type'] == 'datetime') $SQL[$_B][$_T]['FIELDS'][$column['Field']]['TEST'] = 'datetime';
				else if ($column['Type'] == 'tinyint(1)') $SQL[$_B][$_T]['FIELDS'][$column['Field']]['TEST'] = 'boolean';
				else if (preg_match('/^(tiny|small|medium|big)?int( unsigned)?$/', $column['Type'])) $SQL[$_B][$_T]['FIELDS'][$column['Field']]['TEST'] = 'int';
				else if (strpos($column['Field'], 'uuid') || ($column['Type'] == 'char(36)')) $SQL[$_B][$_T]['FIELDS'][$column['Field']]['TEST'] = 'uuid';
				else if (substr($column['Type'], 0, 8) == "decimal(") $SQL[$_B][$_T]['FIELDS'][$column['Field']]['TEST'] = 'decimal';
				
				// The JSON type given in the constraints
				if (isset($INFO_SCHEMA[$_B][$_T]['CONSTRAINTS']))
					if (in_array("json_valid(`".$column['Field']."`)", $INFO_SCHEMA[$_B][$_T]['CONSTRAINTS']))
						$SQL[$_B][$_T]['FIELDS'][$column['Field']]['TEST'] = 'json';
	
				// Remember the ENUM fields
				if (substr($column['Type'], 0, 4) == "enum") $SQL[$_B][$_T]['FIELDS'][$column['Field']]['ENUM'] = substr($column['Type'], 4);
				
				// Remember the text fields and their lengths
				else if ((substr($column['Type'], 0, 5) == "char(") && !strpos($column['Field'], 'uuid') && ($column['Type'] != 'char(36)')) $SQL[$_B][$_T]['FIELDS'][$column['Field']]['LENGTH'] = substr($column['Type'], 5, strpos($column['Type'], ")") - 5);
				else if (substr($column['Type'], 0, 8) == "varchar(") $SQL[$_B][$_T]['FIELDS'][$column['Field']]['LENGTH'] = substr($column['Type'], 8, strpos($column['Type'], ")") - 8);
				else if ($column['Type'] == 'tinytext') $SQL[$_B][$_T]['FIELDS'][$column['Field']]['LENGTH'] = 255;
				else if ($column['Type'] == 'text') $SQL[$_B][$_T]['FIELDS'][$column['Field']]['LENGTH'] = 65535;
				else if ($column['Type'] == 'mediumtext') $SQL[$_B][$_T]['FIELDS'][$column['Field']]['LENGTH'] = 16777215;
				else if ($column['Type'] == 'longtext') $SQL[$_B][$_T]['FIELDS'][$column['Field']]['LENGTH'] = 4294967295;
	
				//	Remember the fields
				//	-	REQUIRED: required even if the column is nullable 
				//	-	SECRET: secret even if the table is public
				//	-	PUBLIC: public even if the table is personal
				//	-	PERMANENT: cannot be edited
				//	-	EVOLUTIVE: can be edited
				//	-	READONLY : En lecture seule
				//	-	MULTILNG : Contenu multilingue
				//	-	PHOTO: link to an image file
				if ((strpos($column['Comment'], "[") !== false) && (strpos($column['Comment'], "]") > strpos($column['Comment'], "[") ))
					foreach (explode("|", substr($column['Comment'], strpos($column['Comment'], "[")+1, strpos($column['Comment'], "]") - strpos($column['Comment'], "[") - 1)) as $MARKER)
					{
						$SQL[$_B][$_T]['FIELDS'][$column['Field']][$MARKER] = 1;
						$SQL[$_B][$_T][$MARKER.'S'][] = $column['Field'];
					}

				// A password is always secret. Its length is that of the text typed, not that of the fingerprint kept in the database
				if (isset($SQL[$_B][$_T]['FIELDS'][$column['Field']]['PASSWORD']))
				{
					unset($SQL[$_B][$_T]['FIELDS'][$column['Field']]['LENGTH']);
					if (!isset($SQL[$_B][$_T]['FIELDS'][$column['Field']]['SECRET'])) $SQL[$_B][$_T]['SECRETS'][] = $column['Field'];
					$SQL[$_B][$_T]['FIELDS'][$column['Field']]['SECRET'] = 1;
				}

				// Remember the constraints
				if (isset($INFO_SCHEMA[$_B][$_T]['CONSTRAINTS']))
					foreach ($INFO_SCHEMA[$_B][$_T]['CONSTRAINTS'] as $constraint)
						foreach (readcheck($column['Field'], $constraint) as $rule => $value) $SQL[$_B][$_T]['FIELDS'][$column['Field']][$rule] = $value;

				// The fields required by POST. Not a password: the API makes a strong one if it is missing
				if (!isset($SQL[$_B][$_T]['FIELDS'][$column['Field']]['PASSWORD']) && ($column['Default'] == '') && ($column['Null'] == 'NO'))
				{
					$SQL[$_B][$_T]['FIELDS'][$column['Field']]['REQUIRED'] = 1;
					$SQL[$_B][$_T]['REQUIREDS'][] = $column['Field'];
				}

				// If the table has a direct relation with the user
				if (substr($column['Field'], 0, 12) == 'citizen_uuid') $SQL[$_B][$_T]['MY'][] = $column['Field'];
	
				// Comment of the field
				$SQL[$_B][$_T]['FIELDS'][$column['Field']]['COMMENT'] = $column['Comment'];
				$SQL[$_B][$_T]['FIELDS'][$column['Field']]['SQLTYPE'] = $column['Type'];
				$SQL[$_B][$_T]['FIELDS'][$column['Field']]['NULLABLE'] = $column['Null'];
				$SQL[$_B][$_T]['FIELDS'][$column['Field']]['DEFAULT'] = $column['Default'];

				// Remember the references to other tables
				if (isset($INFO_SCHEMA[$_B][$_T]['FIELDS'][$column['Field']]['REFERENCE']))
					$SQL[$_B][$_T]['FIELDS'][$column['Field']]['REFERENCE'] = $INFO_SCHEMA[$_B][$_T]['FIELDS'][$column['Field']]['REFERENCE'];

				// BRING OUT THE REFERENCES BETWEEN TABLES OF DIFFERENT DATABASES
				if (isset($EXTREF[$_B][$_T][$column['Field']]) && !isset($SQL[$_B][$_T]['FIELDS'][$column['Field']]['REFERENCE']))
					$SQL[$_B][$_T]['FIELDS'][$column['Field']]['REFERENCE'] = $EXTREF[$_B][$_T][$column['Field']].".uuid";

				// List the UUIDs that hint at external references
				else if (strpos($column['Field'], 'uuid') && !isset($INFO_SCHEMA[$_B][$_T]['FIELDS'][$column['Field']]['REFERENCE']))
					$SugExtRef[$_B][$_T][$column['Field']] = str_replace('_uuid', 's', $column['Field']);
				
				$SQL[$_B][$_T]['FIELDS'][$column['Field']]['TRANSLATION'] = $_B.".".$_T.".".$column['Field'];
			}
		}
	}
}

// SUGGEST THE RELATIONS BETWEEN TABLES OF DIFFERENT DATABASES
echo "<div id='EXTREF' style='display:none;' >\n";
foreach ($SugExtRef as $basename => $base)
	foreach ($base as $tablename => $table)
		foreach ($table as $fieldname => $ref)
		{
			$_reftable = "<span style='background-color:yellow;' >xxx</span>"; $com='// ';
			foreach ($EXTREF_HINTS as $word => $target)
				if (strpos($fieldname, $word) !== false) { list($_reftable, $ref) = explode('.', $target); $com=''; }
			echo $com.$basename.".".$tablename.".".$fieldname." : ".$_reftable.".".$ref."<br>\n";
		}
echo "</div>\n";

// The example given at the top of the JavaScript: the one of the settings, otherwise the first table
if (empty($_JS_EXAMPLE)) $_JS_EXAMPLE = array($_DATABASES[0], array_key_first($SQL[$_DATABASES[0]]), 'created');
$JAVASCRIPT = str_replace(array('{library}', '{languages}', '{base}', '{table}', '{field}'), array_merge(array($_JS_LIBRARY, json_encode($_SITE['languages'] ?? array($_LANGUAGE))), $_JS_EXAMPLE), $JAVASCRIPT);
echo "<h2>SCHEMA SQL2JSON : <span id='_SCHEMA'></span></h2>";
echo "<textarea rows=20 class='MyTextArea' id='SCHEMA' style='width:60%;' >".json_encode($SQL, JSON_PRETTY_PRINT)."</textarea><br>";

// For each database, open the access to MySQL and explore the tables
foreach ($_DATABASES as $_B)
{
	$mysqli = new mysqli(MYSQL_HOST, MYSQL_LOGIN, MYSQL_PASSWD, $_B);
	$PHPBACKEND = "<?php\n";
	$PHPBACKEND.= "include_once('./init_api.php');\n";
	$PHPBACKEND.= "\$_IS_SEARCH = (bool)array_intersect(array('".implode("', '", array_keys($SQL[$_B]))."'), array_keys(\$_GET)); // ?tables&field=value\n";


	$URLREWRITE = "AddDefaultCharset UTF-8\n";
	$URLREWRITE .= "Options +FollowSymlinks\n";
	$URLREWRITE .= "RewriteEngine On\n";
	foreach ($EXTRA_REWRITES[$_B] ?? array() as $rule) $URLREWRITE .= $rule."\n";
	$URLREWRITE .= "RewriteRule ^apiV1/api.json\$ api_json.php [L] \n";

	// For each table, show the fields
	foreach (array_keys($SQL[$_B]) as $_T)
	{
		$_table = substr($_T, 0, -1);
		$_TABLES_UP = strtoupper($_T);
		$_TABLE_UP = strtoupper($_table);
		$_Tables = ucfirst($_T);
		$_Table = ucfirst($_table);

		// If non-administrators can READ the table
		if ($SQL[$_B][$_T]['MODE'] != 'ADMIN') $readable_by_citizen = "|| isset(\$_CITIZEN)"; else $readable_by_citizen = '';
		// If a visitor without an account can read the table, and the field to fill for the record to be visible
		$readable_by_visitor = in_array($SQL[$_B][$_T]['MODE'], array('PUBLIC', 'PUBLISHED')) || isset($VISITOR_TABLES[$_B][$_T]);
		// The field to fill for the other accounts to see the record: the one of online_fields, or published in a PUBLISHED table. '' = always visible
		$online_field = $ONLINE_FIELDS[$_B][$_T] ?? (($SQL[$_B][$_T]['MODE'] == 'PUBLISHED') ? 'published' : '');
		$visitor_field = $online_field ?: ($VISITOR_TABLES[$_B][$_T] ?? '');
		// If non-administrators can WRITE in the table
		if (($SQL[$_B][$_T]['MODE'] != 'READONLY') && ($SQL[$_B][$_T]['MODE'] != 'ADMIN')) $writtable_by_citizen = "|| isset(\$_CITIZEN)"; else $writtable_by_citizen = '';
		// If non-administrators can DELETE in the table
		if (!in_array($SQL[$_B][$_T]['MODE'], array('NODELETE', 'READONLY', 'ADMIN'))) $deletable_by_citizen = "|| isset(\$_CITIZEN)"; else $deletable_by_citizen = '';

		//========================================================================
		// METHODES POST
		//========================================================================
		$PHPBACKEND .= "//========================================================================\n";
		$PHPBACKEND .= "// ADD ONE OF ".$_TABLES_UP." ".$SQL[$_B][$_T]['COMMENT']."\n";
		$PHPBACKEND .= "//========================================================================\n";
		$PHPBACKEND .= methodcomment($_B, $_T, 'post', '/*');
		$PHPBACKEND .= "if (http_method('POST', '".$_table."')) try {\n";
		if ($writtable_by_citizen) $PHPBACKEND .= "	if (!isset(\$_CITIZEN['uuid'])) http_reply(401, 'login_required');\n";
		// Table closed to accounts: the administrator right is checked right away, or after fragment A if it has a rule for accounts (citizen_methods)
		$admin_check = $writtable_by_citizen ? "" : "	if ((\$_ADMINISTRATOR['table_".$_T."'] ?? 0) < 2) http_reply(400, '"."permission_denied_to_post_".$_T."');\n";
		$citizen_method = in_array('post', $CITIZEN_METHODS[$_B][$_T] ?? array());
		if ($citizen_method && !$writtable_by_citizen) $PHPBACKEND .= "	if (!isset(\$_CITIZEN['uuid'])) http_reply(401, 'login_required');\n";
		if (!$citizen_method) $PHPBACKEND .= $admin_check;

		// Check that the payload is a $_POST["...table..."] variable named after the table, and valid JSON holding a simple array of keys and values.
		$PHPBACKEND .= "	\$".$_table." = is_json(\$_POST['".$_table."']) or http_reply(400, '"."not_valid_json_for_".$_T."');\n";
		$PHPBACKEND .= "	if (!is_array(\$".$_table.") || array_filter(\$".$_table.", 'is_array')) http_reply(400, 'not_valid_json_for_".$_T."'); // simple fields, never a list\n";
		if (isset($PUBLISHING_STATUS[$_B][$_T])) $PHPBACKEND .= "	if (array_key_exists('published', \$".$_table.")) http_reply(400, '".$_T."_published_is_automatic"."');\n";
		// Fields reserved for administrators: those marked READONLY in the SQL, and those of $ADMIN_FIELDS (a new account is always NEW)
		$admin_fields = array_unique(array_merge($SQL[$_B][$_T]['READONLYS'] ?? array(), $ADMIN_FIELDS[$_B][$_T] ?? array()));
		if (isset($PROCESS_STATUS[$_B][$_T])) $PHPBACKEND .= "	if (in_array(\$".$_table."['status'] ?? '', array('".implode("', '", $PROCESS_STATUS[$_B][$_T])."'), true)) http_reply(400, '".$_T."_status_is_automatic"."');\n";
		if (isset($ADMIN_STATUS[$_B][$_T])) $PHPBACKEND .= "	if (((\$_ADMINISTRATOR['table_".$_T."'] ?? 0) < 2) && in_array(\$".$_table."['status'] ?? '', array('".implode("', '", $ADMIN_STATUS[$_B][$_T])."'), true)) http_reply(400, '".$_T."_status_is_for_administrators"."');\n";
		if ($writtable_by_citizen && $admin_fields)
		{
			$PHPBACKEND .= "	if ((\$_ADMINISTRATOR['table_".$_T."'] ?? 0) < 2)\n	{\n";
			foreach ($admin_fields as $field)
				if (($_T == 'citizens') && ($field == 'status')) $PHPBACKEND .= "		\$".$_table."['status'] = 'NEW';\n";
				else $PHPBACKEND .= "		if (array_key_exists('".$field."', \$".$_table.")) http_reply(400, '".$_T."_".$field."_is_for_administrators"."');\n";
			$PHPBACKEND .= "	}\n";
		}
		// Between sender and recipient: the account is always the sender, and does not fill the fields of the recipient
		if ($writtable_by_citizen && isset($PARTY_FIELDS[$_B][$_T]))
		{
			$PHPBACKEND .= "	if ((\$_ADMINISTRATOR['table_".$_T."'] ?? 0) < 2)\n	{\n";
			$PHPBACKEND .= "		\$".$_table."['citizen_uuid_from'] = \$_CITIZEN['uuid'];\n";
			if (isset($PARTY_STATUS[$_B][$_T])) $PHPBACKEND .= "		\$".$_table."['status'] = 'PENDING';\n";
			foreach (array_diff($PARTY_FIELDS[$_B][$_T]['citizen_uuid_to'], $PARTY_FIELDS[$_B][$_T]['citizen_uuid_from']) as $field)
				$PHPBACKEND .= "		if (array_key_exists('".$field."', \$".$_table.")) http_reply(400, '".$_T."_".$field."_is_for_recipient"."');\n";
			$PHPBACKEND .= "	}\n";
		}
		$PHPBACKEND .= customcode($_B, $_T, 'post', 'A');
		if ($citizen_method) $PHPBACKEND .= $admin_check;
		
		// Force the UUID of the user before checking the required fields: the browser does not have to send it
		if (isset($SQL[$_B][$_T]['MY']) && !isset($PARTY_FIELDS[$_B][$_T])) $PHPBACKEND .= "	".($writtable_by_citizen ? "" : "if (!isset(\$".$_table."['citizen_uuid'])) ")."\$".$_table."['citizen_uuid'] = \$_CITIZEN['uuid'];\n";

		// Check that the payload has the required parameters, marked NOT NULL in the database schema
		if (isset($SQL[$_B][$_T]['REQUIREDS']) && (count($SQL[$_B][$_T]['REQUIREDS']) > 0))
		{
			$PHPBACKEND .= "	\$requireds = array('".implode("', '", $SQL[$_B][$_T]['REQUIREDS'])."');\n";
			$PHPBACKEND .= "	foreach (\$requireds as \$required)\n";
			$PHPBACKEND .= "		if (!isset(\$".$_table."[\$required])) http_reply(400, '".$_T."_'.\$required.'_required');\n";
			$PHPBACKEND .= "\n";
		}

		// Refuse null in a NOT NULL field
		$PHPBACKEND .= refusenull($_table, $_T, $SQL[$_B][$_T]['FIELDS']);

		// Check each field
		foreach ($SQL[$_B][$_T]['FIELDS'] as $field => $_field_info)
		{
			$PHPBACKEND .= "	if (isset(\$".$_table."['".$field."']))\n";
			if (multif(isset($_field_info['ENUM']), isset($_field_info['LENGTH']), isset($_field_info['PATTERN']), isset($_field_info['CONSTRAINT']), isset($_field_info['PAST']), isset($_field_info['FUTURE']), isset($_field_info['TEST']), isset($_field_info['REFERENCE']), isset($_field_info['PASSWORD']))) $PHPBACKEND .= "	{\n";

			// Check the ENUMs
			if (isset($_field_info['ENUM']))
				$PHPBACKEND .= "		if (!in_array(\$".$_table."['".$field."'], ".phpEnum($_field_info)."))\n			http_reply(400, '".$_T."_".$field."_enumnotaccepted"."');\n";

			// Check a password: long enough, and not a single letter repeated
			if (isset($_field_info['PASSWORD'])) $PHPBACKEND .= "		check_password(\$".$_table."['".$field."'], '".$_T."_".$field."');\n";

			// Check the length limits of texts: MySQL counts characters for char and varchar, bytes for text
			if (isset($_field_info['LENGTH']))
				$PHPBACKEND .= "		if (".(str_contains($_field_info['SQLTYPE'], 'char(') ? "mb_strlen" : "strlen")."(\$".$_table."['".$field."']) > ".$_field_info['LENGTH'].") http_reply(400, '".$_T."_".$field."_too_long"."');\n";

			// Check the regular expression. === 0: if PHP cannot read it, MySQL will decide
			if (isset($_field_info['PATTERN']))
				$PHPBACKEND .= "		if (preg_match(".phppattern($_field_info).", \$".$_table."['".$field."']) === 0) http_reply(400, '".$_T."_".$field."_format"."');\n";

			// Check the format of the parameters from the type of the field, with the filter functions (date, uuid, json...)
			if (isset($_field_info['TEST'])) $PHPBACKEND .= "		if (is_".$_field_info['TEST']."(\$".$_table."['".$field."']) === ".(in_array($_field_info['TEST'], array('boolean', 'json')) ? 'null' : 'false').") http_reply(400, '"."invalid_".$_field_info['TEST']."_".$_T."_".$field."');\n";

			// Check the limits of numeric values
			if (isset($_field_info['CONSTRAINT']))
				$PHPBACKEND .= "		if (!".str_replace("`".$field."`", "\$".$_table."['".$field."']", $_field_info['CONSTRAINT']).")\n			http_reply(400, '".$_T."_".$field."_outofrange"."');\n";

			// Check the period, for a date marked PAST or FUTURE
			foreach (array('PAST', 'FUTURE') as $period)
				if (isset($_field_info[$period])) $PHPBACKEND .= "		if (!is_".strtolower($period)."(\$".$_table."['".$field."'])) http_reply(400, '".$_T."_".$field."_must_be_".strtolower($period)."');\n";

			// Check the reference to the other table
			if (isset($_field_info['REFERENCE'])) $PHPBACKEND .= "		if (!is_reference('".str_replace($_B.".", "", $_field_info['REFERENCE'])."', \$".$_table."['".$field."'])) http_reply(400, '"."invalid_reference_".$_T."_".$field."');\n";

			if (multif(isset($_field_info['ENUM']), isset($_field_info['LENGTH']), isset($_field_info['PATTERN']), isset($_field_info['CONSTRAINT']), isset($_field_info['PAST']), isset($_field_info['FUTURE']), isset($_field_info['TEST']), isset($_field_info['REFERENCE']), isset($_field_info['PASSWORD']))) $PHPBACKEND .= "	}\n";
		}
		$PHPBACKEND .= "\n";
		
		$PHPBACKEND .= customcode($_B, $_T, 'post', 'B');
		
		// Insert the data with sql_insert_prepared, which prepares the query from the payload
		$hash = hashpasswords($_table, $SQL[$_B][$_T]['FIELDS'], true);
		$PHPBACKEND .= $hash;
		if (isset($PUBLISHING_STATUS[$_B][$_T]))
		{
			$PHPBACKEND .= "	if (in_array(\$".$_table."['status'], array('".implode("', '", $PUBLISHING_STATUS[$_B][$_T])."'), true))\n";
			$PHPBACKEND .= "		\$".$_table."['published'] = mysqli_fetch_row(sql_prepared('SELECT NOW()'))[0];\n";
		}
		$members = $MEMBERS[$_B][$_T] ?? null; // record written by several people: see members in cfg/site.jsonc
		$PHPBACKEND .= "	\$uuid = sql_insert_prepared('".$_T."', \$".$_table.($members ? ", \$_CITIZEN['uuid']" : "").");\n";
		// The author becomes the first writer of the record
		if ($members) $PHPBACKEND .= "	sql_insert_prepared('".$members['table']."', array('".$members['record']."' => \$uuid, 'citizen_uuid' => \$_CITIZEN['uuid'], '".$members['role']."' => '".$members['writers'][0]."'), \$_CITIZEN['uuid']);\n";
		$PHPBACKEND .= "	\$_JSON['".$_table."'] = \$uuid;\n";
		if (str_contains($hash, 'new_password()')) $PHPBACKEND .= "	if (isset(\$passwords)) \$_JSON['passwords'] = \$passwords; // shown this once: only their fingerprint is kept\n";
		
		$PHPBACKEND .= customcode($_B, $_T, 'post', 'C');
		
		$PHPBACKEND .= "	http_reply(200);\n";
		$PHPBACKEND .= "} catch (Throwable \$e) { http_reply(500, \"L\".\$e->getLine().\":\".\$e); }\n";
		$PHPBACKEND .= methodcomment($_B, $_T, 'post', '*/');

		//========================================================================
		// METHODES PUT
		//========================================================================
		$PHPBACKEND .= "//========================================================================\n";
		$PHPBACKEND .= "// EDIT ONE ".$_TABLE_UP." ".$SQL[$_B][$_T]['COMMENT']."\n";
		$PHPBACKEND .= "//========================================================================\n";
		$PHPBACKEND .= methodcomment($_B, $_T, 'put', '/*');
		$PHPBACKEND .= "if (http_method('PUT', '".$_table."')) try {\n";
		if ($writtable_by_citizen) $PHPBACKEND .= "	if (!isset(\$_CITIZEN['uuid'])) http_reply(401, 'login_required');\n";
		// Table closed to accounts: the administrator right is checked right away, or after fragment A if it has a rule for accounts (citizen_methods)
		$admin_check = $writtable_by_citizen ? "" : "	if ((\$_ADMINISTRATOR['table_".$_T."'] ?? 0) < 3) http_reply(400, '"."permission_denied_to_put_".$_T."');\n";
		$citizen_method = in_array('put', $CITIZEN_METHODS[$_B][$_T] ?? array());
		if ($citizen_method && !$writtable_by_citizen) $PHPBACKEND .= "	if (!isset(\$_CITIZEN['uuid'])) http_reply(401, 'login_required');\n";
		if (!$citizen_method) $PHPBACKEND .= $admin_check;

		// Check that the payload is a $_PUT["...table..."] variable named after the table, and valid JSON holding a simple array of keys and values.
		$PHPBACKEND .= "	\$".$_table." = is_json(\$_PUT['".$_table."']) or http_reply(400, '"."not_valid_json_for_".$_T."');\n";
		$PHPBACKEND .= "	if (!is_array(\$".$_table.") || array_filter(\$".$_table.", 'is_array')) http_reply(400, 'not_valid_json_for_".$_T."'); // simple fields, never a list\n";
		if (isset($PUBLISHING_STATUS[$_B][$_T])) $PHPBACKEND .= "	if (array_key_exists('published', \$".$_table.")) http_reply(400, '".$_T."_published_is_automatic"."');\n";
		$PHPBACKEND .= customcode($_B, $_T, 'put', 'A');
		if ($citizen_method) $PHPBACKEND .= $admin_check;
		
		$PHPBACKEND .= "\n";

		// Check the UUID
		$PHPBACKEND .= "	if (!isset(\$".$_table."['uuid'])) http_reply(400, '".$_T."_uuid_missing"."');\n";
		$PHPBACKEND .= "	if (!is_uuid(\$".$_table."['uuid'])) http_reply(400, '".$_T."_uuid_malformed"."');\n";

		// An account only edits its own records (citizens: its own one); without a citizen_uuid field nobody knows who owns the record: refusal
		if ($writtable_by_citizen && isset($PARTY_FIELDS[$_B][$_T]))
		{
			// Sender and recipient: each one only edits the fields listed in $PARTY_FIELDS and $PARTY_STATUS
			$PHPBACKEND .= "	if ((\$_ADMINISTRATOR['table_".$_T."'] ?? 0) < 3)\n	{\n";
			$PHPBACKEND .= "		\$current = mysqli_fetch_assoc(sql_prepared('SELECT * FROM `".$_T."` WHERE uuid=?', \$".$_table."['uuid']));\n";
			$PHPBACKEND .= "		\$alloweds = array();\n		\$next_status = array();\n";
			foreach ($PARTY_FIELDS[$_B][$_T] as $party => $fields)
			{
				$PHPBACKEND .= "		if (\$current && (\$current['".$party."'] === (\$_CITIZEN['uuid'] ?? '')))\n		{\n";
				$PHPBACKEND .= "			\$alloweds = array_merge(\$alloweds, array('".implode("', '", $fields)."'));\n";
				foreach ($PARTY_STATUS[$_B][$_T][$party] ?? array() as $status => $nexts)
					$PHPBACKEND .= "			if (\$current['status'] == '".$status."') \$next_status = array_merge(\$next_status, array('".implode("', '", $nexts)."'));\n";
				$PHPBACKEND .= "		}\n";
			}
			$PHPBACKEND .= "		if (!\$alloweds) http_reply(400, '"."permission_denied_to_put_".$_T."');\n";
			$PHPBACKEND .= "		if (array_diff(array_keys(\$".$_table."), array('uuid'), \$alloweds)) http_reply(400, '"."permission_denied_to_put_this_field_of_".$_T."');\n";
			if (isset($PARTY_STATUS[$_B][$_T])) $PHPBACKEND .= "		if (array_key_exists('status', \$".$_table.") && !in_array(\$".$_table."['status'], \$next_status, true)) http_reply(400, '".$_T."_status_change_not_allowed"."');\n";
			$PHPBACKEND .= "	}\n";
		}
		else if ($writtable_by_citizen)
		{
			$owner_field = ($_T == 'citizens') ? 'uuid' : (isset($SQL[$_B][$_T]['FIELDS']['citizen_uuid']) ? 'citizen_uuid' : '');
			$PHPBACKEND .= "	if (((\$_ADMINISTRATOR['table_".$_T."'] ?? 0) < 3)";
			if ($owner_field) $PHPBACKEND .= " && !mysqli_num_rows(sql_prepared('SELECT uuid FROM `".$_T."` WHERE uuid=? AND ".$owner_field."=?', \$".$_table."['uuid'], \$_CITIZEN['uuid'] ?? ''))";
			else if ($members) $PHPBACKEND .= " && !mysqli_num_rows(sql_prepared('SELECT uuid FROM `".$members['table']."` WHERE `".$members['record']."`=? AND `citizen_uuid`=? AND `".$members['role']."` IN (\\'".implode("\\', \\'", $members['writers'])."\\')', \$".$_table."['uuid'], \$_CITIZEN['uuid']))";
			$PHPBACKEND .= ") http_reply(400, '"."permission_denied_to_put_".$_T."');\n";
		}

		// Once this field is filled (publication, validation...), the account can no longer edit the record
		$frozen = $FROZEN_BY[$_B][$_T] ?? null;
		if ($writtable_by_citizen && $frozen) $PHPBACKEND .= "	if (((\$_ADMINISTRATOR['table_".$_T."'] ?? 0) < 3) && !mysqli_num_rows(sql_prepared('SELECT uuid FROM `".$_T."` WHERE uuid=? AND `".$frozen."` IS NULL', \$".$_table."['uuid']))) http_reply(400, '".$_T."_is_frozen"."');\n";

		if ($writtable_by_citizen && $admin_fields)
		{
			$PHPBACKEND .= "	if ((\$_ADMINISTRATOR['table_".$_T."'] ?? 0) < 3)\n	{\n";
			foreach (array_diff($admin_fields, $SELF_FIELDS[$_B][$_T] ?? array()) as $field)
				$PHPBACKEND .= "		if (array_key_exists('".$field."', \$".$_table.")) http_reply(400, '".$_T."_".$field."_is_for_administrators"."');\n";
			$PHPBACKEND .= "	}\n";
		}

		// Reserved statuses: neither set nor removed (sending the current status back is allowed)
		if (isset($PROCESS_STATUS[$_B][$_T]) || isset($ADMIN_STATUS[$_B][$_T]))
		{
			$PHPBACKEND .= "	if (array_key_exists('status', \$".$_table."))\n	{\n";
			$PHPBACKEND .= "		\$current = mysqli_fetch_assoc(sql_prepared('SELECT `status` FROM `".$_T."` WHERE uuid=?', \$".$_table."['uuid']));\n";
			$PHPBACKEND .= "		\$changes = (\$current && (\$current['status'] !== \$".$_table."['status'])) ? array(\$current['status'], \$".$_table."['status']) : array();\n";
			$PHPBACKEND .= "		foreach (\$changes as \$change)\n		{\n";
			if (isset($PROCESS_STATUS[$_B][$_T])) $PHPBACKEND .= "			if (in_array(\$change, array('".implode("', '", $PROCESS_STATUS[$_B][$_T])."'), true)) http_reply(400, '".$_T."_status_is_automatic"."');\n";
			// Ways out allowed to the account, for example to resign: CONFIRMED then RESIGN
			$exits = "";
			foreach ($STATUS_EXITS[$_B][$_T] ?? array() as $status => $nexts) $exits .= " && !((\$current['status'] == '".$status."') && in_array(\$".$_table."['status'], array('".implode("', '", $nexts)."'), true))";
			if (isset($ADMIN_STATUS[$_B][$_T])) $PHPBACKEND .= "			if (((\$_ADMINISTRATOR['table_".$_T."'] ?? 0) < 3) && in_array(\$change, array('".implode("', '", $ADMIN_STATUS[$_B][$_T])."'), true)".$exits.") http_reply(400, '".$_T."_status_is_for_administrators"."');\n";
			$PHPBACKEND .= "		}\n	}\n";
		}

		// Prevent changes of PERMANENT fields, account uuids, and UUIDs unless EVOLUTIVE
		foreach ($SQL[$_B][$_T]['FIELDS'] as $field => $_field_info)
			if (isset($_field_info['PERMANENT']) || ($field == 'citizen_uuid') || (isset($_field_info['TEST']) && ($_field_info['TEST'] == 'uuid') && !isset($_field_info['EVOLUTIVE'])))
				$PHPBACKEND .= "	if (array_key_exists('".$field."', \$".$_table.")) http_reply(400, '".$_T."_".$field."_is_permanent"."');\n";
		
		// Refuse null in a NOT NULL field
		$PHPBACKEND .= refusenull($_table, $_T, $SQL[$_B][$_T]['FIELDS']);

		// Check each field
		foreach ($SQL[$_B][$_T]['FIELDS'] as $field => $_field_info)
		{
			$PHPBACKEND .= "	if (isset(\$".$_table."['".$field."']))\n";
			if (multif(isset($_field_info['ENUM']), isset($_field_info['LENGTH']), isset($_field_info['PATTERN']), isset($_field_info['CONSTRAINT']), isset($_field_info['PAST']), isset($_field_info['FUTURE']), isset($_field_info['TEST']), isset($_field_info['REFERENCE']), isset($_field_info['PASSWORD']))) $PHPBACKEND .= "	{\n";

			// Check the ENUMs
			if (isset($_field_info['ENUM']))
				$PHPBACKEND .= "		if (!in_array(\$".$_table."['".$field."'], ".phpEnum($_field_info)."))\n			http_reply(400, '".$_T."_".$field."_enum_value_not_accepted"."');\n";

			// Check a password: long enough, and not a single letter repeated
			if (isset($_field_info['PASSWORD'])) $PHPBACKEND .= "		check_password(\$".$_table."['".$field."'], '".$_T."_".$field."');\n";

			// Check the length limits of texts: MySQL counts characters for char and varchar, bytes for text
			if (isset($_field_info['LENGTH']))
				$PHPBACKEND .= "		if (".(str_contains($_field_info['SQLTYPE'], 'char(') ? "mb_strlen" : "strlen")."(\$".$_table."['".$field."']) > ".$_field_info['LENGTH'].") http_reply(400, '".$_T."_".$field."_value_too_long"."');\n";

			// Check the regular expression. === 0: if PHP cannot read it, MySQL will decide
			if (isset($_field_info['PATTERN']))
				$PHPBACKEND .= "		if (preg_match(".phppattern($_field_info).", \$".$_table."['".$field."']) === 0) http_reply(400, '".$_T."_".$field."_format"."');\n";

			// Check the format of the parameters from the type of the field, with the filter functions (date, uuid, json...)
			if (isset($_field_info['TEST'])) $PHPBACKEND .= "		if (is_".$_field_info['TEST']."(\$".$_table."['".$field."']) === ".(in_array($_field_info['TEST'], array('boolean', 'json')) ? 'null' : 'false').") http_reply(400, '"."invalid_".$_field_info['TEST']."_".$_T."_".$field."');\n";

			// Check the limits of numeric values
			if (isset($SQL[$_B][$_T]['FIELDS'][$field]['CONSTRAINT']))
				$PHPBACKEND .= "		if (!".str_replace("`".$field."`", "\$".$_table."['".$field."']", $_field_info['CONSTRAINT']).")\n			http_reply(400, '".$_T."_".$field."_outofrange"."');\n";

			// Check the period, for a date marked PAST or FUTURE
			foreach (array('PAST', 'FUTURE') as $period)
				if (isset($_field_info[$period])) $PHPBACKEND .= "		if (!is_".strtolower($period)."(\$".$_table."['".$field."'])) http_reply(400, '".$_T."_".$field."_must_be_".strtolower($period)."');\n";

			// Check the reference to the other table (uuids do not change, unless EVOLUTIVE: see above)
			if (isset($_field_info['REFERENCE'])) $PHPBACKEND .= "		if (!is_reference('".str_replace($_B.".", "", $_field_info['REFERENCE'])."', \$".$_table."['".$field."'])) http_reply(400, '"."invalid_reference_".$_T."_".$field."');\n";

			if (multif(isset($_field_info['ENUM']), isset($_field_info['LENGTH']), isset($_field_info['PATTERN']), isset($_field_info['CONSTRAINT']), isset($_field_info['PAST']), isset($_field_info['FUTURE']), isset($_field_info['TEST']), isset($_field_info['REFERENCE']), isset($_field_info['PASSWORD']))) $PHPBACKEND .= "	}\n";
		}
		$PHPBACKEND .= "\n";

		$PHPBACKEND .= customcode($_B, $_T, 'put', 'B');

		// Edit the content with sql_update_prepared, which prepares the query from the payload
		$PHPBACKEND .= hashpasswords($_table, $SQL[$_B][$_T]['FIELDS'], false);
		// First publication: only if the record has no date yet
		if (isset($PUBLISHING_STATUS[$_B][$_T]))
		{
			$PHPBACKEND .= "	\$current = mysqli_fetch_assoc(sql_prepared('SELECT `status`, `published`, NOW() AS `now` FROM `".$_T."` WHERE uuid=?', \$".$_table."['uuid']));\n";
			$PHPBACKEND .= "	if (\$current && (\$current['published'] === null) && in_array(\$".$_table."['status'] ?? \$current['status'], array('".implode("', '", $PUBLISHING_STATUS[$_B][$_T])."'), true))\n";
			$PHPBACKEND .= "		\$".$_table."['published'] = \$current['now'];\n";
		}
		$PHPBACKEND .= "	sql_update_prepared('".$_T."', \$".$_table."['uuid'], \$".$_table.($members ? ", \$_CITIZEN['uuid']" : "").");\n";
		$PHPBACKEND .= customcode($_B, $_T, 'put', 'C');

		$PHPBACKEND .= "	http_reply(200);\n";

		$PHPBACKEND .= "} catch (Throwable \$e) { http_reply(500, \"L\".\$e->getLine().\":\".\$e); }\n";
		$PHPBACKEND .= methodcomment($_B, $_T, 'put', '*/');

		//========================================================================
		// GET MY DATA METHODS (IF THE TABLE HAS A citizen_uuid FIELD, OR A TABLE OF MEMBERS)
		//========================================================================
		$has_my = isset($SQL[$_B][$_T]['MY']) || $members;
		if ($has_my)
		{
			$PHPBACKEND .= "//========================================================================\n";
			$PHPBACKEND .= "// GET MY ".$_TABLES_UP." ".$SQL[$_B][$_T]['COMMENT']."\n";
			$PHPBACKEND .= "//========================================================================\n";
			$PHPBACKEND .= methodcomment($_B, $_T, 'my', '/*');
			$PHPBACKEND .= "if (http_method('GET', 'my_".$_T."')) try {\n";
			$PHPBACKEND .= "	if (empty(\$_CITIZEN['uuid'])) http_reply(401, 'login_required');\n";
			$PHPBACKEND .= customcode($_B, $_T, 'my', 'A');
			$PHPBACKEND .= customcode($_B, $_T, 'my', 'B');

			if ($members) $PHPBACKEND .= "	\$".$_T." = sql_prepared('SELECT `".$_T."`.*, `".$members['table']."`.`".$members['role']."` FROM `".$_T."` JOIN `".$members['table']."` ON `".$members['record']."`=`".$_T."`.`uuid` WHERE `citizen_uuid`=? AND `".$members['role']."` IN (\\'".implode("\\', \\'", array_merge($members['writers'], $members['readers']))."\\')', \$_CITIZEN['uuid']);\n";
			else $PHPBACKEND .= "	\$".$_T." = sql_prepared('SELECT * FROM `".$_T."` WHERE `".implode("`=? OR `", $SQL[$_B][$_T]['MY'])."`=?'".str_repeat(", \$_CITIZEN['uuid']", count($SQL[$_B][$_T]['MY'])).");\n";
			$PHPBACKEND .= "	while (\$".$_table."=mysqli_fetch_assoc(\$".$_T."))\n";
			$PHPBACKEND .= "	{\n";
			if (isset($SQL[$_B][$_T]['SECRETS']))
				foreach ($SQL[$_B][$_T]['SECRETS'] as $field) $PHPBACKEND .= "		unset(\$".$_table."['".$field."']);\n";
			$PHPBACKEND .= "		\$_JSON['".$_T."'][] = \$".$_table.";\n";
			$PHPBACKEND .= "	}\n";
			$PHPBACKEND .= customcode($_B, $_T, 'my', 'C');
			$PHPBACKEND .= "	http_reply(200);\n";
			$PHPBACKEND .= "} catch (Throwable \$e) { http_reply(500, \"L\".\$e->getLine().\":\".\$e); }\n\n";
			$PHPBACKEND .= methodcomment($_B, $_T, 'my', '*/');
		}

		//========================================================================
		// METHODES COUNT
		//========================================================================
		$PHPBACKEND .= "//========================================================================\n";
		$PHPBACKEND .= "// COUNT ".$_TABLES_UP."\n";
		$PHPBACKEND .= "//========================================================================\n";
		$PHPBACKEND .= methodcomment($_B, $_T, 'count', '/*');
		$PHPBACKEND .= "if (http_method('GET', 'count_".$_T."')) try {\n";
		// Counting is open to all, ADMIN tables included (open data)
		$PHPBACKEND .= "	\$".$_T." = sql_prepared('SELECT COUNT(uuid) AS Total FROM `".$_T."`');\n";
		$PHPBACKEND .= "	\$".$_table."=mysqli_fetch_assoc(\$".$_T.");\n";
		$PHPBACKEND .= "	\$_JSON['number'] = \$".$_table."['Total'];\n";
		$PHPBACKEND .= "	http_reply(200);\n";
		$PHPBACKEND .= "} catch (Throwable \$e) { http_reply(500, \"L\".\$e->getLine().\":\".\$e); }\n\n";
		$PHPBACKEND .= methodcomment($_B, $_T, 'count', '*/');

		//========================================================================
		// SUMMARY: free content, chosen by three code blocks. A = visitors, B = logged-in accounts, C = administrators of the table
		//========================================================================
		$block = fn($hook) => customcode($_B, $_T, 'summary', $hook) ?: "	http_reply(404, 'no_summary_of_".$_T."');\n";
		$PHPBACKEND .= "//========================================================================\n";
		$PHPBACKEND .= "// SUMMARY OF ".$_TABLES_UP.", for the person who asks ".$SQL[$_B][$_T]['COMMENT']."\n";
		$PHPBACKEND .= "//========================================================================\n";
		$PHPBACKEND .= methodcomment($_B, $_T, 'summary', '/*');
		$PHPBACKEND .= "if (http_method('GET', 'summary_".$_T."')) try {\n";
		$PHPBACKEND .= "	if ((\$_ADMINISTRATOR['table_".$_T."'] ?? 0) >= 1) // an administrator of this table\n	{\n".$block('C')."	}\n";
		$PHPBACKEND .= "	else if (isset(\$_CITIZEN['uuid'])) // a logged-in account\n	{\n".$block('B')."	}\n";
		$PHPBACKEND .= "	else // a visitor\n	{\n".$block('A')."	}\n";
		$PHPBACKEND .= "	http_reply(200);\n";
		$PHPBACKEND .= "} catch (Throwable \$e) { http_reply(500, \"L\".\$e->getLine().\":\".\$e); }\n\n";
		$PHPBACKEND .= methodcomment($_B, $_T, 'summary', '*/');

		//========================================================================
		// METHODES GET BY UUID
		//========================================================================
		$PHPBACKEND .= "//========================================================================\n";
		$PHPBACKEND .= "// GET ONE ".$_TABLE_UP." BY ITS UUID ".$SQL[$_B][$_T]['COMMENT']."\n";
		$PHPBACKEND .= "//========================================================================\n";
		$PHPBACKEND .= methodcomment($_B, $_T, 'get', '/*');
		if ($SQL[$_B][$_T]['MODE'] == 'PUBLIC') $PHPBACKEND .= "if (http_method('GET', '".$_table."') && !\$_IS_SEARCH) try {\n";
		else $PHPBACKEND .= "if (http_method('GET', '".$_table."') && !\$_IS_SEARCH) try {\n";
		if (!$readable_by_visitor && $readable_by_citizen) $PHPBACKEND .= "	if (!isset(\$_CITIZEN['uuid'])) http_reply(401, 'login_required');\n";
		if (!$readable_by_citizen) $PHPBACKEND .= "	if ((\$_ADMINISTRATOR['table_".$_T."'] ?? 0) < 1) http_reply(400, '"."permission_denied_to_get_".$_T."');\n";
		// Read then check the UUID asked for
		$PHPBACKEND .= "	\$".$_table." = array('uuid' => \$_GET['".$_table."']);\n";
		$PHPBACKEND .= customcode($_B, $_T, 'get', 'A');
		$PHPBACKEND .= "	if (!isset(\$".$_table."['uuid'])) http_reply(400, '".$_T."_uuid_missing"."');\n";
		$PHPBACKEND .= "	if (!is_uuid(\$".$_table."['uuid'])) http_reply(400, '".$_T."_uuid_malformed"."');\n";
		// Public fields (null = all), secret fields, and fields that name the owner
		$publics = ($SQL[$_B][$_T]['MODE'] == 'PERSONAL') ? "array('".implode("', '", array_merge(array('uuid'), $SQL[$_B][$_T]['PUBLICS'] ?? array()))."')" : "null";
		$secrets = isset($SQL[$_B][$_T]['SECRETS']) ? "array('".implode("', '", $SQL[$_B][$_T]['SECRETS'])."')" : "array()";
		$owners = ($_T == 'citizens') ? array('uuid') : ($SQL[$_B][$_T]['MY'] ?? array());
		$owners = $owners ? "array('".implode("', '", $owners)."')" : "array()";
		$is_admin = "(\$_ADMINISTRATOR['table_".$_T."'] ?? 0) >= 1";
		$PHPBACKEND .= customcode($_B, $_T, 'get', 'B');
		$PHPBACKEND .= "	\$".$_T." = sql_prepared('SELECT * FROM `".$_T."` WHERE uuid=?', \$".$_table."['uuid']);\n";
		if ($readable_by_visitor && isset($SQL[$_B][$_T]['FIELDS'][$visitor_field])) $PHPBACKEND .= "	if (!isset(\$_CITIZEN['uuid']) && !mysqli_num_rows(sql_prepared('SELECT uuid FROM `".$_T."` WHERE uuid=? AND `".$visitor_field."` IS NOT NULL', \$".$_table."['uuid']))) http_reply(401, 'login_required');\n";
		$PHPBACKEND .= "	if (\$".$_table."=mysqli_fetch_assoc(\$".$_T."))\n";
		$PHPBACKEND .= "	{\n";
		// A record that is not online is only read by an administrator, its owner and those who have a role in it (see members in cfg/site.jsonc)
		if ($online_field)
		{
			$PHPBACKEND .= "		// A draft is not shown to everyone\n";
			$PHPBACKEND .= "		if (((\$_ADMINISTRATOR['table_".$_T."'] ?? 0) < 1) && !isset(\$".$_table."['".$online_field."'])";
			foreach ($SQL[$_B][$_T]['MY'] ?? array() as $owner) $PHPBACKEND .= " && (\$".$_table."['".$owner."'] !== (\$_CITIZEN['uuid'] ?? ''))";
			if ($members) $PHPBACKEND .= "\n			&& !mysqli_num_rows(sql_prepared('SELECT uuid FROM `".$members['table']."` WHERE `".$members['record']."`=? AND `citizen_uuid`=? AND `".$members['role']."` IN (\\'".implode("\\', \\'", array_merge($members['writers'], $members['readers'], $members['guests'] ?? array()))."\\')', \$".$_table."['uuid'], \$_CITIZEN['uuid'] ?? ''))";
			$PHPBACKEND .= ") http_reply(400, '"."permission_denied_to_get_".$_T."');\n";
		}
		// Private fields: only for the owner and the administrators; secret fields: for nobody
		$PHPBACKEND .= "		\$".$_table." = readable_fields(\$".$_table.", ".$publics.", ".$secrets.", ".$owners.", ".$is_admin.");\n";
		$PHPBACKEND .= "		\$_JSON['".$_table."'] = \$".$_table.";\n";
		$PHPBACKEND .= "	}\n";
		$PHPBACKEND .= customcode($_B, $_T, 'get', 'C');
		$PHPBACKEND .= "	http_reply(200);\n";
		$PHPBACKEND .= "} catch (Throwable \$e) { http_reply(500, \"L\".\$e->getLine().\":\".\$e); }\n";
		$PHPBACKEND .= methodcomment($_B, $_T, 'get', '*/');
	
		//========================================================================
		// METHODES GET SEARCH
		//========================================================================
		$PHPBACKEND .= "//========================================================================\n";
		$PHPBACKEND .= "// SEARCH ".$_TABLES_UP." BY CRITERIA ".$SQL[$_B][$_T]['COMMENT']."\n";
		$PHPBACKEND .= "//========================================================================\n";
		$PHPBACKEND .= methodcomment($_B, $_T, 'search', '/*');
		$PHPBACKEND .= "if (http_method('GET', '".$_T."')) try {\n";
		if (!$readable_by_citizen) $PHPBACKEND .= "	if ((\$_ADMINISTRATOR['table_".$_T."'] ?? 0) < 1) http_reply(400, '"."permission_denied_to_get_".$_T."');\n";
		else if (!$readable_by_visitor) $PHPBACKEND .= "	if (!isset(\$_CITIZEN['uuid'])) http_reply(401, 'login_required');\n";
		$PHPBACKEND .= customcode($_B, $_T, 'search', 'A');
		// The records of others only if they are online (none if the table does not have this field)
		$visible = '';
		if ($online_field) $visible = isset($SQL[$_B][$_T]['FIELDS'][$online_field]) ? ", '`".$online_field."` IS NOT NULL'" : ", 'FALSE'";
		else if (isset($VISITOR_TABLES[$_B][$_T]) && $visitor_field) $visible = ", isset(\$_CITIZEN['uuid']) ? '' : '`".$visitor_field."` IS NOT NULL'";
		if ($_T == 'citizens') $visible = ", '`disabled` IS NULL'"; // a paused account is invisible
		// Browse the whole table, page by page: public tables only. Not those that link an account to its votes, opinions
		// or roles (READONLY with a citizen_ field), nor those of $UNLISTED_TABLES
		$names_citizen = isset($SQL[$_B][$_T]['FIELDS']['citizen_uuid']) || isset($SQL[$_B][$_T]['FIELDS']['citizen_role']);
		$listable = in_array($SQL[$_B][$_T]['MODE'], array('PUBLIC', 'PUBLISHED')) || (($SQL[$_B][$_T]['MODE'] == 'READONLY') && !$names_citizen);
		if (in_array($_T, $UNLISTED_TABLES[$_B] ?? array())) $listable = false;
		if ($listable && ($visible == '')) $visible = ", ''";
		if ($listable) $visible .= ", true";
		$PHPBACKEND .= customcode($_B, $_T, 'search', 'B');
		$PHPBACKEND .= "	\$_JSON['".$_T."'] = sql_search_prepared('".$_T."', \$_GET, ".$publics.", ".$secrets.", ".$owners.", ".$is_admin.$visible.");\n";
		$PHPBACKEND .= customcode($_B, $_T, 'search', 'C');
		$PHPBACKEND .= "	http_reply(200);\n";
		$PHPBACKEND .= "} catch (Throwable \$e) { http_reply(500, \"L\".\$e->getLine().\":\".\$e); }\n";
		$PHPBACKEND .= methodcomment($_B, $_T, 'search', '*/');

		//========================================================================
		// DELETE METHODS (IF THE TABLE HAS A citizen_uuid FIELD)... EXCEPT citizens
		//========================================================================
		$PHPBACKEND .= "//========================================================================\n";
		$PHPBACKEND .= "// DELETE MY ".$_TABLE_UP." BY ITS UUID ".$SQL[$_B][$_T]['COMMENT']."\n";
		$PHPBACKEND .= "//========================================================================\n";
		$PHPBACKEND .= methodcomment($_B, $_T, 'delete', '/*');
		$PHPBACKEND .= "if (http_method('DELETE', '".$_table."')) try {\n";
		if ($deletable_by_citizen) $PHPBACKEND .= "	if (!isset(\$_CITIZEN['uuid'])) http_reply(401, 'login_required');\n";
		if (!$deletable_by_citizen) $PHPBACKEND .= "	if ((\$_ADMINISTRATOR['table_".$_T."'] ?? 0) < 4) http_reply(400, '"."permission_denied_to_delete_".$_T."');\n";
		// Read then check the UUID asked for
		$PHPBACKEND .= "	\$".$_table." = array('uuid' => \$_DELETE['".$_table."']);\n";
		$PHPBACKEND .= customcode($_B, $_T, 'delete', 'A');
		$PHPBACKEND .= "	if (!is_uuid(\$".$_table."['uuid'])) http_reply(400, '".$_T."_uuid_malformed"."');\n";
		$PHPBACKEND .= customcode($_B, $_T, 'delete', 'B');
		$PHPBACKEND .= "	if ((\$_ADMINISTRATOR['table_".$_T."'] ?? 0) == 4)";
		$PHPBACKEND .= "		\$count = sql_prepared('DELETE FROM `".$_T."` WHERE uuid=? LIMIT 1', \$".$_table."['uuid']);\n";
		// An account only deletes its own records; without a citizen_uuid field nobody knows who owns the record: refusal
		if (!isset($SQL[$_B][$_T]['FIELDS']['citizen_uuid'])) $PHPBACKEND .= "	else http_reply(400, '"."permission_denied_to_delete_".$_T."');\n";
		else $PHPBACKEND .= "	else \$count = sql_prepared('DELETE FROM `".$_T."` WHERE uuid=? AND citizen_uuid=? LIMIT 1', \$".$_table."['uuid'], \$_CITIZEN['uuid']);\n";
		// C only if the record has been deleted
		$after_delete = customcode($_B, $_T, 'delete', 'C');
		if ($after_delete) $PHPBACKEND .= "	if (\$count == 1)\n	{\n".$after_delete."		http_reply(200);\n	}\n";
		else $PHPBACKEND .= "	if(\$count == 1) http_reply(200);\n";
		$PHPBACKEND .= "	else http_reply(400, '"."no_".$_table."_deleted"."');\n";
		$PHPBACKEND .= "} catch (Throwable \$e) { http_reply(500, \"L\".\$e->getLine().\":\".\$e); }\n";
		$PHPBACKEND .= methodcomment($_B, $_T, 'delete', '*/');

		//========================================================================
		// OVERVIEW: WHO CAN CALL EACH METHOD (same conditions as in the code written above)
		//========================================================================
		$parties = isset($PARTY_FIELDS[$_B][$_T]);
		$has_owner = isset($SQL[$_B][$_T]['FIELDS']['citizen_uuid']);
		$reader = $readable_by_visitor ? 'visitor' : ($readable_by_citizen ? 'citizen' : 'admin');
		$OVERVIEW[] = array(
			'base' => $_B,
			'folder' => folder($_B),
			'table' => $_T,
			'comment' => trim(preg_replace('/\s+/', ' ', $SQL[$_B][$_T]['COMMENT'] ?? '')),
			'online' => $readable_by_visitor && ($visitor_field != ''), // visitors only see the records that are online
			'fields' => count($SQL[$_B][$_T]['FIELDS']),
			'access' => array(
				'search' => $reader,
				'get' => $reader,
				'my' => $has_my ? 'owner' : '',
				'post' => $writtable_by_citizen ? 'citizen' : 'admin',
				'put' => ($writtable_by_citizen && ($parties || $has_owner || ($_T == 'citizens'))) ? 'owner' : 'admin',
				'delete' => ($deletable_by_citizen && $has_owner) ? 'owner' : 'admin',
				'count' => 'visitor',
				'summary' => 'all'),
			'disabled' => $DISABLED_METHODS[$_B][$_T] ?? array(),
			'codes' => $CUSTOMCODES[$_B][$_T] ?? (object)array());

		//========================================================================
		//========================================================================
		// GENERATE THE REWRITE RULES
		//========================================================================
		//========================================================================
		$URLREWRITE .= "\n";
		// A single form in the JS and openapi.json: the singular name. The plural and a missing final / are accepted too.
		// The target is relative to the folder: it works with one host name per server as well as locally. QSA keeps the parameters of the address.
		$_names = "(?:".$_table."|".$_T.")";
		$_uuid = "([0-9a-fA-F-]{36})";
		$URLREWRITE .= "RewriteRule ^apiV1/post/".$_names."/?\$ api_json.php?_method=post&_param=".$_table." [QSA,L]\n";
		$URLREWRITE .= "RewriteRule ^apiV1/put/".$_names."/?\$ api_json.php?_method=put&_param=".$_table." [QSA,L]\n";
		// MY RECORDS, if the table has a citizen_uuid field
		if ($has_my)
			$URLREWRITE .= "RewriteRule ^apiV1/my/".$_names."/?\$ api_json.php?_method=get&my_".$_T."=1 [QSA,L]\n";
		// READ or DELETE A RECORD: the uuid is in the address, or sent as a parameter. The API checks the rights.
		foreach (array('delete', 'get') as $_method)
		{
			$URLREWRITE .= "RewriteRule ^apiV1/".$_method."/".$_names."/".$_uuid."/?\$ api_json.php?_method=".$_method."&".$_table."=\$1 [QSA,L]\n";
			$URLREWRITE .= "RewriteRule ^apiV1/".$_method."/".$_names."/?\$ api_json.php?_method=".$_method." [QSA,L]\n";
		}
		$URLREWRITE .= "RewriteRule ^apiV1/count/".$_names."/?\$ api_json.php?_method=get&count_".$_T."=1 [QSA,L]\n";
		$URLREWRITE .= "RewriteRule ^apiV1/summary/".$_names."/?\$ api_json.php?_method=get&summary_".$_T."=1 [QSA,L]\n";
		$URLREWRITE .= "RewriteRule ^apiV1/search/".$_names."/?\$ api_json.php?_method=get&".$_T."=1 [QSA,L]\n";

		//========================================================================
		//========================================================================
		// CREATE FILES TO ADD TO, DISABLE OR CUSTOMIZE EACH METHOD
		//========================================================================
		//========================================================================
		if (isset($_GET['FILES'])) {
			if (is_file('./favicon.ico') && !is_file("./".folder($_B)."/favicon.ico"))
			{
				if (!is_dir("./".folder($_B))) mkdir("./".folder($_B), 0755);
				copy('./favicon.ico', "./".folder($_B)."/favicon.ico");
			}

			$html = <<<EOD
			<!DOCTYPE html>
			<html>
			<head>
				<title>{title}</title>
				<meta http-equiv='content-Type' content='text/html; charset=utf-8' />
				<link rel='icon' type='image/x-icon' href='/favicon.ico' />
				<script type='text/javascript' src='https://unpkg.com/swagger-ui-dist/swagger-ui-bundle.js'></script>
				<link rel='stylesheet' href='https://unpkg.com/swagger-ui-dist/swagger-ui.css' />
				<script type='text/javascript' src='./openapi.js'></script>
			</head>
			<body id='swagger' onload='SwaggerUIBundle({ spec: OPENAPI, dom_id: "#swagger"});' >
			</body>
			</html>
			EOD;
			makefile("./".folder($_B)."/index.html", str_replace("{title}", $OPENAPIJSON[$_B]["info"]["title"], $html));
			// The first file read by the API: the name of its database, then the shared functions
			if (!is_file("./".folder($_B)."/init_api.php"))
				makefile("./".folder($_B)."/init_api.php", "<?php\n// Created by the first run of the generator, never rewritten after that\ndefine('MYSQL_BASE', '".$_B."');\ninclude_once(dirname(__DIR__, ".count(explode('/', folder($_B))).").'/lib/init_api.php');\n");
		
			foreach (array('post','put','get','my','delete','search','summary') as $method)
				foreach (array('A','B','C') as $hook) // Before the checks, between the checks and the SQL, after the SQL
					if (!is_file("./codecustom/".$_B."_".$_T."_".$method."_".$hook.".php"))
						makefile("./codecustom/".$_B."_".$_T."_".$method."_".$hook.".php", "<?php\n".(($method == 'summary') ? summaryexample($_B, $_T, $hook)."\n" : ""));
		}

		//========================================================================
		//========================================================================
		// DOC OPENAPI
		//========================================================================
		//========================================================================

		// OPENAPI DOC: SCHEMA OF A TABLE
		$schema = array();
		$schema["type"] = "object";
		if (!empty($SQL[$_B][$_T]['REQUIREDS'])) $schema["required"] = $SQL[$_B][$_T]['REQUIREDS']; // OpenAPI forbids an empty list
		$schema["properties"] = openApiProperties($SQL[$_B][$_T]['FIELDS']);
		$OPENAPIJSON[$_B]["components"]["schemas"][$_table] = $schema;

		// OPENAPI DOC: SINGLE RESPONSE TYPE
		$response = array();
		$response["headers"] = array("Authorization" => array("schema" => array("type" => "string"), "description" => "The token to use"));
		$response["description"] = "Details of ".$_table;
		$response["content"] = array("application/json" => array("schema" => array("type" => "object", "required" => array($_table), "properties" => array($_table => array("\$ref" => "#/components/schemas/".$_table)))));
		$OPENAPIJSON[$_B]["components"]["responses"][$_table."Response"] = $response;

		// OPENAPI DOC: LIST RESPONSE TYPE
		$response = array();
		$response["headers"] = array("Authorization" => array("schema" => array("type" => "string"), "description" => "The token to use"));
		$response["description"] = "List of ".$_T;
		$response["content"] = array("application/json" => array("schema" => array("type" => "object", "title" => $_Tables."Collection", "required" => array($_T), //, "links", "meta" 
			"properties" => array($_T => array("type" => "array", "items" => array("\$ref" => "#/components/schemas/".$_table)) )))); // , "links" => array("\$ref" => "#/components/schemas/Links"), "meta" => array("\$ref" => "#/components/schemas/Meta")
		$OPENAPIJSON[$_B]["components"]["responses"][$_table."CollectionResponse"] = $response;

		// DOC OPENAPI JSON METHODE POST
		$method = array();
		$method['tags'] = array();
		$method['tags'][] = $_Tables;
		$method['summary'] = "Add one ".$_table." ".$SQL[$_B][$_T]['COMMENT'];
		$method['security'] = array();
		$method['security'][] = array("JWTAuth" => array());
		// The API reads a single parameter, which has the name of the record and holds its fields in JSON
		$record = array("type" => "object", "properties" => $schema["properties"]);
		if (!empty($SQL[$_B][$_T]['REQUIREDS'])) $record["required"] = $SQL[$_B][$_T]['REQUIREDS'];
		$method['requestBody']["required"] = true;
		$method['requestBody']["content"]["application/x-www-form-urlencoded"]["schema"] = array("type" => "object", "required" => array($_table), "properties" => array($_table => $record));
		$method['requestBody']["content"]["application/x-www-form-urlencoded"]["encoding"] = array($_table => array("contentType" => "application/json"));
		$method["responses"] = array("200" => array("\$ref" => "#/components/responses/".$_table."Response"), "400" => array("\$ref" => "#/components/responses/ValidationExceptionResponse"), "500" => array("\$ref" => "#/components/responses/ExceptionResponse"));
		$OPENAPIJSON[$_B]["paths"]["/post/".$_table]["post"] = $method;

		// DOC OPENAPI JSON METHODE PUT
		$method = array();
		$method['tags'] = array();
		$method['tags'][] = $_Tables;
		$method['summary'] = "Edit one ".$_table." ".$SQL[$_B][$_T]['COMMENT'];
		$method['security'] = array();
		$method['security'][] = array("JWTAuth" => array());
		// The API reads a single parameter, which has the name of the record and holds its fields in JSON
		$record = array("type" => "object", "properties" => $schema["properties"]);
		$record["properties"]["uuid"] = array("type" => "string", "description" => "Universal unique identifier", "example" => "12345678-1234-4123-8123-123456789abc");
		$record["required"] = array("uuid");
		$method['requestBody']["required"] = true;
		$method['requestBody']["content"]["application/x-www-form-urlencoded"]["schema"] = array("type" => "object", "required" => array($_table), "properties" => array($_table => $record));
		$method['requestBody']["content"]["application/x-www-form-urlencoded"]["encoding"] = array($_table => array("contentType" => "application/json"));
		$method["responses"] = array("200" => array("\$ref" => "#/components/responses/".$_table."Response"), "400" => array("\$ref" => "#/components/responses/ValidationExceptionResponse"), "500" => array("\$ref" => "#/components/responses/ExceptionResponse"));
		$OPENAPIJSON[$_B]["paths"]["/put/".$_table]["put"] = $method;

		// DOC OPENAPI JSON METHODE GET BY UUID
		$method = array();
		$method['tags'] = array();
		$method['tags'][] = $_Tables;
		$method['summary'] = "Get one ".$_table." by its UUID ".$SQL[$_B][$_T]['COMMENT'];
		$method['security'] = array();
		$method['security'][] = array("JWTAuth" => array());
		$method['parameters'] = array();
		$method['parameters'][] = array("name" => "uuid", "in" => "path", "required" => true, "schema" => array("type" => "string"));
		$method["responses"] = array("200" => array("\$ref" => "#/components/responses/".$_table."Response"), "400" => array("\$ref" => "#/components/responses/ValidationExceptionResponse"), "500" => array("\$ref" => "#/components/responses/ExceptionResponse"));
		$OPENAPIJSON[$_B]["paths"]["/get/".$_table."/{uuid}"]["get"] = $method;

		// DOC OPENAPI JSON METHODE GET MY DATA
		if ($has_my)
		{
			$method = array();
			$method['tags'] = array();
			$method['tags'][] = $_Tables;
			$method['summary'] = "Get my ".$_T." ".$SQL[$_B][$_T]['COMMENT'];
			$method['security'] = array();
			$method['security'][] = array("JWTAuth" => array());
			$method['responses'] = array("200" => array("\$ref" => "#/components/responses/".$_table."CollectionResponse"), "400" => array("\$ref" => "#/components/responses/ValidationExceptionResponse"), "500" => array("\$ref" => "#/components/responses/ExceptionResponse"));
			$OPENAPIJSON[$_B]["paths"]["/my/".$_table]["get"] = $method;
		}

		// DOC OPENAPI JSON METHODE COUNT
		$method = array();
		$method['tags'] = array();
		$method['tags'][] = $_Tables;
		$method['summary'] = "Count ".$_T." ".$SQL[$_B][$_T]['COMMENT'];
		$method['security'] = array();
		$method['security'][] = array("JWTAuth" => array());
		$method['responses'] = array("200" => array("\$ref" => "#/components/responses/IntegerResponse"), "400" => array("\$ref" => "#/components/responses/ValidationExceptionResponse"), "500" => array("\$ref" => "#/components/responses/ExceptionResponse"));
		$OPENAPIJSON[$_B]["paths"]["/count/".$_table]["get"] = $method;

		// DOC OPENAPI JSON METHOD SUMMARY. Free content: nobody knows it in advance
		$method['summary'] = "Summary of ".$_T.", for the person who asks ".$SQL[$_B][$_T]['COMMENT'];
		$method['responses']["200"] = array("description" => "Free content: see the code blocks of this method", "content" => array("application/json" => array("schema" => array("type" => "object"))));
		$OPENAPIJSON[$_B]["paths"]["/summary/".$_table]["get"] = $method;

		// DOC OPENAPI JSON METHODE DELETE BY UUID
		$method = array();
		$method['tags'] = array();
		$method['tags'][] = $_Tables;
		$method['summary'] = "Delete one ".$_table." by its UUID ".$SQL[$_B][$_T]['COMMENT'];
		$method['security'] = array();
		$method['security'][] = array("JWTAuth" => array());
		$method['parameters'] = array();
		$method['parameters'][] = array("name" => "uuid", "in" => "path", "required" => true, "schema" => array("type" => "string"));
		$method["responses"] = array("200" => array("\$ref" => "#/components/responses/BooleanResponse"), "400" => array("\$ref" => "#/components/responses/ValidationExceptionResponse"), "500" => array("\$ref" => "#/components/responses/ExceptionResponse"));
		$OPENAPIJSON[$_B]["paths"]["/delete/".$_table."/{uuid}"]["delete"] = $method;

		// DOC OPENAPI JSON METHODE SEARCH
		$method = array();
		$method['tags'] = array();
		$method['tags'][] = $_Tables;
		$method['summary'] = "Search ".$_table." by criteria ".$SQL[$_B][$_T]['COMMENT'];
		$method['security'] = array();
		$method['security'][] = array("JWTAuth" => array());
		$method['parameters'][] = array("in" => "query", "name" => "filter", "style" => "deepObject", "explode" => true, "schema" => array("type" => "object", "properties" => array()));
		foreach ($SQL[$_B][$_T]['FIELDS'] as $field => $_field_info)
			if (($SQL[$_B][$_T]['MODE'] == 'PUBLIC') || !isset($_field_info['SECRET']))
				$method['parameters'][0]['schema']['properties'][$field] = array("type" => openApiType($_field_info));
		if ($listable)
		{
			$method['parameters'][] = array("in" => "query", "name" => "_page", "description" => "Page number", "schema" => array("type" => "integer", "minimum" => 1, "default" => 1));
			$method['parameters'][] = array("in" => "query", "name" => "_limit", "description" => "Records per page", "schema" => array("type" => "integer", "minimum" => 1, "maximum" => 100, "default" => 10));
			$method['parameters'][] = array("in" => "query", "name" => "_order", "description" => "Sort field, preceded by - for the reverse order", "schema" => array("type" => "string"));
		}
		$method["responses"] = array("200" => array("\$ref" => "#/components/responses/".$_table."CollectionResponse"), "400" => array("\$ref" => "#/components/responses/ValidationExceptionResponse"), "500" => array("\$ref" => "#/components/responses/ExceptionResponse"));
		$OPENAPIJSON[$_B]["paths"]["/search/".$_table]["get"] = $method;
		// EXEMPLE : GET /users?filter[name]=john&filter[age]=30

		//========================================================================
		//========================================================================
		// GENERATE THE JS FRONT-END METHODS
		//========================================================================
		//========================================================================

		// Short, readable functions: this file is public and its users must be able to check it.
		// The shared code is in $_JS_LIBRARY (see cfg/site.jsonc). Do not minify.
		$name = $_B."_".$_T;
		$comment = trim(preg_replace('/\s+/', ' ', $SQL[$_B][$_T]['COMMENT'] ?? ''));

		// Description of the fields of the table, one line per field
		$fields = array();
		foreach ($SQL[$_B][$_T]['FIELDS'] as $field => $_field_info)
			$fields[] = "	".$field.": ".filterFieldInfo($_B, $_T, $field, $_field_info);
		$fields = implode(",\n", $fields);

		$list = "list_".$_T;
		$display = "display_".$_table;
		$create = "create_".$_table;
		$edit = "edit_".$_table;

		$JAVASCRIPT .= <<<EOD


//========================================================================
// $_TABLES_UP (server $_B) $comment
//========================================================================
const FIELDS_$name = {
$fields
};

// SHOW A LIST
function list$name(node, data) {
	showList(node, '$_T', '$list', FIELDS_$name, data);
}

// SHOW A RECORD
function display$name(node, data) {
	showRecord(node, '$_T', '$display', FIELDS_$name, data);
}

// FORM TO ADD A RECORD
function create$name(node) {
	showForm(node, '$_T', '$create', FIELDS_$name);
}

// FORM TO EDIT A RECORD
function edit$name(node, data) {
	showForm(node, '$_T', '$edit', FIELDS_$name, data);
}

EOD;

		$TEXT_GROUPS[$_T." (server ".$_B.")"] = tabletexts($_T, $_table, $SQL[$_B][$_T]['FIELDS']);

		// An example page, if the table can be shown: as a whole, or the records of the account
		$disabled = $DISABLED_METHODS[$_B][$_T] ?? array();
		$method = ($listable && !in_array('search', $disabled)) ? 'search' : (($has_my && !in_array('my', $disabled)) ? 'my' : '');
		if ($method && ($SQL[$_B][$_T]['MODE'] != 'ADMIN'))
			$EXAMPLE_PAGES[$name] = array('{key}' => $name, '{table}' => $_T, '{record}' => $_table, '{method}' => $method, '{add}' => ($writtable_by_citizen && !in_array('post', $disabled)) ? 'true' : 'false');

		// One line in the list of tables, written at the end of the file
		$read = $readable_by_visitor ? 'visitor' : ($readable_by_citizen ? 'citizen' : 'admin');
		$JS_TABLES[] = "	$name: {server: '$_B', table: '$_T', record: '$_table', type: '".$SQL[$_B][$_T]['MODE']."', read: '$read', list: ".($listable ? 'true' : 'false').", fields: FIELDS_$name}";

		// API calls: what the function does, prefix of its name, HTTP method, path, administrator level needed (0 = open to accounts)
		$calls = array();
		$calls[] = array('ADD A RECORD', 'post', 'POST', 'post', $writtable_by_citizen ? 0 : 2, 'create');
		$calls[] = array('EDIT A RECORD', 'put', 'PUT', 'put', $writtable_by_citizen ? 0 : 3, 'modify');
		if ($has_my) $calls[] = array('GET MY RECORDS', 'my', 'GET', 'my', 0, '');
		$calls[] = array('DELETE A RECORD BY ITS UUID', 'delete', 'DELETE', 'delete', $deletable_by_citizen ? 0 : 4, 'delete');
		$calls[] = array('GET A RECORD BY ITS UUID', 'get', 'GET', 'get', $readable_by_citizen ? 0 : 1, 'read');
		$calls[] = array('SEARCH RECORDS', 'search', 'GET', 'search', $readable_by_citizen ? 0 : 1, 'read');
		$calls[] = array('SUMMARY FOR THE PERSON WHO ASKS', 'summary', 'GET', 'summary', 0, '');
		foreach ($calls as list($what, $prefix, $method, $path, $level, $action))
		{
			if (in_array($prefix, $DISABLED_METHODS[$_B][$_T] ?? array())) continue; // method disabled: no function
			if (in_array($prefix, $CITIZEN_METHODS[$_B][$_T] ?? array())) $level = 0; // fragment A has a rule for accounts
			$check = $level ? "\n	if (adminLevel('table_".$_T."') < ".$level.") alert(translate('permission_denied_to_".$action."_".$_T."'));" : "";
			$JAVASCRIPT .= <<<EOD

// $what
function $prefix$name(payload, callbackSuccess, callbackError) {{$check}
	callApi('$method', apiUrl('$_B') + '/$path/$_table/', payload, callbackSuccess, callbackError);
}

EOD;
		}
	}
	// No block recognized the request: say so, instead of an empty answer
	$PHPBACKEND .= "\n// UNKNOWN REQUEST: wrong address or wrong parameter name\nhttp_reply(400, 'unknown_request');\n";
	$PHPBACKEND .= "\n?>";

	// Preview of the online page
	echo "<iframe src='https://".folder($_B)."' style='width:12%; height:200px; zoom:30%; float:right;' ></iframe>";

	echo "<h2>BACK-END : <a href='./".folder($_B)."/api.json' target='_blank' >".folder($_B)."/api.json</a><span id='_".$_B."'></span></h2>";
	echo "<textarea class='MyTextArea' id='".$_B."' COLS=300 >".htmlspecialchars($PHPBACKEND)."</textarea>";
	if (empty($CUSTOMERRORS[$_B])) makefile("./".folder($_B)."/api_json.php", $PHPBACKEND);
	else echo "<h2 style='color:#dc3c3d;' >API ".$_B." not rewritten, fix this first: ".htmlspecialchars(implode(" ; ", $CUSTOMERRORS[$_B]))."</h2>";
	echo "<iframe src='./".folder($_B)."/api.json' style='width:15%; height:200px;' ></iframe>";
	
	// .htaccess file for URL rewriting
	echo "<h2>URLREWRITE : ".folder($_B)." / .htaccess <span id='_URLREWRITE_".$_B."'></span></h2>";
	echo "<textarea class='MyTextArea' id='URLREWRITE_".$_B."' style='width:90%; height:200px; background-color:silver;' >".$URLREWRITE."</textarea>";
	makefile("./".folder($_B)."/.htaccess", $URLREWRITE);

	echo "<h2>OpenAPI https://".folder($_B)." / openapi.json : <span id='_OPENAPIJSON_".$_B."'></span></h2>";
	$json = json_encode($OPENAPIJSON[$_B], JSON_PRETTY_PRINT);
	$json = str_replace("\/", "/", $json);

	echo "<textarea rows=10 class='MyTextArea' id='OPENAPIJSON_".$_B."' style='width:90%; background-color:lightgreen;' >".$json."</textarea>";
	makefile("./".folder($_B)."/openapi.json", $json);
	// The same as a script: a page opened without a server (file://) may not read a .json
	makefile("./".folder($_B)."/openapi.js", "const OPENAPI = ".$json.";\n");
	echo "<div id='swagger_".$_B."'></div>\n";
	echo "<a id='a_swagger_".$_B."' href='#' onclick='showSwagger(\"".$_B."\")' >Show OpenAPI Swagger for ".$_B."</a>\n";
}

// THE LIST OF TABLES, at the end of the JavaScript file
$JS_TABLES = implode(",\n", $JS_TABLES);
$JAVASCRIPT .= <<<EOD


//========================================================================
// THE LIST OF TABLES: to know which pages and buttons to show. The API always checks the rights itself.
//========================================================================
// type: access rule of the table, written between brackets in its SQL comment
// read: who can search records (visitor = everyone, citizen = logged-in accounts, admin = administrators)
// list: true if the table can be browsed page by page, without any criterion
const TABLES = {
$JS_TABLES
};

EOD;

echo "<h2>JAVASCRIPT : ".$_JS_FILE." <span id='_JAVASCRIPT'></span></h2>";
echo "<textarea class='MyTextArea' id='JAVASCRIPT' style='width:95%; height:300px; background-color:lightpink;' >".$JAVASCRIPT."</textarea>";
makefile("./".$_JS_FILE, $JAVASCRIPT);

// The texts of the pages. The refusals of your own code are texts too: http_reply(400, "outings_day_too_soon")
$refusals = array();
foreach (glob("./codecustom/*.php") as $filename)
	if (preg_match_all('/http_reply\(\s*\d+\s*,\s*([\'"])(\w+)\1/', file_get_contents($filename), $found))
		foreach (preg_grep('/^no_summary_of_/', $found[2], PREG_GREP_INVERT) as $identifier) $refusals[] = array($identifier, readablename($identifier), '');
$TEXT_GROUPS['Refusals of your code blocks'] = $refusals;
foreach ($TEXT_LANGUAGES as $language)
{
	$filename = "./lib/lang/".$language.".js";
	$text = textfile($language, $TEXT_GROUPS, readtexts($filename));
	makefile($filename, $text);
	echo "<h2>TEXTS : ".$filename."</h2>";
	echo "<textarea class='MyTextArea' style='width:95%; height:200px; background-color:lightblue;' >".htmlspecialchars($text)."</textarea>";
}

// The home page of the APIs, the page for a forgotten password and the example pages, only if the site has none
$addresses = array('{folder}' => str_replace('{base}', '{server}', $_FOLDER), '{library}' => $_JS_LIBRARY, '{generated}' => $_JS_FILE);
foreach (array('home' => './index.html', 'password' => './password.html') as $name => $page)
	if (isset($_GET['FILES']) && !is_file($page) && is_file("./lib/".$name.".html"))
		makefile($page, strtr(file_get_contents("./lib/".$name.".html"), $addresses + array('{texts}' => textscripts())));
if (isset($_GET['FILES']) && is_file("./lib/example.html"))
	foreach ($EXAMPLE_PAGES as $name => $values)
		if (!is_file("./example/".$name.".html"))
			makefile("./example/".$name.".html", strtr(file_get_contents("./lib/example.html"), $values + array_map(fn($address) => "../".$address, $addresses) + array('{texts}' => textscripts('../'))));

// OVERVIEW: the data, then the JS that shows it at the top of the page
// T() translates the texts in the page of the JavaScript version. Here they stay in English
echo "<script>const T = (text, ...values) => String.raw({raw: [text].flat()}, ...values);</script>\n";
echo "<script>let OVERVIEW = ".json_encode($OVERVIEW, JSON_HEX_TAG | JSON_UNESCAPED_UNICODE).";</script>\n";
echo <<<'EOD'
<style>
#overview { font-size:13px; margin-bottom:30px; color:#191919; }
#overview table { border-collapse:separate; border-spacing:2px; }
#overview th { text-align:left; padding:4px 8px; background-color:white; position:sticky; top:0; }
#overview td { padding:4px 8px; white-space:nowrap; }
#overview .server td { font-size:16px; font-weight:bold; padding-top:16px; }
#overview .call { cursor:pointer; border:0; font:inherit; color:inherit; background:none; padding:0; }
/* From the lightest (open to all) to the darkest (reserved) */
#overview .visitor { background-color:#cce3fd; }
#overview .citizen { background-color:#84b9f3; }
#overview .owner { background-color:#2370cd; color:white; }
#overview .admin { background-color:#0e3d7e; color:white; }
#overview .none { color:#666666; text-align:center; }
/* One small square per code block A, B, C */
#overview .hook { display:inline-block; min-width:14px; margin-left:3px; text-align:center; font-size:10px; border:1px solid currentColor; border-radius:3px; opacity:0.45; }
#overview .hook:hover { opacity:1; }
#overview .integrated, #overview .waiting, #overview .error { opacity:1; font-weight:bold; border-color:white; padding:0 2px; }
#overview .integrated { background-color:#006c10; color:white; }
#overview .waiting { background-color:#fbb315; color:black; }
#overview .error { background-color:#dc3c3d; color:white; }
#overview_detail { position:fixed; right:10px; top:10px; width:60%; z-index:2; max-height:92vh; overflow:auto; padding:12px; background-color:white; border:1px solid #666666; box-shadow:0 2px 12px silver; }
#overview_detail pre { background-color:#f4f3ee; padding:8px; tab-size:4; white-space:pre-wrap; }
</style>
<script>
//========================================================================
// OVERVIEW OF THE TABLES AND METHODS
// OVERVIEW comes from the generator: one line per table, with who can call each method and the code blocks written by hand
//========================================================================
const METHODS = {search:'Search (GET)', get:'Read one (GET)', my:'My records (GET)', post:'Add (POST)', put:'Edit (PUT)', delete:'Delete (DELETE)', count:'Count (GET)', summary:'Summary (GET)'};
const ACCESS = {visitor:'visitor', citizen:'account', owner:'own records', admin:'admin', all:'everyone, each block answers someone else'};
const HOOKS = {A:'before the checks', B:'before the SQL', C:'after the SQL'};
const READERS = {A:'visitor', B:'user', C:'administrator'}; // shown when the mouse is over a block of the summary
const AUDIENCES = {A:'for visitors', B:'for logged-in accounts', C:'for administrators'}; // in the summary, each block answers someone else
const hookText = (method, hook) => T(((method == 'summary') ? AUDIENCES : HOOKS)[hook]);
const STATES = {integrated:'✓ integrated', waiting:'… on hold', error:'✕ syntax error'};

// CREATE AN HTML ELEMENT with a text (never read as HTML) and a class
function overviewNode(parent, tag, text = '', className = '') {
	const node = document.createElement(tag);
	node.textContent = text;
	node.className = className;
	parent.appendChild(node);
	return node;
}

// ONE CELL: who can call the method, and the state of its code blocks
function overviewCell(line, row, method) {
	const access = row.access[method];
	if (!access) return overviewNode(line, 'td', '–', 'none');
	if (row.disabled.includes(method)) return overviewNode(line, 'td', T('disabled'), 'none');
	const cell = overviewNode(line, 'td', '', access);
	const star = (row.online && ['search', 'get'].includes(method)) ? '*' : '';
	// The summary is for everyone: only its three blocks are shown
	const button = overviewNode(cell, 'button', (access == 'all') ? '' : T(ACCESS[access]) + star, 'call');
	button.title = T(METHODS[method]) + ' ' + row.table + ': ' + T('see details');
	button.onclick = () => overviewDetail(row, method);
	if (method == 'count') return; // counting has no code block
	for (const hook in HOOKS)
	{
		const code = row.codes[method]?.[hook];
		const mark = code ? STATES[code.state][0] : '';
		const box = overviewNode(button, 'span', hook + mark, 'hook ' + (code ? code.state : ''));
		if (access == 'all') box.title = T(READERS[hook]);
	}
}

// THE TABLE, with the lines that pass the filters
function overviewTable() {
	const all = OVERVIEW.flatMap(row => Object.values(row.codes)).flatMap(hooks => Object.values(hooks));
	const count = state => all.filter(code => code.state == state).length;
	document.getElementById('overview_title').textContent = T`Overview: ${new Set(OVERVIEW.map(row => row.base)).size} server(s), ${OVERVIEW.length} table(s). Code blocks: ${count('integrated')} integrated, ${count('waiting')} on hold, ${count('error')} with errors`;
	const text = document.getElementById('overview_text').value.toLowerCase();
	const state = document.getElementById('overview_state').value;
	const rows = OVERVIEW.filter(row => {
		const codes = Object.values(row.codes).flatMap(hooks => Object.values(hooks));
		return (row.base + ' ' + row.table + ' ' + row.comment).toLowerCase().includes(text)
			&& ((state == '') || codes.some(code => (state == 'all') || (code.state == state)));
	});

	const table = document.getElementById('overview_table');
	table.replaceChildren();
	const head = overviewNode(table, 'tr');
	for (const title of ['Table', 'Type', 'Fields', ...Object.values(METHODS)]) overviewNode(head, 'th', T(title));

	let base = '';
	for (const row of rows)
	{
		if (row.base != base)
		{
			base = row.base;
			const server = overviewNode(overviewNode(table, 'tr', '', 'server'), 'td', T`${base} (${rows.filter(other => other.base == base).length} table(s))`);
			server.colSpan = 11;
		}
		const line = overviewNode(table, 'tr');
		overviewNode(line, 'td', row.table).title = row.comment;
		overviewNode(line, 'td', row.comment.match(/^\[(.*?)\]/)?.[1] || '');
		overviewNode(line, 'td', row.fields).style.textAlign = 'right';
		for (const method in METHODS) overviewCell(line, row, method);
	}
	if (!rows.length) overviewNode(table, 'tr', T('No table matches.'));
}

// THE DETAILS OF A METHOD: address, right, and the three code blocks
function overviewDetail(row, method) {
	document.getElementById('overview_detail')?.remove();
	const detail = overviewNode(document.getElementById('overview'), 'div');
	detail.id = 'overview_detail';
	const close = overviewNode(detail, 'button', T('Close'));
	close.style.float = 'right';
	close.onclick = () => detail.remove();
	overviewNode(detail, 'h2', T(METHODS[method]) + ': ' + row.table);
	overviewNode(detail, 'p', row.comment);
	overviewNode(detail, 'p', T('Address:') + ' ' + row.folder + '/apiV1/' + method + '/' + row.table.slice(0, -1) + '/');
	overviewNode(detail, 'p', T('Open to:') + ' ' + T(ACCESS[row.access[method]]) + (row.online && ['search', 'get'].includes(method) ? T(', only for published records') : ''));
	if (method == 'count') return;
	if (typeof drawCodeEditor == 'function') return drawCodeEditor(detail, row, method); // in the page of the tool, see codes.js
	overviewNode(detail, 'p', 'To write a code block, edit its file in your text editor, then reload this page.');
	for (const hook in HOOKS)
	{
		const code = row.codes[method]?.[hook];
		overviewNode(detail, 'h3', hook + ', ' + hookText(method, hook) + ': ' + (code ? STATES[code.state] : 'empty'));
		overviewNode(detail, 'div', 'codecustom/' + row.base + '_' + row.table + '_' + method + '_' + hook + '.php');
		if (code?.error) overviewNode(detail, 'b', code.error);
		if (code) overviewNode(detail, 'pre', code.code);
	}
}

// THE TITLE, THE FILTERS, THE LEGEND
function overviewShow() {
	const box = document.getElementById('overview');
	box.replaceChildren();
	overviewNode(box, 'h2').id = 'overview_title';

	const filters = overviewNode(box, 'p');
	const text = overviewNode(filters, 'input');
	text.id = 'overview_text';
	text.placeholder = T('Find a table');
	text.oninput = overviewTable;
	const state = overviewNode(filters, 'select');
	state.id = 'overview_state';
	const choices = {'':'All tables', all:'With a code block', ...STATES};
	for (const value in choices) overviewNode(state, 'option', T(choices[value])).value = value;
	state.onchange = overviewTable;

	const legend = overviewNode(box, 'table').insertRow();
	overviewNode(legend, 'td', T('Who can call:'));
	overviewNode(legend, 'td', T('visitor (no account)'), 'visitor');
	overviewNode(legend, 'td', T('logged-in account'), 'citizen');
	overviewNode(legend, 'td', T('account, on its own records'), 'owner');
	overviewNode(legend, 'td', T('administrators only'), 'admin');
	overviewNode(box, 'p', T('An administrator of the table can do everything. * Visitors only see published records. Click a cell to write the code of a method: blocks A, B and C.'));
	overviewNode(box, 'table').id = 'overview_table';
	overviewTable();
}
overviewShow();
</script>
EOD;

echo "<script>countlines(".(1000 * round(microtime(true) - $_EXE_START, 3)).");</script>";
