// THE KINDS OF FIELDS ON OFFER IN THE EDITOR: "E-mail address" instead of varchar(254) and a regular expression
// A kind sets everything at once: the MySQL type, the CHECK constraint and the word between brackets in the comment.
// type: MySQL type. pattern: regular expression. word: what the form of the page must show (see addInput in lib/common.js)

const PHOTO_EXTENSIONS = ['jpg', 'png', 'webp'];
const FILE_EXTENSIONS = [...PHOTO_EXTENSIONS, 'pdf', 'txt', 'csv', 'zip', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'mp3', 'mp4']; // those lib/upload.php knows how to check
const CODE_LANGUAGES = ['TEXT', 'HTML', 'JSON', 'CSS', 'JAVASCRIPT', 'XML', 'MARKDOWN', 'SQL', 'PHP'];
// A stored file has a random name, impossible to guess: only its extension can be chosen
const filePattern = extensions => `^[0-9a-f]{32}\\.(${extensions.join('|')})$`;

const FIELD_KINDS = {
	Text: {
		short: {title: 'Short text', type: 'varchar(255)'},
		long: {title: 'Long text', type: 'text'},
		multilingual: {title: 'Text in several languages', type: 'text', word: 'MULTILNG'},
		choice: {title: 'Choice from a list', type: "enum('A','B')"},
		digits: {title: 'Digits only (keeps the zeros at the start)', type: 'varchar(20)', pattern: '^[0-9]+$', word: 'DIGITS'},
		slug: {title: 'Short name for an address: my-page', type: 'varchar(100)', pattern: '^[a-z0-9]+(-[a-z0-9]+)*$'},
		code: {title: 'Code: HTML, JSON, CSS...', type: 'mediumtext', word: 'CODE_HTML'}
	},
	Contact: {
		email: {title: 'E-mail address', type: 'varchar(254)', pattern: '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$', word: 'EMAIL'},
		phone: {title: 'Phone number, international', type: 'varchar(16)', pattern: '^\\+[1-9][0-9]{6,14}$', word: 'PHONE'},
		link: {title: 'Web link', type: 'varchar(2000)', pattern: '^https?://[^\\s]+$', word: 'URL'},
		domain: {title: 'Domain name', type: 'varchar(253)', pattern: '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$', word: 'DOMAIN'}
	},
	Numbers: {
		whole: {title: 'Whole number', type: 'int'},
		decimal: {title: 'Decimal number', type: 'decimal(10,2)'},
		money: {title: 'Amount, with its currency', type: 'decimal(12,2)', word: 'MONEY'},
		currency: {title: 'Currency', type: 'char(3)', pattern: '^[A-Z]{3}$', exactCase: true, word: 'CURRENCY', value: 'EUR'},
		checkbox: {title: 'Checkbox: yes or no', type: 'tinyint(1)', value: '0'}
	},
	Dates: {
		date: {title: 'Date', type: 'date'},
		datetime: {title: 'Date and time', type: 'datetime'}
	},
	Files: {
		photo: {title: 'Photo', type: 'varchar(40)', pattern: filePattern(PHOTO_EXTENSIONS), word: 'FILE'},
		pdf: {title: 'PDF document', type: 'varchar(40)', pattern: filePattern(['pdf']), word: 'FILE'},
		file: {title: 'Other file', type: 'varchar(40)', pattern: filePattern(['pdf', 'txt', 'csv', 'zip', 'docx', 'xlsx', 'odt', 'ods']), word: 'FILE'}
	},
	Other: {
		color: {title: 'Color', type: 'char(7)', pattern: '^#[0-9a-f]{6}$', word: 'COLOR'},
		record: {title: 'Link to a record', type: 'char(36)'}
	}
};
const ALL_KINDS = Object.assign({}, ...Object.values(FIELD_KINDS));
// The words that belong to a kind. PAST and FUTURE limit a date
const isKindWord = word => ['MULTILNG', 'DIGITS', 'EMAIL', 'PHONE', 'URL', 'DOMAIN', 'MONEY', 'CURRENCY', 'FILE', 'COLOR', 'PAST', 'FUTURE'].includes(word) || word.startsWith('CODE_');
const typeFamily = type => type.replace(/\(.*/, '');

// WHICH KIND IS THIS FIELD? '' when it matches none: the MySQL type then says everything
function kindOf(table, column) {
	const {words} = readComment(column.comment);
	const pattern = readPattern(table, column.name);
	if (words.some(word => word.startsWith('CODE_'))) return 'code';
	if (words.includes('FILE')) return ['photo', 'pdf'].find(kind => ALL_KINDS[kind].pattern == pattern) ?? 'file';
	for (const kind in ALL_KINDS)
		if (ALL_KINDS[kind].word && words.includes(ALL_KINDS[kind].word)) return kind;
	if (pattern) return Object.keys(ALL_KINDS).find(kind => ALL_KINDS[kind].pattern == pattern) ?? (typeFamily(column.type) == 'varchar' ? 'short' : 'long');
	if (column.type == 'char(36)') return 'record';
	return Object.keys(ALL_KINDS).find(kind => !ALL_KINDS[kind].word && !ALL_KINDS[kind].pattern && (typeFamily(ALL_KINDS[kind].type) == typeFamily(column.type))) ?? '';
}

// GIVE A KIND TO A FIELD
function setKind(table, column, kind) {
	const {type, word, pattern = '', exactCase = false, value = null} = ALL_KINDS[kind];
	if (ALL_KINDS[kindOf(table, column)]?.value !== undefined) column.nullable = true; // it was required only because of its default value
	forgetRules(table, column);
	column.type = type;
	column.default = value;
	if (value !== null) column.nullable = false;
	if (word) addWord(column, word);
	setPattern(table, column.name, pattern, exactCase);
	if (kind == 'multilingual') setJson(table, column.name, true);
	if (kind == 'money') addCurrency(table, column);
}

// What the previous kind had set: constraints, links, words
function forgetRules(table, column) {
	table.checks = table.checks.filter(check => !check.includes(`\`${column.name}\``));
	setLink(table, column.name, '');
	if (externalLink(table, column.name)) setExternalLink(table, column.name, '');
	const {words, text} = readComment(column.comment);
	column.comment = writeComment(words.filter(word => !isKindWord(word)), text);
	column.default = null;
	column.extra = '';
}

function addWord(column, word) {
	const {words, text} = readComment(column.comment);
	column.comment = writeComment([...words, word], text);
}

// An amount means nothing without its currency: it goes in the next field, price_currency for price
function addCurrency(table, column) {
	const name = `${column.name}_currency`;
	if (table.columns.has(name)) return;
	const currency = newColumn(name, 'char(3)', `Currency of ${column.name}`);
	const columns = [...table.columns.values()];
	columns.splice(columns.indexOf(column) + 1, 0, currency);
	table.columns = new Map(columns.map(other => [other.name, other]));
	setKind(table, currency, 'currency');
}

// A text in several languages is stored in JSON, {"en": "...", "fr": "..."}: MySQL then checks that it can be read
function setJson(table, field, isJson) {
	const check = `json_valid(\`${field}\`)`;
	table.checks = table.checks.filter(other => other != check);
	if (isJson) table.checks.push(check);
}

//========================================================================
// THE DETAILS OF A KIND, in the panel of the field
//========================================================================
function drawKind(box, table, column) {
	const kind = kindOf(table, column);
	const select = formLine(box, 'Type', 'select', {id: 'field_kind'}, value => { if (value) setKind(table, column, value); });
	if (!kind) select.append(new Option(T('Other'), '', false, true));
	for (const [group, kinds] of Object.entries(FIELD_KINDS))
	{
		const options = node(select, 'optgroup', '', {label: T(group)});
		for (const [name, {title}] of Object.entries(kinds)) options.append(new Option(T(title), name, false, name == kind));
	}
	const details = {code: drawCode, multilingual: drawLanguages, photo: drawFile, pdf: drawFile, file: drawFile, date: drawDates, datetime: drawDates}[kind];
	if (details) details(box, table, column);
}

function drawCode(box, table, column) {
	const {words, text} = readComment(column.comment);
	const current = words.find(word => word.startsWith('CODE_'));
	formChoice(box, 'Language', Object.fromEntries(CODE_LANGUAGES.map(name => [`CODE_${name}`, name])), current, word => {
		column.comment = writeComment(words.map(other => other == current ? word : other), text);
		setJson(table, column.name, word == 'CODE_JSON');
	});
	node(box, 'p', T('Shown as text, never run by the page.'), {className: 'note'});
}

function drawFile(box, table, column) {
	const pattern = readPattern(table, column.name);
	const extensions = pattern.match(/\((.*)\)/)?.[1].split('|') ?? [];
	formLine(box, 'Extensions', 'input', {id: 'field_extensions', value: extensions.join(', '), spellcheck: false}, value => {
		const wanted = value.toLowerCase().split(/[\s,;|]+/).map(name => name.replace(/^\./, '').replace('jpeg', 'jpg')).filter(Boolean);
		const unknown = wanted.filter(name => !FILE_EXTENSIONS.includes(name));
		if (unknown.length || !wanted.length) return alert(T`${unknown.join(', ') || T('An empty list')} cannot be accepted. Choose from: ${FILE_EXTENSIONS.join(', ')}`);
		setPattern(table, column.name, filePattern([...new Set(wanted)]));
	});
	node(box, 'p', T('The field holds the name of the file. lib/upload.php receives the file, and checks its size and its real content.'), {className: 'note'});
}

// The limits of a date: fixed ones, checked by MySQL too, and "past" or "future", which only the API and the page can check
function drawDates(box, table, column) {
	const limits = readLimits(table, column.name);
	const type = column.type == 'date' ? 'date' : 'datetime-local';
	['Earliest', 'Latest'].forEach((title, i) => formLine(box, title, 'input', {type, step: 1, value: limits[i].replace(' ', 'T')}, value => {
		limits[i] = (type == 'date') || !value ? value : value.replace('T', ' ').padEnd(19, ':00');
		setLimits(table, column.name, limits);
	}));
	const {words, text} = readComment(column.comment);
	formChoice(box, 'Period', {'': T('Past or future'), PAST: T('Only the past, today included'), FUTURE: T('Only the future, today included')}, words.find(word => ['PAST', 'FUTURE'].includes(word)) ?? '', word => {
		column.comment = writeComment([...words.filter(other => !['PAST', 'FUTURE'].includes(other)), ...(word ? [word] : [])], text);
	});
}

// The languages of the site, and how long a text can be in each one: the limit of MySQL is in bytes, for all the languages together
function drawLanguages(box, table, column) {
	const rule = siteRule('languages');
	const languages = Array.isArray(rule) && rule.length ? rule : ['en'];
	formLine(box, 'Languages', 'input', {id: 'field_languages', value: languages.join(', '), spellcheck: false}, value => {
		const wanted = [...new Set(value.toLowerCase().split(/[\s,;]+/).filter(Boolean))];
		if (!wanted.length || wanted.some(name => !/^[a-z]{2,3}$/.test(name))) return alert(T('Write the codes of the languages: en, fr, es'));
		if (!setSiteRule('languages', wanted)) alert(T('languages is spread over several lines in your settings: change it there by hand.'));
	});
	const sizes = {tinytext: 255, text: 65535, mediumtext: 16777215};
	// {"en":"..."} takes 8 bytes per language. A letter takes 1 byte, 2 with an accent or in Greek, Cyrillic, Arabic, 3 in Chinese, Japanese, Hindi
	const room = (type, bytes) => {
		const letters = Math.max(0, (sizes[type] - 2) / languages.length - 8) / bytes;
		const step = 10 ** Math.max(0, Math.floor(Math.log10(letters || 1)) - 1);
		return (Math.floor(letters / step) * step).toLocaleString(document.documentElement.lang);
	};
	formChoice(box, 'Size', Object.fromEntries(Object.keys(sizes).map(type => [type, T`${type}: ${room(type, 1.1)} letters per language`])), column.type, type => { column.type = type; });
	if (column.type in sizes)
		node(box, 'p', T`Languages: ${languages.length}. Each text can hold about ${room(column.type, 1.1)} letters in English or French, ${room(column.type, 2)} in Arabic, Greek or Russian, ${room(column.type, 3)} in Chinese, Hindi or Japanese. The languages are those of the whole site.`, {className: 'note'});
}
