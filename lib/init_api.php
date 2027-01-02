<?php
// SHARED FUNCTIONS OF THE APIS WRITTEN BY JSMAKEAPI
// Each API folder has a small init_api.php that gives the name of its database (MYSQL_BASE), then includes this file.
// 1. Settings   2. Answering   3. Checking   4. Reading and writing in MySQL   5. Login tokens   6. At the start of each call

//========================================================================
// 1. SETTINGS: environment variables, never a password in this file
//========================================================================
// With Apache, in the configuration of the site: SetEnv MYSQL_PASSWD ...
function setting(string $name, string $default = ''): string {
	$value = getenv($name);
	return ($value === false) ? $default : $value;
}
define('IS_TEST', setting('API_ENV') === 'test'); // in test, errors are detailed in the answer. Without this setting: production
define('QUOTA_ACCOUNT', (float)setting('QUOTA_ACCOUNT', '60')); // seconds of processing per hour for an account
define('QUOTA_VISITOR', (float)setting('QUOTA_VISITOR', '60')); // the same per IP address, for visitors without an account
define('REFUSAL_PAUSE', (float)setting('REFUSAL_PAUSE', '100')); // milliseconds to wait before answering a 40x error

ini_set('display_errors', IS_TEST ? '1' : '0');
ini_set('log_errors', '1');
ini_set('zend.exception_ignore_args', '1'); // the values received by the functions are never written in a log: they may be private
mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);

$_START = microtime(true);
$_SQL_COUNT = 0;
$_JSON = array(); // the answer
$_CITIZEN = array(); // the logged-in account, empty for a visitor
$_ADMINISTRATOR = array(); // its rights: 'table_outings' => 1 read, 2 add, 3 edit, 4 delete

//========================================================================
// 2. ANSWERING
//========================================================================
// Send the answer and stop. $error is a short identifier, to translate in the page
function http_reply(int $code, string $error = '') {
	global $mysqli, $_JSON, $_CITIZEN, $_START, $_SQL_COUNT;
	if (($code >= 400) && isset($mysqli)) $mysqli->rollback(); // a refusal cancels what was started, see signup.php
	// A refusal costs time: trying passwords or uuids at random quickly uses up the quota
	if (($code >= 400) && ($code < 500) && ($code != 429)) usleep((int)(REFUSAL_PAUSE * 1000));
	if ($code >= 500) error_log("API ".MYSQL_BASE." : ".$error);

	$_JSON['http_response_code'] = $code;
	if ($error !== '') $_JSON['error'] = (($code >= 500) && !IS_TEST) ? 'internal_error' : $error; // the details stay on the server
	$_JSON['exectime'] = microtime(true) - $_START;
	http_response_code($code);

	// Record the call: its duration is used by the quota
	if (isset($mysqli))
		try {
			$log = $mysqli->prepare("INSERT INTO `logs` (`http_code`, `ip`, `exec_time`, `sql_count`, `citizen_uuid`, `api_action`, `error`, `created`) VALUES (?, ?, ?, ?, ?, ?, ?, NOW())");
			$log->execute(array($code, client_ip(), $_JSON['exectime'], $_SQL_COUNT, $_CITIZEN['uuid'] ?? '',
				mb_substr($_SERVER['REQUEST_METHOD']." ".strtok($_SERVER['REQUEST_URI'], '?'), 0, 250), mb_substr($error, 0, 250)));
		} catch (Exception $e) { error_log("API ".MYSQL_BASE." : ".$e->getMessage()); }
	die(json_encode($_JSON, JSON_PRETTY_PRINT));
}

// Are these the HTTP method and parameter expected?
function http_method(string $method, string $param): bool {
	global $_PUT, $_DELETE;
	$sent = array('GET' => $_GET, 'POST' => $_POST, 'PUT' => $_PUT, 'DELETE' => $_DELETE);
	return ($_SERVER['REQUEST_METHOD'] === $method) && isset($sent[$method][$param]);
}

