// THE LANGUAGE OF A PAGE: every text is written in English and in French, landing.css hides one of them
// The title of the tab is in the page: <html data-title-en="..." data-title-fr="...">
// A page that has something else to change defines languageShown(language) before this file

const LANGUAGE_CHOICE = 'jsmakeapi_language'; // the same name as in js/language.js: the tool opens in the language chosen here

function showLanguage(language) {
	const page = document.documentElement;
	page.lang = language;
	document.title = page.getAttribute(`data-title-${language}`);
	for (const button of document.querySelectorAll('[data-language]'))
	{
		button.classList.toggle('current', button.dataset.language == language);
		button.setAttribute('aria-pressed', button.dataset.language == language);
	}
	if (typeof languageShown == 'function') languageShown(language);
}

for (const button of document.querySelectorAll('[data-language]'))
	button.onclick = () => {
		try { localStorage.setItem(LANGUAGE_CHOICE, button.dataset.language); }
		catch {} // storage refused by the browser
		showLanguage(button.dataset.language);
	};

let chosen;
try { chosen = localStorage.getItem(LANGUAGE_CHOICE); }
catch {} // storage refused by the browser
showLanguage((chosen ?? navigator.language).startsWith('fr') ? 'fr' : 'en');
