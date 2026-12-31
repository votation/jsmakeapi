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
// LOGGING IN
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
	return TRANSLATIONS[identifier] ?? String(identifier).split('.').at(-1).replace(/_uuid$/, '').replaceAll('_', ' ');
}

// Create an element. textContent and never innerHTML: a text written by another user must not run
function addNode(parent, tag, text = '', className = '') {
	const node = document.createElement(tag);
	node.textContent = text ?? '';
	node.className = className;
	parent.append(node);
	return node;
}

// A text in several languages is stored as {"en": "Hello", "fr": "Bonjour"}: show the language of the page, then of the browser, then the first one
function shownText(info, value) {
	if (!info.MULTILNG || !value) return value;
	try {
		const texts = JSON.parse(value);
		return texts[document.documentElement.lang.slice(0, 2)] ?? texts[navigator.language.slice(0, 2)] ?? Object.values(texts)[0] ?? '';
	}
	catch { return value; }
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
		for (const field of shown) addNode(line, 'td', shownText(fields[field], record[field]));
	}
}

// A RECORD
function showRecord(node, table, title, fields, record) {
	const list = addNode(newContainer(node, table, title), 'dl');
	for (const field in fields)
		if (field in record)
		{
			addNode(list, 'dt', translate(fields[field].TRANSLATION));
			addNode(list, 'dd', shownText(fields[field], record[field]));
		}
}

// A FORM: empty to add, filled to edit. Every field is checked before sending. The page then receives a "record" event:
//   document.addEventListener('record', event => postclub_outings({outing: event.detail.record}, ...));
// When editing, only the changed fields are in event.detail.record, with the uuid
function showForm(node, table, title, fields, record = {}) {
	const form = addNode(newContainer(node, table, title), 'form');
	form.noValidate = true; // the messages come from checkField(), the same in every browser
	const editing = Boolean(record.uuid);
	const isAdmin = readToken().roles?.administrator?.['table_' + table] >= 2;
	const inputs = {}, initials = {};
	for (const field in fields)
	{
		if (field == 'citizen_uuid') continue; // the owner is always the logged-in account
		const info = fields[field];
		inputs[field] = addInput(form, field, info, record[field], editing);
		initials[field] = readInput(inputs[field], info);
		// Fields that the API would refuse: reserved for administrators, or that never change once added
		const isPermanent = info.PERMANENT || ((info.TEST == 'uuid') && !info.EVOLUTIVE);
		inputs[field].disabled = (info.READONLY && !isAdmin) || (editing && isPermanent);
	}
	addNode(form, 'button', translate('save'));

	form.onsubmit = event => {
		event.preventDefault();
		const names = Object.keys(inputs).filter(field => !inputs[field].disabled && !(editing && (readInput(inputs[field], fields[field]) === initials[field])));
		const wrong = names.filter(field => !checkInput(inputs[field], fields[field]));
		if (wrong.length) return inputs[wrong[0]].focus();

		const values = {};
		for (const field of names)
		{
			const value = readInput(inputs[field], fields[field]);
			if (value !== '') values[field] = value;
			else if (editing) values[field] = null; // the field has been emptied
		}
		if (editing) values.uuid = record.uuid;
		form.dispatchEvent(new CustomEvent('record', {bubbles: true, detail: {table, record: values}}));
	};
}

// info comes from generated.js: ENUM = possible choices, LENGTH = maximum length, REQUIRED = required, TEST = type
function addInput(form, field, info, value, editing) {
	const label = addNode(form, 'label', translate(info.TRANSLATION));
	const target = linkedTable(info);
	const input = target ? addLinkInput(label, target, value ?? '') : addNode(label, info.ENUM ? 'select' : (info.LENGTH > 255 ? 'textarea' : 'input'));
	if (info.ENUM)
	{
		if (!info.REQUIRED && (info.NULLABLE == 'YES')) input.append(new Option('', ''));
		for (const choice of info.ENUM.split('|')) input.append(new Option(choice, choice));
	}
	else if (!target && (input.tagName == 'INPUT')) input.type = (field == 'passwd') ? 'password' : ({date: 'date', datetime: 'datetime-local', int: 'number', decimal: 'number', boolean: 'checkbox'}[info.TEST] ?? 'text');
	if (input.type == 'number') input.step = (info.TEST == 'int') ? 1 : 'any';
	if (input.type == 'datetime-local') input.step = 1; // to keep the seconds
	input.name = field;
	// An empty secret field means "unchanged" when editing: the API never sends it back
	input.required = Boolean(info.REQUIRED || (editing && (info.NULLABLE == 'NO'))) && !(editing && info.SECRET);
	if (input.type == 'checkbox') input.checked = Boolean(Number(value ?? info.DEFAULT ?? 0));
	else if (!target) input.value = value ?? (editing ? '' : info.DEFAULT) ?? '';

	addNode(label, 'small', '', 'refusal').setAttribute('role', 'alert');
	input.onchange = () => checkInput(input, info);
	return input;
}

