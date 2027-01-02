<?php
// TEST THE APIS, on the command line only, on a copy of the site that is not online:
//   php lib/tests.php http://localhost/mysite          the address of the page index.html
// Four people call every method of every table, like a page would: a visitor, two accounts and an administrator.
// What must never happen is checked: writing without an account, editing or deleting the record of someone else, reading a secret field,
// a hidden record or a private one, getting in with a false token, slipping SQL in a value or in the name of a field.
// The test accounts and everything they have added are deleted at the end. Exit code: 0 if all is well, 1 otherwise.
//
// Settings: the same variables as the site. They are read in the .htaccess of the site if they are not in the terminal. API_ENV must be "test".
// Some fields follow a rule that this file cannot guess: give an example in cfg/tests.json: {"outings.code": "AB-123"}
if (PHP_SAPI != 'cli') { http_response_code(404); exit; }

// Something is missing: say what, with the exit code of a failure
function stop(string $why) { fwrite(STDERR, $why); exit(1); }

$site = dirname(__DIR__);
if (is_file($site.'/.htaccess') && preg_match_all('/^\s*SetEnv\s+(\w+)\s+(?:"([^"]*)"|(\S*))/mi', file_get_contents($site.'/.htaccess'), $lines, PREG_SET_ORDER))
	foreach ($lines as $line) if (getenv($line[1]) === false) putenv($line[1].'='.($line[2] !== '' ? $line[2] : ($line[3] ?? '')));
define('MYSQL_BASE', getenv('ACCOUNTS_BASE') ?: 'club');
include_once(__DIR__.'/init_api.php');

$address = rtrim($argv[1] ?? '', '/');
if (!preg_match('/^https?:\/\//', $address)) stop("Give the address of the site: php lib/tests.php http://localhost/mysite\n");
if (setting('API_ENV') != 'test') stop("These tests write in the databases. Run them on a copy of the site, with API_ENV=test in its settings.\n");
$examples = is_file($site.'/cfg/tests.json') ? json_decode(file_get_contents($site.'/cfg/tests.json'), true, 512, JSON_THROW_ON_ERROR) : array();
$mark = 'test'.bin2hex(random_bytes(6)); // in every text written here, to find it in the answers
$people = array(); // name => {uuid, token}
$failures = $successes = $notes = 0;

mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
$mysql = new mysqli(setting('MYSQL_HOST', 'localhost'), setting('MYSQL_LOGIN', 'root'), setting('MYSQL_PASSWD'), MYSQL_BASE);
$mysql->set_charset('utf8mb4');

//========================================================================
// 1. TOOLS
//========================================================================
function query(string $sql, ...$values) {
	global $mysql;
	$statement = $mysql->prepare($sql);
	$statement->execute($values);
	$result = $statement->get_result();
	return $result ? $result->fetch_all(MYSQLI_ASSOC) : array();
}

// Call the site. $who: the name of someone in $people, '' for a visitor. Returns {code, text, json}
function call(string $method, string $url, string $who = '', array $data = array(), ?string $token = null): array {
	global $people;
	$token ??= $people[$who]['token'] ?? '';
	$context = stream_context_create(array('http' => array('method' => $method, 'ignore_errors' => true, 'timeout' => 30, 'content' => http_build_query($data),
		'header' => "Content-Type: application/x-www-form-urlencoded\r\n".($token ? "Authorization: Bearer ".$token."\r\n" : ''))));
	$text = @file_get_contents($url, false, $context);
	$code = (int)(explode(' ', $http_response_header[0] ?? '')[1] ?? 0);
	if ($code == 429) stop("The quota of calls is used up: raise QUOTA_ACCOUNT and QUOTA_VISITOR, or wait an hour.\n");
	if (!$code) stop("No answer from ".$url."\n");
	return array('code' => $code, 'text' => (string)$text, 'json' => json_decode((string)$text, true));
}
function is_refused(array $answer): bool { return ($answer['code'] >= 400) && ($answer['code'] < 500); }

