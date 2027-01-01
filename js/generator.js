// THE GENERATOR: from the structure of the databases to the files of the API
// 1. describeTable() turns a SQL table into rules for the API (rights, checks, fields)
// 2. generate() calls write_php.js, write_openapi.js and write_js.js for each table
// It reads and writes no file: it receives texts and returns texts.

// Tables filled by lib/: no API is written for them
const HIDDEN_TABLES = ['logs', 'datalogs', 'signups', 'password_links', 'passkeys', 'passkey_challenges'];

function ucfirst(text) { return text.charAt(0).toUpperCase() + text.slice(1); }
function arrayDiff(values, removed) { return values.filter(value => !removed.includes(value)); }

// Read JSON where the lines starting with // are comments
function readJson(name, text) {
	try { return JSON.parse(text.replace(/^\s*\/\/.*$/gm, '')); }
	catch (error) { throw new Error(`${name}: invalid JSON (${error.message})`); }
}

// Write JSON like PHP: accents as \u00e9, / as \/, and {} written [] because PHP does not tell them apart
function phpJson(value, indent) {
	return JSON.stringify(value, (key, item) => (item && (typeof item == 'object') && !Object.keys(item).length) ? [] : item, indent)
		.replaceAll('/', '\\/').replace(/[\u0080-\uffff]/g, letter => '\\u' + letter.charCodeAt(0).toString(16).padStart(4, '0'));
}

// A SQL comment starts with its words between brackets: "[PUBLIC|MULTILNG] Name" gives the words and the text
function splitComment(comment) {
	const start = comment.indexOf('['), end = comment.indexOf(']');
	if ((start < 0) || (end < start)) return {words: '', text: comment};
	return {words: comment.slice(start + 1, end), text: comment.slice(end + 2)};
}

