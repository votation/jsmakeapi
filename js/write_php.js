// WRITE THE PHP API OF A DATABASE (api_json.php) AND ITS ADDRESSES (.htaccess)
// One function per method. Each one receives the description of a table (see describeTable in generator.js) and returns PHP code.
// The text is the same, byte for byte, as the one of jsmakeapi.php.

// A list written in PHP: array('a', 'b')
function phpArray(values) {
	return values.length ? `array('${values.join("', '")}')` : 'array()';
}

// The choices of an ENUM: array('a','b')
function phpEnum(info) {
	return `array('${enumValues(info).map(value => value.replace(/[\\']/g, '\\$&')).join("','")}')`;
}

// Does the check of a field take several lines?
// A regular expression written in PHP: '~...~iuD'. Like MySQL, it ignores capitals unless EXACT_CASE
function phpPattern(info) {
	const pattern = info.PATTERN.replace(/\\.|~/gsu, found => (found == '~') ? '\\~' : found);
	return `'~${pattern.replace(/[\\']/g, '\\$&')}~${info.EXACT_CASE ? '' : 'i'}uD'`;
}

function needsBraces(info) {
	return [info.ENUM, info.LENGTH, info.PATTERN, info.CONSTRAINT, info.PAST, info.FUTURE, info.TEST, info.REFERENCE].filter(Boolean).length > 1;
}

// A NOT NULL field can be missing (it keeps its value, or takes the default one), but null is refused
function phpRefuseNull({table, one, schema, translate}) {
	const filled = Object.keys(schema.FIELDS).filter(field => schema.FIELDS[field].NULLABLE == 'NO');
	if (!filled.length) return '';
	for (const field of filled) translate(`${table}_${field}_required`);
	return `\tforeach (${phpArray(filled)} as $field)\n`
		+ `\t\tif (array_key_exists($field, $${one}) && ($${one}[$field] === null)) http_reply(400, '${table}_'.$field.'_required');\n`;
}

// A method of disabled_methods is written between /* and */: the API does not run it
function methodComment(t, method, mark) {
	return t.disabled.includes(method) ? `${mark}\n` : '\n';
}

// FRAGMENT WRITTEN BY HAND, to place in the API: codecustom/<database>_<table>_<method>_<A, B or C>.php
// A = before the checks, B = before the SQL, C = after the SQL, just before the answer
// - file missing or empty: nothing is added;
// - a line starting with "// ON HOLD": the fragment is not integrated yet;
// - parenthesis or brace not closed: the API of this database is not written. The rest of the syntax is not checked here, the PHP version does it.
function customCode(t, method, hook) {
	const file = `codecustom/${t.base}_${t.table}_${method}_${hook}.php`;
	const code = (t.codes[file] ?? '').replaceAll('\r\n', '\n').replace(/^\s*<\?php[ \t]*\n?/, '').replace(/\?>\s*$/, '').trimEnd();
	if (code == '') return '';

	const waiting = /^\s*\/\/ ON HOLD/m.test(code);
	const error = waiting ? '' : bracketError(code);
	const state = waiting ? 'waiting' : (error ? 'error' : 'integrated');
	t.customs[method] ??= {};
	t.customs[method][hook] = {state, error: error ? `${file} : ${error}` : '', code};
	return state == 'integrated' ? `	// Start of ${file}\n${code}\n	// End of ${file}\n` : '';
}

