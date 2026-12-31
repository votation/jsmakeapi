<?php
// PREPARE THE APIS, on the command line only
//   php lib/setup.php keys                          makes a pair of keys for the tokens
//   php lib/setup.php passwd                        asks for a password and prints its hash, to put in citizens.passwd
if (PHP_SAPI != 'cli') { http_response_code(404); exit; }

switch ($argv[1] ?? '') {
	case 'keys' :
		$pair = sodium_crypto_sign_keypair();
		echo "Public key, for all the APIs:\nJWT_PUBLIC_KEYS=".base64_encode(sodium_crypto_sign_publickey($pair))."\n\n";
		echo "Private key, only for login.php. Show it to nobody and do not put it in Git:\nJWT_PRIVATE_KEY=".base64_encode(sodium_crypto_sign_secretkey($pair))."\n";
		break;
	case 'passwd' :
		fwrite(STDERR, "Password : ");
		echo password_hash(rtrim(fgets(STDIN), "\r\n"), PASSWORD_BCRYPT)."\n";
		break;
	default : echo "php lib/setup.php keys | passwd\n";
}
