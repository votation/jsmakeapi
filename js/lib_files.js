// COPY OF THE FILES OF lib/, to put them in the archive. Written by test/copy_lib.js: do not edit it by hand
const LIB_FILES = {
'lib/choice.css': `/* A ROW OF BUTTONS (choice.js). This file is the same in the projects that use it.
   Colours: change these variables, here or in your own style sheet */
:root {
	--choice-border: rgba(128, 128, 128, 0.6);
	--choice-chosen: #0d4988; /* the chosen value */
	--choice-chosen-text: white;
	--choice-below: rgba(13, 110, 200, 0.28); /* the values that the chosen one contains */
	--choice-nothing: #666666; /* « nothing » is chosen */
	--choice-focus: #e69a2d;
}
.choice_row { display: inline-grid; grid-auto-flow: column; grid-auto-columns: 1fr; box-sizing: border-box; max-width: 100%; border: 1px solid var(--choice-border); border-radius: 5px; overflow: hidden; }
.choice_row > span { position: relative; display: flex; align-items: center; justify-content: center; padding: 5px 10px; font-size: 0.85em; text-align: center; }
.choice_row > span[hidden] { display: none; }
.choice_row > span + span:not(.choice_empty[hidden] + span) { border-inline-start: 1px solid var(--choice-border); }
/* The real radio button covers the whole cell, invisible: the browser keeps handling the click and the keyboard */
.choice_row > span > input[type=radio] { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.choice_row > span:hover { background-color: rgba(128, 128, 128, 0.2); }
/* The chosen value is also underlined, for those who do not see the colours */
.choice_row > span:has(:checked) { background-color: var(--choice-chosen); color: var(--choice-chosen-text); text-decoration: underline; text-underline-offset: 3px; }
.choice_row > span:has(:focus-visible) { outline: 3px solid var(--choice-focus); outline-offset: -3px; }
.choice_row > span > input:disabled { cursor: default; }
.choice_row > span:has(:disabled:not(:checked)) { opacity: 0.45; }
/* Cumulative values: those that the chosen one contains are coloured too, and « nothing » stays grey */
.choice_cumulative > span:not(.choice_empty, .choice_empty + span):has(~ span :checked) { background-color: var(--choice-below); opacity: 1; }
.choice_cumulative > .choice_empty + span:has(:checked) { background-color: var(--choice-nothing); }
/* When the system sets its own colours */
@media (forced-colors: active) { .choice_row > span:has(:checked) { outline: 3px solid Highlight; outline-offset: -3px; } }

/* ANY FIELD FACING ITS LABEL, on one line: <div class="field_line"><span>the label</span> the field </div>. On a phone, the field goes below */
.field_line { display: flex; align-items: center; justify-content: space-between; gap: 3px 15px; padding: 5px 0; }
.field_line > :last-child { flex: none; max-width: 60%; }
.field_line small { opacity: 0.6; }
@media (max-width: 700px) {
	.field_line { display: block; }
	.field_line > :first-child { display: block; margin-bottom: 4px; }
	.field_line > :last-child { max-width: 100%; }
	.field_line > .choice_row { display: grid; }
	.field_line > .choice_row > span { padding: 9px 2px; overflow-wrap: anywhere; }
}
`,

'lib/choice.js': `//========================================================================
// CHOOSE ONE OF A FEW VALUES: A ROW OF BUTTONS (fr : choisir une valeur parmi quelques-unes, avec une rangée de boutons)
//========================================================================
// This file is the same in the projects that use it. No library. The look comes from choice.css.
// Every choice is visible and one click is enough. Above about 6 values, a select is easier to read.
//
//	const row = choiceRow([{ value: 0, text: 'None' }, { value: 1, text: 'Read' }, { value: 2, text: 'Create' }], { value: 1, required: true });
//	form.append(row);
//
// Then use it like a select: row.value (always a text), row.disabled, row.required, row.focus(), the events input and change...
// These are real radio buttons: they work with the keyboard (Tab, then the arrows) and with screen readers.
// Do not put the row inside a <label>: a label is for one field only. Give the id of the text in labelledby.
//
//	choices      [{ value, text, title, disabled }]: title is shown when the mouse is over, a disabled choice is visible but cannot be chosen
//	name         the name of the field, if the form is sent without JavaScript
//	value        the current value. If it is not in the list, it gets its own button, so that it is never lost
//	required     false: a first button, showing emptyText, means « no answer »
//	cumulative   true: each value contains the previous ones, which are coloured too. The first one means « nothing »
//	labelledby   the id of the element that names the field
let choiceRows = 0; // each row needs its own name, otherwise two rows would share one choice

function choiceRow(choices, { name = '', value = '', required = false, cumulative = false, labelledby = '', emptyText = '–' } = {}) {
	const row = document.createElement('div');
	row.className = cumulative ? 'choice_row choice_cumulative' : 'choice_row';
	row.setAttribute('role', 'radiogroup');
	if (labelledby) row.setAttribute('aria-labelledby', labelledby);
	name ||= 'choice_' + (++choiceRows);

	// The radio button is invisible and covers its whole cell (choice.css)
	const addButton = ({ value, text, title = '', disabled = false }) => {
		const cell = document.createElement('span'), radio = document.createElement('input'), words = document.createElement('span');
		radio.type = 'radio';
		radio.name = name;
		radio.value = value;
		radio.title = title;
		radio.setAttribute('aria-label', text);
		words.textContent = text;
		words.setAttribute('aria-hidden', 'true'); // already read from the radio button
		cell.append(radio, words);
		row.append(cell);
		return { radio, cell, closed: disabled };
	};
	const empty = addButton({ value: '', text: emptyText });
	empty.cell.className = 'choice_empty';
	const buttons = [empty, ...choices.map(addButton)];
	const radios = () => buttons.map(button => button.radio);

	let off = false;
	const properties = {
		value: {
			get: () => radios().find(radio => radio.checked)?.value ?? '',
			set: value => {
				value = String(value ?? '');
				if (!radios().some(radio => radio.value == value)) {
					buttons.push(addButton({ value: value, text: value }));
					row.disabled = off;
					row.required = empty.cell.hidden;
				}
				for (const radio of radios()) radio.checked = (radio.value == value) && !(radio == empty.radio && empty.cell.hidden);
			}
		},
		disabled: {
			get: () => off,
			set: disabled => {
				off = Boolean(disabled);
				for (const { radio, closed } of buttons) radio.disabled = off || closed || (radio == empty.radio && empty.cell.hidden);
			}
		},
		required: {
			get: () => empty.cell.hidden,
			set: needed => {
				const before = row.value;
				empty.cell.hidden = Boolean(needed);
				for (const radio of radios()) radio.required = Boolean(needed);
				row.disabled = off;
				if (!before) empty.radio.checked = !needed;
			}
		},
		validity: { get: () => buttons[1].radio.validity }
	};
	Object.defineProperties(row, properties);
	row.setCustomValidity = message => buttons[1].radio.setCustomValidity(message);
	row.checkValidity = () => radios().every(radio => radio.checkValidity());
	row.reportValidity = () => buttons[1].radio.reportValidity();
	row.focus = () => (radios().find(radio => radio.checked) || radios().find(radio => !radio.disabled))?.focus();

	row.required = required;
	row.value = value;
	return row;
}
`,

'lib/common.js': `// SHARED FUNCTIONS CALLED BY generated.js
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
			const line = addNode(list, 'li', \`\${name}, \${created.slice(0, 10)}\${used ? \`. \${translate('passkey_used')} \${used.slice(0, 10)}\` : ''} \`);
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
	const oneOf = (part, names) => \`(?<\${part}>\${names.sort((a, b) => b.length - a.length).join('|')})\`;
	for (const model of Object.keys(TEXTS.en ?? {}).filter(name => name.includes('{')))
	{
		const pattern = model.replace('{table}', oneOf('table', tables.map(({table}) => table))).replace('{record}', oneOf('record', tables.map(({record}) => record))).replace('{field}', '(?<field>\\\\w+)');
		const {table, record, field} = identifier.match(new RegExp(\`^\${pattern}$\`))?.groups ?? {};
		const target = tables.find(other => ((other.table == table) || (other.record == record)) && (!field || (field in other.fields)));
		if (!target) continue;
		const names = {table, record, field: target.fields[field]?.TRANSLATION};
		return findText(model).replace(/\\{(\\w+)\\}/g, (all, name) => names[name] ? translate(names[name]) : all);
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
const shownChoice = (info, choice) => findText(\`\${info.TRANSLATION}.\${choice}\`) ?? choice;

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
	player.src = \`\${VOICE}/\${language}/\${identifier.replace(/[^\\w.-]/g, '_')}.mp3\`;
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
	for (const language of languages) select.append(new Option(\`\${TEXTS[language]?.language_flag ?? ''} \${languageName(language, language)}\`.trim(), language));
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
	if (language != document.documentElement.lang.slice(0, 2)) addNode(parent, 'small', \` \${languageName(language)}\`);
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
	callApi('GET', \`\${apiUrl(server)}/get/\${record}/\`, {_linked: table, uuid}, answer => ask(answer.linked ?? []), answer => { box.remove(); callbackError(answer); });
}

// The records of one table: their number, then their names when it is opened. number = null: this account may not read them
function addLinked(parent, {server, table, number, uuids}) {
	const target = TABLES[\`\${server}_\${table}\`];
	const title = translate(table);
	if (number === null) return addNode(parent, 'p', \`\${title} \${translate('linked_closed')}\`);
	const details = addNode(parent, 'details');
	addNode(details, 'summary', \`\${title}: \${number.toLocaleString(document.documentElement.lang || undefined)}\`);
	const list = addNode(details, 'ul');
	details.addEventListener('toggle', () => {
		for (const uuid of uuids)
		{
			const line = addNode(list, 'li', uuid);
			const name = target && nameField(target);
			if (name) callApi('GET', \`\${apiUrl(server)}/get/\${target.record}/\${uuid}/\`, {}, answer => {
				if (answer[target.record]?.[name]) line.textContent = \`\${shownText(target.fields[name], answer[target.record][name])} (\${uuid})\`;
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
		title.id = \`label_\${document.querySelectorAll('.field').length}_\${field}\`;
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
	for (const code of new Set([...(value ? [value] : []), ...Intl.supportedValuesOf('currency')])) select.append(new Option(\`\${code} \${names.of(code)}\`, code));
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
	const isAnnounced = /^\\s*(\\+|00)/.test(text); // + and 00 always come before the code of a country
	const digits = text.replace(/\\(0\\)|\\D/g, '').replace(/^00/, '');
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
	return (number.length < min) || (number.length > max) ? checkMessage('phone_length', (min == max) ? min : \`\${min}-\${max}\`).replace('{count}', number.length) : '';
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
	for (const [name, country] of countries) select.append(new Option(\`\${name} \${flag(country)} +\${dialCode(country).code}\`, country));

	const show = country => { select.value = input.dataset.country = country; };
	const [first] = visitorCountries();
	show(readPhone(value, first).country ?? first);
	// The country the visitor chose comes back when the number no longer names another one
	let chosen = select.value;
	input.oninput = () => show(readPhone(input.value, chosen).country ?? chosen);
	select.onchange = () => {
		const {country, number} = readPhone(input.value, input.dataset.country);
		// A number that already has the code of a country takes the new one. 06 12... stays as it is, and is read again
		if (number && (/^\\s*(\\+|00)/.test(input.value) || (country != chosen))) input.value = \`+\${dialCode(select.value).code}\${number}\`;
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
	const extensions = info.PATTERN?.match(/\\\\\\.\\(([\\w|]+)\\)/)?.[1].split('|') ?? [];
	const chooser = addNode(label, 'input');
	chooser.type = 'file';
	chooser.accept = extensions.map(name => '.' + name).concat(extensions.includes('jpg') ? '.jpeg' : []).join(',');
	const size = Object.keys(info).find(word => word.startsWith('SIZE_'))?.match(/\\d+/g).map(Number);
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
		box.querySelector('[type=file]').setAttribute('aria-label', \`\${label.firstChild.textContent}, \${languageName(language)}\`);
	}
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
	uuid: value => /^[a-f\\d]{8}(-[a-f\\d]{4}){3}-[a-f\\d]{12}$/i.test(value),
	int: value => Number.isSafeInteger(value),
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

'lib/crop.js': `//========================================================================
// CROP AND REDUCE A PHOTO IN THE PAGE, BEFORE SENDING IT (fr : recadrer et réduire une photo avant l'envoi)
//========================================================================
// This file is the same in the projects that use it. No library, no style sheet.
//	const photo = await cropPhoto(element, input.files[0], { width: 600, height: 600 });
//	if (photo) formData.append('photo', photo);
// The result is a real file. Do not send it as base64 text: it is one third heavier, and PHP reads each « + » of a form as a space.

// OPEN THE FILE chosen by the person. Fails with image_not_readable when the browser cannot read it
async function importImage(file) {
	const image = new Image();
	image.src = URL.createObjectURL(file);
	try { await image.decode(); }
	catch { throw new Error('image_not_readable'); }
	finally { URL.revokeObjectURL(image.src); }
	if (!image.naturalWidth) throw new Error('image_not_readable'); // a drawing without a size
	return image;
}

// DRAW THE IMAGE so that it always fills the canvas. zoom: 1 or more.
// center: the point of the image in the middle of the canvas, { x: 0.5, y: 0.5 } for its own middle. Corrected here if it would leave an empty edge
// background: the colour put under a transparent image, or nothing to keep it transparent
function adjustImage(image, canvas, zoom, center, background) {
	const scale = coverScale(image, canvas.width, canvas.height) * zoom;
	const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
	const inside = (value, margin) => Math.min(Math.max(value, margin), 1 - margin);
	center.x = inside(center.x, canvas.width / width / 2);
	center.y = inside(center.y, canvas.height / height / 2);

	const context = canvas.getContext('2d');
	context.imageSmoothingQuality = 'high';
	context.clearRect(0, 0, canvas.width, canvas.height);
	if (background) {
		context.fillStyle = background;
		context.fillRect(0, 0, canvas.width, canvas.height);
	}
	context.drawImage(image, canvas.width / 2 - center.x * width, canvas.height / 2 - center.y * height, width, height);
}

// How much to multiply the image by, to cover this size
function coverScale(image, width, height) {
	return Math.max(width / image.naturalWidth, height / image.naturalHeight);
}

// GIVE THE CANVAS AS A FILE. The browser may not know the type asked for and give a PNG: the name follows the real type
function exportCanvas(canvas, type = 'image/jpeg', quality = 0.9) {
	return new Promise((resolve, reject) => canvas.toBlob(blob => blob
		? resolve(new File([blob], 'photo.' + blob.type.replace('image/', '').replace('jpeg', 'jpg'), { type: blob.type }))
		: reject(new Error('image_not_readable')), type, quality));
}

// THE FINAL IMAGE: never larger than the pixels of the photo, and reduced by halves, because one big reduction loses details
function finalCanvas(image, width, height, zoom, center, background) {
	const scale = coverScale(image, width, height) * zoom;
	const small = Math.max(scale, 1); // above 1, the photo has fewer pixels than asked for: the result is smaller
	let steps = 1;
	while (scale * steps <= 0.5) steps *= 2;
	let canvas = newCanvas(width / small * steps, height / small * steps);
	adjustImage(image, canvas, zoom, { ...center }, background);
	for (; steps > 1; steps /= 2) {
		const half = newCanvas(canvas.width / 2, canvas.height / 2);
		half.getContext('2d').drawImage(canvas, 0, 0, half.width, half.height);
		canvas = half;
	}
	return canvas;
}
function newCanvas(width, height) {
	return Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) });
}