// THE NAMES OF THE VALUES OF A NUMBER, in its comment: "Rights: 0=None, 1=Read 2=Add" gives the text "Rights" and the names {0: None, 1: Read, 2: Add}
// At least two names, otherwise "=" is an ordinary text
function splitValues(info) {
	const {text} = splitComment(info.COMMENT);
	const found = (info.TEST == 'int') ? [...text.matchAll(/(?<![^ ,;:(])(-?\d+) *= */g)] : [];
	if (found.length < 2) return {text, names: []};
	const names = found.map((match, i) => [match[1], text.slice(match.index + match[0].length, found[i + 1]?.index).replace(/[ ,;.)]+$/, '')]);
	return {text: text.slice(0, found[0].index).replace(/[ ,;:(]+$/, ''), names};
}

// The choices of an ENUM: ('a','b') gives the list a, b. MySQL doubles the quotes and the \\ in it
function enumValues(info) {
	return info.ENUM.slice(2, -2).split("','").map(value => value.replaceAll("''", "'").replaceAll('\\\\', '\\'));
}

// WHAT A CHECK CONSTRAINT SAYS ABOUT A FIELD, in the form written by MySQL 8. The others are left to MySQL, which refuses the record.
// ((`places` >= 1) and (`places` <= 100)) gives limits, also with dates. A comparison with another field or with a text is left to MySQL.
// regexp_like(`email`,_utf8mb4'...') gives pattern. With 'c' at the end, capitals count
function readCheck(field, check) {
	const name = `\`${field}\``;
	const expression = check.match(/^regexp_like\((`\w+`),_utf8mb4'((?:[^'\\]|\\.|'')*)'(?:,_utf8mb4'(\w+)')?\)$/s);
	if (expression)
	{
		if (expression[1] != name) return {};
		const pattern = sqlString(expression[2], "'");
		return {pattern: pattern.replace(/^\(\?-i\)/, ''), exactCase: (expression[3] == 'c') || pattern.startsWith('(?-i)')}; // two ways to say that capitals count
	}
	const value = "(-?[\\d.]+|-\\([\\d.]+\\)|'[\\d :-]+')";
	const day = /_utf8mb4('\d{4}-\d\d-\d\d( \d\d:\d\d:\d\d)?')/g;
	const limits = check.replace(day, '$1').replace(new RegExp(`\\((\`\\w+\`) between ${value} and ${value}\\)`, 'g'), '(($1 >= $2) and ($1 <= $3))');
	if (!limits.includes(name) || !/[<>]/.test(limits) || /[`']/.test(limits.replaceAll(name, '').replace(/ '[\d :-]+'/g, ''))) return {};
	return {limits: limits.replaceAll(' and ', ' && ')};
}

// 1. THE RULES OF A TABLE
//	The types of tables:
//	-	READONLY: everyone reads, only the administrators allowed to can write
//	-	ADMIN: only the administrators allowed to can read and write
//	-	NODELETE: no deletion, not even by the owner
//	-	PUBLIC: everyone can read and write
//	-	PUBLISHED: found by a search only once published
//	-	PERSONAL: only the fields marked as public are shown
//	The possible words for a field: SECRET, PUBLIC, PERMANENT, EVOLUTIVE, READONLY, MULTILNG, PHOTO (see README.md)
function describeTable(base, table, externals) {
	const tableComment = table.comment.replace('[PERSONNAL]', '[PERSONAL]'); // the old spelling is still read
	const schema = {COMMENT: tableComment, MODE: splitComment(tableComment).words || false, FIELDS: {}};
	const references = {}; // foreign keys: field => database.table.field
	for (const key of table.foreignKeys) key.fields.forEach((field, i) => { references[field] = `${base}.${key.table}.${key.targets[i]}`; });
	const suggestions = {}; // fields that seem to point to a table of another database
	for (const column of table.columns.values())
	{
		const {name, type, comment} = column;
		if (name == 'uuid') continue;
		if (['created', 'updated', 'created_by', 'updated_by'].includes(name))
		{
			// Filled by the API, but they can be secret, and the dates can be public
			if (/^\[[A-Z|]*SECRET/.test(comment)) (schema.SECRETS ??= []).push(name);
			if (name.endsWith('_by')) continue;
			if (/^\[[A-Z|]*PUBLIC/.test(comment)) (schema.PUBLICS ??= []).push(name);
			continue;
		}
		const info = schema.FIELDS[name] = {};
		const isUuid = name.indexOf('uuid') > 0;
		const size = type.match(/\((\d+)/)?.[1];

		// The check to make
		if (type == 'date') info.TEST = 'date';
		if (type == 'datetime') info.TEST = 'datetime';
		else if (type == 'tinyint(1)') info.TEST = 'boolean';
		else if (/^(tiny|small|medium|big)?int( unsigned)?$/.test(type)) info.TEST = 'int';
		else if (isUuid || (type == 'char(36)')) info.TEST = 'uuid';
		else if (type.startsWith('decimal(')) info.TEST = 'decimal';
		if (table.checks.includes(`json_valid(\`${name}\`)`)) info.TEST = 'json';

		// The possible choices, or the maximum length
		const lengths = {tinytext: 255, text: 65535, mediumtext: 16777215, longtext: 4294967295};
		if (type.startsWith('enum')) info.ENUM = type.slice(4);
		else if (type.startsWith('char(') && !isUuid && (type != 'char(36)')) info.LENGTH = size;
		else if (type.startsWith('varchar(')) info.LENGTH = size;
		else if (type in lengths) info.LENGTH = lengths[type];

		// The words between brackets
		const {words} = splitComment(comment);
		if (words)
			for (const word of words.split('|'))
			{
				info[word] = 1;
				(schema[`${word}S`] ??= []).push(name);
			}

		// A password is always secret. Its length is that of the text typed, not that of the fingerprint kept in the database
		if (info.PASSWORD)
		{
			delete info.LENGTH;
			if (!info.SECRET) (schema.SECRETS ??= []).push(name);
			info.SECRET = 1;
		}

		// The limits of a number, and the regular expression of a text
		for (const check of table.checks)
		{
			const {limits, pattern, exactCase} = readCheck(name, check);
			if (limits) info.CONSTRAINT = limits;
			if (pattern) info.PATTERN = pattern;
			if (pattern && exactCase) info.EXACT_CASE = 1;
		}

		// The fields required to add a record. Not a password: the API makes a strong one if it is missing
		if (!info.PASSWORD && !column.default && (column.default !== '0') && !column.nullable)
		{
			info.REQUIRED = 1;
			(schema.REQUIREDS ??= []).push(name);
		}
		// The fields that link the record to an account
		if (name.startsWith('citizen_uuid')) (schema.MY ??= []).push(name);

		info.COMMENT = comment;
		info.SQLTYPE = type;
		info.NULLABLE = column.nullable ? 'YES' : 'NO';
		info.DEFAULT = column.default;

		// The links to other tables, then those of external_references to another database
		if (references[name]) info.REFERENCE = references[name];
		else if (externals[name]) info.REFERENCE = `${externals[name]}.uuid`;
		else if (isUuid) suggestions[name] = name.replaceAll('_uuid', 's');

		info.TRANSLATION = `${base}.${table.name}.${name}`;
	}
	return {schema, suggestions};
}

