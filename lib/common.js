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

// LOGGING IN WITH A PASSKEY: Touch ID, Face ID, Windows Hello, code of the phone... uri = address of lib/passkey.php
// The private key never leaves the device. Browsers only accept it on https, or on http://localhost
const hasPasskeys = () => 'getPublicKey' in (window.AuthenticatorAttestationResponse?.prototype ?? {});
// The binary values travel as text, in base64url
const toBase64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const fromBase64url = text => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), letter => letter.charCodeAt(0));
const textBytes = text => new TextEncoder().encode(text);

// Why did the browser refuse? It does not say whether the visitor cancelled or has no key
const passkeyError = error => ({error: {InvalidStateError: 'passkey_already_here', SecurityError: 'passkey_wrong_site'}[error.name] ?? 'passkey_cancelled'});

function loginWithPasskey(uri, callbackSuccess, callbackError = showError) {
	callApi('POST', uri, {challenge: 'login'}, async answer => {
		let key;
		try { key = await navigator.credentials.get({publicKey: {challenge: fromBase64url(answer.challenge), rpId: answer.domain, userVerification: 'required'}}); }
		catch (error) { return callbackError(passkeyError(error)); }
		const login = {
			id: toBase64url(key.rawId),
			account: toBase64url(key.response.userHandle ?? []),
			client_data: toBase64url(key.response.clientDataJSON),
			device_data: toBase64url(key.response.authenticatorData),
			signature: toBase64url(key.response.signature)
		};
		callApi('POST', uri, {login}, answer => {
			localStorage.setItem('jwt', answer.jwt);
			callbackSuccess(readToken());
		}, callbackError);
	}, callbackError);
}

// Add a passkey to the account that is logged in
function addPasskey(uri, callbackSuccess, callbackError = showError) {
	callApi('POST', uri, {challenge: 'add'}, async answer => {
		const {sub, username} = readToken();
		let key;
		try {
			key = await navigator.credentials.create({publicKey: {
				challenge: fromBase64url(answer.challenge),
				rp: {id: answer.domain, name: answer.domain},
				user: {id: textBytes(sub), name: username, displayName: username},
				pubKeyCredParams: [{type: 'public-key', alg: -7}, {type: 'public-key', alg: -257}], // ES256 and RS256: every device knows one of them
				excludeCredentials: answer.known.map(id => ({type: 'public-key', id: fromBase64url(id)})),
				authenticatorSelection: {residentKey: 'required', userVerification: 'required'} // the key knows whose it is: no e-mail to write
			}});
		}
		catch (error) { return callbackError(passkeyError(error)); }
		const passkey = {
			id: toBase64url(key.rawId),
			name: toBase64url(textBytes(navigator.userAgentData?.platform || navigator.platform)),
			client_data: toBase64url(key.response.clientDataJSON),
			device_data: toBase64url(key.response.getAuthenticatorData()),
			public_key: toBase64url(key.response.getPublicKey() ?? [])
		};
		callApi('POST', uri, {passkey}, callbackSuccess, callbackError);
	}, callbackError);
}

