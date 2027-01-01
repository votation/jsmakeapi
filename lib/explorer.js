// THE HOME PAGE OF THE APIS: choose a table and a method, read the example code, send the request, see the answer
// It is meant for developers. It gives no more rights than any other page: the API checks everything.
// It reads the tables in TABLES, at the end of generated.js, and uses the functions of common.js.

const byId = id => document.getElementById(id);
const PAGE = {key: '', method: 'search', uuids: new Set()}; // table shown, method shown, and the records already seen

// What each method does, the text of its button, and the prefix of its function: searchclub_outings()
const EXPLORER_METHODS = {
	search: ['Search (GET)', 'Search'],
	get: ['Read one (GET)', 'Read'],
	my: ['My records (GET)', 'Read'],
	post: ['Add (POST)', ''],
	put: ['Edit (PUT)', 'Open the form'],
	delete: ['Delete (DELETE)', 'Delete'],
	count: ['Count (GET)', 'Count'],
	summary: ['Summary (GET)', 'Read'] // its content is written in the code blocks: see codecustom/
};
// A disabled method has no function in generated.js. count has none at all: it is called by its address
const hasMethod = (key, method) => (method == 'count') || (typeof window[method + key] == 'function');
const docsAddress = server => apiUrl(server).replace(/apiV1$/, 'index.html');

function addButton(parent, text, action, className = '') {
	const button = addNode(parent, 'button', text, className);
	button.type = 'button';
	button.onclick = action;
	return button;
}

//========================================================================
// THE MENU: the servers, their documentation and their tables
//========================================================================
function showMenu() {
	const menu = byId('menu');
	menu.replaceChildren();
	for (const server of new Set(Object.values(TABLES).map(table => table.server)))
	{
		addNode(menu, 'h2', server);
		addLink(menu, docsAddress(server), 'OpenAPI documentation'); // in a new window, see common.js
		for (const key in TABLES)
			if (TABLES[key].server == server)
				addButton(menu, TABLES[key].table, () => showTable(key), key == PAGE.key ? 'current' : '');
	}
}

//========================================================================
// A TABLE AND ITS METHODS
//========================================================================
const READERS = {visitor: 'everyone, even without an account', citizen: 'logged-in accounts', admin: 'administrators only'};

function showTable(key, method = 'search') {
	if (key != PAGE.key) PAGE.uuids.clear();
	Object.assign(PAGE, {key, method: hasMethod(key, method) ? method : 'get'});
	showMenu();
	const {server, table, type, read, list} = TABLES[key];
	const main = byId('main');
	main.replaceChildren();
	addNode(main, 'h2', `${table}, on the server ${server}`);
	addNode(main, 'p', `${type ? `[${type}] ` : ''}Read by: ${READERS[read]}.`);
	// Written by the generator for each table that a page can show
	if ((type != 'ADMIN') && ((list && hasMethod(key, 'search')) || hasMethod(key, 'my'))) addLink(addNode(main, 'p'), `example/${key}.html`, 'Example page');
	const methods = addNode(main, 'p');
	for (const name in EXPLORER_METHODS)
		if (hasMethod(key, name)) addButton(methods, EXPLORER_METHODS[name][0], () => showTable(key, name), name == PAGE.method ? 'current' : '');
	addNode(main, 'div').id = 'request';
	addNode(main, 'h3', 'Example code');
	addNode(main, 'pre').id = 'code';
	addNode(main, 'div').id = 'answer';
	showRequest();
}