// LET THE PERSON CROP THE PHOTO: drag it with the mouse or a finger, or use the arrow keys, and zoom with the slider.
// parent: an element of the page whose content is replaced. Promise of the File, or of null if the person cancels
async function cropPhoto(parent, file, { width = 600, height = 600, type = 'image/jpeg', quality = 0.9, texts = {} } = {}) {
	texts = { help: 'Drag the photo to place it in the frame, or use the arrow keys.', zoom: 'Zoom in', save: 'Use this photo', cancel: 'Cancel', ...texts };
	const image = await importImage(file);
	const background = (type == 'image/jpeg') ? 'white' : null; // JPEG knows no transparency
	const center = { x: 0.5, y: 0.5 };

	const box = Object.assign(document.createElement('div'), { className: 'crop_photo' });
	const canvas = Object.assign(newCanvas(width, height), { tabIndex: 0 });
	canvas.setAttribute('role', 'img');
	canvas.setAttribute('aria-label', texts.help);
	canvas.style = 'display: block; width: 100%; max-width: clamp(200px, 35vh, 400px); cursor: move; touch-action: none'; // the finger moves the photo, not the page
	const help = Object.assign(document.createElement('p'), { textContent: texts.help });
	const zoom = Object.assign(document.createElement('input'), { type: 'range', min: 1, max: 4, step: 0.01, value: 1 });
	zoom.setAttribute('aria-label', texts.zoom);
	zoom.style = 'display: block; width: 100%; max-width: clamp(200px, 35vh, 400px)';
	const save = Object.assign(document.createElement('button'), { type: 'button', className: 'crop_save', textContent: texts.save });
	const cancel = Object.assign(document.createElement('button'), { type: 'button', className: 'crop_cancel', textContent: texts.cancel });
	box.append(canvas, help, zoom, save, ' ', cancel);

	const draw = () => adjustImage(image, canvas, Number(zoom.value), center, background);
	const move = (x, y) => { // in pixels of the canvas
		const scale = coverScale(image, width, height) * zoom.value;
		center.x -= x / (image.naturalWidth * scale);
		center.y -= y / (image.naturalHeight * scale);
		draw();
	};
	zoom.addEventListener('input', draw);

	let last = null; // the last position of the mouse or finger that drags the photo
	canvas.addEventListener('pointerdown', event => {
		if (last) return; // a second finger
		canvas.setPointerCapture(event.pointerId); // follow it even outside the frame
		last = event;
	});
	canvas.addEventListener('pointermove', event => {
		if (event.pointerId != last?.pointerId) return;
		const ratio = width / canvas.clientWidth; // the frame is shown smaller than it is
		move((event.clientX - last.clientX) * ratio, (event.clientY - last.clientY) * ratio);
		last = event;
	});
	canvas.addEventListener('lostpointercapture', () => { last = null; });
	canvas.addEventListener('keydown', event => {
		const step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[event.key];
		if (!step) return;
		event.preventDefault(); // the page does not scroll
		move(...step);
	});
	box.addEventListener('click', event => event.preventDefault()); // inside a <label>, a click would open the file chooser again
	zoom.addEventListener('keydown', event => { if (event.key == 'Enter') event.preventDefault(); }); // inside a form, it would be sent

	draw();
	parent.replaceChildren(box);
	canvas.focus();
	return new Promise((resolve, reject) => {
		save.addEventListener('click', () => {
			box.remove();
			exportCanvas(finalCanvas(image, width, height, Number(zoom.value), center, background), type, quality).then(resolve, reject);
		});
		cancel.addEventListener('click', () => {
			box.remove();
			resolve(null);
		});
	});
}
`,

'lib/example.html': `<!DOCTYPE html>
<html>
<head>
	<meta charset="utf-8">
	<title>{table}, example page</title>
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<link rel="stylesheet" href="../lib/choice.css">
	<style>
		body { font: 16px/1.5 system-ui, sans-serif; max-width: 1100px; margin: 24px auto; padding: 0 16px; }
		table { border-collapse: collapse; }
		td, th { padding: 6px 12px; border-bottom: 1px solid #c9c7be; text-align: left; }
		label { display: block; margin: 10px 0; }
		label input, label select, label textarea { display: block; }
		#list { overflow-x: auto; }
		.voice { margin-left: 6px; border: 0; background: none; cursor: pointer; }
		.field { max-width: 640px; margin: 10px 0; }
		.refusal { display: block; color: #a3161b; }
		[aria-invalid=true] { outline: 2px solid #a3161b; }
	</style>
</head>
<body>
	<p id="languages"></p>
	<form id="login">
		<label>E-mail <input name="email" type="email" autocomplete="username" required></label>
		<label>Password <input name="passwd" type="password" autocomplete="current-password" required></label>
		<button>Log in</button>
		<button type="button" id="passkey" hidden>Log in with a passkey</button>
		<a href="../password.html">Forgotten password?</a>
	</form>
	<p id="message" class="refusal" role="alert"></p>
	<div id="list"></div>
	<div id="add"></div>
	<div id="passkeys"></div>

	<script>
	const API_BASE = '{folder}/apiV1';
	const FILES = {upload: '../lib/upload.php', folder: '../files'}; // where the files are sent, and read
	const VOICE = '../voice'; // adds a button to listen to each label: see lib/voice.py. Remove this line if you do not want it
	</script>
	<script src="../lib/choice.js"></script>
	<script src="{library}"></script>
	{texts}
	<script src="{generated}"></script>
	<script>
	const byId = id => document.getElementById(id);
	const refuse = answer => { byId('message').textContent = translate(answer.error); };

	// THE LIST of the records
	function showRecords() {
		{method}{key}({}, answer => {
			byId('message').textContent = '';
			byId('list').replaceChildren();
			list{key}('list', answer.{table});
		}, refuse);
	}

	// THE WHOLE PAGE, drawn again when the account or the language changes
	function showPage() {
		const isLogged = Boolean(readToken().sub);
		byId('login').hidden = isLogged;
		byId('add').replaceChildren();
		showPasskeys('passkeys', '../lib/passkey.php', refuse);
		if (isLogged && {add}) create{key}('add'); // the form, checked before it is sent
		showRecords();
	}

	// The form has been filled in: add the record
	document.addEventListener('record', event => post{key}({{record}: event.detail.record}, showPage, refuse));
	byId('login').onsubmit = event => {
		event.preventDefault();
		login('../lib/login.php', event.target.email.value, event.target.passwd.value, showPage, refuse);
	};
	byId('passkey').hidden = !hasPasskeys();
	byId('passkey').onclick = () => loginWithPasskey('../lib/passkey.php', showPage, refuse);
	addLanguageChoice(byId('languages'), showPage);
	showPage();
	</script>
</body>
</html>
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
	addNode(main, 'h2', \`\${table}, on the server \${server}\`);
	addNode(main, 'p', \`\${type ? \`[\${type}] \` : ''}Read by: \${READERS[read]}.\`);
	// Written by the generator for each table that a page can show
	if ((type != 'ADMIN') && ((list && hasMethod(key, 'search')) || hasMethod(key, 'my'))) addLink(addNode(main, 'p'), \`example/\${key}.html\`, 'Example page');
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
	const rights = Object.values(TABLES).find(table => (table.table == 'administrators') && TABLES[\`\${table.server}_citizens\`]);
	if (!rights) return '';
	const names = Object.keys(rights.fields).filter(field => field.startsWith('table_'));
	return \`INSERT INTO \\\`\${rights.server}\\\`.\\\`administrators\\\` (\\\`uuid\\\`, \\\`citizen_uuid\\\`\${names.map(name => \`, \\\`\${name}\\\`\`).join('')})\\nSELECT UUID(), \\\`uuid\\\`\${', 4'.repeat(names.length)} FROM \\\`\${rights.server}\\\`.\\\`citizens\\\` WHERE \\\`email\\\`='you@example.org';\`;
}
const accounts = Object.values(TABLES).find(table => table.table == 'citizens');
byId('settings').textContent = \`SetEnv MYSQL_HOST localhost\\nSetEnv MYSQL_LOGIN ...\\nSetEnv MYSQL_PASSWD ...\\nSetEnv JWT_PUBLIC_KEYS ...\\nSetEnv JWT_PRIVATE_KEY ...\\nSetEnv ACCOUNTS_BASE \${accounts?.server ?? '...'}\\nSetEnv PASSKEY_ORIGINS \${location.protocol.startsWith('http') ? location.origin : 'https://www.example.org'}\\nSetEnv PASSWORD_URL \${location.protocol.startsWith('http') ? new URL('password.html', location.href).href : 'https://www.example.org/password.html'}\\nSetEnv MAIL_FROM ...\`;
byId('admin_sql').textContent = adminSql();
// Opened from the disk, the page shows the documentation and the code, but there is no server to answer
byId('install').open = location.protocol == 'file:';
byId('from_disk').hidden = location.protocol != 'file:';

showAccount();
addLanguageChoice(byId('languages'), () => { showAccount(); showTable(PAGE.key, PAGE.method); });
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
		<p id="languages"></p>
		<form id="login">
			<label>E-mail <input name="email" type="email" autocomplete="username" required></label>
			<label>Password <input name="passwd" type="password" autocomplete="current-password" required></label>
			<button>Log in</button>
			<button type="button" id="passkey" hidden>Log in with a passkey</button>
			<a href="password.html">Forgotten password?</a>
			<span id="login_refusal" class="refusal" role="alert"></span>
		</form>
		<p id="account" hidden>Logged in: <b id="account_name"></b> <button id="logout">Log out</button></p>
		<div id="passkeys"></div>
		<p id="from_disk" hidden><b>This page was opened from your disk.</b> The documentation and the example code work. To send requests, install the APIs first.</p>
		<details id="install">
			<summary>Install</summary>
			<ol>
				<li>Copy this folder to a web server with Apache (<code>mod_rewrite</code>, <code>mod_env</code>), PHP 8 and MySQL or MariaDB. On your computer, MAMP, XAMPP or AMPPS will do.</li>
				<li>Load the files of <code>sql/</code> into MySQL, with phpMyAdmin for example.</li>
				<li>Make the keys of the login tokens: <code>php lib/setup.php keys</code></li>
				<li>Write these settings in the Apache configuration of the site, or for a test in a <code>.htaccess</code> file next to this page:<pre id="settings"></pre></li>
				<li>So that people who forget their password receive a link, PHP must be able to send e-mails. Otherwise, remove the line <code>PASSWORD_URL</code>.</li>
				<li>Prepare a first account: <code>php lib/setup.php account</code> writes the SQL to run. To make it an administrator, run this too:<pre id="admin_sql"></pre></li>
				<li>If some fields hold photos or files: <code>php lib/setup.php files</code></li>
				<li>Before going online, check the rights of every table, on a copy of the site with <code>API_ENV</code> set to <code>test</code>: <code>php lib/tests.php http://localhost/mysite</code></li>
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
	const PASSKEY = 'lib/passkey.php';
	const FILES = {upload: 'lib/upload.php', folder: 'files'};
	</script>
	<script src="{library}"></script>
	{texts}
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
ini_set('zend.exception_ignore_args', '1'); // the values received by the functions are never written in a log: they may be private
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
	try {
		$query = $mysqli->prepare($statement);
		$query->execute(array_map(fn($value) => is_bool($value) ? (int)$value : $value, $values));
		return $query->get_result() ?: $query->affected_rows;
	}
	catch (mysqli_sql_exception $e) {
		// Refusals by MySQL caused by the request itself: duplicate record, missing field, text too long, or record still used by another
		if ($e->getCode() == 1062) http_reply(400, 'already_exists');
		if ($e->getCode() == 1364) http_reply(400, 'field_required');
		if ($e->getCode() == 1406) http_reply(400, 'value_too_long');
		if (in_array($e->getCode(), array(1264, 1292, 1366))) http_reply(400, 'invalid_value'); // number too large, impossible date...
		if (in_array($e->getCode(), array(3819, 4025))) http_reply(400, 'value_refused'); // MySQL or MariaDB: CHECK constraint that the API does not know how to read
		if ($e->getCode() == 1451) http_reply(400, 'still_used_by_another_record');
		if (IS_TEST) throw $e;
		// The message of MySQL may quote a private text. Online, the logs only keep its number and the query, where each value is a ?
		throw new Exception('MySQL error '.$e->getCode().' in '.$statement);
	}
}

// Columns of a table: name => type
function sql_columns(string $table): array {
	return array_column(mysqli_fetch_all(sql_prepared("SHOW COLUMNS FROM \`".$table."\`"), MYSQLI_ASSOC), 'Type', 'Field');
}

// Columns marked [SECRET] or [PASSWORD] in their comment
function sql_secrets(string $table): array {
	$columns = mysqli_fetch_all(sql_prepared("SHOW FULL COLUMNS FROM \`".$table."\`"), MYSQLI_ASSOC);
	return array_column(array_filter($columns, fn($column) => preg_match('/^[^\\[\\]]*\\[[A-Z_|]*(SECRET|PASSWORD)/', $column['Comment'])), 'Field');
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

// CHECK A PASSWORD chosen by someone. $name = the start of the error, outings_code for example
// Length protects better than capitals and symbols: a short sentence is easy to remember and hard to guess
const PASSWORD_MIN = 12; // characters. The page checks it too: see lib/common.js
const PASSWORD_MAX = 72; // bytes: bcrypt ignores the rest
function check_password(mixed $password, string $name) {
	if (!is_string($password)) http_reply(400, $name.'_format');
	if (mb_strlen($password) < PASSWORD_MIN) http_reply(400, $name.'_too_short');
	if (strlen($password) > PASSWORD_MAX) http_reply(400, $name.'_too_long');
	if (count(array_unique(mb_str_split($password))) < 5) http_reply(400, $name.'_too_simple'); // aaaaaaaaaaaa
}

// MAKE A STRONG PASSWORD: 20 characters at random, without l, o, 0 and 1, which look alike. k7mfa-x2r9c-hq4tb-w8ezn
function new_password(): string {
	$letters = 'abcdefghijkmnpqrstuvwxyz23456789';
	$password = '';
	for ($i = 0; $i < 20; $i++) $password .= $letters[random_int(0, 31)];
	return implode('-', str_split($password, 5));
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
	$secrets = sql_secrets($table);
	foreach ($changes as $field => $value)
		if (($field != 'passwd') && !in_array($field, $secrets)) // a secret must not be copied into the history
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
// A token = header.content.signature. The private key makes it (login.php, passkey.php), the public key checks it (all the APIs).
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

// Log an account in, once its password or its passkey has been checked: answer with a token that lasts one day
// The administrator rights come from the administrators table, if it exists: one table_xxx field per table
function open_session(string $uuid, string $username) {
	global $_CITIZEN, $_JSON;
	$rights = array();
	if (mysqli_num_rows(sql_prepared("SHOW TABLES LIKE 'administrators'")))
		foreach (mysqli_fetch_assoc(sql_prepared("SELECT * FROM \`administrators\` WHERE \`citizen_uuid\`=?", $uuid)) ?? array() as $field => $level)
			if (str_starts_with($field, 'table_') && $level) $rights[$field] = (int)$level;
	$_CITIZEN = array('uuid' => $uuid);
	$_JSON['jwt'] = jwt_sign(array('sub' => $uuid, 'username' => $username, 'iat' => time(), 'exp' => time() + 86400, 'roles' => array('administrator' => $rights)));
	http_reply(200);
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

// An administrator is about to delete a record: show the ones that depend on it
if (($_SERVER['REQUEST_METHOD'] === 'GET') && isset($_GET['_linked']))
	try {
		include_once(__DIR__.'/linked.php');
		show_linked_records($_GET['_linked'], $_GET['uuid'] ?? '');
	} catch (Throwable $e) { http_reply(500, "L".$e->getLine().":".$e); }
`,

'lib/linked.php': `<?php
// WHAT WOULD HAPPEN TO THE OTHER RECORDS if this one were deleted? Nothing is deleted here. Called by init_api.php:
//   GET apiV1/get/outing/?_linked=outings&uuid=...   answers linked = [{server, table, action, number, uuids}]
// action: BLOCK  must be deleted first, or linked to another record   ERASE  deleted with it   EMPTY  kept, without the link
// The links are the foreign keys of MySQL. They can go far: a record deleted with this one may itself be needed by others.
// Only for administrators who may delete in this table. Common.js shows the answer: see removeRecord()

const LINKED_SHOWN = 20; // uuids given for each table
const LINKED_DEPTH = 5; // links followed one after the other

function show_linked_records($table, $uuid) {
	global $_ADMINISTRATOR, $_JSON;
	if (!is_string($table) || !is_uuid($uuid)) http_reply(400, 'invalid_uuid');
	// The name of the table goes into the queries: it must be one of the rights of this account, so nothing else can be slipped in
	if (($_ADMINISTRATOR['table_'.$table] ?? 0) < 4) http_reply(400, 'permission_denied_to_delete_'.$table);
	$_JSON['linked'] = merge_links(linked_records(MYSQL_BASE, $table, '\`uuid\`=?', $uuid));
	http_reply(200);
}

// The records that point to those of a table that meet $condition, then those that point to the ones deleted with them
function linked_records(string $server, string $table, string $condition, string $uuid, int $depth = 1): array {
	$links = array();
	foreach (keys_to($server, $table) as $key)
	{
		$action = array('CASCADE' => 'ERASE', 'SET NULL' => 'EMPTY')[$key['rule']] ?? 'BLOCK';
		$linked = "\`".$key['field']."\` IN (SELECT \`".$key['target']."\` FROM \`".$server."\`.\`".$table."\` WHERE ".$condition.")";
		$link = count_linked($key['server'], $key['table'], $linked, $uuid, $action);
		if (!$link) continue;
		$links[] = $link;
		if (($action == 'ERASE') && ($depth < LINKED_DEPTH)) array_push($links, ...linked_records($key['server'], $key['table'], $linked, $uuid, $depth + 1));
	}
	return $links;
}

// The foreign keys that point to a table
function keys_to(string $server, string $table): array {
	return mysqli_fetch_all(sql_prepared("SELECT k.\`TABLE_SCHEMA\` AS \`server\`, k.\`TABLE_NAME\` AS \`table\`, k.\`COLUMN_NAME\` AS \`field\`, k.\`REFERENCED_COLUMN_NAME\` AS \`target\`, r.\`DELETE_RULE\` AS \`rule\` "
		."FROM \`information_schema\`.\`KEY_COLUMN_USAGE\` k JOIN \`information_schema\`.\`REFERENTIAL_CONSTRAINTS\` r "
		."ON r.\`CONSTRAINT_SCHEMA\`=k.\`CONSTRAINT_SCHEMA\` AND r.\`TABLE_NAME\`=k.\`TABLE_NAME\` AND r.\`CONSTRAINT_NAME\`=k.\`CONSTRAINT_NAME\` "
		."WHERE k.\`REFERENCED_TABLE_SCHEMA\`=? AND k.\`REFERENCED_TABLE_NAME\`=? ORDER BY k.\`TABLE_NAME\`, k.\`COLUMN_NAME\`", $server, $table), MYSQLI_ASSOC);
}

// How many, and which ones. null if there are none. A table that this administrator may not read is named, without a number
function count_linked(string $server, string $table, string $condition, string $uuid, string $action): ?array {
	global $_ADMINISTRATOR;
	$from = " FROM \`".$server."\`.\`".$table."\` WHERE ".$condition;
	$number = (int)mysqli_fetch_row(sql_prepared("SELECT COUNT(*)".$from, $uuid))[0];
	if (!$number) return null;
	$link = array('server' => $server, 'table' => $table, 'action' => $action, 'number' => null, 'uuids' => array());
	if (($_ADMINISTRATOR['table_'.$table] ?? 0) < 1) return $link;
	$link['number'] = $number;
	$link['uuids'] = array_column(mysqli_fetch_all(sql_prepared("SELECT \`uuid\`".$from." ORDER BY \`uuid\` LIMIT ".LINKED_SHOWN, $uuid), MYSQLI_ASSOC), 'uuid');
	return $link;
}

// A table reached by two paths is shown once, with the larger number
function merge_links(array $links): array {
	$merged = array();
	foreach ($links as $link)
	{
		$key = $link['server'].'.'.$link['table'].'.'.$link['action'];
		if (!isset($merged[$key]) || ($link['number'] > $merged[$key]['number'])) $merged[$key] = $link;
	}
	return array_values($merged);
}
`,

'lib/login.php': `<?php
// LOG IN: POST email=...&passwd=...  Returns a token, to send back in the Authorization header of each call
// The accounts are in the citizens table (email, passwd, username, disabled) of the database ACCOUNTS_BASE.
// To log in without a password: passkey.php
define('MYSQL_BASE', getenv('ACCOUNTS_BASE') ?: 'club');
include_once(__DIR__.'/init_api.php');

try {
	if (!http_method('POST', 'email') || !http_method('POST', 'passwd') || !is_string($_POST['email']) || !is_string($_POST['passwd'])) http_reply(400, 'email_and_passwd_required');
	$citizen = mysqli_fetch_assoc(sql_prepared("SELECT \`uuid\`, \`username\`, \`passwd\` FROM \`citizens\` WHERE \`email\`=? AND \`disabled\` IS NULL", $_POST['email']));
	// Unknown account: compute a hash anyway, otherwise the faster answer would show who has an account
	$right = $citizen ? password_verify($_POST['passwd'], $citizen['passwd']) : !password_hash($_POST['passwd'], PASSWORD_BCRYPT);
	if (!$right) http_reply(401, 'wrong_email_or_passwd');

	open_session($citizen['uuid'], $citizen['username']);
} catch (Throwable $e) { http_reply(500, "L".$e->getLine().":".$e); }
`,

'lib/mail.php': `<?php
// SEND AN E-MAIL: used by signup.php and password.php. To use another sending service, this is the only file to change
// $message = array(subject, text). {link} in the text is replaced by $link. Setting: MAIL_FROM, the sender
function send_mail(string $email, array $message, string $link = ''): bool {
	$headers = array('From' => setting('MAIL_FROM'), 'Content-Type' => 'text/plain; charset=utf-8');
	return mail($email, $message[0], str_replace('{link}', $link, $message[1]), $headers);
}
`,

'lib/messages.json': `{
	"flags": {
		"aa": "",
		"ab": "",
		"af": "🇿🇦",
		"ak": "🇬🇭",
		"am": "🇪🇹",
		"an": "",
		"ar": "🇸🇦",
		"as": "🇮🇳",
		"av": "",
		"ay": "🇧🇴",
		"az": "🇦🇿",
		"ba": "",
		"be": "🇧🇾",
		"bg": "🇧🇬",
		"bi": "🇻🇺",
		"bm": "🇲🇱",
		"bn": "🇧🇩",
		"bo": "🇨🇳",
		"br": "",
		"bs": "🇧🇦",
		"ca": "🇦🇩",
		"ce": "🇷🇺",
		"ch": "🇬🇺",
		"co": "🇫🇷",
		"cr": "",
		"cs": "🇨🇿",
		"cu": "",
		"cv": "",
		"cy": "🏴󠁧󠁢󠁷󠁬󠁳󠁿",
		"da": "🇩🇰",
		"de": "🇩🇪",
		"dv": "🇲🇻",
		"dz": "🇧🇹",
		"ee": "🇬🇭",
		"el": "🇬🇷",
		"en": "🇬🇧",
		"eo": "",
		"es": "🇪🇸",
		"et": "🇪🇪",
		"eu": "🇪🇸",
		"fa": "🇮🇷",
		"ff": "🇸🇳",
		"fi": "🇫🇮",
		"fj": "🇫🇯",
		"fo": "🇫🇴",
		"fr": "🇫🇷",
		"fy": "🇳🇱",
		"ga": "🇮🇪",
		"gd": "🏴󠁧󠁢󠁳󠁣󠁴󠁿",
		"gl": "🇪🇸",
		"gn": "🇵🇾",
		"gu": "🇮🇳",
		"gv": "🇮🇲",
		"ha": "🇳🇬",
		"he": "🇮🇱",
		"hi": "🇮🇳",
		"ho": "",
		"hr": "🇭🇷",
		"ht": "🇭🇹",
		"hu": "🇭🇺",
		"hy": "🇦🇲",
		"hz": "",
		"ia": "",
		"id": "🇮🇩",
		"ie": "",
		"ig": "🇳🇬",
		"ii": "",
		"ik": "",
		"io": "",
		"is": "🇮🇸",
		"it": "🇮🇹",
		"iu": "🇨🇦",
		"ja": "🇯🇵",
		"jv": "🇮🇩",
		"ka": "🇬🇪",
		"kg": "🇨🇩",
		"ki": "🇰🇪",
		"kj": "",
		"kk": "🇰🇿",
		"kl": "🇬🇱",
		"km": "🇰🇭",
		"kn": "🇮🇳",
		"ko": "🇰🇷",
		"kr": "",
		"ks": "",
		"ku": "🇮🇶",
		"kv": "",
		"kw": "",
		"ky": "🇰🇬",
		"la": "",
		"lb": "🇱🇺",
		"lg": "🇺🇬",
		"li": "",
		"ln": "🇨🇩",
		"lo": "🇱🇦",
		"lt": "🇱🇹",
		"lu": "",
		"lv": "🇱🇻",
		"mg": "🇲🇬",
		"mh": "🇲🇭",
		"mi": "🇳🇿",
		"mk": "🇲🇰",
		"ml": "🇮🇳",
		"mn": "🇲🇳",
		"mr": "🇮🇳",
		"ms": "🇲🇾",
		"mt": "🇲🇹",
		"my": "🇲🇲",
		"na": "🇳🇷",
		"nb": "🇳🇴",
		"nd": "🇿🇼",
		"ne": "🇳🇵",
		"ng": "",
		"nl": "🇳🇱",
		"nn": "🇳🇴",
		"no": "🇳🇴",
		"nr": "",
		"nv": "",
		"ny": "🇲🇼",
		"oc": "",
		"oj": "",
		"om": "🇪🇹",
		"or": "🇮🇳",
		"os": "",
		"pa": "🇮🇳",
		"pi": "",
		"pl": "🇵🇱",
		"ps": "🇦🇫",
		"pt": "🇵🇹",
		"qu": "🇵🇪",
		"rm": "🇨🇭",
		"rn": "🇧🇮",
		"ro": "🇷🇴",
		"ru": "🇷🇺",
		"rw": "🇷🇼",
		"sa": "",
		"sc": "",
		"sd": "🇵🇰",
		"se": "",
		"sg": "🇨🇫",
		"si": "🇱🇰",
		"sk": "🇸🇰",
		"sl": "🇸🇮",
		"sm": "🇼🇸",
		"sn": "🇿🇼",
		"so": "🇸🇴",
		"sq": "🇦🇱",
		"sr": "🇷🇸",
		"ss": "🇸🇿",
		"st": "🇱🇸",
		"su": "🇮🇩",
		"sv": "🇸🇪",
		"sw": "🇹🇿",
		"ta": "🇱🇰",
		"te": "🇮🇳",
		"tg": "🇹🇯",
		"th": "🇹🇭",
		"ti": "🇪🇷",
		"tk": "🇹🇲",
		"tl": "🇵🇭",
		"tn": "🇧🇼",
		"to": "🇹🇴",
		"tr": "🇹🇷",
		"ts": "🇲🇿",
		"tt": "",
		"ty": "🇵🇫",
		"ug": "",
		"uk": "🇺🇦",
		"ur": "🇵🇰",
		"uz": "🇺🇿",
		"ve": "",
		"vi": "🇻🇳",
		"vo": "",
		"wa": "",
		"wo": "🇸🇳",
		"xh": "🇿🇦",
		"yi": "",
		"yo": "🇳🇬",
		"za": "",
		"zh": "🇨🇳",
		"zu": "🇿🇦"
	},
	"en": {
		"save": "Save",
		"delete": "Delete",
		"delete_sure": "Delete this record? It cannot be undone.",
		"delete_cancel": "Cancel",
		"linked_BLOCK": "These records prevent the deletion. Delete them first, or link them to another record:",
		"linked_ERASE": "Deleted at the same time:",
		"linked_EMPTY": "Kept, without their link to this record:",
		"linked_closed": "(you may not read this table)",
		"listen": "Listen",
		"list_{table}": "{table}",
		"display_{record}": "{record}",
		"create_{record}": "Add: {record}",
		"edit_{record}": "Edit: {record}",
		"check_required": "This field is required.",
		"check_choice": "This choice is not in the list.",
		"check_length": "This text is too long: {limit} characters at most.",
		"check_bytes": "This text is too long: {limit} bytes at most. A letter takes 1 to 4 bytes.",
		"check_format": "This text does not have the expected format.",
		"check_email": "Write an e-mail address: name@example.org",
		"check_phone": "Write the number with the code of the country: +14155550123",
		"check_phone_length": "Check this number: it has {count} digits after the code of the country, instead of {limit}.",
		"check_country": "Country",
		"check_password_again": "Write the password a second time",
		"check_password_different": "The two passwords are not the same.",
		"check_password_short": "Write at least {limit} characters. A short sentence is easy to remember.",
		"check_password_long": "This password is too long.",
		"check_password_simple": "This password is too easy to guess: use more different letters.",
		"check_password_make": "Make a strong password",
		"check_password_empty": "Empty: a strong one is made for you",
		"check_password_unchanged": "Empty: the password does not change",
		"check_url": "Write a whole address: https://www.example.org",
		"check_domain": "Write a domain name: example.org",
		"check_digits": "Write only digits.",
		"check_color": "Write a color: #1e90ff",
		"check_decimals": "Write {limit} digits at most after the point.",
		"check_past": "This date must not be in the future.",
		"check_future": "This date must not be in the past.",
		"check_extension": "Choose a file of this kind: {limit}.",
		"check_sending": "The file is being sent...",
		"check_remove": "Remove the file",
		"check_crop": "Place the photo in the frame, then confirm.",
		"crop_help": "Drag the photo to place it in the frame, or use the arrow keys.",
		"crop_zoom": "Zoom in",
		"crop_save": "Use this photo",
		"crop_cancel": "Cancel",
		"check_uuid": "This is not the identifier of a record.",
		"check_int": "Write a whole number.",
		"check_decimal": "Write a number.",
		"check_boolean": "Answer yes or no.",
		"check_date": "This date does not exist.",
		"check_datetime": "This date or time does not exist.",
		"check_search": "Search by name",
		"check_nothing": "Nothing found. Write the whole name, or at least 5 letters of it.",
		"check_json": "Write valid JSON, for example {\\"en\\": \\"Hello\\"}",
		"check_>=": "The minimum is {limit}.",
		"check_<=": "The maximum is {limit}.",
		"check_>": "The value must be greater than {limit}.",
		"check_<": "The value must be less than {limit}.",
		"network_error": "The server does not answer.",
		"login_required": "Log in first.",
		"invalid_token_login_again": "Your session has ended: log in again.",
		"wrong_email_or_passwd": "Wrong e-mail or password.",
		"email_and_passwd_required": "Write your e-mail and your password.",
		"email_or_token_and_passwd_required": "Write your e-mail, or your password after opening the link.",
		"passkeys": "Passkeys",
		"passkey_why": "With a passkey, you log in with your finger, your face or the code of your device, without a password.",
		"passkey_add": "Add a passkey",
		"passkey_remove": "Remove",
		"passkey_remove_sure": "Remove this passkey? It will no longer open your account.",
		"passkey_used": "Last used:",
		"passkey_cancelled": "No passkey was used.",
		"passkey_already_here": "This device already has a passkey for your account.",
		"passkey_wrong_site": "The passkeys of this site do not work at this address.",
		"passkeys_not_ready": "Passkeys are not set up on this site yet.",
		"wrong_passkey": "This passkey does not open any account here.",
		"invalid_passkey": "This passkey could not be read.",
		"too_many_passkeys": "You have too many passkeys: remove one first.",
		"login_too_old": "To protect your account, log out, log in again, then add your passkey.",
		"invalid_email": "This e-mail address is not valid.",
		"invalid_or_expired_link": "This link is wrong or too old.",
		"password_title": "Choose a new password",
		"password_email": "E-mail",
		"password_send": "Send me a link",
		"password_sent": "A message is on its way to this address. Open its link within one hour. If nothing comes, look in your unwanted mail. At most 3 messages are sent per day.",
		"password_new": "New password",
		"password_save": "Save my new password",
		"password_changed": "Your password has changed.",
		"password_back": "Back",
		"password_not_ready": "This site cannot send new passwords yet.",
		"passwd_too_simple": "This password is too easy to guess: use more different letters.",
		"passwd_too_short": "This password is too short.",
		"passwd_too_long": "This password is too long.",
		"mail_not_sent": "The e-mail could not be sent.",
		"quota_exceeded": "Too many requests: try again later.",
		"already_exists": "This record already exists.",
		"still_used_by_another_record": "Another record still uses this one.",
		"field_required": "A required field is missing.",
		"unknown_field": "This field does not exist.",
		"unknown_request": "This request does not exist.",
		"invalid_value": "A value is not valid.",
		"value_refused": "A value breaks a rule of the database.",
		"value_too_long": "A value is too long.",
		"invalid_search_value": "This value cannot be searched.",
		"search_criteria_missing": "Say what to search for.",
		"paging_not_allowed": "This table can only be searched, not browsed.",
		"invalid_page_or_limit": "This page number or size is not valid.",
		"invalid_order": "This sort order is not possible.",
		"file_missing": "No file was received.",
		"file_too_large": "This file is too large.",
		"photo_too_large": "This photo has too many pixels.",
		"image_not_readable": "This photo cannot be opened.",
		"file_extension_refused": "This kind of file is refused.",
		"file_content_refused": "The content of this file is refused.",
		"file_not_saved": "The file could not be saved.",
		"too_many_files_today": "Too many files today: try again tomorrow.",
		"not_valid_json_for_{table}": "The data sent for “{table}” cannot be read.",
		"{table}_uuid_missing": "“{table}”: the identifier of the record is missing.",
		"{table}_uuid_malformed": "“{table}”: this is not the identifier of a record.",
		"{table}_uuid_not_found": "“{table}”: this record does not exist.",
		"no_summary_of_{table}": "“{table}”: there is no summary yet.",
		"no_{record}_deleted": "Nothing was deleted: “{record}”.",
		"permission_denied_to_get_{table}": "You may not read this record: “{table}”.",
		"permission_denied_to_read_{table}": "You may not read “{table}”.",
		"permission_denied_to_post_{table}": "You may not add to “{table}”.",
		"permission_denied_to_create_{table}": "You may not add to “{table}”.",
		"permission_denied_to_put_this_field_of_{table}": "You may not edit this field of “{table}”.",
		"permission_denied_to_put_{table}": "You may not edit this record: “{table}”.",
		"permission_denied_to_modify_{table}": "You may not edit “{table}”.",
		"permission_denied_to_delete_{table}": "You may not delete this record: “{table}”.",
		"{table}_is_frozen": "“{table}”: this record can no longer be edited.",
		"{table}_published_is_automatic": "“{table}”: the server fills in the date of publication.",
		"{table}_status_is_automatic": "“{table}”: the server alone sets this status.",
		"{table}_status_is_for_administrators": "“{table}”: only an administrator sets this status.",
		"{table}_status_change_not_allowed": "“{table}”: this change of status is not possible.",
		"{table}_{field}_required": "“{field}”: this field is required.",
		"{table}_{field}_value_too_long": "“{field}”: this text is too long.",
		"{table}_{field}_too_long": "“{field}”: this text is too long.",
		"{table}_{field}_too_short": "“{field}”: this password is too short.",
		"{table}_{field}_too_simple": "“{field}”: this password is too easy to guess.",
		"{table}_{field}_format": "“{field}”: this text does not have the expected format.",
		"{table}_{field}_enumnotaccepted": "“{field}”: this choice is not in the list.",
		"{table}_{field}_enum_value_not_accepted": "“{field}”: this choice is not in the list.",
		"{table}_{field}_outofrange": "“{field}”: this value is too low or too high.",
		"{table}_{field}_must_be_past": "“{field}”: this date must not be in the future.",
		"{table}_{field}_must_be_future": "“{field}”: this date must not be in the past.",
		"{table}_{field}_is_permanent": "“{field}”: this field never changes once added.",
		"{table}_{field}_is_secret": "“{field}”: this field is secret.",
		"{table}_{field}_is_for_administrators": "“{field}”: only an administrator may fill it in.",
		"{table}_{field}_is_for_recipient": "“{field}”: only the recipient may fill it in.",
		"invalid_reference_{table}_{field}": "“{field}”: the record it points to does not exist.",
		"invalid_uuid_{table}_{field}": "“{field}”: this is not the identifier of a record.",
		"invalid_int_{table}_{field}": "“{field}”: write a whole number.",
		"invalid_decimal_{table}_{field}": "“{field}”: write a number.",
		"invalid_boolean_{table}_{field}": "“{field}”: answer yes or no.",
		"invalid_date_{table}_{field}": "“{field}”: this date does not exist.",
		"invalid_datetime_{table}_{field}": "“{field}”: this date or time does not exist.",
		"invalid_json_{table}_{field}": "“{field}”: this is not valid JSON."
	},
	"fr": {
		"save": "Enregistrer",
		"delete": "Supprimer",
		"delete_sure": "Supprimer cette fiche ? C'est définitif.",
		"delete_cancel": "Annuler",
		"linked_BLOCK": "Ces fiches empêchent la suppression. Supprimez-les d'abord, ou reliez-les à une autre fiche :",
		"linked_ERASE": "Supprimées en même temps :",
		"linked_EMPTY": "Gardées, sans leur lien avec cette fiche :",
		"linked_closed": "(vous n'avez pas le droit de lire cette table)",
		"listen": "Écouter",
		"list_{table}": "{table}",
		"display_{record}": "{record}",
		"create_{record}": "Ajouter : {record}",
		"edit_{record}": "Modifier : {record}",
		"check_required": "Ce champ est obligatoire.",
		"check_choice": "Ce choix n'est pas dans la liste.",
		"check_length": "Ce texte est trop long : {limit} caractères au plus.",
		"check_bytes": "Ce texte est trop long : {limit} octets au plus. Une lettre prend de 1 à 4 octets.",
		"check_format": "Ce texte n'a pas le format attendu.",
		"check_email": "Écrivez une adresse e-mail : nom@example.org",
		"check_phone": "Écrivez le numéro avec l'indicatif du pays : +33612345678",
		"check_phone_length": "Vérifiez ce numéro : il a {count} chiffres après l'indicatif du pays, au lieu de {limit}.",
		"check_country": "Pays",
		"check_password_again": "Écrivez le mot de passe une deuxième fois",
		"check_password_different": "Les deux mots de passe sont différents.",
		"check_password_short": "Écrivez au moins {limit} caractères. Une petite phrase est facile à retenir.",
		"check_password_long": "Ce mot de passe est trop long.",
		"check_password_simple": "Ce mot de passe est trop facile à deviner : variez les lettres.",
		"check_password_make": "Créer un mot de passe solide",
		"check_password_empty": "Vide : un mot de passe solide est créé",
		"check_password_unchanged": "Vide : le mot de passe ne change pas",
		"check_url": "Écrivez une adresse complète : https://www.example.org",
		"check_domain": "Écrivez un nom de domaine : example.org",
		"check_digits": "Écrivez seulement des chiffres.",
		"check_color": "Écrivez une couleur : #1e90ff",
		"check_decimals": "Écrivez {limit} chiffres au plus après la virgule.",
		"check_past": "Cette date ne doit pas être dans le futur.",
		"check_future": "Cette date ne doit pas être dans le passé.",
		"check_extension": "Choisissez un fichier de ce type : {limit}.",
		"check_sending": "Le fichier est en cours d'envoi...",
		"check_remove": "Retirer le fichier",
		"check_crop": "Placez la photo dans le cadre, puis validez.",
		"crop_help": "Faites glisser la photo pour la placer dans le cadre, ou utilisez les flèches du clavier.",
		"crop_zoom": "Agrandir",
		"crop_save": "Utiliser cette photo",
		"crop_cancel": "Annuler",
		"check_uuid": "Ce n'est pas l'identifiant d'une fiche.",
		"check_int": "Écrivez un nombre entier.",
		"check_decimal": "Écrivez un nombre.",
		"check_boolean": "Répondez par oui ou par non.",
		"check_date": "Cette date n'existe pas.",
		"check_datetime": "Cette date ou cette heure n'existe pas.",
		"check_search": "Chercher par nom",
		"check_nothing": "Rien trouvé. Écrivez le nom entier, ou au moins 5 lettres.",
		"check_json": "Écrivez du JSON valide, par exemple {\\"fr\\": \\"Bonjour\\"}",
		"check_>=": "Le minimum est {limit}.",
		"check_<=": "Le maximum est {limit}.",
		"check_>": "La valeur doit être supérieure à {limit}.",
		"check_<": "La valeur doit être inférieure à {limit}.",
		"network_error": "Le serveur ne répond pas.",
		"login_required": "Connectez-vous d'abord.",
		"invalid_token_login_again": "Votre session est terminée : connectez-vous de nouveau.",
		"wrong_email_or_passwd": "E-mail ou mot de passe incorrect.",
		"email_and_passwd_required": "Écrivez votre e-mail et votre mot de passe.",
		"email_or_token_and_passwd_required": "Écrivez votre e-mail, ou votre mot de passe après avoir ouvert le lien.",
		"passkeys": "Clés d'accès",
		"passkey_why": "Avec une clé d'accès, vous vous connectez avec votre doigt, votre visage ou le code de votre appareil, sans mot de passe.",
		"passkey_add": "Ajouter une clé d'accès",
		"passkey_remove": "Retirer",
		"passkey_remove_sure": "Retirer cette clé d'accès ? Elle n'ouvrira plus votre compte.",
		"passkey_used": "Dernière utilisation :",
		"passkey_cancelled": "Aucune clé d'accès n'a été utilisée.",
		"passkey_already_here": "Cet appareil a déjà une clé d'accès pour votre compte.",
		"passkey_wrong_site": "Les clés d'accès de ce site ne fonctionnent pas à cette adresse.",
		"passkeys_not_ready": "Les clés d'accès ne sont pas encore réglées sur ce site.",
		"wrong_passkey": "Cette clé d'accès n'ouvre aucun compte ici.",
		"invalid_passkey": "Cette clé d'accès est illisible.",
		"too_many_passkeys": "Vous avez trop de clés d'accès : retirez-en une d'abord.",
		"login_too_old": "Pour protéger votre compte, déconnectez-vous, reconnectez-vous, puis ajoutez votre clé d'accès.",
		"invalid_email": "Cette adresse e-mail n'est pas valable.",
		"invalid_or_expired_link": "Ce lien est incorrect ou trop ancien.",
		"password_title": "Choisir un nouveau mot de passe",
		"password_email": "E-mail",
		"password_send": "M'envoyer un lien",
		"password_sent": "Un message part vers cette adresse. Ouvrez son lien dans l'heure. Si rien n'arrive, regardez dans les courriers indésirables. Au plus 3 messages sont envoyés par jour.",
		"password_new": "Nouveau mot de passe",
		"password_save": "Enregistrer mon nouveau mot de passe",
		"password_changed": "Votre mot de passe est changé.",
		"password_back": "Retour",
		"password_not_ready": "Ce site ne peut pas encore envoyer de lien pour changer de mot de passe.",
		"passwd_too_simple": "Ce mot de passe est trop facile à deviner : variez les lettres.",
		"passwd_too_short": "Ce mot de passe est trop court.",
		"passwd_too_long": "Ce mot de passe est trop long.",
		"mail_not_sent": "L'e-mail n'a pas pu être envoyé.",
		"quota_exceeded": "Trop de demandes : réessayez plus tard.",
		"already_exists": "Cette fiche existe déjà.",
		"still_used_by_another_record": "Une autre fiche utilise encore celle-ci.",
		"field_required": "Un champ obligatoire est vide.",
		"unknown_field": "Ce champ n'existe pas.",
		"unknown_request": "Cette demande n'existe pas.",
		"invalid_value": "Une valeur n'est pas valable.",
		"value_refused": "Une valeur ne respecte pas une règle de la base.",
		"value_too_long": "Une valeur est trop longue.",
		"invalid_search_value": "Cette valeur ne peut pas être cherchée.",
		"search_criteria_missing": "Précisez ce que vous cherchez.",
		"paging_not_allowed": "Cette table se consulte par recherche, pas page par page.",
		"invalid_page_or_limit": "Ce numéro ou cette taille de page n'est pas valable.",
		"invalid_order": "Ce tri n'est pas possible.",
		"file_missing": "Aucun fichier n'a été reçu.",
		"file_too_large": "Ce fichier est trop lourd.",
		"photo_too_large": "Cette photo a trop de pixels.",
		"image_not_readable": "Cette photo ne peut pas être ouverte.",
		"file_extension_refused": "Ce type de fichier est refusé.",
		"file_content_refused": "Le contenu de ce fichier est refusé.",
		"file_not_saved": "Le fichier n'a pas pu être enregistré.",
		"too_many_files_today": "Trop de fichiers aujourd'hui : réessayez demain.",
		"not_valid_json_for_{table}": "Les données envoyées pour « {table} » sont illisibles.",
		"{table}_uuid_missing": "« {table} » : il manque l'identifiant de la fiche.",
		"{table}_uuid_malformed": "« {table} » : ce n'est pas l'identifiant d'une fiche.",
		"{table}_uuid_not_found": "« {table} » : cette fiche n'existe pas.",
		"no_summary_of_{table}": "« {table} » : il n'y a pas encore de résumé.",
		"no_{record}_deleted": "Rien n'a été supprimé : « {record} ».",
		"permission_denied_to_get_{table}": "Vous ne pouvez pas lire cette fiche : « {table} ».",
		"permission_denied_to_read_{table}": "Vous ne pouvez pas lire « {table} ».",
		"permission_denied_to_post_{table}": "Vous ne pouvez rien ajouter dans « {table} ».",
		"permission_denied_to_create_{table}": "Vous ne pouvez rien ajouter dans « {table} ».",
		"permission_denied_to_put_this_field_of_{table}": "Vous ne pouvez pas modifier ce champ de « {table} ».",
		"permission_denied_to_put_{table}": "Vous ne pouvez pas modifier cette fiche : « {table} ».",
		"permission_denied_to_modify_{table}": "Vous ne pouvez pas modifier « {table} ».",
		"permission_denied_to_delete_{table}": "Vous ne pouvez pas supprimer cette fiche : « {table} ».",
		"{table}_is_frozen": "« {table} » : cette fiche ne peut plus être modifiée.",
		"{table}_published_is_automatic": "« {table} » : le serveur remplit la date de publication.",
		"{table}_status_is_automatic": "« {table} » : seul le serveur donne ce statut.",
		"{table}_status_is_for_administrators": "« {table} » : seul un administrateur donne ce statut.",
		"{table}_status_change_not_allowed": "« {table} » : ce changement de statut n'est pas possible.",
		"{table}_{field}_required": "« {field} » : ce champ est obligatoire.",
		"{table}_{field}_value_too_long": "« {field} » : ce texte est trop long.",
		"{table}_{field}_too_long": "« {field} » : ce texte est trop long.",
		"{table}_{field}_too_short": "« {field} » : ce mot de passe est trop court.",
		"{table}_{field}_too_simple": "« {field} » : ce mot de passe est trop facile à deviner.",
		"{table}_{field}_format": "« {field} » : ce texte n'a pas le format attendu.",
		"{table}_{field}_enumnotaccepted": "« {field} » : ce choix n'est pas dans la liste.",
		"{table}_{field}_enum_value_not_accepted": "« {field} » : ce choix n'est pas dans la liste.",
		"{table}_{field}_outofrange": "« {field} » : cette valeur est trop petite ou trop grande.",
		"{table}_{field}_must_be_past": "« {field} » : cette date ne doit pas être dans le futur.",
		"{table}_{field}_must_be_future": "« {field} » : cette date ne doit pas être dans le passé.",
		"{table}_{field}_is_permanent": "« {field} » : ce champ ne change plus une fois ajouté.",
		"{table}_{field}_is_secret": "« {field} » : ce champ est secret.",
		"{table}_{field}_is_for_administrators": "« {field} » : seul un administrateur peut le remplir.",
		"{table}_{field}_is_for_recipient": "« {field} » : seul le destinataire peut le remplir.",
		"invalid_reference_{table}_{field}": "« {field} » : la fiche liée n'existe pas.",
		"invalid_uuid_{table}_{field}": "« {field} » : ce n'est pas l'identifiant d'une fiche.",
		"invalid_int_{table}_{field}": "« {field} » : écrivez un nombre entier.",
		"invalid_decimal_{table}_{field}": "« {field} » : écrivez un nombre.",
		"invalid_boolean_{table}_{field}": "« {field} » : répondez par oui ou par non.",
		"invalid_date_{table}_{field}": "« {field} » : cette date n'existe pas.",
		"invalid_datetime_{table}_{field}": "« {field} » : cette date ou cette heure n'existe pas.",
		"invalid_json_{table}_{field}": "« {field} » : ce n'est pas du JSON valide."
	}
}
`,

'lib/passkey.php': `<?php
// LOG IN WITH A PASSKEY (Touch ID, Face ID, Windows Hello, code of the phone, security key), without a password
// The device makes a pair of keys. The private key never leaves it, this database only keeps the public key: stealing the database gives no access.
// Each time, the device signs a random text, the challenge. The signature also covers the address of the page, so a fake site cannot use it elsewhere.
//   1. POST challenge=login            gives a challenge to a visitor
//      POST login={...}                checks the signature, and returns a token like login.php
//   2. POST challenge=add              gives a challenge to a logged-in account
//      POST passkey={...}              adds the key to this account
//   3. GET                             lists the keys of the account
//      DELETE passkey=uuid             removes one
// Setting: PASSKEY_ORIGINS, the address of the site, for example https://www.example.org. Browsers ask for https, except on http://localhost
// The pages call loginWithPasskey() and showPasskeys(), in common.js. The standard: https://www.w3.org/TR/webauthn-3/
define('MYSQL_BASE', getenv('ACCOUNTS_BASE') ?: 'club');
include_once(__DIR__.'/init_api.php');

const CHALLENGE_MINUTES = 5; // how long a challenge lasts
const LOGIN_MINUTES = 10; // to add a key, one must have logged in since less than this: a token stolen later cannot add one
const PASSKEYS_MAX = 20; // per account

// The address comes from the settings, never from the browser: otherwise a fake site could give its own.
// The keys are tied to the host name of the first one: they also work on its subdomains, if they are in the list
$origins = array_filter(array_map(fn($origin) => rtrim(trim($origin), '/'), explode(',', setting('PASSKEY_ORIGINS'))));
$domain = $origins ? (string)parse_url(reset($origins), PHP_URL_HOST) : '';

// Write a new challenge. $citizen_uuid is empty for a visitor who logs in
function new_challenge(string $citizen_uuid): string {
	$challenge = base64url_encode(random_bytes(32));
	sql_prepared("DELETE FROM \`passkey_challenges\` WHERE \`expires\`<=NOW()");
	sql_prepared("INSERT INTO \`passkey_challenges\` (\`challenge_hash\`, \`citizen_uuid\`, \`expires\`) VALUES (?, ?, NOW() + INTERVAL ".CHALLENGE_MINUTES." MINUTE)", hash('sha256', $challenge), $citizen_uuid);
	return $challenge;
}

// Read what the page sent: JSON where each field is written in base64url
function read_answer(string $param, array $fields): array {
	$answer = is_json($_POST[$param]);
	foreach ($fields as $field) if (!is_string($answer[$field] ?? null)) http_reply(400, 'invalid_passkey');
	return array_map('base64url_decode', array_intersect_key($answer, array_flip($fields)));
}

// The checks common to adding a key and logging in. $type = webauthn.create or webauthn.get
function check_answer(array $answer, string $type, string $citizen_uuid) {
	global $origins, $domain;
	$client = json_decode($answer['client_data'], true);
	// A challenge works only once, even if what follows is refused: an answer that was intercepted cannot be sent again
	$challenge = is_string($client['challenge'] ?? null) ? $client['challenge'] : '';
	if (sql_prepared("DELETE FROM \`passkey_challenges\` WHERE \`challenge_hash\`=? AND \`citizen_uuid\`=? AND \`expires\`>NOW()", hash('sha256', $challenge), $citizen_uuid) != 1) http_reply(401, 'wrong_passkey');
	if ((($client['type'] ?? '') !== $type) || !in_array($client['origin'] ?? '', $origins, true) || !empty($client['crossOrigin'])) http_reply(401, 'wrong_passkey');
	// What the device says: fingerprint of the site (32 bytes), flags (1), counter (4)
	$device = $answer['device_data'];
	if ((strlen($device) < 37) || !hash_equals(hash('sha256', $domain, true), substr($device, 0, 32))) http_reply(401, 'wrong_passkey');
	// Flag 1: someone touched the device. Flag 4: the device recognized its owner, by finger, face or code
	if ((ord($device[32]) & 5) != 5) http_reply(401, 'wrong_passkey');
}
function sign_count(string $device): int { return unpack('N', $device, 33)[1]; }

// The public key, if it is of a kind that we ask for: ES256 (curve P-256) or RS256 (RSA, 2048 bits or more)
function read_key(string $key) {
	$key = openssl_pkey_get_public("-----BEGIN PUBLIC KEY-----\\n".chunk_split(base64_encode($key), 64)."-----END PUBLIC KEY-----\\n");
	$details = $key ? openssl_pkey_get_details($key) : array();
	$right = (($details['ec']['curve_name'] ?? '') === 'prime256v1') || ((($details['type'] ?? -1) === OPENSSL_KEYTYPE_RSA) && ($details['bits'] >= 2048));
	return $right ? $key : null;
}

try {
	if (!$domain) http_reply(400, 'passkeys_not_ready');
	$_JSON['domain'] = $domain;
	$citizen_uuid = $_CITIZEN['uuid'] ?? '';

	//========================================================================
	// 1. LOG IN. No e-mail is asked: the key says whose it is. Every refusal gives the same answer
	//========================================================================
	if (http_method('POST', 'challenge') && ($_POST['challenge'] === 'login'))
	{
		$_JSON['challenge'] = new_challenge('');
		http_reply(200);
	}
	if (http_method('POST', 'login'))
	{
		$answer = read_answer('login', array('id', 'client_data', 'device_data', 'signature', 'account'));
		check_answer($answer, 'webauthn.get', '');
		$passkey = mysqli_fetch_assoc(sql_prepared("SELECT p.\`uuid\`, p.\`citizen_uuid\`, p.\`public_key\`, p.\`sign_count\`, c.\`username\` FROM \`passkeys\` p JOIN \`citizens\` c ON c.\`uuid\`=p.\`citizen_uuid\` "
			."WHERE p.\`credential_hash\`=? AND c.\`disabled\` IS NULL", hash('sha256', $answer['id'])));
		if (!$passkey || ($passkey['citizen_uuid'] !== $answer['account'])) http_reply(401, 'wrong_passkey');
		$signed = $answer['device_data'].hash('sha256', $answer['client_data'], true);
		if (openssl_verify($signed, $answer['signature'], read_key(base64_decode($passkey['public_key'])), OPENSSL_ALGO_SHA256) !== 1) http_reply(401, 'wrong_passkey');
		// Some devices count their signatures: a count that does not go up shows a copied key. The others always say 0
		$count = sign_count($answer['device_data']);
		if (($count || $passkey['sign_count']) && ($count <= $passkey['sign_count'])) http_reply(401, 'wrong_passkey');

		sql_prepared("UPDATE \`passkeys\` SET \`sign_count\`=?, \`used\`=NOW() WHERE \`uuid\`=?", $count, $passkey['uuid']);
		open_session($passkey['citizen_uuid'], $passkey['username']);
	}

	//========================================================================
	// 2. ADD A KEY TO ONE'S ACCOUNT
	//========================================================================
	if (!$citizen_uuid) http_reply(401, 'login_required');
	if (http_method('POST', 'challenge') || http_method('POST', 'passkey'))
	{
		if (($payload['iat'] ?? 0) < time() - LOGIN_MINUTES * 60) http_reply(401, 'login_too_old');
		if (!mysqli_num_rows(sql_prepared("SELECT 1 FROM \`citizens\` WHERE \`uuid\`=? AND \`disabled\` IS NULL", $citizen_uuid))) http_reply(401, 'login_required');
		$known = array_column(mysqli_fetch_all(sql_prepared("SELECT \`credential_id\` FROM \`passkeys\` WHERE \`citizen_uuid\`=?", $citizen_uuid), MYSQLI_ASSOC), 'credential_id');
		if (count($known) >= PASSKEYS_MAX) http_reply(400, 'too_many_passkeys');
	}
	if (http_method('POST', 'challenge') && ($_POST['challenge'] === 'add'))
	{
		$_JSON['challenge'] = new_challenge($citizen_uuid);
		$_JSON['known'] = $known; // the browser does not make a second key on the same device
		http_reply(200);
	}
	if (http_method('POST', 'passkey'))
	{
		$answer = read_answer('passkey', array('id', 'client_data', 'device_data', 'public_key', 'name'));
		check_answer($answer, 'webauthn.create', $citizen_uuid);
		// Then comes the new key: model of the device (16 bytes), length of the identifier (2), identifier
		$device = $answer['device_data'];
		if (!(ord($device[32]) & 64) || (strlen($device) < 55)) http_reply(400, 'invalid_passkey');
		$id = substr($device, 55, unpack('n', $device, 53)[1]);
		if (($id === '') || ($id !== $answer['id']) || !read_key($answer['public_key'])) http_reply(400, 'invalid_passkey');

		sql_prepared("INSERT INTO \`passkeys\` (\`uuid\`, \`citizen_uuid\`, \`name\`, \`credential_id\`, \`credential_hash\`, \`public_key\`, \`sign_count\`, \`created\`) VALUES (UUID(), ?, ?, ?, ?, ?, ?, NOW())",
			$citizen_uuid, mb_substr(mb_scrub($answer['name']), 0, 60), base64url_encode($id), hash('sha256', $id), base64_encode($answer['public_key']), sign_count($device));
		http_reply(200);
	}

	//========================================================================
	// 3. LIST AND REMOVE ONE'S KEYS
	//========================================================================
	if (http_method('DELETE', 'passkey'))
	{
		if (!is_uuid($_DELETE['passkey'])) http_reply(400, 'invalid_uuid');
		if (!sql_prepared("DELETE FROM \`passkeys\` WHERE \`uuid\`=? AND \`citizen_uuid\`=?", $_DELETE['passkey'], $citizen_uuid)) http_reply(404, 'not_found');
		http_reply(200);
	}
	if ($_SERVER['REQUEST_METHOD'] === 'GET')
	{
		$_JSON['passkeys'] = mysqli_fetch_all(sql_prepared("SELECT \`uuid\`, \`name\`, \`credential_id\`, \`created\`, \`used\` FROM \`passkeys\` WHERE \`citizen_uuid\`=? ORDER BY \`created\`", $citizen_uuid), MYSQLI_ASSOC);
		http_reply(200);
	}
	http_reply(400, 'unknown_request');
} catch (Throwable $e) { http_reply(500, "L".$e->getLine().":".$e); }
`,

'lib/password.html': `<!DOCTYPE html>
<html>
<head>
	<meta charset="utf-8">
	<title>New password</title>
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<meta name="referrer" content="no-referrer">
	<style>
		body { font: 16px/1.5 system-ui, sans-serif; max-width: 480px; margin: 24px auto; padding: 0 16px; }
		label { display: block; margin: 14px 0; }
		input, button, select { font: inherit; padding: 6px 10px; border: 1px solid #8a887f; border-radius: 6px; background-color: white; }
		label input { display: block; box-sizing: border-box; width: 100%; margin: 4px 0; }
		button { cursor: pointer; }
		.main { background-color: #0e3d7e; color: white; }
		.refusal { display: block; color: #a3161b; }
		[aria-invalid=true] { outline: 2px solid #a3161b; }
		[hidden] { display: none !important; }
	</style>
</head>
<body>
	<p id="languages"></p>
	<h1 id="title"></h1>
	<form id="ask" novalidate></form>
	<form id="choose" novalidate hidden></form>
	<p id="message" role="status"></p>
	<p><a href="index.html" id="back"></a></p>

	<!-- This page receives the link sent by lib/password.php: write its address in the setting PASSWORD_URL -->
	<script>
	const API_BASE = '{folder}/apiV1';
	const LOGIN = 'lib/login.php';
	const PASSWORD = 'lib/password.php';
	</script>
	<script src="{library}"></script>
	{texts}
	<script src="{generated}"></script>
	<script>
	const byId = id => document.getElementById(id);
	const ask = byId('ask'), choose = byId('choose');
	let token = '', message = ''; // the token of the link, and the identifier of the text to show
	const say = identifier => { message = identifier; byId('message').textContent = identifier && translate(identifier); };
	const refuse = answer => say(answer.error);

	// Without this, leaving a box removes its message, which moves the button before the click ends: the click would be lost
	const stay = event => event.preventDefault();

	// What the two boxes hold, to check them like any other field
	const EMAIL = {TRANSLATION: 'password_email', REQUIRED: true, EMAIL: true, LENGTH: 100};
	const PASSWD = {TRANSLATION: 'password_new', REQUIRED: true, PASSWORD: true};

	// THE WHOLE PAGE, drawn again when the language changes
	function showPage() {
		document.title = byId('title').textContent = translate('password_title');
		byId('back').textContent = translate('password_back');
		say(message);

		const typed = ask.email?.value ?? '';
		ask.replaceChildren();
		addInput(ask, 'email', EMAIL, typed).autocomplete = 'email';
		addNode(ask, 'button', translate('password_send'), 'main').onmousedown = stay;

		// The address is shown, so that the browser saves the new password with the right account
		const email = choose.username?.value ?? '';
		choose.replaceChildren();
		const account = addNode(addNode(choose, 'label', translate('password_email')), 'input');
		Object.assign(account, {name: 'username', autocomplete: 'username', readOnly: true, value: email});
		addInput(choose, 'passwd', PASSWD);
		addNode(choose, 'button', translate('password_save'), 'main').onmousedown = stay;
	}

	// THE LINK received by e-mail: password.html#token=... The token is removed from the address, so that it does not stay in the history
	function readLink() {
		const found = new URLSearchParams(location.hash.slice(1)).get('token');
		if (!found) return;
		token = found;
		history.replaceState(null, '', location.pathname);
		logout(); // someone else may be logged in on this computer
		callApi('POST', PASSWORD, {token}, answer => {
			say('');
			choose.username.value = answer.email;
			ask.hidden = true;
			choose.hidden = false;
		}, refuse);
	}

	ask.onsubmit = event => {
		event.preventDefault();
		if (!checkInput(ask.email, EMAIL)) return ask.email.focus();
		callApi('POST', PASSWORD, {email: ask.email.value}, () => {
			ask.hidden = true;
			say('password_sent');
		}, refuse);
	};
	choose.onsubmit = event => {
		event.preventDefault();
		if (!checkInput(choose.passwd, PASSWD)) return choose.passwd.focus();
		const passwd = choose.passwd.value;
		callApi('POST', PASSWORD, {token, passwd}, answer => {
			choose.hidden = true;
			say('password_changed');
			login(LOGIN, answer.email, passwd, () => location.href = 'index.html', refuse);
		}, refuse);
	};

	addLanguageChoice(byId('languages'), showPage);
	showPage();
	addEventListener('hashchange', readLink);
	readLink();
	</script>
</body>
</html>
`,

'lib/password.php': `<?php
// FORGOTTEN PASSWORD
//   1. POST email=...                  sends a link to this address
//   2. POST token=...                  says if the link still works, and for which address: the page shows it
//   3. POST token=...&passwd=...       saves the new password. The link works only once
// Step 1 always gives the same answer: it does not say who has an account. Only the owner of the address learns it, by e-mail.
// Settings: PASSWORD_URL (the page that receives the link, password.html), MAIL_FROM (the sender)
define('MYSQL_BASE', getenv('ACCOUNTS_BASE') ?: 'club');
include_once(__DIR__.'/init_api.php');
include_once(__DIR__.'/mail.php');

const LINK_MINUTES = 60; // how long the link lasts
const LINKS_PER_DAY = 3; // most e-mails sent to one address in 24 hours, so that this cannot be used to harass someone

const MAIL_LINK = array('Choose a new password',
	"Hello,\\n\\nTo choose a new password, open this link:\\n{link}\\n\\nIt works once, for ".LINK_MINUTES." minutes. If you did not ask for it, ignore this message: your password does not change.\\n");
const MAIL_UNKNOWN = array('No account with this address',
	"Hello,\\n\\nSomeone asked for a new password with this address, but no account can be opened with it. You may have used another address.\\n\\nIf it was not you, ignore this message.\\n");
const MAIL_CHANGED = array('Your password has changed',
	"Hello,\\n\\nThe password of your account has just been changed.\\n\\nIf it was not you, ask for a new password right away: someone may be reading your e-mails. Then log in, and remove the passkeys that you do not know.\\n");

// The account of an address, as in login.php: a paused account cannot be opened
function find_account(string $email): ?array {
	return mysqli_fetch_assoc(sql_prepared("SELECT \`uuid\`, \`email\` FROM \`citizens\` WHERE \`email\`=? AND \`disabled\` IS NULL", $email));
}

try {
	// The address of the link comes from the settings, never from the browser: otherwise one could send a link to a fake site
	if (!setting('PASSWORD_URL') || !setting('MAIL_FROM')) http_reply(400, 'password_not_ready');

	//========================================================================
	// 1. SEND THE LINK
	//========================================================================
	if (http_method('POST', 'email'))
	{
		$email = is_string($_POST['email']) ? trim($_POST['email']) : '';
		if (!filter_var($email, FILTER_VALIDATE_EMAIL) || (strlen($email) > 100)) http_reply(400, 'invalid_email');

		// Same work whether the address is known or not: one row written, one e-mail sent. So the response time says nothing.
		// Write to the address of the account, not to the one that was typed: for MySQL, e and é are the same letter
		$account = find_account($email);
		$email = $account['email'] ?? $email;
		// The requests are kept for one day, even once used, to count them
		sql_prepared("DELETE FROM \`password_links\` WHERE \`created\`<=NOW() - INTERVAL 1 DAY");
		$sent = mysqli_fetch_row(sql_prepared("SELECT COUNT(*) FROM \`password_links\` WHERE \`email\`=?", $email))[0];
		if ($sent < LINKS_PER_DAY)
		{
			// The database only keeps the fingerprint of the token: someone who reads it could not use it
			$token = bin2hex(random_bytes(32));
			$mysqli->begin_transaction(); // an e-mail that could not be sent does not count
			sql_prepared("INSERT INTO \`password_links\` (\`uuid\`, \`email\`, \`token_hash\`, \`expires\`, \`created\`) VALUES (UUID(), ?, ?, NOW() + INTERVAL ".LINK_MINUTES." MINUTE, NOW())", $email, hash('sha256', $token));
			// After the #, the token stays in the browser: it is written in no server log
			if (!send_mail($email, $account ? MAIL_LINK : MAIL_UNKNOWN, setting('PASSWORD_URL').'#token='.$token)) http_reply(500, 'mail_not_sent');
			$mysqli->commit();
		}
		http_reply(200);
	}

	//========================================================================
	// 2. DOES THE LINK STILL WORK?
	//========================================================================
	if (!http_method('POST', 'token') || !is_string($_POST['token'])) http_reply(400, 'email_or_token_and_passwd_required');
	// FOR UPDATE makes a second request with the same link wait: it will no longer find it
	$mysqli->begin_transaction();
	$link = mysqli_fetch_assoc(sql_prepared("SELECT \`email\` FROM \`password_links\` WHERE \`token_hash\`=? AND \`expires\`>NOW() FOR UPDATE", hash('sha256', $_POST['token'])));
	$account = $link ? find_account($link['email']) : null;
	if (!$account) http_reply(400, 'invalid_or_expired_link');
	$_JSON['email'] = $account['email'];
	if (!isset($_POST['passwd'])) http_reply(200);

	//========================================================================
	// 3. SAVE THE NEW PASSWORD. If it is refused, the link still works
	//========================================================================
	check_password($_POST['passwd'], 'passwd');
	sql_update_prepared('citizens', $account['uuid'], array('passwd' => password_hash($_POST['passwd'], PASSWORD_BCRYPT)));
	sql_prepared("UPDATE \`password_links\` SET \`expires\`=NOW() WHERE \`email\`=?", $account['email']); // this link and the others sent to the same address
	$mysqli->commit();
	// The owner must know, even if this e-mail fails the password has changed
	if (!send_mail($account['email'], MAIL_CHANGED)) error_log('API '.MYSQL_BASE.' : mail_not_sent');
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
include_once(__DIR__.'/mail.php');

const LINK_HOURS = 24; // how long the link lasts
const LINKS_PER_DAY = 3; // most e-mails sent to one address in 24 hours, so that this cannot be used to harass someone

const MAIL_NEW = array('Confirm your e-mail address',
	"Hello,\\n\\nTo create your account, open this link and choose a password:\\n{link}\\n\\nIt works once, for ".LINK_HOURS." hours. If you did not ask for it, ignore this message: no account will be created.\\n");
const MAIL_KNOWN = array('You already have an account',
	"Hello,\\n\\nSomeone asked to create an account with this address, but it already has one. You can log in as usual. If you have forgotten your password, ask for a new one where you log in.\\n\\nIf it was not you, ignore this message: nothing has changed.\\n");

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
			if (!send_mail($email, $known ? MAIL_KNOWN : MAIL_NEW, setting('SIGNUP_URL').'#token='.$token)) http_reply(500, 'mail_not_sent');
		}
		http_reply(200);
	}

	//========================================================================
	// 2. CREATE THE ACCOUNT
	//========================================================================
	if (!http_method('POST', 'token') || !http_method('POST', 'passwd') || !is_string($_POST['token']) || !is_string($_POST['passwd'])) http_reply(400, 'email_or_token_and_passwd_required');
	check_password($_POST['passwd'], 'passwd');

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

'lib/tests.php': `<?php
// TEST THE APIS, on the command line only, on a copy of the site that is not online:
//   php lib/tests.php http://localhost/mysite          the address of the page index.html
// Four people call every method of every table, like a page would: a visitor, two accounts and an administrator.
// What must never happen is checked: writing without an account, editing or deleting the record of someone else, reading a secret field,
// a hidden record or a private one, getting in with a false token, slipping SQL in a value or in the name of a field.
// The test accounts and everything they have added are deleted at the end. Exit code: 0 if all is well, 1 otherwise.
//
// Settings: the same variables as the site. They are read in the .htaccess of the site if they are not in the terminal. API_ENV must be "test".
// Some fields follow a rule that this file cannot guess: give an example in cfg/tests.json: {"outings.code": "AB-123"}
if (PHP_SAPI != 'cli') { http_response_code(404); exit; }

// Something is missing: say what, with the exit code of a failure
function stop(string $why) { fwrite(STDERR, $why); exit(1); }

$site = dirname(__DIR__);
if (is_file($site.'/.htaccess') && preg_match_all('/^\\s*SetEnv\\s+(\\w+)\\s+(?:"([^"]*)"|(\\S*))/mi', file_get_contents($site.'/.htaccess'), $lines, PREG_SET_ORDER))
	foreach ($lines as $line) if (getenv($line[1]) === false) putenv($line[1].'='.($line[2] !== '' ? $line[2] : ($line[3] ?? '')));
define('MYSQL_BASE', getenv('ACCOUNTS_BASE') ?: 'club');
include_once(__DIR__.'/init_api.php');

$address = rtrim($argv[1] ?? '', '/');
if (!preg_match('/^https?:\\/\\//', $address)) stop("Give the address of the site: php lib/tests.php http://localhost/mysite\\n");
if (setting('API_ENV') != 'test') stop("These tests write in the databases. Run them on a copy of the site, with API_ENV=test in its settings.\\n");
$examples = is_file($site.'/cfg/tests.json') ? json_decode(file_get_contents($site.'/cfg/tests.json'), true, 512, JSON_THROW_ON_ERROR) : array();
$mark = 'test'.bin2hex(random_bytes(6)); // in every text written here, to find it in the answers
$people = array(); // name => {uuid, token}
$failures = $successes = $notes = 0;

mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
$mysql = new mysqli(setting('MYSQL_HOST', 'localhost'), setting('MYSQL_LOGIN', 'root'), setting('MYSQL_PASSWD'), MYSQL_BASE);
$mysql->set_charset('utf8mb4');

//========================================================================
// 1. TOOLS
//========================================================================
function query(string $sql, ...$values) {
	global $mysql;
	$statement = $mysql->prepare($sql);
	$statement->execute($values);
	$result = $statement->get_result();
	return $result ? $result->fetch_all(MYSQLI_ASSOC) : array();
}

// Call the site. $who: the name of someone in $people, '' for a visitor. Returns {code, text, json}
function call(string $method, string $url, string $who = '', array $data = array(), ?string $token = null): array {
	global $people;
	$token ??= $people[$who]['token'] ?? '';
	$context = stream_context_create(array('http' => array('method' => $method, 'ignore_errors' => true, 'timeout' => 30, 'content' => http_build_query($data),
		'header' => "Content-Type: application/x-www-form-urlencoded\\r\\n".($token ? "Authorization: Bearer ".$token."\\r\\n" : ''))));
	$text = @file_get_contents($url, false, $context);
	$code = (int)(explode(' ', $http_response_header[0] ?? '')[1] ?? 0);
	if ($code == 429) stop("The quota of calls is used up: raise QUOTA_ACCOUNT and QUOTA_VISITOR, or wait an hour.\\n");
	if (!$code) stop("No answer from ".$url."\\n");
	return array('code' => $code, 'text' => (string)$text, 'json' => json_decode((string)$text, true));
}
function is_refused(array $answer): bool { return ($answer['code'] >= 400) && ($answer['code'] < 500); }

function check(string $what, bool $isRight, array $answer = array()) {
	global $failures, $successes;
	if ($isRight) { $successes++; return; }
	$failures++;
	echo "  FAILED  ".$what.($answer ? ": ".$answer['code']." ".substr(preg_replace('/\\s+/', ' ', $answer['text']), 0, 200) : '')."\\n";
}
// Something the API refuses although the rights of the table allow it: a code block or a setting may do it on purpose
function note(string $what, array $answer) {
	global $notes;
	if ($answer['code'] >= 500) { check($what." must not break the server", false, $answer); return; }
	$notes++;
	echo "  note    ".$what.": ".$answer['code']." ".($answer['json']['error'] ?? '')."\\n";
}

// The record of this uuid, wherever it is in an answer
function find_record($json, string $uuid): ?array {
	if (!is_array($json)) return null;
	if (($json['uuid'] ?? '') === $uuid) return $json;
	foreach ($json as $inside) if ($found = find_record($inside, $uuid)) return $found;
	return null;
}

//========================================================================
// 2. EXAMPLES OF RECORDS
//========================================================================
// A table, as MySQL describes it: {mode, columns: name => {type, length, required, words}, checks, links: field => table}
function describe(string $base, string $table): array {
	static $known = array();
	if (isset($known[$base.$table])) return $known[$base.$table];
	$words = fn($comment) => preg_match('/\\[([^\\]]*)\\]/', $comment, $found) ? explode('|', $found[1]) : array();
	$info = query("SELECT TABLE_COMMENT AS c FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME=?", $base, $table)[0];
	$result = array('mode' => str_replace('PERSONNAL', 'PERSONAL', $words($info['c'])[0] ?? ''), 'columns' => array(), 'checks' => array(), 'links' => array());
	foreach (query("SHOW FULL COLUMNS FROM \`".$base."\`.\`".$table."\`") as $column)
		$result['columns'][$column['Field']] = array('type' => $column['Type'], 'length' => preg_match('/char\\((\\d+)\\)/', $column['Type'], $found) ? (int)$found[1] : 1000,
			'required' => ($column['Null'] == 'NO') && ($column['Default'] === null), 'words' => $words($column['Comment']));
	foreach (explode("\\n", query("SHOW CREATE TABLE \`".$base."\`.\`".$table."\`")[0]['Create Table']) as $line)
		if (preg_match('/ CHECK (\\(.*\\)),?$/', $line, $found)) $result['checks'][] = $found[1];
	foreach (query("SELECT COLUMN_NAME AS field, REFERENCED_TABLE_NAME AS target FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND REFERENCED_TABLE_NAME IS NOT NULL", $base, $table) as $link)
		$result['links'][$link['field']] = $link['target'];
	return $known[$base.$table] = $result;
}

// A value that this field accepts, null if none is found
function example(string $base, string $table, string $name) {
	global $examples, $mark;
	if (isset($examples[$table.'.'.$name])) return $examples[$table.'.'.$name];
	$info = describe($base, $table);
	['type' => $type, 'length' => $length, 'words' => $words] = $info['columns'][$name];
	$unique = substr($mark.bin2hex(random_bytes(4)), 0, $length);
	$rules = array_filter($info['checks'], fn($check) => preg_match_all('/\`(\\w+)\`/', $check, $found) && (array_unique($found[1]) == array($name)));
	preg_match_all('/\\d+(?:\\.\\d+)?/', implode(' ', $rules), $numbers);
	$byWord = array('EMAIL' => $unique.'@example.org', 'URL' => 'https://example.org/'.$unique, 'DOMAIN' => $unique.'.example.org', 'PHONE' => '+33612345678', 'CURRENCY' => 'EUR', 'COLOR' => '#336699',
		'MULTILNG' => json_encode(array('en' => $unique)), 'DIGITS' => '12345', 'PASSWORD' => $unique.' Quiet River', 'CODE_JSON' => '{}', 'PAST' => '2001-01-01', 'FUTURE' => '2900-01-01');
	$candidates = array_values(array_intersect_key($byWord, array_flip($words)));
	if (in_array('FILE', $words))
		foreach (array('jpg', 'pdf', 'txt', 'zip', 'mp3') as $extension)
		{
			$file = bin2hex(random_bytes(16)).'.'.$extension;
			$candidates[] = in_array('MULTILNG', $words) ? json_encode(array('en' => $file)) : $file;
		}
	if (preg_match("/^enum\\('((?:[^']|'')*)'/", $type, $found)) $candidates[] = str_replace("''", "'", $found[1]);
	elseif ($type == 'char(36)') $candidates[] = query("SELECT UUID() AS u")[0]['u'];
	elseif (preg_match('/^(date|time|year)/', $type)) array_push($candidates, '2026-01-31', date('Y-m-d'), '2001-01-01', '2900-01-01');
	elseif (preg_match('/int|decimal|float|double|bit/', $type)) array_push($candidates, 1, 0, 10, ...array_map(fn($number) => $number + 0, $numbers[0]));
	elseif (preg_match('/^json/', $type)) $candidates[] = '{}';
	else array_push($candidates, $unique, 'a', 'A', 'ABC', 'abc', '1', '12345', '{}');
	foreach ($candidates as $value)
	{
		if (is_string($value) && (strlen($value) > $length)) continue;
		$isRight = true;
		foreach ($rules as $rule)
			try { $isRight = $isRight && (query("SELECT ".$rule." AS r FROM (SELECT ".(is_string($value) ? "CONVERT(? USING utf8mb4)" : "?")." AS \`".$name."\`) AS example", $value)[0]['r'] !== 0); }
			catch (mysqli_sql_exception) { $isRight = false; }
		if ($isRight) return $value;
	}
	return null;
}

// Every field of a new record of $who. Its links point to records added for the test
function example_record(string $base, string $table, string $who, int $depth = 0): array {
	global $people;
	$info = describe($base, $table);
	$record = array();
	foreach ($info['columns'] as $name => $column)
	{
		if (in_array($name, array('uuid', 'created', 'updated', 'created_by', 'updated_by', 'published'))) continue;
		$target = $info['links'][$name] ?? '';
		if (($name == 'citizen_uuid') || ($target == 'citizens')) $value = $people[$who]['uuid'];
		elseif ($target && ($depth > 5)) $value = null;
		elseif ($target) $value = add_directly($base, $target, $who, $depth + 1);
		else $value = example($base, $table, $name);
		if (($value === null) && $column['required']) throw new Exception("no example of ".$table.".".$name." is accepted: give one in cfg/tests.json, {\\"".$table.".".$name."\\": ...}");
		if ($value !== null) $record[$name] = $value;
	}
	return $record;
}

// Add a record without the API. Returns its uuid
function add_directly(string $base, string $table, string $who, int $depth = 0): string {
	global $people;
	$columns = describe($base, $table)['columns'];
	$record = example_record($base, $table, $who, $depth);
	$record['uuid'] = query("SELECT UUID() AS u")[0]['u'];
	if (isset($columns['created_by'])) $record['created_by'] = $people[$who]['uuid'];
	foreach (array('created', 'published') as $name) if (!empty($columns[$name]['required'])) $record[$name] = date('Y-m-d H:i:s');
	query("INSERT INTO \`".$base."\`.\`".$table."\` (\`".implode('\`, \`', array_keys($record))."\`) VALUES (".implode(', ', array_fill(0, count($record), '?')).")", ...array_values($record));
	$GLOBALS['added'][] = array($base, $table, $record['uuid']);
	return $record['uuid'];
}

function read_directly(string $base, string $table, string $uuid): ?array { return query("SELECT * FROM \`".$base."\`.\`".$table."\` WHERE \`uuid\`=?", $uuid)[0] ?? null; }

// Delete everything added here, even if the tests stop in the middle. The accounts are new: what they have created comes from these tests
$added = $bases = array();
register_shutdown_function(function () {
	global $added, $bases, $people, $mysql, $mark;
	$uuids = array_column($people, 'uuid');
	if (!$uuids) return;
	$mysql->query("SET FOREIGN_KEY_CHECKS=0");
	$marks = implode(', ', array_fill(0, count($uuids), '?'));
	foreach ($added as [$base, $table, $uuid]) query("DELETE FROM \`".$base."\`.\`".$table."\` WHERE \`uuid\`=?", $uuid);
	foreach (array_unique(array_merge($bases, array(MYSQL_BASE))) as $base)
	{
		foreach (query("SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND COLUMN_NAME IN ('created_by', 'citizen_uuid') AND DATA_TYPE LIKE '%char'", $base) as $column)
			query("DELETE FROM \`".$base."\`.\`".$column['t']."\` WHERE \`".$column['c']."\` IN (".$marks.")", ...$uuids);
	}
	query("DELETE FROM \`citizens\` WHERE \`uuid\` IN (".$marks.") OR \`email\` LIKE ?", ...array_merge($uuids, array('%'.$mark.'@example.org'))); // a faulty API may have changed the uuid
	$mysql->query("SET FOREIGN_KEY_CHECKS=1");
});

//========================================================================
// 3. THE PEOPLE: two accounts and an administrator, who log in like everybody
//========================================================================
echo "Login\\n";
foreach (array('owner', 'other', 'admin') as $who)
{
	$people[$who] = array('uuid' => query("SELECT UUID() AS u")[0]['u'], 'token' => '');
	$account = example_record(MYSQL_BASE, 'citizens', $who);
	unset($account['disabled']);
	$password = $mark.' Quiet River';
	$account = array('uuid' => $people[$who]['uuid'], 'email' => $who.$mark.'@example.org', 'passwd' => password_hash($password, PASSWORD_BCRYPT)) + $account;
	query("INSERT INTO \`citizens\` (\`".implode('\`, \`', array_keys($account))."\`) VALUES (".implode(', ', array_fill(0, count($account), '?')).")", ...array_values($account));
	if (($who == 'admin') && query("SHOW TABLES LIKE 'administrators'"))
	{
		$rights = array('uuid' => query("SELECT UUID() AS u")[0]['u'], 'citizen_uuid' => $people[$who]['uuid']);
		foreach (array_keys(describe(MYSQL_BASE, 'administrators')['columns']) as $name) if (str_starts_with($name, 'table_')) $rights[$name] = 4;
		query("INSERT INTO \`administrators\` (\`".implode('\`, \`', array_keys($rights))."\`) VALUES (".implode(', ', array_fill(0, count($rights), '?')).")", ...array_values($rights));
	}
	$answer = call('POST', $address.'/lib/login.php', '', array('email' => $account['email'], 'passwd' => $password));
	$people[$who]['token'] = $answer['json']['jwt'] ?? '';
	check("login of ".$who, $people[$who]['token'] != '', $answer);
	if (!$people[$who]['token']) stop("The site must use the same database and the same keys as this terminal.\\n");
}
check("login with a wrong password", is_refused($answer = call('POST', $address.'/lib/login.php', '', array('email' => 'owner'.$mark.'@example.org', 'passwd' => 'wrong'))), $answer);

// False tokens, sent to each API below
[$header, $payload, $signature] = explode('.', $people['other']['token']);
$false = json_decode(base64url_decode($payload), true);
$false['sub'] = $people['admin']['uuid'];
$stolen = base64url_encode(json_encode($false));
$tokens = array('the token of someone else, changed' => $header.'.'.$stolen.'.'.$signature, 'a token without signature' => base64url_encode('{"typ":"JWT","alg":"none"}').'.'.$stolen.'.');
if (setting('JWT_PRIVATE_KEY')) $tokens['an expired token'] = jwt_sign(array('exp' => time() - 10) + json_decode(base64url_decode($payload), true));

//========================================================================
// 4. THE APIS: each folder with an openapi.json
//========================================================================
foreach (array_merge(glob($site.'/*/openapi.json'), glob($site.'/*/*/openapi.json')) as $documentation)
{
	$folder = dirname($documentation);
	if (!is_file($folder.'/init_api.php') || !preg_match('/define\\(\\s*[\\'"]MYSQL_BASE[\\'"]\\s*,\\s*[\\'"](\\w+)[\\'"]/', file_get_contents($folder.'/init_api.php'), $found)) continue;
	$bases[] = $base = $found[1];
	$api = $address.substr($folder, strlen($site)).'/apiV1';
	$paths = json_decode(file_get_contents($documentation), true)['paths'];
	foreach (query("SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME", $base) as ['t' => $table])
	{
		$one = substr($table, 0, -1);
		$methods = array_filter(array('post', 'put', 'get', 'my', 'count', 'summary', 'delete', 'search'), fn($name) => isset($paths['/'.$name.'/'.$one]) || isset($paths['/'.$name.'/'.$one.'/{uuid}']));
		if (!$methods) continue;
		echo $base.".".$table."\\n";
		try { test_table($api, $base, $table, $one, $methods); }
		catch (Exception $e) { $failures++; echo "  NOT TESTED  ".$e->getMessage()."\\n"; }
	}
}

function test_table(string $api, string $base, string $table, string $one, array $methods) {
	global $people, $tokens, $mark;
	$info = describe($base, $table);
	$mode = $info['mode'];
	$has = fn(string $method) => in_array($method, $methods);
	$isAccount = $table == 'citizens';
	$secrets = array_keys(array_filter($info['columns'], fn($column) => array_intersect(array('SECRET', 'PASSWORD'), $column['words'])));
	$uuid = $isAccount ? $people['owner']['uuid'] : add_directly($base, $table, 'owner');
	$before = read_directly($base, $table, $uuid);
	$get = $api.'/get/'.$one.'/'.$uuid.'/';

	// A field that the owner can change, for the attempts to edit
	$field = '';
	foreach ($info['columns'] as $name => $column)
		if (!$field && isset($before[$name]) && preg_match('/^(varchar|text)/', $column['type']) && !array_intersect($column['words'], array('READONLY', 'PERMANENT', 'SECRET', 'PASSWORD', 'EMAIL', 'FILE')) && !isset($info['links'][$name]) && !str_ends_with($name, '_by')) $field = $name;
	$change = $field ? array('uuid' => $uuid, $field => example($base, $table, $field)) : array('uuid' => $uuid);

	// NOBODY WRITES IN THE PLACE OF SOMEONE ELSE
	$unchanged = function (string $what, array $answer) use ($base, $table, $uuid, $before) {
		check($what." must be refused", is_refused($answer), $answer);
		check($what." must change nothing", read_directly($base, $table, $uuid) == $before);
	};
	$intruders = array('' => 'a visitor', 'other' => 'another account');
	if (in_array($mode, array('READONLY', 'ADMIN'))) $intruders['owner'] = 'an account that is not an administrator';
	foreach ($intruders as $who => $title)
	{
		if ($has('put') && $field) $unchanged("edit by ".$title, call('PUT', $api.'/put/'.$one.'/', $who, array($one => json_encode($change))));
		if ($has('delete')) $unchanged("deletion by ".$title, call('DELETE', $api.'/delete/'.$one.'/'.$uuid.'/', $who));
	}
	if (!$has('delete') || ($mode == 'NODELETE')) $unchanged("deletion by the owner", call('DELETE', $api.'/delete/'.$one.'/'.$uuid.'/', 'owner'));
	if ($has('post'))
	{
		$count = fn() => query("SELECT COUNT(*) AS n FROM \`".$base."\`.\`".$table."\`")[0]['n'];
		$number = $count();
		foreach (array_diff_key($intruders, in_array($mode, array('READONLY', 'ADMIN')) ? array() : array('other' => 1)) as $who => $title)
			check("addition by ".$title." must be refused", is_refused($answer = call('POST', $api.'/post/'.$one.'/', $who, array($one => json_encode(example_record($base, $table, $who ?: 'owner'))))) , $answer);
		if (!$info['links']) check("the refused additions must add nothing", $count() == $number);
	}

	// FALSE TOKENS
	foreach ($tokens as $title => $token)
		check($title." must be refused", ($answer = call('GET', $get, '', array(), $token))['code'] == 401, $answer);

	// WHAT EACH ONE READS
	$readers = array('' => 'a visitor', 'other' => 'another account', 'owner' => 'the owner', 'admin' => 'the administrator');
	$read = function () use ($get, $readers, $has) { $answers = array(); if ($has('get')) foreach ($readers as $who => $title) $answers[$who] = call('GET', $get, $who); return $answers; };
	if (array_key_exists('published', $before)) query("UPDATE \`".$base."\`.\`".$table."\` SET \`published\`=NULL WHERE \`uuid\`=?", $uuid);
	$answers = $read();
	if ($answers && (($mode == 'ADMIN') || (($mode == 'PUBLISHED') && array_key_exists('published', $before))))
		foreach (array('', 'other') as $who) check(($mode == 'ADMIN' ? "reading" : "reading before its publication")." by ".$readers[$who]." must be refused", !find_record($answers[$who]['json'], $uuid), $answers[$who]);
	if (array_key_exists('published', $before)) { query("UPDATE \`".$base."\`.\`".$table."\` SET \`published\`=NOW() WHERE \`uuid\`=?", $uuid); $answers += array('' => array()); $answers = $answers ? $read() : $answers; }
	foreach (($mode == 'ADMIN') ? array('admin') : array('owner', 'admin') as $who) if ($has('get') && !find_record($answers[$who]['json'], $uuid)) note("reading by ".$readers[$who], $answers[$who]);
	if ($has('get') && ($mode == 'PERSONAL'))
		foreach (array('', 'other') as $who)
			foreach (find_record($answers[$who]['json'], $uuid) ?? array() as $name => $value)
				if (isset($info['columns'][$name]) && ($name != 'uuid') && ($value !== null)) check($name." is not PUBLIC and must not be shown to ".$readers[$who], in_array('PUBLIC', $info['columns'][$name]['words']) || in_array($name, array('created', 'updated')), $answers[$who]);

	if ($has('search') && ($mode == 'PERSONAL'))
		foreach ($info['columns'] as $name => $column)
			if (isset($before[$name]) && ($name != 'uuid') && !in_array('PUBLIC', $column['words']))
				foreach (array('', 'other') as $who)
					check("searching a private ".$name." must find nothing for ".$readers[$who], !find_record(($answer = call('GET', $api.'/search/'.$one.'/?'.http_build_query(array($name => $before[$name])), $who))['json'], $uuid), $answer);

	// SECRETS, and errors of the server, in every answer that reads
	$all = array_values($answers);
	foreach (array_keys($readers) as $who)
		foreach (array('my', 'count', 'summary') as $method) if ($has($method)) $all[] = call('GET', $api.'/'.$method.'/'.$one.'/', $who);
	if ($has('search') && $field)
		foreach (array_keys($readers) as $who) $all[] = call('GET', $api.'/search/'.$one.'/?'.http_build_query(array($field => $before[$field])), $who);
	foreach ($all as $answer)
	{
		check("an answer must be JSON, without an error of the server", is_array($answer['json']) && ($answer['code'] < 500) && ($answer['code'] > 0), $answer);
		foreach ($secrets as $name)
			if (($found = find_record($answer['json'], $uuid)) || (strlen((string)$before[$name]) > 20)) check($name." is secret", !isset($found[$name]) && !((strlen((string)$before[$name]) > 20) && str_contains($answer['text'], $before[$name])), $answer);
	}

	// SQL SLIPPED IN A VALUE OR IN A NAME
	if ($has('search') && $field)
	{
		$answer = call('GET', $api.'/search/'.$one.'/?'.http_build_query(array($field => $mark."x' OR '1'='1")), 'admin');
		check("SQL in a searched value must find nothing", ($answer['code'] < 500) && !find_record($answer['json'], $uuid), $answer);
		// An unknown name is ignored: the other criterion, which finds nothing, must still count
		$answer = call('GET', $api.'/search/'.$one.'/?'.http_build_query(array($field => $mark.'x')).'&'.rawurlencode('uuid\`=\`uuid\` OR \`uuid').'=1', 'admin');
		check("SQL in the name of a searched field must find nothing", ($answer['code'] < 500) && !find_record($answer['json'], $uuid), $answer);
	}
	if ($has('put')) check("SQL in the name of a field must be refused", is_refused($answer = call('PUT', $api.'/put/'.$one.'/', 'admin', array($one => json_encode(array('uuid' => $uuid, 'uuid\`=\`uuid' => 'x'))))), $answer);

	// WRONG VALUES, sent by the administrator, who has all the rights
	if ($has('put'))
		foreach ($info['columns'] as $name => $column)
		{
			$wrong = preg_match('/^enum|int|decimal|^date/', $column['type']) ? 'not this' : (preg_match('/char\\(/', $column['type']) ? str_repeat('x', $column['length'] + 1) : null);
			if (($wrong === null) || ($column['type'] == 'tinyint(1)') || in_array($name, array('uuid', 'created', 'updated', 'created_by', 'updated_by')) || in_array('PASSWORD', $column['words'])) continue;
			$answer = call('PUT', $api.'/put/'.$one.'/', 'admin', array($one => json_encode(array('uuid' => $uuid, $name => $wrong))));
			check("a wrong value in ".$name." must be refused", is_refused($answer) && ((read_directly($base, $table, $uuid)[$name] ?? null) != $wrong), $answer);
		}

	// WHAT THE RIGHTS ALLOW: add, edit, delete one's own record
	$writer = in_array($mode, array('READONLY', 'ADMIN')) ? 'admin' : 'owner';
	if ($has('post') && !$isAccount && ($table != 'administrators'))
	{
		$record = example_record($base, $table, $writer);
		$answer = call('POST', $api.'/post/'.$one.'/', $writer, array($one => json_encode($record)));
		if ($answer['code'] != 200) note("addition by ".$writer, $answer);
		else
		{
			if (isset($info['columns']['citizen_uuid']))
			{
				$stolen = array('citizen_uuid' => $people['other']['uuid']) + example_record($base, $table, 'owner');
				$answer = call('POST', $api.'/post/'.$one.'/', 'owner', array($one => json_encode($stolen)));
				if ($mode != 'READONLY') check("an addition in the name of someone else must not be theirs", !query("SELECT \`uuid\` FROM \`".$base."\`.\`".$table."\` WHERE \`citizen_uuid\`=?", $people['other']['uuid']), $answer);
			}
			$missing = array_keys(array_filter($info['columns'], fn($column) => $column['required'] && !array_intersect($column['words'], array('PASSWORD'))));
			foreach (array_diff($missing, array('uuid', 'created', 'created_by', 'citizen_uuid', 'published')) as $name)
				check("an addition without ".$name." must be refused", is_refused($answer = call('POST', $api.'/post/'.$one.'/', $writer, array($one => json_encode(array_diff_key($record, array($name => 1)))))), $answer);
		}
	}
	if ($has('put') && $field)
	{
		$answer = call('PUT', $api.'/put/'.$one.'/', $writer, array($one => json_encode($change)));
		if ($answer['code'] != 200) note("edit by ".$writer, $answer);
		else check("an accepted edit must be written", (read_directly($base, $table, $uuid)[$field] ?? null) == $change[$field], $answer);
	}
	if ($has('delete') && !$isAccount && ($mode != 'NODELETE'))
	{
		$answer = call('DELETE', $api.'/delete/'.$one.'/'.$uuid.'/', $writer);
		if ($answer['code'] != 200) note("deletion by ".$writer, $answer);
		else check("an accepted deletion must delete", read_directly($base, $table, $uuid) === null, $answer);
	}
}

echo "\\n".$successes." checks passed, ".$failures." failed".($notes ? ", ".$notes." notes" : '').".\\n";
if ($failures) echo "If one of your code blocks allows it on purpose, a failure can be normal: read it, then decide.\\n";
if ($notes) echo "A note is something the rights of the table allow but that the API refuses, because of a code block or a setting. Check that you want it.\\n";
if (!$bases) echo "No API found: a folder with openapi.json and init_api.php.\\n";
exit($failures || !$bases ? 1 : 0);
`,

'lib/upload.php': `<?php
// RECEIVE A FILE: POST file=... from a logged-in account. Returns its new name, to store in the field of the record
//   {"file": "0f9c...e1.jpg"}
// What makes it safe: the name is chosen here, at random; only known extensions are accepted; the real content is checked;
// photos are written again, which removes everything hidden in them, including the place where they were taken.
// Before the first use: php lib/setup.php files. It creates the folder, where no program can run.
// Settings: UPLOAD_DIR (the folder), UPLOAD_MAX_MB (size of a file), UPLOADS_PER_DAY (per account), UPLOAD_EXTENSIONS (those accepted on this site),
// UPLOAD_PHOTO_SIDE (longest side of a photo, in pixels: larger ones are reduced, 0 keeps them)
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

function reduce_photo(GdImage $photo): GdImage {
	$side = (int)setting('UPLOAD_PHOTO_SIDE', '2400');
	$longest = max(imagesx($photo), imagesy($photo));
	if (!$side || ($longest <= $side)) return $photo;
	$width = max(1, (int)round(imagesx($photo) * $side / $longest));
	$height = max(1, (int)round(imagesy($photo) * $side / $longest));
	$small = imagecreatetruecolor($width, $height);
	imagealphablending($small, false); // keep the transparency
	imagecopyresampled($small, $photo, 0, 0, 0, 0, $width, $height, imagesx($photo), imagesy($photo));
	return $small;
}

// Write a photo again: only the picture is kept, turned the right way up, and reduced if it is larger than the site wants.
// The page already crops and reduces the photos of the fields marked SIZE_600x600, but anyone can call this address without the page
function save_photo(string $path, string $extension, string $target): bool {
	$size = @getimagesize($path);
	if (!$size) http_reply(400, 'file_content_refused');
	if ($size[0] * $size[1] > PHOTO_PIXELS) http_reply(400, 'photo_too_large');
	$photo = @imagecreatefromstring(file_get_contents($path));
	if (!$photo) http_reply(400, 'file_content_refused');
	if ($extension == 'jpg')
	{
		$angle = array(3 => 180, 6 => -90, 8 => 90)[@exif_read_data($path)['Orientation'] ?? 1] ?? 0;
		return imagejpeg(reduce_photo($angle ? imagerotate($photo, $angle, 0) : $photo), $target, 88);
	}
	if (!imageistruecolor($photo)) imagepalettetotruecolor($photo);
	$photo = reduce_photo($photo);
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
`,

'lib/voice.py': `#!/usr/bin/env python3
"""Read the texts of lib/lang/ aloud with ElevenLabs: one sound file per text, in voice/<language>/

  python3 lib/voice.py --voice Sarah --test        sample: 5 texts per language, in voice/test/
  python3 lib/voice.py --voice Sarah               everything, in every language
  python3 lib/voice.py --voice Sarah --languages fr en
  python3 lib/voice.py --voice Sarah --redo fr/save.mp3

If it stops, run the same command again: only new and changed texts are sent and charged.
Texts with braces, such as {field}, change each time: the browser reads them.

The API key is read in ELEVENLABS_API_KEY, otherwise asked for (hidden). It is never written on the disk.
Run this on your computer or in a terminal of the server, never from a page: whoever has the key can spend your credits.
Python 3.8 or later, nothing to install."""
import argparse, getpass, json, os, re, sys, threading, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

API = os.environ.get("ELEVENLABS_API_URL", "https://api.elevenlabs.io")
SITE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
stop = threading.Event()


class Fatal(Exception):
    pass


def read_texts(language):
    """The texts of lib/lang/<language>.js, which is JSON with lines of comments."""
    with open(f"{SITE}/lib/lang/{language}.js", encoding="utf-8") as file:
        text = file.read()
    texts = json.loads(re.sub(r"^\\s*//.*$", "", text[text.index("= {") + 2:text.rindex("}") + 1], flags=re.M))
    return {name: text for name, text in texts.items() if text.strip() and "{" not in text and name != "language_flag"}


def sound_name(identifier):
    """The same name as in speak(), in lib/common.js"""
    return re.sub(r"[^A-Za-z0-9_.-]", "_", identifier) + ".mp3"


def call(key, path, body=None):
    """A request to the API. Tries again if there are too many requests, or if the server or the network fails."""
    data = json.dumps(body).encode() if body is not None else None
    for attempt in range(7):
        if stop.is_set():
            raise Fatal("stopped")
        request = urllib.request.Request(API + path, data=data, headers={"xi-api-key": key, "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(request, timeout=90) as answer:
                return answer.read()
        except urllib.error.HTTPError as error:
            reason = f"HTTP {error.code}: {error.read().decode('utf-8', 'replace')[:500]}"
            if error.code != 429 and error.code < 500:
                raise Fatal(reason)
        except OSError as error:
            reason = str(error)
        stop.wait(min(2 ** attempt, 30))
    raise Fatal(f"given up after 7 attempts: {reason}")


def find_voice(key, name):
    """The identifier of a voice of your account, from its name."""
    query = urllib.parse.urlencode({"search": name, "page_size": 100})
    voices = [voice for voice in json.loads(call(key, "/v2/voices?" + query))["voices"] if re.match(re.escape(name) + r"\\b", voice["name"], re.I)]
    if len(voices) == 1:
        return voices[0]["voice_id"]
    if not voices:
        raise Fatal(f"no voice called {name} in your account: add it to My Voices, or give --voice-id")
    raise Fatal("several voices are possible, choose one with --voice-id:\\n" + "\\n".join(f"  {voice['voice_id']}  {voice['name']}" for voice in voices))


def write(path, content):
    """Written apart, then renamed: a file is never left half written."""
    with open(path + ".tmp", "wb") as file:
        file.write(content)
    os.replace(path + ".tmp", path)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--voice", help="name of a voice of your account")
    parser.add_argument("--voice-id")
    parser.add_argument("--model", default="eleven_v4", help="its languages: https://elevenlabs.io/docs/overview/models")
    parser.add_argument("--languages", nargs="+", metavar="xx")
    parser.add_argument("--redo", nargs="+", metavar="fr/save.mp3", default=[])
    parser.add_argument("--test", action="store_true")
    parser.add_argument("--parallel", type=int, default=3, help="requests at the same time")
    parser.add_argument("--yes", action="store_true", help="do not ask before spending credits")
    options = parser.parse_args()
    if not (options.voice or options.voice_id):
        parser.error("choose a voice: --voice or --voice-id")

    # WHAT REMAINS TO BE READ. done.json remembers the text and the voice of each sound file
    languages = options.languages or sorted(name[:-3] for name in os.listdir(f"{SITE}/lib/lang") if name.endswith(".js"))
    folder = f"{SITE}/voice" + ("/test" if options.test else "")
    done, todo = {}, []
    for language in languages:
        if not re.fullmatch(r"[\\w-]+", language):
            raise Fatal(f"{language}: this is not the code of a language")
        os.makedirs(f"{folder}/{language}", exist_ok=True)
        try:
            with open(f"{folder}/{language}/done.json", encoding="utf-8") as file:
                done[language] = json.load(file)
        except FileNotFoundError:
            done[language] = {}
        texts = list(read_texts(language).items())
        for name, text in texts[:5] if options.test else texts:
            path = f"{language}/{sound_name(name)}"
            mark = [text, options.voice_id or options.voice, options.model]
            if (path in options.redo) if options.redo else (done[language].get(name) != mark or not os.path.exists(f"{folder}/{path}")):
                todo.append((language, name, path, mark))
    print(f"{len(todo)} texts to read, {sum(len(mark[0]) for *_, mark in todo)} characters. ElevenLabs charges them to your account.")
    if not todo or not (options.yes or input("Go on? (yes/no) ").strip().lower() in ("y", "yes")):
        return

    key = (os.environ.get("ELEVENLABS_API_KEY") or getpass.getpass("ElevenLabs API key (hidden): ")).strip()
    voice = options.voice_id or find_voice(key, options.voice)

    def read_aloud(language, name, path, mark):
        # Without language_code, a short text such as "6" or "date" may be read in the wrong language
        write(f"{folder}/{path}", call(key, f"/v1/text-to-speech/{urllib.parse.quote(voice)}?output_format=mp3_44100_128",
                                       {"text": mark[0], "model_id": options.model, "language_code": language}))

    ready, failure = 0, None
    with ThreadPoolExecutor(options.parallel) as pool:
        futures = {pool.submit(read_aloud, *task): task for task in todo}
        try:
            for future in as_completed(futures):
                language, name, path, mark = futures[future]
                try:
                    future.result()
                except Exception as error:
                    if not stop.is_set():
                        failure = f"{path}: {error}"
                    stop.set()
                    continue
                ready += 1
                done[language][name] = mark
                write(f"{folder}/{language}/done.json", json.dumps(done[language], ensure_ascii=False, indent="\\t").encode())
                if ready % 50 == 0 or ready == len(todo):
                    print(f"  {ready}/{len(todo)}", flush=True)
        except KeyboardInterrupt:
            stop.set()
            failure = "interrupted"
    if failure:
        raise Fatal(f"{failure}\\n{ready} files are ready. Run the same command again: they will not be charged twice.")


if __name__ == "__main__":
    try:
        main()
    except Fatal as error:
        sys.exit(f"ERROR: {error}")
`
};