function check(string $what, bool $isRight, array $answer = array()) {
	global $failures, $successes;
	if ($isRight) { $successes++; return; }
	$failures++;
	echo "  FAILED  ".$what.($answer ? ": ".$answer['code']." ".substr(preg_replace('/\s+/', ' ', $answer['text']), 0, 200) : '')."\n";
}
// Something the API refuses although the rights of the table allow it: a code block or a setting may do it on purpose
function note(string $what, array $answer) {
	global $notes;
	if ($answer['code'] >= 500) { check($what." must not break the server", false, $answer); return; }
	$notes++;
	echo "  note    ".$what.": ".$answer['code']." ".($answer['json']['error'] ?? '')."\n";
}

// The record of this uuid, wherever it is in an answer
function find_record($json, string $uuid): ?array {
	if (!is_array($json)) return null;
	if (($json['uuid'] ?? '') === $uuid) return $json;
	foreach ($json as $inside) if ($found = find_record($inside, $uuid)) return $found;
	return null;
}

//========================================================================
// 2. EXAMPLES OF RECORDS
//========================================================================
// A table, as MySQL describes it: {mode, columns: name => {type, length, required, words}, checks, links: field => table}
function describe(string $base, string $table): array {
	static $known = array();
	if (isset($known[$base.$table])) return $known[$base.$table];
	$words = fn($comment) => preg_match('/\[([^\]]*)\]/', $comment, $found) ? explode('|', $found[1]) : array();
	$info = query("SELECT TABLE_COMMENT AS c FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME=?", $base, $table)[0];
	$result = array('mode' => str_replace('PERSONNAL', 'PERSONAL', $words($info['c'])[0] ?? ''), 'columns' => array(), 'checks' => array(), 'links' => array());
	foreach (query("SHOW FULL COLUMNS FROM `".$base."`.`".$table."`") as $column)
		$result['columns'][$column['Field']] = array('type' => $column['Type'], 'length' => preg_match('/char\((\d+)\)/', $column['Type'], $found) ? (int)$found[1] : 1000,
			'required' => ($column['Null'] == 'NO') && ($column['Default'] === null), 'words' => $words($column['Comment']));
	foreach (explode("\n", query("SHOW CREATE TABLE `".$base."`.`".$table."`")[0]['Create Table']) as $line)
		if (preg_match('/ CHECK (\(.*\)),?$/', $line, $found)) $result['checks'][] = $found[1];
	foreach (query("SELECT COLUMN_NAME AS field, REFERENCED_TABLE_NAME AS target FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND REFERENCED_TABLE_NAME IS NOT NULL", $base, $table) as $link)
		$result['links'][$link['field']] = $link['target'];
	return $known[$base.$table] = $result;
}