// WHAT TO FILL IN before sending
function showRequest() {
	const {key, method} = PAGE;
	const {table, record, list, fields} = TABLES[key];
	const form = addNode(byId('request'), 'form');
	const values = () => Object.fromEntries([...new FormData(form)].filter(([, value]) => value !== ''));
	const addField = (text, name, value = '') => {
		const input = addNode(addNode(form, 'label', text), 'input');
		Object.assign(input, {name, value});
		return input;
	};
	let payload = () => ({});

	if (method == 'search')
	{
		const select = addNode(addNode(form, 'label', 'Field'), 'select');
		select.name = 'field';
		for (const field of [...(list ? [''] : []), ...Object.keys(fields).filter(field => !fields[field].SECRET)]) select.append(new Option(field, field));
		addField('Value', 'value');
		if (list) { addField('Records per page', '_limit', '10'); addField('Page', '_page', '1'); }
		payload = () => {
			const {field, value, ...page} = values();
			return field ? {[field]: value ?? '', ...page} : page;
		};
	}
	if (['get', 'put', 'delete'].includes(method))
	{
		const input = addField(`uuid of the ${record}`, record, [...PAGE.uuids][0]);
		input.setAttribute('list', 'uuids'); // suggests the records already seen
		input.size = 40;
		const known = addNode(form, 'datalist');
		known.id = 'uuids';
		for (const uuid of PAGE.uuids) known.append(new Option(uuid));
		payload = values;
	}
	if (method == 'post') showRecordForm({});
	else addNode(form, 'button', EXPLORER_METHODS[method][1], 'main');

	const show = () => { byId('code').textContent = exampleCode(method, payload()); };
	form.oninput = show;
	form.onsubmit = event => {
		event.preventDefault();
		show();
		if (method == 'put') return window['get' + key](payload(), answer => answer[record] ? showRecordForm(answer[record]) : showAnswer({...answer, error: 'record_not_found'}), showAnswer);
		if (method == 'delete') // shows first what depends on this record
		{
			byId('answer').replaceChildren();
			return removeRecord('answer', key, payload()[record], showAnswer, showAnswer);
		}
		if (method == 'count') return callApi('GET', requestAddress(), {}, showAnswer, showAnswer);
		window[method + key](payload(), showAnswer, showAnswer);
	};
	show();
}

// The form made by showForm(), in common.js. When it is sent, the page receives the event "record"
function showRecordForm(record) {
	byId('record_form')?.remove();
	const box = addNode(byId('request'), 'div');
	box.id = 'record_form';
	window[(record.uuid ? 'edit' : 'create') + PAGE.key](box, record);
}
document.addEventListener('record', event => {
	const payload = {[TABLES[PAGE.key].record]: event.detail.record};
	byId('code').textContent = exampleCode(PAGE.method, payload);
	window[PAGE.method + PAGE.key](payload, showAnswer, showAnswer);
});

//========================================================================
// THE EXAMPLE CODE, ready to copy in a page that loads common.js and generated.js
//========================================================================
const requestAddress = () => `${apiUrl(TABLES[PAGE.key].server)}/${PAGE.method}/${TABLES[PAGE.key].record}/`;

function exampleCode(method, payload) {
	const {key} = PAGE;
	const {table, record} = TABLES[key];
	const text = JSON.stringify(payload);
	const http = {post: 'POST', put: 'PUT', delete: 'DELETE'}[method] ?? 'GET';
	const address = `// ${http} ${requestAddress()}${(http == 'GET') && (text != '{}') ? `?${new URLSearchParams(payload)}` : ''}\n`;
	const show = {
		search: `list${key}('results', answer.${table});`,
		my: `list${key}('results', answer.${table});`,
		get: `display${key}('results', answer.${record});`
	}[method] ?? 'console.log(answer);';
	if (method == 'count') return `${address}callApi('GET', apiUrl('${TABLES[key].server}') + '/count/${record}/', {}, answer => console.log(answer), showError);`;
	const form = {
		post: `// Show the form, in the element <div id="form"></div>\ncreate${key}('form');\n\n// When it is sent: event.detail.record holds what was typed\ndocument.addEventListener('record', event => post${key}({${record}: event.detail.record}, answer => console.log(answer), showError));\n\n// Or without a form:\n`,
		put: `// Read the record, then show its form\nget${key}({${record}: uuid}, answer => edit${key}('form', answer.${record}), showError);\n\n// Send only the fields that change, with the uuid\n`
	}[method] ?? '';
	const example = (method == 'post') && (text == '{}') ? `{${record}: {${Object.keys(TABLES[key].fields).filter(field => TABLES[key].fields[field].REQUIRED && (field != 'citizen_uuid')).map(field => `${field}: '...'`).join(', ')}}}`
		: (method == 'put') && (typeof payload[record] != 'object') ? `{${record}: {uuid: '${payload[record] ?? '...'}', ${Object.keys(TABLES[key].fields).find(field => TABLES[key].fields[field].LENGTH) ?? 'field'}: '...'}}`
		: ['get', 'delete'].includes(method) && !payload[record] ? `{${record}: '...'}` : text; // '...' = its uuid
	return `${address}${form}${method}${key}(${example}, answer => {\n	${show}\n}, showError);`;
}