// Address of the client. In IPv6 a subscriber has billions of addresses: keep only the start, shared by their network (/64)
function client_ip(): string {
	$ip = $_SERVER['REMOTE_ADDR'];
	if (!str_contains($ip, ':') || ($ip == '::1')) return $ip;
	$bytes = inet_pton($ip);
	if (str_starts_with($ip, '::ffff:')) return inet_ntop(substr($bytes, 12)); // IPv4 written in IPv6
	return inet_ntop(substr($bytes, 0, 8).str_repeat("\0", 8));
}

// Same processing time for everyone, over the last hour
function check_quota(string $citizen_uuid) {
	global $_JSON;
	$who = $citizen_uuid ? "`citizen_uuid`=?" : "`citizen_uuid`='' AND `ip`=?";
	$used = (float)mysqli_fetch_row(sql_prepared("SELECT SUM(`exec_time`) FROM `logs` WHERE ".$who." AND `created` > NOW() - INTERVAL 1 HOUR", $citizen_uuid ?: client_ip()))[0];
	$limit = $citizen_uuid ? QUOTA_ACCOUNT : QUOTA_VISITOR;
	$_JSON['quota'] = array('used' => $used, 'limit' => $limit);
	if ($used >= $limit) http_reply(429, 'quota_exceeded');
}

//========================================================================
// 3. CHECKING: each function returns the value if it is right, otherwise false (null for is_boolean and is_json)
//========================================================================
function is_uuid($value) { return (is_string($value) && preg_match('/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}\z/i', $value)) ? $value : false; }
function is_decimal($value) { return is_numeric($value) ? $value : false; }
function is_boolean($value) { return is_scalar($value) ? filter_var($value, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE) : null; }
function is_json($value) { return is_string($value) ? json_decode($value, true, 64) : null; }
function is_date($value) { return is_real_date($value, 'Y-m-d'); }
function is_datetime($value) { return is_real_date($value, 'Y-m-d H:i:s'); }
function is_real_date($value, string $format) { // also refuses February 31
	$date = is_string($value) ? DateTime::createFromFormat($format, $value) : false;
	return ($date && ($date->format($format) === $value)) ? $value : false;
}
// A date in the past or in the future, today included. The page writes the time of its visitor, up to 14 hours ahead of UTC and 12 behind: the page checks more precisely
function is_past(string $value): bool { return $value <= gmdate((strlen($value) == 10) ? 'Y-m-d' : 'Y-m-d H:i:s', time() + 14 * 3600); }
function is_future(string $value): bool { return $value >= gmdate((strlen($value) == 10) ? 'Y-m-d' : 'Y-m-d H:i:s', time() - 12 * 3600); }
// Does the record pointed to exist? $reference = table.field or database.table.field, written by the generator
function is_reference(string $reference, $value): bool {
	$path = explode('.', $reference);
	$field = array_pop($path);
	return mysqli_num_rows(sql_prepared("SELECT 1 FROM `".implode("`.`", $path)."` WHERE `".$field."`=? LIMIT 1", $value)) == 1;
}

//========================================================================
// 4. READING AND WRITING IN MYSQL
//========================================================================
// All the queries go through here. The values are sent apart (?), never pasted into the SQL text
// Returns the rows found for a SELECT, otherwise the number of records affected
function sql_prepared(string $statement, ...$values) {
	global $mysqli, $_SQL_COUNT;
	$_SQL_COUNT++;
	try {
		$query = $mysqli->prepare($statement);
		$query->execute(array_map(fn($value) => is_bool($value) ? (int)$value : $value, $values));
		return $query->get_result() ?: $query->affected_rows;
	}
	catch (mysqli_sql_exception $e) {
		// Refusals by MySQL caused by the request itself: duplicate record, missing field, text too long, or record still used by another
		if ($e->getCode() == 1062) http_reply(400, 'already_exists');
		if ($e->getCode() == 1364) http_reply(400, 'field_required');
		if ($e->getCode() == 1406) http_reply(400, 'value_too_long');
		if (in_array($e->getCode(), array(1264, 1292, 1366))) http_reply(400, 'invalid_value'); // number too large, impossible date...
		if (in_array($e->getCode(), array(3819, 4025))) http_reply(400, 'value_refused'); // MySQL or MariaDB: CHECK constraint that the API does not know how to read
		if ($e->getCode() == 1451) http_reply(400, 'still_used_by_another_record');
		if (IS_TEST) throw $e;
		// The message of MySQL may quote a private text. Online, the logs only keep its number and the query, where each value is a ?
		throw new Exception('MySQL error '.$e->getCode().' in '.$statement);
	}
}

