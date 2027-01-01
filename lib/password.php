<?php
// FORGOTTEN PASSWORD
//   1. POST email=...                  sends a link to this address
//   2. POST token=...                  says if the link still works, and for which address: the page shows it
//   3. POST token=...&passwd=...       saves the new password. The link works only once
// Step 1 always gives the same answer: it does not say who has an account. Only the owner of the address learns it, by e-mail.
// Settings: PASSWORD_URL (the page that receives the link, password.html), MAIL_FROM (the sender)
define('MYSQL_BASE', getenv('ACCOUNTS_BASE') ?: 'club');
include_once(__DIR__.'/init_api.php');
include_once(__DIR__.'/mail.php');

const LINK_MINUTES = 60; // how long the link lasts
const LINKS_PER_DAY = 3; // most e-mails sent to one address in 24 hours, so that this cannot be used to harass someone

const MAIL_LINK = array('Choose a new password',
	"Hello,\n\nTo choose a new password, open this link:\n{link}\n\nIt works once, for ".LINK_MINUTES." minutes. If you did not ask for it, ignore this message: your password does not change.\n");
const MAIL_UNKNOWN = array('No account with this address',
	"Hello,\n\nSomeone asked for a new password with this address, but no account can be opened with it. You may have used another address.\n\nIf it was not you, ignore this message.\n");
const MAIL_CHANGED = array('Your password has changed',
	"Hello,\n\nThe password of your account has just been changed.\n\nIf it was not you, ask for a new password right away: someone may be reading your e-mails. Then log in, and remove the passkeys that you do not know.\n");

// The account of an address, as in login.php: a paused account cannot be opened
function find_account(string $email): ?array {
	return mysqli_fetch_assoc(sql_prepared("SELECT `uuid`, `email` FROM `citizens` WHERE `email`=? AND `disabled` IS NULL", $email));
}

try {
	// The address of the link comes from the settings, never from the browser: otherwise one could send a link to a fake site
	if (!setting('PASSWORD_URL') || !setting('MAIL_FROM')) http_reply(400, 'password_not_ready');

	//========================================================================
	// 1. SEND THE LINK
	//========================================================================
	if (http_method('POST', 'email'))
	{
		$email = is_string($_POST['email']) ? trim($_POST['email']) : '';
		if (!filter_var($email, FILTER_VALIDATE_EMAIL) || (strlen($email) > 100)) http_reply(400, 'invalid_email');

		// Same work whether the address is known or not: one row written, one e-mail sent. So the response time says nothing.
		// Write to the address of the account, not to the one that was typed: for MySQL, e and é are the same letter
		$account = find_account($email);
		$email = $account['email'] ?? $email;
		// The requests are kept for one day, even once used, to count them
		sql_prepared("DELETE FROM `password_links` WHERE `created`<=NOW() - INTERVAL 1 DAY");
		$sent = mysqli_fetch_row(sql_prepared("SELECT COUNT(*) FROM `password_links` WHERE `email`=?", $email))[0];
		if ($sent < LINKS_PER_DAY)
		{
			// The database only keeps the fingerprint of the token: someone who reads it could not use it
			$token = bin2hex(random_bytes(32));
			$mysqli->begin_transaction(); // an e-mail that could not be sent does not count
			sql_prepared("INSERT INTO `password_links` (`uuid`, `email`, `token_hash`, `expires`, `created`) VALUES (UUID(), ?, ?, NOW() + INTERVAL ".LINK_MINUTES." MINUTE, NOW())", $email, hash('sha256', $token));
			// After the #, the token stays in the browser: it is written in no server log
			if (!send_mail($email, $account ? MAIL_LINK : MAIL_UNKNOWN, setting('PASSWORD_URL').'#token='.$token)) http_reply(500, 'mail_not_sent');
			$mysqli->commit();
		}
		http_reply(200);
	}

	//========================================================================
	// 2. DOES THE LINK STILL WORK?
	//========================================================================
	if (!http_method('POST', 'token') || !is_string($_POST['token'])) http_reply(400, 'email_or_token_and_passwd_required');
	// FOR UPDATE makes a second request with the same link wait: it will no longer find it
	$mysqli->begin_transaction();
	$link = mysqli_fetch_assoc(sql_prepared("SELECT `email` FROM `password_links` WHERE `token_hash`=? AND `expires`>NOW() FOR UPDATE", hash('sha256', $_POST['token'])));
	$account = $link ? find_account($link['email']) : null;
	if (!$account) http_reply(400, 'invalid_or_expired_link');
	$_JSON['email'] = $account['email'];
	if (!isset($_POST['passwd'])) http_reply(200);

	//========================================================================
	// 3. SAVE THE NEW PASSWORD. If it is refused, the link still works
	//========================================================================
	check_password($_POST['passwd'], 'passwd');
	sql_update_prepared('citizens', $account['uuid'], array('passwd' => password_hash($_POST['passwd'], PASSWORD_BCRYPT)));
	sql_prepared("UPDATE `password_links` SET `expires`=NOW() WHERE `email`=?", $account['email']); // this link and the others sent to the same address
	$mysqli->commit();
	// The owner must know, even if this e-mail fails the password has changed
	if (!send_mail($account['email'], MAIL_CHANGED)) error_log('API '.MYSQL_BASE.' : mail_not_sent');
	http_reply(200);
} catch (Throwable $e) { http_reply(500, "L".$e->getLine().":".$e); }
