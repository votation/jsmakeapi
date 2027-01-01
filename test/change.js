// CHANGE A REAL DATABASE THAT HOLDS RECORDS, with js/sql_change.js, and check the result. It needs MySQL 8 or MariaDB, and erases the database jsmakeapi_change
//   MYSQL_HOST=127.0.0.1 MYSQL_LOGIN=root MYSQL_PASSWD=... node test/change.js
const fs = require('fs'), path = require('path'), vm = require('vm'), {spawnSync} = require('child_process');
const scripts = ['language', 'sql', 'sql_write', 'sql_change'].map(name => fs.readFileSync(path.join(__dirname, `../js/${name}.js`), 'utf8'));
vm.runInThisContext(`var navigator = {language: 'en'}; var STANDARD_FIELDS = ['uuid', 'created', 'created_by', 'updated', 'updated_by'];\n${scripts.join('\n')}; Object.assign(globalThis, {readSql, changeDatabase});`);

const BASE = 'jsmakeapi_change';
const {MYSQL_HOST = '127.0.0.1', MYSQL_PORT = '3306', MYSQL_LOGIN = 'root', MYSQL_PASSWD = '', MYSQLDUMP = 'mysqldump'} = process.env;
const access = ['-h', MYSQL_HOST, '-P', MYSQL_PORT, '-u', MYSQL_LOGIN, '--default-character-set=utf8mb4'];
function run(program, options, input = '') {
	const {stdout, stderr, status} = spawnSync(program, [...access, ...options], {input, encoding: 'utf8', env: {...process.env, MYSQL_PWD: MYSQL_PASSWD}});
	return {output: stdout.trim(), error: status ? stderr.trim() : ''};
}
const mysql = (sql, base = BASE) => run('mysql', ['-N', ...(base ? [base] : [])], sql);
const ask = sql => mysql(sql).output;
const dump = () => readSql([{name: `${BASE}.sql`, text: run(MYSQLDUMP, ['--no-data', '--skip-comments', BASE]).output}]).bases.get(BASE);

const club = fs.readFileSync(path.join(__dirname, '../example/club.sql'), 'utf8').replaceAll('`club`', `\`${BASE}\``);
const records = `
INSERT INTO citizens (uuid, username, email, passwd) VALUES ('c1', 'Ada', 'ada@example.org', 'x'), ('c2', 'Bob', 'bob@example.org', 'x');
INSERT INTO administrators (uuid, citizen_uuid, table_outings) VALUES ('a1', 'c1', 4);
INSERT INTO categories (uuid, name) VALUES ('k1', '{"en": "Walk"}'), ('k2', '{"en": "Bike"}');
INSERT INTO outings (uuid, citizen_uuid, category_uuid, title, day, level, places, price) VALUES
	('o1', 'c1', 'k1', 'Forest', '2026-05-01', 'EASY', 10, 12.50), ('o2', 'c2', 'k2', 'Lake à l''aube', '2026-06-01', 'HARD', 80, NULL);`;

let failures = 0;
// start: the same edits, made in the database before the comparison. edits: [text of club.sql, text of the drawing]. answers: see changeDatabase(). check: {SQL: expected}. blocked: the controls must stop the file, and nothing must change
function test(title, edits, {start = [], check = {}, blocked = '', left = false, ...answers} = {}) {
	const problems = [];
	mysql(start.reduce((text, [from, to]) => text.replaceAll(from, () => to), club), '');
	const inserted = mysql(records);
	if (inserted.error) problems.push(inserted.error);
	let drawing = club;
	for (const [from, to] of edits) { if (!drawing.includes(from)) problems.push(`not found: ${from}`); drawing = drawing.replaceAll(from, () => to); }
	const wanted = readSql([{name: 'drawing.sql', text: drawing}]).bases.get(BASE);
	const before = run(MYSQLDUMP, ['--skip-comments', BASE]).output;
	const result = changeDatabase(dump(), wanted, answers);
	const {error} = mysql(result.sql);
	if (blocked)
	{
		if (!/constraint/i.test(error) || !result.sql.split('\n')[Number(error.match(/line (\d+)/)?.[1]) - 1]?.includes(blocked)) problems.push(`not stopped by ${blocked}: ${error}`);
		if (run(MYSQLDUMP, ['--skip-comments', BASE]).output != before) problems.push('something has changed');
	}
	else
	{
		if (error) problems.push(error);
		const again = changeDatabase(dump(), wanted, answers);
		if (Boolean(again.sql) != left) problems.push(`second comparison: ${again.sql.split('\n').filter(line => /^(ALTER|RENAME|DROP|CREATE|UPDATE)/.test(line)).join(' | ') || 'nothing left'}`);
	}
	for (const [sql, expected] of Object.entries(check)) if (ask(sql) != expected) problems.push(`${sql} gives ${ask(sql)}, not ${expected}`);
	console.log(problems.length ? 'FAILED' : 'ok', title);
	if (problems.length) { failures++; console.log(problems.map(text => `    ${text}`).join('\n')); console.log(result.changes.map(({level, text}) => `    ${level}: ${text}`).join('\n')); console.log(result.sql.split('\n').filter(line => !line.startsWith('--')).join('\n')); }
	return result;
}