// Columns of a table: name => type
function sql_columns(string $table): array {
	return array_column(mysqli_fetch_all(sql_prepared("SHOW COLUMNS FROM `".$table."`"), MYSQLI_ASSOC), 'Type', 'Field');
}

// Columns marked [SECRET] or [PASSWORD] in their comment
function sql_secrets(string $table): array {
	$columns = mysqli_fetch_all(sql_prepared("SHOW FULL COLUMNS FROM `".$table."`"), MYSQLI_ASSOC);
	return array_column(array_filter($columns, fn($column) => preg_match('/^[^\[\]]*\[[A-Z_|]*(SECRET|PASSWORD)/', $column['Comment'])), 'Field');
}

// Keep only columns that exist and that the client is allowed to fill.
// The field names come from the browser and are written in the query: without this check, SQL could be slipped in
function sql_fields(string $table, array $record): array {
	unset($record['uuid'], $record['created'], $record['created_by'], $record['updated'], $record['updated_by']); // filled in here
	$columns = sql_columns($table);
	foreach (array_keys($record) as $field)
		if (!isset($columns[$field])) http_reply(400, 'unknown_field');
	return $record;
}

// CHECK A PASSWORD chosen by someone. $name = the start of the error, outings_code for example
// Length protects better than capitals and symbols: a short sentence is easy to remember and hard to guess
const PASSWORD_MIN = 12; // characters. The page checks it too: see lib/common.js
const PASSWORD_MAX = 72; // bytes: bcrypt ignores the rest
function check_password(mixed $password, string $name) {
	if (!is_string($password)) http_reply(400, $name.'_format');
	if (mb_strlen($password) < PASSWORD_MIN) http_reply(400, $name.'_too_short');
	if (strlen($password) > PASSWORD_MAX) http_reply(400, $name.'_too_long');
	if (count(array_unique(mb_str_split($password))) < 5) http_reply(400, $name.'_too_simple'); // aaaaaaaaaaaa
}

// MAKE A STRONG PASSWORD: 20 characters at random, without l, o, 0 and 1, which look alike. k7mfa-x2r9c-hq4tb-w8ezn
function new_password(): string {
	$letters = 'abcdefghijkmnpqrstuvwxyz23456789';
	$password = '';
	for ($i = 0; $i < 20; $i++) $password .= $letters[random_int(0, 31)];
	return implode('-', str_split($password, 5));
}

// Add a record. Returns its uuid
function sql_insert_prepared(string $table, array $record): string {
	global $_CITIZEN;
	$record = sql_fields($table, $record);
	$uuid = mysqli_fetch_row(sql_prepared("SELECT UUID()"))[0];
	$record = array('uuid' => $uuid, 'created_by' => $_CITIZEN['uuid'] ?? null) + $record;
	sql_prepared("INSERT INTO `".$table."` (`".implode("`, `", array_keys($record))."`, `created`) VALUES (".str_repeat("?, ", count($record))."NOW())", ...array_values($record));
	return $uuid;
}

