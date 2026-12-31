<?php
// CONNECTION TO MYSQL, for the PHP version: copy this file to cfg/cfg_generator.php
// A MySQL account that can only read the structure is enough: the generator never reads the records.
// The password comes from an environment variable, never from Git.
define("MYSQL_HOST", getenv('MYSQL_HOST') ?: 'localhost');
define("MYSQL_LOGIN", getenv('MYSQL_LOGIN') ?: 'root');
define("MYSQL_PASSWD", getenv('MYSQL_PASSWD') ?: '');