const title = "`title` varchar(120) NOT NULL COMMENT 'Title of the outing'", places = "`places` int DEFAULT 10 NOT NULL COMMENT 'Number of places'";
const addAfterTitle = text => [[title + ',', `${title},\n  ${text},`]];

console.log(mysql('SELECT VERSION()', '').output);
if (test('the same structure', []).sql) { failures++; console.log('FAILED nothing should be written'); }
if (test('the same structure, names without quotes', [['`', '']]).sql) { failures++; console.log('FAILED nothing should be written'); }
test('new optional field', addAfterTitle("`note` text COMMENT 'Note'"), {check: {'SELECT COUNT(*) FROM outings WHERE note IS NULL': '2'}});
test('new required field, with a value', addAfterTitle("`color` varchar(20) NOT NULL COMMENT 'Color'"), {values: {'outings.color': "it's blue"}, check: {"SELECT COUNT(*) FROM outings WHERE color = 'it''s blue'": '2', "SELECT COLUMN_DEFAULT IS NULL AND IS_NULLABLE = 'NO' FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME = 'color'": '1'}});
test('new required field, without a value', addAfterTitle("`color` varchar(20) NOT NULL COMMENT 'Color'"), {left: true, check: {'SELECT COUNT(*) FROM outings WHERE color IS NULL': '2'}});
test('new field with a default and a rule', [...addAfterTitle("`age` int DEFAULT 18 NOT NULL COMMENT 'Age'"), ['CHECK (`price` >= 0)', 'CHECK (`price` >= 0), CHECK (`age` >= 18 AND `age` <= 99)']], {check: {'SELECT SUM(age) FROM outings': '36'}});
test('new field that breaks its rule', [...addAfterTitle("`age` int DEFAULT 1 NOT NULL COMMENT 'Age'"), ['CHECK (`price` >= 0)', 'CHECK (`price` >= 0), CHECK (`age` >= 18)']], {blocked: 'age'});
test('renamed field, checked', [['`places`', '`seats`']], {check: {'SELECT SUM(seats) FROM outings': '90'}});
test('renamed field, linked', [['`category_uuid`', '`kind_uuid`']], {check: {"SELECT GROUP_CONCAT(kind_uuid ORDER BY 1) FROM outings": 'k1,k2'}});
test('renamed field, answered by hand', [[title, "`name` varchar(150) NOT NULL COMMENT 'Name'"]], {renames: {'outings.title': 'name'}, check: {"SELECT name FROM outings WHERE uuid = 'o1'": 'Forest'}});
test('field that disappears: kept, no longer required', [[`${title},`, '']], {check: {"SELECT title FROM outings WHERE uuid = 'o1'": 'Forest', "INSERT INTO outings (uuid, citizen_uuid, category_uuid, day) VALUES ('o3', 'c1', 'k1', '2026-01-01'); SELECT COUNT(*) FROM outings": '3'}});
test('field that disappears: accepted', [[`${title},`, '']], {accepted: new Set(['outings.title']), check: {"SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME = 'title'": '0'}});
test('linked and checked fields deleted', [[`${places},`, ''], ['CHECK (`places` >= 1 AND `places` <= 100),', ''], ["`category_uuid` char(36) NOT NULL COMMENT 'Category of the outing',", ''], [`FOREIGN KEY (\`category_uuid\`) REFERENCES \`${BASE}\`.\`categories\` (\`uuid\`),`, '']], {accepted: new Set(['outings.places', 'outings.category_uuid'])});
test('renamed table', [['`outings`', '`trips`'], ['table_outings', 'table_trips'], ['Rights on outings', 'Rights on trips']], {check: {'SELECT COUNT(*) FROM trips': '2', 'SELECT table_trips FROM administrators': '4'}});
test('renamed table that others point to', [['`categories`', '`kinds`'], ['`table_categories`', '`table_kinds`'], ['Rights on categories', 'Rights on kinds']], {check: {'SELECT COUNT(*) FROM kinds': '2'}});
const withoutCategories = [[club.slice(club.indexOf(`CREATE TABLE \`${BASE}\`.\`categories\``), club.indexOf(`CREATE TABLE \`${BASE}\`.\`outings\``)), ''], [`FOREIGN KEY (\`category_uuid\`) REFERENCES \`${BASE}\`.\`categories\` (\`uuid\`),`, '']];
test('table that disappears: kept', withoutCategories, {check: {'SELECT COUNT(*) FROM categories': '2'}});
test('table that disappears: accepted', withoutCategories, {accepted: new Set(['categories']), check: {"SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'categories'": '0', 'SELECT COUNT(*) FROM outings': '2'}});
test('new linked table', [...addAfterTitle("`place_uuid` char(36) COMMENT 'Place'"), [`CREATE TABLE \`${BASE}\`.\`logs\``, `CREATE TABLE \`${BASE}\`.\`places\` (\`uuid\` char(36) NOT NULL, \`citizen_uuid\` char(36), PRIMARY KEY (\`uuid\`), FOREIGN KEY (\`citizen_uuid\`) REFERENCES \`${BASE}\`.\`citizens\` (\`uuid\`) ON DELETE SET NULL);\nCREATE TABLE \`${BASE}\`.\`logs\``], ['CHECK (`price` >= 0)', `CHECK (\`price\` >= 0), FOREIGN KEY (\`place_uuid\`) REFERENCES \`${BASE}\`.\`places\` (\`uuid\`)`]]);
test('type of a field that a kept table points to', [...withoutCategories.slice(1), [club.slice(club.indexOf(`CREATE TABLE \`${BASE}\`.\`passkeys\``), club.indexOf('-- The random texts')), ''], ['char(36)', 'varchar(40)']], {left: false, check: {'SELECT COUNT(*) FROM outings': '2'}});
test('the same, table deleted', [[club.slice(club.indexOf(`CREATE TABLE \`${BASE}\`.\`passkeys\``), club.indexOf('-- The random texts')), ''], ['char(36)', 'varchar(40)']], {accepted: new Set(['passkeys']), check: {"SELECT DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citizens' AND COLUMN_NAME = 'uuid'": 'varchar'}});
test('another choice on deletion', [[`REFERENCES \`${BASE}\`.\`categories\` (\`uuid\`)`, `REFERENCES \`${BASE}\`.\`categories\` (\`uuid\`) ON DELETE CASCADE`]], {check: {"DELETE FROM categories WHERE uuid = 'k1'; SELECT COUNT(*) FROM outings": '1'}});
test('linked fields with another type', [['char(36)', 'varchar(40)']], {check: {'SELECT COUNT(*) FROM outings': '2'}});
test('longer text, larger number', [[title, title.replace('120', '200')], [places, places.replace('int', 'bigint')]]);
test('shorter text that fits', [[title, title.replace('120', '20')]], {check: {"SELECT title FROM outings WHERE uuid = 'o2'": "Lake à l'aube"}});
test('shorter text that does not fit', [[title, title.replace('120', '10')]], {blocked: 'title'});
test('number too large', [[places, places.replace('int', 'tinyint')], ['`places` <= 100', '`places` <= 50']], {blocked: 'places'});
test('stricter rule that fits', [['`places` <= 100', '`places` <= 90']]);
test('decimal that would be rounded', [['decimal(8,2)', 'decimal(8,0)']], {blocked: 'price'});
test('number into text', [[places, "`places` varchar(10) DEFAULT '10' NOT NULL COMMENT 'Number of places'"]], {check: {"SELECT places FROM outings WHERE uuid = 'o2'": '80'}});
test('text into number, impossible', [[title, "`title` int NOT NULL COMMENT 'Title of the outing'"]], {blocked: 'title'});
test('choice removed but used', [["enum('EASY','MEDIUM','HARD')", "enum('EASY','MEDIUM')"]], {blocked: 'level'});
test('choice removed and unused, others added', [["enum('EASY','MEDIUM','HARD')", "enum('HARD','EASY','TOP')"]], {check: {'SELECT GROUP_CONCAT(level ORDER BY uuid) FROM outings': 'EASY,HARD'}});
test('now required, empty records', [['`price` decimal(8,2) DEFAULT NULL', '`price` decimal(8,2) NOT NULL']], {blocked: 'price'});
test('now required, with a value', [['`price` decimal(8,2) DEFAULT NULL', '`price` decimal(8,2) NOT NULL']], {values: {'outings.price': '5'}, check: {'SELECT SUM(price) FROM outings': '17.50'}});
test('now unique, with doubles', [['UNIQUE KEY (`email`)', 'UNIQUE KEY (`email`), UNIQUE KEY (`passwd`)']], {blocked: 'passwd'});
test('now unique', [['CHECK (`price` >= 0)', 'CHECK (`price` >= 0), UNIQUE KEY (`title`)']]);
test('no longer unique, linked field', [['UNIQUE KEY (`citizen_uuid`),', '']]);
test('link to records that do not exist', [['CHECK (`price` >= 0)', `CHECK (\`price\` >= 0), FOREIGN KEY (\`title\`) REFERENCES \`${BASE}\`.\`categories\` (\`uuid\`)`], ['varchar(120)', 'char(36)']], {blocked: 'title'});
test('conversion that MySQL cannot check: left', [["`day` date NOT NULL", '`day` int NOT NULL']], {check: {"SELECT day FROM outings WHERE uuid = 'o1'": '2026-05-01'}});
test('description, default value, words', [["'Title of the outing'", "'[PUBLIC] The title, it''s \\\\ \"new\"'"], ["DEFAULT 'EASY'", "DEFAULT 'HARD'"], ['[PUBLISHED] The proposed outings', '[PUBLIC] Outings']]);
// MariaDB keeps such a check in the line of the field: changing the field must not lose it
const inside = [["in each language'", "in each language' CHECK (json_valid(`name`))"], [',\n  CHECK (json_valid(`name`))', '']];
test('check written in the line of its field', [['each language', 'every language']], {start: inside, check: {"INSERT INTO categories (uuid, name) VALUES ('k3', 'not json'); SELECT 1": ''}});
test('the same, renamed', [['`name`', '`names`']], {start: inside, check: {'SELECT COUNT(names) FROM categories': '2'}});
test('the same, removed', [[',\n  CHECK (json_valid(`name`))', '']], {start: inside, check: {"INSERT INTO categories (uuid, name) VALUES ('k3', 'not json'); SELECT COUNT(*) FROM categories": '3'}});
test('many changes at once', [
	[title, "`name` varchar(30) NOT NULL COMMENT 'Name',\n  `color` varchar(20) NOT NULL COMMENT 'Color'"], ['`places`', '`seats`'], ['`seats` <= 100', '`seats` <= 80'], ['`category_uuid`', '`kind_uuid`'],
	['`categories`', '`kinds`'], ['`table_categories`', '`table_kinds`'], ['Rights on categories', 'Rights on kinds'], ['`citizens`', '`members`'], ['`table_citizens`', '`table_members`'], ['Rights on citizens', 'Rights on members'],
	['char(36)', 'varchar(36)'], ['`price` decimal(8,2) DEFAULT NULL', '`price` decimal(10,2) NOT NULL'], ["  `photo` varchar(40) DEFAULT NULL COMMENT '[FILE|SIZE_600x600] Photo of the place',\n", ''], ["  CHECK (`price_currency` REGEXP '(?-i)^[A-Z]{3}$'),\n  CHECK (`photo` REGEXP '^[0-9a-f]{32}\\\\.(jpg|png|webp)$')", "  CHECK (`price_currency` REGEXP '(?-i)^[A-Z]{3}$')"]],
	{renames: {'outings.title': 'name'}, values: {'outings.color': 'red', 'outings.price': '0'}, accepted: new Set(['outings.photo']), check: {"SELECT CONCAT_WS(' ', name, color, seats, kind_uuid, price) FROM outings WHERE uuid = 'o2'": "Lake à l'aube red 80 k2 0.00"}});
mysql(`DROP DATABASE ${BASE}`, '');
console.log(failures ? `${failures} failures` : 'Every change gives the structure drawn, and the records are still there.');
process.exit(failures ? 1 : 0);
