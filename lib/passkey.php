<?php
// LOG IN WITH A PASSKEY (Touch ID, Face ID, Windows Hello, code of the phone, security key), without a password
// The device makes a pair of keys. The private key never leaves it, this database only keeps the public key: stealing the database gives no access.
// Each time, the device signs a random text, the challenge. The signature also covers the address of the page, so a fake site cannot use it elsewhere.
//   1. POST challenge=login            gives a challenge to a visitor
//      POST login={...}                checks the signature, and returns a token like login.php
//   2. POST challenge=add              gives a challenge to a logged-in account
//      POST passkey={...}              adds the key to this account
//   3. GET                             lists the keys of the account
//      DELETE passkey=uuid             removes one
// Setting: PASSKEY_ORIGINS, the address of the site, for example https://www.example.org. Browsers ask for https, except on http://localhost
// The pages call loginWithPasskey() and showPasskeys(), in common.js. The standard: https://www.w3.org/TR/webauthn-3/
define('MYSQL_BASE', getenv('ACCOUNTS_BASE') ?: 'club');
include_once(__DIR__.'/init_api.php');

const CHALLENGE_MINUTES = 5; // how long a challenge lasts
const LOGIN_MINUTES = 10; // to add a key, one must have logged in since less than this: a token stolen later cannot add one
const PASSKEYS_MAX = 20; // per account

// The address comes from the settings, never from the browser: otherwise a fake site could give its own.
// The keys are tied to the host name of the first one: they also work on its subdomains, if they are in the list
$origins = array_filter(array_map(fn($origin) => rtrim(trim($origin), '/'), explode(',', setting('PASSKEY_ORIGINS'))));
$domain = $origins ? (string)parse_url(reset($origins), PHP_URL_HOST) : '';

// Write a new challenge. $citizen_uuid is empty for a visitor who logs in
function new_challenge(string $citizen_uuid): string {
	$challenge = base64url_encode(random_bytes(32));
	sql_prepared("DELETE FROM `passkey_challenges` WHERE `expires`<=NOW()");
	sql_prepared("INSERT INTO `passkey_challenges` (`challenge_hash`, `citizen_uuid`, `expires`) VALUES (?, ?, NOW() + INTERVAL ".CHALLENGE_MINUTES." MINUTE)", hash('sha256', $challenge), $citizen_uuid);
	return $challenge;
}

// Read what the page sent: JSON where each field is written in base64url
function read_answer(string $param, array $fields): array {
	$answer = is_json($_POST[$param]);
	foreach ($fields as $field) if (!is_string($answer[$field] ?? null)) http_reply(400, 'invalid_passkey');
	return array_map('base64url_decode', array_intersect_key($answer, array_flip($fields)));
}

// The checks common to adding a key and logging in. $type = webauthn.create or webauthn.get
function check_answer(array $answer, string $type, string $citizen_uuid) {
	global $origins, $domain;
	$client = json_decode($answer['client_data'], true);
	// A challenge works only once, even if what follows is refused: an answer that was intercepted cannot be sent again
	$challenge = is_string($client['challenge'] ?? null) ? $client['challenge'] : '';
	if (sql_prepared("DELETE FROM `passkey_challenges` WHERE `challenge_hash`=? AND `citizen_uuid`=? AND `expires`>NOW()", hash('sha256', $challenge), $citizen_uuid) != 1) http_reply(401, 'wrong_passkey');
	if ((($client['type'] ?? '') !== $type) || !in_array($client['origin'] ?? '', $origins, true) || !empty($client['crossOrigin'])) http_reply(401, 'wrong_passkey');
	// What the device says: fingerprint of the site (32 bytes), flags (1), counter (4)
	$device = $answer['device_data'];
	if ((strlen($device) < 37) || !hash_equals(hash('sha256', $domain, true), substr($device, 0, 32))) http_reply(401, 'wrong_passkey');
	// Flag 1: someone touched the device. Flag 4: the device recognized its owner, by finger, face or code
	if ((ord($device[32]) & 5) != 5) http_reply(401, 'wrong_passkey');
}
function sign_count(string $device): int { return unpack('N', $device, 33)[1]; }

// The public key, if it is of a kind that we ask for: ES256 (curve P-256) or RS256 (RSA, 2048 bits or more)
function read_key(string $key) {
	$key = openssl_pkey_get_public("-----BEGIN PUBLIC KEY-----\n".chunk_split(base64_encode($key), 64)."-----END PUBLIC KEY-----\n");
	$details = $key ? openssl_pkey_get_details($key) : array();
	$right = (($details['ec']['curve_name'] ?? '') === 'prime256v1') || ((($details['type'] ?? -1) === OPENSSL_KEYTYPE_RSA) && ($details['bits'] >= 2048));
	return $right ? $key : null;
}

