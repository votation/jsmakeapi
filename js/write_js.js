// WRITE THE JAVASCRIPT THAT CALLS THE APIS (generated.js)
// Short, readable functions: this file is public and its users must be able to check it. Do not minify.

// THE TOP OF THE FILE. The example names a database, a table and a field
function jsHeader(library, [base, table, field], languages) {
	return `// File written by jsmakeapi: do not edit it by hand

// ADDRESS OF THE APIS: API_BASE comes from the page, see lib/common.js. This file is the same in test and in production.
function apiUrl(server) {
	return API_BASE.replaceAll('{server}', server);
}
// RIGHT OF THE LOGGED-IN ADMINISTRATOR ON A TABLE (0 = none). For display only: the API always does the checking.
function adminLevel(table) {
	return readToken()['roles']?.['administrator']?.[table] || 0;
}

// LANGUAGES OF THE SITE: a text in several languages has one value for each. See languages in cfg/site.jsonc
const LANGUAGES = ${phpJson(languages)};

// HOW TO READ THIS FILE
// It repeats the same short functions for each table. All the work is in ${library}:
// - callApi() sends the request to the API: it is the only place this file sends data from;
// - showList(), showRecord() and showForm() display the records;
// - checkField() checks what is typed, with the rules of the FIELDS_... lists. The API checks everything again.
// Example: search${base}_${table}() searches the table ${table} of the server ${base}.
// Browse a public table: search${base}_${table}({_page: 2, _limit: 20, _order: '${field}'}, ...). The answer also gives total, page and limit.
`;
}

// Description of a field, made lighter: no comment, no SQL type, and the possible choices separated by bars
function jsField(info, suggestion) {
	const {COMMENT, SQLTYPE, ...field} = info;
	if (suggestion) field.REFERENCE = suggestion;
	if (field.ENUM) field.ENUM = enumValues(field).join('|');
	const {names} = splitValues(info);
	if (names.length) field.VALUES = names.map(([value]) => value).join('|'); // the values that have a name: see lib/lang/
	if (SQLTYPE.endsWith('text')) field.BYTES = 1; // LENGTH is in bytes, not in characters
	const decimals = SQLTYPE.match(/^decimal\(\d+,(\d+)\)/);
	if (decimals) field.DECIMALS = Number(decimals[1]);
	// The smallest and the largest number. Nothing is written for int, the usual type. JavaScript is exact up to 9007199254740991 only: bigint stops there
	const [whole, size = '', unsigned] = SQLTYPE.match(/^(tiny|small|medium|big)?int( unsigned)?$/) ?? [];
	if (whole && (whole != 'int'))
	{
		const highest = {tiny: 127, small: 32767, medium: 8388607, '': 2147483647, big: 9007199254740991}[size];
		field.RANGE = unsigned ? `0|${(size == 'big') ? highest : 2 * highest + 1}` : `${-highest - ((size == 'big') ? 0 : 1)}|${highest}`;
	}
	return phpJson(field);
}

// THE FUNCTIONS OF A TABLE
function jsTable(t) {
	const {base, table, one, tableUp, schema} = t;
	const name = `${base}_${table}`;
	const fields = Object.entries(schema.FIELDS).map(([field, info]) => `	${field}: ${jsField(info, t.suggestions[field])}`).join(',\n');
	const list = `list_${table}`;
	const display = `display_${one}`;
	const create = `create_${one}`;
	const edit = `edit_${one}`;

	let js = `

//========================================================================
// ${tableUp} (server ${base}) ${t.comment}
//========================================================================
const FIELDS_${name} = {
${fields}
};

// SHOW A LIST
function list${name}(node, data) {
	showList(node, '${table}', '${list}', FIELDS_${name}, data);
}

// SHOW A RECORD
function display${name}(node, data) {
	showRecord(node, '${table}', '${display}', FIELDS_${name}, data);
}

// FORM TO ADD A RECORD
function create${name}(node) {
	showForm(node, '${table}', '${create}', FIELDS_${name});
}

// FORM TO EDIT A RECORD
function edit${name}(node, data) {
	showForm(node, '${table}', '${edit}', FIELDS_${name}, data);
}
`;

	// API calls: what the function does, prefix of its name, HTTP method, administrator level needed (0 = open to accounts), action
	const calls = [
		['ADD A RECORD', 'post', 'POST', t.writtableByCitizen ? 0 : 2, 'create'],
		['EDIT A RECORD', 'put', 'PUT', t.writtableByCitizen ? 0 : 3, 'modify'],
		...(t.hasMy ? [['GET MY RECORDS', 'my', 'GET', 0, '']] : []),
		['DELETE A RECORD BY ITS UUID', 'delete', 'DELETE', t.deletableByCitizen ? 0 : 4, 'delete'],
		['GET A RECORD BY ITS UUID', 'get', 'GET', t.readableByCitizen ? 0 : 1, 'read'],
		['SEARCH RECORDS', 'search', 'GET', t.readableByCitizen ? 0 : 1, 'read'],
		['SUMMARY FOR THE PERSON WHO ASKS', 'summary', 'GET', 0, '']];
	for (const [what, prefix, method, level, action] of calls)
	{
		if (t.disabled.includes(prefix)) continue; // method disabled: no function
		const open = (t.rule('citizen_methods') ?? []).includes(prefix); // fragment A has a rule for accounts
		const check = level && !open ? `\n\tif (adminLevel('table_${table}') < ${level}) alert(translate('permission_denied_to_${action}_${table}'));` : '';
		js += `
// ${what}
function ${prefix}${name}(payload, callbackSuccess, callbackError) {${check}
	callApi('${method}', apiUrl('${base}') + '/${prefix}/${one}/', payload, callbackSuccess, callbackError);
}
`;
	}
	return js;
}

// THE LIST OF TABLES, at the end of the file
function jsTables(tables) {
	const lines = tables.map(({base, table, one, schema, readableByVisitor, readableByCitizen, listable}) => {
		const read = readableByVisitor ? 'visitor' : (readableByCitizen ? 'citizen' : 'admin');
		return `	${base}_${table}: {server: '${base}', table: '${table}', record: '${one}', type: '${schema.MODE || ''}', read: '${read}', list: ${listable}, fields: FIELDS_${base}_${table}}`;
	});
	return `

//========================================================================
// THE LIST OF TABLES: to know which pages and buttons to show. The API always checks the rights itself.
//========================================================================
// type: access rule of the table, written between brackets in its SQL comment
// read: who can search records (visitor = everyone, citizen = logged-in accounts, admin = administrators)
// list: true if the table can be browsed page by page, without any criterion
const TABLES = {
${lines.join(',\n')}
};
`;
}