// CHOOSING A LINKED RECORD BY ITS NAME
// The table a field points to, taken from TABLES in generated.js. undefined if the account cannot read it: the identifier is then typed by hand
function linkedTable(info) {
	const [server, table, field] = (info.REFERENCE ?? '').split('.');
	const target = (typeof TABLES == 'undefined') ? undefined : TABLES[`${server}_${table}`];
	if (!target || (field != 'uuid') || !nameField(target)) return undefined;
	const account = readToken();
	const canRead = (target.read == 'visitor') || ((target.read == 'citizen') && account.sub) || (account.roles?.administrator?.['table_' + table] >= 1);
	return canRead ? target : undefined;
}

// The field that names a record: the first text that everyone may read (username, title, name...)
function nameField(target) {
	return Object.keys(target.fields).find(field => {
		const info = target.fields[field];
		return (info.LENGTH || info.MULTILNG) && !info.SECRET && ((target.type != 'PERSONAL') || info.PUBLIC);
	});
}

// A list of names. A search box is added when the table is too long to be shown whole, or may only be searched
function addLinkInput(label, target, value) {
	const name = nameField(target);
	const search = addNode(label, 'input');
	const select = addNode(label, 'select');
	search.type = 'search';
	search.placeholder = checkMessage('search');
	const showSearch = shown => search.style.display = shown ? '' : 'none';
	showSearch(!target.list);
	select.append(new Option('', ''));
	const refuse = answer => label.querySelector('.refusal').textContent = translate(answer.error);

	// The record already chosen: its identifier at once, its name when the API answers
	if (value)
	{
		const chosen = new Option(value, value, true, true);
		select.append(chosen);
		callApi('GET', `${apiUrl(target.server)}/get/${target.record}/${value}/`, {}, answer => {
			if (answer[target.record]) chosen.text = shownText(target.fields[name], answer[target.record][name]);
		}, () => {}); // a record that may not be read keeps its identifier
	}

	let last = 0; // only the answer to the last search counts
	function load(criteria) {
		const current = ++last;
		callApi('GET', `${apiUrl(target.server)}/search/${target.record}/`, {...criteria, ...(target.list ? {_limit: 100, _order: name} : {})}, answer => {
			if (current != last) return;
			if (answer.total > 100) showSearch(true);
			const records = answer[target.table] ?? [];
			const names = records.map(record => shownText(target.fields[name], record[name]));
			for (const option of [...select.options]) if (option.value && !option.selected) option.remove();
			records.forEach((record, i) => {
				if (record.uuid == select.value) return;
				const isTwin = names.indexOf(names[i]) != names.lastIndexOf(names[i]); // two records with the same name
				select.append(new Option(isTwin ? `${names[i]} (${record.uuid.slice(0, 8)})` : names[i], record.uuid));
			});
			label.querySelector('.refusal').textContent = (search.value && !records.length) ? checkMessage('nothing') : '';
		}, refuse);
	}
	let timer;
	search.oninput = () => {
		clearTimeout(timer);
		timer = setTimeout(() => { if (search.value || target.list) load(search.value ? {[name]: search.value} : {}); }, 400);
	};
	search.onkeydown = event => { if (event.key == 'Enter') event.preventDefault(); }; // Enter must not send the form
	if (target.list) load({});
	return select;
}

// The value of an input, written the way the API expects it. '' when it is empty
function readInput(input, info) {
	if (input.type == 'checkbox') return input.checked ? 1 : 0;
	if (input.value === '') return '';
	if (info.TEST == 'int') return Number(input.value);
	if (info.TEST == 'datetime') return input.value.replace('T', ' ').slice(0, 19).padEnd(19, ':00');
	return input.value;
}

// Check an input and write the reason of the refusal under it. Returns true if all is well
function checkInput(input, info) {
	let refusal;
	if (input.validity.badInput) refusal = checkMessage(info.TEST); // text in a number, unfinished date
	else refusal = checkField({...info, REQUIRED: input.required}, readInput(input, info));
	input.parentNode.querySelector('.refusal').textContent = refusal;
	input.setAttribute('aria-invalid', Boolean(refusal));
	return !refusal;
}

//========================================================================
// CHECKING BEFORE SENDING
//========================================================================
// The same rules as the API, to explain a mistake before anything is sent.
// The API checks everything again: a page can be bypassed, the API cannot.