// Edit a record. Only the fields that change are written, and the old value is kept in datalogs
function sql_update_prepared(string $table, string $uuid, array $record) {
	global $_CITIZEN;
	$old = mysqli_fetch_assoc(sql_prepared("SELECT * FROM `".$table."` WHERE `uuid`=?", $uuid));
	if (!$old) http_reply(400, $table.'_uuid_not_found');
	$changes = array_filter(sql_fields($table, $record), fn($value, $field) => ($old[$field] === null) || ($value === null) ? $old[$field] !== $value : $old[$field] != $value, ARRAY_FILTER_USE_BOTH);
	if (!$changes) return 0;
	$secrets = sql_secrets($table);
	foreach ($changes as $field => $value)
		if (($field != 'passwd') && !in_array($field, $secrets)) // a secret must not be copied into the history
			sql_prepared("INSERT INTO `datalogs` (`uuid`, `table_field`, `content_uuid`, `difference`, `created`, `created_by`) VALUES (UUID(), ?, ?, ?, NOW(), ?)",
				$table.".".$field, $uuid, json_encode(array('old' => $old[$field], 'new' => $value)), $_CITIZEN['uuid'] ?? null);
	return sql_prepared("UPDATE `".$table."` SET `".implode("`=?, `", array_keys($changes))."`=?, `updated`=NOW(), `updated_by`=? WHERE `uuid`=?",
		...array_values($changes), ...array($_CITIZEN['uuid'] ?? null, $uuid));
}

// Search records. Exact values first; if nothing matches, search inside the texts
// $publics: fields everyone sees (null = all), $secrets: fields never sent back, $owners: fields that name the owner
// $visible: SQL condition to meet to see the records of others
// $listable: true if the whole table can be browsed, page by page (_page, _limit up to 100, _order = field or -field).
//   Otherwise a criterion is required and the search stops at 10 records, so that nobody copies personal data
function sql_search_prepared(string $table, array $sent, ?array $publics, array $secrets, array $owners, bool $is_admin, string $visible = '', bool $listable = false): array {
	global $_CITIZEN, $_JSON;
	$me = $_CITIZEN['uuid'] ?? '';
	$listable = $listable || $is_admin;
	if (!$listable && array_intersect_key($sent, array('_page' => 1, '_limit' => 1, '_order' => 1))) http_reply(400, 'paging_not_allowed');
	$page = filter_var($sent['_page'] ?? 1, FILTER_VALIDATE_INT, array('options' => array('min_range' => 1, 'max_range' => 1000000)));
	$limit = filter_var($sent['_limit'] ?? 10, FILTER_VALIDATE_INT, array('options' => array('min_range' => 1, 'max_range' => 100)));
	if (!$page || !$limit) http_reply(400, 'invalid_page_or_limit');

	// The criteria: ?field=value, or ?filter[field]=value
	$columns = sql_columns($table);
	$criteria = array_intersect_key((isset($sent['filter']) && is_array($sent['filter'])) ? $sent['filter'] : $sent, $columns);
	if (!$criteria && !$listable) http_reply(400, 'search_criteria_missing');
	$exact = array("TRUE");
	$similar = array("TRUE");
	$similar_values = array();
	$private = false;
	foreach ($criteria as $field => $value)
	{
		if (!is_string($value)) http_reply(400, 'invalid_search_value');
		if (in_array($field, $secrets)) http_reply(400, $table.'_'.$field.'_is_secret');
		// A criterion on a private field only searches one's own records, otherwise the value could be guessed for others
		if (!$is_admin && ($publics !== null) && !in_array($field, $publics)) $private = true;
		$is_text = (mb_strlen($value) > 4) && preg_match('/^(varchar|tinytext|text|mediumtext|longtext)/', $columns[$field]);
		$exact[] = "`".$field."`=?";
		$similar[] = $is_text ? "LOWER(`".$field."`) LIKE ?" : "`".$field."`=?";
		$similar_values[] = $is_text ? "%".addcslashes(mb_strtolower($value), '%_\\')."%" : $value;
	}

	// Only the records one is allowed to find
	$scope = '';
	$mine = array();
	if (!$is_admin && ($private || $visible))
	{
		if ($owners && $me) $mine = array_fill(0, count($owners), $me);
		$own = $mine ? "`".implode("`=? OR `", $owners)."`=?" : "FALSE";
		$scope = $private ? " AND (".$own.")" : " AND ((".$visible.") OR ".$own.")";
	}

	// The order asked for, on a field one is allowed to read. The uuid breaks ties: a record never changes page
	$readable = array_diff(($is_admin || ($publics === null)) ? array_keys($columns) : $publics, $secrets);
	$order = $sent['_order'] ?? (in_array('created', $readable) ? '-created' : 'uuid');
	if (!is_string($order) || !in_array(ltrim($order, '-'), $readable, true)) http_reply(400, 'invalid_order');
	$sort = " ORDER BY `".ltrim($order, '-')."`".(str_starts_with($order, '-') ? " DESC" : "").", `uuid` LIMIT ".(($page - 1) * $limit).", ".$limit;

	foreach (array(array($exact, array_values($criteria)), array($similar, $similar_values)) as list($conditions, $values))
	{
		$where = " FROM `".$table."` WHERE ".implode(" AND ", $conditions).$scope;
		$total = (int)mysqli_fetch_row(sql_prepared("SELECT COUNT(*)".$where, ...$values, ...$mine))[0];
		if ($total) break;
	}
	if ($listable) $_JSON += array('total' => $total, 'page' => $page, 'limit' => $limit);
	$rows = mysqli_fetch_all(sql_prepared("SELECT *".$where.$sort, ...$values, ...$mine), MYSQLI_ASSOC);
	return array_map(fn($row) => readable_fields($row, $publics, $secrets, $owners, $is_admin), $rows);
}