// Each parenthesis, bracket and brace must be closed. Texts and comments are skipped.
function bracketError(code) {
	const closing = {'(': ')', '[': ']', '{': '}'};
	const open = [];
	for (const {0: part, index} of code.matchAll(/\/\/[^\n]*|#(?!\[)[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\[\s\S]|[^'\\])*'|"(?:\\[\s\S]|[^"\\])*"|[()[\]{}'"]/g))
	{
		if (part.length > 1) continue;
		const line = code.slice(0, index).split('\n').length;
		if (closing[part]) open.push({part, line});
		else if (closing[open.pop()?.part] != part) return `line ${line}, unexpected “${part}”`;
	}
	return open.length ? `line ${open.at(-1).line}, “${open.at(-1).part}” is never closed` : '';
}

// WHAT THE API CAN SHOW: PHP texts used by reading and searching
function phpFilters(t) {
	const {table, schema} = t;
	// Public fields (null = all), secret fields, and fields that name the owner
	const publics = (schema.MODE == 'PERSONAL') ? phpArray(['uuid', ...(schema.PUBLICS ?? [])]) : 'null';
	const secrets = schema.SECRETS ? phpArray(schema.SECRETS) : 'array()';
	const owners = phpArray((table == 'citizens') ? ['uuid'] : (schema.MY ?? []));
	const isAdmin = `($_ADMINISTRATOR['table_${table}'] ?? 0) >= 1`;
	return {publics, secrets, owners, isAdmin};
}

// ADD A RECORD
function phpPost(t) {
	const {base, table, one, tableUp, schema, rule, writtableByCitizen} = t;
	let php = '';
	php += '//========================================================================\n';
	php += `// ADD ONE OF ${tableUp} ${schema.COMMENT}\n`;
	php += '//========================================================================\n';
	php += methodComment(t, 'post', '/*');
	php += `if (http_method('POST', '${one}')) try {\n`;
	if (writtableByCitizen) php += `\tif (!isset($_CITIZEN['uuid'])) http_reply(401, '${t.translate('login_required')}');\n`;
	// Table closed to accounts: the administrator right is checked right away, or after fragment A if it has a rule for accounts (citizen_methods)
	const adminCheck = writtableByCitizen ? '' : `\tif (($_ADMINISTRATOR['table_${table}'] ?? 0) < 2) http_reply(400, '${t.translate(`permission_denied_to_post_${table}`)}');\n`;
	const citizenMethod = (rule('citizen_methods') ?? []).includes('post');
	if (citizenMethod && !writtableByCitizen) php += `\tif (!isset($_CITIZEN['uuid'])) http_reply(401, '${t.translate('login_required')}');\n`;
	if (!citizenMethod) php += adminCheck;

	// Check that the payload is a $_POST["...table..."] variable named after the table, and valid JSON holding a simple array of keys and values.
	php += `\t$${one} = is_json($_POST['${one}']) or http_reply(400, '${t.translate(`not_valid_json_for_${table}`)}');\n`;
	php += `\tif (!is_array($${one}) || array_filter($${one}, 'is_array')) http_reply(400, 'not_valid_json_for_${table}'); // simple fields, never a list\n`;
	if (rule('publishing_status')) php += `\tif (array_key_exists('published', $${one})) http_reply(400, '${t.translate(`${table}_published_is_automatic`)}');\n`;
	if (rule('process_status')) php += `\tif (in_array($${one}['status'] ?? '', ${phpArray(rule('process_status'))}, true)) http_reply(400, '${t.translate(`${table}_status_is_automatic`)}');\n`;
	if (rule('admin_status')) php += `\tif ((($_ADMINISTRATOR['table_${table}'] ?? 0) < 2) && in_array($${one}['status'] ?? '', ${phpArray(rule('admin_status'))}, true)) http_reply(400, '${t.translate(`${table}_status_is_for_administrators`)}');\n`;
	if (writtableByCitizen && t.adminFields.length)
	{
		php += `\tif (($_ADMINISTRATOR['table_${table}'] ?? 0) < 2)\n\t{\n`;
		for (const field of t.adminFields)
			if ((table == 'citizens') && (field == 'status')) php += `\t\t$${one}['status'] = 'NEW';\n`;
			else php += `\t\tif (array_key_exists('${field}', $${one})) http_reply(400, '${t.translate(`${table}_${field}_is_for_administrators`)}');\n`;
		php += '\t}\n';
	}
	// Between sender and recipient: the account is always the sender, and does not fill the fields of the recipient
	if (writtableByCitizen && rule('party_fields'))
	{
		php += `\tif (($_ADMINISTRATOR['table_${table}'] ?? 0) < 2)\n\t{\n`;
		php += `\t\t$${one}['citizen_uuid_from'] = $_CITIZEN['uuid'];\n`;
		if (rule('party_status')) php += `\t\t$${one}['status'] = 'PENDING';\n`;
		for (const field of arrayDiff(rule('party_fields').citizen_uuid_to, rule('party_fields').citizen_uuid_from))
			php += `\t\tif (array_key_exists('${field}', $${one})) http_reply(400, '${t.translate(`${table}_${field}_is_for_recipient`)}');\n`;
		php += '\t}\n';
	}
	php += customCode(t, 'post', 'A');
	if (citizenMethod) php += adminCheck;

	// Force the UUID of the user before checking the required fields: the browser does not have to send it
	if (schema.MY && !rule('party_fields')) php += `\t${writtableByCitizen ? '' : `if (!isset($${one}['citizen_uuid'])) `}$${one}['citizen_uuid'] = $_CITIZEN['uuid'];\n`;

	// Check that the payload has the required parameters, marked NOT NULL in the database schema
	if (schema.REQUIREDS)
	{
		php += `\t$requireds = ${phpArray(schema.REQUIREDS)};\n`;
		php += '\tforeach ($requireds as $required)\n';
		php += `\t\tif (!isset($${one}[$required])) http_reply(400, '${table}_'.$required.'_required');\n`;
		php += '\n';
		for (const required of schema.REQUIREDS) t.translate(`${table}_${required}_required`);
	}

	// Refuse null in a NOT NULL field
	php += phpRefuseNull(t);

	// Check each field
	for (const [field, info] of Object.entries(schema.FIELDS))
	{
		php += `\tif (isset($${one}['${field}']))\n`;
		if (needsBraces(info)) php += '\t{\n';

		// Check the ENUMs
		if (info.ENUM)
			php += `\t\tif (!in_array($${one}['${field}'], ${phpEnum(info)}))\n\t\t\thttp_reply(400, '${t.translate(`${table}_${field}_enumnotaccepted`)}');\n`;

		// Check the length limits of texts: MySQL counts characters for char and varchar, bytes for text
		if (info.LENGTH)
			php += `\t\tif (${info.SQLTYPE.includes('char(') ? 'mb_strlen' : 'strlen'}($${one}['${field}']) > ${info.LENGTH}) http_reply(400, '${t.translate(`${table}_${field}_too_long`)}');\n`;

		// Check the regular expression. === 0: if PHP cannot read it, MySQL will decide
		if (info.PATTERN)
			php += `\t\tif (preg_match(${phpPattern(info)}, $${one}['${field}']) === 0) http_reply(400, '${t.translate(`${table}_${field}_format`)}');\n`;

		// Check the format of the parameters from the type of the field, with the filter functions (date, uuid, json...)
		if (info.TEST) php += `\t\tif (is_${info.TEST}($${one}['${field}']) === ${['boolean', 'json'].includes(info.TEST) ? 'null' : 'false'}) http_reply(400, '${t.translate(`invalid_${info.TEST}_${table}_${field}`)}');\n`;

		// Check the limits of numeric values
		if (info.CONSTRAINT)
			php += `\t\tif (!${info.CONSTRAINT.replaceAll(`\`${field}\``, `$${one}['${field}']`)})\n\t\t\thttp_reply(400, '${t.translate(`${table}_${field}_outofrange`)}');\n`;

		// Check the period, for a date marked PAST or FUTURE
		for (const period of ['past', 'future'])
			if (info[period.toUpperCase()]) php += `\t\tif (!is_${period}($${one}['${field}'])) http_reply(400, '${t.translate(`${table}_${field}_must_be_${period}`)}');\n`;

		// Check the reference to the other table
		if (info.REFERENCE) php += `\t\tif (!is_reference('${info.REFERENCE.replaceAll(`${base}.`, '')}', $${one}['${field}'])) http_reply(400, '${t.translate(`invalid_reference_${table}_${field}`)}');\n`;

		if (needsBraces(info)) php += '\t}\n';
	}
	php += '\n';

	php += customCode(t, 'post', 'B');

	// Insert the data with sql_insert_prepared, which prepares the query from the payload
	if (schema.FIELDS.passwd) php += `\tif (isset($${one}['passwd'])) $${one}['passwd'] = password_hash($${one}['passwd'], PASSWORD_BCRYPT);\n`;
	if (rule('publishing_status'))
	{
		php += `\tif (in_array($${one}['status'], ${phpArray(rule('publishing_status'))}, true))\n`;
		php += `\t\t$${one}['published'] = mysqli_fetch_row(sql_prepared('SELECT NOW()'))[0];\n`;
	}
	const members = rule('members'); // record written by several people: see members in cfg/site.jsonc
	php += `\t$uuid = sql_insert_prepared('${table}', $${one}${members ? ", $_CITIZEN['uuid']" : ''});\n`;
	// The author becomes the first writer of the record
	if (members) php += `\tsql_insert_prepared('${members.table}', array('${members.record}' => $uuid, 'citizen_uuid' => $_CITIZEN['uuid'], '${members.role}' => '${members.writers[0]}'), $_CITIZEN['uuid']);\n`;
	php += `\t$_JSON['${one}'] = $uuid;\n`;

	php += customCode(t, 'post', 'C');

	php += '\thttp_reply(200);\n';
	php += '} catch (Throwable $e) { http_reply(500, "L".$e->getLine().":".$e); }\n';
	php += methodComment(t, 'post', '*/');
	return php;
}

// EDIT A RECORD
function phpPut(t) {
	const {base, table, one, oneUp, schema, rule, writtableByCitizen} = t;
	const members = rule('members');
	let php = '';
	php += '//========================================================================\n';
	php += `// EDIT ONE ${oneUp} ${schema.COMMENT}\n`;
	php += '//========================================================================\n';
	php += methodComment(t, 'put', '/*');
	php += `if (http_method('PUT', '${one}')) try {\n`;
	if (writtableByCitizen) php += `\tif (!isset($_CITIZEN['uuid'])) http_reply(401, '${t.translate('login_required')}');\n`;
	// Table closed to accounts: the administrator right is checked right away, or after fragment A if it has a rule for accounts (citizen_methods)
	const adminCheck = writtableByCitizen ? '' : `\tif (($_ADMINISTRATOR['table_${table}'] ?? 0) < 3) http_reply(400, '${t.translate(`permission_denied_to_put_${table}`)}');\n`;
	const citizenMethod = (rule('citizen_methods') ?? []).includes('put');
	if (citizenMethod && !writtableByCitizen) php += `\tif (!isset($_CITIZEN['uuid'])) http_reply(401, '${t.translate('login_required')}');\n`;
	if (!citizenMethod) php += adminCheck;

	// Check that the payload is a $_PUT["...table..."] variable named after the table, and valid JSON holding a simple array of keys and values.
	php += `\t$${one} = is_json($_PUT['${one}']) or http_reply(400, '${t.translate(`not_valid_json_for_${table}`)}');\n`;
	php += `\tif (!is_array($${one}) || array_filter($${one}, 'is_array')) http_reply(400, 'not_valid_json_for_${table}'); // simple fields, never a list\n`;
	if (rule('publishing_status')) php += `\tif (array_key_exists('published', $${one})) http_reply(400, '${t.translate(`${table}_published_is_automatic`)}');\n`;
	php += customCode(t, 'put', 'A');
	if (citizenMethod) php += adminCheck;

	php += '\n';

	// Check the UUID
	php += `\tif (!isset($${one}['uuid'])) http_reply(400, '${t.translate(`${table}_uuid_missing`)}');\n`;
	php += `\tif (!is_uuid($${one}['uuid'])) http_reply(400, '${t.translate(`${table}_uuid_malformed`)}');\n`;

	// An account only edits its own records (citizens: its own one); without a citizen_uuid field nobody knows who owns the record: refusal
	if (writtableByCitizen && rule('party_fields'))
	{
		// Sender and recipient: each one only edits the fields listed in party_fields and party_status
		php += `\tif (($_ADMINISTRATOR['table_${table}'] ?? 0) < 3)\n\t{\n`;
		php += `\t\t$current = mysqli_fetch_assoc(sql_prepared('SELECT * FROM \`${table}\` WHERE uuid=?', $${one}['uuid']));\n`;
		php += '\t\t$alloweds = array();\n\t\t$next_status = array();\n';
		for (const [party, fields] of Object.entries(rule('party_fields')))
		{
			php += `\t\tif ($current && ($current['${party}'] === ($_CITIZEN['uuid'] ?? '')))\n\t\t{\n`;
			php += `\t\t\t$alloweds = array_merge($alloweds, ${phpArray(fields)});\n`;
			for (const [status, nexts] of Object.entries(rule('party_status')?.[party] ?? []))
				php += `\t\t\tif ($current['status'] == '${status}') $next_status = array_merge($next_status, ${phpArray(nexts)});\n`;
			php += '\t\t}\n';
		}
		php += `\t\tif (!$alloweds) http_reply(400, '${t.translate(`permission_denied_to_put_${table}`)}');\n`;
		php += `\t\tif (array_diff(array_keys($${one}), array('uuid'), $alloweds)) http_reply(400, '${t.translate(`permission_denied_to_put_this_field_of_${table}`)}');\n`;
		if (rule('party_status')) php += `\t\tif (array_key_exists('status', $${one}) && !in_array($${one}['status'], $next_status, true)) http_reply(400, '${t.translate(`${table}_status_change_not_allowed`)}');\n`;
		php += '\t}\n';
	}
	else if (writtableByCitizen)
	{
		const ownerField = (table == 'citizens') ? 'uuid' : (schema.FIELDS.citizen_uuid ? 'citizen_uuid' : '');
		php += `\tif ((($_ADMINISTRATOR['table_${table}'] ?? 0) < 3)`;
		if (ownerField) php += ` && !mysqli_num_rows(sql_prepared('SELECT uuid FROM \`${table}\` WHERE uuid=? AND ${ownerField}=?', $${one}['uuid'], $_CITIZEN['uuid'] ?? ''))`;
		else if (members) php += ` && !mysqli_num_rows(sql_prepared('SELECT uuid FROM \`${members.table}\` WHERE \`${members.record}\`=? AND \`citizen_uuid\`=? AND \`${members.role}\` IN (${sqlTexts(members.writers)})', $${one}['uuid'], $_CITIZEN['uuid']))`;
		php += `) http_reply(400, '${t.translate(`permission_denied_to_put_${table}`)}');\n`;
	}

	// Once this field is filled (publication, validation...), the account can no longer edit the record
	const frozen = rule('frozen_by');
	if (writtableByCitizen && frozen) php += `\tif ((($_ADMINISTRATOR['table_${table}'] ?? 0) < 3) && !mysqli_num_rows(sql_prepared('SELECT uuid FROM \`${table}\` WHERE uuid=? AND \`${frozen}\` IS NULL', $${one}['uuid']))) http_reply(400, '${t.translate(`${table}_is_frozen`)}');\n`;

	if (writtableByCitizen && t.adminFields.length)
	{
		php += `\tif (($_ADMINISTRATOR['table_${table}'] ?? 0) < 3)\n\t{\n`;
		for (const field of arrayDiff(t.adminFields, rule('self_fields') ?? []))
			php += `\t\tif (array_key_exists('${field}', $${one})) http_reply(400, '${t.translate(`${table}_${field}_is_for_administrators`)}');\n`;
		php += '\t}\n';
	}

	// Reserved statuses: neither set nor removed (sending the current status back is allowed)
	if (rule('process_status') || rule('admin_status'))
	{
		php += `\tif (array_key_exists('status', $${one}))\n\t{\n`;
		php += `\t\t$current = mysqli_fetch_assoc(sql_prepared('SELECT \`status\` FROM \`${table}\` WHERE uuid=?', $${one}['uuid']));\n`;
		php += `\t\t$changes = ($current && ($current['status'] !== $${one}['status'])) ? array($current['status'], $${one}['status']) : array();\n`;
		php += '\t\tforeach ($changes as $change)\n\t\t{\n';
		if (rule('process_status')) php += `\t\t\tif (in_array($change, ${phpArray(rule('process_status'))}, true)) http_reply(400, '${t.translate(`${table}_status_is_automatic`)}');\n`;
		// Ways out allowed to the account, for example to resign: CONFIRMED then RESIGN
		const exits = Object.entries(rule('status_exits') ?? {}).map(([status, nexts]) => ` && !(($current['status'] == '${status}') && in_array($${one}['status'], ${phpArray(nexts)}, true))`).join('');
		if (rule('admin_status')) php += `\t\t\tif ((($_ADMINISTRATOR['table_${table}'] ?? 0) < 3) && in_array($change, ${phpArray(rule('admin_status'))}, true)${exits}) http_reply(400, '${t.translate(`${table}_status_is_for_administrators`)}');\n`;
		php += '\t\t}\n\t}\n';
	}

	// Prevent changes of PERMANENT fields, account uuids, and UUIDs unless EVOLUTIVE
	for (const [field, info] of Object.entries(schema.FIELDS))
		if (info.PERMANENT || (field == 'citizen_uuid') || ((info.TEST == 'uuid') && !info.EVOLUTIVE))
			php += `\tif (isset($${one}['${field}'])) http_reply(400, '${t.translate(`${table}_${field}_is_permanent`)}');\n`;

	// Refuse null in a NOT NULL field
	php += phpRefuseNull(t);

	// Check each field
	for (const [field, info] of Object.entries(schema.FIELDS))
	{
		php += `\tif (isset($${one}['${field}']))\n`;
		if (needsBraces(info)) php += '\t{\n';

		// Check the ENUMs
		if (info.ENUM)
			php += `\t\tif (!in_array($${one}['${field}'], ${phpEnum(info)}))\n\t\t\thttp_reply(400, '${t.translate(`${table}_${field}_enum_value_not_accepted`)}');\n`;

		// Check the length limits of texts: MySQL counts characters for char and varchar, bytes for text
		if (info.LENGTH)
			php += `\t\tif (${info.SQLTYPE.includes('char(') ? 'mb_strlen' : 'strlen'}($${one}['${field}']) > ${info.LENGTH}) http_reply(400, '${t.translate(`${table}_${field}_value_too_long`)}');\n`;

		// Check the regular expression. === 0: if PHP cannot read it, MySQL will decide
		if (info.PATTERN)
			php += `\t\tif (preg_match(${phpPattern(info)}, $${one}['${field}']) === 0) http_reply(400, '${t.translate(`${table}_${field}_format`)}');\n`;

		// Check the format of the parameters from the type of the field, with the filter functions (date, uuid, json...)
		if (info.TEST) php += `\t\tif (is_${info.TEST}($${one}['${field}']) === ${['boolean', 'json'].includes(info.TEST) ? 'null' : 'false'}) http_reply(400, '${t.translate(`invalid_${info.TEST}_${table}_${field}`)}');\n`;

		// Check the limits of numeric values
		if (info.CONSTRAINT)
			php += `\t\tif (!${info.CONSTRAINT.replaceAll(`\`${field}\``, `$${one}['${field}']`)})\n\t\t\thttp_reply(400, '${t.translate(`${table}_${field}_outofrange`)}');\n`;

		// Check the period, for a date marked PAST or FUTURE
		for (const period of ['past', 'future'])
			if (info[period.toUpperCase()]) php += `\t\tif (!is_${period}($${one}['${field}'])) http_reply(400, '${t.translate(`${table}_${field}_must_be_${period}`)}');\n`;

		// Check the reference to the other table (uuids do not change, unless EVOLUTIVE: see above)
		if (info.REFERENCE) php += `\t\tif (!is_reference('${info.REFERENCE.replaceAll(`${base}.`, '')}', $${one}['${field}'])) http_reply(400, '${t.translate(`invalid_reference_${table}_${field}`)}');\n`;

		if (needsBraces(info)) php += '\t}\n';
	}
	php += '\n';

	php += customCode(t, 'put', 'B');

	// Edit the content with sql_update_prepared, which prepares the query from the payload
	if (schema.FIELDS.passwd) php += `\tif (isset($${one}['passwd'])) $${one}['passwd'] = password_hash($${one}['passwd'], PASSWORD_BCRYPT);\n`;
	// First publication: only if the record has no date yet
	if (rule('publishing_status'))
	{
		php += `\t$current = mysqli_fetch_assoc(sql_prepared('SELECT \`status\`, \`published\`, NOW() AS \`now\` FROM \`${table}\` WHERE uuid=?', $${one}['uuid']));\n`;
		php += `\tif ($current && ($current['published'] === null) && in_array($${one}['status'] ?? $current['status'], ${phpArray(rule('publishing_status'))}, true))\n`;
		php += `\t\t$${one}['published'] = $current['now'];\n`;
	}
	php += `\tsql_update_prepared('${table}', $${one}['uuid'], $${one}${members ? ", $_CITIZEN['uuid']" : ''});\n`;
	php += customCode(t, 'put', 'C');

	php += '\thttp_reply(200);\n';

	php += '} catch (Throwable $e) { http_reply(500, "L".$e->getLine().":".$e); }\n';
	php += methodComment(t, 'put', '*/');
	return php;
}

// The texts of a SQL list, inside a PHP text between quotes: \'A\', \'B\'
function sqlTexts(values) {
	return values.map(value => `\\'${value}\\'`).join(', ');
}

// GET MY RECORDS, if the table has a citizen_uuid field or a table of members
function phpMy(t) {
	const {table, one, tableUp, schema} = t;
	let php = '';
	if (!t.hasMy) return '';
	php += '//========================================================================\n';
	php += `// GET MY ${tableUp} ${schema.COMMENT}\n`;
	php += '//========================================================================\n';
	php += methodComment(t, 'my', '/*');
	php += `if (http_method('GET', 'my_${table}')) try {\n`;
	php += `\tif (empty($_CITIZEN['uuid'])) http_reply(401, '${t.translate('login_required')}');\n`;
	php += customCode(t, 'my', 'A');
	php += customCode(t, 'my', 'B');

	const members = t.rule('members');
	const owned = (schema.MY ?? []).map(field => `\`${field}\`=?`).join(' OR ');
	const uuids = ", $_CITIZEN['uuid']".repeat(schema.MY?.length ?? 0);
	if (members) php += `\t$${table} = sql_prepared('SELECT \`${table}\`.*, \`${members.table}\`.\`${members.role}\` FROM \`${table}\` JOIN \`${members.table}\` ON \`${members.record}\`=\`${table}\`.\`uuid\` WHERE \`citizen_uuid\`=? AND \`${members.role}\` IN (${sqlTexts([...members.writers, ...members.readers])})', $_CITIZEN['uuid']);\n`;
	else php += `\t$${table} = sql_prepared('SELECT * FROM \`${table}\` WHERE ${owned}'${uuids});\n`;
	php += `\twhile ($${one}=mysqli_fetch_assoc($${table}))\n`;
	php += '\t{\n';
	if (schema.SECRETS)
		for (const field of schema.SECRETS) php += `\t\tunset($${one}['${field}']);\n`;
	php += `\t\t$_JSON['${table}'][] = $${one};\n`;
	php += '\t}\n';
	php += customCode(t, 'my', 'C');
	php += '\thttp_reply(200);\n';
	php += '} catch (Throwable $e) { http_reply(500, "L".$e->getLine().":".$e); }\n\n';
	php += methodComment(t, 'my', '*/');
	return php;
}