// A value that this field accepts, null if none is found
function example(string $base, string $table, string $name) {
	global $examples, $mark;
	if (isset($examples[$table.'.'.$name])) return $examples[$table.'.'.$name];
	$info = describe($base, $table);
	['type' => $type, 'length' => $length, 'words' => $words] = $info['columns'][$name];
	$unique = substr($mark.bin2hex(random_bytes(4)), 0, $length);
	$rules = array_filter($info['checks'], fn($check) => preg_match_all('/`(\w+)`/', $check, $found) && (array_unique($found[1]) == array($name)));
	preg_match_all('/\d+(?:\.\d+)?/', implode(' ', $rules), $numbers);
	$byWord = array('EMAIL' => $unique.'@example.org', 'URL' => 'https://example.org/'.$unique, 'DOMAIN' => $unique.'.example.org', 'PHONE' => '+33612345678', 'CURRENCY' => 'EUR', 'COLOR' => '#336699',
		'MULTILNG' => json_encode(array('en' => $unique)), 'DIGITS' => '12345', 'PASSWORD' => $unique.' Quiet River', 'CODE_JSON' => '{}', 'PAST' => '2001-01-01', 'FUTURE' => '2900-01-01');
	$candidates = array_values(array_intersect_key($byWord, array_flip($words)));
	if (in_array('FILE', $words))
		foreach (array('jpg', 'pdf', 'txt', 'zip', 'mp3') as $extension)
		{
			$file = bin2hex(random_bytes(16)).'.'.$extension;
			$candidates[] = in_array('MULTILNG', $words) ? json_encode(array('en' => $file)) : $file;
		}
	if (preg_match("/^enum\('((?:[^']|'')*)'/", $type, $found)) $candidates[] = str_replace("''", "'", $found[1]);
	elseif ($type == 'char(36)') $candidates[] = query("SELECT UUID() AS u")[0]['u'];
	elseif (preg_match('/^(date|time|year)/', $type)) array_push($candidates, '2026-01-31', date('Y-m-d'), '2001-01-01', '2900-01-01');
	elseif (preg_match('/int|decimal|float|double|bit/', $type)) array_push($candidates, 1, 0, 10, ...array_map(fn($number) => $number + 0, $numbers[0]));
	elseif (preg_match('/^json/', $type)) $candidates[] = '{}';
	else array_push($candidates, $unique, 'a', 'A', 'ABC', 'abc', '1', '12345', '{}');
	foreach ($candidates as $value)
	{
		if (is_string($value) && (strlen($value) > $length)) continue;
		$isRight = true;
		foreach ($rules as $rule)
			try { $isRight = $isRight && (query("SELECT ".$rule." AS r FROM (SELECT ".(is_string($value) ? "CONVERT(? USING utf8mb4)" : "?")." AS `".$name."`) AS example", $value)[0]['r'] !== 0); }
			catch (mysqli_sql_exception) { $isRight = false; }
		if ($isRight) return $value;
	}
	return null;
}

// Every field of a new record of $who. Its links point to records added for the test
function example_record(string $base, string $table, string $who, int $depth = 0): array {
	global $people;
	$info = describe($base, $table);
	$record = array();
	foreach ($info['columns'] as $name => $column)
	{
		if (in_array($name, array('uuid', 'created', 'updated', 'created_by', 'updated_by', 'published'))) continue;
		$target = $info['links'][$name] ?? '';
		if (($name == 'citizen_uuid') || ($target == 'citizens')) $value = $people[$who]['uuid'];
		elseif ($target && ($depth > 5)) $value = null;
		elseif ($target) $value = add_directly($base, $target, $who, $depth + 1);
		else $value = example($base, $table, $name);
		if (($value === null) && $column['required']) throw new Exception("no example of ".$table.".".$name." is accepted: give one in cfg/tests.json, {\"".$table.".".$name."\": ...}");
		if ($value !== null) $record[$name] = $value;
	}
	return $record;
}

// Add a record without the API. Returns its uuid
function add_directly(string $base, string $table, string $who, int $depth = 0): string {
	global $people;
	$columns = describe($base, $table)['columns'];
	$record = example_record($base, $table, $who, $depth);
	$record['uuid'] = query("SELECT UUID() AS u")[0]['u'];
	if (isset($columns['created_by'])) $record['created_by'] = $people[$who]['uuid'];
	foreach (array('created', 'published') as $name) if (!empty($columns[$name]['required'])) $record[$name] = date('Y-m-d H:i:s');
	query("INSERT INTO `".$base."`.`".$table."` (`".implode('`, `', array_keys($record))."`) VALUES (".implode(', ', array_fill(0, count($record), '?')).")", ...array_values($record));
	$GLOBALS['added'][] = array($base, $table, $record['uuid']);
	return $record['uuid'];
}

function read_directly(string $base, string $table, string $uuid): ?array { return query("SELECT * FROM `".$base."`.`".$table."` WHERE `uuid`=?", $uuid)[0] ?? null; }