//========================================================================
// THE ANSWER: shown as a page would show it, then as it was received
//========================================================================
function showAnswer(answer) {
	const {key} = PAGE;
	const {table, record} = TABLES[key];
	const box = byId('answer');
	box.replaceChildren();
	const wrong = Boolean(answer.error);
	addNode(box, 'h3', wrong ? `Refused: ${translate(answer.error)}` : 'Answer', wrong ? 'refusal' : '');
	if (answer.http_response_code === 0) addNode(box, 'p', 'No answer from the API. Is this page on a web server, and is the API installed? See “Install” at the top.');
	if (answer.error == 'login_required') addNode(box, 'p', 'Log in at the top of the page, then send the request again.');

	const records = answer[table] ?? (answer[record]?.uuid ? [answer[record]] : []);
	if (Array.isArray(records))
		for (const {uuid} of records) if (uuid) PAGE.uuids.add(uuid);
	if (typeof answer[record] == 'string') PAGE.uuids.add(answer[record]); // the uuid of the record just added
	if (Array.isArray(answer[table])) window['list' + key](box, answer[table]);
	else if (answer[record]?.uuid) window['display' + key](box, answer[record]);
	addNode(box, 'pre', JSON.stringify(answer, null, 2));
}

//========================================================================
// LOGGING IN, AND HOW TO INSTALL
//========================================================================
function showAccount() {
	const {sub, username} = readToken();
	byId('login').hidden = Boolean(sub);
	byId('account').hidden = !sub;
	byId('account_name').textContent = username ?? '';
	showPasskeys('passkeys', PASSKEY);
}
const isLogged = () => { byId('login').reset(); showAccount(); if (PAGE.key) showTable(PAGE.key, PAGE.method); };
const refuseLogin = answer => { byId('login_refusal').textContent = (answer.http_response_code === 0) ? 'No answer: see “Install”.' : translate(answer.error); };
byId('login').onsubmit = event => {
	event.preventDefault();
	byId('login_refusal').textContent = '';
	login(LOGIN, event.target.email.value, event.target.passwd.value, isLogged, refuseLogin);
};
byId('passkey').hidden = !hasPasskeys();
byId('passkey').onclick = () => {
	byId('login_refusal').textContent = '';
	loginWithPasskey(PASSKEY, isLogged, refuseLogin);
};
byId('logout').onclick = () => { logout(); showAccount(); if (PAGE.key) showTable(PAGE.key, PAGE.method); };

// The SQL that gives every right to a first administrator
function adminSql() {
	const rights = Object.values(TABLES).find(table => (table.table == 'administrators') && TABLES[`${table.server}_citizens`]);
	if (!rights) return '';
	const names = Object.keys(rights.fields).filter(field => field.startsWith('table_'));
	return `INSERT INTO \`${rights.server}\`.\`administrators\` (\`uuid\`, \`citizen_uuid\`${names.map(name => `, \`${name}\``).join('')})\nSELECT UUID(), \`uuid\`${', 4'.repeat(names.length)} FROM \`${rights.server}\`.\`citizens\` WHERE \`email\`='you@example.org';`;
}
const accounts = Object.values(TABLES).find(table => table.table == 'citizens');
byId('settings').textContent = `SetEnv MYSQL_HOST localhost\nSetEnv MYSQL_LOGIN ...\nSetEnv MYSQL_PASSWD ...\nSetEnv JWT_PUBLIC_KEYS ...\nSetEnv JWT_PRIVATE_KEY ...\nSetEnv ACCOUNTS_BASE ${accounts?.server ?? '...'}\nSetEnv PASSKEY_ORIGINS ${location.protocol.startsWith('http') ? location.origin : 'https://www.example.org'}\nSetEnv PASSWORD_URL ${location.protocol.startsWith('http') ? new URL('password.html', location.href).href : 'https://www.example.org/password.html'}\nSetEnv MAIL_FROM ...`;
byId('admin_sql').textContent = adminSql();
// Opened from the disk, the page shows the documentation and the code, but there is no server to answer
byId('install').open = location.protocol == 'file:';
byId('from_disk').hidden = location.protocol != 'file:';

showAccount();
addLanguageChoice(byId('languages'), () => { showAccount(); showTable(PAGE.key, PAGE.method); });
showTable(Object.keys(TABLES).find(key => TABLES[key].list) ?? Object.keys(TABLES)[0]);