// Keep only the fields of a record that one is allowed to read
function readable_fields(array $row, ?array $publics, array $secrets, array $owners, bool $is_admin): array {
	global $_CITIZEN;
	$is_owner = false;
	foreach ($owners as $owner)
		if (isset($_CITIZEN['uuid']) && ($row[$owner] === $_CITIZEN['uuid'])) $is_owner = true;
	if (!$is_admin && !$is_owner && ($publics !== null)) $row = array_intersect_key($row, array_flip($publics));
	return array_diff_key($row, array_flip($secrets));
}

//========================================================================
// 5. LOGIN TOKENS (JWT) SIGNED WITH ED25519
//========================================================================
// A token = header.content.signature. The private key makes it (login.php, passkey.php), the public key checks it (all the APIs).
// The content is signed but not encrypted: anyone can read it, put nothing confidential in it.
// JWT_PUBLIC_KEYS accepts several keys separated by a comma: keep the old one for a few days when changing it.
function base64url_encode(string $data): string { return rtrim(strtr(base64_encode($data), '+/', '-_'), '='); }
function base64url_decode(string $text): string { return (string)base64_decode(strtr($text, '-_', '+/'), true); }

function jwt_sign(array $payload): string {
	$key = (string)base64_decode(setting('JWT_PRIVATE_KEY'), true);
	if (strlen($key) != SODIUM_CRYPTO_SIGN_SECRETKEYBYTES) throw new Exception('JWT_PRIVATE_KEY is missing: see lib/setup.php');
	$text = base64url_encode(json_encode(array('typ' => 'JWT', 'alg' => 'EdDSA'))).".".base64url_encode(json_encode($payload, JSON_THROW_ON_ERROR));
	return $text.".".base64url_encode(sodium_crypto_sign_detached($text, $key));
}

// Log an account in, once its password or its passkey has been checked: answer with a token that lasts one day
// The administrator rights come from the administrators table, if it exists: one table_xxx field per table
function open_session(string $uuid, string $username) {
	global $_CITIZEN, $_JSON;
	$rights = array();
	if (mysqli_num_rows(sql_prepared("SHOW TABLES LIKE 'administrators'")))
		foreach (mysqli_fetch_assoc(sql_prepared("SELECT * FROM `administrators` WHERE `citizen_uuid`=?", $uuid)) ?? array() as $field => $level)
			if (str_starts_with($field, 'table_') && $level) $rights[$field] = (int)$level;
	$_CITIZEN = array('uuid' => $uuid);
	$_JSON['jwt'] = jwt_sign(array('sub' => $uuid, 'username' => $username, 'iat' => time(), 'exp' => time() + 86400, 'roles' => array('administrator' => $rights)));
	http_reply(200);
}

