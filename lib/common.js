// SHARED FUNCTIONS CALLED BY generated.js
// The page first gives the address of the APIs, where {server} is replaced by the name of the database:
//   <script>const API_BASE = 'https://{server}.example.org/apiV1';</script>
// and, if some fields hold files, where to send them and where to read them:
//   <script>const FILES = {upload: 'lib/upload.php', folder: 'files'};</script>
//   <script src="lib/common.js"></script>
//   <script src="lib/lang/en.js"></script>, one line per language of the site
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

// THE TEXTS OF THE PAGE, in each language: {en: {identifier: 'text'}}. Filled by lib/lang/en.js, lib/lang/fr.js...
const TEXTS = {};
// The texts that a page changes for itself: TRANSLATIONS.save = 'Send'
const TRANSLATIONS = {};

// The text in the language of the page, otherwise in the first language of the site, otherwise in English
function findText(identifier) {
	const languages = [document.documentElement.lang, siteLanguages()[0], 'en'];
	return TRANSLATIONS[identifier] || languages.map(language => TEXTS[language]?.[identifier]).find(Boolean);
}

// Without any text, the identifier is made readable: outings_day_too_soon gives "outings day too soon"
function translate(identifier) {
	return findText(identifier) ?? fillText(String(identifier)) ?? String(identifier).split('.').at(-1).replace(/_uuid$/, '').replaceAll('_', ' ');
}

// One text serves all the tables: outings_day_required is found under '{table}_{field}_required', then {field} becomes the name of the field
function fillText(identifier) {
	const tables = (typeof TABLES == 'undefined') ? [] : Object.values(TABLES);
	const oneOf = (part, names) => `(?<${part}>${names.sort((a, b) => b.length - a.length).join('|')})`;
	for (const model of Object.keys(TEXTS.en ?? {}).filter(name => name.includes('{')))
	{
		const pattern = model.replace('{table}', oneOf('table', tables.map(({table}) => table))).replace('{record}', oneOf('record', tables.map(({record}) => record))).replace('{field}', '(?<field>\\w+)');
		const {table, record, field} = identifier.match(new RegExp(`^${pattern}$`))?.groups ?? {};
		const target = tables.find(other => ((other.table == table) || (other.record == record)) && (!field || (field in other.fields)));
		if (!target) continue;
		const names = {table, record, field: target.fields[field]?.TRANSLATION};
		return findText(model).replace(/\{(\w+)\}/g, (all, name) => names[name] ? translate(names[name]) : all);
	}
}

// A choice of a list (ENUM): its text, or the value itself
const shownChoice = (info, choice) => findText(`${info.TRANSLATION}.${choice}`) ?? choice;

// READING ALOUD, if the page says where the sound files are: const VOICE = 'voice';
// lib/voice.py makes one file per text. Without the file, the voice of the browser reads the text
const player = new Audio();
function speak(identifier) {
	const language = document.documentElement.lang || 'en';
	const readByBrowser = () => {
		speechSynthesis.cancel();
		speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(translate(identifier)), {lang: language}));
	};
	speechSynthesis.cancel();
	player.src = `${VOICE}/${language}/${identifier.replace(/[^\w.-]/g, '_')}.mp3`;
	player.play().catch(error => { if (error.name != 'AbortError') readByBrowser(); }); // AbortError: another text was asked for in the meantime
}
function addVoice(parent, identifier) {
	const button = addNode(parent, 'button', '🔊', 'voice');
	Object.assign(button, {type: 'button', title: translate('listen'), onclick: () => speak(identifier)});
}

// THE LANGUAGE OF THE PAGE: the one chosen last time, otherwise the one of the browser, otherwise the first of the site
const siteLanguages = () => (typeof LANGUAGES == 'undefined') ? ['en'] : LANGUAGES;

