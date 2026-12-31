// SHARED FUNCTIONS CALLED BY generated.js
// The page first gives the address of the APIs, where {server} is replaced by the name of the database:
//   <script>const API_BASE = 'https://{server}.example.org/apiV1';</script>
//   <script src="lib/common.js"></script>
//   <script src="lib/generated.js"></script>

//========================================================================
// CALLING THE APIS
//========================================================================
// CALL AN API: callbackSuccess receives the answer if all goes well, callbackError the reason of the refusal or failure.
// This is the only place data leaves from. payload: {title: 'x'} to search, {outing: {title: 'x'}} to add or edit
async function callApi(method, uri, payload = {}, callbackSuccess = () => {}, callbackError = showError) {
	const data = new URLSearchParams();
	for (const name in payload) data.set(name, (typeof payload[name] === 'object') ? JSON.stringify(payload[name]) : payload[name]);
	const headers = {};
	const token = localStorage.getItem('jwt');
	if (token && isOurServer(uri)) headers.Authorization = 'Bearer ' + token;

	let answer;
	try {
		if (method == 'GET') answer = await fetch(data.size ? uri + '?' + data : uri, {headers});
		else answer = await fetch(uri, {method, headers, body: data});
		answer = await answer.json();
	}
	catch { answer = {http_response_code: 0, error: 'network_error'}; }
	if (answer.error == 'invalid_token_login_again') localStorage.removeItem('jwt'); // expired token: log in again
	if (answer.http_response_code == 200) callbackSuccess(answer);
	else callbackError(answer);
}

// The login token only goes to our own APIs, never to another site
function isOurServer(uri) {
	const pattern = new URL(API_BASE.replaceAll('{server}', 'server'), location.href);
	const url = new URL(uri, location.href);
	const rest = host => host.split('.').slice(1).join('.'); // shop.example.org and club.example.org are both in example.org
	return (url.protocol == pattern.protocol) && ((url.host == pattern.host) || (API_BASE.includes('//{server}.') && (rest(url.host) == rest(pattern.host))));
}

// Show a refusal. Replace it in the page with something nicer
function showError(answer) {
	alert(translate(answer.error));
}

//========================================================================
// SE CONNECTER
//========================================================================
// uri = address of lib/login.php
function login(uri, email, passwd, callbackSuccess, callbackError) {
	callApi('POST', uri, {email, passwd}, answer => {
		localStorage.setItem('jwt', answer.jwt);
		callbackSuccess(readToken());
	}, callbackError);
}

function logout() {
	localStorage.removeItem('jwt');
}

// Read the content of the token: {sub: uuid of the account, username, roles}. Empty object for a visitor.
// The content proves nothing, it is for display only: the API checks the signature.
function readToken() {
	try {
		const text = atob(localStorage.getItem('jwt').split('.')[1].replaceAll('-', '+').replaceAll('_', '/'));
		return JSON.parse(new TextDecoder().decode(Uint8Array.from(text, letter => letter.charCodeAt(0))));
	}
	catch { return {}; }
}

//========================================================================
// SHOWING RECORDS
//========================================================================
// node: element of the page or its id. fields: the FIELDS_... list of the table, in generated.js

// Translated texts: {identifier: 'text'}. Without a translation, the identifier is made readable
const TRANSLATIONS = {};
function translate(identifier) {
	return TRANSLATIONS[identifier] ?? String(identifier).split('.').at(-1).replaceAll('_', ' ');
}

// Create an element. textContent and never innerHTML: a text written by another user must not run
function addNode(parent, tag, text = '', className = '') {
	const node = document.createElement(tag);
	node.textContent = text ?? '';
	node.className = className;
	parent.append(node);
	return node;
}

function newContainer(node, table, title) {
	const container = addNode((typeof node === 'string') ? document.getElementById(node) : node, 'section', '', 'container ' + table);
	addNode(container, 'h2', translate(title));
	return container;
}

// A LIST: one line per record, one column per field sent back by the API
function showList(node, table, title, fields, records) {
	const list = addNode(newContainer(node, table, title), 'table');
	const shown = Object.keys(fields).filter(field => records.some(record => field in record));
	const header = addNode(list, 'tr');
	for (const field of shown) addNode(header, 'th', translate(fields[field].TRANSLATION));
	for (const record of records)
	{
		const line = addNode(list, 'tr');
		for (const field of shown) addNode(line, 'td', record[field]);
	}
}

// A RECORD
function showRecord(node, table, title, fields, record) {
	const list = addNode(newContainer(node, table, title), 'dl');
	for (const field in fields)
		if (field in record)
		{
			addNode(list, 'dt', translate(fields[field].TRANSLATION));
			addNode(list, 'dd', record[field]);
		}
}

// A FORM: empty to add, filled to edit. When it is sent, the page receives a "record" event:
//   document.addEventListener('record', event => postclub_outings({outing: event.detail.record}, ...));
function showForm(node, table, title, fields, record = {}) {
	const form = addNode(newContainer(node, table, title), 'form');
	for (const field in fields)
		if (field != 'citizen_uuid') addInput(form, field, fields[field], record[field]); // the owner is always the logged-in account
	addNode(form, 'button', translate('save'));
	form.onsubmit = event => {
		event.preventDefault();
		const values = Object.fromEntries([...new FormData(form)].filter(([, value]) => value !== ''));
		for (const field in values)
			if (fields[field].TEST == 'int') values[field] = Number(values[field]);
			else if (fields[field].TEST == 'datetime') values[field] = values[field].replace('T', ' ').padEnd(19, ':00');
		if (record.uuid) values.uuid = record.uuid;
		form.dispatchEvent(new CustomEvent('record', {bubbles: true, detail: {table, record: values}}));
	};
}

// info comes from generated.js: ENUM = possible choices, LENGTH = maximum length, REQUIRED = required, TEST = type
function addInput(form, field, info, value) {
	const label = addNode(form, 'label', translate(info.TRANSLATION));
	const input = addNode(label, info.ENUM ? 'select' : (info.LENGTH > 255 ? 'textarea' : 'input'));
	if (info.ENUM)
		for (const choice of info.ENUM.split('|')) input.append(new Option(choice, choice));
	else if (input.tagName == 'INPUT') input.type = (field == 'passwd') ? 'password' : ({date: 'date', datetime: 'datetime-local', int: 'number'}[info.TEST] ?? 'text');
	if (info.LENGTH) input.maxLength = Math.min(info.LENGTH, 1000000);
	input.name = field;
	input.required = Boolean(info.REQUIRED);
	input.value = value ?? info.DEFAULT ?? '';
}