// Delete everything added here, even if the tests stop in the middle. The accounts are new: what they have created comes from these tests
$added = $bases = array();
register_shutdown_function(function () {
	global $added, $bases, $people, $mysql, $mark;
	$uuids = array_column($people, 'uuid');
	if (!$uuids) return;
	$mysql->query("SET FOREIGN_KEY_CHECKS=0");
	$marks = implode(', ', array_fill(0, count($uuids), '?'));
	foreach ($added as [$base, $table, $uuid]) query("DELETE FROM `".$base."`.`".$table."` WHERE `uuid`=?", $uuid);
	foreach (array_unique(array_merge($bases, array(MYSQL_BASE))) as $base)
	{
		foreach (query("SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND COLUMN_NAME IN ('created_by', 'citizen_uuid') AND DATA_TYPE LIKE '%char'", $base) as $column)
			query("DELETE FROM `".$base."`.`".$column['t']."` WHERE `".$column['c']."` IN (".$marks.")", ...$uuids);
	}
	query("DELETE FROM `citizens` WHERE `uuid` IN (".$marks.") OR `email` LIKE ?", ...array_merge($uuids, array('%'.$mark.'@example.org'))); // a faulty API may have changed the uuid
	$mysql->query("SET FOREIGN_KEY_CHECKS=1");
});

//========================================================================
// 3. THE PEOPLE: two accounts and an administrator, who log in like everybody
//========================================================================
echo "Login\n";
foreach (array('owner', 'other', 'admin') as $who)
{
	$people[$who] = array('uuid' => query("SELECT UUID() AS u")[0]['u'], 'token' => '');
	$account = example_record(MYSQL_BASE, 'citizens', $who);
	unset($account['disabled']);
	$password = $mark.' Quiet River';
	$account = array('uuid' => $people[$who]['uuid'], 'email' => $who.$mark.'@example.org', 'passwd' => password_hash($password, PASSWORD_BCRYPT)) + $account;
	query("INSERT INTO `citizens` (`".implode('`, `', array_keys($account))."`) VALUES (".implode(', ', array_fill(0, count($account), '?')).")", ...array_values($account));
	if (($who == 'admin') && query("SHOW TABLES LIKE 'administrators'"))
	{
		$rights = array('uuid' => query("SELECT UUID() AS u")[0]['u'], 'citizen_uuid' => $people[$who]['uuid']);
		foreach (array_keys(describe(MYSQL_BASE, 'administrators')['columns']) as $name) if (str_starts_with($name, 'table_')) $rights[$name] = 4;
		query("INSERT INTO `administrators` (`".implode('`, `', array_keys($rights))."`) VALUES (".implode(', ', array_fill(0, count($rights), '?')).")", ...array_values($rights));
	}
	$answer = call('POST', $address.'/lib/login.php', '', array('email' => $account['email'], 'passwd' => $password));
	$people[$who]['token'] = $answer['json']['jwt'] ?? '';
	check("login of ".$who, $people[$who]['token'] != '', $answer);
	if (!$people[$who]['token']) stop("The site must use the same database and the same keys as this terminal.\n");
}
check("login with a wrong password", is_refused($answer = call('POST', $address.'/lib/login.php', '', array('email' => 'owner'.$mark.'@example.org', 'passwd' => 'wrong'))), $answer);

// False tokens, sent to each API below
[$header, $payload, $signature] = explode('.', $people['other']['token']);
$false = json_decode(base64url_decode($payload), true);
$false['sub'] = $people['admin']['uuid'];
$stolen = base64url_encode(json_encode($false));
$tokens = array('the token of someone else, changed' => $header.'.'.$stolen.'.'.$signature, 'a token without signature' => base64url_encode('{"typ":"JWT","alg":"none"}').'.'.$stolen.'.');
if (setting('JWT_PRIVATE_KEY')) $tokens['an expired token'] = jwt_sign(array('exp' => time() - 10) + json_decode(base64url_decode($payload), true));