// Add the list of languages, with their flags. Nothing is shown if the site has only one. redraw is called after each change
function addLanguageChoice(parent, redraw) {
	const languages = siteLanguages();
	const wanted = [localStorage.getItem('language'), navigator.language.slice(0, 2), languages[0]];
	document.documentElement.lang = wanted.find(language => languages.includes(language));
	if (languages.length < 2) return;
	const select = addNode(parent, 'select');
	select.setAttribute('aria-label', 'Language');
	for (const language of languages) select.append(new Option(`${TEXTS[language]?.language_flag ?? ''} ${languageName(language, language)}`.trim(), language));
	select.value = document.documentElement.lang;
	select.onchange = () => {
		document.documentElement.lang = select.value;
		localStorage.setItem('language', select.value);
		redraw();
	};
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
	else if (info.URL && /^https?:\/\//i.test(value)) addLink(node, value, value);
	else if (info.ENUM) node.textContent = shownChoice(info, value);
	else if (info.CURRENCY || !info.MONEY || !record[field + '_currency']) node.textContent = shownText(info, value);
	else node.textContent = shownAmount(value, record[field + '_currency']);
	if (value && Object.keys(info).some(word => word.startsWith('CODE_'))) Object.assign(node.style, {fontFamily: 'monospace', whiteSpace: 'pre-wrap'});
	if (value && info.COLOR) node.style.borderLeft = `1.5em solid ${value}`;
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
	catch { return `${value} ${currency}`; }
}

// The address of a file received by lib/upload.php, '' if this is not the name of a file
function fileAddress(name) {
	return ((typeof FILES != 'undefined') && /^[0-9a-f]{32}\.\w+$/.test(name)) ? `${FILES.folder}/${name}` : '';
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
const controls = input => [...input.closest('label').querySelectorAll('input, select, textarea, button:not(.voice)')];

// info comes from generated.js: ENUM = possible choices, LENGTH = maximum length, REQUIRED = required, TEST = type,
// and the words written between brackets in the SQL: MULTILNG, FILE, COLOR, CURRENCY, PHONE, CODE_HTML...
function addInput(form, field, info, value, editing) {
	const label = addNode(form, 'label', translate(info.TRANSLATION));
	if (typeof VOICE != 'undefined') addVoice(label, info.TRANSLATION);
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
		for (const choice of info.ENUM.split('|')) input.append(new Option(shownChoice(info, choice), choice));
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
	const languages = siteLanguages();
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
		box.setAttribute('aria-label', `${label.firstChild.textContent}, ${name}`);
		box.oninput = () => {
			if (box.value) texts[language] = box.value;
			else delete texts[language];
			hidden.value = Object.keys(texts).length ? JSON.stringify(texts) : '';
		};
		box.onchange = () => hidden.onchange();
	}
	return hidden;
}
// fr is "French" in an English page. inLanguage: the language to write it in
function languageName(code, inLanguage = document.documentElement.lang || 'en') {
	try { return new Intl.DisplayNames([inLanguage], {type: 'language'}).of(code); }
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
	for (const code of new Set([...(value ? [value] : []), ...Intl.supportedValuesOf('currency')])) select.append(new Option(`${code} ${names.of(code)}`, code));
	select.value = value;
	return select;
}

// A FILE: sent as soon as it is chosen, to lib/upload.php, which gives it a name. The record only holds this name
function addFileInput(label, info, value) {
	const extensions = info.PATTERN?.match(/\(([\w|]+)\)\$$/)?.[1].split('|') ?? [];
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
	// 0033 (0)6 12-34-56-78 becomes +33612345678
	if (info.PHONE) return input.value.replace(/\(0\)|[\s.()\/-]/g, '').replace(/^00/, '+');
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

// The messages are the texts check_... of lib/lang/. For the format of one field only, add the text 'club.citizens.email.format'
function checkMessage(reason, limit = '') {
	return translate('check_' + reason).replace('{limit}', limit);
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
	if (length > info.LENGTH) return checkMessage(info.BYTES ? 'bytes' : 'length', info.LENGTH);
	if (info.PATTERN && !matches(info, value)) return findText(info.TRANSLATION + '.format') ?? checkMessage(['EMAIL', 'PHONE', 'URL', 'DOMAIN', 'DIGITS', 'COLOR'].find(word => info[word])?.toLowerCase() ?? 'format');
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

// The limits of a number or a date: "((`places` >= 1) && (`places` <= 100))" gives [['>=', 1], ['<=', 100]]
function readLimits(info) {
	if (!info.CONSTRAINT || info.CONSTRAINT.includes(' or ')) return []; // too complicated here: the API will answer
	return [...info.CONSTRAINT.matchAll(/` (>=|<=|>|<) (-?\(?[\d.]+\)?|'[^']+')\)/g)].map(([, sign, limit]) => [sign, limit.startsWith("'") ? limit.slice(1, -1) : Number(limit.replace(/[()]/g, ''))]);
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
