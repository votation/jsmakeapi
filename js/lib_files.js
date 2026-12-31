// COPY OF THE FILES OF lib/, to put them in the archive. Written by test/copy_lib.js: do not edit it by hand
const LIB_FILES = {
'lib/common.js': `// SHARED FUNCTIONS CALLED BY generated.js
// The page first gives the address of the APIs, where {server} is replaced by the name of the database:
//   <script>const API_BASE = 'https://{server}.example.org/apiV1';</script>
// and, if some fields hold files, where to send them and where to read them:
//   <script>const FILES = {upload: 'lib/upload.php', folder: 'files'};</script>
//   <script src="lib/common.js"></script>
//   <script src="lib/generated.js"></script>

//========================================================================
// CALLING THE APIS
//========================================================================
// CALL AN API: callbackSuccess receives the answer if all goes well, callbackError the reason of the refusal or failure.
// This is the only place data leaves from. payload: {title: 'x'} to search, {outing: {title: 'x'}} to add or edit
async function callApi(method, uri, payload = {}, callbackSuccess = () => {}, callbackError = showError) {
	const isFile = payload instanceof FormData;
	const data = isFile ? payload : new URLSearchParams();
	if (!isFile) for (const name in payload) data.set(name, (typeof payload[name] === 'object') ? JSON.stringify(payload[name]) : payload[name]);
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

// ADD A VALUE TO THE PAGE, in the way that suits its kind: a photo, a link, an amount with its currency...
function addValue(parent, tag, field, info, record) {
	const value = record[field];
	const node = addNode(parent, tag);
	if (!value) node.textContent = value ?? '';
	else if (info.FILE && fileAddress(value)) addFile(node, value);
	else if (info.URL && /^https?:\\/\\//i.test(value)) addLink(node, value, value);
	else if (info.CURRENCY || !info.MONEY || !record[field + '_currency']) node.textContent = shownText(info, value);
	else node.textContent = shownAmount(value, record[field + '_currency']);
	if (value && Object.keys(info).some(word => word.startsWith('CODE_'))) Object.assign(node.style, {fontFamily: 'monospace', whiteSpace: 'pre-wrap'});
	if (value && info.COLOR) node.style.borderLeft = \`1.5em solid \${value}\`;
	return node;
}

function addLink(parent, address, text) {
	const link = addNode(parent, 'a', text);
	link.href = address;
	link.target = '_blank';
	link.rel = 'noopener noreferrer'; // the other site does not learn where the visitor comes from
	return link;
}

// 1234.5 and EUR: "€1,234.50" or "1 234,50 €", depending on the language of the page
function shownAmount(value, currency) {
	try { return new Intl.NumberFormat(document.documentElement.lang || undefined, {style: 'currency', currency}).format(value); }
	catch { return \`\${value} \${currency}\`; }
}

// The address of a file received by lib/upload.php, '' if this is not the name of a file
function fileAddress(name) {
	return ((typeof FILES != 'undefined') && /^[0-9a-f]{32}\\.\\w+$/.test(name)) ? \`\${FILES.folder}/\${name}\` : '';
}
function addFile(parent, name) {
	const extension = name.split('.')[1];
	const isPhoto = ['jpg', 'png', 'webp'].includes(extension);
	const link = addLink(parent, fileAddress(name), isPhoto ? '' : extension.toUpperCase());
	if (isPhoto) Object.assign(addNode(link, 'img'), {src: fileAddress(name), alt: '', loading: 'lazy'}).style.maxHeight = '6em';
	return link;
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
		for (const field of shown) addValue(line, 'td', field, fields[field], record);
	}
}

// A RECORD
function showRecord(node, table, title, fields, record) {
	const list = addNode(newContainer(node, table, title), 'dl');
	for (const field in fields)
		if (field in record)
		{
			addNode(list, 'dt', translate(fields[field].TRANSLATION));
			addValue(list, 'dd', field, fields[field], record);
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
		const isLocked = Boolean((info.READONLY && !isAdmin) || (editing && isPermanent));
		for (const control of controls(inputs[field])) control.disabled = isLocked;
	}
	// Without this, leaving a field shows its message, which moves the button before the click ends: the click would be lost
	addNode(form, 'button', translate('save')).onmousedown = event => event.preventDefault();

	form.onsubmit = event => {
		event.preventDefault();
		const names = Object.keys(inputs).filter(field => !inputs[field].disabled && !(editing && (readInput(inputs[field], fields[field]) === initials[field])));
		const wrong = names.filter(field => !checkInput(inputs[field], fields[field]));
		if (wrong.length) return controls(inputs[wrong[0]]).find(control => control.offsetParent)?.focus(); // the first one that can be seen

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

// Some fields have several controls, one text box per language for example. Only one, given by addInput(), holds the value to send
const controls = input => [...input.closest('label').querySelectorAll('input, select, textarea, button')];

// info comes from generated.js: ENUM = possible choices, LENGTH = maximum length, REQUIRED = required, TEST = type,
// and the words written between brackets in the SQL: MULTILNG, FILE, COLOR, CURRENCY, PHONE, CODE_HTML...
function addInput(form, field, info, value, editing) {
	const label = addNode(form, 'label', translate(info.TRANSLATION));
	const target = linkedTable(info);
	const code = Object.keys(info).find(word => word.startsWith('CODE_'));
	const special = target ? () => addLinkInput(label, target, value ?? '')
		: info.MULTILNG ? () => addLanguagesInput(label, value ?? '')
		: (info.FILE && (typeof FILES != 'undefined')) ? () => addFileInput(label, info, value ?? '')
		: info.COLOR ? () => addColorInput(label, value ?? (editing ? '' : info.DEFAULT) ?? '')
		: info.CURRENCY ? () => addCurrencyInput(label, value ?? (editing ? '' : info.DEFAULT) ?? '') : undefined;
	const input = special ? special() : addNode(label, info.ENUM ? 'select' : ((info.LENGTH > 255) && !info.URL && !info.EMAIL ? 'textarea' : 'input'));
	if (special) {} // already filled in
	else if (info.ENUM)
	{
		if (!info.REQUIRED && (info.NULLABLE == 'YES')) input.append(new Option('', ''));
		for (const choice of info.ENUM.split('|')) input.append(new Option(choice, choice));
	}
	else if (input.tagName == 'INPUT') input.type = (field == 'passwd') ? 'password' : ({date: 'date', datetime: 'datetime-local', int: 'number', decimal: 'number', boolean: 'checkbox'}[info.TEST] ?? (info.EMAIL ? 'email' : info.PHONE ? 'tel' : info.URL ? 'url' : 'text'));
	if (info.DIGITS) input.inputMode = 'numeric'; // the number keyboard of a phone
	if (info.PHONE) input.placeholder = '+14155550123';
	if (code)
	{
		Object.assign(input, {rows: 12, spellcheck: false});
		Object.assign(input.style, {width: '100%', fontFamily: 'monospace'});
	}
	if (input.type == 'number') input.step = (info.TEST == 'int') ? 1 : 'any';
	if (input.type == 'datetime-local') input.step = 1; // to keep the seconds
	input.name = field;
	// An empty secret field means "unchanged" when editing: the API never sends it back
	input.required = Boolean(info.REQUIRED || (editing && (info.NULLABLE == 'NO'))) && !(editing && info.SECRET);
	if (input.type == 'checkbox') input.checked = Boolean(Number(value ?? info.DEFAULT ?? 0));
	else if (!special) input.value = value ?? (editing ? '' : info.DEFAULT) ?? '';

	addNode(label, 'small', '', 'refusal').setAttribute('role', 'alert');
	input.onchange = () => {
		if (info.PHONE) input.value = readInput(input, info); // show the number as it will be saved
		checkInput(input, info);
	};
	return input;
}

// A hidden control that holds the value of the visible ones
function addHidden(label, value) {
	const input = addNode(label, 'input');
	input.type = 'hidden';
	input.value = value;
	return input;
}

// A TEXT IN SEVERAL LANGUAGES: one box per language of the site, stored together as {"en": "Hello", "fr": "Bonjour"}
function addLanguagesInput(label, value) {
	const languages = (typeof LANGUAGES == 'undefined') ? ['en'] : LANGUAGES;
	let texts;
	try { texts = JSON.parse(value) ?? {}; }
	catch { texts = value ? {[languages[0]]: value} : {}; }
	const hidden = addHidden(label, value);
	// A language that the site no longer has keeps its text
	for (const language of new Set([...languages, ...Object.keys(texts)]))
	{
		const name = languageName(language);
		addNode(label, 'small', name).style.display = 'block';
		const box = addNode(label, 'textarea', texts[language]);
		box.lang = language;
		box.rows = 2;
		box.setAttribute('aria-label', \`\${label.firstChild.textContent}, \${name}\`);
		box.oninput = () => {
			if (box.value) texts[language] = box.value;
			else delete texts[language];
			hidden.value = Object.keys(texts).length ? JSON.stringify(texts) : '';
		};
		box.onchange = () => hidden.onchange();
	}
	return hidden;
}
function languageName(code) {
	try { return new Intl.DisplayNames([document.documentElement.lang || 'en'], {type: 'language'}).of(code); }
	catch { return code; }
}

// A COLOR: written by hand, or chosen in the palette of the browser
function addColorInput(label, value) {
	const input = addNode(label, 'input');
	const palette = addNode(label, 'input');
	palette.type = 'color';
	palette.setAttribute('aria-label', label.firstChild.textContent);
	input.placeholder = '#1e90ff';
	input.value = value;
	const show = () => { if (/^#[0-9a-f]{6}$/i.test(input.value)) palette.value = input.value; };
	input.oninput = show;
	palette.oninput = () => { input.value = palette.value; input.onchange(); };
	show();
	return input;
}

// A CURRENCY: EUR, USD... with its name in the language of the page. The browser knows the list
function addCurrencyInput(label, value) {
	const select = addNode(label, 'select');
	const names = new Intl.DisplayNames([document.documentElement.lang || 'en'], {type: 'currency'});
	select.append(new Option('', ''));
	for (const code of new Set([...(value ? [value] : []), ...Intl.supportedValuesOf('currency')])) select.append(new Option(\`\${code} \${names.of(code)}\`, code));
	select.value = value;
	return select;
}

// A FILE: sent as soon as it is chosen, to lib/upload.php, which gives it a name. The record only holds this name
function addFileInput(label, info, value) {
	const extensions = info.PATTERN?.match(/\\(([\\w|]+)\\)\\$$/)?.[1].split('|') ?? [];
	const chooser = addNode(label, 'input');
	chooser.type = 'file';
	chooser.accept = extensions.map(name => '.' + name).concat(extensions.includes('jpg') ? '.jpeg' : []).join(',');
	const shown = addNode(label, 'span');
	const hidden = addHidden(label, value);
	// refusal: why the record cannot be sent for now, read by checkInput()
	const update = (name, refusal = '') => {
		hidden.value = name;
		hidden.dataset.refusal = refusal;
		shown.replaceChildren();
		if (name)
		{
			addFile(shown, name);
			const remove = addNode(shown, 'button', '×');
			Object.assign(remove, {type: 'button', title: checkMessage('remove'), onclick: () => update('')});
		}
		hidden.onchange?.();
	};
	let last = 0; // only the last file chosen counts
	chooser.onchange = () => {
		const file = chooser.files[0];
		if (!file) return;
		chooser.value = ''; // so that the same file can be chosen again
		const extension = file.name.split('.').pop().toLowerCase().replace('jpeg', 'jpg');
		if (extensions.length && !extensions.includes(extension)) return update(hidden.value, checkMessage('extension', extensions.join(', ')));
		const current = ++last;
		const data = new FormData();
		data.set('file', file);
		update(hidden.value, checkMessage('sending'));
		callApi('POST', FILES.upload, data, answer => { if (current == last) update(answer.file); }, answer => { if (current == last) update(hidden.value, translate(answer.error)); });
	};
	update(value);
	return hidden;
}

// CHOOSING A LINKED RECORD BY ITS NAME
// The table a field points to, taken from TABLES in generated.js. undefined if the account cannot read it: the identifier is then typed by hand
function linkedTable(info) {
	const [server, table, field] = (info.REFERENCE ?? '').split('.');
	const target = (typeof TABLES == 'undefined') ? undefined : TABLES[\`\${server}_\${table}\`];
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
		callApi('GET', \`\${apiUrl(target.server)}/get/\${target.record}/\${value}/\`, {}, answer => {
			if (answer[target.record]) chosen.text = shownText(target.fields[name], answer[target.record][name]);
		}, () => {}); // a record that may not be read keeps its identifier
	}

	let last = 0; // only the answer to the last search counts
	function load(criteria) {
		const current = ++last;
		callApi('GET', \`\${apiUrl(target.server)}/search/\${target.record}/\`, {...criteria, ...(target.list ? {_limit: 100, _order: name} : {})}, answer => {
			if (current != last) return;
			if (answer.total > 100) showSearch(true);
			const records = answer[target.table] ?? [];
			const names = records.map(record => shownText(target.fields[name], record[name]));
			for (const option of [...select.options]) if (option.value && !option.selected) option.remove();
			records.forEach((record, i) => {
				if (record.uuid == select.value) return;
				const isTwin = names.indexOf(names[i]) != names.lastIndexOf(names[i]); // two records with the same name
				select.append(new Option(isTwin ? \`\${names[i]} (\${record.uuid.slice(0, 8)})\` : names[i], record.uuid));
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
	// 0033 (0)6 12-34-56-78 becomes +33612345678
	if (info.PHONE) return input.value.replace(/\\(0\\)|[\\s.()\\/-]/g, '').replace(/^00/, '+');
	if (info.TEST == 'datetime') return input.value.replace('T', ' ').slice(0, 19).padEnd(19, ':00');
	return input.value;
}

// Check an input and write the reason of the refusal under it. Returns true if all is well
function checkInput(input, info) {
	let refusal;
	if (input.dataset.refusal) refusal = input.dataset.refusal; // a file being sent, or refused
	else if (input.validity.badInput) refusal = checkMessage(info.TEST); // text in a number, unfinished date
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
	bytes: 'This text is too long: {limit} bytes at most. A letter takes 1 to 4 bytes.',
	format: 'This text does not have the expected format.',
	email: 'Write an e-mail address: name@example.org',
	phone: 'Write the number with the code of the country: +14155550123',
	url: 'Write a whole address: https://www.example.org',
	domain: 'Write a domain name: example.org',
	digits: 'Write only digits.',
	color: 'Write a color: #1e90ff',
	decimals: 'Write {limit} digits at most after the point.',
	past: 'This date must not be in the future.',
	future: 'This date must not be in the past.',
	extension: 'Choose a file of this kind: {limit}.',
	sending: 'The file is being sent...',
	remove: 'Remove the file',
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
	uuid: value => /^[a-f\\d]{8}(-[a-f\\d]{4}){3}-[a-f\\d]{12}$/i.test(value),
	int: value => Number.isInteger(value) && (value >= -2147483648) && (value <= 2147483647),
	decimal: value => /^[+-]?(\\d+\\.?\\d*|\\.\\d+)(e[+-]?\\d+)?$/i.test(value),
	boolean: value => [0, 1, '0', '1', true, false].includes(value),
	date: value => /^\\d{4}-\\d\\d-\\d\\d$/.test(value) && isRealDate(value),
	datetime: value => /^\\d{4}-\\d\\d-\\d\\d ([01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d$/.test(value) && isRealDate(value.slice(0, 10)),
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
	if (length > info.LENGTH) return checkMessage(info.BYTES ? 'bytes' : 'length', info.LENGTH);
	if (info.PATTERN && !matches(info, value)) return TRANSLATIONS[info.TRANSLATION + '.format'] ?? checkMessage(['EMAIL', 'PHONE', 'URL', 'DOMAIN', 'DIGITS', 'COLOR'].find(word => info[word])?.toLowerCase() ?? 'format');
	if (info.TEST && !CHECK_TYPES[info.TEST](value)) return checkMessage(info.TEST);
	if (String(value).split('.')[1]?.length > info.DECIMALS) return checkMessage('decimals', info.DECIMALS); // MySQL would round it
	if (info.PAST && (value > now(value.length))) return checkMessage('past');
	if (info.FUTURE && (value < now(value.length))) return checkMessage('future');
	for (const [sign, limit] of readLimits(info))
		if (!{'>=': value >= limit, '<=': value <= limit, '>': value > limit, '<': value < limit}[sign]) return checkMessage(sign, limit);
	return '';
}

// The date of the visitor, 2026-12-31, or with the time, 2026-12-31 18:30:00
function now(length) {
	const date = new Date();
	return new Date(date - date.getTimezoneOffset() * 60000).toISOString().replace('T', ' ').slice(0, length);
}

// PATTERN is a regular expression, written in a CHECK of the SQL. Like MySQL, it ignores capitals unless EXACT_CASE
function matches(info, value) {
	try { return new RegExp(info.PATTERN, info.EXACT_CASE ? 'u' : 'iu').test(value); }
	catch { return true; } // an expression that JavaScript does not know: the API will answer
}

// The limits of a number or a date: "((\`places\` >= 1) && (\`places\` <= 100))" gives [['>=', 1], ['<=', 100]]
function readLimits(info) {
	if (!info.CONSTRAINT || info.CONSTRAINT.includes(' or ')) return []; // too complicated here: the API will answer
	return [...info.CONSTRAINT.matchAll(/\` (>=|<=|>|<) (-?\\(?[\\d.]+\\)?|'[^']+')\\)/g)].map(([, sign, limit]) => [sign, limit.startsWith("'") ? limit.slice(1, -1) : Number(limit.replace(/[()]/g, ''))]);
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
`,

'lib/explorer.js': `// THE HOME PAGE OF THE APIS: choose a table and a method, read the example code, send the request, see the answer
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
	count: ['Count (GET)', 'Count']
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
	const {server, table, type, read} = TABLES[key];
	const main = byId('main');
	main.replaceChildren();
	addNode(main, 'h2', \`\${table}, on the server \${server}\`);
	addNode(main, 'p', \`\${type ? \`[\${type}] \` : ''}Read by: \${READERS[read]}.\`);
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
		const input = addField(\`uuid of the \${record}\`, record, [...PAGE.uuids][0]);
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
		if ((method == 'delete') && !confirm(\`Delete this \${record}?\`)) return;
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
const requestAddress = () => \`\${apiUrl(TABLES[PAGE.key].server)}/\${PAGE.method}/\${TABLES[PAGE.key].record}/\`;

function exampleCode(method, payload) {
	const {key} = PAGE;
	const {table, record} = TABLES[key];
	const text = JSON.stringify(payload);
	const http = {post: 'POST', put: 'PUT', delete: 'DELETE'}[method] ?? 'GET';
	const address = \`// \${http} \${requestAddress()}\${(http == 'GET') && (text != '{}') ? \`?\${new URLSearchParams(payload)}\` : ''}\\n\`;
	const show = {
		search: \`list\${key}('results', answer.\${table});\`,
		my: \`list\${key}('results', answer.\${table});\`,
		get: \`display\${key}('results', answer.\${record});\`
	}[method] ?? 'console.log(answer);';
	if (method == 'count') return \`\${address}callApi('GET', apiUrl('\${TABLES[key].server}') + '/count/\${record}/', {}, answer => console.log(answer), showError);\`;
	const form = {
		post: \`// Show the form, in the element <div id="form"></div>\\ncreate\${key}('form');\\n\\n// When it is sent: event.detail.record holds what was typed\\ndocument.addEventListener('record', event => post\${key}({\${record}: event.detail.record}, answer => console.log(answer), showError));\\n\\n// Or without a form:\\n\`,
		put: \`// Read the record, then show its form\\nget\${key}({\${record}: uuid}, answer => edit\${key}('form', answer.\${record}), showError);\\n\\n// Send only the fields that change, with the uuid\\n\`
	}[method] ?? '';
	const example = (method == 'post') && (text == '{}') ? \`{\${record}: {\${Object.keys(TABLES[key].fields).filter(field => TABLES[key].fields[field].REQUIRED && (field != 'citizen_uuid')).map(field => \`\${field}: '...'\`).join(', ')}}}\`
		: (method == 'put') && (typeof payload[record] != 'object') ? \`{\${record}: {uuid: '\${payload[record] ?? '...'}', \${Object.keys(TABLES[key].fields).find(field => TABLES[key].fields[field].LENGTH) ?? 'field'}: '...'}}\`
		: ['get', 'delete'].includes(method) && !payload[record] ? \`{\${record}: '...'}\` : text; // '...' = its uuid
	return \`\${address}\${form}\${method}\${key}(\${example}, answer => {\\n	\${show}\\n}, showError);\`;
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
	addNode(box, 'h3', wrong ? \`Refused: \${translate(answer.error)}\` : 'Answer', wrong ? 'refusal' : '');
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
}
byId('login').onsubmit = event => {
	event.preventDefault();
	const form = event.target;
	byId('login_refusal').textContent = '';
	login(LOGIN, form.email.value, form.passwd.value, () => { form.reset(); showAccount(); if (PAGE.key) showTable(PAGE.key, PAGE.method); },
		answer => { byId('login_refusal').textContent = answer.http_response_code ? translate(answer.error) : 'No answer: see “Install”.'; });
};
byId('logout').onclick = () => { logout(); showAccount(); if (PAGE.key) showTable(PAGE.key, PAGE.method); };

// The SQL that gives every right to a first administrator
function adminSql() {
	const rights = Object.values(TABLES).find(table => (table.table == 'administrators') && TABLES[\`\${table.server}_citizens\`]);
	if (!rights) return '';
	const names = Object.keys(rights.fields).filter(field => field.startsWith('table_'));
	return \`INSERT INTO \\\`\${rights.server}\\\`.\\\`administrators\\\` (\\\`uuid\\\`, \\\`citizen_uuid\\\`\${names.map(name => \`, \\\`\${name}\\\`\`).join('')})\\nSELECT UUID(), \\\`uuid\\\`\${', 4'.repeat(names.length)} FROM \\\`\${rights.server}\\\`.\\\`citizens\\\` WHERE \\\`email\\\`='you@example.org';\`;
}
const accounts = Object.values(TABLES).find(table => table.table == 'citizens');
byId('settings').textContent = \`SetEnv MYSQL_HOST localhost\\nSetEnv MYSQL_LOGIN ...\\nSetEnv MYSQL_PASSWD ...\\nSetEnv JWT_PUBLIC_KEYS ...\\nSetEnv JWT_PRIVATE_KEY ...\\nSetEnv ACCOUNTS_BASE \${accounts?.server ?? '...'}\`;
byId('admin_sql').textContent = adminSql();
// Opened from the disk, the page shows the documentation and the code, but there is no server to answer
byId('install').open = location.protocol == 'file:';
byId('from_disk').hidden = location.protocol != 'file:';

showAccount();
showTable(Object.keys(TABLES).find(key => TABLES[key].list) ?? Object.keys(TABLES)[0]);
`,

'lib/home.html': `<!DOCTYPE html>
<html lang="en">
<!-- HOME PAGE OF THE APIS, for developers: documentation, example code and tests. Written by the first run of jsmakeapi, never rewritten after that.
	Online, replace it with your own page, or keep it: it gives no more rights than any other. -->
<head>
	<meta charset="utf-8">
	<title>My APIs</title>
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<style>
		* { box-sizing: border-box; }
		body { margin: 0; font: 15px/1.5 system-ui, sans-serif; color: #191919; }
		header { padding: 12px 24px; background-color: #f4f3ee; border-bottom: 1px solid #c9c7be; }
		h1 { margin: 0; font-size: 24px; }
		h2 { font-size: 18px; margin: 16px 0 4px; }
		h3 { font-size: 15px; margin: 20px 0 4px; }
		#page { display: flex; flex-wrap: wrap; }
		#menu { width: 220px; padding: 0 12px 24px 24px; }
		#menu a { display: block; margin-bottom: 6px; }
		#menu button { display: block; width: 100%; margin: 2px 0; text-align: left; }
		#main { flex: 1; min-width: 320px; padding: 0 24px 40px; overflow-x: auto; }
		button, input, select, textarea { font: inherit; padding: 5px 10px; border: 1px solid #8a887f; border-radius: 6px; background-color: white; }
		button { cursor: pointer; }
		.main, .current { background-color: #0e3d7e; color: white; }
		label { display: block; margin: 6px 0; }
		label input, label select, label textarea { display: block; }
		header form label { display: inline-block; margin-right: 8px; }
		pre { padding: 10px; background-color: #f4f3ee; overflow: auto; max-height: 420px; tab-size: 4; font: 13px/1.5 ui-monospace, Menlo, Consolas, monospace; }
		table { border-collapse: collapse; }
		td, th { padding: 4px 8px; border: 1px solid #c9c7be; text-align: left; }
		.refusal { display: block; color: #a3161b; }
		[aria-invalid=true] { outline: 2px solid #a3161b; }
		[hidden] { display: none !important; }
	</style>
</head>
<body>
	<header>
		<h1>My APIs</h1>
		<form id="login">
			<label>E-mail <input name="email" type="email" autocomplete="username" required></label>
			<label>Password <input name="passwd" type="password" autocomplete="current-password" required></label>
			<button>Log in</button>
			<span id="login_refusal" class="refusal" role="alert"></span>
		</form>
		<p id="account" hidden>Logged in: <b id="account_name"></b> <button id="logout">Log out</button></p>
		<p id="from_disk" hidden><b>This page was opened from your disk.</b> The documentation and the example code work. To send requests, install the APIs first.</p>
		<details id="install">
			<summary>Install</summary>
			<ol>
				<li>Copy this folder to a web server with Apache (<code>mod_rewrite</code>, <code>mod_env</code>), PHP 8 and MySQL or MariaDB. On your computer, MAMP, XAMPP or AMPPS will do.</li>
				<li>Load the files of <code>sql/</code> into MySQL, with phpMyAdmin for example.</li>
				<li>Make the keys of the login tokens: <code>php lib/setup.php keys</code></li>
				<li>Write these settings in the Apache configuration of the site, or for a test in a <code>.htaccess</code> file next to this page:<pre id="settings"></pre></li>
				<li>Prepare a first account: <code>php lib/setup.php account</code> writes the SQL to run. To make it an administrator, run this too:<pre id="admin_sql"></pre></li>
				<li>If some fields hold photos or files: <code>php lib/setup.php files</code></li>
			</ol>
		</details>
	</header>
	<div id="page">
		<nav id="menu"></nav>
		<main id="main"></main>
	</div>

	<!-- Where the APIs, the login and the files are. Online, each API may have its own address: https://{server}.example.org/apiV1 -->
	<script>
	const API_BASE = '{folder}/apiV1';
	const LOGIN = 'lib/login.php';
	const FILES = {upload: 'lib/upload.php', folder: 'files'};
	</script>
	<script src="{library}"></script>
	<script src="{generated}"></script>
	<script src="lib/explorer.js"></script>
</body>
</html>
`,

'lib/init_api.php': `<?php
// SHARED FUNCTIONS OF THE APIS WRITTEN BY JSMAKEAPI
// Each API folder has a small init_api.php that gives the name of its database (MYSQL_BASE), then includes this file.
// 1. Settings   2. Answering   3. Checking   4. Reading and writing in MySQL   5. Login tokens   6. At the start of each call

//========================================================================
// 1. SETTINGS: environment variables, never a password in this file
//========================================================================
// With Apache, in the configuration of the site: SetEnv MYSQL_PASSWD ...
function setting(string $name, string $default = ''): string {
	$value = getenv($name);
	return ($value === false) ? $default : $value;
}
define('IS_TEST', setting('API_ENV') === 'test'); // in test, errors are detailed in the answer. Without this setting: production
define('QUOTA_ACCOUNT', (float)setting('QUOTA_ACCOUNT', '60')); // seconds of processing per hour for an account
define('QUOTA_VISITOR', (float)setting('QUOTA_VISITOR', '60')); // the same per IP address, for visitors without an account
define('REFUSAL_PAUSE', (float)setting('REFUSAL_PAUSE', '100')); // milliseconds to wait before answering a 40x error

ini_set('display_errors', IS_TEST ? '1' : '0');
ini_set('log_errors', '1');
mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);

$_START = microtime(true);
$_SQL_COUNT = 0;
$_JSON = array(); // the answer
$_CITIZEN = array(); // the logged-in account, empty for a visitor
$_ADMINISTRATOR = array(); // its rights: 'table_outings' => 1 read, 2 add, 3 edit, 4 delete

//========================================================================
// 2. ANSWERING
//========================================================================
// Send the answer and stop. $error is a short identifier, to translate in the page
function http_reply(int $code, string $error = '') {
	global $mysqli, $_JSON, $_CITIZEN, $_START, $_SQL_COUNT;
	if (($code >= 400) && isset($mysqli)) $mysqli->rollback(); // a refusal cancels what was started, see signup.php
	// A refusal costs time: trying passwords or uuids at random quickly uses up the quota
	if (($code >= 400) && ($code < 500) && ($code != 429)) usleep((int)(REFUSAL_PAUSE * 1000));
	if ($code >= 500) error_log("API ".MYSQL_BASE." : ".$error);

	$_JSON['http_response_code'] = $code;
	if ($error !== '') $_JSON['error'] = (($code >= 500) && !IS_TEST) ? 'internal_error' : $error; // the details stay on the server
	$_JSON['exectime'] = microtime(true) - $_START;
	http_response_code($code);

	// Record the call: its duration is used by the quota
	if (isset($mysqli))
		try {
			$log = $mysqli->prepare("INSERT INTO \`logs\` (\`http_code\`, \`ip\`, \`exec_time\`, \`sql_count\`, \`citizen_uuid\`, \`api_action\`, \`error\`, \`created\`) VALUES (?, ?, ?, ?, ?, ?, ?, NOW())");
			$log->execute(array($code, client_ip(), $_JSON['exectime'], $_SQL_COUNT, $_CITIZEN['uuid'] ?? '',
				mb_substr($_SERVER['REQUEST_METHOD']." ".strtok($_SERVER['REQUEST_URI'], '?'), 0, 250), mb_substr($error, 0, 250)));
		} catch (Exception $e) { error_log("API ".MYSQL_BASE." : ".$e->getMessage()); }
	die(json_encode($_JSON, JSON_PRETTY_PRINT));
}

// Are these the HTTP method and parameter expected?
function http_method(string $method, string $param): bool {
	global $_PUT, $_DELETE;
	$sent = array('GET' => $_GET, 'POST' => $_POST, 'PUT' => $_PUT, 'DELETE' => $_DELETE);
	return ($_SERVER['REQUEST_METHOD'] === $method) && isset($sent[$method][$param]);
}

// Address of the client. In IPv6 a subscriber has billions of addresses: keep only the start, shared by their network (/64)
function client_ip(): string {
	$ip = $_SERVER['REMOTE_ADDR'];
	if (!str_contains($ip, ':') || ($ip == '::1')) return $ip;
	$bytes = inet_pton($ip);
	if (str_starts_with($ip, '::ffff:')) return inet_ntop(substr($bytes, 12)); // IPv4 written in IPv6
	return inet_ntop(substr($bytes, 0, 8).str_repeat("\\0", 8));
}

// Same processing time for everyone, over the last hour
function check_quota(string $citizen_uuid) {
	global $_JSON;
	$who = $citizen_uuid ? "\`citizen_uuid\`=?" : "\`citizen_uuid\`='' AND \`ip\`=?";
	$used = (float)mysqli_fetch_row(sql_prepared("SELECT SUM(\`exec_time\`) FROM \`logs\` WHERE ".$who." AND \`created\` > NOW() - INTERVAL 1 HOUR", $citizen_uuid ?: client_ip()))[0];
	$limit = $citizen_uuid ? QUOTA_ACCOUNT : QUOTA_VISITOR;
	$_JSON['quota'] = array('used' => $used, 'limit' => $limit);
	if ($used >= $limit) http_reply(429, 'quota_exceeded');
}

//========================================================================
// 3. CHECKING: each function returns the value if it is right, otherwise false (null for is_boolean and is_json)
//========================================================================
function is_uuid($value) { return (is_string($value) && preg_match('/^[a-f\\d]{8}(-[a-f\\d]{4}){3}-[a-f\\d]{12}\\z/i', $value)) ? $value : false; }
function is_decimal($value) { return is_numeric($value) ? $value : false; }
function is_boolean($value) { return is_scalar($value) ? filter_var($value, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE) : null; }
function is_json($value) { return is_string($value) ? json_decode($value, true, 64) : null; }
function is_date($value) { return is_real_date($value, 'Y-m-d'); }
function is_datetime($value) { return is_real_date($value, 'Y-m-d H:i:s'); }
function is_real_date($value, string $format) { // also refuses February 31
	$date = is_string($value) ? DateTime::createFromFormat($format, $value) : false;
	return ($date && ($date->format($format) === $value)) ? $value : false;
}
// A date in the past or in the future, today included. The page writes the time of its visitor, up to 14 hours ahead of UTC and 12 behind: the page checks more precisely
function is_past(string $value): bool { return $value <= gmdate((strlen($value) == 10) ? 'Y-m-d' : 'Y-m-d H:i:s', time() + 14 * 3600); }
function is_future(string $value): bool { return $value >= gmdate((strlen($value) == 10) ? 'Y-m-d' : 'Y-m-d H:i:s', time() - 12 * 3600); }
// Does the record pointed to exist? $reference = table.field or database.table.field, written by the generator
function is_reference(string $reference, $value): bool {
	$path = explode('.', $reference);
	$field = array_pop($path);
	return mysqli_num_rows(sql_prepared("SELECT 1 FROM \`".implode("\`.\`", $path)."\` WHERE \`".$field."\`=? LIMIT 1", $value)) == 1;
}

//========================================================================
// 4. READING AND WRITING IN MYSQL
//========================================================================
// All the queries go through here. The values are sent apart (?), never pasted into the SQL text
// Returns the rows found for a SELECT, otherwise the number of records affected
function sql_prepared(string $statement, ...$values) {
	global $mysqli, $_SQL_COUNT;
	$_SQL_COUNT++;
	$query = $mysqli->prepare($statement);
	try { $query->execute(array_map(fn($value) => is_bool($value) ? (int)$value : $value, $values)); }
	catch (mysqli_sql_exception $e) {
		// Refusals by MySQL caused by the request itself: duplicate record, missing field, text too long, or record still used by another
		if ($e->getCode() == 1062) http_reply(400, 'already_exists');
		if ($e->getCode() == 1364) http_reply(400, 'field_required');
		if ($e->getCode() == 1406) http_reply(400, 'value_too_long');
		if (in_array($e->getCode(), array(1264, 1292, 1366))) http_reply(400, 'invalid_value'); // number too large, impossible date...
		if (in_array($e->getCode(), array(3819, 4025))) http_reply(400, 'value_refused'); // MySQL or MariaDB: CHECK constraint that the API does not know how to read
		if ($e->getCode() == 1451) http_reply(400, 'still_used_by_another_record');
		throw $e;
	}
	return $query->get_result() ?: $query->affected_rows;
}

// Columns of a table: name => type
function sql_columns(string $table): array {
	return array_column(mysqli_fetch_all(sql_prepared("SHOW COLUMNS FROM \`".$table."\`"), MYSQLI_ASSOC), 'Type', 'Field');
}

// Keep only columns that exist and that the client is allowed to fill.
// The field names come from the browser and are written in the query: without this check, SQL could be slipped in
function sql_fields(string $table, array $record): array {
	unset($record['uuid'], $record['created'], $record['created_by'], $record['updated'], $record['updated_by']); // filled in here
	$columns = sql_columns($table);
	foreach (array_keys($record) as $field)
		if (!isset($columns[$field])) http_reply(400, 'unknown_field');
	return $record;
}

// Add a record. Returns its uuid
function sql_insert_prepared(string $table, array $record): string {
	global $_CITIZEN;
	$record = sql_fields($table, $record);
	$uuid = mysqli_fetch_row(sql_prepared("SELECT UUID()"))[0];
	$record = array('uuid' => $uuid, 'created_by' => $_CITIZEN['uuid'] ?? null) + $record;
	sql_prepared("INSERT INTO \`".$table."\` (\`".implode("\`, \`", array_keys($record))."\`, \`created\`) VALUES (".str_repeat("?, ", count($record))."NOW())", ...array_values($record));
	return $uuid;
}

// Edit a record. Only the fields that change are written, and the old value is kept in datalogs
function sql_update_prepared(string $table, string $uuid, array $record) {
	global $_CITIZEN;
	$old = mysqli_fetch_assoc(sql_prepared("SELECT * FROM \`".$table."\` WHERE \`uuid\`=?", $uuid));
	if (!$old) http_reply(400, $table.'_uuid_not_found');
	$changes = array_filter(sql_fields($table, $record), fn($value, $field) => ($old[$field] === null) || ($value === null) ? $old[$field] !== $value : $old[$field] != $value, ARRAY_FILTER_USE_BOTH);
	if (!$changes) return 0;
	foreach ($changes as $field => $value)
		if ($field != 'passwd') // a password must not be copied into the history
			sql_prepared("INSERT INTO \`datalogs\` (\`uuid\`, \`table_field\`, \`content_uuid\`, \`difference\`, \`created\`, \`created_by\`) VALUES (UUID(), ?, ?, ?, NOW(), ?)",
				$table.".".$field, $uuid, json_encode(array('old' => $old[$field], 'new' => $value)), $_CITIZEN['uuid'] ?? null);
	return sql_prepared("UPDATE \`".$table."\` SET \`".implode("\`=?, \`", array_keys($changes))."\`=?, \`updated\`=NOW(), \`updated_by\`=? WHERE \`uuid\`=?",
		...array_values($changes), ...array($_CITIZEN['uuid'] ?? null, $uuid));
}

// Search records. Exact values first; if nothing matches, search inside the texts
// $publics: fields everyone sees (null = all), $secrets: fields never sent back, $owners: fields that name the owner
// $visible: SQL condition to meet to see the records of others
// $listable: true if the whole table can be browsed, page by page (_page, _limit up to 100, _order = field or -field).
//   Otherwise a criterion is required and the search stops at 10 records, so that nobody copies personal data
function sql_search_prepared(string $table, array $sent, ?array $publics, array $secrets, array $owners, bool $is_admin, string $visible = '', bool $listable = false): array {
	global $_CITIZEN, $_JSON;
	$me = $_CITIZEN['uuid'] ?? '';
	$listable = $listable || $is_admin;
	if (!$listable && array_intersect_key($sent, array('_page' => 1, '_limit' => 1, '_order' => 1))) http_reply(400, 'paging_not_allowed');
	$page = filter_var($sent['_page'] ?? 1, FILTER_VALIDATE_INT, array('options' => array('min_range' => 1, 'max_range' => 1000000)));
	$limit = filter_var($sent['_limit'] ?? 10, FILTER_VALIDATE_INT, array('options' => array('min_range' => 1, 'max_range' => 100)));
	if (!$page || !$limit) http_reply(400, 'invalid_page_or_limit');

	// The criteria: ?field=value, or ?filter[field]=value
	$columns = sql_columns($table);
	$criteria = array_intersect_key((isset($sent['filter']) && is_array($sent['filter'])) ? $sent['filter'] : $sent, $columns);
	if (!$criteria && !$listable) http_reply(400, 'search_criteria_missing');
	$exact = array("TRUE");
	$similar = array("TRUE");
	$similar_values = array();
	$private = false;
	foreach ($criteria as $field => $value)
	{
		if (!is_string($value)) http_reply(400, 'invalid_search_value');
		if (in_array($field, $secrets)) http_reply(400, $table.'_'.$field.'_is_secret');
		// A criterion on a private field only searches one's own records, otherwise the value could be guessed for others
		if (!$is_admin && ($publics !== null) && !in_array($field, $publics)) $private = true;
		$is_text = (mb_strlen($value) > 4) && preg_match('/^(varchar|tinytext|text|mediumtext|longtext)/', $columns[$field]);
		$exact[] = "\`".$field."\`=?";
		$similar[] = $is_text ? "LOWER(\`".$field."\`) LIKE ?" : "\`".$field."\`=?";
		$similar_values[] = $is_text ? "%".addcslashes(mb_strtolower($value), '%_\\\\')."%" : $value;
	}

	// Only the records one is allowed to find
	$scope = '';
	$mine = array();
	if (!$is_admin && ($private || $visible))
	{
		if ($owners && $me) $mine = array_fill(0, count($owners), $me);
		$own = $mine ? "\`".implode("\`=? OR \`", $owners)."\`=?" : "FALSE";
		$scope = $private ? " AND (".$own.")" : " AND ((".$visible.") OR ".$own.")";
	}

	// The order asked for, on a field one is allowed to read. The uuid breaks ties: a record never changes page
	$readable = array_diff(($is_admin || ($publics === null)) ? array_keys($columns) : $publics, $secrets);
	$order = $sent['_order'] ?? (in_array('created', $readable) ? '-created' : 'uuid');
	if (!is_string($order) || !in_array(ltrim($order, '-'), $readable, true)) http_reply(400, 'invalid_order');
	$sort = " ORDER BY \`".ltrim($order, '-')."\`".(str_starts_with($order, '-') ? " DESC" : "").", \`uuid\` LIMIT ".(($page - 1) * $limit).", ".$limit;

	foreach (array(array($exact, array_values($criteria)), array($similar, $similar_values)) as list($conditions, $values))
	{
		$where = " FROM \`".$table."\` WHERE ".implode(" AND ", $conditions).$scope;
		$total = (int)mysqli_fetch_row(sql_prepared("SELECT COUNT(*)".$where, ...$values, ...$mine))[0];
		if ($total) break;
	}
	if ($listable) $_JSON += array('total' => $total, 'page' => $page, 'limit' => $limit);
	$rows = mysqli_fetch_all(sql_prepared("SELECT *".$where.$sort, ...$values, ...$mine), MYSQLI_ASSOC);
	return array_map(fn($row) => readable_fields($row, $publics, $secrets, $owners, $is_admin), $rows);
}

// Keep only the fields of a record that one is allowed to read
function readable_fields(array $row, ?array $publics, array $secrets, array $owners, bool $is_admin): array {
	global $_CITIZEN;
	$is_owner = false;
	foreach ($owners as $owner)
		if (isset($_CITIZEN['uuid']) && ($row[$owner] === $_CITIZEN['uuid'])) $is_owner = true;
	if (!$is_admin && !$is_owner && ($publics !== null)) $row = array_intersect_key($row, array_flip($publics));
	return array_diff_key($row, array_flip($secrets));
}

//========================================================================
// 5. LOGIN TOKENS (JWT) SIGNED WITH ED25519
//========================================================================
// A token = header.content.signature. The private key makes it (login.php), the public key checks it (all the APIs).
// The content is signed but not encrypted: anyone can read it, put nothing confidential in it.
// JWT_PUBLIC_KEYS accepts several keys separated by a comma: keep the old one for a few days when changing it.
function base64url_encode(string $data): string { return rtrim(strtr(base64_encode($data), '+/', '-_'), '='); }
function base64url_decode(string $text): string { return (string)base64_decode(strtr($text, '-_', '+/'), true); }

function jwt_sign(array $payload): string {
	$key = (string)base64_decode(setting('JWT_PRIVATE_KEY'), true);
	if (strlen($key) != SODIUM_CRYPTO_SIGN_SECRETKEYBYTES) throw new Exception('JWT_PRIVATE_KEY is missing: see lib/setup.php');
	$text = base64url_encode(json_encode(array('typ' => 'JWT', 'alg' => 'EdDSA'))).".".base64url_encode(json_encode($payload, JSON_THROW_ON_ERROR));
	return $text.".".base64url_encode(sodium_crypto_sign_detached($text, $key));
}

// Returns the content of the token, or null if it is false or expired
function jwt_verify(string $jwt): ?array {
	$parts = explode('.', $jwt);
	if (count($parts) != 3) return null;
	$header = json_decode(base64url_decode($parts[0]), true);
	$signature = base64url_decode($parts[2]);
	// The algorithm is imposed, the token does not choose it
	if ((($header['alg'] ?? '') !== 'EdDSA') || (strlen($signature) != SODIUM_CRYPTO_SIGN_BYTES)) return null;
	foreach (explode(',', setting('JWT_PUBLIC_KEYS')) as $key)
	{
		$key = (string)base64_decode(trim($key), true);
		if (strlen($key) != SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES) continue;
		if (!sodium_crypto_sign_verify_detached($signature, $parts[0].".".$parts[1], $key)) continue;
		$payload = json_decode(base64url_decode($parts[1]), true);
		return (is_array($payload) && is_int($payload['exp'] ?? null) && ($payload['exp'] > time())) ? $payload : null;
	}
	return null;
}

//========================================================================
// 6. AT THE START OF EACH CALL
//========================================================================
if (PHP_SAPI == 'cli') return; // setup.php only needs the functions

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
// Pages from another host name allowed to call the API: API_ORIGINS="https://www.example.org,https://app.example.org"
header('Vary: Origin');
if (in_array($_SERVER['HTTP_ORIGIN'] ?? '', array_filter(explode(',', setting('API_ORIGINS'))), true))
{
	header('Access-Control-Allow-Origin: '.$_SERVER['HTTP_ORIGIN']);
	header('Access-Control-Allow-Methods: GET, PUT, POST, DELETE');
	header('Access-Control-Allow-Headers: Content-Type, Authorization');
}
if ($_SERVER['REQUEST_METHOD'] == 'OPTIONS') { http_response_code(204); exit; } // preliminary question of the browser

try {
	$mysqli = new mysqli(setting('MYSQL_HOST', 'localhost'), setting('MYSQL_LOGIN', 'root'), setting('MYSQL_PASSWD'), MYSQL_BASE);
	$mysqli->set_charset('utf8mb4');
} catch (Exception $e) { unset($mysqli); http_reply(500, $e->getMessage()); }

// PHP does not read the content of a PUT or DELETE by itself
$_PUT = array();
$_DELETE = array();
if ($_SERVER['REQUEST_METHOD'] == 'PUT') parse_str(file_get_contents('php://input'), $_PUT);
if ($_SERVER['REQUEST_METHOD'] == 'DELETE')
{
	parse_str(file_get_contents('php://input'), $_DELETE);
	$_DELETE += array_diff_key($_GET, array('_method' => 1)); // the uuid is in the address: /apiV1/delete/outing/uuid/
}

// Who is calling?
// Apache removes the Authorization header from $_SERVER: read it in the full list of headers, whatever the case
$headers = array_change_key_case(getallheaders(), CASE_LOWER);
$token = trim(preg_replace('/^Bearer\\s*/i', '', $headers['authorization'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? ''));
if ($token !== '')
{
	$payload = jwt_verify($token);
	if (!$payload || !is_uuid($payload['sub'] ?? '')) { check_quota(''); http_reply(401, 'invalid_token_login_again'); }
	$_CITIZEN = array('uuid' => $payload['sub'], 'username' => $payload['username'] ?? '');
	$_ADMINISTRATOR = $payload['roles']['administrator'] ?? array();
}
check_quota($_CITIZEN['uuid'] ?? '');
`,

'lib/login.php': `<?php
// LOG IN: POST email=...&passwd=...  Returns a token, to send back in the Authorization header of each call
// The accounts are in the citizens table (email, passwd, username, disabled) of the database ACCOUNTS_BASE.
// The administrator rights come from the administrators table, if it exists: one table_xxx field per table.
define('MYSQL_BASE', getenv('ACCOUNTS_BASE') ?: 'club');
include_once(__DIR__.'/init_api.php');

try {
	if (!http_method('POST', 'email') || !http_method('POST', 'passwd') || !is_string($_POST['email']) || !is_string($_POST['passwd'])) http_reply(400, 'email_and_passwd_required');
	$citizen = mysqli_fetch_assoc(sql_prepared("SELECT \`uuid\`, \`username\`, \`passwd\` FROM \`citizens\` WHERE \`email\`=? AND \`disabled\` IS NULL", $_POST['email']));
	// Unknown account: compute a hash anyway, otherwise the faster answer would show who has an account
	$right = $citizen ? password_verify($_POST['passwd'], $citizen['passwd']) : !password_hash($_POST['passwd'], PASSWORD_BCRYPT);
	if (!$right) http_reply(401, 'wrong_email_or_passwd');

	$rights = array();
	if (mysqli_num_rows(sql_prepared("SHOW TABLES LIKE 'administrators'")))
		foreach (mysqli_fetch_assoc(sql_prepared("SELECT * FROM \`administrators\` WHERE \`citizen_uuid\`=?", $citizen['uuid'])) ?? array() as $field => $level)
			if (str_starts_with($field, 'table_') && $level) $rights[$field] = (int)$level;

	$_CITIZEN = array('uuid' => $citizen['uuid']);
	$_JSON['jwt'] = jwt_sign(array('sub' => $citizen['uuid'], 'username' => $citizen['username'], 'iat' => time(), 'exp' => time() + 86400, 'roles' => array('administrator' => $rights)));
	http_reply(200);
} catch (Throwable $e) { http_reply(500, "L".$e->getLine().":".$e); }
`,

'lib/setup.php': `<?php
// PREPARE THE APIS, on the command line only
//   php lib/setup.php keys                          makes a pair of keys for the tokens
//   php lib/setup.php files                         creates the folder of the files received by lib/upload.php
//   php lib/setup.php account                       asks who, and prints the SQL that creates the account
//   php lib/setup.php passwd                        asks for a password and prints its hash, to put in citizens.passwd
if (PHP_SAPI != 'cli') { http_response_code(404); exit; }

switch ($argv[1] ?? '') {
	case 'keys' :
		$pair = sodium_crypto_sign_keypair();
		echo "Public key, for all the APIs:\\nJWT_PUBLIC_KEYS=".base64_encode(sodium_crypto_sign_publickey($pair))."\\n\\n";
		echo "Private key, only for login.php. Show it to nobody and do not put it in Git:\\nJWT_PRIVATE_KEY=".base64_encode(sodium_crypto_sign_secretkey($pair))."\\n";
		break;
	case 'account' :
		$ask = function (string $question) { fwrite(STDERR, $question.": "); return rtrim(fgets(STDIN), "\\r\\n"); };
		$base = str_replace('\`', '', getenv('ACCOUNTS_BASE') ?: $ask("Database of the accounts"));
		$values = array($ask("Displayed name"), $ask("E-mail"), password_hash($ask("Password"), PASSWORD_BCRYPT));
		// Written in hexadecimal: no quote or backslash can break the SQL
		echo "INSERT INTO \`".$base."\`.\`citizens\` (\`uuid\`, \`username\`, \`email\`, \`passwd\`) VALUES (UUID(), "
			.implode(', ', array_map(fn($value) => "CONVERT(X'".bin2hex($value)."' USING utf8mb4)", $values)).");\\n";
		break;
	case 'passwd' :
		fwrite(STDERR, "Password : ");
		echo password_hash(rtrim(fgets(STDIN), "\\r\\n"), PASSWORD_BCRYPT)."\\n";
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
			<FilesMatch "^[0-9a-f]{32}\\.(jpg|png|webp|pdf|txt|csv|zip|docx|xlsx|pptx|odt|ods|odp|mp3|mp4)$">
			  Require all granted
			</FilesMatch>
			<IfModule mod_headers.c>
			  Header set X-Content-Type-Options nosniff
			</IfModule>

			EOD);
		echo "Folder ready: ".realpath($folder)."\\nThe web server must be able to write in it, for example: sudo chown www-data ".realpath($folder)."\\n";
		break;
	default : echo "php lib/setup.php keys | files | account | passwd\\n";
}
`,

'lib/signup.php': `<?php
// CREATE AN ACCOUNT, in two steps
//   1. POST email=...                  sends a link to this address
//   2. POST token=...&passwd=...       creates the account. The token is in the link, and works only once
// The password is chosen after opening the link. Otherwise, one could sign up someone else's address with one's own password,
// and wait for that person to click the link.
// The API always gives the same answer at step 1: it does not say who already has an account. Only the owner of the address learns it.
// Settings: SIGNUP_URL (the page that receives the link), MAIL_FROM (the sender), SIGNUP_FIELDS (other fields of citizens to fill in)
define('MYSQL_BASE', getenv('ACCOUNTS_BASE') ?: 'club');
include_once(__DIR__.'/init_api.php');

const LINK_HOURS = 24; // how long the link lasts
const LINKS_PER_DAY = 3; // most e-mails sent to one address in 24 hours, so that this cannot be used to harass someone
const PASSWD_MIN = 12; // characters
const PASSWD_MAX = 72; // bytes: bcrypt ignores the rest

const MAIL_NEW = array('Confirm your e-mail address',
	"Hello,\\n\\nTo create your account, open this link and choose a password:\\n{link}\\n\\nIt works once, for ".LINK_HOURS." hours. If you did not ask for it, ignore this message: no account will be created.\\n");
const MAIL_KNOWN = array('You already have an account',
	"Hello,\\n\\nSomeone asked to create an account with this address, but it already has one. You can log in as usual.\\n\\nIf it was not you, ignore this message: nothing has changed.\\n");

// Send the e-mail. To use another sending service, this is the only function to change
function send_mail(string $email, array $message, string $link) {
	$headers = array('From' => setting('MAIL_FROM'), 'Content-Type' => 'text/plain; charset=utf-8');
	if (!mail($email, $message[0], str_replace('{link}', $link, $message[1]), $headers)) http_reply(500, 'mail_not_sent');
}

function has_account(string $email): bool {
	return mysqli_num_rows(sql_prepared("SELECT 1 FROM \`citizens\` WHERE \`email\`=? LIMIT 1", $email)) > 0;
}

try {
	// The address of the link comes from the settings, never from the browser: otherwise one could send a link to a fake site
	if (!setting('SIGNUP_URL') || !setting('MAIL_FROM')) http_reply(500, 'SIGNUP_URL and MAIL_FROM are missing');
	sql_prepared("DELETE FROM \`signups\` WHERE \`expires\`<=NOW()"); // do not keep the addresses of people who did not confirm

	//========================================================================
	// 1. SEND THE LINK
	//========================================================================
	if (http_method('POST', 'email'))
	{
		$email = is_string($_POST['email']) ? trim($_POST['email']) : '';
		if (!filter_var($email, FILTER_VALIDATE_EMAIL) || (strlen($email) > 100)) http_reply(400, 'invalid_email');

		// Same work whether the address is known or not: one row written, one e-mail sent. So the response time says nothing.
		// The database only keeps the fingerprint of the token: someone who reads it could not use it
		$token = bin2hex(random_bytes(32));
		$known = has_account($email);
		$sent = mysqli_fetch_row(sql_prepared("SELECT COUNT(*) FROM \`signups\` WHERE \`email\`=?", $email))[0];
		if ($sent < LINKS_PER_DAY)
		{
			sql_prepared("INSERT INTO \`signups\` (\`uuid\`, \`email\`, \`token_hash\`, \`expires\`, \`created\`) VALUES (UUID(), ?, ?, NOW() + INTERVAL ".LINK_HOURS." HOUR, NOW())", $email, hash('sha256', $token));
			// After the #, the token stays in the browser: it is written in no server log
			send_mail($email, $known ? MAIL_KNOWN : MAIL_NEW, setting('SIGNUP_URL').'#token='.$token);
		}
		http_reply(200);
	}

	//========================================================================
	// 2. CREATE THE ACCOUNT
	//========================================================================
	if (!http_method('POST', 'token') || !http_method('POST', 'passwd') || !is_string($_POST['token']) || !is_string($_POST['passwd'])) http_reply(400, 'email_or_token_and_passwd_required');
	if (mb_strlen($_POST['passwd']) < PASSWD_MIN) http_reply(400, 'passwd_too_short');
	if (strlen($_POST['passwd']) > PASSWD_MAX) http_reply(400, 'passwd_too_long');

	// All or nothing: if the account is not created, http_reply cancels and the link stays valid.
	// FOR UPDATE makes a second request with the same link wait: it will no longer find it
	$mysqli->begin_transaction();
	$signup = mysqli_fetch_assoc(sql_prepared("SELECT \`email\` FROM \`signups\` WHERE \`token_hash\`=? AND \`expires\`>NOW() FOR UPDATE", hash('sha256', $_POST['token'])));
	if (!$signup) http_reply(400, 'invalid_or_expired_link');
	if (has_account($signup['email'])) http_reply(400, 'already_exists');

	$citizen = array('email' => $signup['email'], 'passwd' => password_hash($_POST['passwd'], PASSWORD_BCRYPT));
	// Only the expected fields: nobody chooses their own status or rights
	foreach (array_filter(explode(',', setting('SIGNUP_FIELDS', 'username'))) as $field)
		if (isset($_POST[$field]) && is_string($_POST[$field]) && (trim($_POST[$field]) !== '')) $citizen[$field] = trim($_POST[$field]);
	$_JSON['citizen'] = sql_insert_prepared('citizens', $citizen);
	sql_prepared("DELETE FROM \`signups\` WHERE \`email\`=?", $signup['email']); // this link and the others sent to the same address
	$mysqli->commit();

	$_JSON['email'] = $signup['email']; // to log in right away
	http_reply(200);
} catch (Throwable $e) { http_reply(500, "L".$e->getLine().":".$e); }
`,

'lib/upload.php': `<?php
// RECEIVE A FILE: POST file=... from a logged-in account. Returns its new name, to store in the field of the record
//   {"file": "0f9c...e1.jpg"}
// What makes it safe: the name is chosen here, at random; only known extensions are accepted; the real content is checked;
// photos are written again, which removes everything hidden in them, including the place where they were taken.
// Before the first use: php lib/setup.php files. It creates the folder, where no program can run.
// Settings: UPLOAD_DIR (the folder), UPLOAD_MAX_MB (size of a file), UPLOADS_PER_DAY (per account), UPLOAD_EXTENSIONS (those accepted on this site)
// Anyone who has the address of a file can open it. The address cannot be guessed, but do not store secret documents this way.
define('MYSQL_BASE', getenv('ACCOUNTS_BASE') ?: 'club');
$_SERVER['REQUEST_URI'] = '/lib/upload.php'; // always the same address in the log of calls: it is used to count the uploads
ini_set('memory_limit', '256M'); // a photo of 24 megapixels takes 96 MB once opened, and as much again to turn it
include_once(__DIR__.'/init_api.php');

const PHOTO_PIXELS = 24000000; // largest photo: 6000 x 4000
// The content expected for each extension
const FILE_TYPES = array(
	'jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'pdf' => 'application/pdf',
	'mp3' => 'audio/mpeg', 'mp4' => 'video/mp4', 'zip' => 'application/zip',
	'txt' => 'text', 'csv' => 'text',
	// Office documents are zip archives: this file must be inside
	'docx' => 'word/document.xml', 'xlsx' => 'xl/workbook.xml', 'pptx' => 'ppt/presentation.xml',
	'odt' => 'content.xml', 'ods' => 'content.xml', 'odp' => 'content.xml');

// Is the content of the file really what its extension says?
function is_content(string $path, string $extension): bool {
	$expected = FILE_TYPES[$extension];
	if ($expected == 'text') return !str_contains(file_get_contents($path), "\\0"); // served as plain text, whatever it contains
	if (!str_ends_with($expected, '.xml')) return (new finfo(FILEINFO_MIME_TYPE))->file($path) == $expected;

	$zip = new ZipArchive();
	if ($zip->open($path, ZipArchive::RDONLY) !== true) return false;
	$right = $zip->locateName($expected) !== false;
	if (str_starts_with($extension, 'od')) $right = $right && str_starts_with((string)$zip->getFromName('mimetype', 100), 'application/vnd.oasis.opendocument.');
	for ($i = 0; $i < $zip->numFiles; $i++)
		if (preg_match('/vbaProject\\.bin$|^Basic\\//i', $zip->getNameIndex($i))) $right = false; // no document with macros
	return $right;
}

// Write a photo again: only the picture is kept, turned the right way up
function save_photo(string $path, string $extension, string $target): bool {
	$size = @getimagesize($path);
	if (!$size) http_reply(400, 'file_content_refused');
	if ($size[0] * $size[1] > PHOTO_PIXELS) http_reply(400, 'photo_too_large');
	$photo = @imagecreatefromstring(file_get_contents($path));
	if (!$photo) http_reply(400, 'file_content_refused');
	if ($extension == 'jpg')
	{
		$angle = array(3 => 180, 6 => -90, 8 => 90)[@exif_read_data($path)['Orientation'] ?? 1] ?? 0;
		return imagejpeg($angle ? imagerotate($photo, $angle, 0) : $photo, $target, 88);
	}
	if (!imageistruecolor($photo)) imagepalettetotruecolor($photo);
	imagesavealpha($photo, true); // keep the transparency
	return ($extension == 'png') ? imagepng($photo, $target) : imagewebp($photo, $target, 88);
}

try {
	if (empty($_CITIZEN['uuid'])) http_reply(401, 'login_required');
	$max = (float)setting('UPLOAD_MAX_MB', '10') * 1048576;
	$file = $_FILES['file'] ?? null;
	// PHP empties everything when the request is larger than post_max_size
	if (in_array($file['error'] ?? null, array(UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE), true) || (!$file && ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > $max))) http_reply(400, 'file_too_large');
	if (!$file || ($file['error'] !== UPLOAD_ERR_OK) || !is_uploaded_file($file['tmp_name'])) http_reply(400, 'file_missing');
	if ($file['size'] > $max) http_reply(400, 'file_too_large');

	$today = mysqli_fetch_row(sql_prepared("SELECT COUNT(*) FROM \`logs\` WHERE \`citizen_uuid\`=? AND \`api_action\`='POST /lib/upload.php' AND \`http_code\`=200 AND \`created\` > NOW() - INTERVAL 1 DAY", $_CITIZEN['uuid']))[0];
	if ($today >= (int)setting('UPLOADS_PER_DAY', '50')) http_reply(429, 'too_many_files_today');

	$extension = str_replace('jpeg', 'jpg', strtolower(pathinfo($file['name'], PATHINFO_EXTENSION)));
	$accepted = explode(',', setting('UPLOAD_EXTENSIONS', implode(',', array_keys(FILE_TYPES))));
	if (!isset(FILE_TYPES[$extension]) || !in_array($extension, $accepted, true)) http_reply(400, 'file_extension_refused');
	if (!is_content($file['tmp_name'], $extension)) http_reply(400, 'file_content_refused');

	$folder = setting('UPLOAD_DIR', dirname(__DIR__).'/files');
	if (!is_file($folder.'/.htaccess')) http_reply(500, 'The folder of the files is missing: php lib/setup.php files');
	$name = bin2hex(random_bytes(16)).'.'.$extension;
	$saved = str_starts_with(FILE_TYPES[$extension], 'image/') ? save_photo($file['tmp_name'], $extension, $folder.'/'.$name) : move_uploaded_file($file['tmp_name'], $folder.'/'.$name);
	if (!$saved) http_reply(500, 'file_not_saved');
	chmod($folder.'/'.$name, 0644);
	$_JSON['file'] = $name;
	http_reply(200);
} catch (Throwable $e) { http_reply(500, "L".$e->getLine().":".$e); }
`
};