//========================================================================
// 4. THE APIS: each folder with an openapi.json
//========================================================================
foreach (array_merge(glob($site.'/*/openapi.json'), glob($site.'/*/*/openapi.json')) as $documentation)
{
	$folder = dirname($documentation);
	if (!is_file($folder.'/init_api.php') || !preg_match('/define\(\s*[\'"]MYSQL_BASE[\'"]\s*,\s*[\'"](\w+)[\'"]/', file_get_contents($folder.'/init_api.php'), $found)) continue;
	$bases[] = $base = $found[1];
	$api = $address.substr($folder, strlen($site)).'/apiV1';
	$paths = json_decode(file_get_contents($documentation), true)['paths'];
	foreach (query("SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME", $base) as ['t' => $table])
	{
		$one = substr($table, 0, -1);
		$methods = array_filter(array('post', 'put', 'get', 'my', 'count', 'summary', 'delete', 'search'), fn($name) => isset($paths['/'.$name.'/'.$one]) || isset($paths['/'.$name.'/'.$one.'/{uuid}']));
		if (!$methods) continue;
		echo $base.".".$table."\n";
		try { test_table($api, $base, $table, $one, $methods); }
		catch (Exception $e) { $failures++; echo "  NOT TESTED  ".$e->getMessage()."\n"; }
	}
}