// 2. GENERATE EVERYTHING
// input: bases (from readSql), site (cfg/site.jsonc), responses (cfg/openapi_responses.json), extraPaths (cfg/openapi_paths.json),
//         codes = {name of the fragment: text}, texts = {'lib/lang/fr.js': its text} already translated, firstRun = also create the empty fragments and the index.html pages
// Returns {files: [{name, text}], overview, missing: {fr: number of texts to translate}, warnings}
function generate({bases, site, responses, extraPaths = {}, codes = {}, texts = {}, firstRun = false}) {
	const files = [], overview = [], warnings = [];
	const folder = base => site.folder.replaceAll('{base}', base);

	// Understand all the tables before writing
	const servers = [];
	for (const base of site.databases)
	{
		const found = [...bases.get(base)?.values() ?? []].filter(table => !HIDDEN_TABLES.includes(table.name));
		if (!found.length) { warnings.push(`No table found for the database ${base}`); continue; }
		found.sort((a, b) => a.name < b.name ? -1 : 1);
		servers.push({base, tables: found.map(table => tableContext(base, table))});
	}

	// Everything the writing functions need to know about a table
	function tableContext(base, sqlTable) {
		const table = sqlTable.name;
		const rule = name => site[name]?.[base]?.[table]; // an optional rule of cfg/site.jsonc
		const {schema, suggestions} = describeTable(base, sqlTable, rule('external_references') ?? {});
		const one = table.slice(0, -1);
		const {MODE, FIELDS} = schema;
		// READONLY: no browsing of the tables that link an account to its votes, opinions or roles
		const open = ['PUBLIC', 'PUBLISHED'].includes(MODE) || ((MODE == 'READONLY') && !FIELDS.citizen_uuid && !FIELDS.citizen_role);
		// The field to fill for the other accounts to see the record: the one of online_fields, or published in a PUBLISHED table. '' = always visible
		const onlineField = rule('online_fields') ?? (MODE == 'PUBLISHED' ? 'published' : '');
		return {
			base, table, one, tableUp: table.toUpperCase(), oneUp: one.toUpperCase(), schema, suggestions, rule, codes,
			comment: schema.COMMENT.replace(/\s+/g, ' ').trim(),
			has: name => sqlTable.columns.has(name), // created, updated... an old table may not have them
			customs: {}, // fragments found, filled by customCode()
			hasMy: !!schema.MY || !!rule('members'), // can one ask for "my records"?
			disabled: rule('disabled_methods') ?? [],
			// Who has access to the table, and the field to fill for a visitor to see the record
			readableByVisitor: ['PUBLIC', 'PUBLISHED'].includes(MODE) || (rule('visitor_tables') !== undefined),
			onlineField, visitorField: onlineField || (rule('visitor_tables') ?? ''),
			readableByCitizen: MODE != 'ADMIN',
			writtableByCitizen: !['READONLY', 'ADMIN'].includes(MODE),
			deletableByCitizen: !['NODELETE', 'READONLY', 'ADMIN'].includes(MODE),
			// Fields reserved for administrators: marked READONLY in the SQL, or listed in admin_fields
			adminFields: [...new Set([...(schema.READONLYS ?? []), ...(rule('admin_fields') ?? [])])],
			// Can the whole table be browsed, page by page?
			listable: open && !(site.unlisted_tables?.[base] ?? []).includes(table)
		};
	}

	const example = site.js_example?.length ? site.js_example : [servers[0]?.base, servers[0]?.tables[0].table, 'created'];
	let js = jsHeader(site.js_library, example, site.languages ?? [site.language ?? 'en']);

	for (const {base, tables} of servers)
	{
		const openapi = openApiHeader(base, site.api_info, tables, extraPaths[base], responses);
		const bodies = [];
		for (const t of tables)
		{
			bodies.push(phpTable(t));
			openApiTable(t, openapi);
			js += jsTable(t);
			overview.push(overviewRow(t, folder(base), tables));
			if (firstRun)
				for (const method of ['post', 'put', 'get', 'my', 'delete', 'search', 'summary'])
					for (const hook of ['A', 'B', 'C'])
					{
						const name = `codecustom/${base}_${t.table}_${method}_${hook}.php`;
						if (!(name in codes)) files.push({name, text: (method == 'summary') ? `<?php\n${summaryExample(t, hook, tables)}\n` : '<?php\n'});
					}
		}

		// A fragment with an error: the API of this database is not written, the old one stays in place
		const errors = tables.flatMap(t => Object.values(t.customs)).flatMap(hooks => Object.values(hooks)).map(code => code.error).filter(Boolean);
		const api = phpApi(tables, bodies);
		if (errors.length) warnings.push(`API ${base} not written, fix this first: ${errors.join(' ; ')}`);
		else files.push({name: `${folder(base)}/api_json.php`, text: api});
		files.push({name: `${folder(base)}/.htaccess`, text: htaccessFile(tables, site.extra_rewrites?.[base] ?? [])});
		const documentation = phpJson(openapi, 4).replaceAll('\\/', '/');
		files.push({name: `${folder(base)}/openapi.json`, text: documentation});
		// The same as a script: a page opened without a server (file://) may not read a .json
		files.push({name: `${folder(base)}/openapi.js`, text: `const OPENAPI = ${documentation};\n`});
		if (firstRun)
			files.push({name: `${folder(base)}/index.html`, text: indexHtml(openapi.info.title)}, {name: `${folder(base)}/init_api.php`, text: phpInit(base, folder(base))});
	}
	const allTables = servers.flatMap(server => server.tables);
	if (firstRun) files.push({name: 'index.html', text: sitePage(site, 'home')}, {name: 'password.html', text: sitePage(site, 'password')}, ...examplePages(site, allTables));
	js += jsTables(allTables);
	files.push({name: site.js_file, text: js});

	// The texts of the pages, in each language
	const missing = {}, groups = textGroups(allTables, codes);
	for (const language of textLanguages(site))
	{
		const file = textsOf(language, groups, site.language ?? 'en', readTexts(textFile(language), texts[textFile(language)]));
		files.push({name: file.name, text: file.text});
		if (file.missing) missing[language] = file.missing;
	}
	return {files, overview, missing, warnings};
}

