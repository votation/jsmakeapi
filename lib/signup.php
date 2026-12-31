<?php
// CREATE AN ACCOUNT, in two steps
//   1. POST email=...                  sends a link to this address
//   2. POST token=...&passwd=...       creates the account. The token is in the link, and works only once
// The password is chosen after opening the link. Otherwise, one could sign up someone else's address with one's own password,
// and wait for that person to click the link.
// The API always gives the same answer at step 1: it does not say who already has an account. Only the owner of the address learns it.
// Settings: SIGNUP_URL (the page that receives the link), MAIL_FROM (the sender), SIGNUP_FIELDS (other fields of citizens to fill in)
define('MYSQL_BASE', getenv('ACCOUNTS_BASE') ?: 'club');
include_once(__DIR__.'/init_api.php');

const LINK_HOURS = 24; // how long the link lasts
const LINKS_PER_DAY = 3; // most e-mails sent to one address in 24 hours, so that this cannot be used to harass someone
const PASSWD_MIN = 12; // characters
const PASSWD_MAX = 72; // bytes: bcrypt ignores the rest

const MAIL_NEW = array('Confirm your e-mail address',
	"Hello,\n\nTo create your account, open this link and choose a password:\n{link}\n\nIt works once, for ".LINK_HOURS." hours. If you did not ask for it, ignore this message: no account will be created.\n");
const MAIL_KNOWN = array('You already have an account',
	"Hello,\n\nSomeone asked to create an account with this address, but it already has one. You can log in as usual.\n\nIf it was not you, ignore this message: nothing has changed.\n");

// Send the e-mail. To use another sending service, this is the only function to change
function send_mail(string $email, array $message, string $link) {
	$headers = array('From' => setting('MAIL_FROM'), 'Content-Type' => 'text/plain; charset=utf-8');
	if (!mail($email, $message[0], str_replace('{link}', $link, $message[1]), $headers)) http_reply(500, 'mail_not_sent');
}

function has_account(string $email): bool {
	return mysqli_num_rows(sql_prepared("SELECT 1 FROM `citizens` WHERE `email`=? LIMIT 1", $email)) > 0;
}

try {
	// The address of the link comes from the settings, never from the browser: otherwise one could send a link to a fake site
	if (!setting('SIGNUP_URL') || !setting('MAIL_FROM')) http_reply(500, 'SIGNUP_URL and MAIL_FROM are missing');
	sql_prepared("DELETE FROM `signups` WHERE `expires`<=NOW()"); // do not keep the addresses of people who did not confirm

	//========================================================================
	// 1. SEND THE LINK
	//========================================================================
	if (http_method('POST', 'email'))
	{
		$email = is_string($_POST['email']) ? trim($_POST['email']) : '';
		if (!filter_var($email, FILTER_VALIDATE_EMAIL) || (strlen($email) > 100)) http_reply(400, 'invalid_email');

		// Same work whether the address is known or not: one row written, one e-mail sent. So the response time says nothing.
		// The database only keeps the fingerprint of the token: someone who reads it could not use it
		$token = bin2hex(random_bytes(32));
		$known = has_account($email);
		$sent = mysqli_fetch_row(sql_prepared("SELECT COUNT(*) FROM `signups` WHERE `email`=?", $email))[0];
		if ($sent < LINKS_PER_DAY)
		{
			sql_prepared("INSERT INTO `signups` (`uuid`, `email`, `token_hash`, `expires`, `created`) VALUES (UUID(), ?, ?, NOW() + INTERVAL ".LINK_HOURS." HOUR, NOW())", $email, hash('sha256', $token));
			// After the #, the token stays in the browser: it is written in no server log
			send_mail($email, $known ? MAIL_KNOWN : MAIL_NEW, setting('SIGNUP_URL').'#token='.$token);
		}
		http_reply(200);
	}

	//========================================================================
	// 2. CREATE THE ACCOUNT
	//========================================================================
	if (!http_method('POST', 'token') || !http_method('POST', 'passwd') || !is_string($_POST['token']) || !is_string($_POST['passwd'])) http_reply(400, 'email_or_token_and_passwd_required');
	if (mb_strlen($_POST['passwd']) < PASSWD_MIN) http_reply(400, 'passwd_too_short');
	if (strlen($_POST['passwd']) > PASSWD_MAX) http_reply(400, 'passwd_too_long');

	// All or nothing: if the account is not created, http_reply cancels and the link stays valid.
	// FOR UPDATE makes a second request with the same link wait: it will no longer find it
	$mysqli->begin_transaction();
	$signup = mysqli_fetch_assoc(sql_prepared("SELECT `email` FROM `signups` WHERE `token_hash`=? AND `expires`>NOW() FOR UPDATE", hash('sha256', $_POST['token'])));
	if (!$signup) http_reply(400, 'invalid_or_expired_link');
	if (has_account($signup['email'])) http_reply(400, 'already_exists');

	$citizen = array('email' => $signup['email'], 'passwd' => password_hash($_POST['passwd'], PASSWORD_BCRYPT));
	// Only the expected fields: nobody chooses their own status or rights
	foreach (array_filter(explode(',', setting('SIGNUP_FIELDS', 'username'))) as $field)
		if (isset($_POST[$field]) && is_string($_POST[$field]) && (trim($_POST[$field]) !== '')) $citizen[$field] = trim($_POST[$field]);
	$_JSON['citizen'] = sql_insert_prepared('citizens', $citizen);
	sql_prepared("DELETE FROM `signups` WHERE `email`=?", $signup['email']); // this link and the others sent to the same address
	$mysqli->commit();

	$_JSON['email'] = $signup['email']; // to log in right away
	http_reply(200);
} catch (Throwable $e) { http_reply(500, "L".$e->getLine().":".$e); }
