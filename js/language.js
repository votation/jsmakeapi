// THE LANGUAGE OF THIS PAGE: English, or the one of a dictionary such as french.js
// T`The server ${name} already exists.` looks for 'The server {1} already exists.' in the dictionary. Without a translation, the text stays in English.
const DICTIONARIES = {}; // filled by french.js. To add a language: its file, and a flag in index.html
const LANGUAGE_CHOICE = 'jsmakeapi_language'; // name in the local storage

const pageLanguage = (() => {
	let chosen;
	try { chosen = localStorage.getItem(LANGUAGE_CHOICE); }
	catch {} // storage refused by the browser
	return chosen ?? navigator.language.slice(0, 2);
})();

function T(parts, ...values) {
	const text = (typeof parts == 'string') ? parts : parts.reduce((all, part, i) => `${all}{${i}}${part}`);
	return (DICTIONARIES[pageLanguage]?.[text] ?? text).replace(/\{(\d+)\}/g, (all, i) => values[i - 1] ?? all);
}

// The warnings of the generator are written in English, names included: find which sentence of the dictionary it is
function translateWarning(warning) {
	for (const text of Object.keys(DICTIONARIES[pageLanguage] ?? {}))
	{
		if (!text.includes('{1}')) continue;
		const pattern = text.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d\}/g, '(.+)');
		const values = warning.match(new RegExp(`^${pattern}$`, 's'));
		if (values) return DICTIONARIES[pageLanguage][text].replace(/\{(\d+)\}/g, (all, i) => values[i]);
	}
	return T(warning);
}

// THE TEXTS OF index.html: whole sentences for the elements marked data-t, which contain links or <code>, otherwise each text
function translatePage() {
	document.documentElement.lang = DICTIONARIES[pageLanguage] ? pageLanguage : 'en';
	for (const button of document.querySelectorAll('[data-language]'))
	{
		button.classList.toggle('current', button.dataset.language == document.documentElement.lang);
		button.onclick = () => chooseLanguage(button.dataset.language);
	}
	const clean = text => text.replace(/\s+/g, ' ').trim();
	for (const element of document.querySelectorAll('[data-t]')) element.innerHTML = T(clean(element.innerHTML)); // our own dictionary, never a text typed by someone
	const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
	while (walker.nextNode())
	{
		const text = clean(walker.currentNode.data);
		if (text && !walker.currentNode.parentNode.closest('script, svg, [data-t]')) walker.currentNode.data = walker.currentNode.data.replace(/\S[\s\S]*\S|\S/, () => T(text));
	}
}

// The page is loaded again in the other language: the project comes back from the local storage
function chooseLanguage(language) {
	if (!project.saved && project.bases.size) return alert(T('This browser cannot save the project: download your files before leaving.'));
	try { localStorage.setItem(LANGUAGE_CHOICE, language); }
	catch { return; }
	location.reload();
}