// COUNT THE RECORDS, open to all
function phpCount(t) {
	const {table, one, tableUp} = t;
	let php = '';
	php += '//========================================================================\n';
	php += `// COUNT ${tableUp}\n`;
	php += '//========================================================================\n';
	php += methodComment(t, 'count', '/*');
	php += `if (http_method('GET', 'count_${table}')) try {\n`;
	// Counting is open to all, ADMIN tables included (open data)
	php += `\t$${table} = sql_prepared('SELECT COUNT(uuid) AS Total FROM \`${table}\`');\n`;
	php += `\t$${one}=mysqli_fetch_assoc($${table});\n`;
	php += `\t$_JSON['number'] = $${one}['Total'];\n`;
	php += '\thttp_reply(200);\n';
	php += '} catch (Throwable $e) { http_reply(500, "L".$e->getLine().":".$e); }\n\n';
	php += methodComment(t, 'count', '*/');
	return php;
}

// READ A RECORD BY ITS UUID
function phpGet(t) {
	const {table, one, oneUp, schema, readableByVisitor, visitorField, readableByCitizen} = t;
	const {publics, secrets, owners, isAdmin} = phpFilters(t);
	let php = '';
	php += '//========================================================================\n';
	php += `// GET ONE ${oneUp} BY ITS UUID ${schema.COMMENT}\n`;
	php += '//========================================================================\n';
	php += methodComment(t, 'get', '/*');
	if (schema.MODE == 'PUBLIC') php += `if (http_method('GET', '${one}') && !$_IS_SEARCH) try {\n`;
	else php += `if (http_method('GET', '${one}') && !$_IS_SEARCH) try {\n`;
	if (!readableByVisitor && readableByCitizen) php += `\tif (!isset($_CITIZEN['uuid'])) http_reply(401, '${t.translate('login_required')}');\n`;
	if (!readableByCitizen) php += `\tif (($_ADMINISTRATOR['table_${table}'] ?? 0) < 1) http_reply(400, '${t.translate(`permission_denied_to_get_${table}`)}');\n`;
	// Read then check the UUID asked for
	php += `\t$${one} = array('uuid' => $_GET['${one}']);\n`;
	php += customCode(t, 'get', 'A');
	php += `\tif (!isset($${one}['uuid'])) http_reply(400, '${t.translate(`${table}_uuid_missing`)}');\n`;
	php += `\tif (!is_uuid($${one}['uuid'])) http_reply(400, '${t.translate(`${table}_uuid_malformed`)}');\n`;
	php += customCode(t, 'get', 'B');
	php += `\t$${table} = sql_prepared('SELECT * FROM \`${table}\` WHERE uuid=?', $${one}['uuid']);\n`;
	if (readableByVisitor && schema.FIELDS[visitorField]) php += `\tif (!isset($_CITIZEN['uuid']) && !mysqli_num_rows(sql_prepared('SELECT uuid FROM \`${table}\` WHERE uuid=? AND \`${visitorField}\` IS NOT NULL', $${one}['uuid']))) http_reply(401, '${t.translate('login_required')}');\n`;
	php += `\tif ($${one}=mysqli_fetch_assoc($${table}))\n`;
	php += '\t{\n';
	// PUBLISHED: a record that is not published is only read by an administrator, its owner and those who have a role in it (see members in cfg/site.jsonc)
	if (schema.MODE == 'PUBLISHED')
	{
		const members = t.rule('members');
		php += '\t\t// A draft is not shown to everyone\n';
		php += `\t\tif ((($_ADMINISTRATOR['table_${table}'] ?? 0) < 1) && !isset($${one}['published'])`;
		for (const owner of schema.MY ?? []) php += ` && ($${one}['${owner}'] !== ($_CITIZEN['uuid'] ?? ''))`;
		if (members) php += `\n\t\t\t&& !mysqli_num_rows(sql_prepared('SELECT uuid FROM \`${members.table}\` WHERE \`${members.record}\`=? AND \`citizen_uuid\`=? AND \`${members.role}\` IN (${sqlTexts([...members.writers, ...members.readers, ...members.guests ?? []])})', $${one}['uuid'], $_CITIZEN['uuid'] ?? ''))`;
		php += `) http_reply(400, '${t.translate(`permission_denied_to_get_${table}`)}');\n`;
	}
	// Private fields: only for the owner and the administrators; secret fields: for nobody
	php += `\t\t$${one} = readable_fields($${one}, ${publics}, ${secrets}, ${owners}, ${isAdmin});\n`;
	php += `\t\t$_JSON['${one}'] = $${one};\n`;
	php += '\t}\n';
	php += customCode(t, 'get', 'C');
	php += '\thttp_reply(200);\n';
	php += '} catch (Throwable $e) { http_reply(500, "L".$e->getLine().":".$e); }\n';
	php += methodComment(t, 'get', '*/');
	return php;
}

