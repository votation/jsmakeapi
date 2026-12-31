<?php
// PREPARE THE APIS, on the command line only
//   php lib/setup.php keys                          makes a pair of keys for the tokens
//   php lib/setup.php files                         creates the folder of the files received by lib/upload.php
//   php lib/setup.php account                       asks who, and prints the SQL that creates the account
//   php lib/setup.php passwd                        asks for a password and prints its hash, to put in citizens.passwd
if (PHP_SAPI != 'cli') { http_response_code(404); exit; }

switch ($argv[1] ?? '') {
	case 'keys' :
		$pair = sodium_crypto_sign_keypair();
		echo "Public key, for all the APIs:\nJWT_PUBLIC_KEYS=".base64_encode(sodium_crypto_sign_publickey($pair))."\n\n";
		echo "Private key, only for login.php. Show it to nobody and do not put it in Git:\nJWT_PRIVATE_KEY=".base64_encode(sodium_crypto_sign_secretkey($pair))."\n";
		break;
	case 'account' :
		$ask = function (string $question) { fwrite(STDERR, $question.": "); return rtrim(fgets(STDIN), "\r\n"); };
		$base = str_replace('`', '', getenv('ACCOUNTS_BASE') ?: $ask("Database of the accounts"));
		$values = array($ask("Displayed name"), $ask("E-mail"), password_hash($ask("Password"), PASSWORD_BCRYPT));
		// Written in hexadecimal: no quote or backslash can break the SQL
		echo "INSERT INTO `".$base."`.`citizens` (`uuid`, `username`, `email`, `passwd`) VALUES (UUID(), "
			.implode(', ', array_map(fn($value) => "CONVERT(X'".bin2hex($value)."' USING utf8mb4)", $values)).");\n";
		break;
	case 'passwd' :
		fwrite(STDERR, "Password : ");
		echo password_hash(rtrim(fgets(STDIN), "\r\n"), PASSWORD_BCRYPT)."\n";
		break;
	case 'files' :
		$folder = getenv('UPLOAD_DIR') ?: dirname(__DIR__).'/files';
		if (!is_dir($folder)) mkdir($folder, 0755, true);
		// Only the names chosen by upload.php are served, and nothing can run there
		file_put_contents($folder.'/.htaccess', <<<'EOD'
			Options -Indexes -ExecCGI
			SetHandler None
			<IfModule mod_php.c>
			  php_flag engine off
			</IfModule>
			Require all denied
			<FilesMatch "^[0-9a-f]{32}\.(jpg|png|webp|pdf|txt|csv|zip|docx|xlsx|pptx|odt|ods|odp|mp3|mp4)$">
			  Require all granted
			</FilesMatch>
			<IfModule mod_headers.c>
			  Header set X-Content-Type-Options nosniff
			</IfModule>

			EOD);
		echo "Folder ready: ".realpath($folder)."\nThe web server must be able to write in it, for example: sudo chown www-data ".realpath($folder)."\n";
		break;
	default : echo "php lib/setup.php keys | files | account | passwd\n";
}
