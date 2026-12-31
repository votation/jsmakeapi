<?php
// LOG IN: POST email=...&passwd=...  Returns a token, to send back in the Authorization header of each call
// The accounts are in the citizens table (email, passwd, username, disabled) of the database ACCOUNTS_BASE.
// The administrator rights come from the administrators table, if it exists: one table_xxx field per table.
define('MYSQL_BASE', getenv('ACCOUNTS_BASE') ?: 'club');
include_once(__DIR__.'/init_api.php');

try {
	if (!http_method('POST', 'email') || !http_method('POST', 'passwd') || !is_string($_POST['email']) || !is_string($_POST['passwd'])) http_reply(400, 'email_and_passwd_required');
	$citizen = mysqli_fetch_assoc(sql_prepared("SELECT `uuid`, `username`, `passwd` FROM `citizens` WHERE `email`=? AND `disabled` IS NULL", $_POST['email']));
	// Unknown account: compute a hash anyway, otherwise the faster answer would show who has an account
	$right = $citizen ? password_verify($_POST['passwd'], $citizen['passwd']) : !password_hash($_POST['passwd'], PASSWORD_BCRYPT);
	if (!$right) http_reply(401, 'wrong_email_or_passwd');

	$rights = array();
	if (mysqli_num_rows(sql_prepared("SHOW TABLES LIKE 'administrators'")))
		foreach (mysqli_fetch_assoc(sql_prepared("SELECT * FROM `administrators` WHERE `citizen_uuid`=?", $citizen['uuid'])) ?? array() as $field => $level)
			if (str_starts_with($field, 'table_') && $level) $rights[$field] = (int)$level;

	$_CITIZEN = array('uuid' => $citizen['uuid']);
	$_JSON['jwt'] = jwt_sign(array('sub' => $citizen['uuid'], 'username' => $citizen['username'], 'iat' => time(), 'exp' => time() + 86400, 'roles' => array('administrator' => $rights)));
	http_reply(200);
} catch (Throwable $e) { http_reply(500, "L".$e->getLine().":".$e); }