// SEARCH RECORDS, on several criteria
function phpSearch(t) {
	const {table, tableUp, schema, rule, readableByVisitor, visitorField, readableByCitizen, listable} = t;
	const {publics, secrets, owners, isAdmin} = phpFilters(t);
	let php = '';
	php += '//========================================================================\n';
	php += `// SEARCH ${tableUp} BY CRITERIA ${schema.COMMENT}\n`;
	php += '//========================================================================\n';
	php += methodComment(t, 'search', '/*');
	php += `if (http_method('GET', '${table}')) try {\n`;
	if (!readableByCitizen) php += `\tif (($_ADMINISTRATOR['table_${table}'] ?? 0) < 1) http_reply(400, '${t.translate(`permission_denied_to_get_${table}`)}');\n`;
	else if (!readableByVisitor) php += `\tif (!isset($_CITIZEN['uuid'])) http_reply(401, '${t.translate('login_required')}');\n`;
	php += customCode(t, 'search', 'A');
	// PUBLISHED: the records of others only if they are published (none if the table has no published field)
	let visible = '';
	if (schema.MODE == 'PUBLISHED') visible = schema.FIELDS.published ? ', \'`published` IS NOT NULL\'' : ', \'FALSE\'';
	if (rule('visitor_tables') != null && visitorField) visible = `, isset($_CITIZEN['uuid']) ? '' : '\`${visitorField}\` IS NOT NULL'`;
	if (table == 'citizens') visible = ', \'`disabled` IS NULL\''; // a paused account is invisible
	if (listable && (visible == '')) visible = ', \'\'';
	if (listable) visible += ', true';
	php += customCode(t, 'search', 'B');
	php += `\t$_JSON['${table}'] = sql_search_prepared('${table}', $_GET, ${publics}, ${secrets}, ${owners}, ${isAdmin}${visible});\n`;
	php += customCode(t, 'search', 'C');
	php += '\thttp_reply(200);\n';
	php += '} catch (Throwable $e) { http_reply(500, "L".$e->getLine().":".$e); }\n';
	php += methodComment(t, 'search', '*/');
	return php;
}

