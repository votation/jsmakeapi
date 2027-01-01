<?php
// SEND AN E-MAIL: used by signup.php and password.php. To use another sending service, this is the only file to change
// $message = array(subject, text). {link} in the text is replaced by $link. Setting: MAIL_FROM, the sender
function send_mail(string $email, array $message, string $link = ''): bool {
	$headers = array('From' => setting('MAIL_FROM'), 'Content-Type' => 'text/plain; charset=utf-8');
	return mail($email, $message[0], str_replace('{link}', $link, $message[1]), $headers);
}