try {
	if (!$domain) http_reply(400, 'passkeys_not_ready');
	$_JSON['domain'] = $domain;
	$citizen_uuid = $_CITIZEN['uuid'] ?? '';

	//========================================================================
	// 1. LOG IN. No e-mail is asked: the key says whose it is. Every refusal gives the same answer
	//========================================================================
	if (http_method('POST', 'challenge') && ($_POST['challenge'] === 'login'))
	{
		$_JSON['challenge'] = new_challenge('');
		http_reply(200);
	}
	if (http_method('POST', 'login'))
	{
		$answer = read_answer('login', array('id', 'client_data', 'device_data', 'signature', 'account'));
		check_answer($answer, 'webauthn.get', '');
		$passkey = mysqli_fetch_assoc(sql_prepared("SELECT p.`uuid`, p.`citizen_uuid`, p.`public_key`, p.`sign_count`, c.`username` FROM `passkeys` p JOIN `citizens` c ON c.`uuid`=p.`citizen_uuid` "
			."WHERE p.`credential_hash`=? AND c.`disabled` IS NULL", hash('sha256', $answer['id'])));
		if (!$passkey || ($passkey['citizen_uuid'] !== $answer['account'])) http_reply(401, 'wrong_passkey');
		$signed = $answer['device_data'].hash('sha256', $answer['client_data'], true);
		if (openssl_verify($signed, $answer['signature'], read_key(base64_decode($passkey['public_key'])), OPENSSL_ALGO_SHA256) !== 1) http_reply(401, 'wrong_passkey');
		// Some devices count their signatures: a count that does not go up shows a copied key. The others always say 0
		$count = sign_count($answer['device_data']);
		if (($count || $passkey['sign_count']) && ($count <= $passkey['sign_count'])) http_reply(401, 'wrong_passkey');

		sql_prepared("UPDATE `passkeys` SET `sign_count`=?, `used`=NOW() WHERE `uuid`=?", $count, $passkey['uuid']);
		open_session($passkey['citizen_uuid'], $passkey['username']);
	}

	//========================================================================
	// 2. ADD A KEY TO ONE'S ACCOUNT
	//========================================================================
	if (!$citizen_uuid) http_reply(401, 'login_required');
	if (http_method('POST', 'challenge') || http_method('POST', 'passkey'))
	{
		if (($payload['iat'] ?? 0) < time() - LOGIN_MINUTES * 60) http_reply(401, 'login_too_old');
		if (!mysqli_num_rows(sql_prepared("SELECT 1 FROM `citizens` WHERE `uuid`=? AND `disabled` IS NULL", $citizen_uuid))) http_reply(401, 'login_required');
		$known = array_column(mysqli_fetch_all(sql_prepared("SELECT `credential_id` FROM `passkeys` WHERE `citizen_uuid`=?", $citizen_uuid), MYSQLI_ASSOC), 'credential_id');
		if (count($known) >= PASSKEYS_MAX) http_reply(400, 'too_many_passkeys');
	}
	if (http_method('POST', 'challenge') && ($_POST['challenge'] === 'add'))
	{
		$_JSON['challenge'] = new_challenge($citizen_uuid);
		$_JSON['known'] = $known; // the browser does not make a second key on the same device
		http_reply(200);
	}
	if (http_method('POST', 'passkey'))
	{
		$answer = read_answer('passkey', array('id', 'client_data', 'device_data', 'public_key', 'name'));
		check_answer($answer, 'webauthn.create', $citizen_uuid);
		// Then comes the new key: model of the device (16 bytes), length of the identifier (2), identifier
		$device = $answer['device_data'];
		if (!(ord($device[32]) & 64) || (strlen($device) < 55)) http_reply(400, 'invalid_passkey');
		$id = substr($device, 55, unpack('n', $device, 53)[1]);
		if (($id === '') || ($id !== $answer['id']) || !read_key($answer['public_key'])) http_reply(400, 'invalid_passkey');

		sql_prepared("INSERT INTO `passkeys` (`uuid`, `citizen_uuid`, `name`, `credential_id`, `credential_hash`, `public_key`, `sign_count`, `created`) VALUES (UUID(), ?, ?, ?, ?, ?, ?, NOW())",
			$citizen_uuid, mb_substr(mb_scrub($answer['name']), 0, 60), base64url_encode($id), hash('sha256', $id), base64_encode($answer['public_key']), sign_count($device));
		http_reply(200);
	}

	//========================================================================
	// 3. LIST AND REMOVE ONE'S KEYS
	//========================================================================
	if (http_method('DELETE', 'passkey'))
	{
		if (!is_uuid($_DELETE['passkey'])) http_reply(400, 'invalid_uuid');
		if (!sql_prepared("DELETE FROM `passkeys` WHERE `uuid`=? AND `citizen_uuid`=?", $_DELETE['passkey'], $citizen_uuid)) http_reply(404, 'not_found');
		http_reply(200);
	}
	if ($_SERVER['REQUEST_METHOD'] === 'GET')
	{
		$_JSON['passkeys'] = mysqli_fetch_all(sql_prepared("SELECT `uuid`, `name`, `credential_id`, `created`, `used` FROM `passkeys` WHERE `citizen_uuid`=? ORDER BY `created`", $citizen_uuid), MYSQLI_ASSOC);
		http_reply(200);
	}
	http_reply(400, 'unknown_request');
} catch (Throwable $e) { http_reply(500, "L".$e->getLine().":".$e); }