// DELETE A RECORD BY ITS UUID
function phpDelete(t) {
	const {table, one, oneUp, schema, deletableByCitizen} = t;
	let php = '';
	php += '//========================================================================\n';
	php += `// DELETE MY ${oneUp} BY ITS UUID ${schema.COMMENT}\n`;
	php += '//========================================================================\n';
	php += methodComment(t, 'delete', '/*');
	php += `if (http_method('DELETE', '${one}')) try {\n`;
	if (deletableByCitizen) php += `\tif (!isset($_CITIZEN['uuid'])) http_reply(401, '${t.translate('login_required')}');\n`;
	if (!deletableByCitizen) php += `\tif (($_ADMINISTRATOR['table_${table}'] ?? 0) < 4) http_reply(400, '${t.translate(`permission_denied_to_delete_${table}`)}');\n`;
	// Read then check the UUID asked for
	php += `\t$${one} = array('uuid' => $_DELETE['${one}']);\n`;
	php += customCode(t, 'delete', 'A');
	php += `\tif (!is_uuid($${one}['uuid'])) http_reply(400, '${t.translate(`${table}_uuid_malformed`)}');\n`;
	php += customCode(t, 'delete', 'B');
	php += `\tif (($_ADMINISTRATOR['table_${table}'] ?? 0) == 4)`;
	php += `\t\t$count = sql_prepared('DELETE FROM \`${table}\` WHERE uuid=? LIMIT 1', $${one}['uuid']);\n`;
	// An account only deletes its own records; without a citizen_uuid field nobody knows who owns the record: refusal
	if (!schema.FIELDS.citizen_uuid) php += `\telse http_reply(400, '${t.translate(`permission_denied_to_delete_${table}`)}');\n`;
	else php += `\telse $count = sql_prepared('DELETE FROM \`${table}\` WHERE uuid=? AND citizen_uuid=? LIMIT 1', $${one}['uuid'], $_CITIZEN['uuid']);\n`;
	// C only if the record has been deleted
	const afterDelete = customCode(t, 'delete', 'C');
	if (afterDelete) php += `\tif ($count == 1)\n\t{\n${afterDelete}\t\thttp_reply(200);\n\t}\n`;
	else php += '\tif($count == 1) http_reply(200);\n';
	php += `\telse http_reply(400, '${t.translate(`no_${one}_deleted`)}');\n`;
	php += '} catch (Throwable $e) { http_reply(500, "L".$e->getLine().":".$e); }\n';
	php += methodComment(t, 'delete', '*/');
	return php;
}