// Returns the content of the token, or null if it is false or expired
function jwt_verify(string $jwt): ?array {
	$parts = explode('.', $jwt);
	if (count($parts) != 3) return null;
	$header = json_decode(base64url_decode($parts[0]), true);
	$signature = base64url_decode($parts[2]);
	// The algorithm is imposed, the token does not choose it
	if ((($header['alg'] ?? '') !== 'EdDSA') || (strlen($signature) != SODIUM_CRYPTO_SIGN_BYTES)) return null;
	foreach (explode(',', setting('JWT_PUBLIC_KEYS')) as $key)
	{
		$key = (string)base64_decode(trim($key), true);
		if (strlen($key) != SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES) continue;
		if (!sodium_crypto_sign_verify_detached($signature, $parts[0].".".$parts[1], $key)) continue;
		$payload = json_decode(base64url_decode($parts[1]), true);
		return (is_array($payload) && is_int($payload['exp'] ?? null) && ($payload['exp'] > time())) ? $payload : null;
	}
	return null;
}

//========================================================================
// 6. AT THE START OF EACH CALL
//========================================================================
if (PHP_SAPI == 'cli') return; // setup.php only needs the functions

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
// Pages from another host name allowed to call the API: API_ORIGINS="https://www.example.org,https://app.example.org"
header('Vary: Origin');
if (in_array($_SERVER['HTTP_ORIGIN'] ?? '', array_filter(explode(',', setting('API_ORIGINS'))), true))
{
	header('Access-Control-Allow-Origin: '.$_SERVER['HTTP_ORIGIN']);
	header('Access-Control-Allow-Methods: GET, PUT, POST, DELETE');
	header('Access-Control-Allow-Headers: Content-Type, Authorization');
}
if ($_SERVER['REQUEST_METHOD'] == 'OPTIONS') { http_response_code(204); exit; } // preliminary question of the browser

try {
	$mysqli = new mysqli(setting('MYSQL_HOST', 'localhost'), setting('MYSQL_LOGIN', 'root'), setting('MYSQL_PASSWD'), MYSQL_BASE);
	$mysqli->set_charset('utf8mb4');
} catch (Exception $e) { unset($mysqli); http_reply(500, $e->getMessage()); }

// PHP does not read the content of a PUT or DELETE by itself
$_PUT = array();
$_DELETE = array();
if ($_SERVER['REQUEST_METHOD'] == 'PUT') parse_str(file_get_contents('php://input'), $_PUT);
if ($_SERVER['REQUEST_METHOD'] == 'DELETE')
{
	parse_str(file_get_contents('php://input'), $_DELETE);
	$_DELETE += array_diff_key($_GET, array('_method' => 1)); // the uuid is in the address: /apiV1/delete/outing/uuid/
}

// Who is calling?
// Apache removes the Authorization header from $_SERVER: read it in the full list of headers, whatever the case
$headers = array_change_key_case(getallheaders(), CASE_LOWER);
$token = trim(preg_replace('/^Bearer\s*/i', '', $headers['authorization'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? ''));
if ($token !== '')
{
	$payload = jwt_verify($token);
	if (!$payload || !is_uuid($payload['sub'] ?? '')) { check_quota(''); http_reply(401, 'invalid_token_login_again'); }
	$_CITIZEN = array('uuid' => $payload['sub'], 'username' => $payload['username'] ?? '');
	$_ADMINISTRATOR = $payload['roles']['administrator'] ?? array();
}
check_quota($_CITIZEN['uuid'] ?? '');

// An administrator is about to delete a record: show the ones that depend on it
if (($_SERVER['REQUEST_METHOD'] === 'GET') && isset($_GET['_linked']))
	try {
		include_once(__DIR__.'/linked.php');
		show_linked_records($_GET['_linked'], $_GET['uuid'] ?? '');
	} catch (Throwable $e) { http_reply(500, "L".$e->getLine().":".$e); }