// The messages. To change or translate one: TRANSLATIONS.check_required = '...'
// For the format of one field only: TRANSLATIONS['club.citizens.email.format'] = '...'
const CHECK_MESSAGES = {
	required: 'This field is required.',
	choice: 'This choice is not in the list.',
	length: 'This text is too long: {limit} characters at most.',
	format: 'This text does not have the expected format.',
	uuid: 'This is not the identifier of a record.',
	int: 'Write a whole number.',
	decimal: 'Write a number.',
	boolean: 'Answer yes or no.',
	date: 'This date does not exist.',
	datetime: 'This date or time does not exist.',
	search: 'Search by name',
	nothing: 'Nothing found. Write the whole name, or at least 5 letters of it.',
	json: 'Write valid JSON, for example {"en": "Hello"}',
	'>=': 'The minimum is {limit}.',
	'<=': 'The maximum is {limit}.',
	'>': 'The value must be greater than {limit}.',
	'<': 'The value must be less than {limit}.'
};
function checkMessage(reason, limit = '') {
	return (TRANSLATIONS['check_' + reason] ?? CHECK_MESSAGES[reason]).replace('{limit}', limit);
}

// The check of each type, named by TEST in generated.js
const CHECK_TYPES = {
	uuid: value => /^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value),
	int: value => Number.isInteger(value) && (value >= -2147483648) && (value <= 2147483647),
	decimal: value => /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(value),
	boolean: value => [0, 1, '0', '1', true, false].includes(value),
	date: value => /^\d{4}-\d\d-\d\d$/.test(value) && isRealDate(value),
	datetime: value => /^\d{4}-\d\d-\d\d ([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(value) && isRealDate(value.slice(0, 10)),
	json: value => { try { return JSON.parse(value) !== null; } catch { return false; } }
};
function isRealDate(day) { // refuses February 31
	const date = new Date(day + 'T00:00:00Z');
	return !isNaN(date) && (date.toISOString().slice(0, 10) == day);
}

// CHECK A VALUE: returns the reason of the refusal, '' if all is well. info = the line of the field in FIELDS_...
function checkField(info, value) {
	if ((value === '') || (value === null) || (value === undefined)) return info.REQUIRED ? checkMessage('required') : '';
	if (info.ENUM && !info.ENUM.split('|').includes(value)) return checkMessage('choice');
	// MySQL counts characters in a varchar, and bytes in a text
	const length = info.BYTES ? new TextEncoder().encode(value).length : [...String(value)].length;
	if (length > info.LENGTH) return checkMessage('length', info.LENGTH);
	if (info.PATTERN && !matches(info, value)) return TRANSLATIONS[info.TRANSLATION + '.format'] ?? checkMessage('format');
	if (info.TEST && !CHECK_TYPES[info.TEST](value)) return checkMessage(info.TEST);
	for (const [sign, limit] of readLimits(info))
		if (!{'>=': value >= limit, '<=': value <= limit, '>': value > limit, '<': value < limit}[sign]) return checkMessage(sign, limit);
	return '';
}

// PATTERN is a regular expression, written in a CHECK of the SQL. Like MySQL, it ignores capitals unless EXACT_CASE
function matches(info, value) {
	try { return new RegExp(info.PATTERN, info.EXACT_CASE ? 'u' : 'iu').test(value); }
	catch { return true; } // an expression that JavaScript does not know: the API will answer
}

// The limits of a number: "((`places` >= 1) && (`places` <= 100))" gives [['>=', 1], ['<=', 100]]
function readLimits(info) {
	if (!info.CONSTRAINT || info.CONSTRAINT.includes(' or ')) return []; // too complicated here: the API will answer
	return [...info.CONSTRAINT.matchAll(/` (>=|<=|>|<) (-?\(?[\d.]+\)?)\)/g)].map(([, sign, limit]) => [sign, Number(limit.replace(/[()]/g, ''))]);
}

// CHECK A WHOLE RECORD, for a page that has its own form: returns {field: reason of the refusal}, empty if all is well
//   const refusals = checkRecord(FIELDS_club_outings, {title: 'Lake', places: 200}); // {places: 'The maximum is 100.', day: 'This field is required.', ...}
// With a uuid the record is being edited: missing fields keep their value
function checkRecord(fields, record) {
	const refusals = {};
	for (const field in fields)
	{
		if ((field == 'citizen_uuid') || (record.uuid && !(field in record))) continue;
		const refusal = checkField({...fields[field], REQUIRED: fields[field].REQUIRED || (record.uuid && (fields[field].NULLABLE == 'NO'))}, record[field]);
		if (refusal) refusals[field] = refusal;
	}
	return refusals;
}