function test_table(string $api, string $base, string $table, string $one, array $methods) {
	global $people, $tokens, $mark;
	$info = describe($base, $table);
	$mode = $info['mode'];
	$has = fn(string $method) => in_array($method, $methods);
	$isAccount = $table == 'citizens';
	$secrets = array_keys(array_filter($info['columns'], fn($column) => array_intersect(array('SECRET', 'PASSWORD'), $column['words'])));
	$uuid = $isAccount ? $people['owner']['uuid'] : add_directly($base, $table, 'owner');
	$before = read_directly($base, $table, $uuid);
	$get = $api.'/get/'.$one.'/'.$uuid.'/';

	// A field that the owner can change, for the attempts to edit
	$field = '';
	foreach ($info['columns'] as $name => $column)
		if (!$field && isset($before[$name]) && preg_match('/^(varchar|text)/', $column['type']) && !array_intersect($column['words'], array('READONLY', 'PERMANENT', 'SECRET', 'PASSWORD', 'EMAIL', 'FILE')) && !isset($info['links'][$name]) && !str_ends_with($name, '_by')) $field = $name;
	$change = $field ? array('uuid' => $uuid, $field => example($base, $table, $field)) : array('uuid' => $uuid);

	// NOBODY WRITES IN THE PLACE OF SOMEONE ELSE
	$unchanged = function (string $what, array $answer) use ($base, $table, $uuid, $before) {
		check($what." must be refused", is_refused($answer), $answer);
		check($what." must change nothing", read_directly($base, $table, $uuid) == $before);
	};
	$intruders = array('' => 'a visitor', 'other' => 'another account');
	if (in_array($mode, array('READONLY', 'ADMIN'))) $intruders['owner'] = 'an account that is not an administrator';
	foreach ($intruders as $who => $title)
	{
		if ($has('put') && $field) $unchanged("edit by ".$title, call('PUT', $api.'/put/'.$one.'/', $who, array($one => json_encode($change))));
		if ($has('delete')) $unchanged("deletion by ".$title, call('DELETE', $api.'/delete/'.$one.'/'.$uuid.'/', $who));
	}
	if (!$has('delete') || ($mode == 'NODELETE')) $unchanged("deletion by the owner", call('DELETE', $api.'/delete/'.$one.'/'.$uuid.'/', 'owner'));
	if ($has('post'))
	{
		$count = fn() => query("SELECT COUNT(*) AS n FROM `".$base."`.`".$table."`")[0]['n'];
		$number = $count();
		foreach (array_diff_key($intruders, in_array($mode, array('READONLY', 'ADMIN')) ? array() : array('other' => 1)) as $who => $title)
			check("addition by ".$title." must be refused", is_refused($answer = call('POST', $api.'/post/'.$one.'/', $who, array($one => json_encode(example_record($base, $table, $who ?: 'owner'))))) , $answer);
		if (!$info['links']) check("the refused additions must add nothing", $count() == $number);
	}

	// FALSE TOKENS
	foreach ($tokens as $title => $token)
		check($title." must be refused", ($answer = call('GET', $get, '', array(), $token))['code'] == 401, $answer);

	// WHAT EACH ONE READS
	$readers = array('' => 'a visitor', 'other' => 'another account', 'owner' => 'the owner', 'admin' => 'the administrator');
	$read = function () use ($get, $readers, $has) { $answers = array(); if ($has('get')) foreach ($readers as $who => $title) $answers[$who] = call('GET', $get, $who); return $answers; };
	if (array_key_exists('published', $before)) query("UPDATE `".$base."`.`".$table."` SET `published`=NULL WHERE `uuid`=?", $uuid);
	$answers = $read();
	if ($answers && (($mode == 'ADMIN') || (($mode == 'PUBLISHED') && array_key_exists('published', $before))))
		foreach (array('', 'other') as $who) check(($mode == 'ADMIN' ? "reading" : "reading before its publication")." by ".$readers[$who]." must be refused", !find_record($answers[$who]['json'], $uuid), $answers[$who]);
	if (array_key_exists('published', $before)) { query("UPDATE `".$base."`.`".$table."` SET `published`=NOW() WHERE `uuid`=?", $uuid); $answers += array('' => array()); $answers = $answers ? $read() : $answers; }
	foreach (($mode == 'ADMIN') ? array('admin') : array('owner', 'admin') as $who) if ($has('get') && !find_record($answers[$who]['json'], $uuid)) note("reading by ".$readers[$who], $answers[$who]);
	if ($has('get') && ($mode == 'PERSONAL'))
		foreach (array('', 'other') as $who)
			foreach (find_record($answers[$who]['json'], $uuid) ?? array() as $name => $value)
				if (isset($info['columns'][$name]) && ($name != 'uuid') && ($value !== null)) check($name." is not PUBLIC and must not be shown to ".$readers[$who], in_array('PUBLIC', $info['columns'][$name]['words']) || in_array($name, array('created', 'updated')), $answers[$who]);

	if ($has('search') && ($mode == 'PERSONAL'))
		foreach ($info['columns'] as $name => $column)
			if (isset($before[$name]) && ($name != 'uuid') && !in_array('PUBLIC', $column['words']))
				foreach (array('', 'other') as $who)
					check("searching a private ".$name." must find nothing for ".$readers[$who], !find_record(($answer = call('GET', $api.'/search/'.$one.'/?'.http_build_query(array($name => $before[$name])), $who))['json'], $uuid), $answer);

	// SECRETS, and errors of the server, in every answer that reads
	$all = array_values($answers);
	foreach (array_keys($readers) as $who)
		foreach (array('my', 'count', 'summary') as $method) if ($has($method)) $all[] = call('GET', $api.'/'.$method.'/'.$one.'/', $who);
	if ($has('search') && $field)
		foreach (array_keys($readers) as $who) $all[] = call('GET', $api.'/search/'.$one.'/?'.http_build_query(array($field => $before[$field])), $who);
	foreach ($all as $answer)
	{
		check("an answer must be JSON, without an error of the server", is_array($answer['json']) && ($answer['code'] < 500) && ($answer['code'] > 0), $answer);
		foreach ($secrets as $name)
			if (($found = find_record($answer['json'], $uuid)) || (strlen((string)$before[$name]) > 20)) check($name." is secret", !isset($found[$name]) && !((strlen((string)$before[$name]) > 20) && str_contains($answer['text'], $before[$name])), $answer);
	}

	// SQL SLIPPED IN A VALUE OR IN A NAME
	if ($has('search') && $field)
	{
		$answer = call('GET', $api.'/search/'.$one.'/?'.http_build_query(array($field => $mark."x' OR '1'='1")), 'admin');
		check("SQL in a searched value must find nothing", ($answer['code'] < 500) && !find_record($answer['json'], $uuid), $answer);
		// An unknown name is ignored: the other criterion, which finds nothing, must still count
		$answer = call('GET', $api.'/search/'.$one.'/?'.http_build_query(array($field => $mark.'x')).'&'.rawurlencode('uuid`=`uuid` OR `uuid').'=1', 'admin');
		check("SQL in the name of a searched field must find nothing", ($answer['code'] < 500) && !find_record($answer['json'], $uuid), $answer);
	}
	if ($has('put')) check("SQL in the name of a field must be refused", is_refused($answer = call('PUT', $api.'/put/'.$one.'/', 'admin', array($one => json_encode(array('uuid' => $uuid, 'uuid`=`uuid' => 'x'))))), $answer);

	// WRONG VALUES, sent by the administrator, who has all the rights
	if ($has('put'))
		foreach ($info['columns'] as $name => $column)
		{
			$wrong = preg_match('/^enum|int|decimal|^date/', $column['type']) ? 'not this' : (preg_match('/char\(/', $column['type']) ? str_repeat('x', $column['length'] + 1) : null);
			if (($wrong === null) || ($column['type'] == 'tinyint(1)') || in_array($name, array('uuid', 'created', 'updated', 'created_by', 'updated_by')) || in_array('PASSWORD', $column['words'])) continue;
			$answer = call('PUT', $api.'/put/'.$one.'/', 'admin', array($one => json_encode(array('uuid' => $uuid, $name => $wrong))));
			check("a wrong value in ".$name." must be refused", is_refused($answer) && ((read_directly($base, $table, $uuid)[$name] ?? null) != $wrong), $answer);
		}

	// WHAT THE RIGHTS ALLOW: add, edit, delete one's own record
	$writer = in_array($mode, array('READONLY', 'ADMIN')) ? 'admin' : 'owner';
	if ($has('post') && !$isAccount && ($table != 'administrators'))
	{
		$record = example_record($base, $table, $writer);
		$answer = call('POST', $api.'/post/'.$one.'/', $writer, array($one => json_encode($record)));
		if ($answer['code'] != 200) note("addition by ".$writer, $answer);
		else
		{
			if (isset($info['columns']['citizen_uuid']))
			{
				$stolen = array('citizen_uuid' => $people['other']['uuid']) + example_record($base, $table, 'owner');
				$answer = call('POST', $api.'/post/'.$one.'/', 'owner', array($one => json_encode($stolen)));
				if ($mode != 'READONLY') check("an addition in the name of someone else must not be theirs", !query("SELECT `uuid` FROM `".$base."`.`".$table."` WHERE `citizen_uuid`=?", $people['other']['uuid']), $answer);
			}
			$missing = array_keys(array_filter($info['columns'], fn($column) => $column['required'] && !array_intersect($column['words'], array('PASSWORD'))));
			foreach (array_diff($missing, array('uuid', 'created', 'created_by', 'citizen_uuid', 'published')) as $name)
				check("an addition without ".$name." must be refused", is_refused($answer = call('POST', $api.'/post/'.$one.'/', $writer, array($one => json_encode(array_diff_key($record, array($name => 1)))))), $answer);
		}
	}
	if ($has('put') && $field)
	{
		$answer = call('PUT', $api.'/put/'.$one.'/', $writer, array($one => json_encode($change)));
		if ($answer['code'] != 200) note("edit by ".$writer, $answer);
		else check("an accepted edit must be written", (read_directly($base, $table, $uuid)[$field] ?? null) == $change[$field], $answer);
	}
	if ($has('delete') && !$isAccount && ($mode != 'NODELETE'))
	{
		$answer = call('DELETE', $api.'/delete/'.$one.'/'.$uuid.'/', $writer);
		if ($answer['code'] != 200) note("deletion by ".$writer, $answer);
		else check("an accepted deletion must delete", read_directly($base, $table, $uuid) === null, $answer);
	}
}

echo "\n".$successes." checks passed, ".$failures." failed".($notes ? ", ".$notes." notes" : '').".\n";
if ($failures) echo "If one of your code blocks allows it on purpose, a failure can be normal: read it, then decide.\n";
if ($notes) echo "A note is something the rights of the table allow but that the API refuses, because of a code block or a setting. Check that you want it.\n";
if (!$bases) echo "No API found: a folder with openapi.json and init_api.php.\n";
exit($failures || !$bases ? 1 : 0);