// The passkeys of the account, with buttons to add and remove them. Nothing is shown to a visitor, or if the browser has no passkeys
function showPasskeys(parent, uri, callbackError = showError) {
	const node = (typeof parent == 'string') ? document.getElementById(parent) : parent;
	node.replaceChildren();
	if (!readToken().sub || !hasPasskeys()) return;
	const box = addNode(node, 'details');
	addNode(box, 'summary', translate('passkeys'));
	const list = addNode(box, 'ul');
	const addButton = (parent, text, action) => Object.assign(addNode(parent, 'button', translate(text)), {type: 'button', onclick: action});
	const refresh = () => callApi('GET', uri, {}, answer => {
		list.replaceChildren();
		for (const {uuid, name, created, used, credential_id} of answer.passkeys)
		{
			const line = addNode(list, 'li', `${name}, ${created.slice(0, 10)}${used ? `. ${translate('passkey_used')} ${used.slice(0, 10)}` : ''} `);
			addButton(line, 'passkey_remove', () => {
				if (!confirm(translate('passkey_remove_sure'))) return;
				callApi('DELETE', uri, {passkey: uuid}, () => {
					// Some browsers can also hide the key from their own list
					PublicKeyCredential.signalUnknownCredential?.({rpId: answer.domain, credentialId: credential_id}).catch(() => {});
					refresh();
				}, callbackError);
			});
		}
	}, callbackError);
	box.ontoggle = () => { if (box.open) refresh(); }; // the list is only asked for when it is opened
	addNode(box, 'p', translate('passkey_why'));
	addButton(box, 'passkey_add', () => addPasskey(uri, refresh, callbackError));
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

// THE POSSIBLE VALUES OF A FIELD, when there are few: the choices of an ENUM, the whole numbers allowed by a CHECK (0 to 4),
// or those that have a name in the SQL comment (0=None, 1=Read). undefined when any value can be typed
const MOST_CHOICES = 20;
function possibleValues(info) {
	if (info.ENUM) return info.ENUM.split('|');
	if (info.TEST != 'int') return undefined;
	const limits = Object.fromEntries(readLimits(info));
	const first = limits['>='] ?? (limits['>'] + 1), last = limits['<='] ?? (limits['<'] - 1);
	if ((last >= first) && (last - first < MOST_CHOICES)) return Array.from({length: last - first + 1}, (_, i) => String(first + i));
	return info.VALUES?.split('|');
}
// The text of a value: translated, or the value itself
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
const shownLanguage = texts => [document.documentElement.lang.slice(0, 2), navigator.language.slice(0, 2)].find(language => language in texts) ?? Object.keys(texts)[0];
function shownText(info, value) {
	if (!info.MULTILNG || !value) return value;
	try {
		const texts = JSON.parse(value);
		return texts[shownLanguage(texts)] ?? '';
	}
	catch { return value; }
}

// ADD A VALUE TO THE PAGE, in the way that suits its kind: a photo, a link, an amount with its currency...
function addValue(parent, tag, field, info, record) {
	const value = record[field];
	const node = addNode(parent, tag);
	if ((value ?? '') === '') node.textContent = '';
	else if (possibleValues(info)) node.textContent = shownChoice(info, value);
	else if (!value) node.textContent = value;
	else if (info.FILE && info.MULTILNG) addLanguageFile(node, value);
	else if (info.FILE && fileAddress(value)) addFile(node, value);
	else if (info.URL && /^https?:\/\//i.test(value)) addLink(node, value, value);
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
	// A sound is loaded only when someone listens to it
	if (extension == 'mp3')
	{
		const sound = Object.assign(addNode(parent, 'audio'), {src: fileAddress(name), controls: true, preload: 'none'});
		Object.assign(sound.style, {height: '36px', maxWidth: '100%', verticalAlign: 'middle'});
		return sound;
	}
	const isPhoto = ['jpg', 'png', 'webp'].includes(extension);
	const link = addLink(parent, fileAddress(name), isPhoto ? '' : extension.toUpperCase());
	if (isPhoto) Object.assign(addNode(link, 'img'), {src: fileAddress(name), alt: '', loading: 'lazy'}).style.maxHeight = '6em';
	return link;
}

// One file per language, {"en": "0f9c...e1.mp3"}: the one of the page, chosen like a text. If it is in another language, say which one
function addLanguageFile(parent, value) {
	let files;
	try { files = JSON.parse(value); }
	catch { return; }
	const language = shownLanguage(files);
	if (!fileAddress(files[language])) return;
	addFile(parent, files[language]).lang = language;
	if (language != document.documentElement.lang.slice(0, 2)) addNode(parent, 'small', ` ${languageName(language)}`);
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

// DELETE A RECORD, after showing what depends on it: removeRecord('node', 'club_outings', uuid, () => ...)
// An administrator first sees the other records that would be deleted, or that prevent it (lib/linked.php).
// Someone else only confirms: if other records prevent it, the API refuses and says so
const LINKED_ACTIONS = ['BLOCK', 'ERASE', 'EMPTY']; // their texts: linked_BLOCK...
function removeRecord(node, key, uuid, callbackSuccess = () => {}, callbackError = showError) {
	const {server, table, record} = TABLES[key];
	const box = addNode((typeof node === 'string') ? document.getElementById(node) : node, 'div', '', 'container removal');
	const addButton = (text, action) => Object.assign(addNode(box, 'button', translate(text)), {type: 'button', onclick: action});
	const ask = linked => {
		for (const action of LINKED_ACTIONS)
		{
			const links = linked.filter(link => link.action == action);
			if (links.length) addNode(box, 'p', translate('linked_' + action));
			for (const link of links) addLinked(box, link);
		}
		const isBlocked = linked.some(link => link.action == 'BLOCK');
		if (!isBlocked)
		{
			addNode(box, 'p', translate('delete_sure'));
			addButton('delete', event => {
				event.target.disabled = true; // not twice
				window['delete' + key]({[record]: uuid}, answer => { box.remove(); callbackSuccess(answer); }, answer => { box.remove(); callbackError(answer); });
			});
		}
		addButton('delete_cancel', () => box.remove());
	};
	if (!(readToken().roles?.administrator?.['table_' + table] >= 4)) return ask([]);
	callApi('GET', `${apiUrl(server)}/get/${record}/`, {_linked: table, uuid}, answer => ask(answer.linked ?? []), answer => { box.remove(); callbackError(answer); });
}

// The records of one table: their number, then their names when it is opened. number = null: this account may not read them
function addLinked(parent, {server, table, number, uuids}) {
	const target = TABLES[`${server}_${table}`];
	const title = translate(table);
	if (number === null) return addNode(parent, 'p', `${title} ${translate('linked_closed')}`);
	const details = addNode(parent, 'details');
	addNode(details, 'summary', `${title}: ${number.toLocaleString(document.documentElement.lang || undefined)}`);
	const list = addNode(details, 'ul');
	details.addEventListener('toggle', () => {
		for (const uuid of uuids)
		{
			const line = addNode(list, 'li', uuid);
			const name = target && nameField(target);
			if (name) callApi('GET', `${apiUrl(server)}/get/${target.record}/${uuid}/`, {}, answer => {
				if (answer[target.record]?.[name]) line.textContent = `${shownText(target.fields[name], answer[target.record][name])} (${uuid})`;
			}, () => {}); // without a name, the identifier stays
		}
		if (number > uuids.length) addNode(list, 'li', '...');
	}, {once: true});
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
		for (const control of [...controls(inputs[field]), inputs[field]]) control.disabled = isLocked;
	}
	// Without this, leaving a field shows its message, which moves the button before the click ends: the click would be lost
	addNode(form, 'button', translate('save')).onmousedown = event => event.preventDefault();

	form.onsubmit = event => {
		event.preventDefault();
		const names = Object.keys(inputs).filter(field => !inputs[field].disabled && !(editing && (readInput(inputs[field], fields[field]) === initials[field])));
		const wrong = names.filter(field => !checkInput(inputs[field], fields[field]));
		if (wrong.length) return [inputs[wrong[0]], ...controls(inputs[wrong[0]])].find(control => control.offsetParent)?.focus(); // the first one that can be seen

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
const fieldBox = input => input.closest('.field') ?? input.closest('label');
const controls = input => [...fieldBox(input).querySelectorAll('input, select, textarea, button:not(.voice)')];

// info comes from generated.js: ENUM = possible choices, LENGTH = maximum length, REQUIRED = required, TEST = type,
// and the words written between brackets in the SQL: MULTILNG, FILE, COLOR, CURRENCY, PHONE, PASSWORD, CODE_HTML...
function addInput(form, field, info, value, editing) {
	if (possibleValues(info)) return addChoiceInput(form, field, info, value, editing);
	// One file per language: not a <label>, where a click on the text would open the first file
	const severalFiles = info.FILE && info.MULTILNG && (typeof FILES != 'undefined');
	const label = severalFiles ? addNode(form, 'div', translate(info.TRANSLATION), 'field') : addNode(form, 'label', translate(info.TRANSLATION));
	if (typeof VOICE != 'undefined') addVoice(label, info.TRANSLATION);
	const target = linkedTable(info);
	const code = Object.keys(info).find(word => word.startsWith('CODE_'));
	const special = target ? () => addLinkInput(label, target, value ?? '')
		: severalFiles ? () => addLanguageFilesInput(label, info, value ?? '')
		: info.MULTILNG ? () => addLanguagesInput(label, value ?? '')
		: (info.FILE && (typeof FILES != 'undefined')) ? () => addFileInput(label, info, value ?? '')
		: info.COLOR ? () => addColorInput(label, value ?? (editing ? '' : info.DEFAULT) ?? '')
		: info.PASSWORD ? () => addPasswordInput(label, info, editing)
		: info.PHONE ? () => addPhoneInput(label, value ?? (editing ? '' : info.DEFAULT) ?? '')
		: info.CURRENCY ? () => addCurrencyInput(label, value ?? (editing ? '' : info.DEFAULT) ?? '') : undefined;
	const input = special ? special() : addNode(label, (info.LENGTH > 255) && !info.URL && !info.EMAIL ? 'textarea' : 'input');
	if (!special && (input.tagName == 'INPUT')) input.type = (field == 'passwd') ? 'password' : ({date: 'date', datetime: 'datetime-local', int: 'number', decimal: 'number', boolean: 'checkbox'}[info.TEST] ?? (info.EMAIL ? 'email' : info.URL ? 'url' : 'text'));
	if (info.DIGITS) input.inputMode = 'numeric'; // the number keyboard of a phone
	if (code)
	{
		Object.assign(input, {rows: 12, spellcheck: false});
		Object.assign(input.style, {width: '100%', fontFamily: 'monospace'});
	}
	if (input.type == 'number') input.step = (info.TEST == 'int') ? 1 : 'any';
	if (input.type == 'datetime-local') input.step = 1; // to keep the seconds
	if (input.type == 'checkbox') input.checked = Boolean(Number(value ?? info.DEFAULT ?? 0));
	else if (!special) input.value = value ?? (editing ? '' : info.DEFAULT) ?? '';
	return finishInput(label, input, field, info, editing);
}

// ONE VALUE AMONG A FEW, facing its label on one line (choice.css).
// Up to 6 short choices, a row of buttons (choice.js): everything can be seen, one click is enough. Otherwise a list
const MOST_BUTTONS = 6, LONGEST_ROW = 50; // values, and letters in all
function addChoiceInput(form, field, info, value, editing) {
	const box = addNode(form, 'div', '', 'field');
	const values = possibleValues(info);
	const choices = values.map(value => ({value, text: shownChoice(info, value)}));
	const isRow = (typeof choiceRow == 'function') && (choices.length <= MOST_BUTTONS) && (choices.map(({text}) => text).join('').length <= LONGEST_ROW);
	const line = addNode(box, isRow ? 'div' : 'label', '', 'field_line'); // a label is for one control only, not for a row of buttons
	const start = addNode(line, 'span');
	const title = addNode(start, 'span', translate(info.TRANSLATION));
	if (typeof VOICE != 'undefined') addVoice(start, info.TRANSLATION);
	const first = value ?? (editing ? '' : info.DEFAULT) ?? '';
	const canBeEmpty = !info.REQUIRED && (info.NULLABLE == 'YES');

	let input;
	if (isRow)
	{
		title.id = `label_${document.querySelectorAll('.field').length}_${field}`;
		input = choiceRow(choices, {value: first, required: !canBeEmpty, cumulative: Boolean(info.LEVEL), labelledby: title.id});
		line.append(input);
	}
	else
	{
		input = addNode(line, 'select');
		if (canBeEmpty) input.append(new Option('', ''));
		// The current value is kept, even if it is no longer in the list
		if ((first !== '') && !values.includes(String(first))) choices.push({value: first, text: first});
		for (const {value, text} of choices) input.append(new Option(text, value));
		input.value = first;
	}
	return finishInput(box, input, field, info, editing);
}

// What every field has: its name, the place for the reason of a refusal, and its check after each change
function finishInput(box, input, field, info, editing) {
	input.name = field;
	// An empty secret field means "unchanged" when editing: the API never sends it back
	const required = Boolean(info.REQUIRED || (editing && (info.NULLABLE == 'NO'))) && !(editing && info.SECRET);
	if (input.classList.contains('choice_row')) input.required = input.required || required; // already without the empty choice
	else input.required = required;

	addNode(box, 'small', '', 'refusal').setAttribute('role', 'alert');
	input.onchange = () => {
		// Show the number as it will be saved. When no country has its code, it stays as written, to be corrected
		if (info.PHONE && readPhone(input.value, input.dataset.country).country) input.value = readInput(input, info);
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

// A PASSWORD, typed twice because it cannot be read while typing. Or made at random by the page, and then shown, to be copied.
// The API only keeps its fingerprint and never sends it back: when editing, an empty box means "unchanged"
const PASSWORD_MIN = 12, PASSWORD_MAX = 72; // characters, and bytes: the same as in lib/init_api.php
function addPasswordInput(label, info, editing) {
	const input = addNode(label, 'input');
	const again = addNode(label, 'input');
	const make = addNode(label, 'button', checkMessage('password_make'));
	make.type = 'button';
	for (const box of [input, again]) Object.assign(box, {type: 'password', autocomplete: 'new-password'});
	input.setAttribute('aria-label', label.firstChild.textContent);
	input.placeholder = editing ? checkMessage('password_unchanged') : (info.NULLABLE == 'NO') ? checkMessage('password_empty') : '';
	again.placeholder = checkMessage('password_again');
	again.setAttribute('aria-label', checkMessage('password_again'));
	// The reason of a refusal, read by checkInput()
	const compare = () => {
		input.dataset.refusal = (input.value == again.value) ? '' : checkField(info, input.value) || checkMessage(again.value ? 'password_different' : 'password_again');
	};
	input.oninput = again.oninput = compare;
	again.onchange = () => input.onchange();
	make.onclick = () => {
		// 20 characters at random, without l, o, 0 and 1, which look alike
		const letters = 'abcdefghijkmnpqrstuvwxyz23456789';
		const password = [...crypto.getRandomValues(new Uint8Array(20))].map(number => letters[number % 32]).join('');
		input.type = again.type = 'text';
		input.value = again.value = password.match(/.{5}/g).join('-');
		compare();
		input.onchange();
		input.select();
	};
	return input;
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

// A PHONE NUMBER, written the way the visitor is used to: 06 12 34 56 78, +33 6 12..., 0033 6... or 33 6...
// The country follows the number: +41 79... chooses Switzerland. The record holds +33612345678

// For each country: its code, what is written before a number inside the country and removed after the code
// (= if the 0 stays, as in Italy, - if no number begins with 0, as in Spain or in the United States),
// and how many digits follow the code. When countries share a code, the main one is written first.
// Source: libphonenumber (Google), December 2026, read in https://www.npmjs.com/package/libphonenumber-js version 1.13.19
const DIAL_CODES = {
	AC: '247 = 5', AD: '376 - 6-9', AE: '971 0 8-9', AF: '93 0 9', AL: '355 0 8-9', AM: '374 0 8', AO: '244 - 9', AR: '54 0 10-11', AT: '43 0 4-13',
	AU: '61 0 9', AW: '297 - 7', AZ: '994 0 9', BA: '387 0 8-9', BD: '880 0 6-10', BE: '32 0 8-9', BF: '226 = 8', BG: '359 0 6-9', BH: '973 - 8',
	BI: '257 - 8', BJ: '229 = 10', BN: '673 - 7', BO: '591 0 8', BR: '55 0 10-11', BT: '975 - 7-8', BW: '267 = 7-8', BY: '375 80 9', BZ: '501 = 7',
	CD: '243 0 7-9', CF: '236 - 8', CG: '242 = 9', CH: '41 0 9', CI: '225 = 10', CK: '682 - 5', CL: '56 - 9', CM: '237 - 9', CN: '86 0 7-11',
	CO: '57 0 8-10', CR: '506 - 8', CU: '53 0 6-8', CV: '238 - 7', CW: '599 - 7-8', CY: '357 - 8', CZ: '420 - 9', DE: '49 0 5-11', DJ: '253 - 8',
	DK: '45 - 8', DZ: '213 0 8-9', EC: '593 0 8-9', EE: '372 - 7-8', EG: '20 0 8-10', ER: '291 0 7', ES: '34 - 9', ET: '251 0 9', FI: '358 0 5-10',
	FJ: '679 = 7', FK: '500 - 5', FM: '691 - 7', FO: '298 - 6', FR: '33 0 9', GA: '241 = 7-8', GB: '44 0 9-10', GE: '995 0 9', GF: '594 0 9',
	GH: '233 0 9', GI: '350 - 8', GL: '299 - 6', GM: '220 - 7-9', GN: '224 - 8-9', GP: '590 0 9', GQ: '240 - 9', GR: '30 - 10', GT: '502 - 8',
	GW: '245 - 9', GY: '592 - 7', HK: '852 - 8', HN: '504 - 8', HR: '385 0 8-9', HT: '509 - 8', HU: '36 06 8-9', ID: '62 0 7-12', IE: '353 0 7-9',
	IL: '972 0 8-9', IN: '91 0 10', IO: '246 - 7', IQ: '964 0 8-10', IR: '98 0 6-10', IS: '354 - 7-9', IT: '39 = 6-10', JO: '962 0 8-9', JP: '81 0 9-10',
	KE: '254 0 7-9', KG: '996 0 9', KH: '855 0 8-9', KI: '686 0 5-8', KM: '269 - 7', KP: '850 0 8-10', KR: '82 0 5-10', KW: '965 - 8', LA: '856 0 8-10',
	LB: '961 0 7-8', LI: '423 0 7-9', LK: '94 0 9', LR: '231 0 7-9', LS: '266 - 8', LT: '370 0 8', LU: '352 - 4-9', LV: '371 - 8', LY: '218 0 9',
	MA: '212 0 9', MC: '377 0 8-9', MD: '373 0 8', ME: '382 0 8', MG: '261 0 9', MH: '692 - 7', MK: '389 0 8', ML: '223 - 8', MM: '95 0 6-10',
	MN: '976 0 8', MO: '853 = 8', MQ: '596 0 9', MR: '222 - 8', MT: '356 - 8', MU: '230 - 7-8', MV: '960 - 7', MW: '265 0 7-9', MX: '52 - 10',
	MY: '60 0 8-10', MZ: '258 - 8-9', NA: '264 0 8-9', NC: '687 = 6', NE: '227 = 8', NF: '672 - 6', NG: '234 0 10', NI: '505 - 8', NL: '31 0 9-11',
	NO: '47 = 8', NP: '977 0 8-10', NR: '674 - 7', NU: '683 - 4-7', NZ: '64 0 8-10', OM: '968 - 8', PA: '507 = 7-8', PE: '51 0 8-9', PF: '689 - 8',
	PG: '675 - 7-8', PH: '63 0 6-10', PK: '92 0 9-10', PL: '48 - 7-9', PM: '508 0 6-9', PS: '970 0 8-9', PT: '351 - 9', PW: '680 - 7', PY: '595 0 7-9',
	QA: '974 = 8', RE: '262 0 9', RO: '40 0 6-9', RS: '381 0 7-10', RU: '7 8 10', RW: '250 0 8-9', SA: '966 0 9', SB: '677 - 5-7', SC: '248 - 7',
	SD: '249 0 9', SE: '46 0 7-9', SG: '65 - 8', SH: '290 - 4-5', SI: '386 0 8', SK: '421 0 6-9', SL: '232 0 8', SM: '378 = 8', SN: '221 - 9',
	SO: '252 0 6-9', SR: '597 - 6-7', SS: '211 0 9', ST: '239 - 7', SV: '503 - 8', SY: '963 0 8-9', SZ: '268 = 8', TD: '235 - 8', TG: '228 - 8',
	TH: '66 0 8-9', TJ: '992 = 9', TK: '690 - 4-7', TL: '670 - 7-8', TM: '993 8 8', TN: '216 - 8', TO: '676 = 5-7', TR: '90 0 10', TV: '688 - 5-7',
	TW: '886 0 8-9', TZ: '255 0 9', UA: '380 0 9', UG: '256 0 9', US: '1 - 10', UY: '598 0 8', UZ: '998 - 9', VE: '58 0 10', VN: '84 0 9',
	VU: '678 - 5-7', WF: '681 - 6', WS: '685 - 5-10', XK: '383 0 8', YE: '967 0 7-9', ZA: '27 0 5-9', ZM: '260 0 9', ZW: '263 0 9', AG: '1 - 10',
	AI: '1 - 10', AS: '1 - 10', AX: '358 0 6-10', BB: '1 - 10', BL: '590 0 9', BM: '1 - 10', BQ: '599 - 7', BS: '1 - 10', CA: '1 - 10', CC: '61 0 9',
	CX: '61 0 9', DM: '1 - 10', DO: '1 - 10', EH: '212 0 9', GD: '1 - 10', GG: '44 0 10', GU: '1 - 10', IM: '44 0 10', JE: '44 0 10', JM: '1 - 10',
	KN: '1 - 10', KY: '1 - 10', KZ: '7 8 10', LC: '1 - 10', MF: '590 0 9', MP: '1 - 10', MS: '1 - 10', PR: '1 - 10', SJ: '47 = 8', SX: '1 - 10',
	TA: '290 - 4', TC: '1 - 10', TT: '1 - 10', VA: '39 = 6-10', VC: '1 - 10', VG: '1 - 10', VI: '1 - 10', YT: '262 0 9'
};
function dialCode(country) {
	const [code, prefix, lengths] = DIAL_CODES[country].split(' ');
	const [min, max = min] = lengths.split('-').map(Number);
	return {code, prefix, min, max};
}

// The countries of the visitor, from the languages sent by the browser: fr-CH gives Switzerland, fr alone gives France.
// The first one is proposed, unless the page defines PHONE_COUNTRY ('CH')
function visitorCountries() {
	const countries = navigator.languages.map(language => new Intl.Locale(language).maximize().region);
	if (typeof PHONE_COUNTRY != 'undefined') countries.unshift(PHONE_COUNTRY);
	return [...countries, 'US'].filter(country => DIAL_CODES[country]);
}

// READ A NUMBER, knowing the country chosen. Gives the country found, the number without its code, and the value to save
function readPhone(text, chosen) {
	const isAnnounced = /^\s*(\+|00)/.test(text); // + and 00 always come before the code of a country
	const digits = text.replace(/\(0\)|\D/g, '').replace(/^00/, '');
	const fits = (country, number) => (number.length >= dialCode(country).min) && (number.length <= dialCode(country).max);
	const withoutPrefix = (country, number) => {
		const {prefix} = dialCode(country);
		const rest = number.slice(prefix.length);
		return number.startsWith(prefix) && ((prefix == '0') || fits(country, rest)) ? rest : number;
	};
	// The number after the code, if the digits begin with the code of this country
	const afterCode = country => digits.startsWith(dialCode(country).code) ? withoutPrefix(country, digits.slice(dialCode(country).code.length)) : undefined;
	const found = (country, number) => ({country, number, value: digits && ('+' + dialCode(country).code + number)});

	// Without + nor 00, the country chosen comes first: 612 345 678 is a whole Spanish number, not the beginning of an Australian one
	const inside = withoutPrefix(chosen, digits);
	const hasPrefix = !'-='.includes(dialCode(chosen).prefix);
	const hasCode = hasPrefix && fits(chosen, afterCode(chosen) ?? ''); // 41 79 123 45 67, written in Switzerland
	// No American number begins with 0: 06 12 34 56 78 belongs to another country of the visitor. If there is none, the code is asked for
	if (!isAnnounced && inside.startsWith('0') && (dialCode(chosen).prefix == '-'))
	{
		const country = visitorCountries().find(name => (dialCode(name).prefix == '0') && fits(name, withoutPrefix(name, digits)));
		return country ? found(country, withoutPrefix(country, digits)) : {number: digits, value: digits};
	}
	if (!isAnnounced && (digits.startsWith('0') || (fits(chosen, inside) && !hasCode))) return found(chosen, inside);
	// Canada keeps its +1, which is also the code of the United States
	const country = [chosen, ...Object.keys(DIAL_CODES)].find(name => (afterCode(name) !== undefined) && (isAnnounced || fits(name, afterCode(name))));
	if (country) return found(country, afterCode(country));
	return isAnnounced ? {number: digits, value: digits} : found(chosen, digits); // no country has this code: without +, the value is refused
}

// The length of the numbers of a country changes sometimes: this is only an advice
function phoneAdvice(input) {
	const {country, number} = readPhone(input.value, input.dataset.country);
	if (!country || !number) return '';
	const {min, max} = dialCode(country);
	return (number.length < min) || (number.length > max) ? checkMessage('phone_length', (min == max) ? min : `${min}-${max}`).replace('{count}', number.length) : '';
}

function addPhoneInput(label, value) {
	const select = addNode(label, 'select');
	const input = addNode(label, 'input');
	Object.assign(input, {type: 'tel', autocomplete: 'tel', value});
	select.setAttribute('aria-label', checkMessage('country'));
	input.setAttribute('aria-label', label.firstChild.textContent);
	// In the list, typing "swi" leads to Switzerland. A flag is written with the two letters of the country, moved in Unicode
	const {language} = navigator; // the names are in the language of the browser
	const names = new Intl.DisplayNames([language], {type: 'region'});
	const flag = country => String.fromCodePoint(...[...country].map(letter => letter.charCodeAt(0) + 127397));
	const countries = Object.keys(DIAL_CODES).map(country => [names.of(country), country]).sort((a, b) => a[0].localeCompare(b[0], language));
	for (const [name, country] of countries) select.append(new Option(`${name} ${flag(country)} +${dialCode(country).code}`, country));

	const show = country => { select.value = input.dataset.country = country; };
	const [first] = visitorCountries();
	show(readPhone(value, first).country ?? first);
	// The country the visitor chose comes back when the number no longer names another one
	let chosen = select.value;
	input.oninput = () => show(readPhone(input.value, chosen).country ?? chosen);
	select.onchange = () => {
		const {country, number} = readPhone(input.value, input.dataset.country);
		// A number that already has the code of a country takes the new one. 06 12... stays as it is, and is read again
		if (number && (/^\s*(\+|00)/.test(input.value) || (country != chosen))) input.value = `+${dialCode(select.value).code}${number}`;
		show(chosen = select.value);
		if (input.value) input.onchange();
	};
	return input;
}

// lib/crop.js, next to this file, is only loaded when a photo has to be cropped
const LIBRARY_FOLDER = (document.currentScript?.src ?? '').replace(/[^/]*$/, '');
function loadCrop() {
	if (typeof cropPhoto != 'undefined') return Promise.resolve();
	return new Promise((resolve, reject) => {
		const script = addNode(document.head, 'script');
		Object.assign(script, {src: LIBRARY_FOLDER + 'crop.js', onload: resolve, onerror: () => reject(new Error('crop.js not found'))});
	});
}

// A FILE: sent as soon as it is chosen, to lib/upload.php, which gives it a name. The record only holds this name.
// With the word SIZE_600x600, the person first places the photo in a frame of this shape, and the page reduces it
function addFileInput(label, info, value) {
	const extensions = info.PATTERN?.match(/\\\.\(([\w|]+)\)/)?.[1].split('|') ?? [];
	const chooser = addNode(label, 'input');
	chooser.type = 'file';
	chooser.accept = extensions.map(name => '.' + name).concat(extensions.includes('jpg') ? '.jpeg' : []).join(',');
	const size = Object.keys(info).find(word => word.startsWith('SIZE_'))?.match(/\d+/g).map(Number);
	const shown = addNode(label, 'span');
	const frame = addNode(label, 'span');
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
	const extensionOf = file => file.name.split('.').pop().toLowerCase().replace('jpeg', 'jpg');
	const isRefused = file => extensions.length && !extensions.includes(extensionOf(file));
	const crop = async file => {
		await loadCrop();
		const [width, height] = size;
		const type = 'image/' + extensionOf(file).replace('jpg', 'jpeg'); // a PNG stays a PNG, with its transparency
		const texts = Object.fromEntries(['help', 'zoom', 'save', 'cancel'].map(name => [name, translate('crop_' + name)]));
		return cropPhoto(frame, file, {width, height, type, texts});
	};
	chooser.onchange = async () => {
		let file = chooser.files[0];
		if (!file) return;
		chooser.value = ''; // so that the same file can be chosen again
		const current = ++last;
		frame.replaceChildren();
		if (isRefused(file)) return update(hidden.value, checkMessage('extension', extensions.join(', ')));
		if (size && /^(jpg|png|webp)$/.test(extensionOf(file)))
		{
			update(hidden.value, checkMessage('crop'));
			try { file = await crop(file); }
			catch (error) { return update(hidden.value, translate(error.message)); }
			if (current != last) return; // another file has been chosen in the meantime
			if (!file) return update(hidden.value); // cancelled
			if (isRefused(file)) return update(hidden.value, checkMessage('extension', extensions.join(', '))); // a browser that cannot write this format
		}
		const data = new FormData();
		data.set('file', file);
		update(hidden.value, checkMessage('sending'));
		callApi('POST', FILES.upload, data, answer => { if (current == last) update(answer.file); }, answer => { if (current == last) update(hidden.value, translate(answer.error)); });
	};
	update(value);
	return hidden;
}

// ONE FILE PER LANGUAGE of the site, stored together: {"en": "0f9c...e1.mp3", "fr": "77ab...02.mp3"}. A language without a file is left out
function addLanguageFilesInput(label, info, value) {
	let files;
	try { files = JSON.parse(value) ?? {}; }
	catch { files = {}; }
	const hidden = addHidden(label, value);
	const inputs = {};
	const update = () => {
		const names = Object.fromEntries(Object.entries(inputs).filter(([, input]) => input.value).map(([language, input]) => [language, input.value]));
		hidden.value = Object.keys(names).length ? JSON.stringify(names) : '';
		hidden.dataset.refusal = Object.values(inputs).map(input => input.dataset.refusal).find(Boolean) ?? ''; // a file being sent, or refused
		hidden.onchange?.();
	};
	// A language that the site no longer has keeps its file
	for (const language of new Set([...siteLanguages(), ...Object.keys(files)]))
	{
		const box = addNode(label, 'div');
		box.style.margin = '6px 0';
		addNode(box, 'small', languageName(language)).style.display = 'block';
		inputs[language] = addFileInput(box, info, files[language] ?? '');
		inputs[language].onchange = update;
		box.querySelector('[type=file]').setAttribute('aria-label', `${label.firstChild.textContent}, ${languageName(language)}`);
	}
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
		return (info.LENGTH || info.MULTILNG) && !info.SECRET && !info.FILE && ((target.type != 'PERSONAL') || info.PUBLIC);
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
	if (info.PHONE) return readPhone(input.value, input.dataset.country).value; // 06 12 34 56 78 becomes +33612345678
	if (info.TEST == 'datetime') return input.value.replace('T', ' ').slice(0, 19).padEnd(19, ':00');
	return input.value;
}

// Check an input and write the reason of the refusal under it. Returns true if all is well
function checkInput(input, info) {
	let refusal;
	if (input.dataset.refusal) refusal = input.dataset.refusal; // a file being sent, or refused
	else if (input.validity.badInput) refusal = checkMessage(info.TEST); // text in a number, unfinished date
	else refusal = checkField({...info, REQUIRED: input.required}, readInput(input, info));
	const advice = (info.PHONE && !refusal) ? phoneAdvice(input) : ''; // shown, but the form can be sent
	fieldBox(input).querySelector('.refusal').textContent = refusal || advice;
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
	int: value => Number.isSafeInteger(value),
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
	if (info.PASSWORD)
	{
		if ([...value].length < PASSWORD_MIN) return checkMessage('password_short', PASSWORD_MIN);
		if (new TextEncoder().encode(value).length > PASSWORD_MAX) return checkMessage('password_long');
		if (new Set(value).size < 5) return checkMessage('password_simple'); // aaaaaaaaaaaa
	}
	// MySQL counts characters in a varchar, and bytes in a text
	const length = info.BYTES ? new TextEncoder().encode(value).length : [...String(value)].length;
	if (length > info.LENGTH) return checkMessage(info.BYTES ? 'bytes' : 'length', info.LENGTH);
	if (info.PATTERN && !matches(info, value)) return findText(info.TRANSLATION + '.format') ?? checkMessage(['EMAIL', 'PHONE', 'URL', 'DOMAIN', 'DIGITS', 'COLOR'].find(word => info[word])?.toLowerCase() ?? 'format');
	if (info.TEST && !CHECK_TYPES[info.TEST](value)) return checkMessage(info.TEST);
	if (info.TEST == 'int')
	{
		const [lowest, highest] = (info.RANGE ?? '-2147483648|2147483647').split('|').map(Number); // what the MySQL type can hold
		if (value < lowest) return checkMessage('>=', lowest);
		if (value > highest) return checkMessage('<=', highest);
	}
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