// ONE LINE OF THE OVERVIEW: who can call each method (same conditions as in write_php.js)
function overviewRow(t, folder, sisters) {
	const hasOwner = !!t.schema.FIELDS.citizen_uuid;
	const reader = t.readableByVisitor ? 'visitor' : (t.readableByCitizen ? 'citizen' : 'admin');
	return {
		base: t.base, folder, table: t.table, comment: t.comment,
		online: t.readableByVisitor && (t.visitorField != ''), // visitors only see the records that are online
		fields: Object.keys(t.schema.FIELDS).length,
		access: {
			search: reader,
			get: reader,
			my: t.hasMy ? 'owner' : '',
			post: t.writtableByCitizen ? 'citizen' : 'admin',
			put: (t.writtableByCitizen && (t.rule('party_fields') || hasOwner || (t.table == 'citizens'))) ? 'owner' : 'admin',
			delete: (t.deletableByCitizen && hasOwner) ? 'owner' : 'admin',
			count: 'visitor',
			summary: 'all'
		},
		examples: Object.fromEntries(['A', 'B', 'C'].map(hook => [hook, summaryExample(t, hook, sisters)])), // of the summary, shown by codes.js
		disabled: t.disabled,
		codes: t.customs
	};
}

// THE PAGES AT THE ROOT OF THE SITE: lib/home.html (home page) and lib/password.html (forgotten password), with the addresses of the settings
function sitePage(site, name) {
	return LIB_FILES[`lib/${name}.html`].replace('{folder}', site.folder.replaceAll('{base}', '{server}')).replace('{library}', site.js_library).replace('{generated}', site.js_file).replace('{texts}', textScripts(textLanguages(site)));
}

// THE PAGE THAT SHOWS THE DOCUMENTATION OF AN API
function indexHtml(title) {
	return `<!DOCTYPE html>
<html>
<head>
	<title>${title}</title>
	<meta http-equiv='content-Type' content='text/html; charset=utf-8' />
	<link rel='icon' type='image/x-icon' href='/favicon.ico' />
	<script type='text/javascript' src='https://unpkg.com/swagger-ui-dist/swagger-ui-bundle.js'></script>
	<link rel='stylesheet' href='https://unpkg.com/swagger-ui-dist/swagger-ui.css' />
	<script type='text/javascript' src='./openapi.js'></script>
</head>
<body id='swagger' onload='SwaggerUIBundle({ spec: OPENAPI, dom_id: "#swagger"});' >
</body>
</html>`;
}