// THE COMPLETE API OF A DATABASE: tables = descriptions of its tables, bodies = the code written for each one
function phpApi(tables, bodies, translate) {
	return `<?php
include_once('./init_api.php');
$_IS_SEARCH = (bool)array_intersect(${phpArray(tables.map(t => t.table))}, array_keys($_GET)); // ?tables&field=value
${bodies.join('')}
// UNKNOWN REQUEST: wrong address or wrong parameter name
http_reply(400, '${translate('unknown_request')}');

?>`;
}

// ALL THE METHODS OF A TABLE
function phpTable(t) {
	return [phpPost, phpPut, phpMy, phpCount, phpGet, phpSearch, phpDelete].map(write => write(t)).join('');
}

// THE ADDRESSES OF A TABLE
function htaccessTable({table, one, hasMy}) {
	let htaccess = '\n';
	// A single form in the JS and openapi.json: the singular name. The plural and a missing final / are accepted too.
	// The target is relative to the folder: it works with one host name per server as well as locally. QSA keeps the parameters of the address.
	const names = `(?:${one}|${table})`;
	const uuidPattern = '([0-9a-fA-F-]{36})';
	htaccess += `RewriteRule ^apiV1/post/${names}/?$ api_json.php?_method=post&_param=${one} [QSA,L]\n`;
	htaccess += `RewriteRule ^apiV1/put/${names}/?$ api_json.php?_method=put&_param=${one} [QSA,L]\n`;
	// MY RECORDS, if the table has a citizen_uuid field
	if (hasMy)
		htaccess += `RewriteRule ^apiV1/my/${names}/?$ api_json.php?_method=get&my_${table}=1 [QSA,L]\n`;
	// READ or DELETE A RECORD: the uuid is in the address, or sent as a parameter. The API checks the rights.
	for (const verb of ['delete', 'get'])
	{
		htaccess += `RewriteRule ^apiV1/${verb}/${names}/${uuidPattern}/?$ api_json.php?_method=${verb}&${one}=$1 [QSA,L]\n`;
		htaccess += `RewriteRule ^apiV1/${verb}/${names}/?$ api_json.php?_method=${verb} [QSA,L]\n`;
	}
	htaccess += `RewriteRule ^apiV1/count/${names}/?$ api_json.php?_method=get&count_${table}=1 [QSA,L]\n`;
	htaccess += `RewriteRule ^apiV1/search/${names}/?$ api_json.php?_method=get&${table}=1 [QSA,L]\n`;
	return htaccess;
}

// THE COMPLETE .HTACCESS OF A DATABASE
function htaccessFile(tables, extraRewrites) {
	return ['AddDefaultCharset UTF-8', 'Options +FollowSymlinks', 'RewriteEngine On', ...extraRewrites, 'RewriteRule ^apiV1/api.json$ api_json.php [L] ', ''].join('\n')
		+ tables.map(htaccessTable).join('');
}

// THE FIRST FILE READ BY THE API OF A DATABASE: its name, then the shared functions
function phpInit(base, folder) {
	return `<?php
// Created by the first run of the generator, never rewritten after that
define('MYSQL_BASE', '${base}');
include_once(dirname(__DIR__, ${folder.split('/').length}).'/lib/init_api.php');
`;
}
